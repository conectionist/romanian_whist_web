// Where the coach's bubble goes: beside what a step lights if there is room, else in the nearest free place. Pure
// functions on rectangles, so a browser is needed only to measure the text.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Size {
  w: number;
  h: number;
}

// The edge of the bubble its pointer is on, or none for a bubble that stands apart.
export type Side = "none" | "left" | "right" | "top" | "bottom";

// The least gap between the bubble and the window's edge.
export const MARGIN = 12;

// From the bubble's edge to the light it points at: the pointer is 13 of it.
export const GAP = 26;
export const POINTER_SIZE = 13;

// The pointer keeps this far from the bubble's corners.
export const POINTER_FROM_CORNER = 28;

// How far the light spills past what a step lights, with and without a ring, and how near the bubble may come to it.
export const SOFT_REACH = 4;
export const RING_REACH = 6;
export const KEEP_OFF = 10;
export const HOLE_RADIUS = 10;

// How much of the dim stays while a sheet is open: the sheet's scrim is under it already.
export const SHEET_DIM = 0.65;

// What a bubble that covers a panel costs, per whole bubble covered, and the table, and a bubble with no pointer, and
// the distance to what it speaks of. Covering what is lit costs more than any of them.
const LIT_COST = 1_000_000;
const PANEL_COST = 1000;
const TABLE_COST = 120;
const APART_COST = 150;
const DISTANCE_COST = 40;
const LEFT_COST = 4;

// How many times the area of a control that stays usable counts against a place, next to the area of what is lit: enough that no
// bubble can cover as much lit as the least of a control.
const KEPT_WORTH = 10_000;

// The pitch of the places a bubble with no pointer is tried at.
const PITCH = 12;

// How much of one lit place a bubble may cover before it can be folded away to see the whole of it.
export const FOLD_SHARE = 0.05;

// Whether two lit rects are one lit thing: a hand of cards in a row, a seat's open cards.
export const JOINED = 12;

export interface Look {
  width: number;
  scale: number;
}

// The sizes a bubble may be, most comfortable first: the width comes down before the type does, and the type never
// goes under 15 pixels.
export const LOOKS: readonly Look[] = [1.0, 0.92, 0.84, 0.79].flatMap((scale) => [500, 440, 380, 330, 290].map((width) => ({ width, scale })));

// The type sizes of a look, in pixels: 19 for the text, 26 for the title, and never under 15.
export function bodyPixels(look: Look): number {
  return Math.round(19 * look.scale);
}

export function titlePixels(look: Look): number {
  return Math.round(26 * look.scale);
}

export const SMALL_PIXELS = 15;

export interface Surroundings {
  // The panels and buttons that are not lit.
  panels: Rect[];
  // The sheets that are open.
  sheets: Rect[];
  // The table itself.
  table: Rect;
}

export interface Placement {
  box: Rect;
  side: Side;
  // The pointer's tip, along the side it is on, from that side's start.
  along: number;
  // The area of panels it covers, and of what is lit.
  covered: number;
  litCovered: number;
  look: Look;
  // The bubble is taller than the window has room for: its text scrolls inside it, with the foot in view.
  scrolls: boolean;
}

export const right = (rect: Rect): number => rect.x + rect.w;
export const bottom = (rect: Rect): number => rect.y + rect.h;

export function intersects(a: Rect, b: Rect): boolean {
  return a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);
}

function intersection(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return { x, y, w: Math.max(0, Math.min(right(a), right(b)) - x), h: Math.max(0, Math.min(bottom(a), bottom(b)) - y) };
}

export function united(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(right(a), right(b)) - x, h: Math.max(bottom(a), bottom(b)) - y };
}

export function contains(outer: Rect, inner: Rect): boolean {
  return outer.x <= inner.x && outer.y <= inner.y && right(outer) >= right(inner) && bottom(outer) >= bottom(inner);
}

export function grown(rect: Rect, by: number): Rect {
  return { x: rect.x - by, y: rect.y - by, w: rect.w + 2 * by, h: rect.h + 2 * by };
}

function same(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

const centre = (rect: Rect) => ({ x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 });

function isRinged(ringed: readonly Rect[], rect: Rect): boolean {
  return ringed.some((ring) => contains(ring, rect));
}

// How much of `box` lies on `rects`, summed.
function areaOver(box: Rect, rects: readonly Rect[]): number {
  return rects.reduce((area, rect) => {
    const both = intersection(box, rect);
    return area + both.w * both.h;
  }, 0);
}

// What the light of each lit rect covers: the rect with its reach, wider round a ring.
export function lightOf(lit: readonly Rect[], ringed: readonly Rect[]): Rect[] {
  return lit.map((rect) => grown(rect, isRinged(ringed, rect) ? RING_REACH : SOFT_REACH));
}

// What a bubble keeps off: each lit rect, with the light and ring round it and a gap.
export function avoiding(lit: readonly Rect[], ringed: readonly Rect[]): Rect[] {
  return lightOf(lit, ringed).map((rect) => grown(rect, KEEP_OFF));
}

// What the bubble speaks of: the first thing lit, with whatever lies against it. Null when nothing is lit.
export function anchorOf(lit: readonly Rect[], ringed: readonly Rect[]): Rect | null {
  if (lit.length === 0) {
    return null;
  }
  let anchor = lit[0];
  for (let grew = true; grew; ) {
    grew = false;
    for (const rect of lit) {
      if (intersects(grown(rect, JOINED), anchor) && !contains(anchor, rect)) {
        anchor = united(anchor, rect);
        grew = true;
      }
    }
  }
  return grown(anchor, ringed.some((ring) => same(ring, lit[0])) ? RING_REACH : SOFT_REACH);
}

// A ring round one thing, or round several of a kind that lie side by side: two open cards of one seat, say.
export interface Ring {
  kind: string;
  rect: Rect;
}

export function addToRings(rings: Ring[], kind: string, rect: Rect): void {
  const near = grown(rect, JOINED);
  for (const ring of rings) {
    if (ring.kind === kind && intersects(near, ring.rect)) {
      ring.rect = united(ring.rect, rect);
      return;
    }
  }
  rings.push({ kind, rect });
}

function coordinates(from: number, to: number): number[] {
  const count = Math.ceil((to - from) / PITCH);
  return [...Array.from({ length: Math.max(0, count) }, (_, index) => from + index * PITCH), to];
}

// Where the step count is: centred on the bubble, and where that would crowd Leave or Next, centred in the room they
// leave. Null when even that room is too narrow, so this width will not do.
export function countLeft(width: number, pad: number, leaveWidth: number, countWidth: number, nextWidth: number | null): number | null {
  const afterLeave = 22;
  const beforeNext = 16;
  const roomLeft = pad + leaveWidth + afterLeave;
  const roomRight = width - pad - (nextWidth === null ? 0 : beforeNext + nextWidth);
  if (roomRight - roomLeft < countWidth) {
    return null;
  }
  const left = (width - countWidth) / 2;
  return left < roomLeft || left + countWidth > roomRight ? (roomLeft + roomRight - countWidth) / 2 : left;
}

// The best place for a bubble of this size, or null when it fits nowhere in `window`. `window` is the whole window; the
// bubble keeps a margin from its edges.
export function choose(
  size: Size,
  window: Rect,
  anchor: Rect | null,
  avoid: readonly Rect[],
  around: Surroundings,
  lit: readonly Rect[] = [],
  kept: readonly Rect[] = [],
): Omit<Placement, "look" | "scrolls"> | null {
  const area = { x: window.x + MARGIN, y: window.y + MARGIN, w: window.w - 2 * MARGIN, h: window.h - 2 * MARGIN };
  const { w: width, h: height } = size;
  if (width > area.w || height > area.h) {
    return null;
  }

  // With nothing lit there is nothing to stand beside: the middle of the window, or the free place nearest it where something that
  // stays usable lies there.
  if (anchor === null) {
    const middle = centre(area);
    const box = { x: Math.round(middle.x - width / 2), y: Math.round(middle.y - height / 2), w: width, h: height };
    if (!avoid.some((hit) => intersects(box, hit)) && areaOver(box, lit) === 0 && areaOver(box, kept) === 0) {
      return { box, side: "none", along: 0, covered: 0, litCovered: 0 };
    }
  }

  const whole = width * height;
  const focus = centre(anchor ?? area);
  const diagonal = Math.hypot(area.w, area.h);
  let best: Omit<Placement, "look" | "scrolls"> | null = null;
  let least = Number.POSITIVE_INFINITY;

  const consider = (box: Rect, side: Side, along: number, extra: number) => {
    if (box.x < area.x - 0.01 || box.y < area.y - 0.01 || right(box) > right(area) + 0.01 || bottom(box) > bottom(area) + 0.01) {
      return;
    }
    if (avoid.some((hit) => intersects(box, hit))) {
      return;
    }
    const covered = areaOver(box, around.panels) + areaOver(box, around.sheets);
    const onTable = intersection(box, around.table);
    const here = centre(box);
    const away = Math.hypot(here.x - focus.x, here.y - focus.y);
    const onLit = areaOver(box, lit) + KEPT_WORTH * areaOver(box, kept);
    const cost = (onLit / whole) * LIT_COST + (covered / whole) * PANEL_COST + ((onTable.w * onTable.h) / whole) * TABLE_COST + (away / diagonal) * DISTANCE_COST + extra;
    if (cost < least) {
      least = cost;
      best = { box, side, along, covered, litCovered: onLit };
    }
  };

  // Beside it, with the pointer on the edge that faces it. Below first, then the right, above and the left; and the
  // pointer at the bubble's start, middle or end.
  const acrossAt = [77, width / 2, width - 77];
  const downAt = [60, height / 2, height - 60];
  const middle = anchor === null ? null : centre(anchor);
  for (let index = 0; middle !== null && anchor !== null && index < 3; index++) {
    const slant = index * 2;
    const left = Math.min(Math.max(middle.x - acrossAt[index], area.x), right(area) - width);
    const top = Math.min(Math.max(middle.y - downAt[index], area.y), bottom(area) - height);
    const along = middle.x - left;
    const alongDown = middle.y - top;
    if (along >= POINTER_FROM_CORNER && along <= width - POINTER_FROM_CORNER) {
      consider({ x: left, y: bottom(anchor) + GAP, w: width, h: height }, "top", along, slant);
      consider({ x: left, y: anchor.y - GAP - height, w: width, h: height }, "bottom", along, 8 + slant);
    }
    if (alongDown >= POINTER_FROM_CORNER && alongDown <= height - POINTER_FROM_CORNER) {
      consider({ x: right(anchor) + GAP, y: top, w: width, h: height }, "left", alongDown, 4 + slant);
      consider({ x: anchor.x - GAP - width, y: top, w: width, h: height }, "right", alongDown, 12 + slant);
    }
  }

  // Standing apart, with no pointer, in the free place nearest what it speaks of.
  for (const top of coordinates(area.y, bottom(area) - height)) {
    for (const left of coordinates(area.x, right(area) - width)) {
      // Places as near as each other go to the left, where reading starts.
      const leftward = (left + width / 2 - area.x) / area.w;
      consider({ x: left, y: top, w: width, h: height }, "none", 0, APART_COST + leftward * LEFT_COST);
    }
  }
  return best;
}

// What it takes to set a bubble out in a look: its size, or null when that look will not do.
export type Measure = (look: Look) => Size | null;

// The largest bubble that fits and keeps off the panels, or else the one that covers least of them, the larger on a tie.
export function fit(measure: Measure, window: Rect, anchor: Rect | null, avoid: readonly Rect[], around: Surroundings): Placement | null {
  let chosen: Placement | null = null;
  for (const look of LOOKS) {
    const size = measure(look);
    const found = size === null ? null : choose(size, window, anchor, avoid, around);
    if (found === null) {
      continue;
    }
    const clear = found.covered === 0;
    if (chosen === null || clear || found.covered < chosen.covered) {
      chosen = { ...found, look, scrolls: false };
    }
    if (clear) {
      break;
    }
  }
  return chosen;
}

// Nothing is free of what is lit: the bubble that covers least of what is lit, then of the panels, the larger on a tie,
// with nothing kept off. In a window too small for any look, the smallest look as tall as the window lets it be, its
// text scrolling inside.
export function fitAnywhere(measure: Measure, window: Rect, anchor: Rect | null, around: Surroundings, lit: readonly Rect[] = [], kept: readonly Rect[] = []): Placement | null {
  let chosen: Placement | null = null;
  for (const look of LOOKS) {
    const size = measure(look);
    const found = size === null ? null : choose(size, window, anchor, [], around, lit, kept);
    if (found !== null && (chosen === null || found.litCovered < chosen.litCovered || (found.litCovered === chosen.litCovered && found.covered < chosen.covered))) {
      chosen = { ...found, look, scrolls: false };
    }
  }
  if (chosen !== null) {
    return chosen;
  }
  const room = { w: Math.max(0, window.w - 2 * MARGIN), h: Math.max(0, window.h - 2 * MARGIN) };
  // The widest look of the smallest type that the window is wide enough for, which has the least of its text to scroll; in a
  // window narrower than every look, the narrowest, squeezed to the window.
  const small = LOOKS.filter((look) => look.scale === LOOKS[LOOKS.length - 1].scale);
  const smallest = [...small.filter((look) => look.width <= room.w), small[small.length - 1]].find((look) => measure(look) !== null);
  const size = smallest === undefined ? null : measure(smallest);
  if (smallest === undefined || size === null) {
    return null;
  }
  const squeezed = { w: Math.min(size.w, room.w), h: Math.min(size.h, room.h) };
  const found = choose(squeezed, window, anchor, [], around, lit, kept);
  return found === null ? null : { ...found, look: smallest, scrolls: squeezed.h < size.h };
}

// The bubble's place for what a step lights, and for what the lesson keeps lit and usable: the bubble never covers those, and
// stands beside what the step lights alone.
export function place(measure: Measure, window: Rect, lit: readonly Rect[], ringed: readonly Rect[], around: Surroundings, kept: readonly Rect[] = []): Placement | null {
  const anchor = anchorOf(lit, ringed);
  return fit(measure, window, anchor, [...avoiding(lit, ringed), ...avoiding(kept, [])], around) ?? fitAnywhere(measure, window, anchor, around, lightOf(lit, ringed), kept);
}

// The place for something of one size that has no looks, such as the tab a bubble folds to: the rules of `place`.
export function placeFixed(size: Size, window: Rect, lit: readonly Rect[], ringed: readonly Rect[], around: Surroundings, kept: readonly Rect[] = []): Placement | null {
  return place((look) => (look === LOOKS[0] ? size : null), window, lit, ringed, around, kept);
}

// Whether a bubble at `box` covers more than FOLD_SHARE of the area of any one of the places a step lights. Each place counts
// on its own: a sliver over something large is no reason to fold the bubble away.
export function coversLit(box: Rect, lights: readonly Rect[]): boolean {
  return lights.some((light) => areaOver(box, [light]) / (light.w * light.h) > FOLD_SHARE);
}

// The bubble's place, and whether it has a button to fold it away. It is placed with no room kept for the button; if it covers
// much of a lit place it is placed again with the room, and keeps the button only if it still does.
export function placeFoldable(placeWith: (room: boolean) => Placement | null, lights: readonly Rect[]): { placement: Placement | null; foldable: boolean } {
  const first = placeWith(false);
  if (first === null || !coversLit(first.box, lights)) {
    return { placement: first, foldable: false };
  }
  const again = placeWith(true);
  return { placement: again, foldable: again !== null && coversLit(again.box, lights) };
}
