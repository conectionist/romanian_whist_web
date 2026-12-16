import { buttonGap, centre, fitScale, handCardHeight, hudScale, hudInset, panelSize, trumpTraySize, woodRadius, type Point, type Rect, type Size } from "../space";
import { GAP, edgeMiddles } from "./edges";
import { MOST_CARDS, fanBounds } from "./hand";
import { isTop, panelRect } from "./seats";

// Where everything goes in a view, in its pixels: the table as large as fits, and each kind of text between a
// least and a most size of its own, so that in a small window the panels stay readable while the table gives way.

// Ported from the desktop's src/table/TableLayout.cpp, constant for constant and step for step: the search is in
// whole steps, and the order of the arithmetic decides which step it stops at.

// Pixel sizes: the panels' body text, the bid strip's question, your hand's card height, and the name on a
// player's card.
export const BODY_LEAST = 15;
export const BODY_MOST = 24;
export const QUESTION_LEAST = 22;
export const QUESTION_MOST = 36;
export const HAND_LEAST = 115;
export const HAND_MOST = 300;
export const NAME_LEAST = 22;
export const NAME_MOST = 34;

// How much larger than the table's own scale the text is asked to be, before the least and most sizes: the body
// text, and the players' names, which are read across the table.
const BODY_GROW = 1.25;
const NAME_GROW = 1.4;

// The smallest scale the table is drawn at, in pixels per table unit.
const BOARD_LEAST = 0.4;

// Once a smaller form is in use, the table is drawn no larger than this share of the scale that fits the whole
// fit box: it gives way before the panels do.
const KEEP_FULL = 0.92;

// How much of your hand's card height your card covers from the top of the fan.
const COVER = 0.75;

// In pixels: the room kept at the view's edges. The room between any two panels is GAP.
const INSET = hudInset;

// The bid strip needs this much more than its height between the trump's tray and your hand.
const STRIP_AIR = 12;

// A player's card in its slim form, in table units: the portrait shrunk to the text.
export const SLIM_PANEL: Size = { w: 227, h: 86 };

// The corner buttons as icons only, in table units.
export const ICON_BUTTON: Size = { w: 62, h: 62 };

// The least view the layout keeps every rule in, for two to six players: the window less its menu bar.
export const LEAST_VIEW: Size = { w: 1366, h: 640 };

// Under a finger the bids are 44 pixels apart, and a pitch of them is 52 units.
const FINGER_PITCH = 44;
const BID_PITCH = 52;

// The players' cards sit this far outside the wooden rim, in table units.
const RIM_AIR = 22;

// How finely the table's scale is searched.
const STEP = 0.002;

// How far past the room a panel may reach, in pixels: less than is seen.
const HAIR = 0.01;

// The text sizes, from their own size toward the least as the window runs out of room.
const SQUEEZES = [1, 0.8, 0.6, 0.4, 0.2, 0];

// The top card is sized as panel text, as if its pill's were this and not the plaque's: the card comes out
// larger, so that its name is not much smaller than the other players'.
const TOP_TEXT = 19;

// The panels' own sizes of the text the layout sizes them by: the other players' names, the trick panel's body,
// the round panel's, a button's label and the bid strip's question.
const NAME_TEXT = 25;
const TRICK_TEXT = 17;
const ROUND_TEXT = 14.5;
const BUTTON_TEXT = 21;
const QUESTION_TEXT = 34;

// A tab overlaps its panel's edge by this much, so the two read as one.
const TAB_OVERLAP = 2;

// The smaller forms, taken in this order as the window shrinks: the top player's card slim, then yours, then
// the corner buttons as icons.
export interface Forms {
  slimTop: boolean;
  slimYou: boolean;
  icons: boolean;
}

// Who is at the table: how many, and whether nobody here sits at the bottom, as in a game that is watched.
interface Table {
  seats: number;
  watched: boolean;
}

// Each item's scale in pixels per unit of its own. `squeeze` is how far toward its most size each size was let
// grow (1) or held at its least (0); `tab` is an edge tab's size in pixels.
export interface Scales {
  top: number;
  seat: number;
  you: number;
  trick: number;
  round: number;
  button: number;
  strip: number;
  hand: number;
  squeeze: number;
  tab: Size;
}

// The panels' sizes in their own units, each at the largest it gets in this game, so that a move of the game
// does not move the layout. `stripBare` is the strip without its question.
export interface Sizes {
  scores: Size;
  scoresFolded: Size;
  trick: Size;
  round: Size;
  history: Size;
  lastTrick: Size;
  strip: Size;
  stripBare: Size;
}

// What each edge panel may do. `scoresOpen` and `trickShown`, when set, are the player's own choice, kept whether
// or not it fits. Otherwise each opens where it fits, unless `mayOpen` or `mayShow` is false: a drag may close a
// panel but not open it.
export interface Wanted {
  scoresOpen: boolean | null;
  trickShown: boolean | null;
  mayOpen: boolean;
  mayShow: boolean;
}

export const FREE: Wanted = { scoresOpen: null, trickShown: null, mayOpen: true, mayShow: true };

// What the edge panels may do: as the player chose, if they have. While the window is dragged a panel that is
// shut in `before`, the layout drawn now, stays so, and no choice is a drag's to take back.
export function wantedFor(
  choices: { scores: boolean | null; trick: boolean | null },
  before: Pick<Layout, "scoresOpen" | "trickShown"> | null,
  dragging: boolean,
): Wanted {
  const held = dragging && before !== null;
  return {
    scoresOpen: choices.scores,
    trickShown: choices.trick,
    mayOpen: !held || before.scoresOpen,
    mayShow: !held || before.trickShown,
  };
}

// Every rect in view pixels.
export interface Layout {
  // Pixels per table unit, and where the table's centre is.
  board: number;
  centre: Point;
  forms: Forms;
  scales: Scales;
  // Each player's card by its steps clockwise from the bottom: 0 is yours.
  seats: Rect[];
  // Your hand at its widest, the corner panels, and the bid strip, centred between the trump's tray and your hand.
  fan: Rect;
  history: Rect;
  lastTrick: Rect;
  round: Rect;
  strip: Rect;
  // Whether the strip keeps its question.
  question: boolean;
  // The edge panels as they are, open or not, and their tabs.
  scores: Rect;
  scoreTab: Rect;
  trick: Rect;
  trickTab: Rect;
  scoresOpen: boolean;
  trickShown: boolean;
}

function formsFor(seatCount: number): Forms[] {
  if (seatCount <= 4) {
    return [
      { slimTop: false, slimYou: false, icons: false },
      { slimTop: true, slimYou: false, icons: false },
      { slimTop: true, slimYou: true, icons: false },
      { slimTop: true, slimYou: true, icons: true },
    ];
  }
  return [
    { slimTop: false, slimYou: false, icons: false },
    { slimTop: true, slimYou: false, icons: false },
    { slimTop: true, slimYou: false, icons: true },
  ];
}

const right = (rect: Rect): number => rect.x + rect.w;
const bottom = (rect: Rect): number => rect.y + rect.h;
const times = (size: Size, by: number): Size => ({ w: size.w * by, h: size.h * by });
const moved = (rect: Rect, by: Point): Rect => ({ x: rect.x + by.x, y: rect.y + by.y, w: rect.w, h: rect.h });
const middleOf = (rect: Rect): Point => ({ x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 });

// Left to right of std::clamp: the value, held between the bounds.
const clamp = (value: number, low: number, high: number): number => (value < low ? low : high < value ? high : value);

function united(a: Rect, b: Rect): Rect {
  const left = Math.min(a.x, b.x);
  const top = Math.min(a.y, b.y);
  const far = Math.max(right(a), right(b));
  const low = Math.max(bottom(a), bottom(b));
  return { x: left, y: top, w: far - left, h: low - top };
}

function contains(outer: Rect, inner: Rect): boolean {
  return inner.x >= outer.x && right(inner) <= right(outer) && inner.y >= outer.y && bottom(inner) <= bottom(outer);
}

function apart(a: Rect, b: Rect): boolean {
  return right(a) + GAP <= b.x || right(b) + GAP <= a.x || bottom(a) + GAP <= b.y || bottom(b) + GAP <= a.y;
}

// Whether `rect` reaches over the wooden rim, a circle of `radius` about `middle`.
function onWood(rect: Rect, middle: Point, radius: number): boolean {
  const near = { x: clamp(middle.x, rect.x, right(rect)), y: clamp(middle.y, rect.y, bottom(rect)) };
  return Math.hypot(near.x - middle.x, near.y - middle.y) < radius;
}

interface Named {
  you: boolean;
  rect: Rect;
}

// Whether each of `extra` keeps clear of all of `placed`, of your hand and of the wood.
function fits(extra: readonly Named[], placed: readonly Named[], layout: Layout): boolean {
  for (const one of extra) {
    for (const other of placed) {
      if (!apart(one.rect, other.rect)) {
        return false;
      }
    }
    if (!apart(one.rect, layout.fan) || onWood(one.rect, layout.centre, woodRadius * layout.board)) {
      return false;
    }
  }
  return true;
}

// Everything at table scale `board` with these forms and scales, whether or not it overlaps.
interface Placed {
  layout: Layout;
  // Where each edge panel would go open and folded, and whether it fits open.
  scoresOpen: Rect;
  scoreTabOpen: Rect;
  scoresFolded: Rect;
  scoreTabFolded: Rect;
  trickOpen: Rect;
  trickTabOpen: Rect;
  trickTabHidden: Rect;
  scoresFit: boolean;
  trickFits: boolean;
  // Whether the table and the cards round it are taller or wider than the view, and the room the bid strip leaves
  // between the trump's tray and your hand.
  tall: boolean;
  wide: boolean;
  stripRoom: number;
}

// The other players' cards round the rim and yours on your hand, about the table's centre. Watched, the bottom
// player has a rack on the rim and no hand, and their card is just outside the rim as the others are.
function placeSeats({ seats: seatCount, watched }: Table, p: Layout): void {
  const rim = (woodRadius + RIM_AIR) * p.board;

  for (let step = 1; step < seatCount; step++) {
    const spot = panelRect(seatCount, 0, step);
    if (spot === null) {
      continue;
    }
    const spotMiddle = middleOf(spot);

    // Above the rim, as far across as its spot.
    if (isTop(seatCount, step)) {
      const size = times(p.forms.slimTop ? SLIM_PANEL : panelSize, p.scales.top);
      const x = (spotMiddle.x - centre.x) * p.board;
      p.seats[step] = { x: x - size.w / 2, y: -rim - size.h, w: size.w, h: size.h };
      continue;
    }

    // Beside the rim at its spot's height, its inner edge just outside it.
    const size = times(panelSize, p.scales.seat);
    const left = spotMiddle.x < centre.x;
    const beside = (upper: number): Rect => {
      const near = clamp(0, upper, upper + size.h);
      const inner = Math.abs(near) < rim ? Math.sqrt(rim * rim - near * near) : 0;
      return { x: left ? -inner - size.w : inner, y: upper, w: size.w, h: size.h };
    };

    let rect = beside((spotMiddle.y - centre.y) * p.board - size.h / 2);

    // A card that would reach over your hand sits above it instead.
    if (!apart(rect, p.fan)) {
      rect = beside(Math.min(rect.y, p.fan.y - GAP - size.h));
    }
    p.seats[step] = rect;
  }

  const yours = times(p.forms.slimYou ? SLIM_PANEL : panelSize, p.scales.you);
  p.seats[0] = { x: -yours.w / 2, y: watched ? rim : p.fan.y + COVER * handCardHeight * p.scales.hand, w: yours.w, h: yours.h };
}

// Moves the table, your hand and the cards from about the table's centre into the view, centred in its height,
// and notes whether they fit it.
function centreIn(view: Size, placed: Placed): void {
  const p = placed.layout;

  let top = Math.min(-woodRadius * p.board, p.fan.y);
  let low = Math.max(woodRadius * p.board, bottom(p.fan));

  for (const rect of p.seats) {
    top = Math.min(top, rect.y);
    low = Math.max(low, bottom(rect));
  }

  placed.tall = low - top > view.h - 2 * INSET;
  placed.wide = woodRadius * p.board > view.w / 2 - INSET;

  p.centre = { x: view.w / 2, y: (view.h - (top + low)) / 2 };
  p.seats = p.seats.map((rect) => moved(rect, p.centre));
  p.fan = moved(p.fan, p.centre);
}

// The buttons top left and the round panel top right.
function placeCorners(view: Size, sizes: Sizes, p: Layout): void {
  const history = times(p.forms.icons ? ICON_BUTTON : sizes.history, p.scales.button);
  const lastTrick = times(p.forms.icons ? ICON_BUTTON : sizes.lastTrick, p.scales.button);

  p.history = { x: INSET, y: INSET, w: history.w, h: history.h };
  p.lastTrick = { x: right(p.history) + buttonGap * p.scales.button, y: INSET, w: lastTrick.w, h: lastTrick.h };

  const round = times(sizes.round, p.scales.round);
  p.round = { x: view.w - INSET - round.w, y: INSET, w: round.w, h: round.h };
}

// Each edge panel open and folded or hidden, and its tab, at the window's edges.
function placeEdges(seatCount: number, view: Size, sizes: Sizes, placed: Placed): void {
  const p = placed.layout;
  const middles = edgeMiddles(seatCount, p.seats, view.h);
  const tab = p.scales.tab;

  const atRight = (size: Size): Rect => ({ x: view.w - INSET - size.w, y: middles.right - size.h / 2, w: size.w, h: size.h });
  const tabLeftOf = (panel: Rect): Rect => ({ x: panel.x - tab.w + TAB_OVERLAP, y: middles.right - tab.h / 2, w: tab.w, h: tab.h });

  placed.scoresFolded = atRight(times(sizes.scoresFolded, p.scales.trick));
  placed.scoreTabFolded = tabLeftOf(placed.scoresFolded);
  placed.scoresOpen = atRight(times(sizes.scores, p.scales.trick));
  placed.scoreTabOpen = tabLeftOf(placed.scoresOpen);

  const trick = times(sizes.trick, p.scales.trick);
  placed.trickOpen = { x: INSET, y: middles.left - trick.h / 2, w: trick.w, h: trick.h };
  placed.trickTabOpen = { x: right(placed.trickOpen) - TAB_OVERLAP, y: middles.left - tab.h / 2, w: tab.w, h: tab.h };
  placed.trickTabHidden = { x: 0, y: middles.left - tab.h / 2, w: tab.w, h: tab.h };
}

// The bid strip, centred between the trump's tray and your hand.
function placeStrip(seatCount: number, sizes: Sizes, placed: Placed): void {
  const p = placed.layout;

  const strip = times(sizes.strip, p.scales.strip);
  const trayBottom = p.centre.y + (trumpTraySize(seatCount).h / 2) * p.board;
  const between = p.fan.y - trayBottom;

  p.strip = { x: p.centre.x - strip.w / 2, y: trayBottom + (between - strip.h) / 2, w: strip.w, h: strip.h };
  placed.stripRoom = between - strip.h;
}

const NOWHERE: Rect = { x: 0, y: 0, w: 0, h: 0 };

export const WIDEST_FAN = fanBounds(MOST_CARDS);

function arrange(table: Table, view: Size, board: number, forms: Forms, scales: Scales, sizes: Sizes): Placed {
  const p: Layout = {
    board,
    centre,
    forms,
    scales,
    seats: new Array<Rect>(table.seats).fill(NOWHERE),
    // Your hand at its widest, its top where the table puts it.
    fan: {
      x: (WIDEST_FAN.x - centre.x) * scales.hand,
      y: (WIDEST_FAN.y - centre.y) * board,
      w: WIDEST_FAN.w * scales.hand,
      h: WIDEST_FAN.h * scales.hand,
    },
    history: NOWHERE,
    lastTrick: NOWHERE,
    round: NOWHERE,
    strip: NOWHERE,
    question: true,
    scores: NOWHERE,
    scoreTab: NOWHERE,
    trick: NOWHERE,
    trickTab: NOWHERE,
    scoresOpen: false,
    trickShown: false,
  };
  const placed: Placed = {
    layout: p,
    scoresOpen: NOWHERE,
    scoreTabOpen: NOWHERE,
    scoresFolded: NOWHERE,
    scoreTabFolded: NOWHERE,
    trickOpen: NOWHERE,
    trickTabOpen: NOWHERE,
    trickTabHidden: NOWHERE,
    scoresFit: false,
    trickFits: false,
    tall: false,
    wide: false,
    stripRoom: 0,
  };

  placeSeats(table, p);
  centreIn(view, placed);
  placeCorners(view, sizes, p);
  placeEdges(table.seats, view, sizes, placed);
  placeStrip(table.seats, sizes, placed);
  return placed;
}

// Every player's card, the buttons and the round panel.
function named(p: Layout): Named[] {
  const all: Named[] = p.seats.map((rect, step) => ({ you: step === 0, rect }));
  all.push({ you: false, rect: united(p.history, p.lastTrick) });
  all.push({ you: false, rect: p.round });
  return all;
}

// Whether two of `all` overlap, or one is on your hand or the wood: your card is on your hand on purpose.
function overlapping(all: readonly Named[], p: Layout): boolean {
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      if (!apart(all[i].rect, all[j].rect)) {
        return true;
      }
    }
  }
  for (const one of all) {
    if (!one.you && (!apart(one.rect, p.fan) || onWood(one.rect, p.centre, woodRadius * p.board))) {
      return true;
    }
  }
  return false;
}

// Whether `placed` fits the view; where it does, whether each edge panel has room to open.
function check(view: Size, placed: Placed): boolean {
  const p = placed.layout;

  if (placed.tall || placed.wide) {
    return false;
  }

  // The view less its edges, with a hair to spare for rounding.
  const room: Rect = { x: INSET - HAIR, y: INSET - HAIR, w: view.w - 2 * INSET + 2 * HAIR, h: view.h - 2 * INSET + 2 * HAIR };
  const all = named(p);

  if (all.some((one) => !contains(room, one.rect))) {
    return false;
  }
  if (p.round.x < right(p.lastTrick) + GAP || overlapping(all, p)) {
    return false;
  }

  // The edge panels at their smallest: the scores folded, the trick panel only its tab.
  const edges: Named[] = [
    { you: false, rect: placed.scoresFolded },
    { you: false, rect: placed.scoreTabFolded },
    { you: false, rect: placed.trickTabHidden },
  ];
  if (!fits(edges, all, p) || placed.stripRoom < STRIP_AIR) {
    return false;
  }

  // Each edge panel opens only where it touches nothing.
  placed.scoresFit = fits([{ you: false, rect: placed.scoresOpen }, { you: false, rect: placed.scoreTabOpen }], all, p);
  const withScores = [...all, { you: false, rect: placed.scoresFit ? placed.scoresOpen : placed.scoresFolded }];
  placed.trickFits = fits([{ you: false, rect: placed.trickOpen }, { you: false, rect: placed.trickTabOpen }], withScores, p);
  return true;
}

// A layout at table scale `board` with these forms and scales, or none.
function place(table: Table, view: Size, board: number, forms: Forms, scales: Scales, sizes: Sizes): Placed | null {
  const placed = arrange(table, view, board, forms, scales, sizes);
  return check(view, placed) ? placed : null;
}

// The first layout `attempt` gives at each scale from `from` toward `to`, a step apart. Counted in whole steps
// rather than by adding them up.
function firstOf<T>(from: number, to: number, attempt: (board: number) => T | null): T | null {
  const count = Math.floor(Math.abs(to - from) / STEP + 1e-9);
  const direction = to < from ? -1 : 1;

  for (let n = 0; n <= count; n++) {
    const found = attempt(from + direction * n * STEP);
    if (found !== null) {
      return found;
    }
  }
  return null;
}

// The table at the largest scale that fits with the first form that keeps it no smaller than KEEP_FULL of its
// whole size; failing that, the largest any form gives.
function solveAt(table: Table, view: Size, sizes: Sizes, squeeze: number, finger: boolean): Placed | null {
  const scales = scalesFor(view, squeeze, finger);
  const cap = KEEP_FULL * fitScale(view);
  const most = Math.min((view.w / 2 - INSET) / woodRadius, (view.h - 2 * INSET) / (2 * woodRadius));
  const order = formsFor(table.seats);

  let best: Placed | null = null;

  for (let i = 0; i < order.length; i++) {
    const at = (board: number) => place(table, view, board, order[i], scales, sizes);
    const found = most >= BOARD_LEAST ? firstOf(most, BOARD_LEAST, at) : null;

    if (found === null) {
      continue;
    }
    if (best === null || found.layout.board > best.layout.board + 1e-9) {
      best = found;
    }

    // The whole forms whenever they fit at all above the cap; a smaller form at the cap, so that the table is no
    // larger than it needs to be once one is in use.
    if (found.layout.board < cap) {
      continue;
    }
    if (i === 0) {
      return found;
    }
    return firstOf(cap, found.layout.board, at) ?? found;
  }
  return best;
}

function withPanels(placed: Placed, scoresOpen: boolean, trickShown: boolean): Layout {
  return {
    ...placed.layout,
    scoresOpen,
    trickShown,
    scores: scoresOpen ? placed.scoresOpen : placed.scoresFolded,
    scoreTab: scoresOpen ? placed.scoreTabOpen : placed.scoreTabFolded,
    trick: placed.trickOpen,
    trickTab: trickShown ? placed.trickTabOpen : placed.trickTabHidden,
  };
}

// Whether a panel may be `open`: as the player chose, or if they have not, open only where a drag allows it.
function allowed(choice: boolean | null, may: boolean, open: boolean): boolean {
  return choice !== null ? choice === open : !open || may;
}

// The edge panels opened where they fit, the table giving up to KEEP_FULL of its size for them: both, then the
// scores alone, then the trick panel alone, then neither.
function opened(table: Table, view: Size, sizes: Sizes, placed: Placed, wanted: Wanted): Layout {
  const cap = KEEP_FULL * fitScale(view);
  const floor = Math.max(Math.min(placed.layout.board, cap), BOARD_LEAST);

  const states: [boolean, boolean][] = [
    [true, true],
    [true, false],
    [false, true],
    [false, false],
  ];
  let first: [boolean, boolean] | null = null;

  for (const [open, shown] of states) {
    if (!allowed(wanted.scoresOpen, wanted.mayOpen, open) || !allowed(wanted.trickShown, wanted.mayShow, shown)) {
      continue;
    }
    first ??= [open, shown];

    // A state the player chose is theirs whether or not it fits.
    if ((!open || wanted.scoresOpen !== null) && (!shown || wanted.trickShown !== null)) {
      return withPanels(placed, open, shown);
    }

    const roomy = (board: number): Placed | null => {
      const smaller = place(table, view, board, placed.layout.forms, placed.layout.scales, sizes);

      // A panel the player chose to open needs no room.
      const openRoom = !open || wanted.scoresOpen !== null || (smaller !== null && smaller.scoresFit);
      const shownRoom = !shown || wanted.trickShown !== null || (smaller !== null && smaller.trickFits);

      return smaller !== null && openRoom && shownRoom ? smaller : null;
    };

    const smaller = firstOf(placed.layout.board, floor, roomy);
    if (smaller !== null) {
      return withPanels(smaller, open, shown);
    }
  }
  return withPanels(placed, first === null ? false : first[0], first === null ? false : first[1]);
}

// Each item's scale for this view. A finger's bids are 44 pixels apart at the least.
export function scalesFor(view: Size, squeeze = 1, finger = false): Scales {
  const fit = fitScale(view);

  // From the least size toward `value`, held within the least and the most.
  const toward = (value: number, least: number, most: number): number => least + (clamp(value, least, most) - least) * squeeze;
  const body = (own: number): number => toward(BODY_GROW * own * fit, BODY_LEAST, BODY_MOST) / own;

  const seat = toward(NAME_GROW * NAME_TEXT * fit, NAME_LEAST, NAME_MOST) / NAME_TEXT;
  const trick = toward(BODY_GROW * TRICK_TEXT * hudScale * fit, BODY_LEAST, BODY_MOST) / TRICK_TEXT;
  const strip = toward(QUESTION_TEXT * fit, QUESTION_LEAST, QUESTION_MOST) / QUESTION_TEXT;

  // The tab is sized by the edge panels' text.
  const text = trick * TRICK_TEXT;

  return {
    top: body(TOP_TEXT),
    seat,
    you: seat,
    trick,
    round: toward(BODY_GROW * ROUND_TEXT * hudScale * fit, BODY_LEAST, BODY_MOST) / ROUND_TEXT,
    button: body(BUTTON_TEXT),
    strip: finger ? Math.max(strip, FINGER_PITCH / BID_PITCH) : strip,
    hand: toward(handCardHeight * fit, HAND_LEAST, HAND_MOST) / handCardHeight,
    squeeze,
    tab: { w: Math.round(1.4 * text), h: Math.round(3.6 * text) },
  };
}

function solve(table: Table, view: Size, sizes: Sizes, wanted: Wanted, finger: boolean): Layout | null {
  if (table.seats < 2 || view.w <= 0 || view.h <= 0) {
    return null;
  }
  for (const squeeze of SQUEEZES) {
    const placed = solveAt(table, view, sizes, squeeze, finger);
    if (placed !== null) {
      return opened(table, view, sizes, placed, wanted);
    }
  }
  return null;
}

let last: { key: string; layout: Layout | null } | null = null;

// The layout for `seatCount` players in `view`, or none where nothing fits. A finger's strip is larger, and where the
// table does not then fit with the question the strip is tried without it. The last answer is kept, so that a redraw
// with the same inputs does not solve again.
export function layOut(seatCount: number, view: Size, sizes: Sizes, wanted: Wanted, finger: boolean, watched = false): Layout | null {
  const key = JSON.stringify([seatCount, view, sizes, wanted, finger, watched]);
  if (last !== null && last.key === key) {
    return last.layout;
  }

  const table = { seats: seatCount, watched };
  let layout = solve(table, view, sizes, wanted, finger);
  if (layout === null && finger) {
    layout = solve(table, view, { ...sizes, strip: sizes.stripBare }, wanted, finger);
    if (layout !== null) {
      layout.question = false;
    }
  }
  last = { key, layout };
  return layout;
}
