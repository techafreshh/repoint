import { failureFrom, hostOf, nonOkDetail, probe, type ProbeResult } from '../http.js';
import type { CheckTargetOptions, HealthResult } from '../types.js';
import { isLoginHost } from './login.js';

export async function checkDrive(
  targetUrl: string,
  options: CheckTargetOptions = {},
): Promise<HealthResult> {
  try {
    const result = await probe(targetUrl, { ...options, method: 'GET', stopAt: isLoginHost });
    return classify(result);
  } catch (error) {
    return failureFrom(error, options.timeoutMs);
  }
}

function classify(result: ProbeResult): HealthResult {
  const host = hostOf(result.url);
  // The final host wins over the status: a 200 or 403 sign-in page still means
  // the file is not publicly reachable.
  if (host === 'accounts.google.com') return { status: 'warn', detail: 'restricted' };
  if (result.blocked) return { status: 'warn', detail: `login required (${host})` };
  if (result.status === 200) return { status: 'ok', detail: 'file reachable' };
  if (result.status === 403) return { status: 'warn', detail: 'access denied' };
  if (result.status === 404) return { status: 'error', detail: 'deleted' };
  return { status: 'warn', detail: nonOkDetail(result) };
}
