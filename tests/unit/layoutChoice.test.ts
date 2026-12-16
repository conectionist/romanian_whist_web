import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DESIGN, DESKTOP_FROM, LAID_FROM, SCALE_FLOOR, UNDER_FROM, isShrunk, layoutChoiceFor, sameChoice, type LayoutChoice } from "../../src/table/layoutChoice";

interface Verdict {
  mode: "portrait" | "desk" | "tiny" | "scaled";
  scale: number;
}

const mockup = JSON.parse(readFileSync(new URL("./fixtures/mockup-layout.json", import.meta.url), "utf8")) as {
  choices: { width: number; height: number; verdict: Verdict }[];
};

const touch = (w: number, h: number) => layoutChoiceFor({ w, h }, true);
const mouse = (w: number, h: number) => layoutChoiceFor({ w, h }, false);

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

  it("gives a touch screen of 1100 by 740 or more the desktop's table", () => {
    expect(touch(DESKTOP_FROM.w, DESKTOP_FROM.h)).toEqual({ kind: "desktop", fit: "whole", under: false });
    expect(touch(1280, 800)).toEqual({ kind: "desktop", fit: "whole", under: false });
    expect(touch(2400, 1080)).toEqual({ kind: "desktop", fit: "laid", under: false });
  });

  it("gives a touch screen one pixel short of that in either direction the scaled table", () => {
    const wide = touch(DESKTOP_FROM.w - 1, DESKTOP_FROM.h);
    const tall = touch(DESKTOP_FROM.w, DESKTOP_FROM.h - 1);
    expect(wide.kind).toBe("scaled");
    expect(tall.kind).toBe("scaled");
    expect(tall).toEqual({ kind: "scaled", scale: DESKTOP_FROM.w / DESIGN.w });
    expect(wide).toEqual({ kind: "scaled", scale: (DESKTOP_FROM.w - 1) / DESIGN.w });
  });

  it("scales the design by the smaller of the window's two ratios", () => {
    expect(touch(640, 360)).toEqual({ kind: "scaled", scale: 1 });
    expect(touch(915, 412)).toEqual({ kind: "scaled", scale: 412 / 360 });
    expect(touch(829, 690)).toEqual({ kind: "scaled", scale: 829 / 640 });
    expect(touch(960, 600)).toEqual({ kind: "scaled", scale: 1.5 });
    expect(touch(832, 384)).toEqual({ kind: "scaled", scale: 384 / 360 });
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

  it("leaves a window taller than wide to the desktop's table and the hint to turn the phone", () => {
    for (const [w, h] of [
      [390, 844],
      [412, 915],
      [820, 1180],
      [300, 400],
    ]) {
      expect(touch(w, h)).toEqual({ kind: "desktop", fit: "whole", under: false });
    }
    // A square window is not upright.
    expect(touch(500, 500).kind).toBe("scaled");
  });

  it("compares choices by what they draw", () => {
    const whole: LayoutChoice = { kind: "desktop", fit: "whole", under: false };
    const laid: LayoutChoice = { kind: "desktop", fit: "laid", under: false };
    const under: LayoutChoice = { kind: "desktop", fit: "laid", under: true };
    expect(sameChoice(whole, { kind: "desktop", fit: "whole", under: false })).toBe(true);
    expect(sameChoice(laid, { kind: "desktop", fit: "laid", under: false })).toBe(true);
    expect(sameChoice(whole, laid)).toBe(false);
    expect(sameChoice(laid, whole)).toBe(false);
    // Just under the line it is laid out too, and the menu bar's button depends on it: a resize across the line is a change.
    expect(sameChoice(under, laid)).toBe(false);
    expect(sameChoice(laid, under)).toBe(false);
    expect(sameChoice(under, { kind: "desktop", fit: "laid", under: true })).toBe(true);
    expect(sameChoice(under, touch(832, 384))).toBe(false);
    expect(sameChoice(touch(832, 384), touch(832, 384))).toBe(true);
    expect(sameChoice(touch(832, 384), touch(832, 385))).toBe(false);
    expect(sameChoice(touch(832, 384), whole)).toBe(false);
    expect(sameChoice(whole, touch(832, 384))).toBe(false);
    expect(sameChoice(touch(300, 200), touch(832, 384))).toBe(false);
  });
});

describe("which windows have the desktop's table laid out", () => {
  // k is the smaller of the window's width over 1366 and its height over 686, the menu bar included.
  const k = (w: number, h: number) => Math.min(w / LAID_FROM.w, h / LAID_FROM.h);
  const laid = { kind: "desktop", fit: "laid", under: false } as const;
  const under = { kind: "desktop", fit: "laid", under: true } as const;
  const whole = { kind: "desktop", fit: "whole", under: false } as const;

  it("is from 1366 by 686 up, by a mouse or a finger", () => {
    expect(LAID_FROM).toEqual({ w: 1366, h: 686 });
    expect(mouse(1366, 686)).toEqual(laid);
    // A finger has the desktop's table from 1100 by 740, and below that the scaled one.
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
    // A finger's table is whole there, or the scaled one.
    expect(touch(1365, 1024)).toEqual(whole);
    expect(touch(1366, 739).kind).toBe("scaled");
    expect(touch(1180, 820)).toEqual(whole);
  });

  it("stops at 0.85, to the pixel, in either direction", () => {
    // 0.85 of 1366 is 1161.1 and of 686 is 583.1.
    expect(mouse(1162, 700)).toEqual(under);
    expect(mouse(1161, 700)).toEqual(whole);
    expect(mouse(1400, 584)).toEqual(under);
    expect(mouse(1400, 583)).toEqual(whole);
    expect(k(1162, 584)).toBeGreaterThanOrEqual(UNDER_FROM);
    expect(k(1161, 584)).toBeLessThan(UNDER_FROM);
    expect(k(1162, 583)).toBeLessThan(UNDER_FROM);
  });

  it("draws the table whole in every other window, or scaled on a touch screen", () => {
    for (const [w, h] of [
      [1024, 600],
      [1161, 800],
      [1366, 583],
      [1100, 900],
      [900, 1200],
      [390, 844],
    ]) {
      expect(k(w, h), `${w} by ${h}`).toBeLessThan(UNDER_FROM);
      expect(mouse(w, h), `${w} by ${h}`).toEqual(whole);
    }
    for (const [w, h] of [
      [1180, 820],
      [1365, 900],
      [820, 1180],
      [390, 844],
    ]) {
      expect(k(w, h), `${w} by ${h}`).toBeLessThan(1);
      expect(touch(w, h), `${w} by ${h}`).toEqual(whole);
    }
    // A small touch screen has the scaled table or the page for a window too small, whatever the window's k.
    expect(touch(844, 390).kind).toBe("scaled");
    expect(touch(300, 200).kind).toBe("tooSmall");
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
  // Where the mock-up chooses the scaled table, a touch screen gets it at the same scale; where it
  // chooses the desktop's, a touch screen gets that. Its too-small verdict below the design size is
  // the page's scaled table down to the floor.
  it("agree with the page's, at the thresholds the mock-up has", () => {
    expect(mockup.choices.length).toBeGreaterThan(10);
    for (const { width, height, verdict } of mockup.choices) {
      const mine = touch(width, height);
      const where = `${width} by ${height}`;
      switch (verdict.mode) {
        case "desk":
          expect(mine.kind, where).toBe("desktop");
          break;
        case "portrait":
          expect(mine.kind, where).toBe("desktop");
          break;
        case "scaled":
          expect(mine, where).toEqual({ kind: "scaled", scale: verdict.scale });
          break;
        case "tiny":
          expect(["scaled", "tooSmall"], where).toContain(mine.kind);
          expect(mine.kind === "scaled", where).toBe(Math.min(width / DESIGN.w, height / DESIGN.h) >= SCALE_FLOOR);
          break;
      }
    }
  });
});
