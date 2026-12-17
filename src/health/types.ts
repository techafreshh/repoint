export type HealthStatus = 'ok' | 'warn' | 'error';

export interface HealthResult {
  status: HealthStatus;
  detail: string;
}

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

export interface CheckTargetOptions {
  timeoutMs?: number;
  fetchImpl?: FetchLike;
}
