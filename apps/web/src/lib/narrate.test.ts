import { describe, expect, it, vi } from "vitest";
import { narrate } from "./narrate";

describe("narration chain", () => {
  it("uses Polly when the server gives audio, and says so", async () => {
    const play = vi.fn(async () => {});
    const browser = vi.fn(() => ({ voice: "x" }));
    const r = await narrate({ polly: async () => ({ url: "https://a/b.mp3" }), play, browser });
    expect(r.source).toBe("polly");
    expect(play).toHaveBeenCalledWith("https://a/b.mp3");
    expect(browser).not.toHaveBeenCalled();
  });
  it("falls back to the browser voice when Polly is off, and keeps the reason", async () => {
    const r = await narrate({ polly: async () => { throw new Error("The Polly voice is switched off."); }, play: async () => {}, browser: () => ({ voice: "Hindi" }) });
    expect(r).toMatchObject({ source: "browser", why: "The Polly voice is switched off." });
    expect(r.label).toContain("Hindi");
  });
  it("falls back when the audio cannot be played", async () => {
    const r = await narrate({ polly: async () => ({ url: "u" }), play: async () => { throw new Error("blocked"); }, browser: () => ({ voice: null }) });
    expect(r.source).toBe("browser");
  });
  it("sandbox has no server: straight to the browser voice, no reason to give", async () => {
    const r = await narrate({ polly: null, play: async () => {}, browser: () => ({ voice: "v" }) });
    expect(r).toMatchObject({ source: "browser", why: undefined });
  });
  it("never claims a voice that did not speak", async () => {
    expect((await narrate({ polly: null, play: async () => {}, browser: null })).source).toBe("none");
    expect((await narrate({ polly: null, play: async () => {}, browser: () => null })).source).toBe("none");
  });
});
