import { sizeForHeight } from "../cardSize";
import { centre, playedCardHeight, rackRadius, trumpTraySize, type Placement, type Point, type Rect, type Size } from "../space";
import { MOST_CARDS, extent, frameRotation, railRect } from "./rack";
import { panelRect } from "./seats";

// The phone's table, in the window's own units: a window of at least 640 by 360, drawn whole and scaled up by the view.
// Everything here depends on the window, the seats and the sizes the panels measure, never on the moment of the game, so
// that nothing on the table moves between the bidding and the play, or when a panel opens or shuts.

// The wood's box in table units, which the wood, the logo and the played cards are drawn in.
export const BOX = 1020;
export const BOX_CENTRE = BOX / 2;

export const EDGE = 6;
export const TOP = 4;
export const BUTTON = 40;
export const BUTTON_GAP = 5;

// A notice stands between the corners, with this much air at each side, and is never left narrower than this.
export const CORNER_AIR = 8;
const NOTICE = 240;
export const PLATE = { w: 132, h: 36 } as const;
export const MINE = { w: 184, h: 26 } as const;
export const GAP = 4;

// A card of yours is this wide, and its face this much taller than it is wide.
export const CARD_WIDTH = 66;
const CARD_ASPECT = 726 / 500;
export const CARD_HEIGHT = CARD_WIDTH * CARD_ASPECT;
export const FAN_TURN = 2.2;
const FAN_ARC = 0.7;
const HINGE_DEPTH = 1.3;
const STEP_SHARE = 0.84;
const LEAST_STEP = 24;
const LIFT_LEGAL = 11;
const LIFT_SELECTED = 27;

// The hand's top is this far over the window's foot unless the half of each card that must show asks for more, and your
// plate stands 1 over the foot.
const HAND_RISE = 78;
const PLATE_FOOT = 1;

// The wood's rim is this much under the hand's top, which covers a little of the wood's near edge.
const COVER = 19;

// Seats stand with their near edge this share of the wood's radius from the centre.
const SEAT_SHARE = 0.86;

// The bid row, as wide as nine bids of 40 and the words before them, the bids alone, or bids of 36: the narrower it is, the
// more room the panels beside your hand have. Your hand is no wider than the row.
export type RowForm = "words" | "bids" | "close";
export const ROW_WIDTH: Record<RowForm, number> = { words: 508, bids: 426, close: 390 };
export const ROW_HEIGHT = 47;
const BID_PITCH: Record<RowForm, number> = { words: 46, bids: 46, close: 42 };

// Whether the words stand before this many bids within the row's width: a row too narrow for them beside nine bids has the
// room where there are fewer.
export function rowHasWords(form: RowForm, bids: number): boolean {
  return form === "words" || (MOST_CARDS + 1 - bids) * BID_PITCH[form] >= ROW_WIDTH.words - ROW_WIDTH.bids;
}
const ROW_AIR = 2;

// The line above your hand.
export const PROMPT = { w: 240, h: 22 } as const;
const PROMPT_AIR = 2;

// A played card at its natural size, on a wood of this radius, and how much larger it may be where the table has room. A
// card held face up over a plate grows less: it hangs over the plate, and the plates would need the room.
const PLAYED = { w: 37, h: 54 } as const;
const NATURAL_RADIUS = 148.5;
const LARGEST_PLAYED = 1.6;
const LARGEST_FACE = 1.25;
const CARD_GAP = 3;

// How much of a rack shows past the edge of its player's plate, and how near the window's top a card held over a plate's
// picture may come.
const RACK_SHOWN = 15;
const FACE_TOP = 2;

// The middle of a plate's portrait, across from its left edge, which a card held face up over it is centred on.
export const PORTRAIT_MIDDLE = 18;

// The panels beside your hand: how far they stand over the window's foot, and the tabs over their corners, each with how far
// it is from the panel.
export const PANEL_FOOT = 5;
export const TAB = { w: 46, h: 20 } as const;
const TAB_GAP = 1;

export interface Box extends Rect {}

// What the scores show: every column, all but the streak, or the names, the bids and the tricks taken.
export type ScoresForm = "full" | "points" | "names";
const SCORES_FORMS: readonly ScoresForm[] = ["full", "points", "names"];

// The trick panel with its last line, or without it, which the line above your hand says too.
export type TrickForm = "full" | "brief";
const TRICK_FORMS: readonly TrickForm[] = ["full", "brief"];

// What the layout is told that only the live elements know: how large each panel is in each of its forms, with real names in
// the real language at its largest, the round chip, and how wide the control beside the buttons is in its wide form (none
// where there is no control).
export interface PhoneMeasures {
  chip: Size;
  scores: Record<ScoresForm, Size>;
  trick: Record<TrickForm, Size>;
  control: number | null;
}

// A panel's place: where it lies when it is open, in the form it has the room for, and the tab that opens and shuts it, which
// stands still whichever it is.
export interface PanelPlace<Form> {
  form: Form;
  box: Box;
  tab: Box;
  // Whether the panel is open from the start, with no choice made: it lies where it covers nothing.
  fits: boolean;
}

// The scores' place has the tab of the columns there is no room for, and where the panel lies with all of them shown, over
// whatever is there. There is no such tab where every column is shown.
export interface ScoresPlace extends PanelPlace<ScoresForm> {
  columns: Box | null;
  whole: Box;
}

export interface Panels {
  trick: PanelPlace<TrickForm>;
  scores: ScoresPlace;
}

export interface HandFan {
  cx: number;
  top: number;
  cw: number;
  ch: number;
  maxStep: number;
  maxSpan: number;
  arc: number;
  rot: number;
  liftLegal: number;
  liftSel: number;
}

export interface PlateBox extends Box {
  kind: "plate" | "mine";
}

// A played card, by its centre, with its turn in degrees as the desktop turns a card towards its player.
export interface PlayedBox {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
}

export interface PhoneLayout {
  w: number;
  h: number;
  table: { cx: number; cy: number; R: number };
  // By steps from the bottom seat: yours first, then the others clockwise.
  plates: PlateBox[];
  angles: number[];
  buttons: Box[];
  chip: Box;
  control: Box | null;
  // The trump's tray in the middle of the felt, its frame included.
  trump: Box;
  played: PlayedBox[];
  marks: Placement[];
  // Where the pill of a bid said out loud hangs for each seat: its top and the middle of its width.
  bubbles: Point[];
  hand: HandFan | null;
  row: (Box & { form: RowForm }) | null;
  prompt: Box | null;
  panels: Panels;
  // Where each seat's rack stands, in the table's units: its direction from the centre, and the circle it stands on. None for
  // yours, which is the fan.
  racks: ({ angle: number; radius: number } | null)[];
  // A card held face up over each plate's picture.
  faces: Box[];
  // False where the played cards had to be drawn smaller than they should, or the plates could not all keep clear.
  roomy: boolean;
}

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
const rad = (degrees: number): number => (degrees * Math.PI) / 180;

// The directions the desktop seats its players in, from the table's centre to the middle of each name panel, clockwise
// from the seat after yours, in radians with y down. Each seat's name, its played card and the lead mark share one line.
const directions = new Map<number, number[]>();

export function directionsFor(seatCount: number): number[] {
  let found = directions.get(seatCount);
  if (found === undefined) {
    found = [];
    for (let step = 1; step < seatCount; step++) {
      const panel = panelRect(seatCount, 0, step);
      if (panel === null) {
        return [];
      }
      found.push(Math.atan2(panel.y + panel.h / 2 - centre.y, panel.x + panel.w / 2 - centre.x));
    }
    directions.set(seatCount, found);
  }
  return found;
}

// The unit the phone draws in: a window of w by h pixels is drawn for 640 by 360 at least, and scaled by this much.
export function phoneScale(w: number, h: number): number {
  return Math.min(w / 640, h / 360);
}

export function overlaps(a: Box, b: Box, gap = 0): boolean {
  return a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
}

export function inside(a: Box, w: number, h: number, margin = 0): boolean {
  return a.x >= margin - 1e-6 && a.y >= margin - 1e-6 && a.x + a.w <= w - margin + 1e-6 && a.y + a.h <= h - margin + 1e-6;
}

// The corners of a box of this size about this centre, turned by `degrees`.
function corners(cx: number, cy: number, w: number, h: number, degrees: number): Point[] {
  const [sin, cos] = [Math.sin(rad(degrees)), Math.cos(rad(degrees))];
  return [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ].map(([x, y]) => ({ x: cx + x * cos - y * sin, y: cy + x * sin + y * cos }));
}

// Whether two convex shapes overlap, by the separating axis.
function polygonsOverlap(a: readonly Point[], b: readonly Point[]): boolean {
  for (const shape of [a, b]) {
    for (let i = 0; i < shape.length; i++) {
      const next = shape[(i + 1) % shape.length];
      const axis = { x: shape[i].y - next.y, y: next.x - shape[i].x };
      let aLow = Infinity;
      let aHigh = -Infinity;
      let bLow = Infinity;
      let bHigh = -Infinity;
      for (const point of a) {
        const value = point.x * axis.x + point.y * axis.y;
        aLow = Math.min(aLow, value);
        aHigh = Math.max(aHigh, value);
      }
      for (const point of b) {
        const value = point.x * axis.x + point.y * axis.y;
        bLow = Math.min(bLow, value);
        bHigh = Math.max(bHigh, value);
      }
      if (aHigh <= bLow || bHigh <= aLow) {
        return false;
      }
    }
  }
  return true;
}

function boxCorners(box: Box, grow = 0): Point[] {
  return corners(box.x + box.w / 2, box.y + box.h / 2, box.w + 2 * grow, box.h + 2 * grow, 0);
}

function cardCorners(card: PlayedBox): Point[] {
  return corners(card.x, card.y, card.w, card.h, card.rotation);
}

// A card's two axes after its turn: across its width and along its height.
interface Turn {
  u: Point;
  v: Point;
}

function turnOf(degrees: number): Turn {
  const [sin, cos] = [Math.sin(rad(degrees)), Math.cos(rad(degrees))];
  return { u: { x: cos, y: sin }, v: { x: -sin, y: cos } };
}

// A shape as the bands between parallel lines that hold it: a card meets the shape where it meets every one of its bands.
interface Band {
  nx: number;
  ny: number;
  low: number;
  high: number;
}

// The bands of a convex shape that a card of this turn can be told apart from it by: one along each of the card's two axes and
// one across each side of the shape that is not parallel to another, all across a unit of length.
function shapeBands(points: readonly Point[], turn: Turn): Band[] {
  const found: Point[] = [turn.u, turn.v];
  points.forEach((from, at) => {
    const to = points[(at + 1) % points.length];
    const long = Math.hypot(to.x - from.x, to.y - from.y);
    const axis = { x: (from.y - to.y) / long, y: (to.x - from.x) / long };
    if (!found.some((other) => Math.abs(axis.x * other.y - axis.y * other.x) < 1e-9)) {
      found.push(axis);
    }
  });
  return found.map(({ x, y }) => {
    const values = points.map((point) => point.x * x + point.y * y);
    return { nx: x, ny: y, low: Math.min(...values), high: Math.max(...values) };
  });
}

// Narrows `sweep`, the part of a way out as the distances where it begins and ends, to where a card of this size and turn, its
// middle on the way, is within `gap` of what lies between two lines across the unit direction (nx, ny). False where never.
function narrow(sweep: [number, number], nx: number, ny: number, low: number, high: number, from: Point, way: Point, size: Size, turn: Turn, gap: number): boolean {
  const reach = Math.abs(nx * turn.u.x + ny * turn.u.y) * (size.w / 2) + Math.abs(nx * turn.v.x + ny * turn.v.y) * (size.h / 2) + gap;
  const at = nx * from.x + ny * from.y;
  const speed = nx * way.x + ny * way.y;
  if (Math.abs(speed) < 1e-9) {
    return at > low - reach && at < high + reach;
  }
  const [one, two] = [(low - reach - at) / speed, (high + reach - at) / speed];
  sweep[0] = Math.max(sweep[0], Math.min(one, two));
  sweep[1] = Math.min(sweep[1], Math.max(one, two));
  return sweep[0] < sweep[1];
}

// Whether a card of this size and turn, its middle on a way out from `from`, comes within `gap` of a shape, and where: the
// distances at which it begins to and ceases to, left in `sweep`.
function touching(bands: readonly Band[], from: Point, way: Point, size: Size, turn: Turn, gap: number, sweep: [number, number]): boolean {
  sweep[0] = -Infinity;
  sweep[1] = Infinity;
  for (const { nx, ny, low, high } of bands) {
    if (!narrow(sweep, nx, ny, low, high, from, way, size, turn, gap)) {
      return false;
    }
  }
  return true;
}

// A card or the trump's tray where it lies: by its middle, with half its size and its turn.
interface Laid extends Point {
  hw: number;
  hh: number;
  turn: Turn;
}

// The same for a card or a tray, which a card meets where it meets it along each of their four axes.
function touchingLaid(laid: Laid, from: Point, way: Point, size: Size, turn: Turn, gap: number, sweep: [number, number]): boolean {
  sweep[0] = -Infinity;
  sweep[1] = Infinity;
  for (const axis of [laid.turn.u, laid.turn.v, turn.u, turn.v]) {
    const middle = axis.x * laid.x + axis.y * laid.y;
    const half = Math.abs(axis.x * laid.turn.u.x + axis.y * laid.turn.u.y) * laid.hw + Math.abs(axis.x * laid.turn.v.x + axis.y * laid.turn.v.y) * laid.hh;
    if (!narrow(sweep, axis.x, axis.y, middle - half, middle + half, from, way, size, turn, gap)) {
      return false;
    }
  }
  return true;
}

// How far a box is from a point, zero where it holds it.
function distanceFrom(box: Box, point: Point): number {
  const dx = Math.max(box.x - point.x, 0, point.x - (box.x + box.w));
  const dy = Math.max(box.y - point.y, 0, point.y - (box.y + box.h));
  return Math.hypot(dx, dy);
}

// Where a card of the hand is, as a fan of `count` cards places it: its top-left corner before it is turned, and its turn in
// degrees about a point 1.3 of its heights below its top.
export function handSlots(fan: HandFan, count: number): { x: number; y: number; rot: number }[] {
  const gaps = Math.max(count - 1, 0);
  const step = count > 1 ? Math.max(0, Math.min(fan.maxStep, (fan.maxSpan - fan.cw) / gaps)) : 0;
  const span = gaps * step + fan.cw;
  return Array.from({ length: count }, (_, i) => {
    const d = i - gaps / 2;
    return { x: fan.cx - span / 2 + i * step, y: fan.top + fan.arc * d * d, rot: fan.rot * d };
  });
}

// A card of the hand as the table places its cards: by its centre, after the turn about its hinge.
export function handPlacement(fan: HandFan, count: number, slot: number): Placement {
  const at = handSlots(fan, count)[slot];
  const radians = rad(at.rot);
  const arm = (HINGE_DEPTH - 0.5) * fan.ch;
  const hinge = { x: at.x + fan.cw / 2, y: at.y + HINGE_DEPTH * fan.ch };
  return { x: hinge.x + arm * Math.sin(radians), y: hinge.y - arm * Math.cos(radians), rotation: at.rot };
}

export function cardSize(fan: HandFan): Size {
  return { w: fan.cw, h: fan.ch };
}

// A point `share` of the way down a card of the fan, at its left or right side, after the turn.
function cardPoint(fan: HandFan, slot: { x: number; y: number; rot: number }, share: number, right: boolean): Point {
  const radians = rad(slot.rot);
  const dx = right ? fan.cw / 2 : -fan.cw / 2;
  const dy = share * fan.ch - HINGE_DEPTH * fan.ch;
  return {
    x: slot.x + fan.cw / 2 + dx * Math.cos(radians) - dy * Math.sin(radians),
    y: slot.y + HINGE_DEPTH * fan.ch + dx * Math.sin(radians) + dy * Math.cos(radians),
  };
}

// How much of the card's top, as a share of its height, shows above your plate and the window's foot, for the worst card of
// a hand of any size.
function shownShare(fan: HandFan, plate: Box, foot: number): number {
  let least = 1;
  for (let count = 2; count <= MOST_CARDS; count++) {
    for (const slot of handSlots(fan, count)) {
      for (const right of [false, true]) {
        // The card's lowest point that is still within the share asked for, found along its side.
        const reach = (limit: number): number => {
          let low = 0;
          let high = 1;
          for (let i = 0; i < 24; i++) {
            const middle = (low + high) / 2;
            if (cardPoint(fan, slot, middle, right).y <= limit) {
              low = middle;
            } else {
              high = middle;
            }
          }
          return low;
        };
        const point = cardPoint(fan, slot, 0, right);
        const under = point.x >= plate.x && point.x <= plate.x + plate.w;
        least = Math.min(least, reach(under ? plate.y : foot));
      }
    }
  }
  return least;
}

// The room the hand takes from the left: the leftmost point of any card of the hand.
function handLeft(fan: HandFan): number {
  let left = Infinity;
  for (let count = 1; count <= MOST_CARDS; count++) {
    for (const slot of handSlots(fan, count)) {
      for (const right of [false, true]) {
        for (const share of [0, 1]) {
          left = Math.min(left, cardPoint(fan, slot, share, right).x);
        }
      }
    }
  }
  return left;
}

// The window's seats: step 0 is yours, or the watcher's seat at the bottom, and the others follow clockwise.
function anglesFor(seatCount: number): number[] {
  return [Math.PI / 2, ...directionsFor(seatCount)];
}

interface Plan {
  w: number;
  h: number;
  seatCount: number;
  watched: boolean;
  measures: PhoneMeasures;
}

// The largest radius at which every seat's plate, in its direction, stays inside the window's sides.
function sideRadius(plan: Plan, angles: readonly number[]): number {
  const { w } = plan;
  const fits = (R: number): boolean =>
    angles.every((angle, step) => {
      if (step === 0 && !plan.watched) {
        return true;
      }
      const d = SEAT_SHARE * R + (Math.abs(Math.cos(angle)) * PLATE.w) / 2 + (Math.abs(Math.sin(angle)) * PLATE.h) / 2;
      const x = w / 2 + Math.cos(angle) * d;
      return x - PLATE.w / 2 >= EDGE && x + PLATE.w / 2 <= w - EDGE;
    });
  let low = 60;
  let high = w / 2;
  if (fits(high)) {
    return high;
  }
  for (let i = 0; i < 30; i++) {
    const middle = (low + high) / 2;
    if (fits(middle)) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return low;
}

interface Hand {
  fan: HandFan;
  row: Box;
  prompt: Box;
  plate: Box;
  // The lowest and the highest the hand's top may stand, in the window's units.
  lowest: number;
  highest: number;
}

// How wide the hand may spread for its cards, turned as they are, to be no wider than the bid row over it.
function spanFor(w: number, form: RowForm): number {
  const widest = 7 * CARD_WIDTH * STEP_SHARE + CARD_WIDTH;
  const turned = w / 2 - handLeft(fanAt(w, 0, widest)) - widest / 2;
  return clamp(ROW_WIDTH[form] - 2 * turned, 7 * LEAST_STEP + CARD_WIDTH, widest);
}

function fanAt(w: number, top: number, maxSpan: number): HandFan {
  return {
    cx: w / 2,
    top,
    cw: CARD_WIDTH,
    ch: CARD_HEIGHT,
    maxStep: CARD_WIDTH * STEP_SHARE,
    maxSpan,
    arc: FAN_ARC,
    rot: FAN_TURN,
    liftLegal: LIFT_LEGAL,
    liftSel: LIFT_SELECTED,
  };
}

// The hand, with the least rise that shows at least half of each card, and the most that shows all of it.
function handFor(plan: Plan, form: RowForm): Hand {
  const { w, h } = plan;
  const plate = { x: w / 2 - MINE.w / 2, y: h - PLATE_FOOT - MINE.h, w: MINE.w, h: MINE.h };
  const maxSpan = spanFor(w, form);
  const lowestTop = h - HAND_RISE;
  const fanTop = (top: number): HandFan => fanAt(w, top, maxSpan);
  let top = lowestTop;
  while (shownShare(fanTop(top), plate, h) < 0.5 && top > lowestTop - 80) {
    top -= 0.25;
  }
  const lowest = top;
  // All of it: the card's whole height above the plate.
  while (shownShare(fanTop(top), plate, h) < 0.999 && top > lowestTop - 160) {
    top -= 0.5;
  }
  const fan = fanTop(lowest);
  const rowTop = lowest - ROW_AIR - ROW_HEIGHT;
  const across = ROW_WIDTH[form];
  return {
    fan,
    row: { x: w / 2 - across / 2, y: rowTop, w: across, h: ROW_HEIGHT },
    prompt: { x: w / 2 - PROMPT.w / 2, y: lowest - LIFT_SELECTED - PROMPT_AIR - PROMPT.h, w: PROMPT.w, h: PROMPT.h },
    plate,
    lowest,
    highest: top,
  };
}

interface Arrangement {
  played: PlayedBox[];
  trump: Box;
  scale: number;
  roomy: boolean;
}

// A card held face up over a plate's picture: about its middle, or lower where the window's top is too near.
function faceOver(plate: Box, face: Size): Box {
  return { x: plate.x + PORTRAIT_MIDDLE - face.w / 2, y: Math.max(FACE_TOP, plate.y + (plate.h - face.h) / 2), w: face.w, h: face.h };
}

// The room a plate takes, with what a card over its picture overhangs above and below it.
function roomOf(plate: Box, face: Size): Box {
  const held = faceOver(plate, face);
  const y = Math.min(plate.y, held.y);
  return { x: plate.x, y, w: plate.w, h: Math.max(plate.y + plate.h, held.y + held.h) - y };
}

interface Settled {
  plates: Box[];
  // Whether every plate is clear of the others, the controls and the panels.
  clean: boolean;
}

// The plates of the other seats, each in the direction the desktop seats it in with its near edge over the wood's rim, pushed
// apart and away from the controls until nothing touches. A plate over one of the panels goes up until it is clear of the
// panel's tabs. Where `mirrored`, the two sides of the table are each other's mirror image: a control at one side keeps the
// plates clear of the same place at the other.
function settlePlates(
  plan: Plan,
  table: { cx: number; cy: number; R: number },
  angles: readonly number[],
  fixed: readonly Box[],
  panels: readonly Box[],
  lowest: number,
  face: Size,
  mirrored: boolean,
): Settled {
  const { w, seatCount } = plan;
  const { cx, cy, R } = table;
  const rho = SEAT_SHARE * R;
  const steps = plan.watched ? angles.map((_, step) => step) : angles.map((_, step) => step).slice(1);
  const plates = new Map<number, Box>();
  for (const step of steps) {
    const angle = angles[step];
    const d = rho + (Math.abs(Math.cos(angle)) * PLATE.w) / 2 + (Math.abs(Math.sin(angle)) * PLATE.h) / 2;
    plates.set(step, { x: cx + Math.cos(angle) * d - PLATE.w / 2, y: cy + Math.sin(angle) * d - PLATE.h / 2, w: PLATE.w, h: PLATE.h });
  }
  const room = (plate: Box): Box => roomOf(plate, face);
  const most = (plan.watched ? plan.h - TOP : lowest - GAP - ROW_HEIGHT - ROW_AIR) - (PLATE.h + Math.max(PLATE.h, face.h)) / 2;
  const reflect = (box: Box): Box => ({ ...box, x: w - box.x - box.w });
  const withMirrors = (boxes: readonly Box[]): Box[] => (mirrored ? boxes.flatMap((box) => [box, reflect(box)]) : [...boxes]);
  const both = withMirrors(fixed.map((box) => ({ x: box.x - GAP, y: box.y - GAP, w: box.w + 2 * GAP, h: box.h + 2 * GAP })));
  const aside = withMirrors(panels);
  // A box within another would push a plate sideways first and down only then.
  const within = (a: Box, b: Box): boolean => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
  const keep = both.filter((box, at) => !both.some((other, index) => index !== at && within(box, other) && (index < at || !within(other, box))));

  // The lowest a plate may stand here: over the bid row, and over the tabs of a panel it reaches across.
  const floorAt = (plate: Box): number => {
    const below = aside.filter((box) => plate.x < box.x + box.w + GAP && box.x < plate.x + plate.w + GAP);
    const hang = roomOf(plate, face);
    return Math.max(TOP, Math.min(most, ...below.map((box) => box.y - GAP - (hang.y + hang.h - plate.y))));
  };
  const bound = (plate: Box): void => {
    plate.x = clamp(plate.x, EDGE, w - EDGE - PLATE.w);
    plate.y = clamp(plate.y, TOP, floorAt(plate));
  };
  for (const plate of plates.values()) {
    bound(plate);
  }
  const start = [...plates.entries()];
  // Brings each plate and the one across from it to the mean of where the two stand, which the order they were pushed in
  // makes differ a little.
  const mirror = (list: readonly [number, Box][]): void => {
    for (const [step, plate] of list) {
      const other = list.find(([across]) => across === (seatCount - step) % seatCount)?.[1];
      if (other === undefined) {
        continue;
      }
      const x = (plate.x + w - other.x - other.w) / 2;
      const y = (plate.y + other.y) / 2;
      Object.assign(plate, { x, y });
      Object.assign(other, { x: w - x - other.w, y });
    }
  };
  // Moves plates apart and off the controls, sideways where that is less, or only up and down where `vertical`: a row of plates
  // across a narrow window cannot always be eased apart sideways.
  const relax = (vertical: boolean): [number, Box][] => {
    const list: [number, Box][] = start.map(([step, plate]) => [step, { ...plate }]);
    for (let pass = 0; pass < 200; pass++) {
      let moved = false;
      // A plate that meets one of the controls goes under it, or beside it, whichever is less.
      for (const [, plate] of list) {
        for (const box of keep) {
          const r = room(plate);
          if (!overlaps(r, box)) {
            continue;
          }
          const options = [
            { dx: 0, dy: box.y + box.h - r.y },
            { dx: 0, dy: box.y - (r.y + r.h) },
            { dx: box.x + box.w - r.x, dy: 0 },
            { dx: box.x - (r.x + r.w), dy: 0 },
          ].filter((move) => {
            const at = { ...plate, x: plate.x + move.dx, y: plate.y + move.dy };
            return at.x >= EDGE - 1e-6 && at.x + PLATE.w <= w - EDGE + 1e-6 && at.y >= TOP - 1e-6 && at.y <= floorAt(at) + 1e-6;
          });
          const wanted = vertical && options.some((move) => move.dx === 0) ? options.filter((move) => move.dx === 0) : options;
          if (wanted.length === 0) {
            continue;
          }
          const best = wanted.reduce((a, b) => (Math.abs(a.dx) + Math.abs(a.dy) <= Math.abs(b.dx) + Math.abs(b.dy) ? a : b));
          plate.x += best.dx;
          plate.y += best.dy;
          moved = true;
        }
      }
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i][1];
          const b = list[j][1];
          const ra = room(a);
          const rb = room(b);
          if (!overlaps(ra, rb, GAP)) {
            continue;
          }
          const sideways = Math.min(ra.x + ra.w + GAP - rb.x, rb.x + rb.w + GAP - ra.x);
          const upright = Math.min(ra.y + ra.h + GAP - rb.y, rb.y + rb.h + GAP - ra.y);
          if (sideways <= upright) {
            const push = (a.x <= b.x ? -sideways : sideways) / 2 - 0.01;
            a.x += push;
            b.x -= push;
          } else {
            const push = (a.y <= b.y ? -upright : upright) / 2 - 0.01;
            a.y += push;
            b.y -= push;
          }
          moved = true;
        }
      }
      for (const [, plate] of list) {
        const [x, y] = [plate.x, plate.y];
        bound(plate);
        moved = moved || x !== plate.x || y !== plate.y;
      }
      if (mirrored) {
        mirror(list);
      }
      if (!moved) {
        break;
      }
    }
    return list;
  };
  const clean = (list: readonly [number, Box][]): boolean =>
    list.every(
      ([, plate], i) =>
        [...keep, ...aside].every((box) => !overlaps(room(plate), box, -1e-6)) &&
        list.slice(i + 1).every(([, other]) => !overlaps(room(plate), room(other), GAP - 1e-6)),
    );
  let list = relax(false);
  if (!clean(list)) {
    const again = relax(true);
    list = clean(again) ? again : list;
  }
  list.forEach(([step, plate]) => plates.set(step, plate));
  return { plates: angles.map((_, step) => plates.get(step) ?? { x: 0, y: 0, w: 0, h: 0 }), clean: clean(list) };
}

// Where the rack of a plate stands, in the table's units: in the plate's direction, with its rail and the near ends of its
// cards past the plate's edge, and no further out than the racks of the desktop's table.
function rackFor(plate: Box, table: { cx: number; cy: number; R: number }): { angle: number; radius: number } {
  const dx = plate.x + plate.w / 2 - table.cx;
  const dy = plate.y + plate.h / 2 - table.cy;
  const [ux, uy] = [Math.abs(dx), Math.abs(dy)].map((each) => each / Math.hypot(dx, dy));
  // How far from the middle the line to the plate enters it.
  const edge = Math.max(...[[ux, Math.abs(dx) - plate.w / 2], [uy, Math.abs(dy) - plate.h / 2]].map(([share, near]) => (share < 1e-9 ? -Infinity : near / share)));
  const rail = railRect(MOST_CARDS) as Rect;
  return { angle: Math.atan2(dy, dx), radius: Math.min((edge - RACK_SHOWN) / tableScale({ table }) - rail.y, rackRadius) };
}

// The room a full rack takes on the window: its rail's near edge, and its cards, which spread outward.
function rackCorners(rack: { angle: number; radius: number }, table: { cx: number; cy: number; R: number }): Point[] {
  const rail = railRect(MOST_CARDS) as Rect;
  const all = extent(MOST_CARDS) as Rect;
  const k = tableScale({ table });
  const [sin, cos] = [Math.sin(rack.angle), Math.cos(rack.angle)];
  return [
    { x: -rail.w / 2, y: rail.y },
    { x: rail.w / 2, y: rail.y },
    { x: all.w / 2, y: all.y + all.h },
    { x: -all.w / 2, y: all.y + all.h },
  ].map(({ x, y }) => ({ x: table.cx + ((rack.radius + y) * cos - x * sin) * k, y: table.cy + ((rack.radius + y) * sin + x * cos) * k }));
}

// The tray round a card of this size, with the desktop's air and frame in proportion.
function trayAround(card: Size): Size {
  const height = playedCardHeight(4);
  const [whole, natural] = [trumpTraySize(4), sizeForHeight(height)];
  return { w: (card.w * whole.w) / natural.w, h: (card.h * whole.h) / natural.h };
}

// The trump's tray and the cards of the trick, as large as the room lets them be, each on the line from the middle towards its
// seat and turned to face it, as near the middle as it can come. The lines go to the racks, as on the desktop. Where they leave
// the cards smaller than they could be, the lines to the seats are tried too, and used if the cards come out larger.
function arrange(
  plan: Plan,
  table: { cx: number; cy: number; R: number },
  angles: readonly number[],
  plates: readonly Box[],
  hand: Hand | null,
  face: Size,
  largest: number,
): Arrangement {
  const { cx, cy, R } = table;
  const racks = plates.map((plate, step) => (plate.w === 0 || (step === 0 && !plan.watched) ? null : rackFor(plate, table)));
  // What each card keeps clear of wherever the trump is, with how much air: the prompt, the racks, and the plates. A seat's own
  // plate counts as it is, since the card over its picture is the one it plays, and the others' with what that card overhangs.
  const seated = plates.map((plate, step) => {
    const rack = racks[step];
    return rack === null ? null : { plain: boxCorners(plate), room: boxCorners(roomOf(plate, face)), rack: rackCorners(rack, table) };
  });

  // Your card, the one across from it, and then each pair of cards that face each other across the table, which stand as far
  // from the middle as each other.
  const groups: number[][] = [];
  for (let step = 0; step <= angles.length - step; step++) {
    const across = (angles.length - step) % angles.length;
    groups.push(across === step ? [step] : [step, across]);
  }
  const alone = angles.map((_, step) => [step]);
  const upright = turnOf(0);

  // The cards on the lines at these angles, or none unless they come out larger than `beat`.
  const along = (towards: readonly number[], beat: number | null): Arrangement | null => {
    const ways = towards.map((angle) => ({ x: Math.cos(angle), y: Math.sin(angle) }));
    const rotations = towards.map((angle) => frameRotation(angle));
    const turns = rotations.map(turnOf);
    const standing = towards.map((_, step) => [
      ...(hand === null ? [] : [{ bands: [{ nx: 0, ny: 1, low: hand.prompt.y, high: Infinity }], gap: CARD_GAP }]),
      ...seated.flatMap((seat, other) =>
        seat === null
          ? []
          : [
              { bands: shapeBands(seat.rack, turns[step]), gap: 1 },
              { bands: shapeBands(other === step ? seat.plain : seat.room, turns[step]), gap: GAP },
            ],
      ),
    ]);

    const sweep: [number, number] = [0, 0];
    const parts: number[] = [];
    const attemptWith = (scale: number, mid: number, order: readonly number[][]): Arrangement | null => {
      const card = { w: PLAYED.w * scale, h: PLAYED.h * scale };
      const tray = trayAround(card);
      const trumpBox = { x: cx - tray.w / 2, y: mid - tray.h / 2, w: tray.w, h: tray.h };
      const middle = { x: cx, y: mid };
      const placed: Laid[] = [{ x: cx, y: mid, hw: tray.w / 2, hh: tray.h / 2, turn: upright }];
      const played: PlayedBox[] = [];
      for (const steps of order) {
        parts.length = 0;
        const note = (met: boolean): void => {
          if (met) {
            parts.push(sweep[0], sweep[1]);
          }
        };
        for (const step of steps) {
          for (const { bands, gap } of standing[step]) {
            note(touching(bands, middle, ways[step], card, turns[step], gap, sweep));
          }
          for (const laid of placed) {
            note(touchingLaid(laid, middle, ways[step], card, turns[step], CARD_GAP, sweep));
          }
        }
        if (steps.length > 1) {
          // Two cards that go out together are as far apart as one that goes out by the difference is from the middle.
          const [one, two] = steps;
          const apart = { x: ways[two].x - ways[one].x, y: ways[two].y - ways[one].y };
          note(touchingLaid({ x: 0, y: 0, hw: card.w / 2, hh: card.h / 2, turn: turns[one] }, { x: 0, y: 0 }, apart, card, turns[two], CARD_GAP, sweep));
        }
        // The nearest place that is in none of them.
        let t = 0;
        for (let moved = true; moved; ) {
          moved = false;
          for (let at = 0; at < parts.length; at += 2) {
            if (parts[at] < t && parts[at + 1] + 1e-6 > t) {
              t = parts[at + 1] + 1e-6;
              moved = true;
            }
          }
        }
        // The prompt has no far side: a card it stops has no place.
        if (!Number.isFinite(t)) {
          return null;
        }
        for (const step of steps) {
          const at = { x: cx + ways[step].x * t, y: mid + ways[step].y * t, w: card.w, h: card.h, rotation: rotations[step] };
          const { u, v } = turns[step];
          const [across, down] = [(at.x - cx) * u.x + (at.y - cy) * u.y, (at.x - cx) * v.x + (at.y - cy) * v.y];
          // The farthest corner of the card is on the felt.
          if (Math.hypot(Math.abs(across) + card.w / 2, Math.abs(down) + card.h / 2) > R - 4) {
            return null;
          }
          played[step] = at;
          placed.push({ x: at.x, y: at.y, hw: card.w / 2, hh: card.h / 2, turn: turns[step] });
        }
      }
      return { played, trump: trumpBox, scale, roomy: true };
    };
    const attempt = (scale: number, mid: number): Arrangement | null => attemptWith(scale, mid, groups) ?? attemptWith(scale, mid, alone);

    // The largest size at which some height of the trump holds every card, and the middle of the heights that do. A
    // height that is too tight for one size is taken to be too tight for a larger, so each size is tried only at the heights
    // that held the last one that fitted.
    const fitting = (scale: number, among: readonly number[]): number[] => among.filter((offset) => attempt(scale, cy + offset) !== null);
    const offsets = Array.from({ length: 41 }, (_, i) => -i);
    let among = beat === null ? offsets : beat >= largest ? [] : fitting(beat, offsets);
    if (among.length === 0) {
      return null;
    }
    let scale = largest;
    let feasible = fitting(scale, among);
    if (feasible.length === 0) {
      let low = 0.5;
      let high = largest;
      for (let i = 0; i < 10; i++) {
        const middle = (low + high) / 2;
        if (beat !== null && middle <= beat) {
          low = middle;
          continue;
        }
        const fit = fitting(middle, among);
        if (fit.length > 0) {
          low = middle;
          among = fit;
          feasible = fit;
        } else {
          high = middle;
        }
      }
      scale = low;
      if (beat !== null && scale <= beat) {
        return null;
      }
      feasible = feasible.length > 0 ? feasible : fitting(scale, offsets);
    }
    const best = feasible.length === 0 ? null : attempt(scale, cy + feasible[(feasible.length - 1) >> 1]);
    if (best === null) {
      const mid = cy - 8;
      const card = { w: PLAYED.w * 0.5, h: PLAYED.h * 0.5 };
      const tray = trayAround(card);
      return {
        played: angles.map((angle) => ({ x: cx + Math.cos(angle) * 40, y: mid + Math.sin(angle) * 40, w: card.w, h: card.h, rotation: 0 })),
        trump: { x: cx - tray.w / 2, y: mid - tray.h / 2, w: tray.w, h: tray.h },
        scale: 0.5,
        roomy: false,
      };
    }
    return best;
  };

  const own = along(racks.map((rack, step) => rack?.angle ?? angles[step]), null) as Arrangement;
  if (own.scale >= largest) {
    return own;
  }
  // A size within 0.005 of the racks' is not worth turning the cards off their racks for.
  const seat = along(angles, own.roomy ? own.scale + 0.005 : null);
  return seat !== null && ((seat.roomy && !own.roomy) || seat.scale > own.scale + 0.005) ? seat : own;
}

// The lead mark is a diamond this large in the table's units, with this much air about it in the window's.
export const MARK = { w: 40, h: 58 } as const;
const MARK_AIR = 1;

// How far past its card's edge the middle of the lead mark may stand: further, it would be a plate's mark and not the card's.
const MARK_REACH = 18;

// The lead mark's place: on the line from the middle through a played card, just past the card, or beside the card where a
// plate leaves no room there. It is turned as its card is.
function markFor(mid: Point, card: PlayedBox, obstacles: readonly Point[][], k: number): Placement {
  const half = { w: (MARK.w * k) / 2 + MARK_AIR, h: (MARK.h * k) / 2 + MARK_AIR };
  const { u, v } = turnOf(card.rotation);
  const all = [...obstacles, cardCorners(card)];
  const clear = (at: Point): boolean => {
    const diamond = [
      [0, -half.h],
      [half.w, 0],
      [0, half.h],
      [-half.w, 0],
    ].map(([across, down]) => ({ x: at.x + across * u.x + down * v.x, y: at.y + across * u.y + down * v.y }));
    return all.every((other) => !polygonsOverlap(diamond, other));
  };
  // A point `extra` past the card's edge, in this direction from the card's own middle.
  const past = (way: Point, extra: number): Point => {
    const reach = (Math.abs(way.x * u.x + way.y * u.y) * card.w) / 2 + (Math.abs(way.x * v.x + way.y * v.y) * card.h) / 2 + extra;
    return { x: card.x + way.x * reach, y: card.y + way.y * reach };
  };
  // Outward first, then the card's two sides, the one away from the middle before the other, and the higher before the lower
  // where neither is: seats that mirror each other get mirrored marks.
  const out = Math.hypot(card.x - mid.x, card.y - mid.y);
  const outward = { x: (card.x - mid.x) / out, y: (card.y - mid.y) / out };
  const lead = u.x * (card.x < mid.x - 1 ? -1 : 1);
  const first = lead > 1e-9 || (lead > -1e-9 && u.y < 0) ? u : { x: -u.x, y: -u.y };
  for (const way of [outward, first, { x: -first.x, y: -first.y }]) {
    for (let extra = 3; extra <= MARK_REACH; extra += 1) {
      const at = past(way, extra);
      if (clear(at)) {
        return { ...at, rotation: card.rotation };
      }
    }
  }
  return { ...past(first, half.w), rotation: card.rotation };
}

// The room a bid said out loud takes, at its widest, and how far it hangs above a plate when nothing is in the way.
export const BUBBLE = { w: 96, h: 22 } as const;
const BUBBLE_ABOVE = 18;

// Where the pill of a bid hangs for each seat: over its plate where it covers nothing, and otherwise beside it or under it,
// so that it never covers another player's name or the taken and bid, and stays in the window. It covers a played card only
// where there is no other place.
function bubbleSpots(w: number, plates: readonly Box[], others: readonly Box[], cards: readonly Point[][]): Point[] {
  return plates.map((plate, step) => {
    const rest = [...others, ...plates.filter((other, at) => at !== step && other.w > 0)];
    const middle = plate.x + plate.w / 2;
    const candidates: Point[] = [
      { x: middle, y: plate.y - BUBBLE_ABOVE },
      { x: middle, y: plate.y + plate.h + 2 },
      { x: plate.x + plate.w + 2 + BUBBLE.w / 2, y: plate.y + plate.h / 2 - BUBBLE.h / 2 },
      { x: plate.x - 2 - BUBBLE.w / 2, y: plate.y + plate.h / 2 - BUBBLE.h / 2 },
      { x: middle, y: plate.y - BUBBLE_ABOVE - BUBBLE.h },
    ];
    const boxOf = (at: Point): Box => ({ x: at.x - BUBBLE.w / 2, y: at.y, w: BUBBLE.w, h: BUBBLE.h });
    const clear = (at: Point): boolean => {
      const box = boxOf(at);
      return box.x >= 2 && box.x + box.w <= w - 2 && box.y >= 2 && rest.every((other) => !overlaps(box, other, 1));
    };
    const places = candidates.filter(clear);
    return places.find((at) => !cards.some((card) => polygonsOverlap(boxCorners(boxOf(at)), card))) ?? places[0] ?? candidates[0];
  });
}

// The panels, each in the largest form that covers nothing at the window's foot beside your hand, with its tab over the corner at
// the window's edge and the scores' other tab over the far corner. Where no form fits, a panel is shut until the player opens
// it, and then takes the least room.
function panelsFor(plan: Plan, table: { cx: number; cy: number; R: number }, blocks: readonly Box[], smallest: boolean): Panels {
  const { w, h, measures } = plan;
  const boxOf = (size: Size, left: boolean): Box => ({ x: left ? EDGE : w - EDGE - size.w, y: h - PANEL_FOOT - size.h, w: size.w, h: size.h });
  const free = (box: Box): boolean => distanceFrom(box, { x: table.cx, y: table.cy }) >= table.R + 2 && blocks.every((block) => !overlaps(box, block, GAP));
  const tabOver = (box: Box, right: boolean): Box => ({ x: right ? box.x + box.w - TAB.w : box.x, y: box.y - TAB_GAP - TAB.h, w: TAB.w, h: TAB.h });
  const place = <Form extends string>(forms: readonly Form[], sizes: Record<Form, Size>, left: boolean): PanelPlace<Form> => {
    const least = forms[forms.length - 1];
    const form = (smallest ? [least] : forms).find((each) => free(withTabs(boxOf(sizes[each], left))));
    const box = boxOf(sizes[form ?? least], left);
    return { form: form ?? least, box, tab: tabOver(box, !left), fits: form !== undefined };
  };
  const scores = place(SCORES_FORMS, measures.scores, false);
  return {
    trick: place(TRICK_FORMS, measures.trick, true),
    scores: { ...scores, columns: scores.form === "full" ? null : tabOver(scores.box, false), whole: boxOf(measures.scores.full, false) },
  };
}

// A panel's box with the row of tabs over it.
function withTabs(box: Box): Box {
  return { x: box.x, y: box.y - TAB_GAP - TAB.h, w: box.w, h: box.h + TAB_GAP + TAB.h };
}

// What the plates keep clear of at the window's foot: each panel that is open from the start, and the tab of one that is not.
function panelRoom({ trick, scores }: Panels): Box[] {
  return [trick, scores].map((panel) => (panel.fits ? withTabs(panel.box) : panel.tab));
}

// The widest bid row beside which the scores can show every column with the row's words there, or the least they ever show
// without them. Where not even narrow bids leave them that, the row is whole: nothing is gained by giving it up.
function rowFormFor({ w, measures }: Plan): RowForm {
  const beside = (form: RowForm): number => (w - ROW_WIDTH[form]) / 2 - GAP - EDGE;
  if (beside("words") >= measures.scores.full.w) {
    return "words";
  }
  return (["bids", "close"] as const).find((form) => beside(form) >= measures.scores.names.w) ?? "words";
}

// Where the plates stand, and what that leaves for the cards.
interface Seating {
  settled: Settled;
  arrangement: Arrangement;
}

// How much larger the cards have to come out for the plates to stop mirroring each other, and for the control to give up its
// words: an icon alone still says what it does.
const WORTH_UNEVEN = 0.05;
const WORTH_WORDS = 0.02;

// Whether `a` is worth giving `b` up for: it has room where `b` has none, or cards larger by more than `worth`.
function betterSeating(a: Seating, b: Seating, worth: number): boolean {
  if (a.settled.clean !== b.settled.clean) {
    return a.settled.clean;
  }
  if (a.arrangement.roomy !== b.arrangement.roomy) {
    return a.arrangement.roomy;
  }
  return a.arrangement.scale > b.arrangement.scale + worth;
}

// The phone's table for a window of `w` by `h` units, which are at least 640 by 360.
export function layoutPhone(window: Size, seatCount: number, watched: boolean, measures: PhoneMeasures): PhoneLayout {
  const { w, h } = window;
  const count = seatCount < 2 ? 4 : seatCount;
  const plan: Plan = { w, h, seatCount: count, watched, measures };
  const angles = anglesFor(count);

  const buttons: Box[] = [0, 1, 2].map((i) => ({ x: EDGE + i * (BUTTON + BUTTON_GAP), y: EDGE, w: BUTTON, h: BUTTON }));
  const chip = { x: w - EDGE - measures.chip.w, y: EDGE, w: measures.chip.w, h: measures.chip.h };

  // The control stands after the buttons, as wide as its words where that costs the plates and the notices over the table
  // nothing, and the cards next to nothing.
  const after = buttons[2].x + BUTTON + BUTTON_GAP;
  const controls =
    measures.control === null
      ? [null]
      : [measures.control, BUTTON]
          .filter((wide) => wide === BUTTON || after + wide + CORNER_AIR <= (w - NOTICE) / 2)
          .map((wide) => ({ x: after, y: EDGE, w: wide, h: BUTTON }));
  const form = rowFormFor(plan);
  const hand = watched ? null : handFor(plan, form);

  // The wood: as large as the height allows with the hand over its near edge, and no larger than lets the plates reach
  // the window's sides; any height left raises the hand to show more of it, and then moves the table down.
  const side = sideRadius(plan, angles);
  let R: number;
  let cy: number;
  let handTop: number;
  if (hand === null) {
    R = Math.min(side, (h - 2 * TOP - PLATE.h * 2 - 8) / (2 * SEAT_SHARE), h / 2 - TOP);
    cy = h / 2;
    handTop = 0;
  } else {
    const tallest = (hand.lowest + COVER - TOP) / 2;
    R = Math.min(side, tallest);
    const wanted = TOP + 2 * R - COVER;
    handTop = clamp(wanted, hand.highest, hand.lowest);
    const bottom = handTop + COVER;
    cy = Math.max(TOP + R, bottom - R);
  }
  R = Math.max(R, 40);
  const table = { cx: w / 2, cy, R };

  let fan: HandFan | null = null;
  let row: PhoneLayout["row"] = null;
  let prompt: Box | null = null;
  let mine: Box | null = null;
  let lowestForPlates = hand?.lowest ?? h;
  if (hand !== null) {
    fan = { ...hand.fan, top: handTop };
    const shift = handTop - hand.lowest;
    row = { ...hand.row, y: hand.row.y + shift, form };
    prompt = { ...hand.prompt, y: hand.prompt.y + shift };
    mine = hand.plate;
    lowestForPlates = handTop;
  }

  const largest = clamp(R / NATURAL_RADIUS, 1, LARGEST_PLAYED);
  const faceScale = Math.min(largest, LARGEST_FACE);
  const face = { w: PLAYED.w * faceScale, h: PLAYED.h * faceScale };
  const fanBox = fan === null ? null : { x: handLeft(fan), y: fan.top - fan.liftSel, w: w - 2 * handLeft(fan), h: h - fan.top + fan.liftSel };
  // A watcher has the seat at the bottom there instead.
  const foot = watched ? { x: w / 2 - PLATE.w / 2, y: cy, w: PLATE.w, h: h - cy } : null;
  const blocks = [mine, row, prompt, fanBox, foot].filter((box) => box !== null);
  const others = (plates: readonly Box[]): Box[] => plates.filter((plate, step) => plate.w > 0 && (watched || step > 0));

  const seat = (panels: Panels, control: Box | null, mirrored: boolean): Seating => {
    const fixed = [{ x: buttons[0].x, y: buttons[0].y, w: buttons[2].x + BUTTON - buttons[0].x, h: BUTTON }, chip, ...(control === null ? [] : [control])];
    const settled = settlePlates(plan, table, angles, fixed, panelRoom(panels), lowestForPlates, face, mirrored);
    if (mine !== null) {
      settled.plates[0] = mine;
    }
    return { settled, arrangement: arrange(plan, table, angles, settled.plates, hand === null ? null : { ...hand, prompt: prompt as Box }, face, largest) };
  };
  // The plates make room for the panels as they are, and where they cannot, for the panels at their least.
  const solve = (panels: Panels): { panels: Panels; control: Box | null; seating: Seating } => {
    let best: { control: Box | null; seating: Seating; mirrored: boolean } | null = null;
    for (const mirrored of [true, false]) {
      for (const control of controls) {
        if (best !== null && best.seating.settled.clean && best.seating.arrangement.scale >= largest) {
          break;
        }
        const seating = seat(panels, control, mirrored);
        if (best === null || betterSeating(seating, best.seating, mirrored === best.mirrored ? WORTH_WORDS : WORTH_UNEVEN)) {
          best = { control, seating, mirrored };
        }
      }
    }
    return { panels, ...(best as { control: Box | null; seating: Seating }) };
  };
  let solved = solve(panelsFor(plan, table, blocks, false));
  if (!solved.seating.settled.clean) {
    const least = solve(panelsFor(plan, table, blocks, true));
    solved = betterSeating(least.seating, solved.seating, WORTH_UNEVEN) ? least : solved;
  }
  const { panels, control } = solved;
  const { plates } = solved.seating.settled;
  const { arrangement } = solved.seating;

  const mid = { x: table.cx, y: arrangement.trump.y + arrangement.trump.h / 2 };
  // A card held over a plate's picture is at its left end. The marks keep clear of as much at its right end, so that seats that
  // mirror each other have mirrored marks.
  const plated = others(plates).flatMap((plate) => {
    const held = faceOver(plate, face);
    return [plate, held, { ...held, x: 2 * plate.x + plate.w - held.x - held.w }].map((box) => boxCorners(box, 1));
  });
  const cards = arrangement.played.map(cardCorners);
  // The mark keeps clear of everything but your plate, which lies on the line to your own card's mark.
  const marks = arrangement.played.map((card, step) =>
    markFor(
      mid,
      card,
      [...plated, ...cards.filter((_, other) => other !== step), boxCorners(arrangement.trump, 1), ...(prompt === null ? [] : [boxCorners(prompt, 1)])],
      tableScale({ table }),
    ),
  );
  const spots = bubbleSpots(w, plates, [...buttons, chip, ...(control === null ? [] : [control]), ...panelRoom(panels)], cards);

  return {
    w,
    h,
    table,
    plates: plates.map((plate, step) => ({ ...plate, kind: step === 0 && !watched ? ("mine" as const) : ("plate" as const) })),
    angles: [...angles],
    buttons,
    chip,
    control,
    trump: arrangement.trump,
    played: arrangement.played,
    marks,
    bubbles: spots,
    hand: fan,
    row,
    prompt,
    panels,
    racks: plates.map((plate, step) => (step === 0 && !watched ? null : rackFor(plate, table))),
    faces: plates.map((plate) => faceOver(plate, face)),
    roomy: arrangement.roomy,
  };
}

// How wide the Forehead notice is on the phone's table, in the window's own units, and how far it keeps from what it must not
// cover.
export const FOREHEAD_NOTICE_WIDTH = 200;
const NOTICE_AIR = 3;
const NOTICE_STEP = 2;

// What the Forehead notice must not cover on the phone's table: every plate, the card held over each of the others' (their
// racks are not drawn while they are held up), the buttons and what stands with them at the top, the two panels with their
// tabs, and your own card. The bid row and its prompt are not shown while the notice is up.
function noticeObstacles(layout: PhoneLayout): Box[] {
  const watched = layout.hand === null;
  const faces = layout.faces.filter((face, step) => face.w > 0 && (watched || step > 0));
  const plates = layout.plates.filter((plate) => plate.w > 0);
  const own = layout.hand === null ? [] : [cardBox(layout.hand)];
  const { trick, scores } = layout.panels;
  const panels = [trick.tab, scores.tab, ...(trick.fits ? [trick.box] : []), ...(scores.fits ? [scores.box] : []), ...(scores.fits && scores.columns !== null ? [scores.columns] : [])];
  return [...plates, ...faces, ...layout.buttons, layout.chip, ...(layout.control === null ? [] : [layout.control]), ...panels, ...own];
}

// The box of the one card of your hand in a Forehead round.
function cardBox(fan: HandFan): Box {
  const place = handPlacement(fan, 1, 0);
  return { x: place.x - fan.cw / 2, y: place.y - fan.ch / 2, w: fan.cw, h: fan.ch };
}

// Where the Forehead notice of this size stands on the phone's table: the place nearest the middle of the felt where it
// covers no card, plate or button and stays inside the window. Where there is none it stands where it covers the least,
// which no window of the table's size and no number of players needs.
export function noticeBox(layout: PhoneLayout, size: Size): Box {
  const obstacles = noticeObstacles(layout);
  const { cx, cy } = layout.table;
  const free = (box: Box): boolean => obstacles.every((other) => !overlaps(box, other, NOTICE_AIR));
  const covered = (box: Box): number =>
    obstacles.reduce((sum, other) => sum + Math.max(0, Math.min(box.x + box.w, other.x + other.w) - Math.max(box.x, other.x)) * Math.max(0, Math.min(box.y + box.h, other.y + other.h) - Math.max(box.y, other.y)), 0);
  const [right, bottom] = [layout.w - EDGE - size.w, layout.h - EDGE - size.h];
  let clear: Box | null = null;
  let nearest = Infinity;
  let least: Box | null = null;
  let leastCovered = Infinity;
  for (let y = EDGE; y <= bottom; y += NOTICE_STEP) {
    for (let x = EDGE; x <= right; x += NOTICE_STEP) {
      const far = Math.hypot(x + size.w / 2 - cx, y + size.h / 2 - cy);
      const box = { x, y, w: size.w, h: size.h };
      if (far < nearest && free(box)) {
        clear = box;
        nearest = far;
      }
      // Where nothing is clear, the place that covers least; counted only once nothing clear has been found.
      if (clear === null) {
        const under = covered(box);
        if (under < leastCovered) {
          least = box;
          leastCovered = under;
        }
      }
    }
  }
  return clear ?? least ?? { x: Math.max(0, (layout.w - size.w) / 2), y: Math.max(0, (layout.h - size.h) / 2), w: size.w, h: size.h };
}

// A table unit's place in the window's own units: the table is drawn `2 * R / BOX` times its size with its centre at the
// circle's.
export function tableScale(layout: Pick<PhoneLayout, "table">): number {
  return (2 * layout.table.R) / BOX;
}

export function toWindow(layout: Pick<PhoneLayout, "table">, point: Point): Point {
  const k = tableScale(layout);
  return { x: layout.table.cx + (point.x - centre.x) * k, y: layout.table.cy + (point.y - centre.y) * k };
}

export function toTable(layout: Pick<PhoneLayout, "table">, point: Point): Point {
  const k = tableScale(layout);
  return { x: centre.x + (point.x - layout.table.cx) / k, y: centre.y + (point.y - layout.table.cy) / k };
}
