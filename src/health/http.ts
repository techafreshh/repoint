import {
  assertPublicUrl,
  BlockedTargetError,
  blockedDetail,
  type AddressPolicyOptions,
} from '../security/ssrf.js';
import { createNodeFetch } from './node-fetch.js';
import type { CheckTargetOptions, FetchLike, HealthResult } from './types.js';

export const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export const DEFAULT_TIMEOUT_MS = 10_000;
export const MAX_REDIRECTS = 5;

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export type ProbeErrorKind = 'timeout' | 'network' | 'blocked' | 'aborted';

export class ProbeError extends Error {
  readonly kind: ProbeErrorKind;

  constructor(kind: ProbeErrorKind, message: string) {
    super(message);
    this.name = 'ProbeError';
    this.kind = kind;
  }
}

export interface ProbeResult {
  status: number;
  url: URL;
  location: string | null;
  blocked: boolean;
  tooManyRedirects: boolean;
}

export interface ProbeOptions extends CheckTargetOptions {
  method?: 'GET' | 'HEAD';
  headers?: Record<string, string>;
  followRedirects?: boolean;
  stopAt?: (url: URL) => boolean;
}

/**
 * Guards one URL against the outbound address policy. Returns the fixed,
 * non-leaking detail when it is blocked and null when it may be fetched.
 */
export async function blockedTargetDetail(
  url: URL,
  options: AddressPolicyOptions = {},
): Promise<string | null> {
  try {
    await assertPublicUrl(url, options);
    return null;
  } catch (error) {
    if (error instanceof BlockedTargetError) return blockedDetail(error.reason);
    throw error;
  }
}

export function hostOf(value: URL | string): string {
  const host = (value instanceof URL ? value.hostname : new URL(value).hostname).toLowerCase();
  return host.endsWith('.') ? host.slice(0, -1) : host;
}

/**
 * One cookie-less request with a single deadline shared by the whole redirect
 * chain. Redirects are followed by hand so a caller can inspect the final host
 * and refuse to fetch a login page it already recognizes.
 */
export async function probe(target: string | URL, options: ProbeOptions = {}): Promise<ProbeResult> {
  const policy: AddressPolicyOptions = { allowPrivateTargets: options.allowPrivateTargets };
  const fetchImpl: FetchLike = options.fetchImpl ?? createNodeFetch(policy);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const followRedirects = options.followRedirects ?? true;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const signal =
    options.signal === undefined
      ? controller.signal
      : AbortSignal.any([controller.signal, options.signal]);
  let current = new URL(target);
  let redirects = 0;

  try {
    for (;;) {
      if (aborted(options.signal)) throw new ProbeError('aborted', 'probe aborted');
      const blocked = await blockedTargetDetail(current, policy);
      if (blocked !== null) throw new ProbeError('blocked', blocked);
      let response: Response;
      try {
        response = await fetchImpl(current, {
          method: options.method ?? 'GET',
          redirect: 'manual',
          credentials: 'omit',
          signal,
          headers: {
            'user-agent': BROWSER_USER_AGENT,
            accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'accept-language': 'en-US,en;q=0.9',
            ...options.headers,
          },
        });
      } catch (error) {
        if (aborted(options.signal)) throw new ProbeError('aborted', 'probe aborted');
        if (controller.signal.aborted) throw new ProbeError('timeout', `timeout after ${timeoutMs}ms`);
        throw new ProbeError('network', networkCode(error));
      }

      await discardBody(response);
      if (response.url) current = new URL(response.url);

      if (options.stopAt?.(current)) {
        return { status: response.status, url: current, location: null, blocked: true, tooManyRedirects: false };
      }

      const location = response.headers.get('location');
      if (!followRedirects || !REDIRECT_STATUSES.has(response.status) || location === null) {
        return { status: response.status, url: current, location, blocked: false, tooManyRedirects: false };
      }
      if (redirects >= MAX_REDIRECTS) {
        return { status: response.status, url: current, location, blocked: false, tooManyRedirects: true };
      }

      const next = new URL(location, current);
      const blockedNext = await blockedTargetDetail(next, policy);
      if (blockedNext !== null) throw new ProbeError('blocked', blockedNext);
      // Checked before the next request: a known login host is never fetched.
      if (options.stopAt?.(next)) {
        return {
          status: response.status,
          url: next,
          location: next.toString(),
          blocked: true,
          tooManyRedirects: false,
        };
      }
      redirects += 1;
      current = next;
    }
  } finally {
    clearTimeout(timer);
  }
}

export function failureFrom(error: unknown, timeoutMs: number = DEFAULT_TIMEOUT_MS): HealthResult {
  if (error instanceof ProbeError && error.kind === 'aborted') {
    return { status: 'warn', detail: 'check aborted' };
  }
  if (error instanceof ProbeError && error.kind === 'timeout') {
    return { status: 'warn', detail: `timeout after ${timeoutMs}ms` };
  }
  if (error instanceof ProbeError && error.kind === 'blocked') {
    return { status: 'error', detail: error.message };
  }
  if (error instanceof ProbeError) {
    return { status: 'error', detail: `unreachable: ${error.message}` };
  }
  return { status: 'error', detail: 'unreachable: network error' };
}

export function nonOkDetail(result: ProbeResult): string {
  if (result.tooManyRedirects) return 'too many redirects';
  if (result.blocked) return `login required (${hostOf(result.url)})`;
  return `http ${result.status}`;
}

async function discardBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // The probe only needs the status line and headers; a body that cannot be
    // cancelled says nothing about target health.
  }
}

function aborted(signal: AbortSignal | undefined): boolean {
  // A helper, not `signal?.aborted === true` inline: TypeScript keeps the
  // loop-top narrowing across awaits, which would hide the post-await check.
  return signal?.aborted === true;
}

function networkCode(error: unknown): string {
  if (!(error instanceof Error)) return 'network error';
  const cause: unknown = error.cause;
  if (cause !== null && typeof cause === 'object' && 'code' in cause && typeof cause.code === 'string') {
    return cause.code;
  }
  if ('code' in error && typeof error.code === 'string') return error.code;
  return error.name === 'Error' ? 'network error' : error.name;
}
