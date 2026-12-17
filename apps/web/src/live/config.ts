// Live mode is on when VITE_API_URL is set. Without it the app is the browser-only Judge Demo sandbox, unchanged.
//
//   VITE_API_URL            https://<api-id>.execute-api.<region>.amazonaws.com   (or http://localhost:8787 for the local API)
//   VITE_DEV_AUTH=true      only with the local API: the persona picker signs in as dadi / riya / kabir. Never set against AWS.
//   VITE_COGNITO_DOMAIN     https://<prefix>.auth.<region>.amazoncognito.com      (hosted sign-in page)
//   VITE_COGNITO_CLIENT_ID  the web app client id (no secret)
//   VITE_FAMILY_ID          optional: skip the family picker (dev)
const env = import.meta.env as Record<string, string | undefined>;

export const API_URL = (env.VITE_API_URL ?? "").replace(/\/$/, "");
export const LIVE = API_URL !== "";
export const DEV_AUTH = LIVE && env.VITE_DEV_AUTH === "true";
export const COGNITO = {
  domain: (env.VITE_COGNITO_DOMAIN ?? "").replace(/\/$/, ""),
  clientId: env.VITE_COGNITO_CLIENT_ID ?? "",
};
export const FAMILY_OVERRIDE = env.VITE_FAMILY_ID ?? "";

/** What is missing for live mode to work, in words. Empty when it is ready to go. */
export function configProblems(): string[] {
  if (!LIVE) return [];
  const out: string[] = [];
  if (!DEV_AUTH && !COGNITO.domain) out.push("VITE_COGNITO_DOMAIN is not set.");
  if (!DEV_AUTH && !COGNITO.clientId) out.push("VITE_COGNITO_CLIENT_ID is not set.");
  if (DEV_AUTH && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(API_URL)) out.push("VITE_DEV_AUTH is only allowed with a localhost API.");
  return out;
}
