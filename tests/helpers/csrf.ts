import type { FastifyInstance } from 'fastify';

/** Reads the session-bound CSRF token the way a JSON client would. */
export async function fetchCsrfToken(app: FastifyInstance, cookie: string): Promise<string> {
  const response = await app.inject({ method: 'GET', url: '/api/csrf', headers: { cookie } });
  if (response.statusCode !== 200) {
    throw new Error(`GET /api/csrf returned ${response.statusCode}: ${response.body}`);
  }
  return (response.json() as { csrfToken: string }).csrfToken;
}

/** Cookie plus matching header, ready to spread into inject headers. */
export async function csrfHeaders(app: FastifyInstance, cookie: string): Promise<Record<string, string>> {
  return { cookie, 'x-csrf-token': await fetchCsrfToken(app, cookie) };
}
