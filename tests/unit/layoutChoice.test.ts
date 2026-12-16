import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DESIGN, DESKTOP_FROM, LAID_FROM, SCALE_FLOOR, isShrunk, layoutChoiceFor, sameChoice, type LayoutChoice } from "../../src/table/layoutChoice";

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
    expect(touch(DESKTOP_FROM.w, DESKTOP_FROM.h)).toEqual({ kind: "desktop", fit: "whole" });
    expect(touch(1280, 800)).toEqual({ kind: "desktop", fit: "whole" });
    expect(touch(2400, 1080)).toEqual({ kind: "desktop", fit: "laid" });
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
      expect(touch(w, h)).toEqual({ kind: "desktop", fit: "whole" });
    }
    // A square window is not upright.
    expect(touch(500, 500).kind).toBe("scaled");
  });

  it("compares choices by what they draw", () => {
    const whole: LayoutChoice = { kind: "desktop", fit: "whole" };
    const laid: LayoutChoice = { kind: "desktop", fit: "laid" };
    expect(sameChoice(whole, { kind: "desktop", fit: "whole" })).toBe(true);
    expect(sameChoice(laid, { kind: "desktop", fit: "laid" })).toBe(true);
    expect(sameChoice(whole, laid)).toBe(false);
    expect(sameChoice(laid, whole)).toBe(false);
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

  it("is from 1366 by 686 up, by a mouse or a finger", () => {
    expect(LAID_FROM).toEqual({ w: 1366, h: 686 });
    expect(mouse(1366, 686)).toEqual({ kind: "desktop", fit: "laid" });
    // A finger has the desktop's table from 1100 by 740, and below that the scaled one.
    expect(touch(1366, 740)).toEqual({ kind: "desktop", fit: "laid" });
    expect(mouse(1920, 950)).toEqual({ kind: "desktop", fit: "laid" });
    expect(touch(1366, 1024)).toEqual({ kind: "desktop", fit: "laid" });
    expect(mouse(2560, 1300)).toEqual({ kind: "desktop", fit: "laid" });
  });

  it("is not a pixel short of that in either direction", () => {
    expect(mouse(1365, 686)).toEqual({ kind: "desktop", fit: "whole" });
    expect(mouse(1366, 685)).toEqual({ kind: "desktop", fit: "whole" });
    expect(touch(1365, 1024)).toEqual({ kind: "desktop", fit: "whole" });
    expect(touch(1366, 739).kind).toBe("scaled");
  });

  it("draws the table whole in every other window, or scaled on a touch screen", () => {
    for (const [w, h] of [
      [1180, 820],
      [1024, 600],
      [1280, 720],
      [1365, 900],
      [1366, 650],
      [820, 1180],
      [390, 844],
    ]) {
      expect(k(w, h), `${w} by ${h}`).toBeLessThan(1);
      expect(mouse(w, h), `${w} by ${h}`).toEqual({ kind: "desktop", fit: "whole" });
    }
    // A small touch screen has the scaled table or the page for a window too small, whatever the window's k.
    expect(touch(844, 390).kind).toBe("scaled");
    expect(touch(300, 200).kind).toBe("tooSmall");
  });

  it("agrees with k being 1 or more", () => {
    for (const [w, h] of [
      [1366, 686],
      [1400, 700],
      [1366, 1300],
      [1365, 2000],
      [1000, 686],
    ]) {
      const choice = mouse(w, h);
      expect(choice.kind === "desktop" && choice.fit === "laid", `${w} by ${h}`).toBe(k(w, h) >= 1);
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
