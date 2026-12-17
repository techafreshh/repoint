import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { createGuardedLookup, type AddressPolicyOptions } from '../security/ssrf.js';
import type { FetchLike } from './types.js';

function headerRecord(headers: RequestInit['headers']): Record<string, string> {
  if (headers === undefined) return {};
  if (headers instanceof Headers) return Object.fromEntries(headers.entries());
  if (Array.isArray(headers)) return Object.fromEntries(headers);
  return Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [
      name,
      typeof value === 'string' ? value : value.join(', '),
    ]),
  );
}

function responseHeaders(headers: NodeJS.Dict<string | string[]>): Headers {
  const result = new Headers();
  for (const [name, value] of Object.entries(headers)) {
    if (value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) result.append(name, item);
  }
  return result;
}

/**
 * The production probe transport. It replaces global fetch so the addresses
 * Node actually connects to pass through `createGuardedLookup`; that closes
 * the window between the URL pre-check and the socket (DNS rebinding).
 */
export function createNodeFetch(options: AddressPolicyOptions = {}): FetchLike {
  return (input, init = {}) =>
    new Promise<Response>((resolve, reject) => {
      const url = new URL(input instanceof URL ? input.href : input);
      const request = (url.protocol === 'https:' ? httpsRequest : httpRequest)(
        url,
        {
          method: init.method ?? 'GET',
          headers: headerRecord(init.headers),
          lookup: createGuardedLookup(options),
          signal: init.signal ?? undefined,
        },
        (response) => {
          // Probes only need the status line and headers; never buffer a body.
          response.resume();
          resolve(
            new Response(null, {
              status: response.statusCode ?? 502,
              headers: responseHeaders(response.headers),
            }),
          );
        },
      );
      request.on('error', reject);
      request.end();
    });
}
