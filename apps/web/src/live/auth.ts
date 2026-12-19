// Sign-in through the Cognito hosted page with the authorization-code flow and PKCE. The app never sees a password and
// holds no secret. Tokens live in sessionStorage, so closing the tab signs you out.
import { COGNITO, DEV_AUTH } from "./config";

const TOKENS = "thodasa.auth.v1";
const PKCE = "thodasa.pkce.v1";

export interface Tokens { id: string; refresh?: string; exp: number }
export interface Identity { sub: string; email: string; groups: string[] }

const redirectUri = () => window.location.origin + window.location.pathname;

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  u.forEach((b) => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeJwt(token: string): Record<string, unknown> {
  const part = token.split(".")[1];
  if (!part) throw new Error("not a JWT");
  const json = decodeURIComponent(atob(part.replace(/-/g, "+").replace(/_/g, "/")).split("").map((c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0")).join(""));
  return JSON.parse(json);
}

export function identityOf(token: string): Identity {
  const c = decodeJwt(token);
  const groups = Array.isArray(c["cognito:groups"]) ? (c["cognito:groups"] as string[]) : [];
  return { sub: String(c.sub ?? ""), email: String(c.email ?? ""), groups };
}

function save(t: Tokens) { sessionStorage.setItem(TOKENS, JSON.stringify(t)); }
function stored(): Tokens | null {
  try { return JSON.parse(sessionStorage.getItem(TOKENS) ?? "null") as Tokens | null; } catch { return null; }
}

function toTokens(r: { id_token: string; refresh_token?: string }, keepRefresh?: string): Tokens {
  const exp = Number(decodeJwt(r.id_token).exp) * 1000;
  return { id: r.id_token, refresh: r.refresh_token ?? keepRefresh, exp };
}

async function tokenCall(params: Record<string, string>): Promise<{ id_token: string; refresh_token?: string }> {
  const res = await fetch(`${COGNITO.domain}/oauth2/token`, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(params).toString(),
  });
  if (!res.ok) throw new Error(`Sign-in failed (${res.status}).`);
  return res.json();
}

/** Send the browser to the hosted sign-in page. */
export async function beginSignIn(): Promise<void> {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
  sessionStorage.setItem(PKCE, JSON.stringify({ verifier, state }));
  const q = new URLSearchParams({
    response_type: "code", client_id: COGNITO.clientId, redirect_uri: redirectUri(), scope: "openid email profile",
    code_challenge_method: "S256", code_challenge: challenge, state,
  });
  window.location.assign(`${COGNITO.domain}/oauth2/authorize?${q}`);
}

/** If the page was opened by the sign-in redirect (?code=...&state=...), finish it. Returns true when tokens were stored. */
export async function completeSignIn(): Promise<boolean> {
  const url = new URL(window.location.href);
  const code = url.searchParams.get("code");
  if (!code) return false;
  const returnedState = url.searchParams.get("state");
  const saved = JSON.parse(sessionStorage.getItem(PKCE) ?? "null") as { verifier: string; state: string } | null;
  sessionStorage.removeItem(PKCE);
  url.searchParams.delete("code"); url.searchParams.delete("state");
  window.history.replaceState({}, "", url.pathname + url.search + url.hash); // the code is single-use: never leave it in the address bar
  if (!saved || !returnedState || saved.state !== returnedState) throw new Error("Sign-in was not started from this page. Try again."); // CSRF check
  const r = await tokenCall({ grant_type: "authorization_code", client_id: COGNITO.clientId, code, redirect_uri: redirectUri(), code_verifier: saved.verifier });
  save(toTokens(r));
  return true;
}

/** A valid ID token, refreshing it when it is about to expire. Null when signed out. */
export async function getIdToken(): Promise<string | null> {
  const t = stored();
  if (!t) return null;
  if (t.exp - Date.now() > 60_000) return t.id;
  if (!t.refresh) { sessionStorage.removeItem(TOKENS); return null; }
  try {
    const r = await tokenCall({ grant_type: "refresh_token", client_id: COGNITO.clientId, refresh_token: t.refresh });
    const next = toTokens(r, t.refresh);
    save(next);
    return next.id;
  } catch { sessionStorage.removeItem(TOKENS); return null; }
}

/**
 * Swap the ID token for a new one right now, even if the old one has not expired. The server may have changed this person's
 * Cognito group (creating or joining a family does), and the group is read from the token, so only a fresh token carries it.
 * Returns false when there is no refresh token or Cognito refuses; the caller then falls back to "sign in again".
 */
export async function forceRefresh(): Promise<boolean> {
  const t = stored();
  if (!t?.refresh) return false;
  try {
    const r = await tokenCall({ grant_type: "refresh_token", client_id: COGNITO.clientId, refresh_token: t.refresh });
    save(toTokens(r, t.refresh));
    return true;
  } catch { return false; }
}

export const signedIn = () => stored() !== null;

export function signOut(): void {
  sessionStorage.removeItem(TOKENS);
  if (!DEV_AUTH && COGNITO.domain) window.location.assign(`${COGNITO.domain}/logout?client_id=${COGNITO.clientId}&logout_uri=${encodeURIComponent(redirectUri())}`);
  else window.location.reload();
}

/** Force a fresh token on the next call, e.g. after the server changed this person's role. */
export function dropTokens(): void { sessionStorage.removeItem(TOKENS); }
