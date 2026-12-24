import { el } from "../dom/el";
import { t } from "../i18n/t";
import type { Card } from "../net/protocol";
import { cardNameFor } from "./cardNames";
import { sizeForHeight } from "./cards";
import { CardView } from "./card";
import { GAP } from "./geometry/edges";
import type { Layout } from "./geometry/layout";
import { BUBBLE, type PhoneLayout } from "./geometry/phone";
import { isTop } from "./geometry/seats";
import { centre, hudInset, type Point, type Rect, type Size } from "./space";

// A seat's open cards: its hand face up, flat and upright in a row beside its name panel, where the tutorial shows what
// the others hold. The row's own frame has its origin at the top-left and cards CARD_HEIGHT tall; the table scales and places
// it from the layout.

export const CARD_HEIGHT = 100;
export const CARD_GAP = 6;

// Where the row's top-left lies from the panel's corner, in the row's own units: right of a top seat's panel, from its
// top-right corner; below any other, from its bottom-left corner.
export const BESIDE_PANEL: Point = { x: 14, y: 4 };
export const BELOW_PANEL: Point = { x: 6, y: 12 };

// The cards are this tall in pixels at the most, which is where a large window puts them, and at the least, which a small
// one keeps; between, they follow the table's own scale.
export const MOST_HEIGHT = 100;
export const LEAST_HEIGHT = 72;
export const PER_BOARD_UNIT = 135;

// How tall a card is drawn in this layout, in pixels.
export function pixelHeight(board: number): number {
  return Math.min(MOST_HEIGHT, Math.max(LEAST_HEIGHT, board * PER_BOARD_UNIT));
}

export function cardSize(): Size {
  return sizeForHeight(CARD_HEIGHT);
}

// How far apart `count` cards stand in a row that has `room` to spare: a card and the gap, or closer, so that the cards
// overlap where the row would otherwise run past its room. Never closer than a quarter of a card, where a card's rank is
// still to be read.
export function pitchFor(count: number, room: number): number {
  const { w } = cardSize();
  const natural = w + CARD_GAP;
  if (count < 2) {
    return natural;
  }
  return Math.min(natural, Math.max(w / 4, (room - w) / (count - 1)));
}

export function slot(index: number, pitch: number): Rect {
  return { x: index * pitch, y: 0, ...cardSize() };
}

export function rowRect(count: number, pitch: number): Rect {
  if (count === 0) {
    return { x: 0, y: 0, w: 0, h: 0 };
  }
  const last = slot(count - 1, pitch);
  return { x: 0, y: 0, w: last.x + last.w, h: last.h };
}

export interface RowSpan {
  left: number;
  // The room the row has to the right of `left`.
  room: number;
}

// What a row keeps clear of: the corner panels and the edge panels at the room the layout holds for them, and the other
// seats' panels.
export function obstaclesOf(layout: Layout, position: number): Rect[] {
  const blocked = [layout.round, layout.history, layout.lastTrick, layout.scores, layout.scoreTab, layout.trickTab];
  if (layout.trickShown) {
    blocked.push(layout.trick);
  }
  layout.seats.forEach((seat, other) => {
    if (other !== position) {
      blocked.push(seat);
    }
  });
  return blocked;
}

// A row that starts under an obstacle starts past it instead, and one with an obstacle ahead closes up to stop short of it,
// or short of the window's edge. `left` and `top` are where it would start, `height` how tall its cards are, in pixels.
export function spanOf(left: number, top: number, height: number, blocked: readonly Rect[], viewWidth: number): RowSpan {
  const bottom = top + height;
  const beside = (rect: Rect) => rect.y + rect.h > top - GAP && rect.y < bottom + GAP;
  let start = left;
  for (let pass = 0; pass < blocked.length; pass++) {
    let moved = false;
    for (const rect of blocked) {
      if (beside(rect) && rect.x <= start && rect.x + rect.w + GAP > start) {
        start = rect.x + rect.w + GAP;
        moved = true;
      }
    }
    if (!moved) {
      break;
    }
  }
  let end = viewWidth - hudInset;
  for (const rect of blocked) {
    if (beside(rect) && rect.x > start) {
      end = Math.min(end, rect.x - GAP);
    }
  }
  return { left: start, room: end - start };
}

// Where a seat's row stands in the layout, in pixels: its top-left and how much room it has to the right, and the scale it
// is drawn at against its own units. Null where the seat has no panel in the layout.
export function placeRow(layout: Layout, position: number, beside: boolean, viewWidth: number): { x: number; y: number; scale: number; room: number } | null {
  const panel = layout.seats[position];
  if (panel === undefined) {
    return null;
  }
  const height = pixelHeight(layout.board);
  const scale = height / CARD_HEIGHT;
  const corner = beside ? { x: panel.x + panel.w + BESIDE_PANEL.x * scale, y: panel.y + BESIDE_PANEL.y * scale } : { x: panel.x + BELOW_PANEL.x * scale, y: panel.y + panel.h + BELOW_PANEL.y * scale };
  const span = spanOf(corner.x, corner.y, height, obstaclesOf(layout, position), viewWidth);
  return { x: span.left, y: corner.y, scale, room: span.room / scale };
}

// How wide a card is against how tall, and how far apart two stand against how tall they are.
const CARD_RATIO = cardSize().w / CARD_HEIGHT;
const NATURAL_PITCH = (cardSize().w + CARD_GAP) / CARD_HEIGHT;

// What a row of a seat is placed in: the seat's panel, whether the row goes beside it or below it, the height its cards are
// drawn at when there is room and how many a row holds, what it keeps clear of with this much air, and what it stays inside.
// Everything is in one unit: the view's pixels, the phone's units or the table's.
export interface RowSpace {
  panel: Rect;
  beside: boolean;
  height: number;
  count: number;
  blocked: readonly Rect[];
  // What the row keeps clear of if it can, without giving up its place or its size for it.
  soft: readonly Rect[];
  air: number;
  bounds: Rect;
}

export interface RowStand {
  // The row's top-left corner, the cards' height, and how far apart they stand from one left edge to the next.
  x: number;
  y: number;
  height: number;
  pitch: number;
}

// The heights a row is drawn at against the one it is asked for, and how close its cards stand against their natural pitch:
// a row gives up a little of each before it gives up its place, and its place before it gives up more.
const HEIGHT_STEPS = [1, 0.85, 0.72];
const PITCH_STEPS = [1, 0.75, 0.6, 0.4];

// Where a row of this size may stand by its panel, the desktop's place first: right of a top seat's panel and below a side
// seat's, then the other ways round, with the row's left edge against the panel's or its right one.
function placesFor({ panel, beside }: RowSpace, height: number, width: number): Point[] {
  const k = height / CARD_HEIGHT;
  const right = panel.x + panel.w;
  const low = panel.y + panel.h;
  const below = { x: panel.x + BELOW_PANEL.x * k, y: low + BELOW_PANEL.y * k };
  const above = { x: panel.x + BELOW_PANEL.x * k, y: panel.y - (BELOW_PANEL.y + BUBBLE_ROOM) * k - height };
  if (beside) {
    return [{ x: right + BESIDE_PANEL.x * k, y: panel.y + BESIDE_PANEL.y * k }, { x: panel.x - BESIDE_PANEL.x * k - width, y: panel.y + BESIDE_PANEL.y * k }, below, above];
  }
  const raised = { x: right - BELOW_PANEL.x * k - width, y: above.y };
  const lowered = { x: right - BELOW_PANEL.x * k - width, y: below.y };
  return [below, lowered, above, raised];
}

// How much room, in a row's own units, a bid's bubble takes above the seat's panel, which a row standing above the panel leaves.
const BUBBLE_ROOM = 24;

// A trespass this small a part of the row's box is rounding, not a trespass.
const NEGLIGIBLE = 1e-6;

// How much of a row's box lies outside what it stays inside, or over what it keeps clear of.
function trespass(box: Rect, { blocked, air, bounds }: Pick<RowSpace, "blocked" | "air" | "bounds">): number {
  const area = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const outside = box.w * box.h - area(box, bounds);
  return outside + blocked.reduce((sum, other) => sum + area(box, { x: other.x - air, y: other.y - air, w: other.w + 2 * air, h: other.h + 2 * air }), 0);
}

// Where a seat's row stands: the desktop's place with cards of the height asked for if that is clear; else with the cards
// standing a little closer, then smaller; else in another place round the panel by the same steps. Where nothing is clear, the
// place that trespasses least. What is only a bid's bubble, which is there for a moment, is kept clear of where that costs
// the row nothing else.
export function findRow(space: RowSpace): RowStand {
  const clear = search(space, [...space.blocked, ...space.soft]);
  return clear.over < NEGLIGIBLE ? clear.stand : search(space, space.blocked).stand;
}

function search(space: RowSpace, blocked: readonly Rect[]): { stand: RowStand; over: number } {
  let least: { stand: RowStand; over: number } | null = null;
  for (const elsewhere of [false, true]) {
    for (const step of HEIGHT_STEPS) {
      const height = space.height * step;
      for (const closer of PITCH_STEPS) {
        const pitch = NATURAL_PITCH * height * closer;
        const width = CARD_RATIO * height + (space.count - 1) * pitch;
        const places = placesFor(space, height, width);
        for (const at of elsewhere ? places.slice(1) : places.slice(0, 1)) {
          const over = trespass({ x: at.x, y: at.y, w: width, h: height }, { ...space, blocked });
          const stand = { x: at.x, y: at.y, height, pitch };
          if (over < NEGLIGIBLE * width * height) {
            return { stand, over: 0 };
          }
          if (least === null || over < least.over) {
            least = { stand, over };
          }
        }
      }
    }
  }
  return least as { stand: RowStand; over: number };
}

// A row's stand as the view draws it: its top-left corner, the scale of its own units to this one, and the room its cards
// have in its own units.
export interface RowPlace {
  x: number;
  y: number;
  scale: number;
  room: number;
}

export function rowPlaceOf(stand: RowStand, count: number): RowPlace {
  const scale = stand.height / CARD_HEIGHT;
  return { x: stand.x, y: stand.y, scale, room: cardSize().w + (count - 1) * (stand.pitch / scale) };
}

// The compact table's rows, in the view's pixels, one for each seat by its steps from the bottom: below each side seat's
// panel, beside the top one's, and elsewhere by it where the panels and buttons leave no room. A row keeps clear of the other
// seats, the panels, the buttons, the bid strip and your hand, and stays in the view.
export function placeCompactRows(layout: Layout, seatCount: number, view: Size, count: number): (RowPlace | null)[] {
  return Array.from({ length: seatCount }, (_, step) => {
    const panel = layout.seats[step];
    if (panel === undefined) {
      return null;
    }
    const blocked = [...obstaclesOf(layout, step), layout.menu, layout.strip, layout.fan];
    const stand = findRow({ panel, beside: step === 0 || isTop(seatCount, step), height: pixelHeight(layout.board), count, blocked, soft: [], air: GAP, bounds: { x: 0, y: 0, w: view.w, h: view.h } });
    return rowPlaceOf(stand, count);
  });
}

// The phone's rows, in its units, by steps from the bottom: from the plates, clear of every other plate, the buttons and the
// control, the round chip, the two panels with their tabs and the scores with every column, the bid row and the line above
// your hand, the trump's tray and the played cards, and above your hand. Null for a seat the layout has no plate for.
export function placePhoneRows(layout: PhoneLayout, seatCount: number, count: number): (RowPlace | null)[] {
  const { trick, scores } = layout.panels;
  const turned = layout.played.map((card) => (Math.abs(card.rotation) % 180 === 90 ? { x: card.x - card.h / 2, y: card.y - card.w / 2, w: card.h, h: card.w } : { x: card.x - card.w / 2, y: card.y - card.h / 2, w: card.w, h: card.h }));
  const fixed: Rect[] = [...layout.buttons, layout.chip, trick.box, trick.tab, scores.box, scores.tab, scores.whole, layout.trump, ...turned];
  if (scores.columns !== null) {
    fixed.push(scores.columns);
  }
  if (layout.control !== null) {
    fixed.push(layout.control);
  }
  for (const box of [layout.row, layout.prompt]) {
    if (box !== null) {
      fixed.push(box);
    }
  }
  const bubbles = layout.bubbles.map((at) => ({ x: at.x - BUBBLE.w / 2, y: at.y, w: BUBBLE.w, h: BUBBLE.h }));
  // Above the hand's lifted cards, or the window's foot where there is no hand.
  const floor = layout.hand === null ? layout.h : layout.hand.top - layout.hand.liftSel;
  const height = Math.min(layout.played[0]?.h ?? 54, 72);
  return Array.from({ length: seatCount }, (_, step) => {
    const panel = layout.plates[step];
    if (panel === undefined || panel.w <= 0 || (step === 0 && layout.hand !== null)) {
      return null;
    }
    const plates = layout.plates.filter((plate, other) => other !== step && plate.w > 0);
    const stand = findRow({ panel, beside: step === 0 || isTop(seatCount, step), height, count, blocked: [...fixed, ...plates], soft: bubbles, air: 2, bounds: { x: 2, y: 2, w: layout.w - 4, h: floor - 2 } });
    return rowPlaceOf(stand, count);
  });
}

// The whole table's rows in an upright window, in the table's units, by steps from the bottom: from the panels the seats have
// and what else the view draws over the table, `blocked`, which is in the table's units too. `pixel` is how many table units
// make one pixel of the view, which a row keeps its air in.
export function placeWholeRows(panels: readonly (Rect | null)[], blocked: readonly Rect[], bounds: Rect, count: number, pixel: number): (RowPlace | null)[] {
  const seatCount = panels.length;
  return panels.map((panel, step) => {
    if (panel === null) {
      return null;
    }
    const others = panels.filter((other): other is Rect => other !== null && other !== panel);
    const stand = findRow({ panel, beside: step === 0 || isTop(seatCount, step), height: PER_BOARD_UNIT, count, blocked: [...blocked, ...others], soft: [], air: GAP * pixel, bounds });
    return rowPlaceOf(stand, count);
  });
}

// The table's units for a point in the view's pixels.
export function toTable(layout: Pick<Layout, "board" | "centre">, point: Point): Point {
  return { x: (point.x - layout.centre.x) / layout.board + centre.x, y: (point.y - layout.centre.y) / layout.board + centre.y };
}

// One seat's open cards, face up. A card played leaves the row and those after it close up from the left, so the row never
// re-centres under the eye.
export class OpenCardsView {
  readonly element: HTMLElement;
  private readonly views: CardView[] = [];
  private cards: Card[] = [];
  private owner = "";
  private room = Number.POSITIVE_INFINITY;

  constructor() {
    this.element = el("div", { class: "open-cards" });
    this.element.hidden = true;
  }

  // The cards to show, in the seat's display order, and whose they are, which each is named with.
  update(cards: readonly Card[], owner: string, seat: number): void {
    this.element.dataset.seat = String(seat);
    const same = cards.length === this.cards.length && cards.every((card, index) => card === this.cards[index]) && owner === this.owner;
    this.cards = [...cards];
    this.owner = owner;
    if (!same) {
      while (this.views.length < cards.length) {
        const view = new CardView("played");
        view.setBox(cardSize());
        this.element.append(view.element);
        this.views.push(view);
      }
      this.views.forEach((view, index) => {
        const present = index < cards.length;
        view.element.hidden = !present;
        if (present) {
          view.setCard(cards[index]);
          view.element.querySelector("img")?.setAttribute("alt", t("cardname", "%1: %2", [owner, cardNameFor(cards[index])]));
        }
      });
    }
    this.layOut();
    if (cards.length === 0) {
      this.element.hidden = true;
    }
  }

  // The row is placed where the layout says: its top-left in the table's units, and how it is scaled.
  stand(at: Point, scale: number, room: number): void {
    this.room = room;
    const style = this.element.style;
    style.transform = `translate(${at.x}px, ${at.y}px) scale(${scale})`;
    this.layOut();
    this.element.hidden = this.cards.length === 0;
  }

  hide(): void {
    this.element.hidden = true;
  }

  private layOut(): void {
    const pitch = pitchFor(this.cards.length, this.room);
    this.views.forEach((view, index) => {
      const place = slot(index, pitch);
      view.element.style.zIndex = String(index);
      view.placeAt({ x: place.x + place.w / 2, y: place.y + place.h / 2, rotation: 0 });
    });
  }
}
