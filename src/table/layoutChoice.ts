import type { Size } from "./space";

// Which table a window gets: the desktop's, scaled to fit, or none because the window is too small.
// A mouse has the desktop's at every size. A touch screen has it from 1100 by 740, and below that the
// scaled table, which is drawn for the design size and scaled up whole to the window. The desktop's table is
// laid out as the desktop lays it out from LAID_FROM up, and drawn whole, as one scale fits it, below that.

// The size the scaled table is drawn for: the least that shows every card and name readably.
export const DESIGN: Size = { w: 640, h: 360 };

// From this size up a touch screen has room for the desktop's own table.
export const DESKTOP_FROM: Size = { w: 1100, h: 740 };

// From this window up, the desktop's layout fits every table: its least view, 1366 by 640, and the menu bar's 46 above it.
export const LAID_FROM: Size = { w: 1366, h: 686 };

// The smallest scale the table is drawn at. Below it a card is too small to read, and the page asks
// for more room instead. Between this and 1 the table is drawn small and the page may offer full
// screen.
export const SCALE_FLOOR = 0.6;

// How the desktop's table is drawn: laid out piece by piece, or whole with one scale.
export type FitKind = "laid" | "whole";

export type LayoutChoice = { kind: "desktop"; fit: FitKind } | { kind: "scaled"; scale: number } | { kind: "tooSmall"; scale: number };

// The scale a window gives the design: the largest that keeps the whole of it in view.
export function scaleOf(size: Size): number {
  return Math.min(size.w / DESIGN.w, size.h / DESIGN.h);
}

// A window taller than wide keeps the desktop's table, with the hint to turn the phone over it.
export function layoutChoiceFor(size: Size, coarse: boolean): LayoutChoice {
  const fit: FitKind = size.w >= LAID_FROM.w && size.h >= LAID_FROM.h ? "laid" : "whole";
  if (!coarse || size.h > size.w) {
    return { kind: "desktop", fit };
  }
  if (size.w >= DESKTOP_FROM.w && size.h >= DESKTOP_FROM.h) {
    return { kind: "desktop", fit };
  }
  const scale = scaleOf(size);
  return scale < SCALE_FLOOR ? { kind: "tooSmall", scale } : { kind: "scaled", scale };
}

export function sameChoice(a: LayoutChoice, b: LayoutChoice): boolean {
  if (a.kind === "desktop") {
    return b.kind === "desktop" && a.fit === b.fit;
  }
  return b.kind !== "desktop" && a.kind === b.kind && a.scale === b.scale;
}

// Whether the table is drawn smaller than it was designed, which is where the page offers full screen.
export function isShrunk(choice: LayoutChoice): boolean {
  return choice.kind === "scaled" && choice.scale < 1;
}
