import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FREE, ICON_BUTTON, LEAST_VIEW, SLIM_PANEL, layOut, scalesFor, wantedFor, type Layout, type Sizes, type Wanted } from "../../src/table/geometry/layout";
import { extent } from "../../src/table/geometry/rack";
import { isTop, stepsFromBottom } from "../../src/table/geometry/seats";
import { desktopArrangement, laidArrangement } from "../../src/table/geometry/spots";
import { grownSizes } from "../../src/table/renderer";
import { centre, panelSize, rackRadius, trumpTraySize, woodRadius, type Rect, type Size } from "../../src/table/space";

// The desktop's own layouts, made by tools/desktop_layouts.cpp from its solver, for the panels' sizes below.
interface Case {
  seats: number;
  view: [number, number];
  wide: boolean;
  wanted: [boolean | null, boolean | null, boolean, boolean];
  layout: {
    board: number;
    centre: [number, number];
    forms: [number, number, number];
    scales: number[];
    tab: [number, number];
    seats: number[][];
    fan: number[];
    history: number[];
    lastTrick: number[];
    round: number[];
    strip: number[];
    scores: number[];
    scoreTab: number[];
    trick: number[];
    trickTab: number[];
    open: [number, number];
  } | null;
}

const fixture = JSON.parse(readFileSync(new URL("./fixtures/desktopLayouts.json", import.meta.url), "utf8")) as { cases: Case[] };

// The scores' and the strip's rows: the same numbers as the tool's sizesFor().
function sizesFor(seats: number, wide: boolean): Sizes {
  const height = [102, 129, 155, 181, 208][seats - 2];
  return {
    scores: { w: wide ? 236 : 214, h: height },
    scoresFolded: { w: wide ? 152 : 130, h: height },
    trick: { w: 264, h: 145 },
    round: { w: 228, h: 97 },
    history: { w: wide ? 227 : 201, h: 76 },
    lastTrick: { w: wide ? 188 : 159, h: 76 },
    strip: { w: 560, h: 134 },
    stripBare: { w: 560, h: 84 },
  };
}

const wantedOf = (choices: Case["wanted"]): Wanted => ({ scoresOpen: choices[0], trickShown: choices[1], mayOpen: choices[2], mayShow: choices[3] });

const where = (one: Case) => `${one.seats} players in ${one.view[0]} by ${one.view[1]}${one.wide ? " with long names" : ""} wanting ${JSON.stringify(one.wanted)}`;

// Within a thousandth of a pixel, the tool's four decimals and then some.
function expectNear(actual: Rect, wanted: number[], what: string): void {
  const [x, y, w, h] = wanted;
  expect(actual.x, `${what} left`).toBeCloseTo(x, 3);
  expect(actual.y, `${what} top`).toBeCloseTo(y, 3);
  expect(actual.w, `${what} width`).toBeCloseTo(w, 3);
  expect(actual.h, `${what} height`).toBeCloseTo(h, 3);
}

describe("the layout against the desktop's own", () => {
  it("holds the desktop's cases", () => {
    expect(fixture.cases.length).toBe(140);
    expect(fixture.cases.filter((one) => one.layout === null).length).toBe(6);
  });

  for (const one of fixture.cases) {
    it(`matches ${where(one)}`, () => {
      const got = layOut(one.seats, { w: one.view[0], h: one.view[1] }, sizesFor(one.seats, one.wide), wantedOf(one.wanted), false);
      const wanted = one.layout;
      if (wanted === null) {
        expect(got).toBeNull();
        return;
      }
      expect(got).not.toBeNull();
      const layout = got as Layout;

      expect(layout.board).toBeCloseTo(wanted.board, 5);
      expect(layout.centre.x).toBeCloseTo(wanted.centre[0], 3);
      expect(layout.centre.y).toBeCloseTo(wanted.centre[1], 3);
      expect([layout.forms.slimTop, layout.forms.slimYou, layout.forms.icons].map(Number)).toEqual(wanted.forms);

      const s = layout.scales;
      const scales = [s.top, s.seat, s.you, s.trick, s.round, s.button, s.strip, s.hand];
      scales.forEach((value, at) => expect(value, `scale ${at}`).toBeCloseTo(wanted.scales[at], 5));
      expect([s.tab.w, s.tab.h]).toEqual(wanted.tab);

      expect(layout.seats.length).toBe(wanted.seats.length);
      layout.seats.forEach((seat, at) => expectNear(seat, wanted.seats[at], `seat ${at}`));
      expectNear(layout.fan, wanted.fan, "fan");
      expectNear(layout.history, wanted.history, "history button");
      expectNear(layout.lastTrick, wanted.lastTrick, "last trick button");
      expectNear(layout.round, wanted.round, "round panel");
      expectNear(layout.strip, wanted.strip, "strip");
      expectNear(layout.scores, wanted.scores, "scores");
      expectNear(layout.scoreTab, wanted.scoreTab, "score tab");
      expectNear(layout.trick, wanted.trick, "trick panel");
      expectNear(layout.trickTab, wanted.trickTab, "trick tab");
      expect([Number(layout.scoresOpen), Number(layout.trickShown)]).toEqual(wanted.open);
      expect(layout.question).toBe(true);
    });
  }
});

// The windows the desktop's own tests judge the layout in, as the views the windows leave under the menu bar.
const VIEWS: Size[] = [
  { w: 1366, h: 640 },
  { w: 1366, h: 722 },
  { w: 1440, h: 810 },
  { w: 1536, h: 739 },
  { w: 1600, h: 852 },
  { w: 1920, h: 1034 },
  { w: 2560, h: 1394 },
  { w: 3840, h: 2114 },
  { w: 1366, h: 1300 },
  { w: 2400, h: 640 },
];

// Every table in every window, with short names and with the longest.
function* everyCase(): Generator<{ view: Size; seats: number; wide: boolean; layout: Layout; where: string }> {
  for (const view of VIEWS) {
    for (let seats = 2; seats <= 6; seats++) {
      for (const wide of [false, true]) {
        const layout = layOut(seats, view, sizesFor(seats, wide), FREE, false);
        const where = `${seats} players${wide ? " with long names" : ""} in ${view.w} by ${view.h}`;
        expect(layout, where).not.toBeNull();
        yield { view, seats, wide, layout: layout as Layout, where };
      }
    }
  }
}

// Every panel the layout placed, with its name: your card is on your hand on purpose, and a tab stands against
// its own panel's edge.
function panelsOf(layout: Layout): [string, Rect][] {
  const panels: [string, Rect][] = layout.seats.slice(1).map((seat, at) => [`seat ${at + 1}`, seat]);
  panels.push(["buttons", { x: layout.history.x, y: layout.history.y, w: layout.lastTrick.x + layout.lastTrick.w - layout.history.x, h: Math.max(layout.history.h, layout.lastTrick.h) }]);
  panels.push(["round panel", layout.round], ["scores", layout.scores], ["score tab", layout.scoreTab], ["trick tab", layout.trickTab]);
  if (layout.trickShown) {
    panels.push(["trick panel", layout.trick]);
  }
  return panels;
}

const apart = (a: Rect, b: Rect, by = 0) => a.x + a.w + by <= b.x || b.x + b.w + by <= a.x || a.y + a.h + by <= b.y || b.y + b.h + by <= a.y;

describe("the layout", () => {
  it("fits every table in every window from the least up, the panels apart and in the view", () => {
    for (const { view, layout, where } of everyCase()) {
      const panels = panelsOf(layout);
      panels.forEach(([name, rect], at) => {
        expect(rect.x, `${name}, ${where}`).toBeGreaterThanOrEqual(-1e-9);
        expect(rect.y, `${name}, ${where}`).toBeGreaterThanOrEqual(-1e-9);
        expect(rect.x + rect.w, `${name}, ${where}`).toBeLessThanOrEqual(view.w + 1e-9);
        expect(rect.y + rect.h, `${name}, ${where}`).toBeLessThanOrEqual(view.h + 1e-9);
        for (const [other, near] of panels.slice(at + 1)) {
          const ownTab = [name, other].sort().join("/");
          if (ownTab === "score tab/scores" || ownTab === "trick panel/trick tab") {
            continue;
          }
          // 6 pixels between the panels, as the layout keeps.
          expect(apart(rect, near, 6 - 1e-6), `${name} and ${other}, ${where}`).toBe(true);
        }
        expect(apart(rect, layout.fan, 6 - 1e-6), `${name} and your hand, ${where}`).toBe(true);
      });
    }
  });

  it("keeps the other players' cards off the wood, and yours on your hand", () => {
    for (const { layout, where } of everyCase()) {
      const wood = woodRadius * layout.board;
      expect(apart(layout.seats[0], layout.fan), `your card, ${where}`).toBe(false);
      layout.seats.slice(1).forEach((card, at) => {
        const near = { x: Math.min(Math.max(layout.centre.x, card.x), card.x + card.w), y: Math.min(Math.max(layout.centre.y, card.y), card.y + card.h) };
        expect(Math.hypot(near.x - layout.centre.x, near.y - layout.centre.y), `seat ${at + 1}, ${where}`).toBeGreaterThanOrEqual(wood);
      });
    }
  });

  it("keeps the text between its least and most sizes", () => {
    for (const { layout, where } of everyCase()) {
      const s = layout.scales;
      // In pixels: the panels' body text, the top player's, the names, the question, your cards.
      for (const [what, pixels, least, most] of [
        ["the edge panels' text", s.trick * 17, 15, 24],
        ["the round panel's text", s.round * 14.5, 15, 24],
        ["the buttons' text", s.button * 21, 15, 24],
        ["the top player's card", s.top * 19, 15, 24],
        ["the names", s.seat * 25, 22, 34],
        ["your name", s.you * 25, 22, 34],
        ["the question", s.strip * 34, 22, 36],
        ["your cards", s.hand * 225, 115, 300],
      ] as const) {
        expect(pixels, `${what}, ${where}`).toBeGreaterThanOrEqual(least - 1e-9);
        expect(pixels, `${what}, ${where}`).toBeLessThanOrEqual(most + 1e-9);
      }
    }
  });

  it("puts the strip between the tray and your hand with 12 pixels to spare", () => {
    for (const { seats, layout, where } of everyCase()) {
      const trayBottom = layout.centre.y + (trumpTraySize(seats).h / 2) * layout.board;
      const room = layout.fan.y - trayBottom - layout.strip.h;
      expect(room, where).toBeGreaterThanOrEqual(12 - 1e-9);
      expect(layout.strip.y - trayBottom, where).toBeCloseTo(room / 2, 6);
      expect(layout.strip.x + layout.strip.w / 2, where).toBeCloseTo(layout.centre.x, 6);
    }
  });

  it("has a layout for the least view with every table, and none a dozen pixels shorter for six players", () => {
    expect(LEAST_VIEW).toEqual({ w: 1366, h: 640 });
    for (let seats = 2; seats <= 6; seats++) {
      for (const wide of [false, true]) {
        expect(layOut(seats, LEAST_VIEW, sizesFor(seats, wide), FREE, false), `${seats} players`).not.toBeNull();
      }
    }
    expect(layOut(6, { w: 1366, h: 628 }, sizesFor(6, false), FREE, false)).toBeNull();
  });

  it("never takes back a smaller form as the window shrinks", () => {
    for (let seats = 2; seats <= 6; seats++) {
      const last = { slimTop: false, slimYou: false, icons: false };
      for (let step = 0; step <= 40; step++) {
        const f = step / 40;
        const view = { w: 1920 + (1366 - 1920) * f, h: 1034 + (640 - 1034) * f };
        const layout = layOut(seats, view, sizesFor(seats, false), FREE, false) as Layout;
        const where = `${seats} players in ${view.w} by ${view.h}`;
        expect(!last.slimTop || layout.forms.slimTop, where).toBe(true);
        expect(!last.slimYou || layout.forms.slimYou, where).toBe(true);
        expect(!last.icons || layout.forms.icons, where).toBe(true);
        Object.assign(last, layout.forms);
      }
    }
  });

  it("puts the top player's card above the rim, and the edge panels under the side players with four or five", () => {
    for (const seats of [2, 4, 6]) {
      const layout = layOut(seats, { w: 1920, h: 1034 }, sizesFor(seats, false), FREE, false) as Layout;
      const top = layout.seats.find((_, step) => step > 0 && isTop(seats, step)) as Rect;
      expect(top.y + top.h, `${seats} players`).toBeLessThanOrEqual(layout.centre.y - woodRadius * layout.board + 1e-9);
    }
    for (const seats of [4, 5]) {
      const layout = layOut(seats, { w: 1920, h: 1034 }, sizesFor(seats, false), FREE, false) as Layout;
      let left = 0;
      let right = 0;
      layout.seats.slice(1).forEach((card) => {
        if (card.x + card.w / 2 < layout.centre.x) {
          left = Math.max(left, card.y + card.h);
        } else {
          right = Math.max(right, card.y + card.h);
        }
      });
      expect(layout.scores.y, `${seats} players`).toBeGreaterThan(right);
      expect(layout.trickTab.y, `${seats} players`).toBeGreaterThan(left);
    }
  });

  it("draws the slim forms at the sizes the cards have", () => {
    const layout = layOut(2, { w: 1366, h: 640 }, sizesFor(2, false), FREE, false) as Layout;
    expect(layout.forms).toEqual({ slimTop: true, slimYou: true, icons: false });
    expect(layout.seats[1].w / SLIM_PANEL.w).toBeCloseTo(layout.scales.top, 9);
    expect(layout.seats[1].h / SLIM_PANEL.h).toBeCloseTo(layout.scales.top, 9);
    expect(layout.seats[0].w / SLIM_PANEL.w).toBeCloseTo(layout.scales.you, 9);
    expect(layout.history.w).toBeCloseTo(201 * layout.scales.button, 9);

    const icons = layOut(3, { w: 1366, h: 640 }, sizesFor(3, false), FREE, false) as Layout;
    expect(icons.forms.icons).toBe(true);
    expect(icons.history.w).toBeCloseTo(ICON_BUTTON.w * icons.scales.button, 9);
    expect(icons.history.h).toBeCloseTo(ICON_BUTTON.h * icons.scales.button, 9);

    const whole = layOut(2, { w: 1920, h: 1034 }, sizesFor(2, false), FREE, false) as Layout;
    expect(whole.forms).toEqual({ slimTop: false, slimYou: false, icons: false });
    expect(whole.seats[1].w / panelSize.w).toBeCloseTo(whole.scales.top, 9);
  });

  it("opens the edge panels where they fit, at the window's edges", () => {
    const layout = layOut(4, { w: 1920, h: 1034 }, sizesFor(4, false), FREE, false) as Layout;
    expect(layout.scoresOpen).toBe(true);
    expect(layout.trickShown).toBe(true);
    expect(layout.scores.x + layout.scores.w).toBe(1920 - 8);
    expect(layout.trick.x).toBe(8);
  });

  it("lets a drag fold an edge panel but not open one", () => {
    for (let seats = 2; seats <= 6; seats++) {
      const view = { w: 1920, h: 1034 };
      const sizes = sizesFor(seats, false);
      const open = layOut(seats, view, sizes, FREE, false) as Layout;
      expect([open.scoresOpen, open.trickShown], `${seats} players`).toEqual([true, true]);

      const dragging = layOut(seats, view, sizes, { ...FREE, mayOpen: false, mayShow: false }, false) as Layout;
      expect([dragging.scoresOpen, dragging.trickShown], `${seats} players`).toEqual([false, false]);

      // A panel that is open stays open while the drag goes on.
      const scoresOnly = layOut(seats, view, sizes, { ...FREE, mayShow: false }, false) as Layout;
      expect([scoresOnly.scoresOpen, scoresOnly.trickShown], `${seats} players`).toEqual([true, false]);
      const trickOnly = layOut(seats, view, sizes, { ...FREE, mayOpen: false }, false) as Layout;
      expect([trickOnly.scoresOpen, trickOnly.trickShown], `${seats} players`).toEqual([false, true]);

      // The player's own choice is not a drag's to take back.
      const chosen = layOut(seats, view, sizes, { scoresOpen: true, trickShown: true, mayOpen: false, mayShow: false }, false) as Layout;
      expect([chosen.scoresOpen, chosen.trickShown], `${seats} players`).toEqual([true, true]);
    }
  });

  it("holds the player's choice for an edge panel, whether or not it fits", () => {
    const sizes = sizesFor(6, false);
    const roomy = layOut(6, { w: 2560, h: 1394 }, sizes, { ...FREE, scoresOpen: false, trickShown: false }, false) as Layout;
    expect([roomy.scoresOpen, roomy.trickShown]).toEqual([false, false]);
    const tight = layOut(6, LEAST_VIEW, sizes, { ...FREE, scoresOpen: true, trickShown: true }, false) as Layout;
    expect([tight.scoresOpen, tight.trickShown]).toEqual([true, true]);
  });

  it("is no layout where nothing fits or there is no table, and the same answer for the same inputs", () => {
    expect(layOut(4, { w: 1366, h: 604 }, sizesFor(4, false), FREE, false)).toBeNull();
    expect(layOut(1, { w: 1920, h: 1034 }, sizesFor(2, false), FREE, false)).toBeNull();
    expect(layOut(4, { w: 0, h: 0 }, sizesFor(4, false), FREE, false)).toBeNull();

    const sizes = sizesFor(4, false);
    const first = layOut(4, { w: 1500, h: 800 }, sizes, FREE, false);
    expect(layOut(4, { w: 1500, h: 800 }, { ...sizes }, { ...FREE }, false)).toBe(first);
    expect(layOut(4, { w: 1500, h: 801 }, sizes, FREE, false)).not.toBe(first);
  });
});

describe("the strip under a finger", () => {
  it("is drawn with its bids 44 pixels apart at the least, a pitch being 52 units", () => {
    expect(scalesFor({ w: 1366, h: 640 }, 1, false).strip).toBeLessThan(44 / 52);
    expect(scalesFor({ w: 1366, h: 640 }, 1, true).strip).toBeCloseTo(44 / 52, 12);
    expect(scalesFor({ w: 3840, h: 2114 }, 1, true).strip).toBeGreaterThan(44 / 52);
    for (const view of VIEWS) {
      for (let seats = 2; seats <= 6; seats++) {
        const layout = layOut(seats, view, sizesFor(seats, false), FREE, true) as Layout;
        const where = `${seats} players in ${view.w} by ${view.h}`;
        expect(layout, where).not.toBeNull();
        expect(layout.scales.strip, where).toBeGreaterThanOrEqual(44 / 52 - 1e-12);
        expect(layout.strip.h, where).toBeCloseTo((layout.question ? 134 : 84) * layout.scales.strip, 9);
      }
    }
  });

  it("keeps its question where the table fits with it, and drops it where only the bare strip fits", () => {
    const big = layOut(4, { w: 1920, h: 1034 }, sizesFor(4, false), FREE, true) as Layout;
    expect(big.question).toBe(true);
    const least = layOut(4, LEAST_VIEW, sizesFor(4, false), FREE, true) as Layout;
    expect(least.question).toBe(false);
    expect(least.strip.h).toBeCloseTo(84 * least.scales.strip, 9);
  });

  it("asks for the question first: a finger's table is a mouse's wherever the question fits", () => {
    const sizes = sizesFor(2, false);
    const mouse = layOut(2, { w: 3840, h: 2114 }, sizes, FREE, false) as Layout;
    const finger = layOut(2, { w: 3840, h: 2114 }, sizes, FREE, true) as Layout;
    expect(finger.question).toBe(true);
    expect(finger.board).toBeCloseTo(mouse.board, 9);
  });

  it("leaves a mouse's layout with its question", () => {
    for (const { layout, where } of everyCase()) {
      expect(layout.question, where).toBe(true);
    }
  });
});

describe("the table's seats in a laid out window", () => {
  const view = { w: 1920, h: 1034 };

  it("stand where the layout puts their panels, in the table's units about the table's centre", () => {
    for (let seats = 2; seats <= 6; seats++) {
      const layout = layOut(seats, view, sizesFor(seats, false), FREE, false) as Layout;
      const arranged = laidArrangement(layout, seats, 0);
      expect(arranged.spots.length, `${seats} players`).toBe(seats);
      arranged.spots.forEach((spot, seat) => {
        const rect = layout.seats[stepsFromBottom(seats, 0, seat)];
        expect(spot, `${seats} players, seat ${seat}`).not.toBeNull();
        // Back in the window's pixels, the panel is the layout's.
        const toWindow = (x: number, y: number) => ({
          x: layout.centre.x + (x - centre.x) * layout.board,
          y: layout.centre.y + (y - centre.y) * layout.board,
        });
        const at = toWindow(spot!.panel.x, spot!.panel.y);
        expect(at.x, `${seats} players, seat ${seat}`).toBeCloseTo(rect.x, 6);
        expect(at.y, `${seats} players, seat ${seat}`).toBeCloseTo(rect.y, 6);
        expect(spot!.panel.w * layout.board, `${seats} players, seat ${seat}`).toBeCloseTo(rect.w, 6);
        expect(spot!.panel.h * layout.board, `${seats} players, seat ${seat}`).toBeCloseTo(rect.h, 6);
        const middle = toWindow(spot!.centre.x, spot!.centre.y);
        expect(middle.x, `${seats} players, seat ${seat}`).toBeCloseTo(rect.x + rect.w / 2, 6);
        expect(middle.y, `${seats} players, seat ${seat}`).toBeCloseTo(rect.y + rect.h / 2, 6);
      });
    }
  });

  it("are slim where the layout's forms say so, yours and the top player's alone", () => {
    for (let seats = 2; seats <= 6; seats++) {
      for (const [slimYou, slimTop] of [[false, false], [true, false], [true, true]]) {
        const layout = { ...(layOut(seats, view, sizesFor(seats, false), FREE, false) as Layout) };
        layout.forms = { ...layout.forms, slimYou, slimTop };
        const arranged = laidArrangement(layout, seats, 0);
        arranged.spots.forEach((spot, seat) => {
          const step = stepsFromBottom(seats, 0, seat);
          const slim = step === 0 ? slimYou : isTop(seats, step) && slimTop;
          expect(spot!.look, `${seats} players, seat ${seat}, forms ${slimYou} ${slimTop}`).toBe(slim ? "slim" : "plaque");
        });
      }
    }
  });

  it("keep the desktop's racks, played cards and lead marks, which the table's own units place", () => {
    for (let seats = 2; seats <= 6; seats++) {
      const layout = layOut(seats, view, sizesFor(seats, false), FREE, false) as Layout;
      const whole = desktopArrangement(seats, 0);
      const laid = laidArrangement(layout, seats, 0);
      expect(laid.playedHeight).toBe(whole.playedHeight);
      laid.spots.forEach((spot, seat) => {
        expect(spot!.rack).toEqual(whole.spots[seat]!.rack);
        expect(spot!.played).toEqual(whole.spots[seat]!.played);
        expect(spot!.leadMark).toEqual(whole.spots[seat]!.leadMark);
        expect(spot!.human).toBe(whole.spots[seat]!.human);
      });
    }
  });

  it("put your own seat at the bottom, whichever it is", () => {
    const layout = layOut(4, view, sizesFor(4, false), FREE, false) as Layout;
    const arranged = laidArrangement(layout, 4, 2);
    expect(arranged.spots.map((spot) => spot!.human)).toEqual([false, false, true, false]);
    expect(arranged.spots[2]!.rack).toBeNull();
    expect(layout.centre.y + (arranged.spots[2]!.panel.y - centre.y) * layout.board).toBeCloseTo(layout.seats[0].y, 6);
  });
});

describe("a game that is watched", () => {
  // The fullest rack's far edge from the table's centre, in table units: the bottom player has one in place of a hand.
  const rack = extent(8)!;
  const rackEnd = rackRadius + rack.y + rack.h;

  it("has a layout in every window, with the bottom player's card clear of their cards and of everything else", () => {
    for (const view of VIEWS) {
      for (let seats = 2; seats <= 6; seats++) {
        for (const wide of [false, true]) {
          const where = `${seats} players${wide ? " with long names" : ""} in ${view.w} by ${view.h}`;
          const layout = layOut(seats, view, sizesFor(seats, wide), FREE, false, true) as Layout;
          expect(layout, where).not.toBeNull();
          const bottom = layout.seats[0];
          expect(bottom.y, where).toBeGreaterThanOrEqual(layout.centre.y + rackEnd * layout.board);
          expect(bottom.y + bottom.h, where).toBeLessThanOrEqual(view.h - 8 + 0.01);
          for (const [name, rect] of panelsOf(layout)) {
            expect(apart(bottom, rect, 6 - 1e-6), `the bottom player and ${name}, ${where}`).toBe(true);
          }
        }
      }
    }
  });

  it("puts seat 0 at the bottom with a rack, and nobody at the table as you", () => {
    for (let seats = 2; seats <= 6; seats++) {
      const layout = layOut(seats, { w: 1920, h: 1034 }, sizesFor(seats, false), FREE, false, true) as Layout;
      const arranged = laidArrangement(layout, seats, -1);
      expect(arranged.spots.every((spot) => spot !== null && !spot.human && spot.rack !== null), `${seats} players`).toBe(true);
      expect(layout.centre.y + (arranged.spots[0]!.panel.y - centre.y) * layout.board, `${seats} players`).toBeCloseTo(layout.seats[0].y, 6);
    }
  });

  it("is not the layout of the same table with you at it", () => {
    const view = { w: 1920, h: 904 };
    const yours = layOut(3, view, sizesFor(3, false), FREE, false) as Layout;
    const watched = layOut(3, view, sizesFor(3, false), FREE, false, true) as Layout;
    expect(watched).not.toBe(yours);
    expect(yours.seats[0].y).toBeLessThan(yours.centre.y + rackEnd * yours.board);
  });
});

describe("the panels' sizes kept", () => {
  const sizes = sizesFor(4, false);

  it("take each size the larger of the two, width and height apart", () => {
    const wider = { ...sizes, scores: { w: 300, h: 100 }, strip: { w: 500, h: 140 } };
    const grown = grownSizes(sizes, wider);
    expect(grown.scores).toEqual({ w: 300, h: sizes.scores.h });
    expect(grown.strip).toEqual({ w: 560, h: 140 });
    expect(grown.trick).toEqual(sizes.trick);
  });

  it("never take a size back", () => {
    const smaller = { ...sizes, trick: { w: 10, h: 10 }, round: { w: 1, h: 1 } };
    expect(grownSizes(sizes, smaller)).toEqual(sizes);
    expect(grownSizes(smaller, sizes)).toEqual(sizes);
  });
});

describe("what the edge panels are wanted to do", () => {
  const open = { scoresOpen: true, trickShown: true };
  const shut = { scoresOpen: false, trickShown: false };

  it("is the player's choice, where there is one, and the layout's to settle where there is none", () => {
    expect(wantedFor({ scores: null, trick: null }, null, false)).toEqual(FREE);
    expect(wantedFor({ scores: false, trick: true }, open, false)).toEqual({ scoresOpen: false, trickShown: true, mayOpen: true, mayShow: true });
  });

  it("lets nothing open in a drag that was shut before it, and leaves what was open to close", () => {
    expect(wantedFor({ scores: null, trick: null }, shut, true)).toMatchObject({ mayOpen: false, mayShow: false });
    expect(wantedFor({ scores: null, trick: null }, open, true)).toMatchObject({ mayOpen: true, mayShow: true });
    expect(wantedFor({ scores: null, trick: null }, { scoresOpen: true, trickShown: false }, true)).toMatchObject({ mayOpen: true, mayShow: false });
  });

  it("holds a choice through a drag, which only closes or keeps the panels nobody chose about", () => {
    expect(wantedFor({ scores: true, trick: false }, shut, true)).toMatchObject({ scoresOpen: true, trickShown: false });
  });

  it("has no drag for the first layout of a table, which has nothing before it", () => {
    expect(wantedFor({ scores: null, trick: null }, null, true)).toEqual(FREE);
  });
});
