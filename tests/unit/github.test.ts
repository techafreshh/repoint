import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildAuthorizeUrl,
  exchangeCodeForToken,
  fetchGithubUser,
  GithubAuthError,
} from '../../src/auth/github.js';

const CALLBACK = 'https://repoint.example.com/auth/github/callback';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

async function authError(promise: Promise<unknown>): Promise<GithubAuthError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(GithubAuthError);
    return error as GithubAuthError;
  }
  throw new Error('expected the call to fail with GithubAuthError');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('buildAuthorizeUrl', () => {
  it('encodes the callback and state but keeps the scope literal', () => {
    const url = buildAuthorizeUrl({ clientId: 'client id', callbackUrl: CALLBACK, state: 'state/value' });

    expect(url.startsWith('https://github.com/login/oauth/authorize?')).toBe(true);
    expect(url).toContain('scope=read:user');
    expect(url).not.toContain('scope=read%3Auser');
    expect(url).toContain(`redirect_uri=${encodeURIComponent(CALLBACK)}`);

    const parsed = new URL(url);
    expect(parsed.searchParams.get('client_id')).toBe('client id');
    expect(parsed.searchParams.get('redirect_uri')).toBe(CALLBACK);
    expect(parsed.searchParams.get('scope')).toBe('read:user');
    expect(parsed.searchParams.get('state')).toBe('state/value');
  });
});

describe('exchangeCodeForToken', () => {
  it('posts the code to GitHub and returns the access token', async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    vi.stubGlobal('fetch', async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return json({ access_token: 'gho_test' });
    });

    const token = await exchangeCodeForToken({
      clientId: 'cid',
      clientSecret: 'csecret',
      code: 'the-code',
      callbackUrl: CALLBACK,
    });

    expect(token).toBe('gho_test');
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.url).toBe('https://github.com/login/oauth/access_token');
    expect(call.init?.method).toBe('POST');
    expect(call.init?.headers).toMatchObject({ accept: 'application/json' });
    const body = String(call.init?.body);
    expect(body).toContain('code=the-code');
    expect(body).toContain(`redirect_uri=${encodeURIComponent(CALLBACK)}`);
    expect(call.init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('never puts the code, secret or token in the error message', async () => {
    vi.stubGlobal('fetch', async () => json({ error: 'bad_verification_code' }, 401));

    const error = await authError(
      exchangeCodeForToken({
        clientId: 'cid',
        clientSecret: 'super-secret',
        code: 'super-code',
        callbackUrl: CALLBACK,
      }),
    );

    expect(error.message).not.toContain('super-secret');
    expect(error.message).not.toContain('super-code');
  });

  it('fails when GitHub answers without an access token', async () => {
    vi.stubGlobal('fetch', async () => json({ error: 'bad_verification_code' }));
    await expect(
      exchangeCodeForToken({ clientId: 'cid', clientSecret: 'cs', code: 'c', callbackUrl: CALLBACK }),
    ).rejects.toBeInstanceOf(GithubAuthError);
  });

  it('fails when the network is unreachable', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('ECONNREFUSED');
    });
    await expect(
      exchangeCodeForToken({ clientId: 'cid', clientSecret: 'cs', code: 'c', callbackUrl: CALLBACK }),
    ).rejects.toBeInstanceOf(GithubAuthError);
  });
});

describe('fetchGithubUser', () => {
  it('maps the GitHub profile and sends the bearer token', async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    vi.stubGlobal('fetch', async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return json({ id: 42, login: 'octocat', name: 'Mona Lisa', avatar_url: 'https://avatars.example/42' });
    });

    const profile = await fetchGithubUser('gho_test');

    expect(profile).toEqual({
      githubId: '42',
      login: 'octocat',
      name: 'Mona Lisa',
      avatarUrl: 'https://avatars.example/42',
    });
    const call = calls[0]!;
    expect(call.url).toBe('https://api.github.com/user');
    expect(call.init?.headers).toMatchObject({ authorization: 'Bearer gho_test' });
  });

  it('maps absent optional fields to null', async () => {
    vi.stubGlobal('fetch', async () => json({ id: 7, login: 'minimal' }));
    await expect(fetchGithubUser('token')).resolves.toEqual({
      githubId: '7',
      login: 'minimal',
      name: null,
      avatarUrl: null,
    });
  });

  it('fails on a non-ok response without leaking the token', async () => {
    vi.stubGlobal('fetch', async () => json({ message: 'Bad credentials' }, 401));
    const error = await authError(fetchGithubUser('gho_secret_token'));
    expect(error.message).not.toContain('gho_secret_token');
  });

  it('fails on an unexpected payload', async () => {
    vi.stubGlobal('fetch', async () => json({ login: 'no-id' }));
    await expect(fetchGithubUser('token')).rejects.toBeInstanceOf(GithubAuthError);
  });
});
