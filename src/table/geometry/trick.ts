import type { Phase } from "../../net/protocol";
import { sizeForHeight } from "../cardSize";
import { centre, goldLineRadius, leadMarkBeside, playedCardHeight, trickGap, trumpTraySize, type Placement } from "../space";
import { frameRotation } from "./rack";
import { onCircle, place as seatPlace, type Place } from "./seats";

// How far from the centre a played card's middle lies on the line at `angle` (radians, y down): as
// near as the card can come and keep the gap from the tray.
export function distanceFromCentre(seatCount: number, angle: number): number {
  const card = sizeForHeight(playedCardHeight(seatCount));
  const tray = trumpTraySize(seatCount);

  const along = Math.abs(Math.cos(angle));
  const down = Math.abs(Math.sin(angle));

  // Half of each, the tray grown by the gap. The card's long side is its height.
  const trayX = tray.w / 2 + trickGap;
  const trayY = tray.h / 2 + trickGap;
  const cardLong = card.h / 2;
  const cardShort = card.w / 2;

  // Two rectangles are clear once a side of one separates them. The card's short side never can, as
  // the card moves along its long one, so the answer is the nearest of the other three.
  let distance = cardLong + trayX * along + trayY * down;

  // A seat straight across or straight down leaves one of them nothing to divide by.
  const none = 1e-9;
  if (along > none) {
    distance = Math.min(distance, (cardLong * along + cardShort * down + trayX) / along);
  }
  if (down > none) {
    distance = Math.min(distance, (cardLong * down + cardShort * along + trayY) / down);
  }
  return distance;
}

// Where a seat's played card lies: on the line to its seat, as near the tray as the gap allows. Yours
// straight down and unturned; the others on their rack's angle, turned as their rack is.
export function cardPlacement(seatCount: number, place: Place): Placement {
  if (place.human || place.angle === null) {
    return { x: centre.x, y: centre.y + distanceFromCentre(seatCount, Math.PI / 2), rotation: 0 };
  }
  const at = onCircle(place.angle, distanceFromCentre(seatCount, place.angle));
  return { ...at, rotation: frameRotation(place.angle) };
}

export function cardPlacementOf(seatCount: number, humanSeat: number, seat: number): Placement | null {
  const place = seatPlace(seatCount, humanSeat, seat);
  return place === null ? null : cardPlacement(seatCount, place);
}

// The lead mark's place: yours beside your card, on its left and half way down it, the others on the
// gold line at their rack's angle.
export function leadMarkPlacement(seatCount: number, place: Place): Placement {
  if (place.human || place.angle === null) {
    const card = cardPlacement(seatCount, place);
    const halfWidth = sizeForHeight(playedCardHeight(seatCount)).w / 2;
    return { x: card.x - halfWidth - leadMarkBeside, y: card.y, rotation: 0 };
  }
  return { ...onCircle(place.angle, goldLineRadius), rotation: frameRotation(place.angle) };
}

export function leadMarkPlacementOf(seatCount: number, humanSeat: number, seat: number): Placement | null {
  const place = seatPlace(seatCount, humanSeat, seat);
  return place === null ? null : leadMarkPlacement(seatCount, place);
}

// Who the lead mark is on: in the play phase only, the first card's seat, which is still so while
// a full trick waits to be cleared, and with nothing down yet the seat that leads the trick about
// to start.
export function leadSeat(
  phase: Phase,
  seatCount: number,
  table: readonly { seat: number }[],
  ledBy: number | null,
): number | null {
  if (seatCount === 0 || phase !== "playing") {
    return null;
  }
  return table.length > 0 ? table[0].seat : ledBy;
}
