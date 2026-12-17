import { blockedTargetDetail, hostOf } from './http.js';
import { checkDrive } from './platforms/drive.js';
import { checkGeneric } from './platforms/generic.js';
import { checkLoom } from './platforms/loom.js';
import { checkYouTube } from './platforms/youtube.js';
import type { CheckTargetOptions, HealthResult } from './types.js';

type Platform = 'youtube' | 'drive' | 'loom' | 'generic';

function detectPlatform(host: string): Platform {
  if (host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com')) return 'youtube';
  if (host === 'drive.google.com' || host.endsWith('.drive.google.com')) return 'drive';
  if (host === 'loom.com' || host.endsWith('.loom.com')) return 'loom';
  return 'generic';
}

/**
 * The public health contract: never throws, every target gets an outcome.
 * Platform branches live in `platforms/`, never in a route handler.
 */
export async function checkTarget(
  url: string,
  options: CheckTargetOptions = {},
): Promise<HealthResult> {
  if (options.signal?.aborted === true) return { status: 'warn', detail: 'check aborted' };
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { status: 'error', detail: 'invalid url' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { status: 'error', detail: 'unsupported protocol' };
  }
  const blocked = await blockedTargetDetail(parsed, options);
  if (blocked !== null) return { status: 'error', detail: blocked };

  switch (detectPlatform(hostOf(parsed))) {
    case 'youtube':
      return checkYouTube(parsed.toString(), options);
    case 'drive':
      return checkDrive(parsed.toString(), options);
    case 'loom':
      return checkLoom(parsed.toString(), options);
    default:
      return checkGeneric(parsed.toString(), options);
  }
}
