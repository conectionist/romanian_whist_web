import type { Size } from "./space";

// The art's aspect, from the card SVG's own viewBox: width over height.
const CARD_ASPECT = 167.0869141 / 242.6669922;

// The size a card of this height is drawn at, the one place the aspect is known: 225 comes back
// 155 wide, a played card's 205.2 comes back 141 by 205 and 181.2 comes back 125 by 181. It has a module
// of its own so that the table's geometry can use it without the card names' strings.
export function sizeForHeight(height: number): Size {
  if (height <= 0) {
    return { w: 0, h: 0 };
  }
  return { w: Math.max(1, Math.round(height * CARD_ASPECT)), h: Math.max(1, Math.round(height)) };
}
