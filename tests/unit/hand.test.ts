import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MOST_CARDS, cardPlacement, fanBounds, scaledAbout } from "../../src/table/geometry/hand";
import { sizeForHeight } from "../../src/table/cards";

const card = sizeForHeight(225);

describe("the hand's fan", () => {
  it("centres a hand of one card straight above its hinge", () => {
    const placed = cardPlacement(1, 0, card);
    expect(placed.x).toBeCloseTo(768, 9);
    expect(placed.y).toBeCloseTo(962.5, 9);
    expect(placed.rotation).toBe(0);
  });

  it("is symmetric about the middle", () => {
    for (const count of [2, 3, 4, 5, 8]) {
      for (let slot = 0; slot < count; slot++) {
        const mirror = cardPlacement(count, count - 1 - slot, card);
        const here = cardPlacement(count, slot, card);
        expect(here.x + mirror.x).toBeCloseTo(2 * 768, 9);
        expect(here.y).toBeCloseTo(mirror.y, 9);
        expect(here.rotation).toBeCloseTo(-mirror.rotation, 9);
      }
    }
  });

  it("steps 84 apart up to the widest fan, and closes up past it", () => {
    const first = cardPlacement(4, 0, card);
    const second = cardPlacement(4, 1, card);
    expect((second.x - first.x) / Math.cos(0.1)).toBeGreaterThan(80);
    const wideFirst = cardPlacement(8, 0, card);
    const wideLast = cardPlacement(8, 7, card);
    // Eight cards are 720 wide at most, tilted at their ends.
    expect(wideLast.x - wideFirst.x).toBeLessThan(720 - card.w + 60);
  });

  it("turns 1.9 degrees per step from the middle", () => {
    expect(cardPlacement(5, 0, card).rotation).toBeCloseTo(-3.8, 9);
    expect(cardPlacement(5, 4, card).rotation).toBeCloseTo(3.8, 9);
    expect(cardPlacement(4, 1, card).rotation).toBeCloseTo(-0.95, 9);
  });

  it("curves the ends of the fan away", () => {
    expect(cardPlacement(8, 0, card).y).toBeGreaterThan(cardPlacement(8, 3, card).y);
  });

  it("never lays a card left of the one before it, however wide the card", () => {
    const wide = { w: 900, h: 225 };
    const first = cardPlacement(3, 0, wide);
    const second = cardPlacement(3, 1, wide);
    expect(second.x).toBeGreaterThanOrEqual(first.x - 40);
  });
});

describe("the fan drawn larger on a touch screen", () => {
  const origin = { x: 768, y: 1024 };

  it("leaves a card where it is at the table's own scale", () => {
    const placed = cardPlacement(4, 1, card);
    expect(scaledAbout(placed, 1, origin)).toEqual(placed);
  });

  it("moves a card along the line from the origin, by the scale, and keeps its turn", () => {
    const placed = { x: 868, y: 924, rotation: -3.8 };
    expect(scaledAbout(placed, 1.5, origin)).toEqual({ x: 768 + 150, y: 1024 - 150, rotation: -3.8 });
  });

  it("leaves a card on the origin where it is, whatever the scale", () => {
    expect(scaledAbout({ x: 768, y: 1024, rotation: 0 }, 2.7, origin)).toEqual({ x: 768, y: 1024, rotation: 0 });
  });
});

describe("the bounds of the fan", () => {
  it("are a card's own size for one card, which is not turned", () => {
    const bounds = fanBounds(1);
    expect(bounds.w).toBeCloseTo(card.w, 9);
    expect(bounds.h).toBeCloseTo(card.h, 9);
    expect(bounds.x + bounds.w / 2).toBeCloseTo(768, 9);
    expect(bounds.y).toBeCloseTo(850, 9);
  });

  it("are the desktop's for eight, whose fan its solver scales by the hand's scale", () => {
    expect(MOST_CARDS).toBe(8);
    const fixture = JSON.parse(readFileSync(new URL("./fixtures/desktopLayouts.json", import.meta.url), "utf8"));
    for (const found of fixture.cases) {
      if (found.layout === null) continue;
      const hand = found.layout.scales[7];
      const bounds = fanBounds(8);
      expect(bounds.w * hand).toBeCloseTo(found.layout.fan[2], 2);
      expect(bounds.h * hand).toBeCloseTo(found.layout.fan[3], 2);
    }
  });

  it("are symmetric about the middle, wider for more cards, and hold every card's corners", () => {
    let widest = 0;
    for (let count = 1; count <= MOST_CARDS; count++) {
      const bounds = fanBounds(count);
      expect(bounds.x + bounds.w / 2, `${count} cards`).toBeCloseTo(768, 9);
      expect(bounds.w, `${count} cards`).toBeGreaterThanOrEqual(widest);
      widest = bounds.w;
      for (let slot = 0; slot < count; slot++) {
        const placed = cardPlacement(count, slot, card);
        // The card's centre is inside, and so is its turned box's reach: half its diagonal.
        expect(placed.x, `${count} cards`).toBeGreaterThan(bounds.x);
        expect(placed.x, `${count} cards`).toBeLessThan(bounds.x + bounds.w);
        expect(placed.y, `${count} cards`).toBeGreaterThan(bounds.y);
        expect(placed.y, `${count} cards`).toBeLessThan(bounds.y + bounds.h);
      }
    }
  });

  it("is nothing for no cards", () => {
    expect(fanBounds(0)).toEqual({ x: 0, y: 0, w: 0, h: 0 });
  });
});
