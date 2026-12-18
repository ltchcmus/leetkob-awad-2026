import { gemini } from "./providers/gemini.ts";
import { groq, GROQ_BASE_URL, GROQ_MODELS } from "./providers/groq.ts";
import { nvidia, NVIDIA_BASE_URL } from "./providers/nvidia.ts";
import { ModelRouter, type SharedAdmission } from "./router.ts";
import type { CallLog, ModelProvider, RouterOptions } from "./types.ts";

type Environment = Readonly<Record<string, string | undefined>>;
const factories = { gemini, groq, nvidia };
type ProviderName = keyof typeof factories;
function isProvider(name: string): name is ProviderName {
  return Object.hasOwn(factories, name);
}

function positive(value: string | undefined, max: number) {
  if (!value || !/^\d+$/u.test(value)) return undefined;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 && n <= max ? n : undefined;
}

export function loadModelRouter(
  env: Environment = process.env,
  dependencies: {
    fetch?: typeof fetch;
    write?: (entry: CallLog) => unknown;
    wrapProvider?: (provider: ModelProvider) => ModelProvider;
    admission?: (provider: ModelProvider) => SharedAdmission;
  } = {},
): ModelRouter {
  const options: RouterOptions = {
    off: env.MODEL_OFF !== "0",
    timeoutMs: positive(env.LLM_TIMEOUT_MS, 30_000) ?? 30_000,
    maxAttempts: positive(env.LLM_MAX_ATTEMPTS, 3) ?? 3,
    maxOutputTokens: positive(env.LLM_MAX_OUTPUT_TOKENS, 8192) ?? 2048,
    maxLabCalls: positive(env.LLM_LAB_MAX_CALLS, 100_000) ?? 0,
    maxLabTokens: positive(env.LLM_LAB_MAX_TOKENS, 1_000_000_000) ?? 0,
    sensitiveValues: Object.keys(factories).map(
      (name) => env[name.toUpperCase() + "_API_KEY"] ?? "",
    ),
  };
  const disabled = () => new ModelRouter([], options, dependencies.write);
  if (
    options.off ||
    env.LLM_ALLOW_PAID !== "false" ||
    env.LLM_LAB_BUDGET_USD !== "0" ||
    !options.maxLabCalls ||
    !options.maxLabTokens
  )
    return disabled();
  for (const [key, max] of [
    ["LLM_TIMEOUT_MS", 30_000],
    ["LLM_MAX_ATTEMPTS", 3],
    ["LLM_MAX_OUTPUT_TOKENS", 8192],
  ] as const) {
    if (env[key] !== undefined && !positive(env[key], max)) return disabled();
  }
  const names = [env.LLM_PRIMARY, env.LLM_FALLBACK, env.LLM_FALLBACK_2].filter(
    (name): name is string => Boolean(name),
  );
  if (
    !env.LLM_PRIMARY ||
    !names.every(isProvider) ||
    new Set(names).size !== names.length
  )
    return disabled();
  const providers: ModelProvider[] = [];
  for (const name of names) {
    const prefix = name.toUpperCase();
    const model = env[prefix + "_MODEL"];
    const key = env[prefix + "_API_KEY"];
    const requestsPerMinute = positive(env[prefix + "_RPM"], 10_000);
    const requestsPerDay = positive(env[prefix + "_RPD"], 100_000);
    const tokensPerMinute = positive(env[prefix + "_TPM"], 100_000_000);
    const concurrency = positive(env[prefix + "_CONCURRENCY"], 32);
    const tokensPerDay = positive(env[prefix + "_TPD"], 1_000_000_000);
    if (
      env[prefix + "_FREE_VERIFIED_MODEL"] !== model ||
      !model ||
      !/^[\w./-]{1,160}$/u.test(model) ||
      !key ||
      !key.trim() ||
      !requestsPerMinute ||
      !requestsPerDay ||
      !tokensPerMinute ||
      (env[prefix + "_TPD"] !== undefined && !tokensPerDay) ||
      !concurrency
    )
      continue;
    if (
      name === "nvidia" &&
      env.NVIDIA_BASE_URL &&
      env.NVIDIA_BASE_URL !== NVIDIA_BASE_URL
    )
      continue;
    if (
      name === "groq" &&
      ((env.GROQ_BASE_URL && env.GROQ_BASE_URL !== GROQ_BASE_URL) ||
        !GROQ_MODELS.some((candidate) => candidate === model))
    )
      continue;
    const quota = {
      requestsPerMinute,
      requestsPerDay,
      tokensPerMinute,
      ...(tokensPerDay !== undefined && { tokensPerDay }),
      concurrency,
    };
    const factory = factories[name];
    const provider = factory(model, key, quota, dependencies.fetch);
    providers.push(
      dependencies.wrapProvider
        ? dependencies.wrapProvider(provider)
        : provider,
    );
  }
  return new ModelRouter(
    providers,
    { ...options, verifiedFreeProviders: providers.map((p) => p.id) },
    dependencies.write,
    providers.length === 1 && providers[0]?.id === "groq"
      ? dependencies.admission?.(providers[0])
      : undefined,
  );
}
