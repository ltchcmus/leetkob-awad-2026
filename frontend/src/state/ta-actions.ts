import { useCallback, useRef, useState } from 'react';
import { isAbort } from '../api/client';
import { useData } from './data';
import { useClient } from './session';

/** Fetch the review queue for a lab (single outstanding request) and store it in session data. */
export function useReviewFetcher() {
  const client = useClient();
  const { setTa } = useData();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const inFlight = useRef(false);

  const refresh = useCallback(
    async (labId: number): Promise<boolean> => {
      if (inFlight.current) return false;
      inFlight.current = true;
      setLoading(true);
      try {
        const res = await client.getReviews(labId);
        const items = Array.isArray(res.data?.items) ? res.data.items : [];
        setTa((prev) => ({
          ...prev,
          reviews: { ...prev.reviews, [labId]: { items, fetchedAt: Date.now() } },
        }));
        setError(null);
        return true;
      } catch (e) {
        if (!isAbort(e)) setError(e);
        return false;
      } finally {
        inFlight.current = false;
        setLoading(false);
      }
    },
    [client, setTa],
  );
  return { refresh, loading, error, clearError: () => setError(null) };
}

export function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    // Browser timers clamp oversized delays incorrectly. Chain bounded slices.
    let remaining = ms;
    let timer: number;
    const finish = () => {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const schedule = () => {
      const interval = Math.min(remaining, 2_147_483_647);
      remaining -= interval;
      timer = window.setTimeout(remaining > 0 ? schedule : finish, interval);
    };
    signal.addEventListener('abort', finish, { once: true });
    schedule();
  });
}
