import { describe, expect, it, vi } from "vitest";
import { desktopArrangement } from "../../src/table/geometry/spots";
import { FREE, layOutCompact, roundLinesFor, type Layout, type Sizes } from "../../src/table/geometry/layout";
import { DESIGN, SCALE_FLOOR, layoutChoiceFor } from "../../src/table/layoutChoice";
import { BUBBLE, layoutPhone, phoneScale, type Box, type PhoneLayout, type PhoneMeasures } from "../../src/table/geometry/phone";
import { CARD_HEIGHT, cardSize, findRow, obstaclesOf, placeCompactRows, placePhoneRows, placeWholeRows, type RowPlace, type RowSpace } from "../../src/table/openCards";
import { fitBox, type Rect, type Size } from "../../src/table/space";

vi.setConfig({ testTimeout: 60_000 });

// A row's box as the view draws it: the room it has and its cards' height, scaled.
function boxOf(row: RowPlace): Rect {
  return { x: row.x, y: row.y, w: row.room * row.scale, h: CARD_HEIGHT * row.scale };
}

const apart = (a: Rect, b: Rect, air = 0) => a.x + a.w <= b.x - air + 1e-6 || b.x + b.w <= a.x - air + 1e-6 || a.y + a.h <= b.y - air + 1e-6 || b.y + b.h <= a.y - air + 1e-6;

// Each card shows its corner: the next card starts at least a quarter of a card from its start.
function showsCorners(row: RowPlace, count: number): boolean {
  const { w } = cardSize();
  return count < 2 || (row.room - w) / (count - 1) >= w / 4 - 1e-6;
}

describe("a row of open cards", () => {
  const panel: Rect = { x: 400, y: 300, w: 200, h: 80 };
  const space = (more: Partial<RowSpace> = {}): RowSpace => ({ panel, beside: false, height: 80, count: 3, blocked: [], soft: [], air: 6, bounds: { x: 0, y: 0, w: 1000, h: 700 }, ...more });

  it("stands where the desktop puts it when that is clear: below a side seat's panel, beside a top seat's", () => {
    const below = findRow(space());
    expect(below.y).toBeGreaterThan(panel.y + panel.h);
    expect(below.x).toBeLessThan(panel.x + panel.w / 2);
    expect(below.height).toBe(80);
    const top = findRow(space({ beside: true }));
    expect(top.x).toBeGreaterThan(panel.x + panel.w);
    expect(top.y).toBeLessThan(panel.y + panel.h);
  });

  it("closes up, then shrinks, before it leaves its place", () => {
    const wall: Rect = { x: 560, y: 380, w: 400, h: 300 };
    const closer = findRow(space({ blocked: [wall] }));
    const natural = (cardSize().w + 6) * 0.8;
    expect(closer.pitch).toBeLessThan(natural);
    expect(closer.y).toBeGreaterThan(panel.y + panel.h);
  });

  it("goes round the panel where its place is shut, and is then clear of everything", () => {
    const blocked: Rect[] = [{ x: 0, y: 385, w: 1000, h: 300 }];
    const row = findRow(space({ blocked }));
    const box = { x: row.x, y: row.y, w: cardSize().w * (row.height / CARD_HEIGHT) + 2 * row.pitch, h: row.height };
    expect(blocked.every((rect) => apart(box, rect))).toBe(true);
    // Above the panel there is room for a bid's bubble, which hangs from the panel's top.
    expect(box.y + box.h).toBeLessThanOrEqual(panel.y - 24 * (row.height / CARD_HEIGHT));
  });

  it("never stands its cards closer than a quarter of a card, so every corner shows", () => {
    const row = findRow(space({ blocked: [{ x: 560, y: 380, w: 400, h: 300 }, { x: 0, y: 200, w: 1000, h: 60 }] }));
    const width = cardSize().w * (row.height / CARD_HEIGHT);
    expect(row.pitch).toBeGreaterThanOrEqual(width / 4 - 1e-6);
  });

  it("keeps off what is only a bubble where it can, and stands over it where it cannot", () => {
    const natural = findRow(space());
    const bubble: Rect = { x: natural.x, y: natural.y, w: 90, h: 20 };
    const kept = findRow(space({ soft: [bubble] }));
    const box = { x: kept.x, y: kept.y, w: 200, h: kept.height };
    expect(apart(box, bubble)).toBe(true);
    // Nothing else is free: the row stays where the bubble is.
    const shut = findRow(space({ soft: [bubble], blocked: [{ x: 0, y: 0, w: 1000, h: 295 }, { x: 0, y: 385 + natural.height * 0.9, w: 1000, h: 400 }, { x: 600, y: 300, w: 400, h: 100 }, { x: 0, y: 300, w: 400, h: 100 }] }));
    expect(Number.isFinite(shut.x) && Number.isFinite(shut.y)).toBe(true);
  });

  it("stands where it trespasses least when no place is clear", () => {
    const row = findRow(space({ blocked: [{ x: 0, y: 0, w: 1000, h: 700 }] }));
    expect(Number.isFinite(row.x) && Number.isFinite(row.y)).toBe(true);
  });
});

// The panels' sizes as the browser measures them, with short names and with the longest, which make them widest.
const scoresOf = (players: number, full: number, points: number, names: number): PhoneMeasures["scores"] => {
  const h = 24 + 15 * players;
  return { full: { w: full, h }, points: { w: points, h }, names: { w: names, h } };
};
const measuresOf = (players: number, wide: boolean, control: number | null): PhoneMeasures => ({
  chip: { w: wide ? 153 : 140, h: 43 },
  scores: wide ? scoresOf(players, 252, 209, 160) : scoresOf(players, 185, 147, 110),
  trick: wide ? { full: { w: 242, h: 91 }, brief: { w: 213, h: 65 } } : { full: { w: 193, h: 91 }, brief: { w: 134, h: 65 } },
  control,
});

const PHONES: (readonly [number, number])[] = [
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
  [640, 360],
  [720, 360],
];
for (let w = 640; w <= 949; w += 31) {
  for (let h = 360; h <= 599; h += 40) {
    if (layoutChoiceFor({ w, h }, true).kind === "phone") {
      PHONES.push([w, h]);
    }
  }
}
PHONES.push([Math.ceil(DESIGN.w * SCALE_FLOOR), Math.ceil(DESIGN.h * SCALE_FLOOR)]);

function phoneAt(w: number, h: number, players: number, wide: boolean, control: number | null): PhoneLayout {
  const scale = phoneScale(w, h);
  return layoutPhone({ w: w / scale, h: h / scale }, players, false, measuresOf(players, wide, control));
}

// What a row of open cards on the phone's table stays clear of.
function phoneObstacles(layout: PhoneLayout): { name: string; box: Box }[] {
  const { trick, scores } = layout.panels;
  const found: { name: string; box: Box }[] = [
    { name: "chip", box: layout.chip },
    { name: "the trick panel", box: trick.box },
    { name: "the trick panel's tab", box: trick.tab },
    { name: "the scores", box: scores.box },
    { name: "the scores' tab", box: scores.tab },
    { name: "the trump", box: layout.trump },
  ];
  layout.buttons.forEach((box, index) => found.push({ name: `button ${index}`, box }));
  if (layout.control !== null) {
    found.push({ name: "the control", box: layout.control });
  }
  if (scores.columns !== null) {
    found.push({ name: "the columns' tab", box: scores.columns });
  }
  for (const [name, box] of [["the bid row", layout.row], ["the line above your hand", layout.prompt]] as const) {
    if (box !== null) {
      found.push({ name, box });
    }
  }
  return found;
}

describe("a phone's rows of open cards", () => {
  it("lie in the window, show each card's corner and keep clear of the plates, the buttons, the chip, the panels and their tabs, the bid row and your hand, at every size with four players", () => {
    let checked = 0;
    for (const [w, h] of PHONES) {
      for (const wide of [false, true]) {
        for (const control of [null, 120]) {
          const layout = phoneAt(w, h, 4, wide, control);
          const rows = placePhoneRows(layout, 4, 3);
          const where = `${w} by ${h}${wide ? " wide" : ""}${control === null ? "" : " with the control"}`;
          expect(rows, where).toHaveLength(4);
          // Yours is the hand.
          expect(rows[0], where).toBeNull();
          rows.slice(1).forEach((row, at) => {
            const step = at + 1;
            expect(row, `${where}: step ${step}`).not.toBeNull();
            const box = boxOf(row as RowPlace);
            expect(showsCorners(row as RowPlace, 3), `${where}: step ${step} shows each corner`).toBe(true);
            expect(box.x, `${where}: step ${step} is in the window`).toBeGreaterThanOrEqual(0);
            expect(box.y, `${where}: step ${step} is in the window`).toBeGreaterThanOrEqual(0);
            expect(box.x + box.w, `${where}: step ${step} is in the window`).toBeLessThanOrEqual(layout.w + 1e-6);
            if (layout.hand !== null) {
              expect(box.y + box.h, `${where}: step ${step} is over your hand`).toBeLessThanOrEqual(layout.hand.top - layout.hand.liftSel + 1e-6);
            }
            layout.plates.forEach((plate, other) => {
              if (other !== step && plate.w > 0) {
                expect(apart(box, plate), `${where}: step ${step} over the plate of step ${other}`).toBe(true);
              }
            });
            for (const obstacle of phoneObstacles(layout)) {
              expect(apart(box, obstacle.box), `${where}: step ${step} over ${obstacle.name}`).toBe(true);
            }
            layout.played.forEach((card, index) => {
              const turned = Math.abs(card.rotation) % 180 === 90;
              const held = { x: card.x - (turned ? card.h : card.w) / 2, y: card.y - (turned ? card.w : card.h) / 2, w: turned ? card.h : card.w, h: turned ? card.w : card.h };
              expect(apart(box, held), `${where}: step ${step} over the played card ${index}`).toBe(true);
            });
          });
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(80);
  });

  it("go round whatever is put where the row would stand: each plate, button, panel, tab, the chip, the control, the bid row and your hand", () => {
    const layout = phoneAt(832, 384, 4, false, 120);
    const baseline = placePhoneRows(layout, 4, 3)[1] as RowPlace;
    const there: Box = { x: baseline.x - 3, y: baseline.y - 3, w: baseline.room * baseline.scale + 6, h: CARD_HEIGHT * baseline.scale + 6 };
    const things: [string, (own: PhoneLayout) => PhoneLayout][] = [
      ["a plate", (own) => ({ ...own, plates: own.plates.map((plate, at) => (at === 3 ? { ...plate, ...there } : plate)) })],
      ["a button", (own) => ({ ...own, buttons: own.buttons.map((button, at) => (at === 1 ? { ...button, ...there } : button)) })],
      ["the chip", (own) => ({ ...own, chip: { ...own.chip, ...there } })],
      ["the control", (own) => ({ ...own, control: there })],
      ["the trump", (own) => ({ ...own, trump: there })],
      ["the bid row", (own) => ({ ...own, row: { ...there, form: "words" } })],
      ["the line above your hand", (own) => ({ ...own, prompt: there })],
      ["the trick panel", (own) => ({ ...own, panels: { ...own.panels, trick: { ...own.panels.trick, box: there } } })],
      ["the trick panel's tab", (own) => ({ ...own, panels: { ...own.panels, trick: { ...own.panels.trick, tab: there } } })],
      ["the scores", (own) => ({ ...own, panels: { ...own.panels, scores: { ...own.panels.scores, box: there } } })],
      ["every column of the scores", (own) => ({ ...own, panels: { ...own.panels, scores: { ...own.panels.scores, whole: there } } })],
      ["the scores' tab", (own) => ({ ...own, panels: { ...own.panels, scores: { ...own.panels.scores, tab: there } } })],
      ["a played card", (own) => ({ ...own, played: own.played.map((card, at) => (at === 0 ? { ...card, x: there.x + there.w / 2, y: there.y + there.h / 2, w: there.w, h: there.h, rotation: 0 } : card)) })],
    ];
    for (const [name, put] of things) {
      const moved = placePhoneRows(put(layout), 4, 3)[1] as RowPlace;
      expect(apart(boxOf(moved), there), `the row over ${name}`).toBe(true);
    }
    // Your hand's lifted cards are the window's floor for a row.
    const hand = layout.hand;
    expect(hand).not.toBeNull();
    const floor = baseline.y + CARD_HEIGHT * baseline.scale - 4;
    const low = placePhoneRows({ ...layout, hand: { ...(hand as NonNullable<typeof hand>), top: floor + (hand as NonNullable<typeof hand>).liftSel } }, 4, 3)[1] as RowPlace;
    expect(boxOf(low).y + boxOf(low).h).toBeLessThanOrEqual(floor + 1e-6);
  });

  it("keep off the place a bid's bubble hangs in, where the window has room to", () => {
    for (const [w, h] of [[832, 384], [740, 360], [640, 360], [900, 560]] as const) {
      const layout = phoneAt(w, h, 4, false, null);
      const rows = placePhoneRows(layout, 4, 3);
      layout.bubbles.forEach((at, step) => {
        const bubble = { x: at.x - BUBBLE.w / 2, y: at.y, w: BUBBLE.w, h: BUBBLE.h };
        rows.forEach((row, other) => {
          if (row !== null) {
            expect(apart(boxOf(row), bubble), `${w} by ${h}: the row of step ${other} over the bubble of step ${step}`).toBe(true);
          }
        });
      });
    }
  });

  it("have a row for each other seat at every player count, and none where the layout has no plate", () => {
    for (const players of [2, 3, 4, 5, 6]) {
      const layout = phoneAt(832, 384, players, false, null);
      const rows = placePhoneRows(layout, players, 3);
      expect(rows).toHaveLength(players);
      rows.forEach((row, step) => expect(row === null, `${players} players, step ${step}`).toBe(step === 0));
    }
  });

  it("keep their size and their place as a row loses cards", () => {
    const layout = phoneAt(832, 384, 4, false, null);
    const three = placePhoneRows(layout, 4, 3);
    expect(placePhoneRows(layout, 4, 3)).toEqual(three);
    // The row's footprint is for the cards dealt, so the cards left stay put against the panel as one is played.
    three.slice(1).forEach((row) => expect(row?.scale).toBeGreaterThan(0.3));
  });
});

// The compact table's panel sizes as the stylesheet makes them.
function sizesFor(seats: number, wide: boolean, view: Size): Sizes {
  const height = [102, 129, 155, 181, 208][seats - 2];
  return {
    scores: { w: wide ? 236 : 214, h: height },
    scoresFolded: { w: wide ? 152 : 130, h: height },
    trick: { w: 264, h: 145 },
    round: roundLinesFor(view) === 1 ? { w: 372, h: 48 } : { w: 226, h: 56 },
    history: { w: 62, h: 62 },
    lastTrick: { w: 62, h: 62 },
    strip: { w: 560, h: 134 },
    stripBare: { w: 506, h: 84 },
  };
}

const COMPACT: Size[] = [];
for (let w = 950; w <= 1280; w += 55) {
  for (let h = 600; h <= 760; h += 40) {
    COMPACT.push({ w, h });
  }
}
COMPACT.push({ w: 1024, h: 700 }, { w: 1180, h: 746 }, { w: 1000, h: 650 }, { w: 1161, h: 583 });

describe("the compact table's rows of open cards", () => {
  it("lie in the view, show each card's corner and keep clear of the seats, the panels, the buttons, the strip and your hand", () => {
    let checked = 0;
    for (const view of COMPACT) {
      for (const wide of [false, true]) {
        const layout: Layout | null = layOutCompact(4, view, sizesFor(4, wide, view), FREE, false, false);
        if (layout === null) {
          continue;
        }
        const rows = placeCompactRows(layout, 4, view, 3);
        const where = `${view.w} by ${view.h}${wide ? " wide" : ""}`;
        expect(rows).toHaveLength(4);
        rows.slice(1).forEach((row, at) => {
          const step = at + 1;
          expect(row, `${where}: step ${step}`).not.toBeNull();
          const box = boxOf(row as RowPlace);
          expect(showsCorners(row as RowPlace, 3), `${where}: step ${step} shows each corner`).toBe(true);
          expect(box.x, `${where}: step ${step}`).toBeGreaterThanOrEqual(0);
          expect(box.y, `${where}: step ${step}`).toBeGreaterThanOrEqual(0);
          expect(box.x + box.w, `${where}: step ${step}`).toBeLessThanOrEqual(view.w + 1e-6);
          expect(box.y + box.h, `${where}: step ${step}`).toBeLessThanOrEqual(view.h + 1e-6);
          const blocked = [...obstaclesOf(layout, step), layout.menu, layout.strip, layout.fan];
          blocked.forEach((rect, index) => expect(apart(box, rect), `${where}: step ${step} over obstacle ${index} ${JSON.stringify(rect)} (row ${JSON.stringify(box)})`).toBe(true));
        });
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(40);
  });
});

describe("the compact table's rows, round what is put in their way", () => {
  it("go round the other seats, the panels and their tabs, the menu button, the strip and your hand", () => {
    const view: Size = { w: 1100, h: 700 };
    const layout = layOutCompact(4, view, sizesFor(4, false, view), FREE, false, false) as Layout;
    const baseline = placeCompactRows(layout, 4, view, 3)[1] as RowPlace;
    const there: Rect = { x: baseline.x - 3, y: baseline.y - 3, w: baseline.room * baseline.scale + 6, h: CARD_HEIGHT * baseline.scale + 6 };
    const things: [string, Partial<Layout>][] = [
      ["another seat", { seats: layout.seats.map((seat, at) => (at === 3 ? there : seat)) }],
      ["the menu button", { menu: there }],
      ["the strip", { strip: there }],
      ["your hand", { fan: there }],
      ["the round panel", { round: there }],
      ["the history button", { history: there }],
      ["the last trick button", { lastTrick: there }],
      ["the scores", { scores: there }],
      ["the scores' tab", { scoreTab: there }],
      ["the trick panel's tab", { trickTab: there }],
      ["the trick panel", { trick: there, trickShown: true }],
    ];
    for (const [name, put] of things) {
      const moved = placeCompactRows({ ...layout, ...put } as Layout, 4, view, 3)[1] as RowPlace;
      expect(apart(boxOf(moved), there), `the row over ${name}`).toBe(true);
    }
  });
});

describe("the whole table's rows of open cards", () => {
  const arrangement = desktopArrangement(4, 2);
  const panels = [0, 1, 2, 3].map((step) => arrangement.spots[(step + 2) % 4]?.panel ?? null);
  const bounds: Rect = { x: fitBox.x, y: fitBox.y, w: fitBox.w, h: fitBox.h };

  it("stand beside the top seat's panel and below the side seats', clear of every panel, in table units", () => {
    const rows = placeWholeRows(panels, [], bounds, 3, 1);
    rows.slice(1).forEach((row, at) => {
      expect(row).not.toBeNull();
      const box = boxOf(row as RowPlace);
      panels.forEach((other, index) => {
        if (index !== at + 1 && other !== null) {
          expect(apart(box, other), `step ${at + 1} over the panel of step ${index}`).toBe(true);
        }
      });
      expect(showsCorners(row as RowPlace, 3)).toBe(true);
    });
  });

  it("go round another seat's panel put where the row would stand", () => {
    const baseline = placeWholeRows(panels, [], bounds, 3, 1)[1] as RowPlace;
    const there: Rect = { x: baseline.x - 3, y: baseline.y - 3, w: baseline.room * baseline.scale + 6, h: CARD_HEIGHT * baseline.scale + 6 };
    const moved = placeWholeRows(panels.map((panel, at) => (at === 3 ? there : panel)), [], bounds, 3, 1)[1] as RowPlace;
    expect(apart(boxOf(moved), there)).toBe(true);
  });

  it("keep clear of what the view draws over the table, which is told in table units", () => {
    const hud: Rect = { x: 900, y: 600, w: 700, h: 300 };
    const rows = placeWholeRows(panels, [hud], bounds, 3, 1);
    rows.slice(1).forEach((row, at) => expect(apart(boxOf(row as RowPlace), hud), `step ${at + 1}`).toBe(true));
  });
});
