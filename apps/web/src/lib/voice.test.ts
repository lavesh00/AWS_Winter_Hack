import { describe, expect, it } from "vitest";
import { parseCommand } from "./voice";

describe("voice commands", () => {
  it("understands English, Hinglish and Devanagari", () => {
    expect(parseCommand("next")).toBe("next");
    expect(parseCommand("Agla!")).toBe("next");
    expect(parseCommand("अगला")).toBe("next");
    expect(parseCommand("repeat")).toBe("repeat");
    expect(parseCommand("phir se")).toBe("repeat");
    expect(parseCommand("dobara")).toBe("repeat");
    expect(parseCommand("go back")).toBe("back");
    expect(parseCommand("पिछला")).toBe("back");
    expect(parseCommand("start timer")).toBe("timer");
    expect(parseCommand("टाइमर")).toBe("timer");
  });
  it("finds a command inside a short phrase", () => {
    expect(parseCommand("ok next please")).toBe("next");
    expect(parseCommand("timer shuru karo")).toBe("timer");
  });
  it("ignores kitchen chatter and never guesses between two commands", () => {
    expect(parseCommand("")).toBeNull();
    expect(parseCommand("pass me the ghee")).toBeNull();
    expect(parseCommand("next then back")).toBeNull();
    expect(parseCommand("a very long sentence about nothing that is going on in the kitchen right now next")).toBeNull();
  });
  it("cannot finish a step: there is no done command", () => {
    for (const w of ["done", "finished", "ho gaya", "complete", "पूरा"]) expect(parseCommand(w)).toBeNull();
  });
  it("does not match a command hidden inside another word", () => {
    expect(parseCommand("nextdoor")).toBeNull();
    expect(parseCommand("backyard")).toBeNull();
  });
});
