import { failureFrom, hostOf, nonOkDetail, probe, type ProbeResult } from '../http.js';
import type { CheckTargetOptions, HealthResult } from '../types.js';
import { isLoginHost } from './login.js';

export async function checkYouTube(
  targetUrl: string,
  options: CheckTargetOptions = {},
): Promise<HealthResult> {
  const oembed = new URL('https://www.youtube.com/oembed');
  oembed.searchParams.set('url', targetUrl);
  oembed.searchParams.set('format', 'json');

  try {
    const result = await probe(oembed, {
      ...options,
      headers: { accept: 'application/json' },
      stopAt: isLoginHost,
    });
    return classify(result);
  } catch (error) {
    return failureFrom(error, options.timeoutMs);
  }
}

function classify(result: ProbeResult): HealthResult {
  if (result.blocked) return { status: 'warn', detail: `login required (${hostOf(result.url)})` };
  if (result.status === 200) return { status: 'ok', detail: 'video reachable' };
  if (result.status === 401 || result.status === 403) return { status: 'warn', detail: 'private' };
  if (result.status === 404) return { status: 'error', detail: 'deleted' };
  return { status: 'warn', detail: nonOkDetail(result) };
}
