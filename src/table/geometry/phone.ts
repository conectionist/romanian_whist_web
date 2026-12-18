import { centre, type Placement, type Point, type Rect, type Size } from "../space";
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
const MOST_CARDS = 8;
const STEP_SHARE = 0.84;
const LEAST_STEP = 24;
// The hand closes up to this step, a share of a card's width, before the control at the bottom left gives up its words.
const ROOMY_STEP = 46;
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

// How much lower the two side players of a table of four, and their cards, stand than their direction says.
const SIDE_DROP = 26;

// The bid row: tall enough for a 40 button, and as wide as nine of them and the words before them.
export const ROW = { w: 508, h: 47 } as const;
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
const TILT = 4;
const CARD_GAP = 3;
const WORDS_WIDTH = 62;

// The middle of a plate's portrait, across from its left edge, which a card held face up over it is centred on.
export const PORTRAIT_MIDDLE = 18;

// The panels at the window's sides: their edge and top, the tab at the very edge, and how far a finger's touch on the tab
// may reach in.
export const PANEL_EDGE = 26;
export const PANEL_TOP = 54;
export const TAB = { w: 24, h: 60 } as const;
export const TAB_TOUCH = 44;

export interface Box extends Rect {}

export type PanelName = "trick" | "scores";

// What the layout is told that only the live elements know: how large each panel is, with real names in the real language
// at its largest, the round chip, and how wide the control at the bottom left is in its wide form (none where there is no
// control).
export interface PhoneMeasures {
  chip: Size;
  scores: Size;
  trick: Size;
  control: number | null;
}

// A panel's place: where it lies when it is shown, its tab, and how far in from the tab a touch reaches.
export interface PanelPlace {
  box: Box;
  tab: Box;
  reach: number;
  // Whether the panel is shown from the start, with no choice made: it lies where it covers nothing.
  fits: boolean;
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

// A name plate: where its box stands, and, for those that are not yours, how far a card held face up over its picture
// overhangs above and below.
export interface PlateBox extends Box {
  kind: "plate" | "mine";
}

export interface PlayedBox {
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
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
  // The trump, bare, in the middle of the felt: the card's box, and the room the words stand in where there is no trump.
  trump: Box;
  words: Box;
  played: PlayedBox[];
  marks: Placement[];
  // Where the pill of a bid said out loud hangs for each seat: its top and the middle of its width.
  bubbles: Point[];
  hand: HandFan | null;
  row: Box | null;
  prompt: Box | null;
  panels: Record<PanelName, PanelPlace>;
  // A card held face up over a plate's picture, and how much it overhangs the plate above and below.
  face: Size;
  overhang: number;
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
      const project = (points: readonly Point[]): [number, number] => {
        const values = points.map((point) => point.x * axis.x + point.y * axis.y);
        return [Math.min(...values), Math.max(...values)];
      };
      const [aLow, aHigh] = project(a);
      const [bLow, bHigh] = project(b);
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

// Whether this step is one of the two side players of a table of four.
function isSide(seatCount: number, step: number): boolean {
  return seatCount === 4 && (step === 1 || step === 3);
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
  const { w, seatCount } = plan;
  const fits = (R: number): boolean =>
    angles.every((angle, step) => {
      if (step === 0 && !plan.watched) {
        return true;
      }
      const d = SEAT_SHARE * R + (Math.abs(Math.cos(angle)) * PLATE.w) / 2 + (Math.abs(Math.sin(angle)) * PLATE.h) / 2;
      const x = w / 2 + Math.cos(angle) * d;
      return x - PLATE.w / 2 >= EDGE && x + PLATE.w / 2 <= w - EDGE && seatCount > 0;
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

// How wide the hand may spread, where the bottom left holds a control.
function spanFor(w: number, control: Box | null): number {
  const widest = 7 * CARD_WIDTH * STEP_SHARE + CARD_WIDTH;
  if (control === null) {
    return widest;
  }
  const fan = fanAt(w, 0, widest);
  const left = w / 2 - handLeft(fan);
  const room = w / 2 - (control.x + control.w + GAP);
  const need = left - widest / 2;
  return clamp(2 * (room - need), 7 * LEAST_STEP + CARD_WIDTH, widest);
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
function handFor(plan: Plan, control: Box | null): Hand {
  const { w, h } = plan;
  const plate = { x: w / 2 - MINE.w / 2, y: h - PLATE_FOOT - MINE.h, w: MINE.w, h: MINE.h };
  const maxSpan = spanFor(w, control);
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
  const rowTop = lowest - ROW_AIR - ROW.h;
  return {
    fan,
    row: { x: w / 2 - ROW.w / 2, y: rowTop, w: ROW.w, h: ROW.h },
    prompt: { x: w / 2 - PROMPT.w / 2, y: lowest - LIFT_SELECTED - PROMPT_AIR - PROMPT.h, w: PROMPT.w, h: PROMPT.h },
    plate,
    lowest,
    highest: top,
  };
}

// The room a played card or a trump stands in, as a rotated box.
function cardBox(cx: number, cy: number, w: number, h: number, rot: number): Point[] {
  return corners(cx, cy, w, h, rot);
}

interface Arrangement {
  plates: Box[];
  played: PlayedBox[];
  marks: Placement[];
  trump: Box;
  words: Box;
  scale: number;
  roomy: boolean;
}

// The plates of the other seats, each in the direction the desktop seats it in with its near edge over the wood's rim, pushed
// apart and away from the controls until nothing touches. Where `mirrored`, the two sides of the table are each other's mirror
// image: a control at one side keeps the plates clear of the same place at the other.
function settlePlates(
  plan: Plan,
  table: { cx: number; cy: number; R: number },
  angles: readonly number[],
  fixed: readonly Box[],
  lowest: number,
  over: number,
  mirrored: boolean,
): Box[] {
  const { w, seatCount } = plan;
  const { cx, cy, R } = table;
  const rho = SEAT_SHARE * R;
  const steps = plan.watched ? angles.map((_, step) => step) : angles.map((_, step) => step).slice(1);
  const plates = new Map<number, Box>();
  for (const step of steps) {
    const angle = angles[step];
    const d = rho + (Math.abs(Math.cos(angle)) * PLATE.w) / 2 + (Math.abs(Math.sin(angle)) * PLATE.h) / 2;
    const drop = isSide(seatCount, step) ? SIDE_DROP : 0;
    plates.set(step, { x: cx + Math.cos(angle) * d - PLATE.w / 2, y: cy + Math.sin(angle) * d + drop - PLATE.h / 2, w: PLATE.w, h: PLATE.h });
  }
  // The room a plate takes, with what a face over its picture overhangs.
  const room = (plate: Box): Box => ({ x: plate.x, y: plate.y - over, w: plate.w, h: plate.h + 2 * over });
  const least = TOP + over;
  const most = (plan.watched ? plan.h - TOP : lowest - GAP - ROW.h - ROW_AIR) - over - PLATE.h;
  const aired = fixed.map((box) => ({ x: box.x - GAP, y: box.y - GAP, w: box.w + 2 * GAP, h: box.h + 2 * GAP }));
  const both = mirrored ? aired.flatMap((box) => [box, { ...box, x: w - box.x - box.w }]) : aired;
  // A box within another would push a plate sideways first and down only then.
  const within = (a: Box, b: Box): boolean => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
  const keep = both.filter((box, at) => !both.some((other, index) => index !== at && within(box, other) && (index < at || !within(other, box))));

  const bound = (plate: Box): void => {
    plate.x = clamp(plate.x, EDGE, w - EDGE - PLATE.w);
    plate.y = clamp(plate.y, least, Math.max(least, most));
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
            return at.x >= EDGE - 1e-6 && at.x + PLATE.w <= w - EDGE + 1e-6 && at.y >= least - 1e-6 && at.y <= Math.max(least, most) + 1e-6;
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
    list.every(([, plate], i) => {
      const room = (box: Box): Box => ({ x: box.x, y: box.y - over, w: box.w, h: box.h + 2 * over });
      return (
        keep.every((box) => !overlaps(room(plate), box, -1e-6)) && list.slice(i + 1).every(([, other]) => !overlaps(room(plate), room(other), GAP - 1e-6))
      );
    });
  let list = relax(false);
  if (!clean(list)) {
    const again = relax(true);
    list = clean(again) ? again : list;
  }
  list.forEach(([step, plate]) => plates.set(step, plate));
  return angles.map((_, step) => plates.get(step) ?? { x: 0, y: 0, w: 0, h: 0 });
}

// The box a card of this size turned by `degrees` fills, about its centre: how the browser measures a turned card.
function turnedBox(x: number, y: number, w: number, h: number, degrees: number): Box {
  const [sin, cos] = [Math.abs(Math.sin(rad(degrees))), Math.abs(Math.cos(rad(degrees)))];
  const ex = w * cos + h * sin;
  const ey = w * sin + h * cos;
  return { x: x - ex / 2, y: y - ey / 2, w: ex, h: ey };
}

// The trump and the cards of the trick, as large as the room lets them be, each on the line from the middle to its seat, as
// near the middle as it can come. A turned card is kept clear by the box it fills, as the browser measures it.
function arrange(
  plan: Plan,
  table: { cx: number; cy: number; R: number },
  angles: readonly number[],
  plates: readonly Box[],
  hand: Hand | null,
  over: number,
  largest: number,
): Arrangement {
  const { seatCount } = plan;
  const { cx, cy, R } = table;
  const promptTop = hand === null ? Infinity : hand.prompt.y;
  // A seat's own plate is kept clear of its card as it is; the others' with what a face over their picture overhangs.
  const seated = plates.map((plate) => (plate.w === 0 ? null : { plain: plate, room: { x: plate.x, y: plate.y - over, w: plate.w, h: plate.h + 2 * over } }));
  if (!plan.watched) {
    seated[0] = null;
  }

  // Your card, the one across from it, and then each pair of cards that face each other across the table, which stand as far
  // from the middle as each other.
  const groups: number[][] = [];
  for (let step = 0; step <= angles.length - step; step++) {
    const across = (angles.length - step) % angles.length;
    groups.push(across === step ? [step] : [step, across]);
  }
  const alone = angles.map((_, step) => [step]);

  const attemptWith = (scale: number, mid: number, order: readonly number[][]): Arrangement | null => {
    const card = { w: PLAYED.w * scale, h: PLAYED.h * scale };
    const words = { w: Math.max(card.w, WORDS_WIDTH), h: card.h };
    const trumpBox = { x: cx - words.w / 2, y: mid - words.h / 2, w: words.w, h: words.h };
    const placed: Box[] = [];
    const played: PlayedBox[] = [];
    const cardAt = (step: number, t: number): PlayedBox => ({
      x: cx + Math.cos(angles[step]) * t,
      y: mid + Math.sin(angles[step]) * t + (isSide(seatCount, step) ? SIDE_DROP : 0),
      w: card.w,
      h: card.h,
      rot: step % 2 === 0 ? -TILT : TILT,
    });
    const clear = (box: Box, step: number): boolean =>
      !overlaps(box, trumpBox, CARD_GAP) &&
      !placed.some((other) => overlaps(box, other, CARD_GAP)) &&
      box.y + box.h <= promptTop - CARD_GAP &&
      !seated.some((plate, other) => plate !== null && overlaps(box, other === step ? plate.plain : plate.room, GAP));
    const onFelt = (box: Box): boolean =>
      Math.max(...[box.x, box.x + box.w].flatMap((px) => [box.y, box.y + box.h].map((py) => Math.hypot(px - cx, py - cy)))) <= R - 4;
    for (const steps of order) {
      let found = false;
      for (let t = 0; t < R && !found; t += 1) {
        const cards = steps.map((step) => cardAt(step, t));
        const boxes = cards.map(({ x, y, w, h, rot }) => turnedBox(x, y, w, h, rot));
        if (!boxes.every((box, at) => clear(box, steps[at])) || (boxes.length > 1 && overlaps(boxes[0], boxes[1], CARD_GAP))) {
          continue;
        }
        if (!boxes.every(onFelt)) {
          break;
        }
        found = true;
        placed.push(...boxes);
        steps.forEach((step, at) => {
          played[step] = cards[at];
        });
      }
      if (!found) {
        return null;
      }
    }
    return {
      plates: [...plates],
      played,
      marks: [],
      trump: { x: cx - card.w / 2, y: mid - card.h / 2, w: card.w, h: card.h },
      words: trumpBox,
      scale,
      roomy: true,
    };
  };
  const attempt = (scale: number, mid: number): Arrangement | null => attemptWith(scale, mid, groups) ?? attemptWith(scale, mid, alone);

  // The largest size at which some height of the trump holds every card, and the middle of the heights that do.
  const offsets = Array.from({ length: 41 }, (_, i) => -i);
  const feasibleAt = (scale: number): number[] => offsets.filter((offset) => attempt(scale, cy + offset) !== null);
  let scale = largest;
  let feasible = feasibleAt(scale);
  if (feasible.length === 0) {
    let low = 0.5;
    let high = largest;
    for (let i = 0; i < 10; i++) {
      const middle = (low + high) / 2;
      if (feasibleAt(middle).length > 0) {
        low = middle;
      } else {
        high = middle;
      }
    }
    scale = low;
    feasible = feasibleAt(scale);
  }
  const best = feasible.length === 0 ? null : attempt(scale, cy + feasible[(feasible.length - 1) >> 1]);
  if (best === null) {
    const mid = cy - 8;
    const card = { w: PLAYED.w * 0.5, h: PLAYED.h * 0.5 };
    return {
      plates: [...plates],
      played: angles.map((angle, step) => ({ x: cx + Math.cos(angle) * 40, y: mid + Math.sin(angle) * 40, w: card.w, h: card.h, rot: step % 2 === 0 ? -TILT : TILT })),
      marks: [],
      trump: { x: cx - card.w / 2, y: mid - card.h / 2, w: card.w, h: card.h },
      words: { x: cx - WORDS_WIDTH / 2, y: mid - card.h / 2, w: WORDS_WIDTH, h: card.h },
      scale: 0.5,
      roomy: false,
    };
  }
  return best;
}

// The lead mark is a square of this many of the table's units, drawn with the table, and the air about it in the window's.
export const MARK = 28;
const MARK_AIR = 1;

// How far past its card's edge the lead mark may stand on the line from the middle: further, it would be a plate's mark and
// not the card's.
const MARK_REACH = 14;

// The lead mark's place: on the line from the middle through a played card, just past the card, or beside the card where a
// plate leaves no room there.
function markFor(mid: Point, card: PlayedBox, obstacles: readonly Point[][], size: number): Placement {
  const angle = Math.atan2(card.y - mid.y, card.x - mid.x);
  const rotation = (angle * 180) / Math.PI - 90;
  const clear = (at: Point): boolean => {
    const poly = corners(at.x, at.y, size, size, rotation);
    return obstacles.every((other) => !polygonsOverlap(poly, other));
  };
  // A point `extra` past the card's edge, in this direction from the card's own middle.
  const past = (direction: number, extra: number): Point => {
    const reach = (Math.abs(Math.cos(direction)) * card.w) / 2 + (Math.abs(Math.sin(direction)) * card.h) / 2 + extra;
    return { x: card.x + Math.cos(direction) * reach, y: card.y + Math.sin(direction) * reach };
  };
  for (let extra = 3; extra <= MARK_REACH; extra += 1) {
    const at = past(angle, extra);
    if (clear(at)) {
      return { ...at, rotation };
    }
  }
  // The card's sides, square to its upright edges: the one away from the middle first.
  const outward = card.x < mid.x - 1 ? Math.PI : 0;
  for (const side of [outward, Math.PI - outward]) {
    for (let extra = size / 2 + 1; extra <= size / 2 + MARK_REACH; extra += 1) {
      const at = past(side, extra);
      if (clear(at)) {
        return { ...at, rotation };
      }
    }
  }
  return { ...past(angle, 3), rotation };
}

// The room a bid said out loud takes, at its widest, and how far it hangs above a plate when nothing is in the way.
export const BUBBLE = { w: 96, h: 22 } as const;
const BUBBLE_ABOVE = 18;

// Where the pill of a bid hangs for each seat: over its plate where it covers nothing, and otherwise beside it or under it,
// so that it never covers another player's name or the taken and bid, and stays in the window. It covers a played card only
// where there is no other place.
function bubbleSpots(w: number, plates: readonly Box[], others: readonly Box[], cards: readonly Box[]): Point[] {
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
    return places.find((at) => !cards.some((card) => overlaps(boxOf(at), card))) ?? places[0] ?? candidates[0];
  });
}

// The panels: each at its side of the window, below the buttons and the chip, with its tab at the very edge. A panel is
// shown from the start where it covers neither the wood nor anything else on the table; where a plate is in the way it
// starts below it.
function panelsFor(
  plan: Plan,
  table: { cx: number; cy: number; R: number },
  plates: readonly Box[],
  blocks: readonly Box[],
  chip: Box,
  buttons: readonly Box[],
): Record<PanelName, PanelPlace> {
  const { w, h, measures } = plan;
  const { cx, cy, R } = table;
  const others = [...blocks, chip, ...buttons];
  const free = (box: Box): boolean =>
    inside(box, w, h) &&
    distanceFrom(box, { x: cx, y: cy }) >= R + 2 && others.every((block) => !overlaps(box, block, GAP)) && plates.every((plate) => !overlaps(box, plate, GAP));
  const place = (name: PanelName): PanelPlace => {
    const size = measures[name];
    const left = name === "trick";
    const x = left ? PANEL_EDGE : w - PANEL_EDGE - size.w;
    let y = PANEL_TOP;
    let fits = false;
    for (let attempt = 0; attempt < 4; attempt++) {
      const box = { x, y, w: size.w, h: size.h };
      if (free(box)) {
        fits = true;
        break;
      }
      const hit = plates.filter((plate) => overlaps(box, plate, GAP));
      if (hit.length === 0) {
        break;
      }
      y = Math.max(...hit.map((plate) => plate.y + plate.h)) + GAP;
    }
    if (!fits) {
      y = PANEL_TOP;
    }
    return { box: { x, y, w: size.w, h: size.h }, tab: { x: 0, y: 0, w: TAB.w, h: TAB.h }, reach: 0, fits };
  };
  const result = { trick: place("trick"), scores: place("scores") };
  // Where one starts below a plate, the other stands level with it if it can.
  if (result.trick.fits && result.scores.fits) {
    const y = Math.max(result.trick.box.y, result.scores.box.y);
    for (const place of [result.trick, result.scores]) {
      if (free({ ...place.box, y })) {
        place.box.y = y;
      }
    }
  }
  // Two panels that meet each other are not both shown from the start; the scores win.
  if (result.trick.fits && result.scores.fits && overlaps(result.trick.box, result.scores.box, GAP)) {
    result.trick.fits = false;
  }

  // The tabs stand at the very edges, at the panel's top where nothing is there, and lower where a plate or a control is.
  const obstacles = [...others, ...plates];
  for (const name of ["trick", "scores"] as const) {
    const left = name === "trick";
    const x = left ? 0 : w - TAB.w;
    let y = result[name].box.y + 8;
    for (let i = 0; i < 100; i++) {
      const tab = { x, y, w: TAB.w, h: TAB.h };
      if (obstacles.every((box) => !overlaps(tab, box, 2))) {
        break;
      }
      y += 2;
    }
    const tab = { x, y, w: TAB.w, h: TAB.h };
    // A finger's touch reaches in from the tab as far as nothing is in the way, up to 44 across.
    let reach = TAB_TOUCH - TAB.w;
    for (const box of obstacles) {
      if (box.y < tab.y + tab.h && tab.y < box.y + box.h) {
        const gap = left ? box.x - (tab.x + tab.w) : tab.x - (box.x + box.w);
        if (gap >= 0) {
          reach = Math.min(reach, Math.max(0, gap - 1));
        }
      }
    }
    result[name].tab = tab;
    result[name].reach = Math.floor(reach);
  }
  return result;
}

// Where the plates stand, and what that leaves for the cards and the panels.
interface Seating {
  plates: Box[];
  arrangement: Arrangement;
  panels: Record<PanelName, PanelPlace>;
}

const shownPanels = ({ panels }: Pick<Seating, "panels">): number => Number(panels.trick.fits) + Number(panels.scores.fits);

// Whether `a` is worth giving up plates that mirror each other for: it has room where `b` has none, larger cards, or a panel
// more that is shown from the start.
function betterSeating(a: Seating, b: Seating): boolean {
  if (a.arrangement.roomy !== b.arrangement.roomy) {
    return a.arrangement.roomy;
  }
  if (Math.abs(a.arrangement.scale - b.arrangement.scale) > 0.05) {
    return a.arrangement.scale > b.arrangement.scale;
  }
  return shownPanels(a) > shownPanels(b);
}

// The phone's table for a window of `w` by `h` units, which are at least 640 by 360.
export function layoutPhone(window: Size, seatCount: number, watched: boolean, measures: PhoneMeasures): PhoneLayout {
  const { w, h } = window;
  const count = seatCount < 2 ? 4 : seatCount;
  const plan: Plan = { w, h, seatCount: count, watched, measures };
  const angles = anglesFor(count);

  const buttons: Box[] = [0, 1, 2].map((i) => ({ x: EDGE + i * (BUTTON + BUTTON_GAP), y: EDGE, w: BUTTON, h: BUTTON }));
  const chip = { x: w - EDGE - measures.chip.w, y: EDGE, w: measures.chip.w, h: measures.chip.h };

  // The control is as wide as its words where the hand leaves room for them, and its icon alone where it does not.
  const wide = measures.control === null ? null : { x: EDGE, y: h - EDGE - BUTTON, w: measures.control, h: BUTTON };
  const icon = wide === null ? null : { ...wide, w: BUTTON };
  const roomy = wide !== null && !watched && spanFor(w, wide) >= 7 * ROOMY_STEP + CARD_WIDTH;
  const control = wide === null ? null : watched || roomy ? wide : icon;
  const hand = watched ? null : handFor(plan, control);
  const cover = COVER;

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
    const tallest = (hand.lowest + cover - TOP) / 2;
    R = Math.min(side, tallest);
    const wanted = TOP + 2 * R - cover;
    handTop = clamp(wanted, hand.highest, hand.lowest);
    const bottom = handTop + cover;
    cy = Math.max(TOP + R, bottom - R);
  }
  R = Math.max(R, 40);
  const table = { cx: w / 2, cy, R };

  let fan: HandFan | null = null;
  let row: Box | null = null;
  let prompt: Box | null = null;
  let mine: Box | null = null;
  let lowestForPlates = hand?.lowest ?? h;
  if (hand !== null) {
    fan = { ...hand.fan, top: handTop };
    const shift = handTop - hand.lowest;
    row = { ...hand.row, y: hand.row.y + shift };
    prompt = { ...hand.prompt, y: hand.prompt.y + shift };
    mine = hand.plate;
    lowestForPlates = handTop;
  }

  const largest = clamp(R / NATURAL_RADIUS, 1, LARGEST_PLAYED);
  const faceScale = Math.min(largest, LARGEST_FACE);
  const face = { w: PLAYED.w * faceScale, h: PLAYED.h * faceScale };
  const over = Math.max(0, (face.h - PLATE.h) / 2);
  const fixed: Box[] = [
    { x: buttons[0].x, y: buttons[0].y, w: buttons[2].x + BUTTON - buttons[0].x, h: BUTTON },
    chip,
    ...(control === null ? [] : [control]),
  ];
  // What a plate takes: its box, and the room a face held over its picture takes above and below it.
  const faceRoom = (plate: Box): Box => ({ x: plate.x + PORTRAIT_MIDDLE - face.w / 2 - 1, y: plate.y - over, w: face.w + 2, h: plate.h + 2 * over });
  const others = (plates: readonly Box[]): Box[] => plates.filter((plate, step) => plate.w > 0 && (watched || step > 0));
  const blocks: Box[] = [
    ...(mine === null ? [] : [mine]),
    ...(row === null ? [] : [row]),
    ...(prompt === null ? [] : [prompt]),
    ...(control === null ? [] : [control]),
    ...(fan === null ? [] : [{ x: fan.cx - 230, y: fan.top - fan.liftSel, w: 460, h: h - fan.top + fan.liftSel }]),
  ];
  const seat = (mirrored: boolean): Seating => {
    const plates = settlePlates(plan, table, angles, fixed, lowestForPlates, over, mirrored);
    if (mine !== null) {
      plates[0] = mine;
    }
    const arrangement = arrange(plan, table, angles, plates, hand === null ? null : { ...hand, prompt: prompt as Box }, over, largest);
    const panels = panelsFor(plan, table, others(plates).flatMap((plate) => [plate, faceRoom(plate)]), blocks, chip, buttons);
    return { plates, arrangement, panels };
  };
  let seating = seat(true);
  if (shownPanels(seating) < 2 || seating.arrangement.scale < largest) {
    const uneven = seat(false);
    if (betterSeating(uneven, seating)) {
      seating = uneven;
    }
  }
  const { plates, arrangement, panels } = seating;

  const mid = { x: table.cx, y: arrangement.trump.y + arrangement.trump.h / 2 };
  const plated = others(plates).flatMap((plate) => [boxCorners(plate, 2), boxCorners(faceRoom(plate), 2)]);
  const polys = [
    ...plated,
    ...arrangement.played.map((card) => cardBox(card.x, card.y, card.w, card.h, card.rot)),
    boxCorners(arrangement.words, 2),
    ...(prompt === null ? [] : [boxCorners(prompt, 1)]),
    ...(mine === null ? [] : [boxCorners(mine, 2)]),
  ];
  // The mark keeps clear of everything but its own card and your plate, which lies on the line to your own card's mark.
  const named = plated.length;
  const marks = arrangement.played.map((card, step) => {
    const own = polys.filter((_, index) => index !== named + step && !(mine !== null && index === polys.length - 1));
    return markFor(mid, card, own, (MARK * 2 * table.R) / BOX + 2 * MARK_AIR);
  });

  const cards = arrangement.played.map(({ x, y, w: across, h: down, rot }) => turnedBox(x, y, across, down, rot));
  const spots = bubbleSpots(w, plates, [...buttons, chip], cards);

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
    words: arrangement.words,
    played: arrangement.played,
    marks,
    bubbles: spots,
    hand: fan,
    row,
    prompt,
    panels,
    face,
    overhang: over,
    roomy: arrangement.roomy,
  };
}

// Which panels are shown from the start, with no choice made: both where each covers nothing, else the scores alone, else the
// trick alone, else neither.
export function opened(layout: PhoneLayout): Record<PanelName, boolean> {
  const { trick, scores } = layout.panels;
  if (trick.fits && scores.fits) {
    return { trick: true, scores: true };
  }
  if (scores.fits) {
    return { trick: false, scores: true };
  }
  return { trick: trick.fits, scores: false };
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
