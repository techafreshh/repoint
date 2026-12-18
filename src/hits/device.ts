export type DeviceClass = 'mobile' | 'tablet' | 'desktop' | 'bot';

export interface UserAgentFamily {
  deviceClass: DeviceClass;
  family: string;
}

// Coarse, best-effort UA heuristics. Named bot rules and their stored names
// arrive with the bot-detection issue; this lap only needs a stable family
// token for the visitor hash and a device class for the raw row.
const BOT_PATTERN =
  /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|headlesschrome|curl|wget|python-requests|go-http-client|node-fetch|axios|httpie|postmanruntime/i;
const TABLET_PATTERN = /kindle|silk|playbook|tablet/i;
const GENERIC_MOBILE_PATTERN = /windows phone|iemobile|blackberry|bb10|opera mini|mobile/i;

export function classifyUserAgent(userAgent: string | undefined): UserAgentFamily {
  const ua = userAgent ?? '';
  if (BOT_PATTERN.test(ua)) return { deviceClass: 'bot', family: 'bot' };
  if (/ipad/i.test(ua)) return { deviceClass: 'tablet', family: 'ios-tablet' };
  if (TABLET_PATTERN.test(ua)) return { deviceClass: 'tablet', family: 'tablet' };
  if (/android/i.test(ua)) {
    return /mobile/i.test(ua)
      ? { deviceClass: 'mobile', family: 'android-phone' }
      : { deviceClass: 'tablet', family: 'android-tablet' };
  }
  if (/iphone|ipod/i.test(ua)) return { deviceClass: 'mobile', family: 'ios-phone' };
  if (GENERIC_MOBILE_PATTERN.test(ua)) return { deviceClass: 'mobile', family: 'mobile' };
  return { deviceClass: 'desktop', family: 'desktop' };
}
