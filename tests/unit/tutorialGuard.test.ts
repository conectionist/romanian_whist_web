import { describe, expect, it } from "vitest";
import { ruleForKey, type KeyContext, type KeyPress } from "../../src/tutorial/guard";

const press = (key: string, extra: Partial<KeyPress> = {}): KeyPress => ({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, ...extra });
const context = (extra: Partial<KeyContext> = {}): KeyContext => ({ nextShown: false, askedDigit: null, onLeave: false, onAsked: false, onFold: false, onKept: false, ...extra });

describe("which keys a lesson lets through", () => {
  it("leaves the browser's own keys alone", () => {
    for (const key of ["F5", "F11", "F12", "Shift", "Control", "Alt", "Meta", "CapsLock"]) {
      expect(ruleForKey(press(key), context()), key).toBe("pass");
    }
    for (const key of ["r", "w", "t", "+", "-", "0", "Enter", "ArrowLeft"]) {
      expect(ruleForKey(press(key, { ctrlKey: true }), context()), `Ctrl+${key}`).toBe("pass");
      expect(ruleForKey(press(key, { metaKey: true }), context()), `Meta+${key}`).toBe("pass");
    }
  });

  it("moves the keyboard along the bubble's buttons with Tab, and takes Alt+Tab to nothing", () => {
    expect(ruleForKey(press("Tab"), context())).toBe("forward");
    expect(ruleForKey(press("Tab", { shiftKey: true }), context())).toBe("back");
    expect(ruleForKey(press("Tab", { altKey: true }), context())).toBe("swallow");
  });

  it("takes Enter and Space for Next when the step ends with it, wherever the keyboard is but on Leave", () => {
    for (const key of ["Enter", " "]) {
      expect(ruleForKey(press(key), context({ nextShown: true })), key).toBe("next");
      expect(ruleForKey(press(key), context({ nextShown: true, onLeave: true })), `${key} on Leave`).toBe("pass");
      // A held key moves one step, not many.
      expect(ruleForKey(press(key, { repeat: true }), context({ nextShown: true })), `${key} held`).toBe("swallow");
      expect(ruleForKey(press(key, { repeat: true }), context({ onLeave: true })), `${key} held on Leave`).toBe("swallow");
    }
  });

  it("lets Enter and Space through only on the control a step asks for, or on Leave", () => {
    for (const key of ["Enter", " "]) {
      expect(ruleForKey(press(key), context({ onAsked: true })), `${key} on the asked control`).toBe("pass");
      expect(ruleForKey(press(key), context({ onLeave: true })), `${key} on Leave`).toBe("pass");
      expect(ruleForKey(press(key), context()), `${key} on anything else`).toBe("swallow");
      expect(ruleForKey(press(key, { repeat: true }), context({ onAsked: true })), `${key} held on the asked control`).toBe("swallow");
      expect(ruleForKey(press(key, { altKey: true }), context({ onAsked: true })), `Alt+${key}`).toBe("swallow");
    }
  });

  it("lets Enter and Space through on the button that folds the bubble and on its tab, and takes them for nothing else there", () => {
    for (const key of ["Enter", " "]) {
      // Neither moves the lesson on, though the step ends with Next.
      expect(ruleForKey(press(key), context({ onFold: true })), `${key} on the fold button`).toBe("pass");
      expect(ruleForKey(press(key), context({ onFold: true, nextShown: true })), `${key} on the fold button, where Next is shown`).toBe("pass");
      expect(ruleForKey(press(key, { repeat: true }), context({ onFold: true })), `${key} held on the fold button`).toBe("swallow");
      expect(ruleForKey(press(key, { shiftKey: true }), context({ onFold: true })), `Shift+${key} on the fold button`).toBe("swallow");
    }
    expect(ruleForKey(press("0"), context({ onFold: true, askedDigit: "0" })), "a digit asked, with the keyboard on the fold button").toBe("pass");
    expect(ruleForKey(press("n"), context({ onFold: true })), "another key").toBe("swallow");
  });

  it("lets Enter and Space through on a control the lesson keeps usable, and Next does not take them there", () => {
    for (const key of ["Enter", " "]) {
      expect(ruleForKey(press(key), context({ onKept: true })), `${key} on a kept control`).toBe("pass");
      expect(ruleForKey(press(key), context({ onKept: true, nextShown: true })), `${key} on a kept control, where Next is shown`).toBe("pass");
      expect(ruleForKey(press(key, { repeat: true }), context({ onKept: true, nextShown: true })), `${key} held on a kept control`).toBe("swallow");
      expect(ruleForKey(press(key, { altKey: true }), context({ onKept: true })), `Alt+${key} on a kept control`).toBe("swallow");
    }
    expect(ruleForKey(press("1"), context({ onKept: true, askedDigit: "0" })), "a digit not asked, on a kept control").toBe("swallow");
  });

  it("lets a digit through only for the bid or the card that is asked", () => {
    expect(ruleForKey(press("0"), context({ askedDigit: "0" }))).toBe("pass");
    expect(ruleForKey(press("1"), context({ askedDigit: "0" }))).toBe("swallow");
    expect(ruleForKey(press("0"), context())).toBe("swallow");
    expect(ruleForKey(press("0", { repeat: true }), context({ askedDigit: "0" }))).toBe("swallow");
    expect(ruleForKey(press("0", { altKey: true }), context({ askedDigit: "0" }))).toBe("swallow");
  });

  it("takes everything else: Escape, the arrows, letters, and the shortcuts of the menus", () => {
    for (const key of ["Escape", "ArrowLeft", "ArrowRight", "Home", "End", "n", "h", "s", "r", "p", "?", "Backspace", "Delete"]) {
      expect(ruleForKey(press(key), context({ nextShown: true, onAsked: true, askedDigit: "0" })), key).toBe("swallow");
    }
    for (const key of ["n", "g", "s", "r", "m", "h"]) {
      expect(ruleForKey(press(key, { altKey: true }), context({ nextShown: true })), `Alt+${key}`).toBe("swallow");
    }
  });
});
