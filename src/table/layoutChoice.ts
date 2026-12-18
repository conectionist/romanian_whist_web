import type { Size } from "./space";

// Which table a window gets: the desktop's, laid out, compact or drawn whole; the phone's, drawn for the design size and
// scaled whole to a small window, whatever its pointer; or none because the window is too small. Compact is for tablets and
// narrow windows.

// The size the phone's table is drawn for: the least that shows every card and name readably.
export const DESIGN: Size = { w: 640, h: 360 };

// From this size up a window that is not upright has the compact table where it fits, with a mouse or a finger, and the
// phone's where it does not.
export const COMPACT_FROM: Size = { w: 950, h: 600 };

// An upright window wider than this has the compact table where it fits, with the question for the players at the
// table, and otherwise the desktop's whole. A narrower one is a phone held upright, which keeps the table it has.
export const UPRIGHT_OVER = 700;

// From this window up the desktop's table is laid out piece by piece, which fits with any number of players: the
// layout's least view, 1366 by 640, and the menu bar's 46 above it. Below it, under a finger, one scale fits the whole
// table, and so under a mouse below the share that follows.
export const LAID_FROM: Size = { w: 1366, h: 686 };

// A mouse has the table laid out in a window just under that one too, as far as this share of it in the smaller of
// the width and the height. The layout's last form fits the table there, and its text stays at its least sizes.
export const UNDER_FROM = 0.85;

// The smallest scale the phone's table is drawn at. Below it a card is too small to read, and the web app asks for more
// room instead. Between this and 1 the table is drawn small and the web app may offer full screen.
export const SCALE_FLOOR = 0.6;

// How the desktop's table is drawn: laid out piece by piece, laid out in the compact form, or whole with one scale.
export type FitKind = "laid" | "whole" | "compact";

// What the window has still to be asked before its table is settled: whether the compact form fits at all, which a
// sideways window is given if nothing says otherwise and the phone's table if it does not, or whether it fits with the
// question for the players at the table, which an upright one is given only if it does.
export type Ask = "fit" | "question";

// `under` says the window is just under the line, which the menu bar's Full screen button is for.
// `phone` is, for a window that asks, the scale of the phone's table it gets where the compact form does not fit.
export type LayoutChoice =
  | { kind: "desktop"; fit: FitKind; under: boolean; ask?: Ask; phone?: number }
  | { kind: "phone"; scale: number }
  | { kind: "tooSmall"; scale: number };

// The scale a window gives the design: the largest that keeps the whole of it in view.
export function scaleOf(size: Size): number {
  return Math.min(size.w / DESIGN.w, size.h / DESIGN.h);
}

// A window taller than wide keeps the desktop's table, with the hint to turn the phone over it, unless it is wider than
// a phone, where the compact table is tried first. A window that is not upright and not laid out has the compact table if
// it is large enough and it fits, and the phone's otherwise. The compact table is asked about wherever the table decides
// it: the choice says what to ask, and `settled` takes the answer.
export function layoutChoiceFor(size: Size, coarse: boolean): LayoutChoice {
  const laid = size.w >= LAID_FROM.w && size.h >= LAID_FROM.h;
  const under = !coarse && !laid && Math.min(size.w / LAID_FROM.w, size.h / LAID_FROM.h) >= UNDER_FROM;
  if (laid || under) {
    return { kind: "desktop", fit: "laid", under };
  }
  const upright = size.h > size.w;
  if (upright) {
    return size.w > UPRIGHT_OVER ? { kind: "desktop", fit: "whole", under: false, ask: "question" } : { kind: "desktop", fit: "whole", under: false };
  }
  const scale = scaleOf(size);
  if (size.w >= COMPACT_FROM.w && size.h >= COMPACT_FROM.h) {
    return { kind: "desktop", fit: "compact", under: false, ask: "fit", phone: scale };
  }
  return scale < SCALE_FLOOR ? { kind: "tooSmall", scale } : { kind: "phone", scale };
}

// The choice with its question answered: `fits` is whether the compact table fits, with its question where the
// choice asks for that, or null where there is no table on screen to say, as at the main menu. A sideways window
// is compact until the table says it does not fit, and then has the phone's table; an upright one is whole until the
// table says it fits.
export function settled(choice: LayoutChoice, fits: boolean | null): LayoutChoice {
  if (choice.kind !== "desktop" || choice.ask === undefined) {
    return choice;
  }
  if (choice.ask === "fit" && fits === false && choice.phone !== undefined) {
    return { kind: "phone", scale: choice.phone };
  }
  const compact = choice.ask === "fit" ? fits !== false : fits === true;
  return { ...choice, fit: compact ? "compact" : "whole" };
}

export function sameChoice(a: LayoutChoice, b: LayoutChoice): boolean {
  if (a.kind === "desktop") {
    return b.kind === "desktop" && a.fit === b.fit && a.under === b.under && a.ask === b.ask;
  }
  return b.kind !== "desktop" && a.kind === b.kind && a.scale === b.scale;
}

// Whether the phone's table is drawn smaller than it was designed, which is where the web app offers full screen or a
// bigger table.
export function isShrunk(choice: LayoutChoice): boolean {
  return choice.kind === "phone" && choice.scale < 1;
}
