import { describe, expect, it } from "vitest";
import { DESIGN, SCALE_FLOOR, layoutChoiceFor } from "../../src/table/layoutChoice";
import {
  BOX,
  BUBBLE,
  GAP,
  MARK,
  MINE,
  PLATE,
  PROMPT,
  ROW,
  TAB,
  handPlacement,
  inside,
  layoutPhone,
  opened,
  overlaps,
  phoneScale,
  toTable,
  toWindow,
  type Box,
  type PhoneLayout,
  type PhoneMeasures,
} from "../../src/table/geometry/phone";

// The panels' sizes as the browser measured them with the names of the look fixtures, in English: the trick's details, and
// the scores for this many players, a row of 15 under a heading and the panel's padding. The narrow and the wide are what a
// short and a long name make them, and the round chip's widths are the English one and the Romanian one.
const trick = { w: 192, h: 91 };
const scoresOf = (players: number, w = 185) => ({ w, h: 3 + 4 + 15 + 15 * players });
const measuresOf = (players: number, wide = false, control: number | null = null): PhoneMeasures => ({
  chip: { w: wide ? 153 : 140, h: 43 },
  scores: wide ? scoresOf(players, 262) : scoresOf(players),
  trick: wide ? { w: 262, h: 91 } : trick,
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

// Every window the phone's table is drawn in, on a grid, with the windows the brief names.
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

// A played card's box, with its tilt: the box it fills, which is what the browser measures. A card is placed by its centre.
function turned(card: { x: number; y: number; w: number; h: number; rot: number }): Box {
  const radians = (card.rot * Math.PI) / 180;
  const w = Math.abs(card.w * Math.cos(radians)) + Math.abs(card.h * Math.sin(radians));
  const h = Math.abs(card.w * Math.sin(radians)) + Math.abs(card.h * Math.cos(radians));
  return { x: card.x - w / 2, y: card.y - h / 2, w, h };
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
            expect(inside(turned(card), layout.w, layout.h), `${where}: played card inside`).toBe(true);
          }
          expect(inside(layout.trump, layout.w, layout.h), `${where}: trump inside`).toBe(true);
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

  it("puts the bid row over the hand, 46 to 48 high, clear of the plates, the prompt and the control", () => {
    for (const players of PLAYERS) {
      for (const [w, h] of GRID) {
        const layout = layoutFor(w, h, players, false, measuresOf(players, false, 100));
        const row = layout.row!;
        const where = `${players} players, ${w} by ${h}`;
        expect(row.h, where).toBeGreaterThanOrEqual(46);
        expect(row.h, where).toBeLessThanOrEqual(48);
        expect(row.w, where).toBeLessThanOrEqual(ROW.w);
        expect(inside(row, layout.w, layout.h), `${where}: row inside`).toBe(true);
        expect(row.y + row.h, where).toBeLessThanOrEqual(layout.hand!.top - 2 + 1e-6);
        for (const { name, box } of boxes(layout)) {
          // Your plate lies over your hand, and the prompt stands where the row does while the other is not shown.
          if (name === "row" || name === "plate 0" || name === "prompt") {
            continue;
          }
          expect(overlaps(row, box), `${where}: row and ${name}`).toBe(false);
        }
        for (const panel of ["trick", "scores"] as const) {
          if (layout.panels[panel].fits) {
            expect(overlaps(row, layout.panels[panel].box), `${where}: row and the ${panel}`).toBe(false);
          }
        }
        const prompt = layout.prompt!;
        expect(prompt.w).toBeLessThanOrEqual(PROMPT.w);
        // The prompt stands just above the hand, over the card that is lifted, in the room the row has while bidding.
        expect(prompt.y + prompt.h, where).toBeLessThanOrEqual(layout.hand!.top - layout.hand!.liftSel + 1e-6);
      }
    }
  });

  it("makes the played cards 37 by 54 at least where the window is 360 high, tilted a little, clear of each other, the trump and the plates", () => {
    for (const players of PLAYERS) {
      for (const [w, h] of GRID) {
        const layout = layoutFor(w, h, players);
        const where = `${players} players, ${w} by ${h}`;
        expect(layout.played).toHaveLength(players);
        for (const card of layout.played) {
          expect(Math.abs(card.rot), where).toBeLessThanOrEqual(6);
          expect(card.w, where).toBeGreaterThanOrEqual(36.9);
          expect(card.h / card.w, where).toBeCloseTo(54 / 37, 1);
        }
        const wood = layout.table;
        layout.played.forEach((card, index) => {
          const box = turned(card);
          expect(overlaps(box, layout.trump), `${where}: card ${index} and the trump`).toBe(false);
          layout.played.forEach((other, at) => {
            if (at > index) {
              expect(overlaps(box, turned(other)), `${where}: cards ${index} and ${at}`).toBe(false);
            }
          });
          layout.plates.forEach((plate, step) => {
            if (step > 0) {
              expect(overlaps(box, plate), `${where}: card ${index} and plate ${step}`).toBe(false);
            }
          });
          // On the felt.
          const middle = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
          expect(Math.hypot(middle.x - wood.cx, middle.y - wood.cy), `${where}: card ${index} on the wood`).toBeLessThan(wood.R);
        });
        if (layout.prompt !== null) {
          for (const card of layout.played) {
            expect(overlaps(turned(card), layout.prompt), `${where}: a card and the prompt`).toBe(false);
          }
        }
      }
    }
  });

  it("puts the trump bare in the middle of the felt, as large as a played card, and the words where there is none", () => {
    for (const players of PLAYERS) {
      for (const [w, h] of GRID) {
        const layout = layoutFor(w, h, players);
        const where = `${players} players, ${w} by ${h}`;
        expect(layout.trump.w, where).toBeGreaterThanOrEqual(layout.played[0].w - 1e-6);
        expect(layout.trump.h, where).toBeGreaterThanOrEqual(layout.played[0].h - 1e-6);
        expect(layout.trump.x + layout.trump.w / 2, where).toBeCloseTo(layout.table.cx, 6);
        expect(layout.words.w, where).toBeGreaterThanOrEqual(60);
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
            // An open panel is worth a row of three plates a little off the middle, between the buttons and the wider chip.
            const slack = opened(layout).trick || opened(layout).scores ? 50 : 1;
            expect(Math.abs(left.x - (layout.w - right.x - right.w)), `${where}: the sides of plates ${step}`).toBeLessThanOrEqual(slack);
          }
        }
      }
    }
  });

  it("grows the played cards with the wood, and a card held over a plate no further than the plates have room for", () => {
    const flat = layoutFor(800, 360, 4);
    const square = layoutFor(800, 600, 4);
    expect(flat.played[0].w).toBeCloseTo(37, 6);
    expect(square.played[0].w / flat.played[0].w).toBeCloseTo(square.table.R / flat.table.R, 1);
    expect(square.played[0].w).toBeGreaterThan(48);
    for (const players of PLAYERS) {
      for (const [w, h] of GRID) {
        const layout = layoutFor(w, h, players);
        const where = `${players} players, ${w} by ${h}`;
        expect(layout.played[0].w, where).toBeLessThanOrEqual(37 * 1.6 + 1e-6);
        expect(layout.face.w, where).toBeGreaterThanOrEqual(37 - 1e-6);
        expect(layout.face.w, where).toBeLessThanOrEqual(37 * 1.25 + 1e-6);
        expect(layout.overhang, where).toBeCloseTo((layout.face.h - PLATE.h) / 2, 6);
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
          const half = (MARK * layout.table.R) / BOX;
          const point = toWindow(layout, toTable(layout, { x: mark.x, y: mark.y }));
          expect(point.x, where).toBeCloseTo(mark.x, 6);
          // At its card: no further from it than a mark's own size or so.
          const own = turned(layout.played[step]);
          const away = Math.hypot(Math.max(own.x - mark.x, 0, mark.x - own.x - own.w), Math.max(own.y - mark.y, 0, mark.y - own.y - own.h));
          expect(away, `${where}: away from its card`).toBeLessThanOrEqual(22);
          // Not on the trump, another player's card, or a plate.
          expect(Math.hypot(mark.x - middle.x, mark.y - middle.y), where).toBeGreaterThan(0);
          layout.played.forEach((card, at) => {
            if (at !== step) {
              expect(overlaps({ x: mark.x - half, y: mark.y - half, w: 2 * half, h: 2 * half }, turned(card)), `${where}: another card`).toBe(false);
            }
          });
          layout.plates.forEach((plate, at) => {
            if (at > 0) {
              expect(overlaps({ x: mark.x - half, y: mark.y - half, w: 2 * half, h: 2 * half }, plate), `${where}: plate ${at}`).toBe(false);
            }
          });
          expect(overlaps({ x: mark.x - half, y: mark.y - half, w: 2 * half, h: 2 * half }, layout.trump), `${where}: the trump`).toBe(false);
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
        expect(overlaps(box, turned(card)), `${players} players`).toBe(false);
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
  const open = (w: number, h: number, players: number, wide = false) => opened(layoutFor(w, h, players, false, measuresOf(players, wide)));

  it("both open where each covers nothing, in 2 to 6 players with short names, at the windows the brief names", () => {
    for (const players of PLAYERS) {
      for (const [w, h] of [
        [800, 360],
        [844, 390],
        [915, 412],
        [832, 384],
        [740, 360],
        [754, 247],
      ]) {
        expect(open(w, h, players), `${players} players, ${w} by ${h}`).toEqual({ trick: true, scores: true });
      }
    }
  });

  it("open neither in the windows too narrow for them, with the names that make them widest", () => {
    for (const players of [4, 5, 6]) {
      for (const [w, h] of [
        [720, 360],
        [667, 375],
        [640, 360],
      ]) {
        expect(open(w, h, players), `${players} players, ${w} by ${h}`).toEqual({ trick: false, scores: false });
      }
    }
  });

  it("stand level with each other where both are open", () => {
    for (const players of PLAYERS) {
      for (const [w, h] of SIDEWAYS) {
        const layout = layoutFor(w, h, players);
        if (layout.panels.trick.fits && layout.panels.scores.fits) {
          expect(layout.panels.trick.box.y, `${players} players, ${w} by ${h}`).toBeCloseTo(layout.panels.scores.box.y, 6);
        }
      }
    }
  });

  it("open the scores alone, then the trick alone, then neither, as the room goes", () => {
    const layout = layoutFor(800, 360, 4);
    const both = { ...layout, panels: { trick: { ...layout.panels.trick, fits: true }, scores: { ...layout.panels.scores, fits: true } } };
    expect(opened(both)).toEqual({ trick: true, scores: true });
    expect(opened({ ...both, panels: { ...both.panels, trick: { ...both.panels.trick, fits: false } } })).toEqual({ trick: false, scores: true });
    expect(opened({ ...both, panels: { ...both.panels, scores: { ...both.panels.scores, fits: false } } })).toEqual({ trick: true, scores: false });
    expect(opened({ ...both, panels: { trick: { ...both.panels.trick, fits: false }, scores: { ...both.panels.scores, fits: false } } })).toEqual({ trick: false, scores: false });
  });

  it("open as the window and the panels' sizes say, and never as the moment does: the same inputs give the same layout", () => {
    for (const players of PLAYERS) {
      for (const wide of [false, true]) {
        const first = laidOut(800, 360, players, false, measuresOf(players, wide));
        const again = laidOut(800, 360, players, false, measuresOf(players, wide));
        expect(again).toEqual(first);
      }
    }
  });

  it.each([
    ["short names", false, false],
    ["long names", true, false],
    ["short names, watched", false, true],
    ["long names, watched", true, true],
  ])("lie over nothing where they are shown from the start, with %s: not the wood, a plate, a card, the row, the prompt or the control", (_, wide, watched) => {
    for (const players of PLAYERS) {
      for (const [w, h] of GRID) {
        const layout = layoutFor(w, h, players, watched, measuresOf(players, wide, 100));
        const where = `${players} players${wide ? ", wide" : ""}${watched ? ", watched" : ""}, ${w} by ${h}`;
        for (const name of ["trick", "scores"] as const) {
          const place = layout.panels[name];
          const box = place.box;
          expect(inside(box, layout.w, layout.h), `${where}: the ${name} inside`).toBe(true);
          expect(box.w).toBeCloseTo(name === "trick" ? measuresOf(players, wide).trick.w : measuresOf(players, wide).scores.w, 6);
          expect(inside(place.tab, layout.w, layout.h), `${where}: the ${name}'s tab inside`).toBe(true);
          expect([place.tab.w, place.tab.h]).toEqual([TAB.w, TAB.h]);
          if (!place.fits) {
            continue;
          }
          const wood = { x: layout.table.cx - layout.table.R, y: layout.table.cy - layout.table.R, w: 2 * layout.table.R, h: 2 * layout.table.R };
          const nearest = Math.hypot(
            Math.max(box.x - layout.table.cx, 0, layout.table.cx - (box.x + box.w)),
            Math.max(box.y - layout.table.cy, 0, layout.table.cy - (box.y + box.h)),
          );
          expect(nearest, `${where}: the ${name} and the wood`).toBeGreaterThanOrEqual(layout.table.R);
          expect(wood.w).toBeGreaterThan(0);
          for (const { name: other, box: block } of boxes(layout)) {
            if (other === "plate 0" && !watched) {
              continue;
            }
            expect(overlaps(box, block), `${where}: the ${name} and ${other}`).toBe(false);
          }
          for (const card of layout.played) {
            expect(overlaps(box, turned(card)), `${where}: the ${name} and a played card`).toBe(false);
          }
        }
        // Two panels that both lie where they are shown do not meet.
        if (layout.panels.trick.fits && layout.panels.scores.fits) {
          expect(overlaps(layout.panels.trick.box, layout.panels.scores.box), where).toBe(false);
        }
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
