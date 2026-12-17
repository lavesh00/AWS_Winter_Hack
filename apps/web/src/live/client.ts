import { API_URL } from "./config";

/** An error from the API, in the shape contracts/openapi.yaml promises: { error: { code, message, retryable, manualPath? }, requestId }. */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public retryable = false, public manualPath?: string, public requestId?: string) {
    super(message);
  }
}

type TokenFn = () => Promise<string | null>;
let tokenFn: TokenFn = async () => null;
let family = "";

export const setTokenProvider = (f: TokenFn) => { tokenFn = f; };
/** Asked to fetch a fresh token when the server says the one we hold is missing a role it just granted. True if it did. */
let refreshFn: () => Promise<boolean> = async () => false;
export const setRefreshProvider = (f: () => Promise<boolean>) => { refreshFn = f; };
export const setFamily = (f: string) => { family = f; };
export const getFamily = () => family;

export const NOT_MODIFIED = Symbol("not-modified");

export interface CallOpts {
  /** Send X-Family-Id. Default true; false for routes that are not family-scoped (create, join, list mine). */
  family?: boolean;
  /** Idempotency-Key for this call. Pass the same value to retry safely. Default: a fresh one on every POST/PUT/PATCH/DELETE. */
  idem?: string | false;
  etag?: string;
  signal?: AbortSignal;
  /** Internal: set on the one automatic retry after a token refresh, so it cannot loop. */
  retried?: boolean;
}

export interface Reply<T> { data: T; etag: string | null }

/** One request. Throws ApiError; never returns an error body as data. */
export async function request<T = unknown>(method: string, path: string, body?: unknown, o: CallOpts = {}): Promise<Reply<T> | typeof NOT_MODIFIED> {
  const headers: Record<string, string> = { accept: "application/json" };
  const token = await tokenFn();
  if (token) headers.authorization = `Bearer ${token}`;
  if (o.family !== false) {
    if (!family) throw new ApiError(400, "NO_FAMILY", "Choose or create a family first.");
    headers["x-family-id"] = family;
  }
  if (method !== "GET" && o.idem !== false) headers["idempotency-key"] = o.idem ?? crypto.randomUUID();
  if (body !== undefined) headers["content-type"] = "application/json";
  if (o.etag) headers["if-none-match"] = o.etag;

  let res: Response;
  try {
    res = await fetch(API_URL + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: o.signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, "NETWORK", "Could not reach the server. Check your connection and try again.", true);
  }
  if (res.status === 304) return NOT_MODIFIED;
  if (res.status === 204) return { data: undefined as T, etag: null };
  const text = await res.text();
  let json: unknown = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not JSON: handled below */ }
  if (!res.ok) {
    // The role was granted after this token was issued (new family, new invite). A fresh token has it: get one and try once more.
    if (res.status === 403 && !o.retried && (json as { error?: { code?: string } } | null)?.error?.code === "STALE_ROLE" && await refreshFn()) {
      return request<T>(method, path, body, { ...o, retried: true });
    }
    const e = (json as { error?: { code?: string; message?: string; retryable?: boolean; manualPath?: string }; requestId?: string } | null);
    throw new ApiError(res.status, e?.error?.code ?? "ERROR", e?.error?.message ?? `The server answered ${res.status}.`, e?.error?.retryable ?? false, e?.error?.manualPath, e?.requestId);
  }
  return { data: json as T, etag: res.headers.get("etag") };
}

/** Convenience: the data, or throws. A 304 is only possible when the caller passed an etag, so it is not a case here. */
export async function api<T = unknown>(method: string, path: string, body?: unknown, o: CallOpts = {}): Promise<T> {
  const r = await request<T>(method, path, body, o);
  if (r === NOT_MODIFIED) throw new ApiError(304, "NOT_MODIFIED", "Nothing changed.");
  return r.data;
}
