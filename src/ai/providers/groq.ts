import { count, first, object, post, usage } from "./http.ts";
import { RESULT_ARRAY_INSTRUCTION } from "../prompt.ts";
import type { ModelProvider, ModelRequest, Quota } from "../types.ts";

export const GROQ_BASE_URL = "https://api.groq.com/openai/v1";
export const GROQ_MODELS = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "qwen/qwen3.8-27b",
] as const;

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["results"],
  properties: {
    results: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["constraintId", "verdict", "evidence"],
        properties: {
          constraintId: { type: "string" },
          verdict: { type: "string", enum: ["pass", "violation", "unsure"] },
          evidence: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["line", "text"],
              properties: {
                line: { type: "integer" },
                text: { type: "string" },
              },
            },
          },
        },
      },
    },
  },
};

export function groqMessages(request: ModelRequest) {
  return [
    {
      role: "system",
      content: 'Return a JSON object with the single key "results".',
    },
    {
      role: "user",
      content: request.prompt.replace(
        RESULT_ARRAY_INSTRUCTION,
        'Return one JSON object whose single key "results" contains an array with one record per constraint:',
      ),
    },
  ];
}

export const groqResponseFormat = {
  type: "json_schema",
  json_schema: { name: "constraint_results", strict: true, schema },
};

export function groq(
  model: string,
  apiKey: string,
  quota: Quota,
  fetcher: typeof fetch = fetch,
): ModelProvider {
  return {
    id: "groq",
    model,
    quota,
    generate(request, signal) {
      return post(
        fetcher,
        GROQ_BASE_URL + "/chat/completions",
        { authorization: "Bearer " + apiKey },
        {
          model,
          messages: groqMessages(request),
          ...(model === "qwen/qwen3.8-27b"
            ? {
                temperature: 1,
                top_p: 0.95,
                reasoning_effort: "low",
                reasoning_format: "parsed",
              }
            : { temperature: 0, top_p: 1, reasoning_effort: "low" }),
          max_completion_tokens: request.maxOutputTokens,
          stream: false,
          response_format: groqResponseFormat,
        },
        signal,
        (data) => {
          const choice = first(data.choices);
          const message = object(choice.message);
          const measured = object(data.usage);
          const completion = count(measured.completion_tokens);
          const reasoning = count(
            object(measured.completion_tokens_details).reasoning_tokens,
          );
          const cached = count(
            object(measured.prompt_tokens_details).cached_tokens,
          );
          const knownBreakdown =
            completion !== undefined &&
            reasoning !== undefined &&
            reasoning <= completion;
          const meta = {
            ...(typeof data.model === "string" && { modelActual: data.model }),
            ...(typeof data.id === "string" && { providerResponseId: data.id }),
            usage: {
              ...usage(
                measured.prompt_tokens,
                knownBreakdown ? completion - reasoning : completion,
                knownBreakdown ? reasoning : undefined,
              ),
              ...(cached !== undefined &&
                cached <= (count(measured.prompt_tokens) ?? -1) && {
                  cachedInputTokens: cached,
                }),
            },
          };
          if (choice.finish_reason === "content_filter" || message.refusal)
            return { kind: "failure", reason: "refusal", ...meta };
          if (
            choice.finish_reason !== "stop" ||
            typeof message.content !== "string"
          )
            return { kind: "failure", reason: "invalid_schema", ...meta };
          try {
            const wrapped = object(JSON.parse(message.content));
            if (
              Object.keys(wrapped).length === 1 &&
              Array.isArray(wrapped.results)
            )
              return {
                kind: "success",
                text: JSON.stringify(wrapped.results),
                ...meta,
              };
          } catch {
            // Invalid provider output still has useful usage telemetry.
          }
          return { kind: "failure", reason: "invalid_schema", ...meta };
        },
      );
    },
  };
}
