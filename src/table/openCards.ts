import { el } from "../dom/el";
import { t } from "../i18n/t";
import type { Card } from "../net/protocol";
import { cardNameFor } from "./cardNames";
import { sizeForHeight } from "./cards";
import { CardView } from "./card";
import { GAP } from "./geometry/edges";
import type { Layout } from "./geometry/layout";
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
