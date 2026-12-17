import { z } from 'zod';
import type { UserProfile } from './users.js';

export const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
export const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
export const GITHUB_USER_URL = 'https://api.github.com/user';
export const GITHUB_SCOPE = 'read:user';

const GITHUB_TIMEOUT_MS = 10_000;

/**
 * A GitHub failure that is safe to show a visitor: the message never contains
 * the authorization code, the client secret or the access token.
 */
export class GithubAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GithubAuthError';
  }
}

export interface AuthorizeUrlParams {
  clientId: string;
  callbackUrl: string;
  state: string;
}

export function buildAuthorizeUrl({ clientId, callbackUrl, state }: AuthorizeUrlParams): string {
  // Assembled by hand because URLSearchParams would serialize the scope as
  // "read%3Auser"; the OAuth contract names it literally as "read:user".
  return (
    `${GITHUB_AUTHORIZE_URL}?client_id=${encodeURIComponent(clientId)}` +
    `&redirect_uri=${encodeURIComponent(callbackUrl)}` +
    `&scope=${GITHUB_SCOPE}` +
    `&state=${encodeURIComponent(state)}`
  );
}

export interface TokenExchangeParams {
  clientId: string;
  clientSecret: string;
  code: string;
  callbackUrl: string;
}

const tokenResponse = z.object({ access_token: z.string().min(1) });

export async function exchangeCodeForToken(params: TokenExchangeParams): Promise<string> {
  const body = new URLSearchParams({
    client_id: params.clientId,
    client_secret: params.clientSecret,
    code: params.code,
    redirect_uri: params.callbackUrl,
  });

  let response: Response;
  try {
    response = await fetch(GITHUB_TOKEN_URL, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/x-www-form-urlencoded',
        'user-agent': 'Repoint',
      },
      body,
      signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
    });
  } catch {
    throw new GithubAuthError('Could not reach GitHub to exchange the sign-in code.');
  }

  if (!response.ok) {
    throw new GithubAuthError('GitHub rejected the sign-in code exchange.');
  }
  const parsed = tokenResponse.safeParse(await response.json().catch(() => null));
  if (!parsed.success) {
    throw new GithubAuthError('GitHub did not return an access token.');
  }
  return parsed.data.access_token;
}

const githubUser = z.object({
  id: z.number().int().positive(),
  login: z.string().min(1),
  name: z.string().nullish(),
  avatar_url: z.string().nullish(),
});

export async function fetchGithubUser(accessToken: string): Promise<UserProfile> {
  let response: Response;
  try {
    response = await fetch(GITHUB_USER_URL, {
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: 'application/vnd.github+json',
        'user-agent': 'Repoint',
        'x-github-api-version': '2022-11-28',
      },
      signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
    });
  } catch {
    throw new GithubAuthError('Could not reach GitHub to read your profile.');
  }

  if (!response.ok) {
    throw new GithubAuthError('GitHub could not return your profile.');
  }
  const parsed = githubUser.safeParse(await response.json().catch(() => null));
  if (!parsed.success) {
    throw new GithubAuthError('GitHub returned an unexpected profile.');
  }
  return {
    githubId: String(parsed.data.id),
    login: parsed.data.login,
    name: parsed.data.name ?? null,
    avatarUrl: parsed.data.avatar_url ?? null,
  };
}
