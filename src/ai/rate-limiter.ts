import type { Quota } from "./types.ts";

export class RateLimiter {
  private minute: { at: number; tokens: number }[] = [];
  private day: { at: number; tokens: number }[] = [];
  private active = 0;

  constructor(privateQuota: Quota) {
    this.quota = { ...privateQuota };
  }
  private readonly quota: Quota;

  reserve(
    tokens: number,
    now: number,
  ): ((measuredTokens?: number) => void) | undefined {
    this.minute = this.minute.filter((entry) => now - entry.at < 60_000);
    this.day = this.day.filter((entry) => now - entry.at < 86_400_000);
    if (
      this.active >= this.quota.concurrency ||
      this.minute.length >= this.quota.requestsPerMinute ||
      this.day.length >= (this.quota.requestsPerDay ?? Infinity) ||
      this.day.reduce((sum, entry) => sum + entry.tokens, tokens) >
        (this.quota.tokensPerDay ?? Infinity) ||
      this.minute.reduce((sum, entry) => sum + entry.tokens, tokens) >
        this.quota.tokensPerMinute
    )
      return;
    const entry = { at: now, tokens };
    this.minute.push(entry);
    if (
      this.quota.requestsPerDay !== undefined ||
      this.quota.tokensPerDay !== undefined
    )
      this.day.push(entry);
    this.active++;
    let released = false;
    return (measuredTokens) => {
      if (released) return;
      released = true;
      if (
        measuredTokens !== undefined &&
        Number.isSafeInteger(measuredTokens) &&
        measuredTokens >= 0
      )
        entry.tokens = measuredTokens;
      this.active--;
    };
  }
}
