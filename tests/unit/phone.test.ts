import { describe, expect, it } from "vitest";
import { DESIGN, SCALE_FLOOR, layoutChoiceFor } from "../../src/table/layoutChoice";
import {
  BUBBLE,
  BUTTON,
  CORNER_AIR,
  EDGE,
  FOREHEAD_NOTICE_WIDTH,
  GAP,
  MARK,
  MINE,
  PANEL_FOOT,
  PLATE,
  PROMPT,
  ROW_HEIGHT,
  ROW_WIDTH,
  TAB,
  handPlacement,
  inside,
  layoutPhone,
  noticeBox,
  overlaps,
  phoneScale,
  rowHasWords,
  tableScale,
  toTable,
  toWindow,
  type Box,
  type PhoneLayout,
  type PhoneMeasures,
  type PlayedBox,
} from "../../src/table/geometry/phone";
import { MOST_CARDS, extent, frameRotation, railRect } from "../../src/table/geometry/rack";
import type { Point, Size } from "../../src/table/space";

// The panels' sizes as the browser measures them: with short names in English, and with the longest names in Romanian, which
// make them widest. The scores are a row of 15 for each player under their heading.
const scoresOf = (players: number, full: number, points: number, names: number): PhoneMeasures["scores"] => {
  const h = 24 + 15 * players;
  return { full: { w: full, h }, points: { w: points, h }, names: { w: names, h } };
};
const measuresOf = (players: number, wide = false, control: number | null = null): PhoneMeasures => ({
  chip: { w: wide ? 153 : 140, h: 43 },
  scores: wide ? scoresOf(players, 252, 209, 160) : scoresOf(players, 185, 147, 110),
  trick: wide ? { full: { w: 242, h: 91 }, brief: { w: 213, h: 65 } } : { full: { w: 193, h: 91 }, brief: { w: 134, h: 65 } },
  control,
});

const PLAYERS = [2, 3, 4, 5, 6];
const SIDEWAYS: readonly (readonly [number, number])[] = [
  [754, 247],
  [667, 375],
  [740, 360],
  [800, 360],
  [844, 390],
  [915, 412],
  [832, 384],
  [940, 599],
  [800, 500],
  [900, 560],
  [600, 590],
  [640, 360],
  [720, 360],
];

// The layout for a window in pixels, as the table draws it: in the window's own units.
function laidOut(w: number, h: number, players: number, watched = false, measures = measuresOf(players)): PhoneLayout {
  const scale = phoneScale(w, h);
  return layoutPhone({ w: w / scale, h: h / scale }, players, watched, measures);
}

// The same, worked out once for all the tests, which ask for thousands of them. No test changes one.
const worked = new Map<string, PhoneLayout>();
function layoutFor(w: number, h: number, players: number, watched = false, measures = measuresOf(players)): PhoneLayout {
  const key = JSON.stringify([w, h, players, watched, measures]);
  const layout = worked.get(key) ?? laidOut(w, h, players, watched, measures);
  worked.set(key, layout);
  return layout;
}

// Every window the phone's table is drawn in, on a grid, with the windows above.
const GRID: (readonly [number, number])[] = [...SIDEWAYS];
for (let w = 640; w <= 949; w += 31) {
  for (let h = 360; h <= 599; h += 40) {
    if (layoutChoiceFor({ w, h }, true).kind === "phone") {
      GRID.push([w, h]);
    }
  }
}
// What is just inside the floor.
GRID.push([Math.ceil(DESIGN.w * SCALE_FLOOR), Math.ceil(DESIGN.h * SCALE_FLOOR)]);

const boxes = (layout: PhoneLayout): { name: string; box: Box }[] => {
  const found: { name: string; box: Box }[] = [];
  layout.plates.forEach((plate, step) => {
    if (plate.w > 0) {
      found.push({ name: `plate ${step}`, box: plate });
    }
  });
  layout.buttons.forEach((box, index) => found.push({ name: `button ${index}`, box }));
  found.push({ name: "chip", box: layout.chip });
  if (layout.control !== null) {
    found.push({ name: "control", box: layout.control });
  }
  if (layout.row !== null) {
    found.push({ name: "row", box: layout.row });
  }
  if (layout.prompt !== null) {
    found.push({ name: "prompt", box: layout.prompt });
  }
  return found;
};

// What each panel shows from the start: the form it has, or none where it is shut.
const starts = (layout: PhoneLayout) => ({
  trick: layout.panels.trick.fits ? layout.panels.trick.form : null,
  scores: layout.panels.scores.fits ? layout.panels.scores.form : null,
});

// What the panels take from the table from the start: each that is open with its tabs, and the tab of one that is not.
const panelBoxes = (layout: PhoneLayout): { name: string; box: Box }[] => {
  const { trick, scores } = layout.panels;
  return [
    { name: "the trick's tab", box: trick.tab },
    { name: "the scores' tab", box: scores.tab },
    ...(trick.fits ? [{ name: "the trick", box: trick.box }] : []),
    ...(scores.fits ? [{ name: "the scores", box: scores.box }] : []),
    ...(scores.fits && scores.columns !== null ? [{ name: "the columns' tab", box: scores.columns }] : []),
  ];
};

const cornersOf = (box: Box): Point[] => [
  { x: box.x, y: box.y },
  { x: box.x + box.w, y: box.y },
  { x: box.x + box.w, y: box.y + box.h },
  { x: box.x, y: box.y + box.h },
];

// A card is placed by its centre and turned about it, so its corners are not those of a box: a turned card reaches past its own
// box and leaves the corners of it bare.
const cardCorners = (card: PlayedBox): Point[] => {
  const [sin, cos] = [Math.sin((card.rotation * Math.PI) / 180), Math.cos((card.rotation * Math.PI) / 180)];
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([across, down]) => ({
    x: card.x + ((across * card.w) / 2) * cos - ((down * card.h) / 2) * sin,
    y: card.y + ((across * card.w) / 2) * sin + ((down * card.h) / 2) * cos,
  }));
};

// How far a point is from a convex shape, zero within it.
function distanceToShape(point: Point, shape: readonly Point[]): number {
  const sides = shape.map((from, at) => {
    const to = shape[(at + 1) % shape.length];
    return (to.x - from.x) * (point.y - from.y) - (to.y - from.y) * (point.x - from.x);
  });
  if (sides.every((side) => side >= -1e-9) || sides.every((side) => side <= 1e-9)) {
    return 0;
  }
  return Math.min(
    ...shape.map((from, at) => {
      const to = shape[(at + 1) % shape.length];
      const [dx, dy] = [to.x - from.x, to.y - from.y];
      const along = Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / (dx * dx + dy * dy)));
      return Math.hypot(point.x - from.x - along * dx, point.y - from.y - along * dy);
    }),
  );
}

// The shape a rack of eight cards fills on the window: its rail, and the cards behind it, which spread outward.
function rackShape(layout: PhoneLayout, step: number): { rail: Point[]; whole: Point[] } {
  const { angle, radius } = layout.racks[step]!;
  const rail = railRect(MOST_CARDS)!;
  const all = extent(MOST_CARDS)!;
  const k = tableScale(layout);
  const at = (x: number, y: number): Point => ({
    x: layout.table.cx + ((radius + y) * Math.cos(angle) - x * Math.sin(angle)) * k,
    y: layout.table.cy + ((radius + y) * Math.sin(angle) + x * Math.cos(angle)) * k,
  });
  const ends = [at(-rail.w / 2, rail.y), at(rail.w / 2, rail.y)];
  return {
    rail: [...ends, at(rail.w / 2, rail.y + rail.h), at(-rail.w / 2, rail.y + rail.h)],
    whole: [...ends, at(all.w / 2, all.y + all.h), at(-all.w / 2, all.y + all.h)],
  };
}

// Whether two convex shapes share any room: they do not where some side of one has the other wholly past it.
function meet(a: readonly Point[], b: readonly Point[]): boolean {
  const parted = (one: readonly Point[], other: readonly Point[]) =>
    one.some((from, at) => {
      const to = one[(at + 1) % one.length];
      const side = (point: Point) => (to.x - from.x) * (point.y - from.y) - (to.y - from.y) * (point.x - from.x);
      const own = Math.sign(one.reduce((sum, point) => sum + side(point), 0));
      return other.every((point) => side(point) * own <= 1e-6);
    });
  return !parted(a, b) && !parted(b, a);
}

describe("the phone's table", () => {
  it("is the window drawn for 640 by 360 at least, scaled whole", () => {
    expect(phoneScale(640, 360)).toBe(1);
    expect(phoneScale(754, 247)).toBeCloseTo(0.686, 3);
    for (const [w, h] of GRID) {
      const layout = layoutFor(w, h, 4);
      expect(layout.w, `${w} by ${h}`).toBeGreaterThanOrEqual(640 - 1e-6);
      expect(layout.h, `${w} by ${h}`).toBeGreaterThanOrEqual(360 - 1e-6);
      expect(Math.min(layout.w / 640, layout.h / 360)).toBeCloseTo(1, 6);
    }
  });

  it("puts the wood in the middle across, 297 across and never under 285 where the window is 360 high", () => {
    for (const players of PLAYERS) {
      for (const [w, h] of GRID) {
        const layout = layoutFor(w, h, players);
        expect(layout.table.cx, `${players} players, ${w} by ${h}`).toBeCloseTo(layout.w / 2, 6);
        if (Math.abs(layout.h - 360) < 1e-6) {
          expect(2 * layout.table.R, `${players} players, ${w} by ${h}`).toBeGreaterThanOrEqual(285);
          expect(2 * layout.table.R, `${players} players, ${w} by ${h}`).toBeLessThanOrEqual(298);
        }
        // The wood's top is at 4, and its rim stays inside the window.
        expect(layout.table.cy - layout.table.R, `${players} players, ${w} by ${h}`).toBeGreaterThanOrEqual(4 - 1e-6);
        expect(layout.table.cx - layout.table.R).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("has name plates of 132 by 36 and yours of 184 by 26, the others at the desktop's directions", () => {
    for (const players of PLAYERS) {
      for (const [w, h] of SIDEWAYS) {
        const layout = layoutFor(w, h, players);
        expect(layout.plates).toHaveLength(players);
        layout.plates.forEach((plate, step) => {
          const size = step === 0 ? MINE : PLATE;
          expect([plate.w, plate.h], `${players} players, ${w} by ${h}, plate ${step}`).toEqual([size.w, size.h]);
          expect(plate.kind).toBe(step === 0 ? "mine" : "plate");
        });
        // The seats after yours go clockwise: the first is on your left, and the last on your right.
        if (players > 2) {
          const [first] = layout.plates.slice(1);
          const last = layout.plates[players - 1];
          expect(first.x + first.w / 2, `${players} players, ${w} by ${h}`).toBeLessThan(layout.table.cx);
          expect(last.x + last.w / 2).toBeGreaterThan(layout.table.cx);
        }
      }
    }
  });

  it("keeps everything inside the window, and the plates, buttons, chip and control 4 clear of each other", () => {
    for (const watched of [false, true]) {
      for (const players of PLAYERS) {
        for (const [w, h] of GRID) {
          const layout = layoutFor(w, h, players, watched);
          const where = `${players} players${watched ? " watched" : ""}, ${w} by ${h}`;
          const found = boxes(layout).filter(({ name }) => name.startsWith("plate") || name.startsWith("button") || name === "chip" || name === "control");
          for (const { name, box } of found) {
            expect(inside(box, layout.w, layout.h), `${where}: ${name} inside`).toBe(true);
          }
          for (let i = 0; i < found.length; i++) {
            for (let j = i + 1; j < found.length; j++) {
              // Your plate lies over your hand, and the buttons are each other's neighbours 5 apart.
              if (found[i].name === "plate 0" || found[j].name === "plate 0" || (found[i].name.startsWith("button") && found[j].name.startsWith("button"))) {
                continue;
              }
              expect(overlaps(found[i].box, found[j].box, GAP - 1e-6), `${where}: ${found[i].name} and ${found[j].name}`).toBe(false);
            }
          }
          for (const card of layout.played) {
            for (const corner of cardCorners(card)) {
              expect(inside({ ...corner, w: 0, h: 0 }, layout.w, layout.h), `${where}: a corner of a played card inside`).toBe(true);
            }
          }
          layout.faces.slice(watched ? 0 : 1).forEach((face, at) => expect(inside(face, layout.w, layout.h), `${where}: the card held by player ${at} inside`).toBe(true));
        }
      }
    }
  });

  it("shows at least half of each of 1 to 8 cards of the hand, above your plate and the window's foot", () => {
    for (const players of PLAYERS) {
      for (const [w, h] of GRID) {
        const layout = layoutFor(w, h, players);
        const fan = layout.hand!;
        const mine = layout.plates[0];
        for (let count = 1; count <= 8; count++) {
          for (let slot = 0; slot < count; slot++) {
            const place = handPlacement(fan, count, slot);
            const radians = (place.rotation * Math.PI) / 180;
            // The card's top, at its higher corner after the turn.
            const top = place.y - (fan.ch / 2) * Math.cos(radians) - (fan.cw / 2) * Math.abs(Math.sin(radians));
            const left = place.x - fan.cw / 2;
            const covered = left + fan.cw > mine.x && left < mine.x + mine.w ? Math.min(mine.y, layout.h) : layout.h;
            const share = (covered - top) / fan.ch;
            expect(share, `${players} players, ${w} by ${h}, ${count} cards, card ${slot}`).toBeGreaterThanOrEqual(0.5 - 0.02);
          }
        }
        // Cards of about 66 wide, 96 high.
        expect(fan.cw).toBeGreaterThanOrEqual(66 - 1e-6);
        expect(fan.ch / fan.cw).toBeCloseTo(96 / 66, 1);
        // Your plate stands 1 above the window's foot, and the hand's top is at about 78 over it.
        expect(layout.h - (mine.y + mine.h), `${players} players, ${w} by ${h}`).toBeCloseTo(1, 6);
      }
    }
  });

  it.each(PLAYERS)("puts the bid row over the hand, clear of the plates, the buttons, the control, and the panels and their tabs, with %i players", (players) => {
    for (const wide of [false, true]) {
      for (const [w, h] of GRID) {
        const layout = layoutFor(w, h, players, false, measuresOf(players, wide, 100));
        const row = layout.row!;
        const where = `${players} players${wide ? ", wide" : ""}, ${w} by ${h}`;
        expect([row.w, row.h], where).toEqual([ROW_WIDTH[row.form], ROW_HEIGHT]);
        expect(inside(row, layout.w, layout.h), `${where}: row inside`).toBe(true);
        expect(row.y + row.h, where).toBeLessThanOrEqual(layout.hand!.top - 2 + 1e-6);
        for (const { name, box } of [...boxes(layout), ...panelBoxes(layout)]) {
          // Your plate lies over your hand, and the prompt stands where the row does while the other is not shown.
          if (name === "row" || name === "plate 0" || name === "prompt") {
            continue;
          }
          expect(overlaps(row, box), `${where}: row and ${name}`).toBe(false);
        }
        const prompt = layout.prompt!;
        expect(prompt.w).toBeLessThanOrEqual(PROMPT.w);
        // The prompt stands just above the hand, over the card that is lifted, in the room the row has while bidding.
        expect(prompt.y + prompt.h, where).toBeLessThanOrEqual(layout.hand!.top - layout.hand!.liftSel + 1e-6);
      }
    }
  });

  it("gives the bid row its words where the scores have every column beside them, and bids of 40, or of 36, where that is what the scores need", () => {
    const form = (w: number, h: number, wide = false) => layoutFor(w, h, 4, false, measuresOf(4, wide)).row!.form;
    expect(form(754, 247)).toBe("words");
    expect(form(832, 384)).toBe("bids");
    expect(form(667, 375)).toBe("close");
    // Fewer than eight bids leave the words room in any row.
    for (const each of ["bids", "close"] as const) {
      expect([1, 2, 7, 8, 9].map((bids) => rowHasWords(each, bids)), each).toEqual([true, true, true, false, false]);
    }
    expect(rowHasWords("words", 9)).toBe(true);
    // With names so long that no row leaves the scores any room, the row keeps its words.
    expect(form(667, 375, true)).toBe("words");
  });

  it("makes the played cards about 37 by 54 where the window is 360 high, or within 5% of that with five or six players, clear of each other, the trump's tray, the plates and the racks, all on the felt", () => {
    for (const watched of [false, true]) {
      for (const players of PLAYERS) {
        for (const [w, h] of GRID) {
          const layout = layoutFor(w, h, players, watched);
          const where = `${players} players${watched ? " watched" : ""}, ${w} by ${h}`;
          expect(layout.played).toHaveLength(players);
          const wood = layout.table;
          const racks = layout.racks.flatMap((rack, step) => (rack === null ? [] : [rackShape(layout, step).whole]));
          expect(racks).toHaveLength(watched ? players : players - 1);
          layout.played.forEach((card, index) => {
            expect(card.w, where).toBeGreaterThanOrEqual(players <= 4 ? 36.5 : 36.5 * 0.95);
            expect(card.h / card.w, where).toBeCloseTo(54 / 37, 1);
            const shape = cardCorners(card);
            expect(meet(shape, cornersOf(layout.trump)), `${where}: card ${index} and the trump`).toBe(false);
            layout.played.slice(index + 1).forEach((other, at) => expect(meet(shape, cardCorners(other)), `${where}: cards ${index} and ${index + 1 + at}`).toBe(false));
            layout.plates.forEach((plate, step) => {
              if (step > 0 || watched) {
                expect(meet(shape, cornersOf(plate)), `${where}: card ${index} and plate ${step}`).toBe(false);
              }
            });
            racks.forEach((rack, at) => expect(meet(shape, rack), `${where}: card ${index} and rack ${at}`).toBe(false));
            // On the felt: every corner of it.
            for (const corner of shape) {
              expect(Math.hypot(corner.x - wood.cx, corner.y - wood.cy), `${where}: card ${index} on the wood`).toBeLessThan(wood.R);
            }
            if (layout.prompt !== null) {
              expect(meet(shape, cornersOf(layout.prompt)), `${where}: card ${index} and the prompt`).toBe(false);
            }
          });
        }
      }
    }
  });

  it("turns every played card but yours towards its player as the desktop does: by its rack's direction, or by its seat's where that makes the cards larger", () => {
    let bySeat = 0;
    for (const watched of [false, true]) {
      for (const players of PLAYERS) {
        for (const [w, h] of GRID) {
          const layout = layoutFor(w, h, players, watched);
          const where = `${players} players${watched ? " watched" : ""}, ${w} by ${h}`;
          if (!watched) {
            expect(layout.played[0].rotation, `${where}: yours`).toBe(0);
          }
          // One choice for the whole table, which is the racks' directions unless the seats' do better.
          const byRack = layout.played.every((card, step) => card.rotation === frameRotation(layout.racks[step]?.angle ?? layout.angles[step]));
          const byWay = layout.played.every((card, step) => card.rotation === frameRotation(layout.angles[step]));
          expect(byRack || byWay, `${where}: ${layout.played.map((card) => card.rotation)}`).toBe(true);
          bySeat += byRack ? 0 : 1;
        }
      }
    }
    // The racks' directions are the rule: the seats' are not the way most tables are drawn.
    expect(bySeat).toBeLessThan((GRID.length * PLAYERS.length * 2) / 4);
  });

  it("mirrors the played cards of seats that mirror each other, in place and in turn", () => {
    for (const watched of [false, true]) {
      for (const players of PLAYERS) {
        for (const [w, h] of GRID) {
          const layout = layoutFor(w, h, players, watched);
          const where = `${players} players${watched ? " watched" : ""}, ${w} by ${h}`;
          for (let step = 1; step < players - step; step++) {
            const [left, right] = [layout.played[step], layout.played[players - step]];
            expect(left.x + right.x, `${where}: cards ${step} and ${players - step}`).toBeCloseTo(2 * layout.table.cx, 6);
            expect(left.y, `${where}: cards ${step} and ${players - step}`).toBeCloseTo(right.y, 6);
            expect(Math.cos(((left.rotation + right.rotation) * Math.PI) / 180), `${where}: the turn of cards ${step} and ${players - step}`).toBeCloseTo(1, 6);
          }
        }
      }
    }
  });

  it("mirrors the marks of who led where the seats mirror each other", () => {
    let pairs = 0;
    for (const watched of [false, true]) {
      for (const players of PLAYERS) {
        for (const [w, h] of GRID) {
          const layout = layoutFor(w, h, players, watched);
          for (let step = 1; step < players - step; step++) {
            const across = players - step;
            const [one, other] = [layout.plates[step], layout.plates[across]];
            if (Math.abs(one.x + other.x + one.w - layout.w) > 1e-6 || Math.abs(one.y - other.y) > 1e-6) {
              continue;
            }
            pairs++;
            const where = `${players} players${watched ? " watched" : ""}, ${w} by ${h}, marks ${step} and ${across}`;
            expect(layout.marks[step].x + layout.marks[across].x, where).toBeCloseTo(2 * layout.table.cx, 4);
            expect(layout.marks[step].y, where).toBeCloseTo(layout.marks[across].y, 4);
          }
        }
      }
    }
    expect(pairs).toBeGreaterThan(GRID.length * 2);
  });

  it("has the trump's tray in the middle of the felt at every window and count, a frame larger than a played card, over no rack or plate", () => {
    for (const watched of [false, true]) {
      for (const players of PLAYERS) {
        for (const [w, h] of GRID) {
          const layout = layoutFor(w, h, players, watched);
          const where = `${players} players${watched ? " watched" : ""}, ${w} by ${h}`;
          expect(layout.trump.w, where).toBeGreaterThan(layout.played[0].w + 1);
          expect(layout.trump.h, where).toBeGreaterThan(layout.played[0].h + 1);
          expect(layout.trump.x + layout.trump.w / 2, where).toBeCloseTo(layout.table.cx, 6);
          expect(Math.abs(layout.trump.y + layout.trump.h / 2 - layout.table.cy), where).toBeLessThanOrEqual(layout.table.R / 3);
          layout.racks.forEach((rack, step) => rack !== null && expect(meet(cornersOf(layout.trump), rackShape(layout, step).whole), `${where}: rack ${step}`).toBe(false));
          layout.plates.forEach((plate, step) => expect(overlaps(layout.trump, plate), `${where}: plate ${step}`).toBe(false));
        }
      }
    }
  });

  it("has a rack for everyone but you, whose cards show past the plate on the table's side", () => {
    for (const watched of [false, true]) {
      for (const players of PLAYERS) {
        for (const [w, h] of GRID) {
          const layout = layoutFor(w, h, players, watched);
          layout.racks.forEach((rack, step) => {
            const where = `${players} players${watched ? " watched" : ""}, ${w} by ${h}, rack ${step}`;
            if (step === 0 && !watched) {
              expect(rack, where).toBeNull();
              return;
            }
            const plate = layout.plates[step];
            // It points from the middle of the table to the plate, and stands nearer the middle than the plate does.
            const away = Math.atan2(plate.y + plate.h / 2 - layout.table.cy, plate.x + plate.w / 2 - layout.table.cx);
            expect(Math.cos(rack!.angle - away), where).toBeCloseTo(1, 6);
            const { rail, whole } = rackShape(layout, step);
            const along = Array.from({ length: 41 }, (_, i) => ({ x: rail[0].x + ((rail[1].x - rail[0].x) * i) / 40, y: rail[0].y + ((rail[1].y - rail[0].y) * i) / 40 }));
            const clear = along.filter((point) => !overlaps({ ...point, w: 0, h: 0 }, plate));
            expect(clear.length / along.length, `${where}: how much of its rail shows`).toBeGreaterThanOrEqual(0.5);
            // What shows is inside the window, and no other plate or bid row lies over it.
            for (const corner of whole.filter((point) => !inside({ ...point, w: 0, h: 0 }, layout.w, layout.h))) {
              expect(corner, `${where}: a corner outside the window`).toBeNull();
            }
            layout.plates.forEach((other, at) => {
              if (at !== step) {
                expect(meet(whole, cornersOf(other)), `${where}: plate ${at}`).toBe(false);
              }
            });
          });
        }
      }
    }
  });

  it("stands the plates at the left and the right at one height, each as far from its side of the window as the other", () => {
    for (const watched of [false, true]) {
      for (const players of PLAYERS) {
        for (const [w, h] of GRID) {
          const layout = layoutFor(w, h, players, watched);
          const where = `${players} players${watched ? " watched" : ""}, ${w} by ${h}`;
          for (let step = 1; step < players - step; step++) {
            const left = layout.plates[step];
            const right = layout.plates[players - step];
            expect(Math.abs(left.y - right.y), `${where}: the height of plates ${step}`).toBeLessThanOrEqual(1);
            expect(Math.abs(left.x - (layout.w - right.x - right.w)), `${where}: the sides of plates ${step}`).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });

  it("grows the played cards with the wood, and a card held over a plate no further than the plates have room for", () => {
    const flat = layoutFor(800, 360, 4);
    const square = layoutFor(800, 600, 4);
    expect(flat.played[0].w).toBeGreaterThanOrEqual(36.5);
    expect(flat.played[0].w).toBeLessThanOrEqual(37);
    expect(square.played[0].w / flat.played[0].w).toBeCloseTo(square.table.R / flat.table.R, 1);
    expect(square.played[0].w).toBeGreaterThan(48);
    for (const players of PLAYERS) {
      for (const [w, h] of GRID) {
        const layout = layoutFor(w, h, players);
        const where = `${players} players, ${w} by ${h}`;
        expect(layout.played[0].w, where).toBeLessThanOrEqual(37 * 1.6 + 1e-6);
        layout.faces.slice(1).forEach((face, at) => {
          expect(face.w, where).toBeGreaterThanOrEqual(37 - 1e-6);
          expect(face.w, where).toBeLessThanOrEqual(37 * 1.25 + 1e-6);
          // Over its plate's picture, above and below which it hangs, and over no other plate or card held.
          expect(face.y + face.h, where).toBeGreaterThanOrEqual(layout.plates[at + 1].y + PLATE.h - 1e-6);
          layout.plates.forEach((plate, step) => step !== at + 1 && step > 0 && expect(overlaps(face, plate), `${where}: the card over plate ${at + 1} and plate ${step}`).toBe(false));
          layout.faces.slice(at + 2).forEach((other) => expect(overlaps(face, other), `${where}: two cards held`).toBe(false));
        });
      }
    }
  });

  it("draws the lead mark at its card, past it or beside it, over no card, plate or word", () => {
    for (const players of PLAYERS) {
      for (const [w, h] of SIDEWAYS) {
        const layout = layoutFor(w, h, players);
        expect(layout.marks).toHaveLength(players);
        layout.marks.forEach((mark, step) => {
          const where = `${players} players, ${w} by ${h}, mark ${step}`;
          const middle = { x: layout.table.cx, y: layout.trump.y + layout.trump.h / 2 };
          const point = toWindow(layout, toTable(layout, { x: mark.x, y: mark.y }));
          expect(point.x, where).toBeCloseTo(mark.x, 6);
          // Turned as its card is, and yours not at all.
          expect(mark.rotation, where).toBe(layout.played[step].rotation);
          if (step === 0) {
            expect(mark.rotation, where).toBe(0);
          }
          // At its card: no further from it than a mark's own size or so.
          const away = distanceToShape(mark, cardCorners(layout.played[step]));
          expect(away, `${where}: away from its card`).toBeLessThanOrEqual(22);
          // Not on the trump, a card, or a plate.
          expect(Math.hypot(mark.x - middle.x, mark.y - middle.y), where).toBeGreaterThan(0);
          const [across, up] = [(MARK.w * tableScale(layout)) / 2, (MARK.h * tableScale(layout)) / 2];
          const [sin, cos] = [Math.sin((mark.rotation * Math.PI) / 180), Math.cos((mark.rotation * Math.PI) / 180)];
          const diamond = [
            [0, -up],
            [across, 0],
            [0, up],
            [-across, 0],
          ].map(([x, y]) => ({ x: mark.x + x * cos - y * sin, y: mark.y + x * sin + y * cos }));
          layout.played.forEach((card, at) => expect(meet(diamond, cardCorners(card)), `${where}: card ${at}`).toBe(false));
          layout.plates.forEach((plate, at) => at > 0 && expect(meet(diamond, cornersOf(plate)), `${where}: plate ${at}`).toBe(false));
          expect(meet(diamond, cornersOf(layout.trump)), `${where}: the trump`).toBe(false);
        });
      }
    }
  });

  it("hangs the top player's bid beside their plate, and over no played card, where the window has the room", () => {
    for (const [players, top] of [
      [2, 1],
      [4, 2],
    ]) {
      const layout = layoutFor(800, 360, players);
      const at = layout.bubbles[top];
      const box = { x: at.x - BUBBLE.w / 2, y: at.y, w: BUBBLE.w, h: BUBBLE.h };
      for (const card of layout.played) {
        expect(meet(cornersOf(box), cardCorners(card)), `${players} players`).toBe(false);
      }
    }
  });

  it("hangs a bid's pill beside its plate, and not under it, where a turned card leaves that room, which its upright box would not", () => {
    const layout = layoutFor(888, 480, 3);
    for (const step of [1, 2]) {
      const [plate, at] = [layout.plates[step], layout.bubbles[step]];
      const box = { x: at.x - BUBBLE.w / 2, y: at.y, w: BUBBLE.w, h: BUBBLE.h };
      expect(box.y + box.h / 2, `bubble ${step}`).toBeCloseTo(plate.y + plate.h / 2, 6);
      for (const card of layout.played) {
        expect(meet(cornersOf(box), cardCorners(card)), `bubble ${step}`).toBe(false);
      }
    }
  });

  it("hangs each bid's pill clear of the other plates' names and the pills of the others, inside the window", () => {
    for (const players of PLAYERS) {
      for (const [w, h] of SIDEWAYS) {
        const layout = layoutFor(w, h, players);
        layout.bubbles.forEach((at, step) => {
          const box = { x: at.x - BUBBLE.w / 2, y: at.y, w: BUBBLE.w, h: BUBBLE.h };
          const where = `${players} players, ${w} by ${h}, bubble ${step}`;
          expect(inside(box, layout.w, layout.h), `${where}: inside`).toBe(true);
          layout.plates.forEach((plate, other) => {
            if (other !== step && plate.w > 0) {
              expect(overlaps(box, plate), `${where}: plate ${other}`).toBe(false);
            }
          });
          for (const button of layout.buttons) {
            expect(overlaps(box, button), `${where}: a button`).toBe(false);
          }
          expect(overlaps(box, layout.chip), `${where}: the chip`).toBe(false);
        });
      }
    }
  });
});

describe("the panels", () => {
  const at = (w: number, h: number, players: number, wide = false) => starts(layoutFor(w, h, players, false, measuresOf(players, wide)));

  it("show all there is room for beside your hand: the run goes first, then the points, and then the panel", () => {
    for (const players of PLAYERS) {
      expect(at(754, 247, players), `${players} players, 754 by 247`).toEqual({ trick: "full", scores: "full" });
      for (const [w, h] of [
        [915, 412],
        [832, 384],
        [800, 360],
      ]) {
        expect(at(w, h, players), `${players} players, ${w} by ${h}`).toEqual({ trick: "brief", scores: "points" });
      }
      expect(at(720, 360, players), `${players} players, 720 by 360`).toEqual({ trick: "brief", scores: "names" });
      expect(at(667, 375, players), `${players} players, 667 by 375`).toEqual({ trick: null, scores: "names" });
      expect(at(640, 360, players), `${players} players, 640 by 360`).toEqual({ trick: null, scores: "names" });
    }
    // With the longest names.
    expect(at(754, 247, 4, true)).toEqual({ trick: "full", scores: "full" });
    expect(at(832, 384, 4, true)).toEqual({ trick: null, scores: "names" });
    expect(at(667, 375, 4, true)).toEqual({ trick: null, scores: null });
  });

  it("give up no column that there is room for", () => {
    for (const players of PLAYERS) {
      for (const [w, h] of SIDEWAYS) {
        const layout = layoutFor(w, h, players);
        const { scores } = layout.panels;
        const larger = scores.fits ? ({ full: [], points: ["full"], names: ["full", "points"] } as const)[scores.form] : (["full", "points", "names"] as const);
        const sizes = measuresOf(players).scores;
        for (const form of larger) {
          // With the row of tabs over it, against the hand, the bid row and the wood.
          const up = sizes[form].h + TAB.h + 1;
          const box = { x: layout.w - EDGE - sizes[form].w - GAP, y: layout.h - PANEL_FOOT - up - GAP, w: sizes[form].w + GAP, h: up + GAP };
          const fan = layout.hand!;
          const hand = { x: handPlacement(fan, 8, 0).x - fan.cw / 2, y: fan.top - fan.liftSel, w: 0, h: fan.ch };
          hand.w = layout.w - 2 * hand.x + 12;
          const wood = Math.hypot(Math.max(box.x - layout.table.cx, 0), Math.max(box.y - layout.table.cy, 0)) < layout.table.R + 2;
          const covered = wood || overlaps(box, layout.row!) || overlaps(box, hand);
          expect(covered, `${players} players, ${w} by ${h}: ${form} would cover something`).toBe(true);
        }
      }
    }
  });

  it.each(PLAYERS)("stand at the window's foot in its two corners, each with its tab over the corner, which does not move as it opens, with %i players", (players) => {
    for (const watched of [false, true]) {
      for (const wide of [false, true]) {
        for (const [w, h] of GRID) {
          const measures = measuresOf(players, wide);
          const layout = layoutFor(w, h, players, watched, measures);
          const where = `${players} players${wide ? ", wide" : ""}${watched ? ", watched" : ""}, ${w} by ${h}`;
          const { trick, scores } = layout.panels;
          expect([trick.box.w, trick.box.h], where).toEqual([measures.trick[trick.form].w, measures.trick[trick.form].h]);
          expect([scores.box.w, scores.box.h], where).toEqual([measures.scores[scores.form].w, measures.scores[scores.form].h]);
          expect(trick.box.x, where).toBe(EDGE);
          expect(scores.box.x + scores.box.w, where).toBeCloseTo(layout.w - EDGE, 6);
          for (const { box, tab } of [trick, scores]) {
            expect(box.y + box.h, where).toBeCloseTo(layout.h - PANEL_FOOT, 6);
            expect([tab.w, tab.h], where).toEqual([TAB.w, TAB.h]);
            expect(tab.y + tab.h, where).toBeLessThanOrEqual(box.y);
            expect(box.y - tab.y - tab.h, where).toBeLessThanOrEqual(2);
          }
          expect(trick.tab.x, where).toBe(EDGE);
          expect(scores.tab.x + TAB.w, where).toBeCloseTo(layout.w - EDGE, 6);
        }
      }
    }
  });

  it("have the columns' tab over the scores' far corner wherever a column is left out, and the whole panel inside the window", () => {
    for (const watched of [false, true]) {
      for (const wide of [false, true]) {
        for (const players of PLAYERS) {
          for (const [w, h] of GRID) {
            const layout = layoutFor(w, h, players, watched, measuresOf(players, wide));
            const where = `${players} players${wide ? ", wide" : ""}${watched ? ", watched" : ""}, ${w} by ${h}`;
            const { scores } = layout.panels;
            expect(scores.columns === null, where).toBe(scores.form === "full");
            expect(scores.whole.x + scores.whole.w, where).toBeCloseTo(scores.box.x + scores.box.w, 6);
            expect(scores.whole.y, where).toBeCloseTo(scores.box.y, 6);
            expect(inside(scores.whole, layout.w, layout.h), where).toBe(true);
            if (scores.columns !== null) {
              expect([scores.columns.x, scores.columns.y], where).toEqual([scores.box.x, scores.tab.y]);
              expect(overlaps(scores.columns, scores.tab, GAP), `${where}: the two tabs`).toBe(false);
              // The whole panel lies under both tabs and over neither.
              expect(overlaps(scores.columns, scores.whole), where).toBe(false);
            }
          }
        }
      }
    }
  });

  it("are the same for the same window, players and sizes", () => {
    for (const players of PLAYERS) {
      for (const wide of [false, true]) {
        expect(laidOut(800, 360, players, false, measuresOf(players, wide))).toEqual(laidOut(800, 360, players, false, measuresOf(players, wide)));
      }
    }
  });

  it.each([
    ["short names", false, false],
    ["long names", true, false],
    ["short names, watched", false, true],
    ["long names, watched", true, true],
  ])("lie over nothing where they are shown from the start, nor do their tabs, with %s: not the wood, a plate, a card, the row, the prompt or the control", (_, wide, watched) => {
    for (const players of PLAYERS) {
      for (const [w, h] of GRID) {
        const layout = layoutFor(w, h, players, watched, measuresOf(players, wide, 100));
        const where = `${players} players${wide ? ", wide" : ""}${watched ? ", watched" : ""}, ${w} by ${h}`;
        const found = panelBoxes(layout);
        for (const { name, box } of found) {
          expect(inside(box, layout.w, layout.h), `${where}: ${name} inside`).toBe(true);
          for (const { name: other, box: block } of boxes(layout)) {
            expect(overlaps(box, block), `${where}: ${name} and ${other}`).toBe(false);
          }
          for (const card of layout.played) {
            expect(meet(cornersOf(box), cardCorners(card)), `${where}: ${name} and a played card`).toBe(false);
          }
        }
        for (const panel of [layout.panels.trick, layout.panels.scores].filter(({ fits }) => fits)) {
          const { x, y, w: across, h: up } = panel.box;
          const nearest = Math.hypot(Math.max(x - layout.table.cx, 0, layout.table.cx - x - across), Math.max(y - layout.table.cy, 0, layout.table.cy - y - up));
          expect(nearest, `${where}: a panel and the wood`).toBeGreaterThanOrEqual(layout.table.R);
        }
        // The panel at the left and the one at the right do not meet.
        for (const one of found.filter(({ name }) => name.startsWith("the trick"))) {
          for (const other of found.filter(({ name }) => !name.startsWith("the trick"))) {
            expect(overlaps(one.box, other.box), `${where}: ${one.name} and ${other.name}`).toBe(false);
          }
        }
      }
    }
  });
});

describe("the control", () => {
  it("stands after the three buttons, with its words only where a notice has the room between it and the round chip", () => {
    for (const players of PLAYERS) {
      for (const [w, h] of GRID) {
        const layout = layoutFor(w, h, players, false, measuresOf(players, false, 100));
        const where = `${players} players, ${w} by ${h}`;
        const control = layout.control!;
        expect(control.x, where).toBe(layout.buttons[2].x + BUTTON + 5);
        expect([control.y, control.h], where).toEqual([EDGE, BUTTON]);
        expect([BUTTON, 100], where).toContain(control.w);
        if (control.w === 100) {
          expect(layout.w / 2 - (control.x + control.w + CORNER_AIR), where).toBeGreaterThanOrEqual(120);
        }
        expect(layoutFor(w, h, players).control, where).toBeNull();
      }
    }
    expect(layoutFor(754, 247, 4, false, measuresOf(4, false, 100)).control!.w).toBe(100);
    expect(layoutFor(640, 360, 4, false, measuresOf(4, false, 100)).control!.w).toBe(BUTTON);
  });

  it("gives its words up before they cost the played cards their size", () => {
    const least = (players: number) => (players <= 4 ? 36.5 : 36.5 * 0.95);
    for (const [w, players, wide, words] of [
      [718, 6, true, 90],
      [738, 3, true, 100],
      [712, 3, false, 80],
    ] as const) {
      const layout = layoutFor(w, 360, players, false, measuresOf(players, wide, words));
      expect(layout.control!.w, `${players} players, ${w} by 360`).toBe(BUTTON);
      expect(layout.played[0].w, `${players} players, ${w} by 360`).toBeGreaterThanOrEqual(least(players));
    }
    for (const players of PLAYERS) {
      for (const [w, h] of GRID) {
        expect(layoutFor(w, h, players, false, measuresOf(players, false, 100)).played[0].w, `${players} players, ${w} by ${h}`).toBeGreaterThanOrEqual(least(players));
      }
    }
  });
});

describe("a squarer window", () => {
  it("grows the table until the plates reach the window's sides, and then shows more of the hand", () => {
    const flat = layoutFor(800, 360, 4);
    const square = layoutFor(800, 500, 4);
    const tall = layoutFor(600, 590, 4);
    // 800 by 500 is 640 by 400 in units; 600 by 590 is 640 by 629.
    expect(square.table.R).toBeGreaterThan(flat.table.R);
    expect(tall.table.R).toBeGreaterThan(square.table.R);
    for (const layout of [square, tall]) {
      const sides = layout.plates.slice(1);
      expect(Math.min(...sides.map((plate) => plate.x))).toBeGreaterThanOrEqual(0);
      expect(Math.max(...sides.map((plate) => plate.x + plate.w))).toBeLessThanOrEqual(layout.w);
    }
    // More of the hand: its top is higher over the window's foot.
    const share = (layout: PhoneLayout, count: number) => {
      const fan = layout.hand!;
      const place = handPlacement(fan, count, 0);
      const top = place.y - fan.ch / 2;
      return (layout.plates[0].y - top) / fan.ch;
    };
    expect(share(square, 3)).toBeGreaterThanOrEqual(share(flat, 3) - 1e-6);
    expect(share(tall, 3)).toBeGreaterThan(share(flat, 3));
    // Nothing is stretched: the cards and the plates keep their sizes.
    expect(tall.hand!.cw).toBe(flat.hand!.cw);
    expect(tall.plates[1].w).toBe(flat.plates[1].w);
    // And no large empty band between the table and the hand.
    for (const layout of [flat, square, tall]) {
      expect(layout.hand!.top - (layout.table.cy + layout.table.R), "the band between the wood and the hand").toBeLessThanOrEqual(30);
    }
  });

  it("is laid out for every window of the grid, in a few milliseconds each", () => {
    const start = performance.now();
    let laid = 0;
    for (const [w, h] of GRID) {
      for (const players of [2, 4, 6]) {
        laidOut(w, h, players);
        laid++;
      }
    }
    expect((performance.now() - start) / laid).toBeLessThan(40);
  });
});

describe("a game watched, with no seat of your own", () => {
  it("has no hand, bid row or prompt, a plate at the bottom, and the table taking the height", () => {
    for (const players of PLAYERS) {
      for (const [w, h] of GRID) {
        const layout = layoutFor(w, h, players, true);
        const where = `${players} players, ${w} by ${h}`;
        expect(layout.hand, where).toBeNull();
        expect(layout.row, where).toBeNull();
        expect(layout.prompt, where).toBeNull();
        expect(layout.plates[0].kind, where).toBe("plate");
        expect([layout.plates[0].w, layout.plates[0].h], where).toEqual([PLATE.w, PLATE.h]);
        expect(layout.table.cy, where).toBeCloseTo(layout.h / 2, 6);
        const watched = layout.table.R;
        const played = layoutFor(w, h, players, false).table.R;
        expect(watched, where).toBeGreaterThanOrEqual(played - 1e-6);
        for (const plate of layout.plates) {
          expect(inside(plate, layout.w, layout.h), `${where}: plate inside`).toBe(true);
        }
      }
    }
  });
});

describe("the Forehead notice on the phone's table", () => {
  // Its height as the browser sets it: the title and the sentence in two lines, 100 units with the air round them, and OK,
  // 44 of the screen's pixels. And a little more, for a font that sets them taller.
  const sizesAt = (scale: number): Size[] => [0, 8].map((more) => ({ w: FOREHEAD_NOTICE_WIDTH, h: Math.ceil(100 + 44 / scale) + more }));

  it("is inside the window and covers no plate, card, button or panel's tab, for every window and 2 to 6 players", () => {
    for (const wide of [false, true]) {
      for (const players of PLAYERS) {
        for (const [w, h] of GRID) {
          const layout = layoutFor(w, h, players, false, measuresOf(players, wide, 100));
          for (const size of sizesAt(phoneScale(w, h))) {
            const where = `${players} players${wide ? ", wide" : ""}, ${w} by ${h}, ${size.h} high`;
            const box = noticeBox(layout, size);
            expect([box.w, box.h], where).toEqual([size.w, size.h]);
            expect(inside(box, layout.w, layout.h, EDGE), `${where}: inside the window`).toBe(true);
            for (const { name, box: other } of [...boxes(layout), ...panelBoxes(layout)]) {
              // The bid row and its prompt are not shown while the notice is.
              if (name !== "row" && name !== "prompt") {
                expect(overlaps(box, other), `${where}: notice and ${name}`).toBe(false);
              }
            }
            layout.faces.forEach((face, step) => step > 0 && face.w > 0 && expect(overlaps(box, face), `${where}: face ${step}`).toBe(false));
            // Your own card, which shows above your plate.
            const mine = handPlacement(layout.hand!, 1, 0);
            const card = { x: mine.x - layout.hand!.cw / 2, y: mine.y - layout.hand!.ch / 2, w: layout.hand!.cw, h: layout.hand!.ch };
            expect(overlaps(box, card), `${where}: your card`).toBe(false);
          }
        }
      }
    }
  }, 60_000);
});

describe("what the Forehead notice keeps clear of", () => {
  // A table where the notice stands in the middle, and a thing put over that place: the notice must move off it.
  const layout = layoutFor(832, 384, 4);
  const size = { w: FOREHEAD_NOTICE_WIDTH, h: 134 };
  const home = noticeBox(layout, size);
  const over: Box = { x: home.x + home.w / 2 - 20, y: home.y + home.h / 2 - 15, w: 40, h: 30 };

  const things: [string, PhoneLayout][] = [
    ["a button", { ...layout, buttons: [over] }],
    ["the round chip", { ...layout, chip: over }],
    ["the control", { ...layout, control: over }],
    ["a panel's tab", { ...layout, panels: { ...layout.panels, trick: { ...layout.panels.trick, tab: over } } }],
    ["the scores' tab", { ...layout, panels: { ...layout.panels, scores: { ...layout.panels.scores, tab: over } } }],
    ["the trick panel", { ...layout, panels: { ...layout.panels, trick: { ...layout.panels.trick, fits: true, box: over } } }],
    ["the scores", { ...layout, panels: { ...layout.panels, scores: { ...layout.panels.scores, fits: true, box: over } } }],
    ["the columns' tab", { ...layout, panels: { ...layout.panels, scores: { ...layout.panels.scores, fits: true, columns: over } } }],
    ["a plate", { ...layout, plates: [layout.plates[0], { ...layout.plates[1], ...over }, ...layout.plates.slice(2)] }],
    ["a card held up", { ...layout, faces: [layout.faces[0], over, ...layout.faces.slice(2)] }],
  ];

  it("is in the middle of the felt where nothing is in the way", () => {
    expect(Math.abs(home.x + home.w / 2 - layout.table.cx)).toBeLessThanOrEqual(2);
    expect(Math.abs(home.y + home.h / 2 - layout.table.cy)).toBeLessThanOrEqual(2);
  });

  it.each(things)("moves off %s", (_name, changed) => {
    const box = noticeBox(changed, size);
    expect(overlaps(box, over)).toBe(false);
    expect(inside(box, changed.w, changed.h, EDGE)).toBe(true);
  });

  it("moves off your own card", () => {
    const fan = layout.hand!;
    const place = handPlacement(fan, 1, 0);
    // The fan is moved so that its one card lies over the middle of the notice.
    const moved = { ...layout, hand: { ...fan, cx: fan.cx + (home.x + home.w / 2 - place.x), top: fan.top + (home.y + home.h / 2 - place.y) } };
    const card = handPlacement(moved.hand, 1, 0);
    const box = noticeBox(moved, size);
    expect(overlaps(box, { x: card.x - fan.cw / 2, y: card.y - fan.ch / 2, w: fan.cw, h: fan.ch })).toBe(false);
  });

  it("stays inside the window, over the least it can, where nothing is clear", () => {
    // Everything above the window's foot is covered.
    const blocked = { ...layout, chip: { x: 0, y: 0, w: layout.w, h: layout.h - 60 } };
    const box = noticeBox(blocked, size);
    expect(inside(box, blocked.w, blocked.h, EDGE)).toBe(true);
    expect(box.y).toBeGreaterThan(layout.h / 2);
  });
});

describe("the window's own units and the table's", () => {
  it("turn into each other", () => {
    const layout = layoutFor(800, 360, 4);
    for (const point of [
      { x: 768, y: 512 },
      { x: 300, y: 200 },
      { x: 1400, y: 900 },
    ]) {
      const back = toTable(layout, toWindow(layout, point));
      expect(back.x).toBeCloseTo(point.x, 6);
      expect(back.y).toBeCloseTo(point.y, 6);
    }
    // The middle of the table is the middle of the wood.
    const middle = toWindow(layout, { x: 768, y: 512 });
    expect(middle.x).toBeCloseTo(layout.table.cx, 6);
    expect(middle.y).toBeCloseTo(layout.table.cy, 6);
  });
});
