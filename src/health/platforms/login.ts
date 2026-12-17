import { hostOf } from '../http.js';

// Hosts that only ever serve a sign-in, consent or error page. Best effort:
// the list covers the providers the product targets plus common enterprise
// identity hosts, and is never treated as authoritative.
const LOGIN_HOSTS = [
  'accounts.google.com',
  'consent.google.com',
  'consent.youtube.com',
  'login.microsoftonline.com',
  'login.live.com',
  'login.yahoo.com',
  'signin.aws.amazon.com',
];

export function isLoginHost(url: URL): boolean {
  const host = hostOf(url);
  return LOGIN_HOSTS.some((login) => host === login || host.endsWith(`.${login}`));
}
