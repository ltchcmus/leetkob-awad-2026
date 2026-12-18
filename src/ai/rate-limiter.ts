import type { Quota } from "./types.ts";

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

export class RateLimiter {
  private minute: { at: number; tokens: number }[] = [];
  private day: { at: number; tokens: number }[] = [];
  private active = 0;

  constructor(privateQuota: Quota) {
    this.quota = { ...privateQuota };
  }
  private readonly quota: Quota;

  /** Earliest minute-window expiry that can admit this reservation. */
  minuteRetryDelay(tokens: number, now: number): number | undefined {
    if (
      this.active >= this.quota.concurrency ||
      tokens > this.quota.tokensPerMinute
    )
      return;

    const day = this.day.filter((entry) => now - entry.at < DAY_MS);
    if (
      day.length >= (this.quota.requestsPerDay ?? Infinity) ||
      day.reduce((sum, entry) => sum + entry.tokens, tokens) >
        (this.quota.tokensPerDay ?? Infinity)
    )
      return;

    const minute = this.minute.filter((entry) => now - entry.at < MINUTE_MS);
    let remainingRequests = minute.length;
    let remainingTokens = minute.reduce(
      (sum, entry) => sum + entry.tokens,
      tokens,
    );
    for (const entry of minute) {
      remainingRequests--;
      remainingTokens -= entry.tokens;
      if (
        remainingRequests < this.quota.requestsPerMinute &&
        remainingTokens <= this.quota.tokensPerMinute
      )
        return entry.at + MINUTE_MS - now;
    }
  }

  reserve(
    tokens: number,
    now: number,
  ): ((measuredTokens?: number, undispatched?: boolean) => void) | undefined {
    this.minute = this.minute.filter((entry) => now - entry.at < MINUTE_MS);
    this.day = this.day.filter((entry) => now - entry.at < DAY_MS);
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
    return (measuredTokens, undispatched) => {
      if (released) return;
      released = true;
      if (undispatched) {
        this.minute = this.minute.filter((reserved) => reserved !== entry);
        this.day = this.day.filter((reserved) => reserved !== entry);
      }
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
