import { sizeForHeight } from "../cardSize";
import { centre, handCardHeight, handTop, type Placement, type Point, type Rect, type Size } from "../space";

// The fan's shape, ported from the desktop's src/table/HandItem.cpp. The cards step this far apart,
// and the fan is never wider than the second number: a hand of eight 155-wide cards would be 743
// at the full step, so it closes up.
const WIDEST_STEP = 84;
const WIDEST_FAN = 720;

// Each card drops this much times the square of how many steps it is from the middle.
const ARC = 1.6;

// Each is turned this many degrees per step from the middle, about a hinge this many of its own
// heights below its top.
const TURN_STEP = 1.9;
const HINGE_DEPTH = 1.3;

// Where card `slot` of a hand of `count` goes: its centre, and its turn in degrees. The card is
// turned about its hinge, which sits below it, so the centre goes where that carries it.
export function cardPlacement(count: number, slot: number, card: Size): Placement {
  const gaps = count > 1 ? count - 1 : 0;

  // Never below zero: a card wider than the whole fan would lay each card left of the one before
  // it while still drawing it on top.
  const step = count > 1 ? Math.max(0, Math.min(WIDEST_STEP, (WIDEST_FAN - card.w) / gaps)) : 0;
  const span = gaps * step + card.w;

  const fromMiddle = slot - gaps / 2;
  const left = centre.x - span / 2 + slot * step;
  const top = handTop + ARC * fromMiddle * fromMiddle;
  const degrees = TURN_STEP * fromMiddle;

  const radians = (degrees * Math.PI) / 180;
  const arm = (HINGE_DEPTH - 0.5) * card.h;
  const hinge = { x: left + card.w / 2, y: top + HINGE_DEPTH * card.h };

  return { x: hinge.x + arm * Math.sin(radians), y: hinge.y - arm * Math.cos(radians), rotation: degrees };
}

// Where a card rests when the whole fan is drawn scaled about a point, as the stylesheet does on a touch
// screen: the card's centre goes along the line from that point, and its turn is its own.
export function scaledAbout(place: Placement, scale: number, origin: Point): Placement {
  return { x: origin.x + (place.x - origin.x) * scale, y: origin.y + (place.y - origin.y) * scale, rotation: place.rotation };
}

// The most cards a hand holds.
export const MOST_CARDS = 8;

// The box round the fan of `count` cards, each turned about its hinge: what the layout keeps clear.
export function fanBounds(count: number): Rect {
  const card = sizeForHeight(handCardHeight);
  let left = Infinity;
  let top = Infinity;
  let far = -Infinity;
  let low = -Infinity;

  for (let slot = 0; slot < count; slot++) {
    const placed = cardPlacement(count, slot, card);
    const radians = placed.rotation === 0 ? 0 : placed.rotation * (Math.PI / 180);
    const [sin, cos] = [Math.sin(radians), Math.cos(radians)];

    for (const [x, y] of [
      [-card.w / 2, -card.h / 2],
      [-card.w / 2 + card.w, -card.h / 2],
      [-card.w / 2 + card.w, -card.h / 2 + card.h],
      [-card.w / 2, -card.h / 2 + card.h],
    ]) {
      const cornerX = cos * x + -sin * y + placed.x;
      const cornerY = sin * x + cos * y + placed.y;
      left = Math.min(left, cornerX);
      far = Math.max(far, cornerX);
      top = Math.min(top, cornerY);
      low = Math.max(low, cornerY);
    }
  }
  return count > 0 ? { x: left, y: top, w: far - left, h: low - top } : { x: 0, y: 0, w: 0, h: 0 };
}
