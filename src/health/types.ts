export type HealthStatus = 'ok' | 'warn' | 'error';

export interface HealthResult {
  status: HealthStatus;
  detail: string;
}

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

export type CheckFn = (url: string, options?: CheckTargetOptions) => Promise<HealthResult>;

export interface CheckTargetOptions {
  timeoutMs?: number;
  fetchImpl?: FetchLike;
  /** Cancels an in-flight probe; a cancelled check is never a stored health outcome. */
  signal?: AbortSignal;
  /** Test-only: local fixtures listen on loopback; production never sets it. */
  allowPrivateTargets?: boolean;
}
