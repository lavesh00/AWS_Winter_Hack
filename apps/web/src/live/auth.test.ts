import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { completeSignIn, decodeJwt, getIdToken, identityOf, signedIn } from "./auth";

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (claims: Record<string, unknown>) => `${b64({ alg: "RS256" })}.${b64(claims)}.sig`;

function stubBrowser(href: string) {
  const store = new Map<string, string>();
  const replaced: string[] = [];
  const u = new URL(href);
  vi.stubGlobal("sessionStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  vi.stubGlobal("window", { location: { href, origin: u.origin, pathname: u.pathname, assign: vi.fn() }, history: { replaceState: (_: unknown, __: string, url: string) => void replaced.push(url) } });
  return { store, replaced };
}

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

describe("reading a token", () => {
  it("reads the sub, e-mail and groups, including non-ASCII names", () => {
    const t = jwt({ sub: "u1", email: "d@x.in", "cognito:groups": ["KEEPER"], name: "दादी" });
    expect(identityOf(t)).toEqual({ sub: "u1", email: "d@x.in", groups: ["KEEPER"] });
    expect(decodeJwt(t).name).toBe("दादी");
  });
  it("no groups claim means no groups", () => expect(identityOf(jwt({ sub: "u" })).groups).toEqual([]));
  it("something that is not a JWT is an error, not a guess", () => expect(() => decodeJwt("nope")).toThrow());
});

describe("sign-in redirect", () => {
  it("does nothing when the page was not opened by a sign-in redirect", async () => {
    stubBrowser("https://app.example/");
    expect(await completeSignIn()).toBe(false);
  });

  it("refuses a redirect whose state does not match what this tab started, and never calls the token endpoint", async () => {
    const b = stubBrowser("https://app.example/?code=abc&state=forged");
    b.store.set("thodasa.pkce.v1", JSON.stringify({ verifier: "v", state: "real" }));
    const f = vi.fn(); vi.stubGlobal("fetch", f);
    await expect(completeSignIn()).rejects.toThrow(/not started from this page/);
    expect(f).not.toHaveBeenCalled();
    expect(b.replaced[0]).toBe("/"); // the one-time code is gone from the address bar even on failure
    expect(signedIn()).toBe(false);
  });

  it("refuses a redirect when this tab never started a sign-in", async () => {
    stubBrowser("https://app.example/?code=abc&state=s");
    vi.stubGlobal("fetch", vi.fn());
    await expect(completeSignIn()).rejects.toThrow();
  });

  it("exchanges the code with the PKCE verifier and keeps the tokens for this tab only", async () => {
    const b = stubBrowser("https://app.example/play?code=abc&state=s1#/x");
    b.store.set("thodasa.pkce.v1", JSON.stringify({ verifier: "ver123", state: "s1" }));
    const id = jwt({ sub: "u1", exp: Math.floor(Date.now() / 1000) + 3600 });
    const f = vi.fn(async () => new Response(JSON.stringify({ id_token: id, refresh_token: "r1" }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    expect(await completeSignIn()).toBe(true);
    const [, init] = f.mock.calls[0] as unknown as [string, { body: string }];
    const body = new URLSearchParams(init.body);
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code_verifier")).toBe("ver123");
    expect(body.get("code")).toBe("abc");
    expect(body.has("client_secret")).toBe(false); // a browser app holds no secret
    expect(b.replaced[0]).toBe("/play#/x");
    expect(await getIdToken()).toBe(id);
  });
});

describe("keeping the token fresh", () => {
  const seed = (b: ReturnType<typeof stubBrowser>, exp: number, refresh?: string) =>
    b.store.set("thodasa.auth.v1", JSON.stringify({ id: jwt({ sub: "u", exp: Math.floor(exp / 1000) }), refresh, exp }));

  it("hands back a token that is still good without a network call", async () => {
    const b = stubBrowser("https://app.example/");
    seed(b, Date.now() + 600_000, "r");
    const f = vi.fn(); vi.stubGlobal("fetch", f);
    expect(await getIdToken()).toBeTruthy();
    expect(f).not.toHaveBeenCalled();
  });

  it("refreshes one that is about to expire, and keeps the refresh token Cognito does not re-send", async () => {
    const b = stubBrowser("https://app.example/");
    seed(b, Date.now() + 10_000, "keep-me");
    const fresh = jwt({ sub: "u", exp: Math.floor(Date.now() / 1000) + 3600 });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id_token: fresh }), { status: 200 })));
    expect(await getIdToken()).toBe(fresh);
    expect(JSON.parse(b.store.get("thodasa.auth.v1")!).refresh).toBe("keep-me");
  });

  it("signs out when the refresh is refused, rather than looping on a dead token", async () => {
    const b = stubBrowser("https://app.example/");
    seed(b, Date.now() - 1000, "dead");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 400 })));
    expect(await getIdToken()).toBeNull();
    expect(signedIn()).toBe(false);
  });

  it("an expired token with no refresh token means signed out", async () => {
    const b = stubBrowser("https://app.example/");
    seed(b, Date.now() - 1000);
    expect(await getIdToken()).toBeNull();
  });
});
