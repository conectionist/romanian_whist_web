import { describe, expect, it } from "vitest";
import { COMPACT_FROM, DESIGN, LAID_FROM, SCALE_FLOOR, UNDER_FROM, UPRIGHT_OVER, isShrunk, layoutChoiceFor, sameChoice, settled, type LayoutChoice } from "../../src/table/layoutChoice";

const touch = (w: number, h: number) => layoutChoiceFor({ w, h }, true);
const mouse = (w: number, h: number) => layoutChoiceFor({ w, h }, false);
// A sideways window of 950 by 600 or more asks whether the compact table fits, and has the phone's table, at this scale, if it
// does not.
const compactAt = (w: number, h: number) => ({ kind: "desktop", fit: "compact", under: false, ask: "fit", phone: Math.min(w / DESIGN.w, h / DESIGN.h) }) as const;
const compact = compactAt(1000, 1000);
const asking = { kind: "desktop", fit: "whole", under: false, ask: "question" } as const;
const whole = { kind: "desktop", fit: "whole", under: false } as const;

describe("which table a window gets", () => {
  it("gives a mouse the desktop's table where it is laid out, just under that, and held upright, and the phone's below it", () => {
    for (const [w, h] of [
      [1920, 1080],
      [1366, 650],
      [1162, 584],
      [390, 844],
    ]) {
      expect(mouse(w, h).kind, `${w} by ${h}`).toBe("desktop");
    }
    for (const [w, h] of [
      [832, 384],
      [640, 360],
      [800, 500],
      [900, 560],
      [600, 590],
    ]) {
      expect(mouse(w, h), `${w} by ${h}`).toEqual({ kind: "phone", scale: Math.min(w / DESIGN.w, h / DESIGN.h) });
    }
    expect(mouse(300, 200).kind).toBe("tooSmall");
  });

  it("gives a window that is not upright and at least 950 by 600 the compact table, by a finger or a mouse", () => {
    expect(COMPACT_FROM).toEqual({ w: 950, h: 600 });
    for (const [w, h] of [
      [950, 600],
      [960, 600],
      [1024, 690],
      [1099, 740],
      [1100, 739],
      [1100, 740],
      [1180, 746],
      [1280, 800],
      [1365, 1024],
      [950, 950],
      [1000, 1000],
    ]) {
      expect(touch(w, h), `${w} by ${h} by finger`).toEqual(compactAt(w, h));
      // A mouse has the desktop's table laid out, just under the line, from 0.85 of it.
      if (Math.min(w / LAID_FROM.w, h / LAID_FROM.h) < UNDER_FROM) {
        expect(mouse(w, h), `${w} by ${h} by mouse`).toEqual(compactAt(w, h));
      }
    }
    expect(touch(2400, 1080)).toEqual({ kind: "desktop", fit: "laid", under: false });
  });

  it("has a window that is not upright and under 950 by 600 the phone's table, by a finger or a mouse", () => {
    for (const choose of [touch, mouse]) {
      expect(choose(640, 360)).toEqual({ kind: "phone", scale: 1 });
      expect(choose(915, 412)).toEqual({ kind: "phone", scale: 412 / 360 });
      expect(choose(829, 690)).toEqual({ kind: "phone", scale: 829 / 640 });
      expect(choose(832, 384)).toEqual({ kind: "phone", scale: 384 / 360 });
      expect(choose(754, 247)).toEqual({ kind: "phone", scale: 247 / 360 });
      expect(choose(844, 390).kind).toBe("phone");
    }
    expect(touch(940, 599).kind).toBe("phone");
  });

  it("stops at 950 by 600, to the pixel, in either direction", () => {
    for (const choose of [touch, mouse]) {
      expect(choose(950, 600)).toEqual(compactAt(950, 600));
      expect(choose(950, 599)).not.toEqual(compactAt(950, 599));
      expect(choose(949, 600)).not.toEqual(compactAt(949, 600));
      // Below the line the phone's table, whatever the pointer.
      expect(choose(949, 600)).toEqual({ kind: "phone", scale: 949 / DESIGN.w });
      expect(choose(950, 599)).toEqual({ kind: "phone", scale: 950 / DESIGN.w });
    }
  });

  it("gives an upright window wider than 700 the whole table, with the compact one asked about", () => {
    expect(UPRIGHT_OVER).toBe(700);
    for (const [w, h] of [
      [701, 702],
      [820, 1180],
      [1024, 1366],
      [1365, 2000],
    ]) {
      expect(touch(w, h), `${w} by ${h} by finger`).toEqual(asking);
      if (Math.min(w / LAID_FROM.w, h / LAID_FROM.h) < UNDER_FROM) {
        expect(mouse(w, h), `${w} by ${h} by mouse`).toEqual(asking);
      }
    }
  });

  it("leaves an upright window of 700 or less, a phone, as it was", () => {
    for (const [w, h] of [
      [700, 1200],
      [412, 915],
      [390, 844],
      [300, 400],
    ]) {
      expect(touch(w, h), `${w} by ${h}`).toEqual(whole);
      expect(mouse(w, h), `${w} by ${h}`).toEqual(whole);
    }
  });

  it("takes a square window as not upright", () => {
    expect(touch(1000, 1000)).toEqual(compactAt(1000, 1000));
    expect(touch(701, 701).kind).toBe("phone");
    expect(touch(702, 701).kind).toBe("phone");
    expect(touch(701, 702)).toEqual(asking);
    expect(touch(500, 500).kind).toBe("phone");
  });

  it("draws a phone inside a browser's bars smaller than designed, and still draws it", () => {
    const choice = touch(754, 247);
    expect(choice.kind).toBe("phone");
    expect(choice.kind === "phone" ? choice.scale : 0).toBeCloseTo(0.686, 3);
    expect(isShrunk(choice)).toBe(true);
    expect(isShrunk(mouse(754, 247))).toBe(true);
    expect(isShrunk(touch(832, 384))).toBe(false);
    expect(isShrunk(touch(640, 360))).toBe(false);
    expect(isShrunk(touch(1280, 800))).toBe(false);
  });

  it("draws down to the floor and no further", () => {
    expect(SCALE_FLOOR).toBe(0.6);
    const floor = { w: DESIGN.w * SCALE_FLOOR, h: DESIGN.h * SCALE_FLOOR };
    for (const choose of [touch, mouse]) {
      expect(choose(floor.w, floor.h).kind).toBe("phone");
      expect(choose(floor.w - 1, floor.h).kind).toBe("tooSmall");
      expect(choose(floor.w, floor.h - 1).kind).toBe("tooSmall");
      expect(choose(1000, 200).kind).toBe("tooSmall");
      expect(choose(300, 200).kind).toBe("tooSmall");
    }
  });

  it("compares choices by what they draw and what they ask", () => {
    const wholeNow: LayoutChoice = { kind: "desktop", fit: "whole", under: false };
    const laid: LayoutChoice = { kind: "desktop", fit: "laid", under: false };
    const under: LayoutChoice = { kind: "desktop", fit: "laid", under: true };
    expect(sameChoice(wholeNow, { kind: "desktop", fit: "whole", under: false })).toBe(true);
    expect(sameChoice(laid, { kind: "desktop", fit: "laid", under: false })).toBe(true);
    expect(sameChoice(wholeNow, laid)).toBe(false);
    expect(sameChoice(laid, wholeNow)).toBe(false);
    // Just under the line it is laid out too, and the menu bar's button depends on it: a resize across the line is a change.
    expect(sameChoice(under, laid)).toBe(false);
    expect(sameChoice(laid, under)).toBe(false);
    expect(sameChoice(under, { kind: "desktop", fit: "laid", under: true })).toBe(true);
    expect(sameChoice(under, touch(832, 384))).toBe(false);
    expect(sameChoice(touch(832, 384), touch(832, 384))).toBe(true);
    expect(sameChoice(touch(832, 384), touch(832, 385))).toBe(false);
    expect(sameChoice(touch(832, 384), mouse(832, 384))).toBe(true);
    expect(sameChoice(touch(832, 384), wholeNow)).toBe(false);
    expect(sameChoice(wholeNow, touch(832, 384))).toBe(false);
    expect(sameChoice(touch(300, 200), touch(832, 384))).toBe(false);
    // The same table drawn, but asked about or not, is another choice: the window's size then decides it.
    expect(sameChoice(compact, { ...compact, ask: undefined })).toBe(false);
    expect(sameChoice(asking, wholeNow)).toBe(false);
    expect(sameChoice(asking, compact)).toBe(false);
    expect(sameChoice(compact, { kind: "desktop", fit: "compact", under: false, ask: "fit" })).toBe(true);
  });
});

describe("a choice with its question answered", () => {
  // A sideways window is compact until the table says it does not fit; an upright one is whole until it says it does.
  it("keeps a sideways window compact unless the table says it does not fit, and at no table", () => {
    expect(settled(compact, true)).toEqual(compact);
    expect(settled(compact, null)).toEqual(compact);
    // And then it has the phone's table, at the scale the window gives it.
    expect(settled(compactAt(1000, 650), false)).toEqual({ kind: "phone", scale: 1000 / 640 });
    expect(settled(compactAt(954, 600), false)).toEqual({ kind: "phone", scale: 954 / 640 });
  });

  it("gives an upright window the compact table only where the table says it fits, and not at no table", () => {
    expect(settled(asking, true)).toEqual({ ...asking, fit: "compact" });
    expect(settled(asking, false)).toEqual(asking);
    expect(settled(asking, null)).toEqual(asking);
  });

  it("leaves what asks nothing alone", () => {
    for (const choice of [touch(1366, 1024), mouse(1366, 686), mouse(1200, 610), whole, touch(844, 390), mouse(844, 390), touch(300, 200)]) {
      for (const fits of [true, false, null]) {
        expect(settled(choice, fits)).toBe(choice);
      }
    }
  });
});

describe("which windows have the desktop's table laid out", () => {
  // k is the smaller of the window's width over 1366 and its height over 686, the menu bar included.
  const k = (w: number, h: number) => Math.min(w / LAID_FROM.w, h / LAID_FROM.h);
  const laid = { kind: "desktop", fit: "laid", under: false } as const;
  const under = { kind: "desktop", fit: "laid", under: true } as const;

  it("is from 1366 by 686 up, by a mouse or a finger", () => {
    expect(LAID_FROM).toEqual({ w: 1366, h: 686 });
    expect(mouse(1366, 686)).toEqual(laid);
    expect(touch(1366, 686)).toEqual(laid);
    expect(touch(1366, 740)).toEqual(laid);
    expect(mouse(1920, 950)).toEqual(laid);
    expect(touch(1366, 1024)).toEqual(laid);
    expect(mouse(2560, 1300)).toEqual(laid);
  });

  it("is, under a mouse, from 0.85 of that up, which is just under the line", () => {
    expect(UNDER_FROM).toBe(0.85);
    // Not a pixel short of the line in either direction.
    expect(mouse(1365, 686)).toEqual(under);
    expect(mouse(1366, 685)).toEqual(under);
    for (const [w, h] of [
      [1366, 650],
      [1280, 720],
      [1180, 820],
      [1365, 900],
      [1200, 610],
    ]) {
      expect(mouse(w, h), `${w} by ${h}`).toEqual(under);
    }
    // A finger has the compact table there.
    expect(touch(1365, 1024)).toEqual(compactAt(1365, 1024));
    expect(touch(1366, 685)).toEqual(compactAt(1366, 685));
    expect(touch(1180, 820)).toEqual(compactAt(1180, 820));
  });

  it("stops at 0.85, to the pixel, in either direction", () => {
    // 0.85 of 1366 is 1161.1 and of 686 is 583.1.
    expect(mouse(1162, 700)).toEqual(under);
    expect(mouse(1161, 700)).toEqual(compactAt(1161, 700));
    expect(mouse(1400, 584)).toEqual(under);
    expect(mouse(1400, 583)).toEqual({ kind: "phone", scale: 583 / 360 });
    expect(k(1162, 584)).toBeGreaterThanOrEqual(UNDER_FROM);
    expect(k(1161, 584)).toBeLessThan(UNDER_FROM);
    expect(k(1162, 583)).toBeLessThan(UNDER_FROM);
  });

  it("has a mouse's window below that, at least 950 by 600, compact, and any other the phone's table, or whole when held upright", () => {
    for (const [w, h] of [
      [1024, 600],
      [1161, 800],
      [1100, 900],
      [1024, 640],
      [1100, 700],
    ]) {
      expect(k(w, h), `${w} by ${h}`).toBeLessThan(UNDER_FROM);
      expect(mouse(w, h), `${w} by ${h}`).toEqual(compactAt(w, h));
    }
    for (const [w, h] of [
      [1366, 583],
      [900, 560],
      [800, 500],
    ]) {
      expect(k(w, h), `${w} by ${h}`).toBeLessThan(UNDER_FROM);
      expect(mouse(w, h), `${w} by ${h}`).toEqual({ kind: "phone", scale: Math.min(w / DESIGN.w, h / DESIGN.h) });
    }
    for (const [w, h] of [
      [690, 900],
      [390, 844],
    ]) {
      expect(k(w, h), `${w} by ${h}`).toBeLessThan(UNDER_FROM);
      expect(mouse(w, h), `${w} by ${h}`).toEqual(whole);
    }
    expect(mouse(900, 1200)).toEqual(asking);
  });

  it("agrees with k, for a mouse and for a finger", () => {
    for (const [w, h] of [
      [1366, 686],
      [1400, 700],
      [1366, 1300],
      [1365, 2000],
      [1000, 686],
      [1200, 1300],
      [1165, 590],
    ]) {
      const choice = mouse(w, h);
      expect(choice.kind === "desktop" && choice.fit === "laid", `${w} by ${h}`).toBe(k(w, h) >= UNDER_FROM);
      expect(choice.kind === "desktop" && choice.under, `${w} by ${h}`).toBe(k(w, h) >= UNDER_FROM && k(w, h) < 1);
      const finger = touch(w, h);
      expect(finger.kind === "desktop" && finger.under, `${w} by ${h}`).toBe(false);
      expect(finger.kind === "desktop" && finger.fit === "laid", `${w} by ${h}`).toBe(finger.kind === "desktop" && k(w, h) >= 1);
    }
  });
});
