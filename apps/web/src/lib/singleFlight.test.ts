import { describe, expect, it } from "vitest";
import { createSingleFlight } from "./singleFlight";

/** A promise the test settles by hand, so "in flight" is a state the test controls rather than a timing guess. */
function gate<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe("createSingleFlight", () => {
  it("reports the key while an action runs and null when it ends", async () => {
    const seen: (string | null)[] = [];
    const run = createSingleFlight((k) => seen.push(k));
    const g = gate<string>();
    const p = run("seal", () => g.promise);
    expect(seen).toEqual(["seal"]);
    g.resolve("ok");
    expect(await p).toBe("ok");
    expect(seen).toEqual(["seal", null]);
  });

  it("drops a second call made while one is in flight, and never runs it", async () => {
    const run = createSingleFlight(() => {});
    const g = gate<string>();
    let secondRan = false;
    const first = run("open", () => g.promise);
    const second = await run("open", async () => { secondRan = true; return "again"; });
    expect(second).toBeUndefined();
    expect(secondRan).toBe(false);
    g.resolve("done");
    await first;
  });

  it("drops a different action too, so two buttons cannot race the same server state", async () => {
    const run = createSingleFlight(() => {});
    const g = gate<string>();
    const first = run("reveal", () => g.promise);
    expect(await run("seal", async () => "x")).toBeUndefined();
    g.resolve("done");
    await first;
  });

  it("accepts the next action once the first has ended", async () => {
    const run = createSingleFlight(() => {});
    expect(await run("a", async () => 1)).toBe(1);
    expect(await run("b", async () => 2)).toBe(2);
  });

  it("frees the slot when an action throws, and passes the error on", async () => {
    const seen: (string | null)[] = [];
    const run = createSingleFlight((k) => seen.push(k));
    await expect(run("boom", async () => { throw new Error("nope"); })).rejects.toThrow("nope");
    expect(seen).toEqual(["boom", null]);
    expect(await run("after", async () => "fine")).toBe("fine");
  });
});
