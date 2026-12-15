import { describe, expect, it } from "vitest";
import { sizeForHeight } from "../../src/table/cards";
import { cardPlacementOf, distanceFromCentre, leadMarkPlacementOf, leadSeat } from "../../src/table/geometry/trick";
import { frameRotation } from "../../src/table/geometry/rack";
import { place } from "../../src/table/geometry/seats";
import { centre, feltRadius, handTop, playedCardHeight, trickGap, trumpTraySize, type Placement, type Point } from "../../src/table/space";
import { isLit } from "../../src/table/trick";

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const degrees = (angle: number) => (angle * 180) / Math.PI;
const fromCentre = (point: Point) => Math.hypot(point.x - centre.x, point.y - centre.y);

// A rectangle of the card's size, turned and placed as the card is, with `top` and `bottom` the part of
// its height that is taken: the whole card, or the half away from the centre.
function corners(seatCount: number, at: Placement, top = -0.5, bottom = 0.5): Point[] {
  const card = sizeForHeight(playedCardHeight(seatCount));
  const turn = radians(at.rotation);
  return [
    [-card.w / 2, top * card.h],
    [card.w / 2, top * card.h],
    [card.w / 2, bottom * card.h],
    [-card.w / 2, bottom * card.h],
  ].map(([x, y]) => ({ x: at.x + x * Math.cos(turn) - y * Math.sin(turn), y: at.y + x * Math.sin(turn) + y * Math.cos(turn) }));
}

// Whether two convex polygons overlap, by a side of one that separates them: polygons that only touch do not.
function intersects(a: Point[], b: Point[]): boolean {
  const separates = (from: Point[], other: Point[]) =>
    from.some((corner, index) => {
      const next = from[(index + 1) % from.length];
      const normal = { x: next.y - corner.y, y: corner.x - next.x };
      const onto = (polygon: Point[]) => polygon.map((point) => point.x * normal.x + point.y * normal.y);
      return Math.max(...onto(from)) <= Math.min(...onto(other)) + 1e-9 || Math.max(...onto(other)) <= Math.min(...onto(from)) + 1e-9;
    });
  return !separates(a, b) && !separates(b, a);
}

// The tray grown by `margin` all round, as a polygon.
function trayGrownBy(seatCount: number, margin: number): Point[] {
  const tray = trumpTraySize(seatCount);
  const [left, right] = [centre.x - tray.w / 2 - margin, centre.x + tray.w / 2 + margin];
  const [top, bottom] = [centre.y - tray.h / 2 - margin, centre.y + tray.h / 2 + margin];
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
}

describe("the trick round the tray", () => {
  it("puts an opponent's card on the line to their rack, as near the tray as the gap lets it, turned to the rack", () => {
    for (let seatCount = 2; seatCount <= 6; seatCount++) {
      for (let human = -1; human < seatCount; human++) {
        for (let seat = 0; seat < seatCount; seat++) {
          if (seat === human) {
            continue;
          }
          const placed = cardPlacementOf(seatCount, human, seat)!;
          const rack = place(seatCount, human, seat)!.angle as number;
          const label = `${seatCount} seats, human ${human}, seat ${seat}`;
          expect(fromCentre(placed), label).toBeCloseTo(distanceFromCentre(seatCount, rack), 9);
          expect(Math.cos(Math.atan2(placed.y - centre.y, placed.x - centre.x) - rack), label).toBeCloseTo(1, 9);
          // Turned as the rack is: a quarter turn less than its direction.
          expect(placed.rotation, label).toBe(frameRotation(rack));
          const off = (((placed.rotation - (degrees(rack) - 90)) % 360) + 360) % 360;
          expect(Math.min(off, 360 - off), label).toBeLessThan(1e-6);
        }
      }
    }
  });

  it("turns four players' cards by exact quarter turns, and puts them on the axes", () => {
    expect(cardPlacementOf(4, 0, 1)?.rotation).toBe(90);
    expect(cardPlacementOf(4, 0, 2)?.rotation).toBe(180);
    expect(cardPlacementOf(4, 0, 3)?.rotation).toBe(-90);
    expect(cardPlacementOf(4, 0, 2)?.x).toBeCloseTo(centre.x, 9);
    expect(cardPlacementOf(4, 0, 1)?.y).toBeCloseTo(centre.y, 9);
  });

  it("puts your card straight below the tray, the gap under it, and above your hand", () => {
    for (let seatCount = 2; seatCount <= 6; seatCount++) {
      const height = sizeForHeight(playedCardHeight(seatCount)).h;
      for (let human = 0; human < seatCount; human++) {
        const placed = cardPlacementOf(seatCount, human, human)!;
        const trayBottom = centre.y + trumpTraySize(seatCount).h / 2;
        expect(placed.x).toBe(centre.x);
        expect(placed.y - height / 2).toBeCloseTo(trayBottom + trickGap, 9);
        expect(placed.rotation).toBe(0);
        expect(placed.y + height / 2).toBeLessThan(handTop);
      }
    }
    // Up to four players have the larger cards, which come nearest to your hand.
    expect(handTop - (cardPlacementOf(4, 0, 0)!.y + 205 / 2)).toBeCloseTo(9.5, 9);
  });

  it("puts a watcher's seat 0 where the human would be, in front of its rack at the bottom", () => {
    expect(cardPlacementOf(4, -1, 0)).toEqual(cardPlacementOf(4, 0, 0));
    for (let seatCount = 2; seatCount <= 6; seatCount++) {
      const placed = cardPlacementOf(seatCount, -1, 0)!;
      expect(placed.x).toBeCloseTo(centre.x, 9);
      expect(placed.y).toBeCloseTo(centre.y + distanceFromCentre(seatCount, radians(90)), 9);
      expect(placed.rotation).toBe(0);
    }
  });

  it("has no place for a seat that is not at the table", () => {
    expect(cardPlacementOf(4, 0, 4)).toBeNull();
    expect(leadMarkPlacementOf(4, 0, 4)).toBeNull();
  });

  // Each card comes as near the tray as the gap allows and stays on the felt. Up to four players no two touch.
  // Five and six players' places are tuned by hand, so a card may cover a neighbour's inner corner a little, but
  // never the outer half, which is the part that reads where its owner looks.
  it("rings the tray without touching it, on the felt, with no card over another's outer half", () => {
    for (let seatCount = 2; seatCount <= 6; seatCount++) {
      // The tray grown by a hair under the gap, which no card reaches, and a little over it, which every card does.
      const clear = trayGrownBy(seatCount, trickGap - 0.5);
      const near = trayGrownBy(seatCount, trickGap + 1);
      for (let human = -1; human < seatCount; human++) {
        const cards = Array.from({ length: seatCount }, (_, seat) => cardPlacementOf(seatCount, human, seat)!);
        cards.forEach((at, left) => {
          const label = `${seatCount} seats, human ${human}, seat ${left}`;
          for (const corner of corners(seatCount, at)) {
            expect(fromCentre(corner), label).toBeLessThan(feltRadius);
          }
          expect(intersects(corners(seatCount, at), clear), label).toBe(false);
          expect(intersects(corners(seatCount, at), near), label).toBe(true);
          for (let right = left + 1; right < seatCount; right++) {
            if (seatCount <= 4) {
              expect(intersects(corners(seatCount, at), corners(seatCount, cards[right])), `${label} and ${right}`).toBe(false);
            }
            // A card's own +y runs out along the radius, yours included, so its outer half is the lower one.
            expect(intersects(corners(seatCount, at, 0, 0.5), corners(seatCount, cards[right], 0, 0.5)), `${label} and ${right}`).toBe(false);
          }
        });
      }
    }
  });

  it("puts your lead mark beside your card, its middle 22 left of the card's left edge", () => {
    const card = cardPlacementOf(4, 0, 0)!;
    const placed = leadMarkPlacementOf(4, 0, 0)!;
    expect(placed.x).toBeCloseTo(card.x - 141 / 2 - 22, 9);
    expect(placed.y).toBe(card.y);
    expect(placed.rotation).toBe(0);
    expect(leadMarkPlacementOf(6, 0, 0)!.x).toBeCloseTo(cardPlacementOf(6, 0, 0)!.x - 125 / 2 - 22, 9);
  });

  it("puts the others' lead marks on the gold line", () => {
    const placed = leadMarkPlacementOf(4, 0, 2);
    expect(Math.hypot((placed?.x ?? 0) - centre.x, (placed?.y ?? 0) - centre.y)).toBeCloseTo(416, 9);
  });

  describe("leadSeat", () => {
    it("shows no mark outside the play phase", () => {
      expect(leadSeat("betting", 4, [], 1)).toBeNull();
      expect(leadSeat("roundScored", 4, [{ seat: 2 }], 1)).toBeNull();
      expect(leadSeat("gameOver", 4, [], 1)).toBeNull();
    });

    it("shows none with no seats", () => {
      expect(leadSeat("playing", 0, [], 0)).toBeNull();
    });

    it("is the first card's seat, even once the trick is won and the leader has moved on", () => {
      expect(leadSeat("playing", 4, [{ seat: 3 }, { seat: 0 }, { seat: 1 }, { seat: 2 }], 2)).toBe(3);
    });

    it("is the seat that leads next while nothing is down", () => {
      expect(leadSeat("playing", 4, [], 2)).toBe(2);
      expect(leadSeat("playing", 4, [], null)).toBeNull();
    });
  });
});

describe("the winner's highlight", () => {
  it("is lit only once there is something to beat", () => {
    expect(isLit([{ winning: true }], 0)).toBe(false);
    expect(isLit([{ winning: false }, { winning: true }], 1)).toBe(true);
    expect(isLit([{ winning: false }, { winning: true }], 0)).toBe(false);
  });
});
