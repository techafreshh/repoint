import { blockedTargetDetail, failureFrom, hostOf, nonOkDetail, probe, ProbeError } from '../http.js';
import type { CheckTargetOptions, HealthResult } from '../types.js';
import { isLoginHost } from './login.js';

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const LOGIN_PATH = /(^|\/)(login|signin|sign-in|sign_in|consent|oauth2?)(\/|$)/i;

function isOk(status: number): boolean {
  return status >= 200 && status < 300;
}

function isLoginWall(url: URL): boolean {
  return isLoginHost(url) || LOGIN_PATH.test(url.pathname);
}

/**
 * Generic targets are probed cheaply first (HEAD) and only fall back to a
 * ranged GET when HEAD is unusable, so a normal page costs one small request.
 */
export async function checkGeneric(
  targetUrl: string,
  options: CheckTargetOptions = {},
): Promise<HealthResult> {
  try {
    const head = await probe(targetUrl, { ...options, method: 'HEAD', followRedirects: false });
    if (isOk(head.status)) return { status: 'ok', detail: 'reachable' };
    if (REDIRECT_STATUSES.has(head.status) && head.location !== null) {
      const next = new URL(head.location, head.url);
      const blocked = await blockedTargetDetail(next, options);
      if (blocked !== null) return { status: 'error', detail: blocked };
      if (isLoginWall(next)) return { status: 'warn', detail: `login required (${hostOf(next)})` };
      return { status: 'ok', detail: `redirects to ${hostOf(next)}` };
    }
  } catch (error) {
    if (error instanceof ProbeError && (error.kind === 'timeout' || error.kind === 'aborted')) {
      return failureFrom(error, options.timeoutMs);
    }
    // A HEAD that fails at the transport level may still be a live page; the
    // ranged GET below is the deciding probe.
  }

  try {
    const get = await probe(targetUrl, {
      ...options,
      method: 'GET',
      headers: { range: 'bytes=0-1023' },
      stopAt: isLoginHost,
    });
    if (get.blocked || isLoginWall(get.url)) {
      return { status: 'warn', detail: `login required (${hostOf(get.url)})` };
    }
    if (isOk(get.status)) return { status: 'ok', detail: 'reachable' };
    if (get.status === 404 || get.status === 410) {
      return { status: 'error', detail: `http ${get.status}` };
    }
    return { status: 'warn', detail: nonOkDetail(get) };
  } catch (error) {
    return failureFrom(error, options.timeoutMs);
  }
}
