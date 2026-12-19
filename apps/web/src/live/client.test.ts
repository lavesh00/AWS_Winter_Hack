import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, NOT_MODIFIED, api, request, setFamily, setTokenProvider } from "./client";

type Call = { url: string; init: RequestInit & { headers: Record<string, string> } };
function stub(reply: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: Call["init"]) => { calls.push({ url, init }); return reply(); }));
  return calls;
}
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

afterEach(() => { vi.unstubAllGlobals(); setFamily(""); setTokenProvider(async () => null); });

describe("API client", () => {
  it("sends the token and the family, and a fresh idempotency key on every write but never on a read", async () => {
    setTokenProvider(async () => "tok"); setFamily("fam1");
    const calls = stub(() => json({}));
    await api("GET", "/quests");
    await api("POST", "/rooms", { questId: "q" });
    await api("POST", "/rooms", { questId: "q" });
    expect(calls[0].init.headers.authorization).toBe("Bearer tok");
    expect(calls[0].init.headers["x-family-id"]).toBe("fam1");
    expect(calls[0].init.headers["idempotency-key"]).toBeUndefined();
    const k1 = calls[1].init.headers["idempotency-key"], k2 = calls[2].init.headers["idempotency-key"];
    expect(k1.length).toBeGreaterThanOrEqual(8); // the server refuses shorter keys
    expect(k1).not.toBe(k2);
    expect(calls[1].init.headers["content-type"]).toBe("application/json");
    expect(JSON.parse(calls[1].init.body as string)).toEqual({ questId: "q" });
  });

  it("a caller can pin the idempotency key so a retry is the same request", async () => {
    setFamily("f");
    const calls = stub(() => json({}));
    await api("POST", "/quests/presign", {}, { idem: "fixed-key-123" });
    await api("POST", "/quests/presign", {}, { idem: "fixed-key-123" });
    expect(calls.map((c) => c.init.headers["idempotency-key"])).toEqual(["fixed-key-123", "fixed-key-123"]);
  });

  it("routes that are not family-scoped send no family header", async () => {
    setFamily("f");
    const calls = stub(() => json({ families: [] }));
    await api("GET", "/me/families", undefined, { family: false });
    expect(calls[0].init.headers["x-family-id"]).toBeUndefined();
  });

  it("refuses to call a family route before a family is chosen", async () => {
    const calls = stub(() => json({}));
    await expect(api("GET", "/quests")).rejects.toMatchObject({ code: "NO_FAMILY" });
    expect(calls).toHaveLength(0);
  });

  it("turns the contract's error body into an ApiError with the code, message and request id", async () => {
    setFamily("f");
    stub(() => json({ error: { code: "CANNOT_PUBLISH", message: "level 1 needs review", retryable: false }, requestId: "r-9" }, 409));
    const e = await api("POST", "/quests/q/publish", {}).catch((x) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status: 409, code: "CANNOT_PUBLISH", message: "level 1 needs review", requestId: "r-9", retryable: false });
  });

  it("keeps the manual-path pointer a 503 carries, so the screen can offer it", async () => {
    setFamily("f");
    stub(() => json({ error: { code: "UNAVAILABLE", message: "busy", retryable: true, manualPath: "/manual" } }, 503));
    expect(await api("GET", "/quests/q").catch((x) => x)).toMatchObject({ status: 503, retryable: true, manualPath: "/manual" });
  });

  it("says something plain when the server returns something that is not JSON", async () => {
    setFamily("f");
    stub(() => new Response("<html>bad gateway</html>", { status: 502 }));
    const e = await api("GET", "/quests").catch((x) => x);
    expect(e).toMatchObject({ status: 502, message: "The server answered 502." });
  });

  it("a conditional GET that has not changed is NOT_MODIFIED, and the etag is sent", async () => {
    setFamily("f");
    const calls = stub(() => new Response(null, { status: 304 }));
    expect(await request("GET", "/rooms/ABC", undefined, { etag: "\"v3\"" })).toBe(NOT_MODIFIED);
    expect(calls[0].init.headers["if-none-match"]).toBe("\"v3\"");
  });

  it("returns the etag with the data", async () => {
    setFamily("f");
    stub(() => json({ a: 1 }, 200, { etag: "\"v4\"" }));
    expect(await request("GET", "/rooms/ABC")).toEqual({ data: { a: 1 }, etag: "\"v4\"" });
  });

  it("a dropped connection is a retryable error with a human message, not a crash", async () => {
    setFamily("f");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    expect(await api("GET", "/quests").catch((x) => x)).toMatchObject({ status: 0, code: "NETWORK", retryable: true });
  });

  it("a 204 has no body and is fine", async () => {
    setFamily("f");
    stub(() => new Response(null, { status: 204 }));
    expect(await api("DELETE", "/quests/q")).toBeUndefined();
  });
});

describe("a token that is missing a role the server just granted", () => {
  const stale = () => json({ error: { code: "STALE_ROLE", message: "Sign out and back in." } }, 403);
  it("fetches a fresh token once and retries, so nobody has to sign out and back in", async () => {
    setFamily("f");
    let token = "old";
    setTokenProvider(async () => token);
    const refreshed = vi.fn(async () => { token = "new"; return true; });
    const { setRefreshProvider } = await import("./client");
    setRefreshProvider(refreshed);
    const calls = stub(() => (calls.length === 1 ? stale() : json({ ok: true })));
    const r = await api<{ ok: boolean }>("GET", "/quests");
    expect(r.ok).toBe(true);
    expect(refreshed).toHaveBeenCalledTimes(1);
    expect(calls.map((c) => c.init.headers.authorization)).toEqual(["Bearer old", "Bearer new"]);
    setRefreshProvider(async () => false);
  });
  it("does not loop: a second refusal after the refresh is reported", async () => {
    setFamily("f"); setTokenProvider(async () => "t");
    const { setRefreshProvider } = await import("./client");
    setRefreshProvider(async () => true);
    const calls = stub(() => stale());
    await expect(api("GET", "/quests")).rejects.toMatchObject({ status: 403, code: "STALE_ROLE" });
    expect(calls).toHaveLength(2);
    setRefreshProvider(async () => false);
  });
  it("when no fresh token is available the original message reaches the screen", async () => {
    setFamily("f"); setTokenProvider(async () => "t");
    const calls = stub(() => stale());
    await expect(api("GET", "/quests")).rejects.toMatchObject({ code: "STALE_ROLE" });
    expect(calls).toHaveLength(1);
  });
});
