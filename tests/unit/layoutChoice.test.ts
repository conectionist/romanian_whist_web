import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COMPACT_FROM, DESIGN, LAID_FROM, SCALE_FLOOR, UNDER_FROM, UPRIGHT_OVER, isShrunk, layoutChoiceFor, sameChoice, settled, type LayoutChoice } from "../../src/table/layoutChoice";

interface Verdict {
  mode: "portrait" | "desk" | "tiny" | "scaled";
  scale: number;
}

const mockup = JSON.parse(readFileSync(new URL("./fixtures/mockup-layout.json", import.meta.url), "utf8")) as {
  choices: { width: number; height: number; verdict: Verdict }[];
};

const touch = (w: number, h: number) => layoutChoiceFor({ w, h }, true);
const mouse = (w: number, h: number) => layoutChoiceFor({ w, h }, false);
const compact = { kind: "desktop", fit: "compact", under: false, ask: "fit" } as const;
const asking = { kind: "desktop", fit: "whole", under: false, ask: "question" } as const;
const whole = { kind: "desktop", fit: "whole", under: false } as const;

describe("which table a window gets", () => {
  it("gives a mouse the desktop's table at every size", () => {
    for (const [w, h] of [
      [1920, 1080],
      [1366, 650],
      [832, 384],
      [640, 360],
      [300, 200],
      [390, 844],
    ]) {
      expect(mouse(w, h).kind).toBe("desktop");
    }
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
      expect(touch(w, h), `${w} by ${h} by finger`).toEqual(compact);
      // A mouse has the desktop's table laid out, just under the line, from 0.85 of it.
      if (Math.min(w / LAID_FROM.w, h / LAID_FROM.h) < UNDER_FROM) {
        expect(mouse(w, h), `${w} by ${h} by mouse`).toEqual(compact);
      }
    }
    expect(touch(2400, 1080)).toEqual({ kind: "desktop", fit: "laid", under: false });
  });

  it("stops at 950 by 600, to the pixel, in either direction", () => {
    for (const choose of [touch, mouse]) {
      expect(choose(950, 600)).toEqual(compact);
      expect(choose(950, 599)).not.toEqual(compact);
      expect(choose(949, 600)).not.toEqual(compact);
    }
    // Below the line a finger has the scaled table, and a mouse the desktop's, whole.
    expect(touch(949, 600)).toEqual({ kind: "scaled", scale: 949 / DESIGN.w });
    expect(touch(950, 599)).toEqual({ kind: "scaled", scale: 950 / DESIGN.w });
    expect(mouse(949, 600)).toEqual(whole);
    expect(mouse(950, 599)).toEqual(whole);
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
    expect(touch(1000, 1000)).toEqual(compact);
    expect(touch(701, 701).kind).toBe("scaled");
    expect(touch(702, 701).kind).toBe("scaled");
    expect(touch(701, 702)).toEqual(asking);
    expect(touch(500, 500).kind).toBe("scaled");
  });

  it("gives a touch screen below the compact table's line the scaled table, as it was", () => {
    expect(touch(640, 360)).toEqual({ kind: "scaled", scale: 1 });
    expect(touch(915, 412)).toEqual({ kind: "scaled", scale: 412 / 360 });
    expect(touch(829, 690)).toEqual({ kind: "scaled", scale: 829 / 640 });
    expect(touch(832, 384)).toEqual({ kind: "scaled", scale: 384 / 360 });
    expect(touch(844, 390).kind).toBe("scaled");
    expect(touch(940, 599).kind).toBe("scaled");
  });

  it("draws a phone inside a browser's bars smaller than designed, and still draws it", () => {
    const choice = touch(754, 247);
    expect(choice.kind).toBe("scaled");
    expect(choice.kind === "scaled" ? choice.scale : 0).toBeCloseTo(0.686, 3);
    expect(isShrunk(choice)).toBe(true);
    expect(isShrunk(touch(832, 384))).toBe(false);
    expect(isShrunk(touch(640, 360))).toBe(false);
    expect(isShrunk(touch(1280, 800))).toBe(false);
  });

  it("draws down to the floor and no further", () => {
    expect(SCALE_FLOOR).toBe(0.6);
    const floor = { w: DESIGN.w * SCALE_FLOOR, h: DESIGN.h * SCALE_FLOOR };
    expect(touch(floor.w, floor.h).kind).toBe("scaled");
    expect(touch(floor.w - 1, floor.h).kind).toBe("tooSmall");
    expect(touch(floor.w, floor.h - 1).kind).toBe("tooSmall");
    expect(touch(1000, 200).kind).toBe("tooSmall");
    expect(touch(300, 200).kind).toBe("tooSmall");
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
    expect(settled(compact, false)).toEqual({ ...compact, fit: "whole" });
  });

  it("gives an upright window the compact table only where the table says it fits, and not at no table", () => {
    expect(settled(asking, true)).toEqual({ ...asking, fit: "compact" });
    expect(settled(asking, false)).toEqual(asking);
    expect(settled(asking, null)).toEqual(asking);
  });

  it("leaves what asks nothing alone", () => {
    for (const choice of [touch(1366, 1024), mouse(1366, 686), mouse(1200, 610), whole, touch(844, 390), touch(300, 200)]) {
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
    expect(touch(1365, 1024)).toEqual(compact);
    expect(touch(1366, 685)).toEqual(compact);
    expect(touch(1180, 820)).toEqual(compact);
  });

  it("stops at 0.85, to the pixel, in either direction", () => {
    // 0.85 of 1366 is 1161.1 and of 686 is 583.1.
    expect(mouse(1162, 700)).toEqual(under);
    expect(mouse(1161, 700)).toEqual(compact);
    expect(mouse(1400, 584)).toEqual(under);
    expect(mouse(1400, 583)).toEqual(whole);
    expect(k(1162, 584)).toBeGreaterThanOrEqual(UNDER_FROM);
    expect(k(1161, 584)).toBeLessThan(UNDER_FROM);
    expect(k(1162, 583)).toBeLessThan(UNDER_FROM);
  });

  it("has a mouse's window below that, at least 950 by 600, compact, and any other whole", () => {
    for (const [w, h] of [
      [1024, 600],
      [1161, 800],
      [1100, 900],
      [1024, 640],
      [1100, 700],
    ]) {
      expect(k(w, h), `${w} by ${h}`).toBeLessThan(UNDER_FROM);
      expect(mouse(w, h), `${w} by ${h}`).toEqual(compact);
    }
    for (const [w, h] of [
      [1366, 583],
      [900, 560],
      [800, 500],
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

describe("the mock-up's own verdicts", () => {
  // Where the mock-up chooses the scaled table and the window is at least 950 by 600 and not upright, a touch screen
  // has the compact table; elsewhere it gets the scaled table at the same scale, and where the mock-up chooses the
  // desktop's, the desktop's. Its too-small verdict below the design size is the scaled table down to the floor.
  it("agree with the web app's, at the thresholds the mock-up has", () => {
    expect(mockup.choices.length).toBeGreaterThan(10);
    for (const { width, height, verdict } of mockup.choices) {
      const mine = touch(width, height);
      const where = `${width} by ${height}`;
      const compactHere = width >= COMPACT_FROM.w && height >= COMPACT_FROM.h && height <= width;
      switch (verdict.mode) {
        case "desk":
          expect(mine.kind, where).toBe("desktop");
          break;
        case "portrait":
          expect(mine.kind, where).toBe("desktop");
          break;
        case "scaled":
          if (compactHere) {
            expect(mine, where).toEqual(compact);
          } else {
            expect(mine, where).toEqual({ kind: "scaled", scale: verdict.scale });
          }
          break;
        case "tiny":
          expect(["scaled", "tooSmall"], where).toContain(mine.kind);
          expect(mine.kind === "scaled", where).toBe(Math.min(width / DESIGN.w, height / DESIGN.h) >= SCALE_FLOOR);
          break;
      }
    }
  });
});
