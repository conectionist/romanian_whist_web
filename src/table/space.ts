import { sizeForHeight } from "./cardSize";

// The table's own coordinates, and the only place their numbers are written: a fixed space of CSS
// pixels that the view scales to the window. Ported from the desktop's src/table/TableSpace.h.

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  w: number;
  h: number;
}

export interface Rect extends Point, Size {}

// A card's or a mark's place: its centre in table space, and its turn in degrees.
export interface Placement extends Point {
  rotation: number;
}

export const stage: Size = { w: 1536, h: 1024 };
export const centre: Point = { x: 768, y: 512 };

// What is fitted to the window: the stage and the room round it for the name panels, which sit
// outside the table.
export const fitBox: Rect = { x: -172, y: -150, w: 1880, h: 1324 };

// The gap left round the fit box, in pixels of the window: at each side, under the menu bar, and
// at the bottom.
export const marginX = 16;
export const marginTop = 10;
export const marginBottom = 8;

export const minimumScale = 0.36;

export const woodRadius = 510;
export const feltRadius = 440;
export const beadInnerRadius = 449;
export const beadMiddleRadius = 451;
export const beadOuterRadius = 453;
// By its outer edge: the line runs from 414.5 to 416.
export const goldLineRadius = 416;
export const goldLineWidth = 1.5;
export const logoDiameter = 215;
export const tableShadowBlur = 70;

export const handCardHeight = 225;
export const handTop = 850;

// Your lead mark beside your played card: its middle this far left of the card's left edge. Below
// the card there is no room for it before your hand.
export const leadMarkBeside = 22;

// The trump's tray in the middle of the felt: the trump at a played card's size, this much air round
// it, and a wooden frame this wide.
export const trumpTrayAir = 3;
export const trumpTrayFrame = 6;

// Each played card lies on the line to its seat as close to the centre as it can come and still keep
// this far from the tray.
export const trickGap = 12;

// The spot a panel was tuned for, and every panel's size.
export const panelSpot: Size = { w: 280, h: 118 };
export const panelSize: Size = { w: 259, h: 118 };

export const rackRadius = 452;
export const rackCardHeight = 90;

export const bottomPanel: Rect = { x: 768 - panelSize.w / 2, y: 1046, w: panelSize.w, h: panelSize.h };

// The corner panels sit this far in from their corner of the window, and are drawn at the table's
// scale; the trick panel and the scoreboard a fifth larger.
export const hudInset = 8;
export const hudScale = 1.2;
export const buttonGap = 14;

export const bidStripWidth = 560;

// The square a circle of this radius about the centre sits in.
export function squareAround(radius: number): Rect {
  return { x: centre.x - radius, y: centre.y - radius, w: 2 * radius, h: 2 * radius };
}

// The scale that fits the box, margins and all, into a viewport of this size. Zero when the
// viewport has no room left inside its margins.
export function fitScale(viewport: Size): number {
  const width = viewport.w - 2 * marginX;
  const height = viewport.h - marginTop - marginBottom;
  if (width <= 0 || height <= 0) {
    return 0;
  }
  return Math.min(width / fitBox.w, height / fitBox.h);
}

// A played card's height: the larger size up to four seats, the smaller from five, where six cards
// have to share the felt.
export function playedCardHeight(seatCount: number): number {
  return seatCount <= 4 ? 205.2 : 181.2;
}

// The trump's tray, its frame included: a played card's size with the air and the frame on every
// side.
export function trumpTraySize(seatCount: number): Size {
  const card = sizeForHeight(playedCardHeight(seatCount));
  const margin = 2 * (trumpTrayAir + trumpTrayFrame);
  return { w: card.w + margin, h: card.h + margin };
}

// The stacking order, bottom to top. The room is the view's background, under all of it.
export const z = {
  table: 0,
  racks: 10,
  // Over the racks, under the played cards, which fly over it on their way in and out.
  trumpTray: 15,
  playedCards: 20,
  leadMark: 30,
  hand: 40,
  // A card leaving your hand passes over the fan it leaves, and under your panel.
  flyingCard: 45,
  humanPanel: 50,
  panels: 60,
  bubbles: 65,
  hud: 70,
  bidStrip: 80,
} as const;
