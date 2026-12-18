import type { ProviderQuotaSnapshot, Quota } from "./types.ts";

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

export class RateLimiter {
  private minute: { at: number; tokens: number }[] = [];
  private day: { at: number; tokens: number }[] = [];
  private active = 0;
  private activeTokens = 0;
  private providerCapacity: Partial<
    Record<"requests" | "tokens", { left: number; expires: number }>
  > = {};

  constructor(privateQuota: Quota) {
    this.quota = { ...privateQuota };
  }
  private readonly quota: Quota;

  observeProvider(snapshot: ProviderQuotaSnapshot, now: number) {
    for (const key of ["requests", "tokens"] as const) {
      const window = snapshot[key];
      if (!window) continue;
      const pending = key === "requests" ? this.active : this.activeTokens;
      const left = Math.max(0, window.remaining - pending);
      const expires = now + window.resetMs + 100;
      const previous = this.providerCapacity[key];
      // A concurrent response can carry an earlier observation. Within a
      // live window use it only to tighten the existing ceiling.
      this.providerCapacity[key] =
        previous && previous.expires > now
          ? {
              left: Math.min(left, previous.left),
              expires: Math.max(expires, previous.expires),
            }
          : { left, expires };
    }
  }

  private providerWaitUntil(tokens: number, now: number) {
    const { requests, tokens: providerTokens } = this.providerCapacity;
    return Math.max(
      now,
      requests && requests.left < 1 ? requests.expires : now,
      providerTokens && providerTokens.left < tokens
        ? providerTokens.expires
        : now,
    );
  }

  /** A completion can move this time forward by releasing unused capacity. */
  admissionAt(tokens: number, now: number): number {
    const day = this.day.filter((entry) => now - entry.at < DAY_MS);
    if (
      this.active >= this.quota.concurrency ||
      tokens > this.quota.tokensPerMinute ||
      day.length >= (this.quota.requestsPerDay ?? Infinity) ||
      day.reduce((sum, entry) => sum + entry.tokens, tokens) >
        (this.quota.tokensPerDay ?? Infinity)
    )
      return Infinity;
    const minute = this.minute.filter((entry) => now - entry.at < MINUTE_MS);
    const fits =
      minute.length < this.quota.requestsPerMinute &&
      minute.reduce((sum, entry) => sum + entry.tokens, tokens) <=
        this.quota.tokensPerMinute;
    const local = fits
      ? now
      : now + (this.minuteRetryDelay(tokens, now) ?? Infinity);
    return Math.max(local, this.providerWaitUntil(tokens, now));
  }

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
      this.providerWaitUntil(tokens, now) > now ||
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
    this.activeTokens += tokens;
    for (const key of ["requests", "tokens"] as const) {
      const window = this.providerCapacity[key];
      if (window && window.expires > now)
        window.left -= key === "requests" ? 1 : tokens;
    }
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
      this.activeTokens -= tokens;
    };
  }
}
