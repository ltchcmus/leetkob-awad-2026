import { Tiktoken } from "js-tiktoken/lite";
import ranks from "js-tiktoken/ranks/o200k_base";
import { groqMessages, groqResponseFormat } from "../src/ai/providers/groq.ts";
import type { ModelRequest } from "../src/ai/types.ts";

export function createEvalTokenReservation(model: string) {
  if (!["openai/gpt-oss-20b", "openai/gpt-oss-120b"].includes(model)) {
    return (request: ModelRequest) =>
      Buffer.byteLength(request.prompt) + 64 + request.maxOutputTokens;
  }
  // Harmony uses o200k_base regular tokens with additional control tokens.
  // Count both actual message bodies and the entire JSON schema. Extra
  // padding covers serving/template tokens and boundary differences.
  const encoder = new Tiktoken(ranks);
  const count = (text: string) => encoder.encode(text, [], []).length;
  const framing = count(JSON.stringify(groqResponseFormat)) + 256;
  const cache = new Map<string, number>();
  return (request: ModelRequest) => {
    let input = cache.get(request.prompt);
    if (input === undefined) {
      input = groqMessages(request).reduce(
        (sum, message) => sum + count(message.content),
        framing,
      );
      cache.set(request.prompt, input);
    }
    return input + request.maxOutputTokens;
  };
}
