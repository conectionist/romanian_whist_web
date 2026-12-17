import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  COMPACT_BUTTON,
  FREE,
  ROUND_ONE_LINE_FROM,
  ROW_PANEL,
  SLIM_PANEL,
  WIDEST_FAN,
  layOutCompact,
  layOutUnruled,
  roundLinesFor,
  scalesFor,
  tabReach,
  type Layout,
  type Sizes,
  type Wanted,
} from "../../src/table/geometry/layout";
import { woodRadius, type Rect, type Size } from "../../src/table/space";
import { differences, startOf } from "./support/halfRule";

// The tests go through thousands of tables, which takes a slow machine more than the usual five seconds.
vi.setConfig({ testTimeout: 60_000 });

// The compact form's panel sizes as the stylesheet makes them, with the round panel in the form the view has: the scores'
// height is a row for each player, and its width follows the longest name.
const ONE_LINE: Size = { w: 372, h: 48 };
const TWO_LINES: Size = { w: 226, h: 56 };

function sizesFor(seats: number, wide: boolean, view: Size): Sizes {
  const height = [102, 129, 155, 181, 208][seats - 2];
  return {
    scores: { w: wide ? 236 : 214, h: height },
    scoresFolded: { w: wide ? 152 : 130, h: height },
    trick: { w: 264, h: 145 },
    round: roundLinesFor(view) === 1 ? ONE_LINE : TWO_LINES,
    history: { w: 62, h: 62 },
    lastTrick: { w: 62, h: 62 },
    strip: { w: 560, h: 134 },
    stripBare: { w: 506, h: 84 },
  };
}

const CLOSED: Wanted = { scoresOpen: false, trickShown: false, mayOpen: true, mayShow: true };

// A table in a window, solved the way the web app asks: sideways with the question first and without it where it does not
// fit, upright with it or not at all.
function compact(seats: number, view: Size, options: { wide?: boolean; watched?: boolean; wanted?: Wanted } = {}): Layout | null {
  const upright = view.h > view.w;
  return layOutCompact(seats, view, sizesFor(seats, options.wide ?? false, view), options.wanted ?? FREE, options.watched ?? false, upright);
}

interface Case {
  view: Size;
  seats: number;
  wide: boolean;
  watched: boolean;
  layout: Layout;
  where: string;
}

// Every sideways window from 950 by 600 up to the line the desktop's table is laid out from, in steps of 20 pixels, and
// the upright windows from 701 wide to 1365, with every table, with short names and the longest, played and watched.
function windows(): Size[] {
  const sideways: Size[] = [];
  const widths = [...Array.from({ length: 21 }, (_, step) => 950 + 20 * step), 1365];
  for (const w of widths) {
    for (const h of [600, 620, 640, 660, 680, 686, 700, 740, 800, 900, 1024]) {
      sideways.push({ w, h });
    }
  }
  const upright: Size[] = [];
  for (const w of [701, 720, 760, 800, 820, 860, 900, 960, 1000, 1024, 1100, 1200, 1280, 1365]) {
    for (const h of [w + 1, Math.round(w * 1.25), Math.round(w * 1.5), 1366, 2000]) {
      if (h > w) {
        upright.push({ w, h });
      }
    }
  }
  return [...sideways, ...upright];
}

let known: { cases: Case[]; nothing: string[] } | null = null;

// The grid's answers, solved once: every case with a layout, and the names of those with none.
function grid(): { cases: Case[]; nothing: string[] } {
  if (known !== null) {
    return known;
  }
  const cases: Case[] = [];
  const nothing: string[] = [];
  for (const view of windows()) {
    for (let seats = 2; seats <= 6; seats++) {
      for (const wide of [false, true]) {
        for (const watched of [false, true]) {
          const where = `${watched ? "watched " : ""}${seats} players${wide ? " with long names" : ""} in ${view.w} by ${view.h}`;
          const layout = compact(seats, view, { wide, watched });
          if (layout === null) {
            nothing.push(where);
          } else {
            cases.push({ view, seats, wide, watched, layout, where });
          }
        }
      }
    }
  }
  known = { cases, nothing };
  return known;
}

const apart = (a: Rect, b: Rect, by = 0) => a.x + a.w + by <= b.x || b.x + b.w + by <= a.x || a.y + a.h + by <= b.y || b.y + b.h + by <= a.y;
const right = (rect: Rect) => rect.x + rect.w;

// The corner's three buttons as one rect.
function buttonsOf(layout: Layout): Rect {
  return { x: layout.menu.x, y: layout.menu.y, w: right(layout.lastTrick) - layout.menu.x, h: layout.menu.h };
}

// Where your hand ends, though the window may end above it.
const handFoot = (layout: Layout) => layout.fan.y + WIDEST_FAN.h * layout.scales.hand;

// What the layout places, with a name: the strip and the hand are checked on their own, your card may lie on your hand, and
// a tab stands against its own panel's edge.
function panelsOf(layout: Layout): [string, Rect][] {
  const panels: [string, Rect][] = layout.seats.map((seat, at) => [`seat ${at}`, seat]);
  panels.push(["buttons", buttonsOf(layout)], ["round panel", layout.round], ["score tab", layout.scoreTab], ["trick tab", layout.trickTab]);
  if (layout.scoresOpen) {
    panels.push(["scores", layout.scores]);
  }
  if (layout.trickShown) {
    panels.push(["trick panel", layout.trick]);
  }
  return panels;
}

describe("the compact layout", () => {
  it("has a table for every window of the grid, with every number of players, but for those upright ones that are too narrow", () => {
    const { cases, nothing } = grid();
    expect(cases.length).toBeGreaterThan(5000);
    // Sideways, it always fits: the question is given up where it must be.
    for (const where of nothing) {
      expect(where, "a sideways window with no table").toMatch(/in \d+ by \d+$/);
      const [w, h] = where.match(/(\d+) by (\d+)$/)?.slice(1).map(Number) ?? [0, 0];
      expect(h, where).toBeGreaterThan(w);
    }
  });

  it("keeps the panels apart by 6 pixels and in the window, the buttons, the strip and the hand included", () => {
    for (const { view, layout, watched, where } of grid().cases) {
      const panels = panelsOf(layout);
      panels.forEach(([name, rect], at) => {
        expect(rect.x, `${name}, ${where}`).toBeGreaterThanOrEqual(-1e-9);
        expect(rect.y, `${name}, ${where}`).toBeGreaterThanOrEqual(-1e-9);
        expect(right(rect), `${name}, ${where}`).toBeLessThanOrEqual(view.w + 1e-9);
        expect(rect.y + rect.h, `${name}, ${where}`).toBeLessThanOrEqual(view.h + 1e-9);
        for (const [other, near] of panels.slice(at + 1)) {
          const ownTab = [name, other].sort().join("/");
          if (ownTab === "score tab/scores" || ownTab === "trick panel/trick tab") {
            continue;
          }
          expect(apart(rect, near, 6 - 1e-6), `${name} and ${other}, ${where}`).toBe(true);
        }
        expect(name === "seat 0" || apart(rect, layout.fan, 6 - 1e-6), `${name} and your hand, ${where}`).toBe(true);
        // A watched game is asked for no bid.
        expect(watched || apart(rect, layout.strip), `${name} and the bid strip, ${where}`).toBe(true);
      });
      expect(watched || apart(layout.strip, layout.fan), `the strip and your hand, ${where}`).toBe(true);
    }
  });

  it("puts your card between 0.55 of a card down your hand, where half of each card shows, and just under it, and the other players' off the wood", () => {
    for (const { layout, watched, where } of grid().cases) {
      const wood = woodRadius * layout.board;
      if (!watched) {
        expect(startOf(layout), `your card, ${where}`).toBeGreaterThanOrEqual(0.55 - 1e-6);
        expect(layout.seats[0].y, `your card, ${where}`).toBeLessThanOrEqual(handFoot(layout) + 6 + 1e-6);
      }
      layout.seats.slice(1).forEach((card, at) => {
        const near = { x: Math.min(Math.max(layout.centre.x, card.x), card.x + card.w), y: Math.min(Math.max(layout.centre.y, card.y), card.y + card.h) };
        expect(Math.hypot(near.x - layout.centre.x, near.y - layout.centre.y), `seat ${at + 1}, ${where}`).toBeGreaterThanOrEqual(wood - 1e-6);
      });
    }
  });

  it("keeps your card clear of your hand in an upright window", () => {
    const upright = grid().cases.filter(({ view, watched }) => view.h >= 1.2 * view.w && !watched);
    expect(upright.length).toBeGreaterThan(100);
    for (const { layout, where } of upright) {
      expect(layout.seats[0].y, where).toBeCloseTo(handFoot(layout) + 6, 6);
    }
  });

  it("covers your hand only where there is no more room under your card", () => {
    const covering = grid().cases.filter(({ layout, watched }) => !watched && layout.seats[0].y < handFoot(layout) + 6 - 1e-6);
    expect(covering.length).toBeGreaterThan(100);
    for (const { view, layout, where } of covering) {
      // The table moves up by quarters of what your card moves down, and no further than the side cards let it.
      expect(view.h - 8 - (layout.seats[0].y + layout.seats[0].h), where).toBeLessThan(12);
    }
  });

  it("draws the side players' cards as large as there is room for, with names from 22 to 28 pixels", () => {
    const names = (seats: number, w: number, h: number) => (compact(seats, { w, h }) as Layout).scales.seat * 25;
    // With six players the table leaves them the room, and with four it stands close to the panels beside it.
    for (const [w, h] of [[1133, 660], [1180, 740], [1180, 820], [1280, 752]]) {
      expect(names(6, w, h), `${w} by ${h}`).toBeCloseTo(28, 6);
    }
    for (const { layout, where } of grid().cases) {
      expect(layout.scales.seat * 25, where).toBeGreaterThanOrEqual(22 - 1e-9);
      expect(layout.scales.seat * 25, where).toBeLessThanOrEqual(28 + 1e-9);
      expect(layout.scales.you, where).toBeLessThanOrEqual(layout.scales.seat + 1e-9);
      expect(layout.scales.top, where).toBeLessThanOrEqual(layout.scales.seat + 1e-9);
    }
  });

  it("draws every card slim, the side players' as the others", () => {
    for (const { layout, where } of grid().cases) {
      expect(layout.forms, where).toEqual({ slimTop: true, slimYou: true, icons: true, rowYou: expect.any(Boolean) });
      layout.seats.slice(1).forEach((card, at) => {
        expect(card.w / card.h, `seat ${at + 1}, ${where}`).toBeCloseTo(SLIM_PANEL.w / SLIM_PANEL.h, 6);
      });
    }
    const layout = compact(4, { w: 1180, h: 746 }) as Layout;
    layout.seats.slice(1).forEach((card, at) => {
      const scale = card.w / SLIM_PANEL.w;
      expect(card.h / SLIM_PANEL.h, `seat ${at + 1}`).toBeCloseTo(scale, 9);
    });
  });

  it("keeps the text from its least size: panels 15 pixels, the names 22, the top player's 19.5, the question 22", () => {
    for (const { layout, where } of grid().cases) {
      const s = layout.scales;
      for (const [what, pixels, least, most] of [
        ["the edge panels' text", s.trick * 17, 15, 24],
        ["the top player's name", s.top * 25, 19.5, 28],
        ["the names", s.seat * 25, 22, 28],
        ["your name", s.you * 25, 22, 28],
        ["the question", s.strip * 34, 22, 36],
        ["your cards", s.hand * 225, 115, 300],
      ] as const) {
        expect(pixels, `${what}, ${where}`).toBeGreaterThanOrEqual(least - 1e-9);
        expect(pixels, `${what}, ${where}`).toBeLessThanOrEqual(most + 1e-9);
      }
      // The round panel and the buttons are drawn at their own sizes.
      expect(s.round, where).toBe(1);
      expect(s.button, where).toBe(1);
    }
  });

  it("holds the panels' text of a small window at its least", () => {
    for (const { view, layout, where } of grid().cases.filter(({ view }) => view.w <= 1100 && view.h <= 700)) {
      const s = layout.scales;
      expect(s.trick * 17, where).toBeCloseTo(15, 6);
      expect(s.strip * 34, `${where} in ${view.w}`).toBeGreaterThanOrEqual(22 - 1e-9);
    }
  });

  it("puts the bids 44 pixels apart or more, as a finger's, with a mouse as with a finger", () => {
    for (const { layout, where } of grid().cases) {
      expect(layout.scales.strip * 52, where).toBeGreaterThanOrEqual(44 - 1e-9);
    }
    expect(scalesFor({ w: 1000, h: 700 }, 0, false, true).strip * 52).toBeLessThan(44);
    expect(scalesFor({ w: 1000, h: 700 }, 0, true, true).strip * 52).toBeGreaterThanOrEqual(44 - 1e-9);
  });

  it("has three 48 pixel buttons, 6 apart and 8 in, and the round panel 8 from the top right, as measured", () => {
    for (const { view, seats, wide, layout, where } of grid().cases) {
      const buttons = [layout.menu, layout.history, layout.lastTrick];
      buttons.forEach((button, at) => {
        expect(button.w, `button ${at}, ${where}`).toBe(COMPACT_BUTTON);
        expect(button.h, `button ${at}, ${where}`).toBe(COMPACT_BUTTON);
        expect(button.y, `button ${at}, ${where}`).toBe(8);
      });
      expect(layout.menu.x, where).toBe(8);
      expect(layout.history.x - right(layout.menu), where).toBe(6);
      expect(layout.lastTrick.x - right(layout.history), where).toBe(6);
      const round = sizesFor(seats, wide, view).round;
      expect(layout.round.w, where).toBe(round.w);
      expect(layout.round.h, where).toBe(round.h);
      expect(right(layout.round), where).toBe(view.w - 8);
      expect(layout.round.y, where).toBe(8);
    }
  });

  it("draws the round panel on one line from 1150 wide and on two below", () => {
    expect(ROUND_ONE_LINE_FROM).toBe(1150);
    expect(roundLinesFor({ w: 1150, h: 700 })).toBe(1);
    expect(roundLinesFor({ w: 1149, h: 700 })).toBe(2);
    expect(roundLinesFor({ w: 1365, h: 686 })).toBe(1);
    expect(roundLinesFor({ w: 950, h: 600 })).toBe(2);
    expect(roundLinesFor({ w: 1024, h: 1366 })).toBe(2);
  });

  it("shows a closed edge panel as its tab at the window's very edge, the scores too", () => {
    for (const { view, layout, where } of grid().cases) {
      if (!layout.scoresOpen) {
        expect(right(layout.scoreTab), `scores, ${where}`).toBe(view.w);
        expect(layout.scores.w, `scores, ${where}`).toBe(0);
      } else {
        // The tab stands against the open panel's edge, over its border.
        expect(right(layout.scoreTab) - layout.scores.x, `scores, ${where}`).toBeGreaterThanOrEqual(0);
        expect(right(layout.scoreTab) - layout.scores.x, `scores, ${where}`).toBeLessThanOrEqual(2.5);
      }
      if (!layout.trickShown) {
        expect(layout.trickTab.x, `trick panel, ${where}`).toBe(0);
      }
    }
  });

  it("keeps the strip's question wherever it fits, and an upright window's always", () => {
    for (const { view, seats, wide, watched, layout, where } of grid().cases) {
      if (view.h > view.w) {
        expect(layout.question, where).toBe(true);
      }
      if (!layout.question) {
        // A table without the question was tried only because with it, nothing fits.
        const asked = layOutCompact(seats, view, sizesFor(seats, wide, view), FREE, watched, true);
        expect(asked, where).toBeNull();
      }
    }
  });
});

describe("your card in the compact layout, where half of each of your cards shows", () => {
  // The grid as it was before the rule, which the rule's answers are compared with.
  const before = ({ view, seats, wide, watched, layout }: Case) => layOutUnruled(true, seats, view, sizesFor(seats, wide, view), FREE, watched, layout.question) as Layout;

  it("is the slim card where lowering it, as the compact table does, starts it 0.55 of a card down your hand or more, and one row where it cannot", () => {
    let row = 0;
    let slim = 0;
    for (const one of grid().cases) {
      if (one.watched) {
        continue;
      }
      const { layout, where } = one;
      const unruled = before(one);
      const reaches = startOf(unruled) >= 0.55 - 1e-6;
      expect(layout.forms.rowYou, where).toBe(!reaches);
      if (reaches) {
        slim++;
        expect(layout.seats[0], `${where}: the slim card as it was`).toEqual(unruled.seats[0]);
      } else {
        row++;
      }
    }
    expect(row, "the one-row card is needed in a good part of the grid").toBeGreaterThan(500);
    expect(slim, "and the slim card is kept in a good part of it").toBeGreaterThan(500);
  });

  it("is one row of 259 by 46 units at the least size of the names, centred and 8 pixels from the window's foot, in the room it is given", () => {
    for (const { view, layout, watched, where } of grid().cases) {
      if (watched || !layout.forms.rowYou) {
        continue;
      }
      const row = layout.seats[0];
      expect(row.w, where).toBeCloseTo((ROW_PANEL.w * 22) / 25, 9);
      expect(row.h, where).toBeCloseTo((ROW_PANEL.h * 22) / 25, 9);
      expect(row.x + row.w / 2, where).toBeCloseTo(view.w / 2, 9);
      expect(row.y + row.h, where).toBeCloseTo(view.h - 8, 9);
      expect(row.h, where).toBeLessThan((SLIM_PANEL.h * 22) / 25);
      // With room to spare of the half, whichever size the names have grown to.
      expect(startOf(layout), where).toBeGreaterThanOrEqual(0.6);
    }
  });

  it("moves nothing but your card for it: the table, the other cards, the panels, the strip, the hand and the sizes are as they are without the rule", () => {
    for (const one of grid().cases) {
      const unruled = before(one);
      expect(differences(one.layout, unruled), one.where).toEqual([]);
      // Neither the growth of the names nor of your card and the top player's is changed.
      expect(one.layout.scales, one.where).toEqual(unruled.scales);
      if (one.watched) {
        expect(one.layout, one.where).toEqual(unruled);
      }
    }
  });

  it("has no one-row card in a watched game, which has no hand, nor in an upright window, which has room under the hand", () => {
    for (const { view, watched, layout, where } of grid().cases) {
      if (watched || view.h >= 1.2 * view.w) {
        expect(layout.forms.rowYou, where).toBe(false);
      }
    }
  });
});

describe("the compact layout's edge panels", () => {
  it("never costs the table more than a fifth of its width by opening a panel of itself", () => {
    for (const { view, seats, wide, watched, layout, where } of grid().cases) {
      const closed = compact(seats, view, { wide, watched, wanted: CLOSED });
      expect(closed, where).not.toBeNull();
      expect(layout.board, where).toBeGreaterThanOrEqual(0.8 * (closed as Layout).board - 1e-9);
      expect(layout.board, where).toBeLessThanOrEqual((closed as Layout).board + 1e-9);
    }
  });

  it("keeps both panels behind their tabs in 1024 by 1366 with two and three players, at the table's full width", () => {
    for (const seats of [2, 3]) {
      const view = { w: 1024, h: 1366 };
      const layout = compact(seats, view) as Layout;
      const closed = compact(seats, view, { wanted: CLOSED }) as Layout;
      expect([layout.scoresOpen, layout.trickShown], `${seats} players`).toEqual([false, false]);
      expect(layout.board, `${seats} players`).toBe(closed.board);
      // The table stands as wide as the view lets it: 980 pixels with two players.
      if (seats === 2) {
        expect(layout.board * 1020, "2 players").toBeGreaterThan(970);
        expect(layout.board * 1020, "2 players").toBeLessThan(990);
      }
    }
  });

  it("opens a panel of itself where it costs the table little, and the player's choice wins, whatever it costs", () => {
    const view = { w: 1180, h: 740 };
    for (let seats = 2; seats <= 6; seats++) {
      const layout = compact(seats, view) as Layout;
      const closed = compact(seats, view, { wanted: CLOSED }) as Layout;
      expect(layout.board, `${seats} players`).toBeGreaterThanOrEqual(0.8 * closed.board - 1e-9);

      const chosen = compact(seats, { w: 1024, h: 1366 }, { wanted: { scoresOpen: true, trickShown: true, mayOpen: false, mayShow: false } }) as Layout;
      expect([chosen.scoresOpen, chosen.trickShown], `${seats} players`).toEqual([true, true]);
      const shut = compact(seats, { w: 1180, h: 740 }, { wanted: { scoresOpen: false, trickShown: false, mayOpen: true, mayShow: true } }) as Layout;
      expect([shut.scoresOpen, shut.trickShown], `${seats} players`).toEqual([false, false]);
    }
  });

  it("lets a drag fold a panel but not open one", () => {
    const dragging = compact(4, { w: 1180, h: 740 }, { wanted: { ...FREE, mayOpen: false, mayShow: false } }) as Layout;
    expect([dragging.scoresOpen, dragging.trickShown]).toEqual([false, false]);
  });

  it("gives a touch on a tab the room it has: 44 pixels at the most, never over a card, a button or the hand", () => {
    for (const { layout, watched, where } of grid().cases) {
      for (const [name, tab, edge] of [
        ["scores", layout.scoreTab, "right"],
        ["trick panel", layout.trickTab, "left"],
      ] as const) {
        const reach = tabReach(layout, tab, edge);
        expect(reach, `${name}, ${where}`).toBeLessThanOrEqual(44);
        expect(reach, `${name}, ${where}`).toBeGreaterThanOrEqual(tab.w);
        const high = Math.max(tab.h, 44);
        const touch = { x: edge === "left" ? tab.x : right(tab) - reach, y: tab.y + tab.h / 2 - high / 2, w: reach, h: high };
        const reaches = (other: Rect) => !apart(touch, other);
        for (const [what, other] of [...layout.seats.map((seat, at) => [`seat ${at}`, seat] as const), ["buttons", buttonsOf(layout)], ["round panel", layout.round], ["your hand", layout.fan], ["the strip", layout.strip]] as const) {
          // Your card lies over your hand on purpose, and a watched game has no strip.
          if (what === "seat 0" || (watched && what === "the strip")) {
            continue;
          }
          expect(reaches(other), `${name} reaches over ${what}, ${where}`).toBe(false);
        }
      }
    }
  });
});

// The answers of tools/last_form.py, the same rules written apart in Python. Its first lines say what is in a row.
type Row = [number, number, number, number, number, "C" | "N" | "X", number?, string?, number?, number?, number?, number?, number?];
const trial = (JSON.parse(readFileSync(new URL("./fixtures/compactForm.json", import.meta.url), "utf8")) as { rows: Row[] }).rows;

describe("the compact layout against a trial of the same rules", () => {
  it("holds rows of every kind", () => {
    expect(trial.length).toBe(520);
    for (const kind of ["C", "N", "X"]) {
      expect(trial.filter((row) => row[5] === kind).length, kind).toBeGreaterThan(20);
    }
    // Where your card is the one-row card, and where it stays slim.
    expect(trial.filter((row) => row[12] === 1).length).toBeGreaterThan(100);
    expect(trial.filter((row) => row[12] === 0).length).toBeGreaterThan(100);
    expect(trial.filter((row) => row[5] === "X").every(([, width, height]) => height > width)).toBe(true);
  });

  it("agrees on where it fits, with the question or without, the table's scale to a step, and which panels open", () => {
    let same = 0;
    for (const [seats, width, height, wide, watched, kind, board, open, centreY, yours, name, yourName, row] of trial) {
      const where = `${seats} players${wide ? " with long names" : ""}${watched ? ", watched," : ""} in ${width} by ${height}`;
      const layout = compact(seats, { w: width, h: height }, { wide: wide === 1, watched: watched === 1 });
      expect(layout === null ? "X" : layout.question ? "C" : "N", where).toBe(kind);
      if (layout === null) {
        same++;
        continue;
      }
      // Both step the table's scale by 0.002, and a gap of exactly 6 pixels may be rounded either way in one of them.
      expect(Math.abs(layout.board - (board as number)), where).toBeLessThanOrEqual(0.002 + 1e-5);
      if (Math.abs(layout.board - (board as number)) < 1e-5) {
        same++;
        expect(`${Number(layout.scoresOpen)}${Number(layout.trickShown)}`, where).toBe(open);
        expect(layout.centre.y, where).toBeCloseTo(centreY as number, 2);
        expect(layout.seats[0].y, where).toBeCloseTo(yours as number, 2);
        expect(layout.scales.seat * 25, where).toBeCloseTo(name as number, 2);
        expect(layout.scales.you * 25, where).toBeCloseTo(yourName as number, 2);
        expect(Number(layout.forms.rowYou), `${where}: the one row`).toBe(row);
      }
    }
    expect(same, "almost every row agrees exactly").toBeGreaterThanOrEqual(trial.length - 3);
  });
});

describe("the compact layout's speed", () => {
  it("solves a window in a few milliseconds at the most", () => {
    const times: number[] = [];
    let slowest = { ms: 0, where: "" };
    for (let seats = 2; seats <= 6; seats++) {
      for (let step = 0; step < 40; step++) {
        // A view the memory has not seen, so that every call solves.
        const view = { w: 950 + 7 * step + seats / 10, h: 600 + 3 * step };
        const start = performance.now();
        compact(seats, view, { wide: step % 2 === 0 });
        const took = performance.now() - start;
        times.push(took);
        if (took > slowest.ms) {
          slowest = { ms: took, where: `${seats} players in ${view.w} by ${view.h}` };
        }
      }
    }
    const median = [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)];
    console.log(`compact solve: median ${median.toFixed(2)} ms, slowest ${slowest.ms.toFixed(2)} ms (${slowest.where})`);
    expect(median).toBeLessThan(5);
    expect(slowest.ms).toBeLessThan(50);
  });
});
