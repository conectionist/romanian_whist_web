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

// The smallest scale the table is drawn at, in pixels per table unit: by the desktop's rules, and by the last form.
const BOARD_LEAST = 0.4;
const LOW_BOARD_LEAST = 0.35;

// Once a smaller form is in use, the table is drawn no larger than this share of the scale that fits the whole
// fit box: it gives way before the panels do.
const KEEP_FULL = 0.92;

// How much of your hand's card height your card covers from the top of the fan. The last form starts it lower, so
// that the rank and suit at each card's corner, which end at 0.246 of its height, stay in view.
const COVER = 0.75;
const LOW_COVER = 0.3;

// How far down the fan, in a card's heights, your card starts at the least in the last form and the compact one, so
// that at least half of each of your cards shows: the half and a little more.
const HALF_SHOWS = 0.55;

// In pixels: the room kept at the view's edges. The room between any two panels is GAP.
const INSET = hudInset;

// The bid strip needs this much more than its height between the trump's tray and your hand.
const STRIP_AIR = 12;

// A player's card in its slim form, in table units: the portrait shrunk to the text.
export const SLIM_PANEL: Size = { w: 227, h: 86 };

// Your card as one row, in table units: the portrait, the name and the taken and bid on one line.
export const ROW_PANEL: Size = { w: 259, h: 46 };

// The corner buttons as icons only, in table units.
export const ICON_BUTTON: Size = { w: 62, h: 62 };

// The compact form's corner: three icon buttons, menu, Round history and Last trick, this many pixels each way and
// this far apart.
export const COMPACT_BUTTON = 48;
const COMPACT_BUTTON_GAP = 6;

// From this view's width the compact form's round panel stands on one line, and below it on two.
export const ROUND_ONE_LINE_FROM = 1150;

// A finger needs this much room each way to hit a tab.
const TOUCH = 44;

// The compact form's open edge panels may cost the table this much of the scale it has with them closed.
const COMPACT_OPEN_SHARE = 0.8;

// The compact form's names on the players' cards grow to this many pixels where there is room, this much at a time, and
// your card moves down your hand by this many pixels at a time.
const COMPACT_NAME_MOST = 28;
const COMPACT_NAME_STEP = 0.5;
const LOWER_STEP = 2;

// How far your card stands below where the rules put it, in pixels, and how much of that the table is centred again for.
// A held lowering leaves the table centred as it is without it.
interface Lower {
  by: number;
  centred: number;
  held?: boolean;
}
const NOT_LOWERED: Lower = { by: 0, centred: 0 };
const CENTRED: readonly number[] = [1, 0.75, 0.5, 0.25, 0];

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

// A card moved down off a corner panel clears it by this much more than GAP, so that rounding leaves no touching.
const CLEAR = 0.01;

// Where a hand would stand if nobody had one, in pixels from the table's centre: too far down to touch anything.
const NO_HAND = 1e6;

// The text sizes, from their own size toward the least as the window runs out of room.
const SQUEEZES = [1, 0.8, 0.6, 0.4, 0.2, 0];

// The top card is sized as panel text, as if its pill's were this and not the plaque's: the card comes out
// larger, so that its name is not much smaller than the other players'.
const TOP_TEXT = 19;

// The panels' own sizes of the text the layout sizes them by: the other players' names, the trick panel's body,
// the round panel's, a button's label and the bid strip's question.
const NAME_TEXT = 25;
export const TRICK_TEXT = 17;
const ROUND_TEXT = 14.5;
const BUTTON_TEXT = 21;
export const QUESTION_TEXT = 34;

// A tab overlaps its panel's edge by this much, so the two read as one.
const TAB_OVERLAP = 2;

// The smaller forms, taken in this order as the window shrinks: the top player's card slim, then yours, then
// the corner buttons as icons. Where even your slim card would hide more than half of your cards, yours is one row.
export interface Forms {
  slimTop: boolean;
  slimYou: boolean;
  icons: boolean;
  rowYou: boolean;
}

// What a layout is made by: the desktop's rules, or the last form, which is tried only where they find no fit.
interface Rules {
  // The forms, from the largest, taken in turn.
  forms(seats: number): Forms[];
  // The text's sizes, from their own toward the least, and the table's least scale.
  squeezes: readonly number[];
  least: number;
  // How much of a card's height of your hand your card covers from the top of the fan.
  cover: number;
  // The last form: your hand may run past the window's foot, and the cards beside the table move off the corner
  // panels. A watched game has no hand in it, and no strip.
  low: boolean;
  // The compact form, for tablets and narrow windows: the last form with every card slim, a menu button in the corner and
  // an edge panel that, shut, is nothing but its tab at the window's edge.
  compact: boolean;
  // The least the table may be once panels open by themselves, as a share of its scale with them shut.
  openShare: number;
  // Whether at least half of each of your cards stays in view: your card lowered where that is enough, else one row.
  half: boolean;
}

// Who is at the table: how many, whether nobody here sits at the bottom, as in a game that is watched, and the
// rules the table is laid out by.
interface Table {
  seats: number;
  watched: boolean;
  rules: Rules;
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
  // Whether it is the last form, which stands where the desktop's rules fit nothing, and whether the compact one.
  low: boolean;
  compact: boolean;
  // Each player's card by its steps clockwise from the bottom: 0 is yours.
  seats: Rect[];
  // Your hand at its widest, the corner panels, and the bid strip, centred between the trump's tray and your hand.
  // In the last form the fan ends at the window's foot, though the hand runs past it.
  fan: Rect;
  history: Rect;
  lastTrick: Rect;
  round: Rect;
  // The compact form's menu button, at the corner's left.
  menu: Rect;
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
      { slimTop: false, slimYou: false, icons: false, rowYou: false },
      { slimTop: true, slimYou: false, icons: false, rowYou: false },
      { slimTop: true, slimYou: true, icons: false, rowYou: false },
      { slimTop: true, slimYou: true, icons: true, rowYou: false },
    ];
  }
  return [
    { slimTop: false, slimYou: false, icons: false, rowYou: false },
    { slimTop: true, slimYou: false, icons: false, rowYou: false },
    { slimTop: true, slimYou: false, icons: true, rowYou: false },
  ];
}

// A watched game laid out by the last form has no hand and no strip.
const handless = (table: Table): boolean => table.watched && table.rules.low;

// Whether the bottom player's card stands outside the rim, clear of the rack a watched game gives them. With six
// players the desktop's rules would shrink the table by up to a third to make that room, so it stays where yours is.
const belowRack = ({ seats, watched, rules }: Table): boolean => watched && (seats < 6 || rules.low);

const DESKTOP: Rules = { forms: formsFor, squeezes: SQUEEZES, least: BOARD_LEAST, cover: COVER, low: false, compact: false, openShare: 0, half: false };

// Every small form at once: the table gives way to the text, which stays at its least size.
const LOW: Rules = {
  forms: () => [{ slimTop: true, slimYou: true, icons: true, rowYou: false }],
  squeezes: [0],
  least: LOW_BOARD_LEAST,
  cover: LOW_COVER,
  low: true,
  compact: false,
  openShare: 0,
  half: true,
};

const COMPACT: Rules = { ...LOW, compact: true, openShare: COMPACT_OPEN_SHARE };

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

// A card of `size` beside the rim, a circle of radius `rim` about the origin, on its left or right, its top at
// `upper` and its inner edge just outside the rim at that height.
function besideRim(rim: number, size: Size, left: boolean, upper: number): Rect {
  const near = clamp(0, upper, upper + size.h);
  const inner = Math.abs(near) < rim ? Math.sqrt(rim * rim - near * near) : 0;
  return { x: left ? -inner - size.w : inner, y: upper, w: size.w, h: size.h };
}

// The other players' cards round the rim, and yours on your hand, `lower` pixels further down than the rules put it, or
// just outside the rim as the others are, about the table's centre.
function placeSeats(table: Table, p: Layout, lower: number): void {
  const seatCount = table.seats;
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
    const size = times(table.rules.compact ? SLIM_PANEL : panelSize, p.scales.seat);
    const left = spotMiddle.x < centre.x;
    const beside = (upper: number): Rect => besideRim(rim, size, left, upper);

    let rect = beside((spotMiddle.y - centre.y) * p.board - size.h / 2);

    // A card that would reach over your hand sits above it instead.
    if (!apart(rect, p.fan)) {
      rect = beside(Math.min(rect.y, p.fan.y - GAP - size.h));
    }
    p.seats[step] = rect;
  }

  const yours = times(p.forms.slimYou ? SLIM_PANEL : panelSize, p.scales.you);
  p.seats[0] = { x: -yours.w / 2, y: belowRack(table) ? rim : p.fan.y + table.rules.cover * handCardHeight * p.scales.hand + lower, w: yours.w, h: yours.h };
}

// Moves the table, your hand and the cards from about the table's centre into the view, centred in its height but for what
// of `lower` is not to count, and notes whether they fit it. In the last form the hand counts neither for the height nor
// for the centring, and for the gaps between panels it ends at the view's foot.
function centreIn(view: Size, placed: Placed, table: Table, lower: Lower): void {
  const p = placed.layout;

  let top = -woodRadius * p.board;
  let low = woodRadius * p.board;
  if (!table.rules.low) {
    top = Math.min(top, p.fan.y);
    low = Math.max(low, bottom(p.fan));
  }

  for (const [step, rect] of p.seats.entries()) {
    const up = step === 0 && lower.held === true ? lower.by : 0;
    top = Math.min(top, rect.y - up);
    low = Math.max(low, bottom(rect) - up);
  }

  placed.tall = low - top > view.h - 2 * INSET;
  placed.wide = woodRadius * p.board > view.w / 2 - INSET;

  p.centre = { x: view.w / 2, y: (view.h - (top + low - lower.by * (1 - lower.centred))) / 2 };
  p.seats = p.seats.map((rect) => moved(rect, p.centre));
  p.fan = moved(p.fan, p.centre);
  if (table.rules.low && !handless(table)) {
    p.fan.h = Math.min(bottom(p.fan), view.h) - p.fan.y;
  }
}

// The buttons top left and the round panel top right. The compact form has the menu button too, at the corner.
function placeCorners(view: Size, sizes: Sizes, p: Layout, compact: boolean): void {
  if (compact) {
    const side = { w: COMPACT_BUTTON, h: COMPACT_BUTTON };
    p.menu = { x: INSET, y: INSET, ...side };
    p.history = { x: right(p.menu) + COMPACT_BUTTON_GAP, y: INSET, ...side };
    p.lastTrick = { x: right(p.history) + COMPACT_BUTTON_GAP, y: INSET, ...side };
    const round = sizes.round;
    p.round = { x: view.w - INSET - round.w, y: INSET, w: round.w, h: round.h };
    return;
  }
  const history = times(p.forms.icons ? ICON_BUTTON : sizes.history, p.scales.button);
  const lastTrick = times(p.forms.icons ? ICON_BUTTON : sizes.lastTrick, p.scales.button);

  p.history = { x: INSET, y: INSET, w: history.w, h: history.h };
  p.lastTrick = { x: right(p.history) + buttonGap * p.scales.button, y: INSET, w: lastTrick.w, h: lastTrick.h };

  const round = times(sizes.round, p.scales.round);
  p.round = { x: view.w - INSET - round.w, y: INSET, w: round.w, h: round.h };
}

// The corner's buttons taken together: the two of the desktop's, or the three of the compact form.
function buttonsOf(p: Layout): Rect {
  return united(p.compact ? p.menu : p.history, p.lastTrick);
}

// A card beside the table that touches a corner panel, the round panel or the buttons taken together, moves down
// until it is clear of it by the gap, its inner edge again just outside the rim at its new height.
function clearCorners(seatCount: number, p: Layout): void {
  const rim = (woodRadius + RIM_AIR) * p.board;
  const corners = [p.round, buttonsOf(p)];

  for (let step = 1; step < seatCount; step++) {
    if (isTop(seatCount, step)) {
      continue;
    }
    let rect = p.seats[step];
    for (const corner of corners) {
      if (!apart(rect, corner)) {
        const upper = bottom(corner) + GAP + CLEAR - p.centre.y;
        rect = moved(besideRim(rim, rect, middleOf(rect).x < p.centre.x, upper), p.centre);
      }
    }
    p.seats[step] = rect;
  }
}

// Each edge panel open and folded or hidden, and its tab, at the window's edges. In the last form no panel is let
// hang below the view's inset, which the middle between a side card and the foot would do for a panel taller than the
// room.
function placeEdges(table: Table, view: Size, sizes: Sizes, placed: Placed): void {
  const p = placed.layout;
  const middles = edgeMiddles(table.seats, p.seats, view.h);
  const tab = p.scales.tab;
  const compact = table.rules.compact;
  if (table.rules.low) {
    const lowest = (height: number) => view.h - INSET - Math.max(height, tab.h) / 2;
    middles.right = Math.min(middles.right, lowest(Math.max(sizes.scores.h, compact ? 0 : sizes.scoresFolded.h) * p.scales.trick));
    middles.left = Math.min(middles.left, lowest(sizes.trick.h * p.scales.trick));
  }

  const atRight = (size: Size): Rect => ({ x: view.w - INSET - size.w, y: middles.right - size.h / 2, w: size.w, h: size.h });
  const tabLeftOf = (panel: Rect): Rect => ({ x: panel.x - tab.w + TAB_OVERLAP, y: middles.right - tab.h / 2, w: tab.w, h: tab.h });

  // Shut, the compact form's scores are their tab alone, against the window's edge.
  placed.scoresFolded = compact ? { x: view.w, y: middles.right, w: 0, h: 0 } : atRight(times(sizes.scoresFolded, p.scales.trick));
  placed.scoreTabFolded = compact ? { x: view.w - tab.w, y: middles.right - tab.h / 2, w: tab.w, h: tab.h } : tabLeftOf(placed.scoresFolded);
  placed.scoresOpen = atRight(times(sizes.scores, p.scales.trick));
  placed.scoreTabOpen = tabLeftOf(placed.scoresOpen);

  const trick = times(sizes.trick, p.scales.trick);
  placed.trickOpen = { x: INSET, y: middles.left - trick.h / 2, w: trick.w, h: trick.h };
  placed.trickTabOpen = { x: right(placed.trickOpen) - TAB_OVERLAP, y: middles.left - tab.h / 2, w: tab.w, h: tab.h };
  placed.trickTabHidden = { x: 0, y: middles.left - tab.h / 2, w: tab.w, h: tab.h };
}

// The bid strip, centred between the trump's tray and your hand. With no hand it stands under the tray and asks
// for no room.
function placeStrip(table: Table, sizes: Sizes, placed: Placed): void {
  const p = placed.layout;

  const strip = times(sizes.strip, p.scales.strip);
  const trayBottom = p.centre.y + (trumpTraySize(table.seats).h / 2) * p.board;
  if (handless(table)) {
    p.strip = { x: p.centre.x - strip.w / 2, y: trayBottom, w: strip.w, h: strip.h };
    placed.stripRoom = Infinity;
    return;
  }
  const between = p.fan.y - trayBottom;

  p.strip = { x: p.centre.x - strip.w / 2, y: trayBottom + (between - strip.h) / 2, w: strip.w, h: strip.h };
  placed.stripRoom = between - strip.h;
}

const NOWHERE: Rect = { x: 0, y: 0, w: 0, h: 0 };

export const WIDEST_FAN = fanBounds(MOST_CARDS);

function arrange(table: Table, view: Size, board: number, forms: Forms, scales: Scales, sizes: Sizes, lower: Lower): Placed {
  const p: Layout = {
    board,
    centre,
    forms,
    scales,
    low: table.rules.low,
    compact: table.rules.compact,
    seats: new Array<Rect>(table.seats).fill(NOWHERE),
    // Your hand at its widest, its top where the table puts it.
    fan: handless(table)
      ? { x: 0, y: NO_HAND, w: 0, h: 0 }
      : {
          x: (WIDEST_FAN.x - centre.x) * scales.hand,
          y: (WIDEST_FAN.y - centre.y) * board,
          w: WIDEST_FAN.w * scales.hand,
          h: WIDEST_FAN.h * scales.hand,
        },
    history: NOWHERE,
    lastTrick: NOWHERE,
    round: NOWHERE,
    menu: NOWHERE,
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

  placeSeats(table, p, lower.by);
  centreIn(view, placed, table, lower);
  placeCorners(view, sizes, p, table.rules.compact);
  if (table.rules.low) {
    clearCorners(table.seats, p);
  }
  placeEdges(table, view, sizes, placed);
  placeStrip(table, sizes, placed);
  return placed;
}

// Every player's card, the buttons and the round panel.
function named(p: Layout): Named[] {
  const all: Named[] = p.seats.map((rect, step) => ({ you: step === 0, rect }));
  all.push({ you: false, rect: buttonsOf(p) });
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

  // The edge panels at their smallest: the scores folded, the trick panel only its tab. The compact form's scores
  // shut are their tab alone.
  const edges: Named[] = [
    ...(p.compact ? [] : [{ you: false, rect: placed.scoresFolded }]),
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

// A layout at table scale `board` with these forms and scales, and your card lower, or none.
function place(table: Table, view: Size, board: number, forms: Forms, scales: Scales, sizes: Sizes, lower = NOT_LOWERED): Placed | null {
  const placed = arrange(table, view, board, forms, scales, sizes, lower);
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
  const scales = scalesFor(view, squeeze, finger, table.rules.compact);
  const cap = KEEP_FULL * fitScale(view);
  const most = Math.min((view.w / 2 - INSET) / woodRadius, (view.h - 2 * INSET) / (2 * woodRadius));
  const order = table.rules.forms(table.seats);
  const least = table.rules.least;

  let best: Placed | null = null;

  for (let i = 0; i < order.length; i++) {
    const at = (board: number) => place(table, view, board, order[i], scales, sizes);
    const found = most >= least ? firstOf(most, least, at) : null;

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
  const floor = Math.max(Math.min(placed.layout.board, cap), table.rules.least, table.rules.openShare * placed.layout.board);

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

// The compact form's cards given the room that is left: the side players' as large as fit, then yours as far down your
// hand as fits, until it is clear of it, then yours and the top player's up to the size of the others'. The last form
// takes only the lowering, and only down to where half of each card shows. The table keeps its scale, and an edge panel
// that had room to be open still has it.
function roomier(table: Table, view: Size, sizes: Sizes, layout: Layout): Layout {
  const compact = table.rules.compact;
  const at = (scales: Scales, lower: Lower) => place(table, view, layout.board, layout.forms, scales, sizes, lower);
  const start = at(layout.scales, NOT_LOWERED);
  if (start === null) {
    return layout;
  }
  let best = start;
  let lowered = NOT_LOWERED;

  // Takes the first of these that fits, in their order.
  const take = (count: number, tried: (n: number) => [Scales, Lower]): void => {
    for (let n = 0; n < count; n++) {
      const [scales, lower] = tried(n);
      const next = at(scales, lower);
      if (next !== null && (next.scoresFit || !layout.scoresOpen || !start.scoresFit) && (next.trickFits || !layout.trickShown || !start.trickFits)) {
        best = next;
        lowered = lower;
        return;
      }
    }
  };
  // The steps down from one name size to another, the second left out.
  const steps = (from: number, to: number): number => Math.max(0, Math.ceil((from - to) / COMPACT_NAME_STEP - 1e-9));
  const { seat, you, top, hand } = layout.scales;

  if (compact) {
    take(steps(COMPACT_NAME_MOST, seat * NAME_TEXT), (n) => [{ ...layout.scales, seat: (COMPACT_NAME_MOST - n * COMPACT_NAME_STEP) / NAME_TEXT }, NOT_LOWERED]);
  }
  const scales = best.layout.scales;

  if (!handless(table)) {
    const clear = (WIDEST_FAN.h - table.rules.cover * handCardHeight) * hand + GAP;
    const { seats, centre: middle, board } = best.layout;
    // No further than the view's height lets your card go from the table's top, which saves trying the rest.
    const top = Math.min(middle.y - woodRadius * board, ...seats.map((rect) => rect.y));
    const room = view.h - 2 * INSET - (bottom(seats[0]) - top) + HAIR;
    const first = Math.max(0, Math.ceil((clear - room) / LOWER_STEP));
    // The last form's lowering goes no further than half of a card showing, and holds the table where it is.
    const least = (HALF_SHOWS - table.rules.cover) * handCardHeight * hand;
    const rungs = compact ? Math.ceil(clear / LOWER_STEP) : Math.floor((clear - least) / LOWER_STEP + 1e-9) + 1;
    const shares = compact ? CENTRED.length : 1;
    take(Math.max(0, rungs - first) * shares, (n) => {
      const by = clear - (first + Math.floor(n / shares)) * LOWER_STEP;
      return [scales, compact ? { by, centred: CENTRED[n % shares] } : { by, centred: 1, held: true }];
    });
  }

  const most = scales.seat * NAME_TEXT;
  const low = lowered;
  if (compact) {
    take(steps(most, top * NAME_TEXT), (n) => {
      const size = (most - n * COMPACT_NAME_STEP) / NAME_TEXT;
      return [{ ...scales, top: size, you: Math.max(size, you) }, low];
    });
  }
  return best === start && !compact ? layout : withPanels(best, layout.scoresOpen, layout.trickShown);
}

// Your card where at least half of each of your cards shows above it: the slim one if it starts far enough down the
// fan, else one row at the window's foot, as small as the names go, which is short enough to start low enough. Nothing
// else moves.
function ruled(table: Table, view: Size, layout: Layout): Layout {
  const card = handCardHeight * layout.scales.hand;
  if (handless(table) || layout.seats[0].y - layout.fan.y >= HALF_SHOWS * card - 1e-6) {
    return layout;
  }
  const row = times(ROW_PANEL, NAME_LEAST / NAME_TEXT);
  const seats = [...layout.seats];
  seats[0] = { x: layout.centre.x - row.w / 2, y: view.h - INSET - row.h, ...row };
  return { ...layout, seats, forms: { ...layout.forms, rowYou: true } };
}

// Each item's scale for this view. A finger's bids are 44 pixels apart at the least.
export function scalesFor(view: Size, squeeze = 1, finger = false, compact = false): Scales {
  const fit = fitScale(view);

  // From the least size toward `value`, held within the least and the most.
  const toward = (value: number, least: number, most: number): number => least + (clamp(value, least, most) - least) * squeeze;
  const body = (own: number): number => toward(BODY_GROW * own * fit, BODY_LEAST, BODY_MOST) / own;

  const seat = toward(NAME_GROW * NAME_TEXT * fit, NAME_LEAST, NAME_MOST) / NAME_TEXT;
  const trick = toward(BODY_GROW * TRICK_TEXT * hudScale * fit, BODY_LEAST, BODY_MOST) / TRICK_TEXT;
  const strip = toward(QUESTION_TEXT * fit, QUESTION_LEAST, QUESTION_MOST) / QUESTION_TEXT;

  // The tab is sized by the edge panels' text.
  const text = trick * TRICK_TEXT;

  // The compact form's round panel and corner buttons are drawn at their own sizes, in pixels.
  return {
    top: body(TOP_TEXT),
    seat,
    you: seat,
    trick,
    round: compact ? 1 : toward(BODY_GROW * ROUND_TEXT * hudScale * fit, BODY_LEAST, BODY_MOST) / ROUND_TEXT,
    button: compact ? 1 : body(BUTTON_TEXT),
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
  for (const squeeze of table.rules.squeezes) {
    const placed = solveAt(table, view, sizes, squeeze, finger);
    if (placed !== null) {
      const layout = opened(table, view, sizes, placed, wanted);
      const eased = table.rules.compact || table.rules.half ? roomier(table, view, sizes, layout) : layout;
      return table.rules.half ? ruled(table, view, eased) : eased;
    }
  }
  return null;
}

let last: { key: string; layout: Layout | null } | null = null;

// The layout by `rules`, with the strip's question or without it.
function attempt(rules: Rules, seatCount: number, view: Size, sizes: Sizes, wanted: Wanted, finger: boolean, watched: boolean, question: boolean): Layout | null {
  const layout = solve({ seats: seatCount, watched, rules }, view, question ? sizes : { ...sizes, strip: sizes.stripBare }, wanted, finger);
  if (layout !== null) {
    layout.question = question;
  }
  return layout;
}

// The layout for `seatCount` players in `view`, or none where nothing fits. Where the desktop's rules fit nothing, a
// finger's larger strip is tried without its question, and a mouse's table, if `lastForm`, by the last form. The last
// answer is kept, so that a redraw with the same inputs does not solve again.
export function layOut(
  seatCount: number,
  view: Size,
  sizes: Sizes,
  wanted: Wanted,
  finger: boolean,
  watched = false,
  lastForm = false,
): Layout | null {
  const key = JSON.stringify([seatCount, view, sizes, wanted, finger, watched, lastForm]);
  if (last !== null && last.key === key) {
    return last.layout;
  }

  const attemptOf = (rules: Rules, question: boolean) => attempt(rules, seatCount, view, sizes, wanted, finger, watched, question);

  let layout = attemptOf(DESKTOP, true);
  if (layout === null && finger) {
    layout = attemptOf(DESKTOP, false);
  } else if (layout === null && lastForm) {
    // A watched game is asked for no bid, so the question is no reason to try again.
    layout = attemptOf(LOW, true) ?? (watched ? null : attemptOf(LOW, false));
  }
  last = { key, layout };
  return layout;
}

// The last form's or the compact one's layout without the rule that half of each of your cards shows, for the tests to
// compare the rule's with.
export function layOutUnruled(
  compact: boolean,
  seatCount: number,
  view: Size,
  sizes: Sizes,
  wanted: Wanted,
  watched: boolean,
  question: boolean,
): Layout | null {
  return attempt({ ...(compact ? COMPACT : LOW), half: false }, seatCount, view, sizes, wanted, compact, watched, question);
}

// The compact form's last few answers, which the table asks for twice over: for the window it is drawn in, and for
// whether the window is to have it.
const compactAnswers = new Map<string, Layout | null>();
const COMPACT_REMEMBERED = 12;

// The compact form's layout, for tablets and narrow windows, whose bids are a finger's under any pointer. `sizes.round`
// is the round panel in the form `roundLinesFor(view)` says. With its question first, and where nothing fits so, without
// it, unless `needQuestion`, which an upright window asks.
export function layOutCompact(
  seatCount: number,
  view: Size,
  sizes: Sizes,
  wanted: Wanted,
  watched = false,
  needQuestion = false,
): Layout | null {
  const key = JSON.stringify([seatCount, view, sizes, wanted, watched, needQuestion]);
  const known = compactAnswers.get(key);
  if (known !== undefined) {
    return known;
  }
  const attemptOf = (question: boolean) => attempt(COMPACT, seatCount, view, sizes, wanted, true, watched, question);
  const layout = attemptOf(true) ?? (watched || needQuestion ? null : attemptOf(false));
  if (compactAnswers.size >= COMPACT_REMEMBERED) {
    compactAnswers.clear();
  }
  compactAnswers.set(key, layout);
  return layout;
}

// How many lines the compact form's round panel is drawn on in a view this wide.
export function roundLinesFor(view: Size): 1 | 2 {
  return view.w >= ROUND_ONE_LINE_FROM ? 1 : 2;
}

// How wide a finger's touch on an edge tab is taken, from the side the tab stands against: TOUCH, or less where a card,
// a button, a panel, your hand or the bid strip is in the way beside it, so that it never reaches over one of them.
export function tabReach(layout: Layout, tab: Rect, edge: "left" | "right"): number {
  const high = Math.max(tab.h, TOUCH);
  const top = tab.y + tab.h / 2 - high / 2;
  let reach = TOUCH;
  for (const other of [...layout.seats, buttonsOf(layout), layout.round, layout.fan, layout.strip]) {
    if (bottom(other) <= top || other.y >= top + high) {
      continue;
    }
    if (edge === "left" ? right(other) <= tab.x : other.x >= right(tab)) {
      continue;
    }
    reach = Math.min(reach, edge === "left" ? other.x - tab.x : right(tab) - right(other));
  }
  return Math.max(reach, tab.w);
}
