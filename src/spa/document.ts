import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SPA_INDEX = fileURLToPath(new URL('../../public/spa/index.html', import.meta.url));

/**
 * Per-response boot state for the SPA. It is delivered as a meta tag, never an
 * inline script: the CSP allows scripts only from 'self'.
 */
export interface SpaState {
  /** Why the sign-in attempt failed; the login card maps it to copy. */
  loginError?: 'state' | 'code' | 'oauth' | 'exchange' | 'rate';
}

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * The built document from `npm run build:spa`. Read per request rather than
 * cached so a rebuild in development is picked up without a restart.
 */
export function readSpaDocument(state?: SpaState): string {
  const html = readFileSync(SPA_INDEX, 'utf8');
  if (state === undefined || Object.keys(state).length === 0) return html;
  const meta = `<meta name="repoint-state" content="${escapeAttribute(JSON.stringify(state))}" />`;
  return html.replace('</head>', `${meta}\n  </head>`);
}
