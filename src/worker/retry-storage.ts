import { setTimeout as delay } from "node:timers/promises";
import { observeWorker } from "../observability.ts";

/** Retries a local, rolled-back SQLite write. Callers keep external I/O outside it. */
export async function retryStorage<T>(
  write: () => T,
  operation: "model" | "sandbox",
): Promise<T> {
  const start = performance.now();
  let retried = false;
  for (;;) {
    try {
      const result = write();
      if (retried)
        observeWorker(
          `${operation}.storage.recovered`,
          performance.now() - start,
        );
      return result;
    } catch (error) {
      if (
        !(error instanceof Error) ||
        !("errcode" in error) ||
        (error.errcode !== 5 && error.errcode !== 6)
      )
        throw error;
      if (performance.now() - start >= 1500) {
        observeWorker(
          `${operation}.storage.exhausted`,
          performance.now() - start,
        );
        throw error;
      }
      retried = true;
      await delay(50);
    }
  }
}
