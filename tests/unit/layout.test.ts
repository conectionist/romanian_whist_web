import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { FREE, ICON_BUTTON, LEAST_VIEW, ROW_PANEL, SLIM_PANEL, WIDEST_FAN, layOut, layOutUnruled, scalesFor, wantedFor, type Layout, type Sizes, type Wanted } from "../../src/table/geometry/layout";
import { extent } from "../../src/table/geometry/rack";
import { isTop, stepsFromBottom } from "../../src/table/geometry/seats";
import { desktopArrangement, laidArrangement, yourCardTop } from "../../src/table/geometry/spots";
import { grownSizes } from "../../src/table/renderer";
import { fitFor, type Fit } from "../../src/table/view";
import { bottomPanel, centre, fitBox, handCardHeight, panelSize, rackRadius, trumpTraySize, woodRadius, type Rect, type Size } from "../../src/table/space";
import { differences, startOf } from "./support/halfRule";

// The tests go through thousands of tables, which takes a slow machine more than the usual five seconds.
vi.setConfig({ testTimeout: 60_000 });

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
    expect(layout.forms).toEqual({ slimTop: true, slimYou: true, icons: false, rowYou: false });
    expect(layout.seats[1].w / SLIM_PANEL.w).toBeCloseTo(layout.scales.top, 9);
    expect(layout.seats[1].h / SLIM_PANEL.h).toBeCloseTo(layout.scales.top, 9);
    expect(layout.seats[0].w / SLIM_PANEL.w).toBeCloseTo(layout.scales.you, 9);
    expect(layout.history.w).toBeCloseTo(201 * layout.scales.button, 9);

    const icons = layOut(3, { w: 1366, h: 640 }, sizesFor(3, false), FREE, false) as Layout;
    expect(icons.forms.icons).toBe(true);
    expect(icons.history.w).toBeCloseTo(ICON_BUTTON.w * icons.scales.button, 9);
    expect(icons.history.h).toBeCloseTo(ICON_BUTTON.h * icons.scales.button, 9);

    const whole = layOut(2, { w: 1920, h: 1034 }, sizesFor(2, false), FREE, false) as Layout;
    expect(whole.forms).toEqual({ slimTop: false, slimYou: false, icons: false, rowYou: false });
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

describe("your card on the whole table", () => {
  const under = WIDEST_FAN.y + WIDEST_FAN.h;

  it("stands under your hand where the view has the room, and over the foot of it where it has not", () => {
    for (const [w, h] of [[820, 1134], [744, 1087], [701, 954], [390, 798], [320, 522]]) {
      expect(yourCardTop(fitFor({ w, h }) as Fit, h, 1), `${w} by ${h}`).toBeGreaterThan(under);
    }
    // A finger's hand reaches further down, and your card with it.
    expect(yourCardTop(fitFor({ w: 390, h: 798 }) as Fit, 798, 2) - 1024).toBeCloseTo(2 * (under - 1024) + 12, 6);
    for (const [w, h] of [[800, 454], [1366, 640], [1920, 1034], [701, 680]]) {
      expect(yourCardTop(fitFor({ w, h }) as Fit, h, 1), `${w} by ${h}`).toBe(bottomPanel.y);
    }
  });

  it("leaves a finger's bids their room under it where it is under your hand", () => {
    for (let h = 400; h <= 1400; h += 7) {
      const fit = fitFor({ w: 820, h }) as Fit;
      const top = yourCardTop(fit, h, 1);
      const foot = fit.y + (top + panelSize.h - fitBox.y) * fit.scale;
      expect(foot + (top > under ? 90 : 0), `${h} high`).toBeLessThanOrEqual(h);
    }
  });

  it("moves no other seat, and none of a game that is watched", () => {
    const usual = desktopArrangement(4, 0);
    const lowered = desktopArrangement(4, 0, 1200);
    expect(lowered.spots[0]!.panel).toEqual({ ...usual.spots[0]!.panel, y: 1200 });
    expect(lowered.spots.slice(1)).toEqual(usual.spots.slice(1));
    expect(desktopArrangement(4, -1, 1200)).toEqual(desktopArrangement(4, -1));
  });
});

describe("a game that is watched", () => {
  // The fullest rack's far edge from the table's centre, in table units: the bottom player has one in place of a hand.
  const rack = extent(8)!;
  const rackEnd = rackRadius + rack.y + rack.h;

  it("has a layout in every window, with the bottom player's card clear of their cards and of everything else, up to five players", () => {
    for (const view of VIEWS) {
      for (let seats = 2; seats <= 5; seats++) {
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

  it("is laid out with six players as the game you play, whose table is larger in a window near square", () => {
    const square = [
      { w: 1366, h: 978 },
      { w: 1400, h: 1004 },
      { w: 1600, h: 1154 },
    ];
    for (const view of [...VIEWS, ...square]) {
      for (const wide of [false, true]) {
        for (const finger of [false, true]) {
          const where = `${wide ? "long names" : "short names"}, ${finger ? "a finger" : "a mouse"}, ${view.w} by ${view.h}`;
          const yours = layOut(6, view, sizesFor(6, wide), FREE, finger);
          expect(yours, where).not.toBeNull();
          expect(layOut(6, view, sizesFor(6, wide), FREE, finger, true), where).toEqual(yours);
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

// Windows just under the desktop's least, by a mouse: from 0.85 of the line up to it, k being the smaller of the window's
// width over 1366 and its height over 686. The views are what the windows leave under the menu bar.
const underLine = (w: number, h: number) => {
  const k = Math.min(w / 1366, h / 686);
  return k >= 0.85 && k < 1;
};

const UNDER_WINDOWS: [number, number][] = [
  [1366, 685],
  [1366, 670],
  [1366, 650],
  [1366, 630],
  [1366, 620],
  [1366, 610],
  [1366, 600],
  [1366, 590],
  [1280, 720],
  [1280, 650],
  [1280, 600],
  [1200, 640],
  [1200, 610],
  [1162, 584],
  [1162, 650],
  [1162, 1300],
];
// And a grid across the region.
for (const w of [1162, 1300, 1500, 1920]) {
  for (const h of [584, 700, 900, 1300]) {
    if (underLine(w, h) && !UNDER_WINDOWS.some(([a, b]) => a === w && b === h)) {
      UNDER_WINDOWS.push([w, h]);
    }
  }
}

interface LowCase {
  window: [number, number];
  view: Size;
  seats: number;
  wide: boolean;
  watched: boolean;
  sizes: Sizes;
  layout: Layout;
  where: string;
}

// Every table in every window just under the line, played and watched, with short names and with the longest, laid out
// as a mouse's, with the last form allowed. Made once, for every test that goes through them.
let lowCases: LowCase[] | null = null;

function everyLowCase(): LowCase[] {
  lowCases ??= [...makeLowCases()];
  return lowCases;
}

function* makeLowCases(): Generator<LowCase> {
  for (const window of UNDER_WINDOWS) {
    const view = { w: window[0], h: window[1] - 46 };
    for (const watched of [false, true]) {
      for (let seats = 2; seats <= 6; seats++) {
        for (const wide of [false, true]) {
          const sizes = sizesFor(seats, wide);
          const where = `${seats} players${wide ? " with long names" : ""}${watched ? ", watched," : ""} in ${window[0]} by ${window[1]}`;
          const layout = layOut(seats, view, sizes, FREE, false, watched, true);
          expect(layout, where).not.toBeNull();
          yield { window, view, seats, wide, watched, sizes, layout: layout as Layout, where };
        }
      }
    }
  }
}

describe("the last form, for a mouse's window just under the line", () => {
  it("is tried only where the desktop's rules fit nothing, and is the desktop's layout wherever they fit", () => {
    let low = 0;
    for (const { view, seats, watched, sizes, layout, where } of everyLowCase()) {
      const desktop = layOut(seats, view, sizes, FREE, false, watched);
      if (desktop !== null) {
        expect(layout.low, where).toBe(false);
        expect(layout, where).toEqual(desktop);
      } else {
        expect(layout.low, where).toBe(true);
        low++;
      }
    }
    expect(low, "some windows need the last form").toBeGreaterThan(50);
  });

  it("is not asked for unless the caller does, so that the desktop's rules answer alone", () => {
    const sizes = sizesFor(4, false);
    expect(layOut(4, { w: 1366, h: 604 }, sizes, FREE, false)).toBeNull();
    const last = layOut(4, { w: 1366, h: 604 }, sizes, FREE, false, false, true) as Layout;
    expect(last.low).toBe(true);
    expect(layOut(4, { w: 1366, h: 640 }, sizes, FREE, false, false, true)?.low).toBe(false);
  });

  it("is never a finger's", () => {
    for (const [width, height] of [
      [1366, 650],
      [1280, 720],
      [1280, 600],
      [1200, 610],
      [1162, 584],
    ]) {
      const view = { w: width, h: height - 46 };
      for (let seats = 2; seats <= 6; seats++) {
        for (const watched of [false, true]) {
          const sizes = sizesFor(seats, true);
          const finger = layOut(seats, view, sizes, FREE, true, watched, true);
          const where = `${seats} players${watched ? ", watched," : ""} in ${width} by ${height}`;
          expect(finger?.low ?? false, where).toBe(false);
          expect(finger, where).toEqual(layOut(seats, view, sizes, FREE, true, watched));
        }
      }
    }
  });

  it("fits every table in every window of the region, with its panels apart and your card inside, 8 pixels in", () => {
    for (const { view, layout, where } of everyLowCase()) {
      for (const [name, rect] of panelsOf(layout)) {
        expect(rect.x, `${name}, ${where}`).toBeGreaterThanOrEqual(-1e-9);
        expect(rect.y, `${name}, ${where}`).toBeGreaterThanOrEqual(-1e-9);
        expect(rect.x + rect.w, `${name}, ${where}`).toBeLessThanOrEqual(view.w + 1e-9);
        expect(rect.y + rect.h, `${name}, ${where}`).toBeLessThanOrEqual(view.h + 1e-9);
      }
      layout.seats.forEach((rect, at) => {
        expect(rect.x, `seat ${at}, ${where}`).toBeGreaterThanOrEqual(8 - 0.01);
        expect(rect.y, `seat ${at}, ${where}`).toBeGreaterThanOrEqual(8 - 0.01);
        expect(rect.x + rect.w, `seat ${at}, ${where}`).toBeLessThanOrEqual(view.w - 8 + 0.01);
        expect(rect.y + rect.h, `seat ${at}, ${where}`).toBeLessThanOrEqual(view.h - 8 + 0.01);
      });
      const panels = [...panelsOf(layout), ["your card", layout.seats[0]] as [string, Rect]];
      panels.forEach(([name, rect], at) => {
        for (const [other, near] of panels.slice(at + 1)) {
          const ownTab = [name, other].sort().join("/");
          if (ownTab === "score tab/scores" || ownTab === "trick panel/trick tab") {
            continue;
          }
          expect(apart(rect, near, 6 - 1e-6), `${name} and ${other}, ${where}`).toBe(true);
        }
        if (name !== "your card") {
          expect(apart(rect, layout.fan, 6 - 1e-6), `${name} and your hand, ${where}`).toBe(true);
        }
      });
    }
  });

  it("keeps the other players' cards off the wood", () => {
    for (const { layout, where } of everyLowCase()) {
      const wood = woodRadius * layout.board;
      layout.seats.slice(1).forEach((card, at) => {
        const near = { x: Math.min(Math.max(layout.centre.x, card.x), card.x + card.w), y: Math.min(Math.max(layout.centre.y, card.y), card.y + card.h) };
        expect(Math.hypot(near.x - layout.centre.x, near.y - layout.centre.y), `seat ${at + 1}, ${where}`).toBeGreaterThanOrEqual(wood);
      });
    }
  });

  it("draws every text at its least size, and the table no smaller than 0.35 a unit", () => {
    let small = 0;
    for (const { layout, where } of everyLowCase()) {
      if (!layout.low) {
        continue;
      }
      const s = layout.scales;
      expect(s.squeeze, where).toBe(0);
      for (const [what, pixels, least] of [
        ["the edge panels' text", s.trick * 17, 15],
        ["the round panel's text", s.round * 14.5, 15],
        ["the buttons' text", s.button * 21, 15],
        ["the top player's card", s.top * 19, 15],
        ["the names", s.seat * 25, 22],
        ["your name", s.you * 25, 22],
        ["the question", s.strip * 34, 22],
        ["your cards", s.hand * 225, 115],
      ] as const) {
        expect(pixels, `${what}, ${where}`).toBeCloseTo(least, 9);
      }
      expect(layout.forms, where).toEqual({ slimTop: true, slimYou: true, icons: true, rowYou: expect.any(Boolean) });
      expect(layout.board, where).toBeGreaterThanOrEqual(0.35 - 1e-9);
      small += layout.board < 0.4 ? 1 : 0;
    }
    expect(small, "the table goes below 0.40 where it must").toBeGreaterThan(0);
  });

  it("starts your card at least 0.55 of a card's height down your hand: half of each card shows, the rank and suit, which end at 0.246, with it", () => {
    let slim = 0;
    let row = 0;
    for (const { layout, watched, where } of everyLowCase()) {
      if (!layout.low || watched) {
        continue;
      }
      const card = handCardHeight * layout.scales.hand;
      // The outer cards stand a little lower than the middle ones, which the extra 0.05 is for.
      expect(startOf(layout), where).toBeGreaterThanOrEqual(0.55 - 1e-6);
      expect(layout.seats[0].y - layout.fan.y, where).toBeGreaterThan(0.246 * card);
      if (layout.forms.rowYou) {
        row++;
      } else {
        slim++;
      }
    }
    expect(row, "the one-row card is needed in most of the region").toBeGreaterThan(100);
    expect(slim, "and the slim card is kept, lowered, where it reaches the line").toBeGreaterThan(0);
  });

  it("keeps the slim card, lowered with the table where it was, where that reaches the line, and gives the one row only where it cannot", () => {
    let lowered = 0;
    for (const { view, seats, wide, watched, layout, where } of everyLowCase()) {
      if (!layout.low || watched) {
        continue;
      }
      const unruled = layOutUnruled(false, seats, view, sizesFor(seats, wide), FREE, watched, layout.question) as Layout;
      const need = 0.25 * handCardHeight * layout.scales.hand;
      const room = view.h - 8 - (unruled.seats[0].y + unruled.seats[0].h);
      if (layout.forms.rowYou) {
        // The slim card is lowered 2 pixels at a time: there is no room for the least lowering that reaches the line, but for
        // a step of it.
        expect(room, `${where}: the room under its slim card`).toBeLessThan(need + 2);
        continue;
      }
      lowered++;
      expect(layout.seats[0].w, where).toBeCloseTo(unruled.seats[0].w, 9);
      expect(layout.seats[0].y - unruled.seats[0].y, where).toBeGreaterThanOrEqual(need - 1e-6);
      expect(layout.seats[0].y - unruled.seats[0].y, where).toBeLessThanOrEqual(room + 1e-6);
    }
    expect(lowered, "some window has the room").toBeGreaterThan(0);
  });

  it("is one row, 259 by 46 units at the least size of the names, centred and 8 pixels from the window's foot", () => {
    for (const { view, layout, watched, where } of everyLowCase()) {
      if (!layout.low || watched || !layout.forms.rowYou) {
        continue;
      }
      const row = layout.seats[0];
      expect(row.w, where).toBeCloseTo((ROW_PANEL.w * 22) / 25, 9);
      expect(row.h, where).toBeCloseTo((ROW_PANEL.h * 22) / 25, 9);
      expect(row.x + row.w / 2, where).toBeCloseTo(view.w / 2, 9);
      expect(row.y + row.h, where).toBeCloseTo(view.h - 8, 9);
      // It is no taller than the slim card, and starts further down the fan than the rule asks, with room to spare.
      expect(row.h, where).toBeLessThan((SLIM_PANEL.h * 22) / 25);
      expect(startOf(layout), where).toBeGreaterThanOrEqual(0.6);
    }
  });

  it("is drawn as a row, in the table's units about its centre, where your card is the one row, and as a slim card otherwise", () => {
    let rows = 0;
    for (const { seats, watched, layout, where } of everyLowCase()) {
      if (!layout.low || watched) {
        continue;
      }
      const arrangement = laidArrangement(layout, seats, 0);
      expect(arrangement.spots[0]!.look, where).toBe(layout.forms.rowYou ? "row" : "slim");
      arrangement.spots.slice(1).forEach((spot, at) => expect(spot?.look, `seat ${at + 1}, ${where}`).not.toBe("row"));
      if (layout.forms.rowYou) {
        rows++;
        // The arrangement draws the panel in the table's units about its centre, where the layout has it in the window's.
        expect(arrangement.spots[0]!.panel.w * layout.board, where).toBeCloseTo(layout.seats[0].w, 6);
      }
    }
    expect(rows).toBeGreaterThan(100);
  });

  it("moves nothing but your card for it: the table, the other cards, the panels, the strip and the hand are as they are without the rule", () => {
    let kept = 0;
    for (const { view, seats, wide, watched, layout, where } of everyLowCase()) {
      if (!layout.low) {
        continue;
      }
      const unruled = layOutUnruled(false, seats, view, sizesFor(seats, wide), FREE, watched, layout.question) as Layout;
      expect(differences(layout, unruled), where).toEqual([]);
      // A watched game has no hand to show, and so no row and no lowering.
      if (watched) {
        expect(layout, where).toEqual(unruled);
      }
      kept += layout.seats[0].y === unruled.seats[0].y ? 1 : 0;
    }
    expect(kept, "a watched game's card stays").toBeGreaterThan(20);
  });

  it("lets your hand run past the window's foot, which counts neither for the table's height nor for centring it", () => {
    let past = 0;
    for (const { view, seats, wide, layout, watched, where } of everyLowCase()) {
      if (!layout.low || watched) {
        continue;
      }
      // For the gaps between panels the fan ends at the window's foot.
      expect(layout.fan.y + layout.fan.h, where).toBeLessThanOrEqual(view.h + 1e-9);
      past += layout.fan.y + WIDEST_FAN.h * layout.scales.hand > view.h ? 1 : 0;

      // The table and the cards round it stand in the middle of the view's height, and fit it, as they do without the rule:
      // your card is the slim one that the table was centred with.
      const unruled = layOutUnruled(false, seats, view, sizesFor(seats, wide), FREE, watched, layout.question) as Layout;
      const wood = woodRadius * layout.board;
      const tops = [layout.centre.y - wood, ...unruled.seats.map((rect) => rect.y)];
      const feet = [layout.centre.y + wood, ...unruled.seats.map((rect) => rect.y + rect.h)];
      expect((Math.min(...tops) + Math.max(...feet)) / 2, where).toBeCloseTo(view.h / 2, 6);
      expect(Math.max(...feet) - Math.min(...tops), where).toBeLessThanOrEqual(view.h - 16 + 1e-6);
    }
    expect(past, "the hand does run past the foot").toBeGreaterThan(20);
  });

  it("moves a side card that touches a corner panel down until it is clear of it by the gap, its inner edge just outside the rim", () => {
    let moved = 0;
    for (const { layout, seats, where } of everyLowCase()) {
      if (!layout.low) {
        continue;
      }
      const buttons = { x: layout.history.x, y: layout.history.y, w: layout.lastTrick.x + layout.lastTrick.w - layout.history.x, h: Math.max(layout.history.h, layout.lastTrick.h) };
      const rim = (woodRadius + 22) * layout.board;
      layout.seats.forEach((card, at) => {
        if (at === 0 || isTop(seats, at)) {
          return;
        }
        for (const corner of [layout.round, buttons]) {
          if (Math.abs(card.y - (corner.y + corner.h + 6.01)) > 1e-6) {
            continue;
          }
          moved++;
          // The corner panel is cleared, and the card's nearest point to the table's middle is on the rim.
          expect(apart(card, corner, 6), `seat ${at}, ${where}`).toBe(true);
          const near = { x: Math.min(Math.max(layout.centre.x, card.x), card.x + card.w), y: Math.min(Math.max(layout.centre.y, card.y), card.y + card.h) };
          expect(Math.hypot(near.x - layout.centre.x, near.y - layout.centre.y), `seat ${at}, ${where}`).toBeCloseTo(rim, 6);
        }
      });
    }
    expect(moved, "some card has to move").toBeGreaterThan(0);
  });

  it("gives the strip its 12 pixels of room, or drops its question, which is asked first", () => {
    let bare = 0;
    for (const { seats, view, watched, sizes, layout, where } of everyLowCase()) {
      if (!layout.low || watched) {
        continue;
      }
      const trayBottom = layout.centre.y + (trumpTraySize(seats).h / 2) * layout.board;
      const room = layout.fan.y - trayBottom - layout.strip.h;
      expect(room, where).toBeGreaterThanOrEqual(12 - 1e-9);
      expect(layout.strip.h, where).toBeCloseTo((layout.question ? 134 : 84) * layout.scales.strip, 9);
      if (!layout.question) {
        bare++;
        // With the bare strip as tall as the one with its question, nothing fits either: the question is dropped only
        // for want of room.
        expect(layOut(seats, view, { ...sizes, stripBare: sizes.strip }, FREE, false, false, true), where).toBeNull();
      }
    }
    expect(bare, "the strip drops its question in some windows").toBeGreaterThan(0);
  });

  it("keeps no room for a hand or a strip in a watched game, and puts the bottom player's card just outside the rim", () => {
    let low = 0;
    for (const { layout, watched, where } of everyLowCase()) {
      if (!layout.low || !watched) {
        continue;
      }
      low++;
      const rim = (woodRadius + 22) * layout.board;
      expect(layout.seats[0].y, where).toBeCloseTo(layout.centre.y + rim, 6);
      expect(layout.seats[0].x + layout.seats[0].w / 2, where).toBeCloseTo(layout.centre.x, 6);
      // The hand is nowhere, and the strip, which nobody is asked for, is in no one's way.
      expect(layout.fan.y, where).toBeGreaterThan(1e5);
      for (const value of Object.values(layout.strip)) {
        expect(Number.isFinite(value), where).toBe(true);
      }
    }
    expect(low, "a watched game needs the last form in some windows").toBeGreaterThan(20);
  });

  it("remembers its answer as the others', and asks again for another window", () => {
    const sizes = sizesFor(3, false);
    const first = layOut(3, { w: 1280, h: 600 }, sizes, FREE, false, false, true);
    expect(layOut(3, { w: 1280, h: 600 }, { ...sizes }, { ...FREE }, false, false, true)).toBe(first);
    expect(layOut(3, { w: 1280, h: 600 }, sizes, FREE, false, false, false)).not.toBe(first);
    expect(layOut(3, { w: 1280, h: 601 }, sizes, FREE, false, false, true)).not.toBe(first);
  });
});

// The answers of tools/last_form.py, the same rules written apart in Python, for windows just under the desktop's
// least. The tool's first lines say what is in a row.
type Row = [number, number, number, number, number, "D" | "U" | "B" | "W" | "X", number?, string?, number?, number?, number?];
const trial = (JSON.parse(readFileSync(new URL("./fixtures/lastForm.json", import.meta.url), "utf8")) as { rows: Row[] }).rows;

describe("the last form against a trial of the same rules", () => {
  it("holds the trial's rows", () => {
    expect(trial.length).toBe(520);
    expect(trial.filter((row) => row[5] === "X").length).toBe(0);
    expect(trial.filter((row) => row[5] === "U" || row[5] === "B" || row[5] === "W").length).toBeGreaterThan(300);
    // Where your card is the one-row card, and where it is a slim one lowered for the rule.
    expect(trial.filter((row) => row[10] === 1).length).toBeGreaterThan(100);
    expect(trial.filter((row) => (row[5] === "U" || row[5] === "B") && row[10] === 0).length).toBeGreaterThan(0);
  });

  it("agrees on which rules fit, the table's scale to a step, and which edge panels open", () => {
    let same = 0;
    for (const [seats, width, height, wide, watched, kind, board, open, centreY, yours, row] of trial) {
      const where = `${seats} players${wide ? " with long names" : ""}${watched ? ", watched," : ""} in ${width} by ${height}`;
      const layout = layOut(seats, { w: width, h: height - 46 }, sizesFor(seats, wide === 1), FREE, false, watched === 1, true) as Layout;
      expect(layout, where).not.toBeNull();
      const got = !layout.low ? "D" : watched ? "W" : layout.question ? "U" : "B";
      expect(got, where).toBe(kind);
      // The two programs step the table's scale by the same 0.002; a gap of exactly 6 pixels may fall either side of
      // the rounding in one of them, and then they differ by a step.
      expect(Math.abs(layout.board - (board as number)), where).toBeLessThanOrEqual(0.002 + 1e-5);
      if (Math.abs(layout.board - (board as number)) < 1e-5) {
        same++;
        expect(`${Number(layout.scoresOpen)}${Number(layout.trickShown)}`, where).toBe(open);
        expect(layout.centre.y, where).toBeCloseTo(centreY as number, 2);
        expect(layout.seats[0].y, where).toBeCloseTo(yours as number, 2);
        expect(Number(layout.forms.rowYou), `${where}: the one row`).toBe(row);
      }
    }
    expect(same, "almost every row agrees exactly").toBeGreaterThanOrEqual(trial.length - 3);
  });
});
