import { afterEach, expect, it, vi } from 'vitest';
import { createClient } from '../api/client';
import { matchEvidence, validateDecision } from '../lib/reviews';
import { validateSource, LIMITS } from '../lib/validation';

afterEach(() => vi.unstubAllGlobals());
function session() {
  const fetcher = vi.fn(
    async (_url: string, _init: RequestInit) => new Response('{}', { status: 200 }),
  );
  vi.stubGlobal('fetch', fetcher);
  const controller = new AbortController();
  const client = createClient({
    getToken: () => null,
    cookieAuth: true,
    getCsrfToken: () => 'synthetic-csrf',
    sessionSignal: controller.signal,
    onUnauthorized: vi.fn(),
    onInspect: vi.fn(),
  });
  return { client, fetcher, controller };
}
it('cookie GET includes session but never synthesizes a bearer credential', async () => {
  const { client, fetcher } = session();
  await client.getClasses();
  expect(fetcher.mock.calls[0]?.[1]).toMatchObject({
    credentials: 'include',
    redirect: 'error',
    cache: 'no-store',
  });
  expect(fetcher.mock.calls[0]?.[1]?.headers).not.toHaveProperty('Authorization');
  expect(fetcher.mock.calls[0]?.[1]?.headers).not.toHaveProperty('X-CSRF-Token');
});
it('cookie POST binds the CSRF token to Human Gate finalization', async () => {
  const { client, fetcher } = session();
  await client.freezeHumanGate(7);
  expect(fetcher.mock.calls[0]?.[1]).toMatchObject({
    method: 'POST',
    headers: { 'X-CSRF-Token': 'synthetic-csrf' },
    body: '{}',
  });
});
it('cookie PATCH protects account mutations with CSRF', async () => {
  const { client, fetcher } = session();
  await client.updateAccount('u', { disabled: true });
  expect(fetcher.mock.calls[0]?.[1]).toMatchObject({
    method: 'PATCH',
    headers: { 'X-CSRF-Token': 'synthetic-csrf' },
  });
});
it('cookie DELETE protects enrollment removal with CSRF', async () => {
  const { client, fetcher } = session();
  await client.removeStudent(1, 'student');
  expect(fetcher.mock.calls[0]?.[1]).toMatchObject({
    method: 'DELETE',
    headers: { 'X-CSRF-Token': 'synthetic-csrf' },
  });
});
it('logout aborts an in-flight cookie request without returning another account data', async () => {
  const { client, controller } = session();
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (_url, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal!.addEventListener(
            'abort',
            () => reject(new DOMException('aborted', 'AbortError')),
            { once: true },
          );
        }),
    ),
  );
  const pending = client.getReviews(1);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
});
it('anonymous version requests do not send a CSRF token', async () => {
  const { client, fetcher } = session();
  await client.getVersion();
  expect(fetcher.mock.calls[0]?.[1]?.headers).not.toHaveProperty('X-CSRF-Token');
});
it('UTF-8 source validation measures bytes rather than JS characters', () => {
  expect(validateSource('é'.repeat(LIMITS.sourceBytes / 2))).toBeNull();
  expect(validateSource('é'.repeat(LIMITS.sourceBytes / 2 + 1))).not.toBeNull();
});
it('evidence matching preserves indentation rather than accepting trimmed quotes', () => {
  expect(matchEvidence('  return 0;', { line: 1, text: 'return 0;' })).toBe('mismatch');
});
it('evidence references cannot use zero-based indexes', () => {
  expect(matchEvidence('return 0;', { line: 0, text: 'return 0;' })).toBe('mismatch');
});
it('CRLF evidence lines map to the original visible line', () => {
  expect(matchEvidence('a\r\nb\r\n', { line: 2, text: 'b' })).toBe('match');
});
it('missing source stays unverified rather than becoming a match', () => {
  expect(matchEvidence(undefined, { line: 1, text: 'x' })).toBe('no-source');
});
it('a violation decision requires source evidence', () => {
  expect(
    validateDecision({
      decision: 'violation',
      reason: 'reviewed',
      evidence: [],
      expectedVersion: 0,
    }).errors.length,
  ).toBeGreaterThan(0);
});
it('an excessive UTF-8 decision body is rejected independently of character limits', () => {
  expect(
    validateDecision({
      decision: 'pass',
      reason: 'é'.repeat(2000),
      evidence: [{ line: 1, text: 'x'.repeat(200) }],
      expectedVersion: 0,
    }).errors.length,
  ).toBeGreaterThan(0);
});
it('unsafe evidence line integers cannot be submitted as reviewed evidence', () => {
  expect(
    validateDecision({
      decision: 'violation',
      reason: 'reviewed',
      evidence: [{ line: Number.MAX_SAFE_INTEGER + 1, text: 'x' }],
      expectedVersion: 0,
    }).errors.length,
  ).toBeGreaterThan(0);
});
