import { describe, expect, it } from "vitest";
import {
  JOINED,
  LOOKS,
  MARGIN,
  RING_REACH,
  SOFT_REACH,
  addToRings,
  anchorOf,
  avoiding,
  bodyPixels,
  bottom,
  choose,
  countLeft,
  fit,
  fitAnywhere,
  intersects,
  lightOf,
  place,
  right,
  titlePixels,
  type Look,
  type Rect,
  type Ring,
  type Size,
  type Surroundings,
} from "../../src/tutorial/placement";

const WINDOW: Rect = { x: 0, y: 0, w: 1366, h: 686 };
const NOTHING: Surroundings = { panels: [], sheets: [], table: { x: 0, y: 0, w: 0, h: 0 } };

// A bubble as tall as its width asks: narrower is taller, as set text is.
const measure = (look: Look): Size => ({ w: look.width, h: Math.round(190000 / look.width) * look.scale + 60 });

describe("the looks a bubble may have", () => {
  it("come down in width before the type, and the type never goes under 15 pixels", () => {
    expect(LOOKS).toHaveLength(20);
    expect(LOOKS[0]).toEqual({ width: 500, scale: 1 });
    expect(LOOKS[4]).toEqual({ width: 290, scale: 1 });
    expect(LOOKS[5]).toEqual({ width: 500, scale: 0.92 });
    expect(LOOKS[19]).toEqual({ width: 290, scale: 0.79 });
    for (const look of LOOKS) {
      expect(bodyPixels(look)).toBeGreaterThanOrEqual(15);
      expect(titlePixels(look)).toBeGreaterThanOrEqual(15);
    }
    expect(bodyPixels(LOOKS[0])).toBe(19);
    expect(titlePixels(LOOKS[0])).toBe(26);
    expect(bodyPixels(LOOKS[19])).toBe(15);
  });
});

describe("what a bubble keeps off", () => {
  it("is each lit rect with its light and a gap, wider round a ring", () => {
    const lit: Rect[] = [
      { x: 100, y: 100, w: 50, h: 50 },
      { x: 300, y: 100, w: 50, h: 50 },
    ];
    const [soft, ringed] = avoiding(lit, [lit[1]]);
    expect(soft).toEqual({ x: 100 - SOFT_REACH - 10, y: 100 - SOFT_REACH - 10, w: 50 + 2 * (SOFT_REACH + 10), h: 50 + 2 * (SOFT_REACH + 10) });
    expect(ringed.x).toBe(300 - RING_REACH - 10);
    // The light itself is what the bubble must not cover when it cannot keep off.
    expect(lightOf(lit, [lit[1]])).toEqual([
      { x: 100 - SOFT_REACH, y: 100 - SOFT_REACH, w: 50 + 2 * SOFT_REACH, h: 50 + 2 * SOFT_REACH },
      { x: 300 - RING_REACH, y: 100 - RING_REACH, w: 50 + 2 * RING_REACH, h: 50 + 2 * RING_REACH },
    ]);
  });

  it("joins what lies against the first lit thing into what the bubble speaks of", () => {
    const lit: Rect[] = [
      { x: 100, y: 100, w: 50, h: 50 },
      { x: 155, y: 100, w: 50, h: 50 },
      { x: 700, y: 400, w: 50, h: 50 },
    ];
    const anchor = anchorOf(lit, []);
    expect(anchor).toEqual({ x: 100 - SOFT_REACH, y: 100 - SOFT_REACH, w: 105 + 2 * SOFT_REACH, h: 50 + 2 * SOFT_REACH });
    expect(anchorOf([], [])).toBeNull();
    // Further than the join, two lit things are two.
    const far = anchorOf([lit[0], { x: 100 + 50 + JOINED + 5, y: 100, w: 50, h: 50 }], []);
    expect(far?.w).toBe(50 + 2 * SOFT_REACH);
  });

  it("rings several of a kind that lie side by side as one", () => {
    const rings: Ring[] = [];
    addToRings(rings, "openCard:1", { x: 10, y: 10, w: 40, h: 60 });
    addToRings(rings, "openCard:1", { x: 56, y: 10, w: 40, h: 60 });
    addToRings(rings, "openCard:3", { x: 60, y: 10, w: 40, h: 60 });
    addToRings(rings, "openCard:1", { x: 400, y: 10, w: 40, h: 60 });
    expect(rings.map((ring) => ring.rect)).toEqual([
      { x: 10, y: 10, w: 86, h: 60 },
      { x: 60, y: 10, w: 40, h: 60 },
      { x: 400, y: 10, w: 40, h: 60 },
    ]);
  });
});

describe("where the bubble stands", () => {
  const lit: Rect[] = [{ x: 600, y: 300, w: 120, h: 80 }];
  const anchor = anchorOf(lit, lit);

  it("is the middle of the window when nothing is lit", () => {
    const placed = choose({ w: 500, h: 300 }, WINDOW, null, [], NOTHING);
    expect(placed?.side).toBe("none");
    expect(placed?.box).toEqual({ x: 433, y: 193, w: 500, h: 300 });
  });

  it("is beside what is lit with the pointer on the edge that faces it, and keeps off it", () => {
    const placed = place(measure, WINDOW, lit, lit, NOTHING);
    expect(placed).not.toBeNull();
    expect(placed?.side).not.toBe("none");
    expect(placed?.look).toEqual(LOOKS[0]);
    for (const kept of avoiding(lit, lit)) {
      expect(intersects(placed?.box as Rect, kept)).toBe(false);
    }
    const box = placed?.box as Rect;
    expect(box.x).toBeGreaterThanOrEqual(MARGIN);
    expect(box.y).toBeGreaterThanOrEqual(MARGIN);
    expect(right(box)).toBeLessThanOrEqual(WINDOW.w - MARGIN);
    expect(bottom(box)).toBeLessThanOrEqual(WINDOW.h - MARGIN);
    // The pointer is on the edge that faces what is lit.
    const a = anchor as Rect;
    switch (placed?.side) {
      case "top":
        expect(box.y).toBeGreaterThanOrEqual(bottom(a));
        break;
      case "bottom":
        expect(bottom(box)).toBeLessThanOrEqual(a.y);
        break;
      case "left":
        expect(box.x).toBeGreaterThanOrEqual(right(a));
        break;
      case "right":
        expect(right(box)).toBeLessThanOrEqual(a.x);
        break;
      default:
        throw new Error("no side");
    }
  });

  it("prefers the side below, then the right, above and the left", () => {
    const below = choose({ w: 300, h: 200 }, WINDOW, anchor, avoiding(lit, lit), NOTHING);
    expect(below?.side).toBe("top");
    const cramped: Rect[] = [{ x: 600, y: 20, w: 120, h: 640 }];
    const beside = choose({ w: 300, h: 200 }, WINDOW, anchorOf(cramped, cramped), avoiding(cramped, cramped), NOTHING);
    expect(beside?.side).toBe("left");
  });

  it("stands apart, with no pointer, where no pointer can reach what is lit", () => {
    // What is lit lies in the window's corner, nearer the edge than a pointer may be to a bubble's corner.
    const corner: Rect[] = [{ x: MARGIN, y: MARGIN, w: 10, h: 10 }];
    const placed = choose({ w: 500, h: 200 }, WINDOW, anchorOf(corner, corner), avoiding(corner, corner), NOTHING);
    expect(placed).not.toBeNull();
    expect(placed?.side).toBe("none");
    expect(intersects(placed?.box as Rect, avoiding(corner, corner)[0])).toBe(false);
  });

  it("keeps off the panels in the largest size that does, and gives up size before covering them", () => {
    // The panels leave room for a narrow bubble only.
    const panels: Rect[] = [
      { x: 0, y: 0, w: 1366, h: 150 },
      { x: 0, y: 150, w: 330, h: 536 },
      { x: 1036, y: 150, w: 330, h: 536 },
    ];
    const around: Surroundings = { panels, sheets: [], table: { x: 0, y: 0, w: 0, h: 0 } };
    const small: Rect[] = [{ x: 600, y: 160, w: 40, h: 40 }];
    const placed = place(measure, WINDOW, small, small, around);
    expect(placed?.covered).toBe(0);
    expect(placed?.look.width).toBeLessThanOrEqual(500);
    const first = fit(measure, WINDOW, anchorOf(small, small), avoiding(small, small), around);
    expect(first).toEqual(placed);
  });

  it("keeps the bubble that covers the least when every size covers something", () => {
    const panels: Rect[] = [{ x: 0, y: 0, w: 1366, h: 686 }];
    const covered = (look: Look) => {
      const placed = choose(measure(look), WINDOW, anchorOf(lit, lit), avoiding(lit, lit), { panels, sheets: [], table: { x: 0, y: 0, w: 0, h: 0 } });
      return placed?.covered ?? Number.POSITIVE_INFINITY;
    };
    const placed = fit(measure, WINDOW, anchorOf(lit, lit), avoiding(lit, lit), { panels, sheets: [], table: { x: 0, y: 0, w: 0, h: 0 } });
    const least = Math.min(...LOOKS.map(covered));
    expect(placed?.covered).toBe(least);
    // On a tie the larger look wins.
    expect(placed?.look).toEqual(LOOKS.find((look) => covered(look) === least));
  });

  it("is placed anywhere, the smallest first, when what is lit leaves nothing free", () => {
    const everything: Rect[] = [{ x: 0, y: 0, w: 1366, h: 686 }];
    expect(fit(measure, WINDOW, anchorOf(everything, everything), avoiding(everything, everything), NOTHING)).toBeNull();
    const placed = place(measure, WINDOW, everything, everything, NOTHING);
    expect(placed).not.toBeNull();
    expect(placed?.look).toEqual(LOOKS[19]);
    expect(fitAnywhere(measure, WINDOW, anchorOf(everything, everything), NOTHING, everything)).toEqual(placed);
  });

  it("covers as little of what is lit as it can when nothing is free, even where a panel lies", () => {
    // A lit sheet across the middle of the window and a panel on the left: no look keeps off the sheet, and the bubble goes
    // where it lies least on the sheet, a corner of it, though that is over the panel.
    const sheet: Rect = { x: 350, y: 150, w: 470, h: 260 };
    const panel: Rect = { x: 12, y: 12, w: 300, h: 662 };
    const around: Surroundings = { panels: [panel], sheets: [], table: { x: 0, y: 0, w: 0, h: 0 } };
    const narrow = (look: Look): Size => ({ w: Math.max(look.width, 380), h: 167 });
    expect(fit(narrow, { x: 0, y: 0, w: 1162, h: 584 }, anchorOf([sheet], [sheet]), avoiding([sheet], [sheet]), around)).toBeNull();
    const lie = (placed: ReturnType<typeof fitAnywhere>) => {
      const box = placed!.box;
      const w = Math.max(0, Math.min(right(box), right(sheet)) - Math.max(box.x, sheet.x));
      const h = Math.max(0, Math.min(bottom(box), bottom(sheet)) - Math.max(box.y, sheet.y));
      return w * h;
    };
    const window: Rect = { x: 0, y: 0, w: 1162, h: 584 };
    const blind = fitAnywhere(narrow, window, anchorOf([sheet], [sheet]), around);
    const sighted = fitAnywhere(narrow, window, anchorOf([sheet], [sheet]), around, [sheet]);
    expect(lie(sighted)).toBeLessThan(lie(blind));
    expect(lie(sighted)).toBeLessThanOrEqual(50 * 30);
  });

  it("takes a wider look to stand clear of what is lit when only that clears it", () => {
    // Below the sheet there are 162 pixels: the narrow looks are 167 tall, and the wide ones 150, which clear the sheet by less
    // than the gap the best place keeps.
    const sheet: Rect = { x: 350, y: 150, w: 470, h: 260 };
    const sized = (look: Look): Size => (look.width >= 500 ? { w: 500, h: 150 } : { w: Math.max(look.width, 380), h: 167 });
    const window: Rect = { x: 0, y: 0, w: 1162, h: 584 };
    expect(fit(sized, window, anchorOf([sheet], [sheet]), avoiding([sheet], [sheet]), NOTHING)).toBeNull();
    const placed = place(sized, window, [sheet], [sheet], NOTHING);
    expect(placed?.litCovered).toBe(0);
    expect(placed?.box.y).toBeGreaterThanOrEqual(bottom(sheet));
    expect(placed?.box.w).toBe(500);
  });

  it("is a bubble that scrolls inside, with the window's room, when the text is taller than the window", () => {
    const tall = (look: Look): Size => ({ w: look.width, h: 900 });
    const placed = place(tall, { x: 0, y: 0, w: 600, h: 500 }, lit, lit, NOTHING);
    expect(placed?.scrolls).toBe(true);
    expect(placed?.box.h).toBe(500 - 2 * MARGIN);
    expect(placed?.look).toEqual(LOOKS[19]);
    const small = place(measure, WINDOW, lit, lit, NOTHING);
    expect(small?.scrolls).toBe(false);
  });

  it("covers a sheet as little as a panel, and is told where the table is", () => {
    const sheet: Rect = { x: 12, y: 100, w: 560, h: 480 };
    const aside: Rect[] = [{ x: 1200, y: 50, w: 100, h: 60 }];
    const placed = place(measure, WINDOW, aside, aside, { panels: [], sheets: [sheet], table: { x: 0, y: 0, w: 0, h: 0 } });
    expect(placed?.covered).toBe(0);
    expect(intersects(placed?.box as Rect, sheet)).toBe(false);
  });
});

describe("the step count in the foot", () => {
  it("is centred on the bubble", () => {
    expect(countLeft(500, 24, 96, 80, 90)).toBe(210);
    expect(countLeft(500, 24, 96, 80, null)).toBe(210);
  });

  it("is centred in the room Leave and Next leave, a gap from each, where the bubble is narrow", () => {
    // Room: from 24 + 96 + 22 = 142 to 290 - 24 - 16 - 110 = 140, too narrow.
    expect(countLeft(290, 24, 96, 80, 110)).toBeNull();
    // Leave is long: the room runs from 24 + 140 + 22 = 186 to 330 - 24 - 16 - 70 = 220, and the count is 30 wide.
    expect(countLeft(330, 24, 140, 30, 70)).toBe(188);
    expect(countLeft(330, 24, 140, 40, 70)).toBeNull();
  });
});
