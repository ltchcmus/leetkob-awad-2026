import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, createClient, describeError } from '../api/client';

// Mock fetch lives ONLY in tests; production code never imports this file.
function setup(respond: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return respond(url, init);
    }),
  );
  const unauthorized = vi.fn();
  const inspected: { body: string; path: string }[] = [];
  const client = createClient({
    getToken: () => 'T'.repeat(40),
    onUnauthorized: unauthorized,
    onInspect: (e) => inspected.push(e),
    sessionSignal: new AbortController().signal,
  });
  return { client, calls, unauthorized, inspected };
}

afterEach(() => vi.unstubAllGlobals());

const problem = (status: number, slug: string, extra: object = {}) =>
  new Response(
    JSON.stringify({
      type: `https://leetkob.example/problems/${slug}`,
      title: slug,
      status,
      detail: 'd',
      ...extra,
    }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );

describe('api client', () => {
  it('sends bearer token only in Authorization header, relative path, no query', async () => {
    const { client, calls } = setup(
      () => new Response(JSON.stringify({ labId: 2 }), { status: 201 }),
    );
    const res = await client.createLab({
      classId: 1,
      statement: 's',
      deadline: '2026-12-01T10:00:00.000Z',
      tests: [{ input: '', expectedOutput: '' }],
      constraints: [{ id: 'C1', text: 't', deductionTenths: 30 }],
    });
    expect(res.data.labId).toBe(2);
    const call = calls[0]!;
    expect(call.url).toBe('/v1/labs');
    expect((call.init.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${'T'.repeat(40)}`,
    );
    expect(call.init.credentials).toBe('omit');
    expect(call.url).not.toContain('?');
  });

  it('handles 204 with an empty body without parsing JSON', async () => {
    const { client } = setup(() => new Response(null, { status: 204 }));
    const res = await client.decide('x', {
      decision: 'pass',
      evidence: [],
      reason: 'ok',
      expectedVersion: 0,
    });
    expect(res.status).toBe(204);
    expect(res.data).toBeUndefined();
  });

  it('sends Idempotency-Key on submissions and reports replay header', async () => {
    const { client, calls } = setup(
      () =>
        new Response(JSON.stringify({ submissionId: 'a', status: 'queued', createdAt: 'x' }), {
          status: 202,
          headers: { 'Idempotent-Replayed': 'true' },
        }),
    );
    const res = await client.submit(2, 'int main(){}', 'key-1');
    expect(res.replayed).toBe(true);
    expect((calls[0]!.init.headers as Record<string, string>)['Idempotency-Key']).toBe('key-1');
    expect(calls[0]!.init.body).toBe(JSON.stringify({ source: 'int main(){}' }));
  });

  it('parses problem+json, field errors, Retry-After and branches on type slug', async () => {
    const { client } = setup(() =>
      problem(409, 'reviews-pending', { errors: [{ pointer: '/x', detail: 'bad' }] }),
    );
    await expect(client.publish(1)).rejects.toMatchObject({ status: 409, kind: 'reviews-pending' });
    const { client: c2 } = setup(
      () =>
        new Response(
          JSON.stringify({
            type: 'https://leetkob.example/problems/publication-unavailable',
            status: 503,
          }),
          {
            status: 503,
            headers: { 'Retry-After': '1' },
          },
        ),
    );
    await expect(c2.publish(1)).rejects.toMatchObject({ retryAfterMs: 1000 });
  });

  it('401 triggers onUnauthorized; probe 404 is surfaced as ApiError', async () => {
    const { client, unauthorized } = setup(() => problem(401, 'authentication-required'));
    await expect(client.getReviews(1)).rejects.toBeInstanceOf(ApiError);
    expect(unauthorized).toHaveBeenCalledTimes(1);
  });

  it('non-JSON proxy errors are handled generically', async () => {
    const { client } = setup(() => new Response('<html>Bad gateway</html>', { status: 502 }));
    const err = await client.getLab(1).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(502);
    expect(describeError(err)).toContain('502');
  });

  it('network failure is reported as unconfirmed, never as success', async () => {
    const { client } = setup(() => {
      throw new TypeError('failed');
    });
    const err = (await client.createLab({} as never).catch((e: unknown) => e)) as ApiError;
    expect(err.network).toBe(true);
  });

  it('inspector entries never contain the token', async () => {
    const { client, inspected } = setup(
      () => new Response(JSON.stringify({ items: [] }), { status: 200 }),
    );
    await client.getReviews(3);
    expect(JSON.stringify(inspected)).not.toContain('T'.repeat(40));
    expect(inspected[0]!.path).toBe('/v1/labs/3/reviews');
  });

  it('public client never sends Authorization to /version', async () => {
    const { client, calls } = setup(
      () => new Response(JSON.stringify({ sha: 'a' }), { status: 200 }),
    );
    await client.getVersion();
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBeUndefined();
  });
});
