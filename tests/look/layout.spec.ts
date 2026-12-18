import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { flightStart } from "./flight";
import { fanBounds } from "../../src/table/geometry/hand";
import { isTop, stepsFromBottom } from "../../src/table/geometry/seats";

const HERE = dirname(fileURLToPath(import.meta.url));
const LOOK = join(HERE, "../../libs/romanian_whist_server/protocol/look");
// The tables for two and for bidding with eight cards are the web app's own, and the others are the server's.
const OWN_SHOTS = ["table-2-players", "table-bidding-8"];
const stateOf = (name: string) => JSON.parse(readFileSync(join(OWN_SHOTS.includes(name) ? join(HERE, "fixtures") : LOOK, `${name}.json`), "utf8")).state;

// The desktop's table laid out for a window that holds it, and in its last form for a mouse's window just under that,
// measured in the browser, where the sizes and scales are real. Nothing may touch anything else, the text stays
// readable, and a window that is dragged re-places all of it.

interface Box {
  name: string;
  x: number;
  y: number;
  r: number;
  b: number;
}

interface Measured {
  panels: Box[];
  // What the panels keep clear of.
  others: Box[];
  strip: Box | null;
  form: string | undefined;
  tray: Box | null;
  hand: Box | null;
  yours: Box | null;
  // Your panel lies over your cards, which may run past the window's foot: the last form.
  last: boolean;
  cards: Box[];
  // Text as the eye has it: its size in the window's pixels.
  text: Record<string, number[]>;
  names: { seat: number; size: number }[];
}

async function open(page: Page, shot: string, language: string, query = ""): Promise<void> {
  await page.goto(`/look.html?shot=${shot}&lang=${language}${query}`);
  await page.waitForSelector("body[data-ready]");
  await expect(page.locator(".window")).toHaveAttribute("data-layout", "desktop");
  await expect(page.locator(".view")).toHaveAttribute("data-fit", "laid");
}

async function measure(page: Page): Promise<Measured> {
  return page.evaluate(() => {
    const box = (name: string, node: Element): Box => {
      const b = node.getBoundingClientRect();
      return { name, x: b.x, y: b.y, r: b.right, b: b.bottom };
    };
    const shown = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector)).filter((node) => node.getClientRects().length > 0);
    // How much larger than its own units a node is drawn, by the transforms above it.
    const scaleOf = (node: HTMLElement) => (node.offsetWidth === 0 ? 1 : node.getBoundingClientRect().width / node.offsetWidth);
    const sizes = (selector: string) => shown(selector).map((node) => parseFloat(getComputedStyle(node).fontSize) * scaleOf(node));
    const strip = document.querySelector(".bidstrip:not([hidden])");
    const tray = document.querySelector(".trump-tray");
    const cards = shown(".hand .hcard:not([hidden])").map((card) => box("a card of your hand", card));
    const fan = cards.length === 0 ? null : { name: "your hand", x: Math.min(...cards.map((c) => c.x)), y: Math.min(...cards.map((c) => c.y)), r: Math.max(...cards.map((c) => c.r)), b: Math.max(...cards.map((c) => c.b)) };
    return {
      panels: [
        ...shown(".corner-buttons .btn").map((node) => box(`button ${node.getAttribute("data-button")}`, node)),
        ...shown(".roundpanel").map((node) => box("round panel", node)),
        ...shown(".edge > .panel").map((node) => box(node.classList.contains("score") ? "scores" : "trick panel", node)),
        ...shown(".edge-tab").map((node) => box(`${node.parentElement!.getAttribute("data-edge")} tab`, node)),
      ],
      others: [
        ...shown(".seat:not([hidden])").map((node) => box(`seat ${node.getAttribute("data-seat")}`, node)),
        ...shown(".trump-tray").map((node) => box("tray", node)),
        ...shown(".trick .card").map((node) => box("a played card", node)),
        ...shown(".rack").map((node) => box("a rack", node)),
      ],
      strip: strip === null ? null : box("bid strip", strip),
      form: (strip as HTMLElement | null)?.dataset.form,
      tray: tray === null ? null : box("tray", tray),
      hand: fan,
      yours: (() => {
        const mine = document.querySelector('.seat[data-seat="0"]');
        return mine === null ? null : box("your panel", mine);
      })(),
      last: document.querySelector('.seat[data-seat="0"]')?.classList.contains("through") === true,
      cards,
      text: {
        scores: sizes(".score .cell.number"),
        trick: sizes(".trickpanel .tp-row"),
        round: sizes(".roundpanel .rp-sub"),
        buttons: sizes(".corner-buttons .btn:not(.icon)"),
        question: sizes(".bidstrip .bid-question"),
      },
      names: shown(".seat:not([hidden])").map((node) => {
        const name = node.querySelector<HTMLElement>(".name-text")!;
        return { seat: Number(node.getAttribute("data-seat")), size: parseFloat(getComputedStyle(name).fontSize) * scaleOf(name) };
      }),
    };
  });
}

// Folds the scores and hides the trick panel by their tabs, whichever is open.
async function fold(page: Page): Promise<void> {
  for (const edge of ["right", "left"]) {
    const tab = page.locator(`.edge[data-edge="${edge}"] .edge-tab`);
    if ((await tab.getAttribute("aria-expanded")) === "true") {
      await tab.click();
    }
  }
}

const overlap = (a: Box, b: Box) => a.x < b.r - 1e-6 && b.x < a.r - 1e-6 && a.y < b.b - 1e-6 && b.y < a.b - 1e-6;

// A tab stands against its own panel, overlapping its edge by a hair on purpose.
const OWN: Record<string, string> = { "left tab": "trick panel", "right tab": "scores" };

function touching(m: Measured): string[] {
  const found: string[] = [];
  m.panels.forEach((a, at) => {
    for (const b of m.panels.slice(at + 1)) {
      if (overlap(a, b) && OWN[a.name] !== b.name && OWN[b.name] !== a.name) {
        found.push(`${a.name} and ${b.name}`);
      }
    }
    for (const b of m.others) {
      if (overlap(a, b)) {
        found.push(`${a.name} and ${b.name}`);
      }
    }
    if (m.hand !== null && overlap(a, m.hand)) {
      found.push(`${a.name} and your hand`);
    }
    if (m.strip !== null && overlap(a, m.strip)) {
      found.push(`${a.name} and the bid strip`);
    }
  });
  // Your panel stands over your hand on purpose, but no other seat touches the hand.
  for (const seat of m.others) {
    if (seat.name.startsWith("seat ") && seat.name !== "seat 0" && m.hand !== null && overlap(seat, m.hand)) {
      found.push(`${seat.name} and your hand`);
    }
  }
  return found;
}

const MOUSE: [number, number][] = [
  [1366, 686],
  [1366, 768],
  [1440, 790],
  [1536, 730],
  [1920, 950],
  [1920, 1080],
  [2560, 1300],
];
// Under 1366 by 686 but not under 0.85 of it either way, where a mouse has the table laid out too.
const UNDER: [number, number][] = [
  [1366, 685],
  [1366, 650],
  [1366, 600],
  [1280, 720],
  [1280, 650],
  [1200, 610],
  [1162, 584],
];
const TOUCH: [number, number][] = [[1366, 1024]];

const SHOTS: [number, string][] = [
  [2, "table-2-players"],
  [3, "table-3-players"],
  [4, "table-4-players"],
  [5, "table-5-players"],
  [6, "table-6-players"],
];

const within = (sizes: number[], least: number, most: number) => sizes.every((size) => size >= least - 0.06 && size <= most + 0.06);

for (const [pointer, windows] of [
  ["a mouse", [...MOUSE, ...UNDER]],
  ["a finger", TOUCH],
] as const) {
  for (const [width, height] of windows) {
    test.describe(`the laid out table at ${width} by ${height} with ${pointer}`, () => {
      test.use({ viewport: { width, height }, hasTouch: pointer === "a finger", isMobile: pointer === "a finger" });

      for (const language of ["en", "ro"]) {
        for (const [players, shot] of SHOTS) {
          test(`keeps its panels, tabs and players apart with ${players} players in ${language}, open and folded, in text that reads`, async ({ page }) => {
            await open(page, shot, language);
            const opened = await measure(page);
            // The trick panel is hidden where the layout has no room for it, as the desktop's is, and its tab stays.
            expect(opened.panels.map((box) => box.name).filter((name) => name !== "trick panel").sort()).toEqual(["button history", "button last-trick", "left tab", "right tab", "round panel", "scores"]);
            expect(touching(opened), "open").toEqual([]);
            for (const box of [...opened.panels, ...opened.others, ...(opened.hand === null ? [] : [opened.hand])]) {
              expect(box.x, `${box.name} left`).toBeGreaterThanOrEqual(-0.5);
              expect(box.y, `${box.name} top`).toBeGreaterThanOrEqual(-0.5);
              expect(box.r, `${box.name} right`).toBeLessThanOrEqual(width + 0.5);
              // Your hand may run past the foot in the last form, and nothing else does.
              if (!(opened.last && box === opened.hand)) {
                expect(box.b, `${box.name} bottom`).toBeLessThanOrEqual(height + 0.5);
              }
            }
            if (opened.last) {
              expect(opened.yours!.b, "your panel's bottom, 8 inside the window").toBeLessThanOrEqual(height - 8 + 0.5);
            }

            // The text, wherever it is drawn, is neither too small to read nor too large for the panels. Each is found.
            expect(opened.text.scores.length, "scores' text").toBeGreaterThan(0);
            expect(opened.text.round.length, "round panel's text").toBeGreaterThan(0);
            expect(opened.names.length, "names").toBe(players);
            if (opened.panels.some((box) => box.name === "trick panel")) {
              expect(opened.text.trick.length, "trick panel's text").toBeGreaterThan(0);
            }
            expect(within(opened.text.scores, 15, 24), `scores ${opened.text.scores}`).toBe(true);
            expect(within(opened.text.trick, 15, 24), `trick panel ${opened.text.trick}`).toBe(true);
            expect(within(opened.text.round, 15, 25), `round panel ${opened.text.round}`).toBe(true);
            expect(within(opened.text.buttons, 15, 24), `buttons ${opened.text.buttons}`).toBe(true);

            // The seats' names, the top player's allowed to be smaller.
            for (const { seat, size } of opened.names) {
              const top = isTop(players, stepsFromBottom(players, 0, seat));
              expect(size, `the name of seat ${seat}`).toBeGreaterThanOrEqual((top ? 15 : 22) - 0.06);
              expect(size, `the name of seat ${seat}`).toBeLessThanOrEqual(34.06);
            }

            // Folded by their tabs, nothing touches either. The scores come folded where the table has no room for them open.
            const scoresWereOpen = (await page.locator('.edge[data-edge="right"] .edge-tab').getAttribute("aria-expanded")) === "true";
            await fold(page);
            const folded = await measure(page);
            expect(folded.panels.map((box) => box.name).sort()).toEqual(["button history", "button last-trick", "left tab", "right tab", "round panel", "scores"]);
            expect(touching(folded), "folded").toEqual([]);
            const scores = (m: Measured) => m.panels.find((box) => box.name === "scores")!;
            const wide = (m: Measured) => scores(m).r - scores(m).x;
            if (scoresWereOpen) {
              expect(wide(folded)).toBeLessThan(wide(opened));
            } else {
              expect(wide(folded)).toBeCloseTo(wide(opened), 1);
            }
          });
        }
      }

      for (const language of ["en", "ro"]) {
        for (const shot of ["bidding", "table-bidding-8"]) {
          test(`keeps the bid strip between the tray and your hand, apart from the panels, with ${shot} in ${language}`, async ({ page }) => {
            await open(page, shot, language);
            for (const folded of [false, true]) {
              if (folded) {
                await fold(page);
              }
              const m = await measure(page);
              expect(m.strip, "the strip").not.toBeNull();
              expect(m.strip!.y, `under the tray, ${folded ? "folded" : "open"}`).toBeGreaterThanOrEqual(m.tray!.b);
              expect(m.strip!.b, `over your hand, ${folded ? "folded" : "open"}`).toBeLessThanOrEqual(m.hand!.y);
              expect(touching(m), folded ? "folded" : "open").toEqual([]);
              expect(Math.abs((m.strip!.x + m.strip!.r) / 2 - width / 2), "centred across").toBeLessThan(1);
              expect(Math.abs(m.strip!.y - m.tray!.b - (m.hand!.y - m.strip!.b)), "centred between the tray and your hand").toBeLessThan(1.5);
              // A mouse keeps the question, except in the last form, and a finger gives it up only for want of room.
              expect(m.form, "its form").toBe(pointer === "a mouse" && !m.last ? "question" : m.form === "bids" ? "bids" : "question");
              if (m.text.question.length > 0) {
                expect(within(m.text.question, 22, 36), `the question ${m.text.question}`).toBe(true);
              }
              // Every bid is inside the window, a finger's width apart under a finger.
              const bids = await page.locator(".bidstrip .opt:not([hidden])").evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().x));
              expect(bids.length).toBeGreaterThan(1);
              if (pointer === "a finger") {
                expect(bids[1] - bids[0]).toBeGreaterThanOrEqual(43.5);
              }
            }
          });
        }
      }

      test("draws your cards between 115 and 300 pixels tall", async ({ page }) => {
        for (const shot of ["hand-1-card", "hand-4-cards", "hand-8-cards"]) {
          await open(page, shot, "en");
          const m = await measure(page);
          expect(m.cards.length).toBeGreaterThan(0);
          const wide = Math.max(...m.cards.map((card) => card.r)) - Math.min(...m.cards.map((card) => card.x));
          const tall = Math.max(...m.cards.map((card) => card.b)) - Math.min(...m.cards.map((card) => card.y));
          // The fan's bounds are the cards' own, drawn at the hand's scale.
          const own = fanBounds(m.cards.length);
          const hand = tall / own.h;
          expect(wide / own.w, shot).toBeCloseTo(hand, 1);
          expect(225 * hand, `${shot}, a card's height`).toBeGreaterThanOrEqual(115 - 0.5);
          expect(225 * hand, `${shot}, a card's height`).toBeLessThanOrEqual(300 + 0.5);
        }
      });
    });
  }
}

// Where the buttons have no room for their words they are icons, which still have a name and a tooltip.
test.describe("the corner buttons", () => {
  test.use({ viewport: { width: 1366, height: 686 } });

  test("are icons alone with a name and a tooltip where the table is tight, and words with no tooltip where it is not", async ({ page }) => {
    let icons = 0;
    let words = 0;
    for (const [, shot] of SHOTS) {
      for (const [width, height] of [
        [1366, 686],
        [1920, 1080],
      ] as const) {
        await page.setViewportSize({ width, height });
        await open(page, shot, "en");
        for (const button of await page.locator(".corner-buttons .btn:not([hidden])").all()) {
          const iconOnly = await button.evaluate((node) => node.classList.contains("icon"));
          await expect(button, `${shot} at ${width} by ${height}`).toHaveAccessibleName(/\S/);
          if (iconOnly) {
            icons++;
            await expect(button).toHaveAttribute("title", /\S/);
            expect(await button.evaluate((node) => node.textContent!.trim()), "its words are still read").toMatch(/\S/);
            expect(await button.evaluate((node) => node.querySelector(".sr-only") !== null)).toBe(true);
          } else {
            words++;
            await expect(button).not.toHaveAttribute("title", /./);
          }
        }
      }
    }
    expect(icons, "some table is tight enough for icons").toBeGreaterThan(0);
    expect(words, "some table has room for words").toBeGreaterThan(0);
  });
});

// A bid said out loud hangs over its player's panel, 17 of the panel's own units above it, and stays there as the
// window is dragged, its fade going on.
test.describe("a bid said out loud", () => {
  test.use({ viewport: { width: 1920, height: 950 } });

  test("follows its panel when the window is resized, without starting again", async ({ page }) => {
    await open(page, "table-4-players", "en");
    const state = stateOf("table-4-players");
    const apply = (snapshot: unknown, seq: number) =>
      page.evaluate(
        (text) => (window as unknown as { look: { apply(text: string, animate: boolean): Promise<void> } }).look.apply(text, false),
        JSON.stringify({ type: "game", seq, game: 1, event: { kind: "betPlaced", seat: 1, bet: 1 }, snapshot }),
      );
    state.snapshot.seats[1].bet = null;
    await apply(state.snapshot, 1);
    state.snapshot.seats[1].bet = 1;
    await apply(state.snapshot, 2);

    const bubble = page.locator(".bubble:not([hidden])");
    await expect(bubble).toHaveCount(1);
    await expect(bubble).toHaveText("Bids 1");
    // Held, with a mark on it, so a new animation is told from the one that was running.
    await page.evaluate(() => {
      const animation = document.querySelector(".bubble:not([hidden]) .bubble-pill")!.getAnimations()[0] as Animation & { mark?: number };
      animation.pause();
      animation.mark = 7;
    });

    const where = () =>
      page.evaluate(() => {
        const pill = document.querySelector(".bubble:not([hidden]) .bubble-pill")!.getBoundingClientRect();
        const seat = document.querySelector('.seat[data-seat="1"]')!;
        const panel = seat.getBoundingClientRect();
        const same = (document.querySelector(".bubble:not([hidden]) .bubble-pill")!.getAnimations()[0] as Animation & { mark?: number }).mark === 7;
        return { middle: pill.x + pill.width / 2 - (panel.x + panel.width / 2), above: panel.y - pill.y, unit: panel.width / (seat.classList.contains("slim") ? 227 : 259), same };
      });

    for (const [width, height] of [
      [1920, 950],
      [1366, 768],
      [2560, 1300],
      [1366, 650],
      [1440, 790],
      [1162, 584],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect.poll(async () => Math.round((await where()).unit * 1000) > 0 && (await where()).above > 0).toBe(true);
      // Let the table settle at the new size before measuring where the bubble hangs.
      await page.waitForTimeout(250);
      const now = await where();
      expect(now.same, `${width} by ${height}: the same fade`).toBe(true);
      expect(Math.abs(now.middle), `${width} by ${height}: centred over its panel`).toBeLessThan(1.5);
      expect(now.above / now.unit, `${width} by ${height}: 17 of the panel's units above it`).toBeCloseTo(17, 0);
      await expect(bubble).toHaveCount(1);
    }
  });
});

// What a player's panel carries above it, and what stands behind it, which the layout gives no room of its own.
test.describe("round the players' panels", () => {
  const apply = (page: Page, message: unknown) =>
    page.evaluate((text) => (window as unknown as { look: { apply(text: string, animate: boolean): Promise<void> } }).look.apply(text, false), JSON.stringify(message));

  for (const [width, height] of [
    [1366, 686],
    [1536, 730],
    [1920, 950],
    [1920, 1080],
    [2560, 1440],
    [1280, 720],
    [1366, 650],
    [1162, 584],
  ] as const) {
    test.describe(`in a window of ${width} by ${height}`, () => {
      test.use({ viewport: { width, height } });

      for (const players of [2, 4, 6]) {
        test(`the top player's bid and presence are whole under the menu bar, with ${players} players`, async ({ page }) => {
          await open(page, `table-${players}-players`, "en");
          const state = stateOf(`table-${players}-players`);
          const seat = players / 2;
          for (const [at, bet] of [null, 1].entries()) {
            state.snapshot.seats[seat].bet = bet;
            await apply(page, { type: "game", seq: at + 1, game: 1, event: { kind: "betPlaced", seat, bet: 1 }, snapshot: state.snapshot });
          }
          await expect(page.locator(".bubble:not([hidden])")).toHaveText("Bids 1");
          const tops = await page.evaluate((top) => {
            const chip = document.querySelector<HTMLElement>(`.seat[data-seat="${top}"] .presence`)!;
            chip.textContent = "Away";
            chip.hidden = false;
            const view = document.querySelector(".view")!.getBoundingClientRect().top;
            return { bubble: document.querySelector(".bubble:not([hidden]) .bubble-pill")!.getBoundingClientRect().top - view, presence: chip.getBoundingClientRect().top - view };
          }, seat);
          expect(tops.bubble).toBeGreaterThanOrEqual(-0.1);
          expect(tops.presence).toBeGreaterThanOrEqual(-0.1);
        });
      }

      for (const players of [2, 3, 4, 5, 6]) {
        // Six keep the table of a game you play, except in the last form.
        const whole = players < 6 || width < 1366 || height < 686;
        test(`a watched game shows the bottom player's cards ${whole ? "whole" : "under their panel, the table as large as in a game you play"}, with ${players} players`, async ({ page }) => {
          await open(page, `table-${players}-players`, "en");
          const yours = await measure(page);
          const state = stateOf(`table-${players}-players`);
          state.snapshot.you = null;
          state.prompt = null;
          // A watcher is sent nobody's cards, only how many there are.
          for (const each of state.snapshot.seats) {
            each.cards = 8;
            delete each.hand;
          }
          await apply(page, { type: "sync", seq: 0, ...state });
          await expect(page.locator(".hand .hcard:not([hidden])")).toHaveCount(0);
          const m = await page.evaluate(() => {
            const rack = document.querySelectorAll(".rack")[0];
            const cards = Array.from(rack.querySelectorAll("*")).filter((node) => node.children.length === 0 && node.getClientRects().length > 0);
            return { cards: cards.length, end: Math.max(...cards.map((node) => node.getBoundingClientRect().bottom)), panel: document.querySelector('.seat[data-seat="0"]')!.getBoundingClientRect().toJSON(), foot: window.innerHeight };
          });
          expect(m.cards).toBeGreaterThanOrEqual(8);
          const watched = await measure(page);
          if (whole) {
            expect(m.panel.top).toBeGreaterThanOrEqual(m.end - 0.5);
          } else {
            expect(watched.tray).toEqual(yours.tray);
          }
          expect(m.panel.bottom).toBeLessThanOrEqual(m.foot);
          expect(touching(watched)).toEqual([]);
        });
      }
    });
  }
});

// A card played from the fan starts its flight where the fan has it, and as large, in a laid out window too: a
// mouse's at its rest, a finger's where it is drawn, raised if it is picked.
for (const [width, height, touch] of [
  [1366, 686, false],
  [1920, 950, false],
  [2560, 1300, false],
  [1366, 650, false],
  [1162, 584, false],
  [1366, 1024, true],
] as const) {
  test.describe(`a card's flight at ${width} by ${height} with ${touch ? "a finger" : "a mouse"}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    test("starts where the card is, raised under a finger if it is picked, and as large", async ({ page }) => {
      for (const picked of [false, true]) {
        const start = await flightStart(page, picked);
        await expect(page.locator(".view")).toHaveAttribute("data-fit", "laid");
        const from = touch ? start.drawn : start.rest;
        expect(Math.abs(start.first.x - from.x), `picked ${picked}`).toBeLessThan(2);
        expect(Math.abs(start.first.y - from.y), `picked ${picked}`).toBeLessThan(2);
        expect(Math.abs(start.first.width - start.drawn.width), `picked ${picked}`).toBeLessThan(3);
      }
    });
  });
}

// Where everything the table draws is, in an order that does not follow the document's: a table that has been the
// phone's one and back has its elements in another order. The layer for the bid strip is left out while it is empty, as it is
// in the phone's table, which keeps the strip in its stage: it keeps the transform of the table before, with nothing in it.
const everything = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll(".view *"))
      .filter((node) => node.getClientRects().length > 0 && !(node.classList.contains("space-top") && node.childElementCount === 0))
      .map((node) => {
        const box = node.getBoundingClientRect();
        const rounded = [box.x, box.y, box.width, box.height].map((value) => (Math.round(value * 2) / 2).toFixed(1));
        return `${node.tagName} ${[...node.classList].sort().join(".")} ${rounded.join(" ")}`;
      })
      .sort(),
  );

// A window resized into is drawn as one opened at that size, whichever table it had before.
for (const [touch, windows] of [
  [false, [[1920, 1080], [1280, 720], [1366, 686], [1366, 685], [1024, 600], [1162, 584], [1161, 584], [2560, 1300], [1366, 650], [1366, 768], [1162, 700], [1200, 583], [1200, 610]]],
  [true, [[1366, 1024], [1180, 820], [1366, 1024], [844, 390], [1366, 1024], [1024, 1366]]],
] as [boolean, [number, number][]][]) {
  test.describe(`a window resized with ${touch ? "a finger" : "a mouse"}`, () => {
    test.use({ viewport: { width: windows[0][0], height: windows[0][1] }, hasTouch: touch, isMobile: touch });

    for (const shot of ["table-4-players", "table-5-players", "table-bidding-8"]) {
      test(`is drawn as if it had been opened there, with ${shot}`, async ({ page, browser }) => {
        await open(page, shot, "en");
        for (const [width, height] of windows.slice(1)) {
          await page.setViewportSize({ width, height });
          // Longer than a drag takes to settle.
          await page.waitForTimeout(400);
          const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 });
          const opened = await context.newPage();
          await opened.goto(new URL(`/look.html?shot=${shot}&lang=en`, page.url()).href);
          await opened.waitForSelector("body[data-ready]");
          await opened.waitForTimeout(250);
          const fresh = await everything(opened);
          await context.close();
          expect(await everything(page), `${width} by ${height}`).toEqual(fresh);
        }
      });
    }
  });
}

// A panel the layout closed for want of room opens when its tab is asked, and then the player's choice holds as the
// window changes.
test.describe("the edge panels' tabs", () => {
  test.use({ viewport: { width: 1366, height: 686 } });

  test("open a panel the table had no room for, which stays open through a resize", async ({ page }) => {
    await open(page, "table-6-players", "en");
    const tab = page.locator('.edge[data-edge="left"] .edge-tab');
    const panel = page.locator(".edge[data-edge='left'] > .panel");
    await expect(tab).toHaveAttribute("aria-expanded", "false");
    await expect(panel).toBeHidden();
    await tab.click();
    await expect(tab).toHaveAttribute("aria-expanded", "true");
    await expect(panel).toBeVisible();
    for (const [width, height] of [
      [1920, 1080],
      [1440, 790],
      [1366, 686],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(300);
      await expect(tab, `${width} by ${height}`).toHaveAttribute("aria-expanded", "true");
      await expect(panel, `${width} by ${height}`).toBeVisible();
    }
    await tab.click();
    await expect(panel).toBeHidden();
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(300);
    await expect(panel, "a panel closed by the player stays closed where there is room").toBeHidden();
  });
});

const lookApply = (page: Page, message: unknown) =>
  page.evaluate((text) => (window as unknown as { look: { apply(text: string, animate: boolean): Promise<void> } }).look.apply(text, false), JSON.stringify(message));

// The state of a shot with this many of your cards in hand, all of them playable, which the fixture with eight is
// cut down to: the prompt holds the hand while it asks for a card. Whose turn it is, and what your name is, may be
// chosen.
async function dealt(page: Page, shot: string, cards: number, options: { active?: number; name?: string } = {}) {
  const state = stateOf(shot);
  state.snapshot.seats[0].hand = state.snapshot.seats[0].hand.slice(0, cards);
  state.snapshot.seats[0].cards = cards;
  state.prompt.hand = state.snapshot.seats[0].hand;
  state.prompt.legal = state.prompt.hand.map((_: string, at: number) => at);
  if (options.active !== undefined) {
    state.snapshot.active = options.active;
  }
  if (options.name !== undefined) {
    state.table.seats[0].name = options.name;
    state.snapshot.seats[0].name = options.name;
  }
  await lookApply(page, { type: "sync", seq: 0, ...state });
  await expect(page.locator(".hand .hcard:not([hidden])")).toHaveCount(cards);
  return state;
}

// A seat's bid said out loud, so that its bubble shows.
async function said(page: Page, state: ReturnType<typeof stateOf>, seat: number): Promise<void> {
  for (const [at, bet] of [null, 1].entries()) {
    state.snapshot.seats[seat].bet = bet;
    await lookApply(page, { type: "game", seq: at + 1, game: 1, event: { kind: "betPlaced", seat, bet: 1 }, snapshot: state.snapshot });
  }
  await expect(page.locator(".bubble:not([hidden])")).toHaveText(/bid|licit/i);
}

// What could lie over a card, drawn above the hand.
const COVERS: [string, string][] = [
  ["a player's panel", ".seat:not([hidden])"],
  ["a presence chip", ".seat .presence:not([hidden])"],
  ["a bid's bubble", ".bubble:not([hidden]) .bubble-pill"],
  ["the bid strip", ".bidstrip:not([hidden])"],
  ["an edge panel", ".edge > .panel"],
  ["a tab", ".edge-tab"],
  ["the round panel", ".roundpanel"],
  ["a corner button", ".corner-buttons .btn"],
  ["the tray", ".trump-tray"],
  ["a played card", ".trick .card"],
  ["a rack", ".rack"],
];

// What covers the rank and suit of each card of your hand: a card's corner index ends 0.246 of its height down and
// about 0.16 of its width across. Points are taken in the card's own coordinates, so a fanned card's are found
// where it is drawn.
async function coverOfIndexes(page: Page): Promise<string[]> {
  return page.evaluate((covers) => {
    const found: string[] = [];
    const boxes = covers.flatMap(([what, selector]) =>
      Array.from(document.querySelectorAll<HTMLElement>(selector))
        .filter((node) => node.getClientRects().length > 0)
        .map((node) => ({ what, box: node.getBoundingClientRect() })),
    );
    for (const card of Array.from(document.querySelectorAll<HTMLElement>(".hand .hcard:not([hidden])"))) {
      for (const across of [0.03, 0.09, 0.15]) {
        for (const down of [0.03, 0.12, 0.24]) {
          const probe = document.createElement("div");
          probe.style.cssText = `position:absolute;left:${across * 100}%;top:${down * 100}%;width:0;height:0;pointer-events:none`;
          card.appendChild(probe);
          const at = probe.getBoundingClientRect();
          probe.remove();
          const name = `${card.dataset.card} at ${across}, ${down}`;
          for (const { what, box } of boxes) {
            if (at.x > box.left + 0.5 && at.x < box.right - 0.5 && at.y > box.top + 0.5 && at.y < box.bottom - 0.5) {
              found.push(`${name}: ${what}`);
            }
          }
          const hit = document.elementFromPoint(at.x, at.y)?.closest(".hcard");
          if (hit && hit !== card) {
            found.push(`${name}: another card`);
          }
        }
      }
    }
    return found;
  }, COVERS);
}

// The windows under the desktop's least size, and that size itself, where the desktop's rules still place your panel.
const COVER_WINDOWS: [number, number][] = [...UNDER, [1366, 686]];

for (const [width, height] of COVER_WINDOWS) {
  test.describe(`the rank and suit of your cards at ${width} by ${height}`, () => {
    test.use({ viewport: { width, height } });

    for (const cards of [1, 2, 3, 4, 5, 6, 7, 8]) {
      test(`are covered by nothing, with ${cards} cards, a bid's bubble and a chip over them, and the folded tabs`, async ({ page }) => {
        await open(page, "hand-8-cards", "en");
        const state = await dealt(page, "hand-8-cards", cards);
        expect(await coverOfIndexes(page), "as dealt").toEqual([]);
        await fold(page);
        expect(await coverOfIndexes(page), "folded").toEqual([]);
        await page.evaluate(() => {
          const chip = document.querySelector<HTMLElement>('.seat[data-seat="0"] .presence')!;
          chip.textContent = "Away";
          chip.dataset.state = "away";
          chip.hidden = false;
        });
        expect(await coverOfIndexes(page), "with a chip").toEqual([]);
        await said(page, state, 0);
        expect(await coverOfIndexes(page), "with your bid said").toEqual([]);
        // The bubble hangs from the top of your panel in the last form, stands on the foot of your row, which is as low as
        // the pill is high, and hangs above your panel otherwise.
        const where = await page.evaluate(() => {
          const pill = document.querySelector(".bubble:not([hidden]) .bubble-pill")!.getBoundingClientRect();
          const seat = document.querySelector('.seat[data-seat="0"]')!;
          return { pill: pill.top, foot: pill.bottom, seat: seat.getBoundingClientRect().top, base: seat.getBoundingClientRect().bottom, row: seat.classList.contains("row") };
        });
        if (where.row) {
          expect(Math.abs(where.foot - where.base), "stands on the foot of your row").toBeLessThan(1.5);
        } else if ((await measure(page)).last) {
          expect(Math.abs(where.pill - where.seat), "hangs from the top of your panel").toBeLessThan(1.5);
        } else {
          expect(where.pill, "hangs above your panel").toBeLessThan(where.seat - 5);
        }
      });
    }

    for (const [players, shot] of SHOTS) {
      test(`are covered by nothing, with ${players} players, folded or not, with your bid said`, async ({ page }) => {
        await open(page, shot, "en");
        expect(await coverOfIndexes(page), "as it is").toEqual([]);
        await fold(page);
        expect(await coverOfIndexes(page), "folded").toEqual([]);
        await said(page, stateOf(shot), 0);
        expect(await coverOfIndexes(page), "with your bid said").toEqual([]);
      });
    }

    for (const shot of ["bidding", "table-bidding-8"]) {
      test(`are covered by nothing under the bid strip, with ${shot}`, async ({ page }) => {
        await open(page, shot, "en");
        expect(await coverOfIndexes(page), "open").toEqual([]);
        await fold(page);
        expect(await coverOfIndexes(page), "folded").toEqual([]);
      });
    }
  });
}

// Your outer cards run past the window's foot in the last form, and the browser scrolls a box to show what has the focus.
for (const [width, height] of [
  [1366, 650],
  [1366, 600],
  [1162, 584],
] as const) {
  test.describe(`the keyboard in your hand at ${width} by ${height}`, () => {
    test.use({ viewport: { width, height } });

    for (const shot of ["table-4-players", "table-6-players"]) {
      test(`leaves the table where it stands, with ${shot}`, async ({ page }) => {
        await open(page, shot, "en");
        const state = stateOf(shot);
        const hand = ["AC", "4H", "JD", "6H", "7H", "8H", "9H", "TH"];
        state.snapshot.seats[0].hand = hand;
        state.snapshot.seats[0].cards = hand.length;
        state.prompt = { ...state.prompt, hand, legal: hand.map((_, at) => at) };
        await lookApply(page, { type: "sync", seq: 0, ...state });
        await expect(page.locator(".hand .hcard:not([hidden])")).toHaveCount(hand.length);
        expect((await measure(page)).last, "the last form").toBe(true);
        const foot = await page.locator(".hand .hcard:not([hidden])").evaluateAll((cards) => Math.max(...cards.map((card) => card.getBoundingClientRect().bottom)));
        expect(foot, "the cards run past the window's foot").toBeGreaterThan(height + 1);

        const top = () => page.locator(".roundpanel").evaluate((panel) => panel.getBoundingClientRect().top);
        const before = await top();
        const onCard = () => page.evaluate(() => document.activeElement?.closest(".hcard") !== null && document.activeElement !== document.body);
        for (let press = 0; press < 25 && !(await onCard()); press++) {
          await page.keyboard.press("Tab");
        }
        expect(await onCard(), "Tab reaches your hand").toBe(true);
        expect(await top(), "the round panel stays where it was").toBeCloseTo(before, 1);
        expect(await page.locator(".view").evaluate((view) => view.scrollTop)).toBe(0);
      });
    }
  });
}

// The countdown stands on your panel while you bid, and what the panel says then is still to be read. On your row it stands
// in the line, between the name and the pill, with the pill's short word.
for (const [width, height] of [
  [1366, 686],
  [1366, 650],
  [1162, 584],
] as const) {
  for (const language of ["en", "ro"]) {
    test(`the countdown on your panel leaves what it says to be read while you bid, at ${width} by ${height} in ${language}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, "bidding", language);
      const found = await page.evaluate(() => {
        const seat = document.querySelector('.seat[data-seat="0"]')!;
        const chip = seat.querySelector<HTMLElement>(".presence")!;
        chip.textContent = "0:12";
        chip.dataset.state = "timer";
        chip.hidden = false;
        const pill = seat.querySelector(".pill")!;
        const words = document.createRange();
        words.selectNodeContents(pill);
        const [text, over] = [words.getBoundingClientRect(), chip.getBoundingClientRect()];
        // An empty inline block stands on the line the letters stand on.
        const probe = document.createElement("span");
        probe.style.cssText = "display:inline-block;width:0;height:0";
        pill.append(probe);
        const baseline = probe.getBoundingClientRect().bottom;
        probe.remove();
        return { says: pill.textContent, row: seat.classList.contains("row"), covered: over.left < text.right && over.right > text.left && over.top < baseline && over.bottom > text.top, foot: over.bottom };
      });
      expect(found.says).toMatch(found.row ? /^(Bidding…|…)$/ : /^(Bidding|Licitează)/);
      expect(found.covered, `"${found.says}" is covered`).toBe(false);
      expect(found.foot, "the chip is inside the window").toBeLessThanOrEqual(height);
    });
  }
}

// In the last form your panel lies over your cards and lets the pointer through to them, where a click on a card's
// foot picks or plays that card. Under the desktop's rules the panel keeps its clicks.
for (const [width, height] of [
  [1366, 600],
  [1200, 610],
  [1162, 584],
] as const) {
  test.describe(`a click through your panel at ${width} by ${height}`, () => {
    test.use({ viewport: { width, height } });

    for (const cards of [1, 4, 8]) {
      test(`reaches the card under it, with ${cards} cards`, async ({ page }) => {
        await open(page, "hand-8-cards", "en");
        await dealt(page, "hand-8-cards", cards);
        expect((await measure(page)).last, "the last form").toBe(true);
        await expect(page.locator('.seat[data-seat="0"]')).toHaveCSS("pointer-events", "none");
        // The foot of each card that has some under your panel, at its left where the next card does not cover it. A row is
        // lower than the slim card is, so the card's lower parts are tried too.
        const spots = await page.evaluate(() => {
          const panel = document.querySelector('.seat[data-seat="0"]')!.getBoundingClientRect();
          return Array.from(document.querySelectorAll<HTMLElement>(".hand .hcard:not([hidden])")).flatMap((card) =>
            [60, 75, 90].map((down) => {
              const probe = document.createElement("div");
              probe.style.cssText = `position:absolute;left:18%;top:${down}%;width:0;height:0;pointer-events:none`;
              card.appendChild(probe);
              const at = probe.getBoundingClientRect();
              probe.remove();
              return { card: card.dataset.card!, down, x: at.x, y: at.y, under: at.x > panel.left + 2 && at.x < panel.right - 2 && at.y > panel.top + 2 && at.y < panel.bottom - 2 && at.y < window.innerHeight };
            }),
          ).filter((spot) => spot.under);
        });
        expect(spots.length, "some card has its foot under your panel").toBeGreaterThan(0);
        for (const spot of spots) {
          await page.mouse.move(spot.x, spot.y);
          const hit = await page.evaluate(([x, y]) => (document.elementFromPoint(x, y)?.closest(".hcard") as HTMLElement | null)?.dataset.card ?? null, [spot.x, spot.y]);
          expect(hit, `${spot.down}% down ${spot.card}`).toBe(spot.card);
          expect(await page.locator(`.hand [data-card="${spot.card}"]`).evaluate((node) => node.matches(":hover")), `${spot.card} is under the pointer`).toBe(true);
        }
      });
    }
  });
}

// An upright window has room under your hand, where your panel goes: on the compact table and on the whole one.
for (const [width, height, compact] of [
  [1024, 1366, true],
  [820, 1180, false],
  [744, 1133, false],
  [390, 844, false],
] as const) {
  test.describe(`your hand upright at ${width} by ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test("is not covered by your panel, which stays in the window", async ({ page }) => {
      await page.goto("/look.html?shot=hand-8-cards&lang=en");
      await page.waitForSelector("body[data-ready]");
      await expect(page.locator('.window[data-compact=""]')).toHaveCount(compact ? 1 : 0);
      const panel = (await page.locator('.seat[data-seat="0"]').boundingBox())!;
      const cards = await page.locator(".hand .hcard:not([hidden])").evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().bottom));
      expect(cards.length).toBe(8);
      expect(panel.y, "under every card").toBeGreaterThanOrEqual(Math.max(...cards));
      expect(panel.y + panel.height, "in the window").toBeLessThanOrEqual(height - 8);
    });
  });
}

// Full screen, which the menu bar offers a mouse in a window just under the desktop's least size, in gold, left of
// Exit; nowhere else in the bar.
const FULL_SCREEN: [number, number, boolean, boolean][] = [
  [1366, 685, false, true],
  [1280, 720, false, true],
  [1200, 610, false, true],
  [1162, 584, false, true],
  [1366, 686, false, false],
  [1920, 1080, false, false],
  [1366, 1024, true, false],
  [1180, 820, true, false],
];

// The compact table and the phone's have no menu bar, so a mouse's Full screen button is not there and no Exit stands at its
// far side.
for (const [width, height, table] of [
  [1024, 600, "compact"],
  [1161, 584, "phone"],
] as const) {
  test.describe(`the Full screen button at ${width} by ${height} with a mouse`, () => {
    test.use({ viewport: { width, height } });

    test(`is not there, for the ${table} table has no menu bar`, async ({ page }) => {
      await page.goto("/look.html?shot=table-4-players&lang=en");
      await page.waitForSelector("body[data-ready]");
      if (table === "phone") {
        await expect(page.locator(".window")).toHaveAttribute("data-layout", "phone");
      } else {
        await expect(page.locator(".view")).toHaveAttribute("data-fit", "compact");
      }
      await expect(page.locator(".menu-full")).toBeHidden();
      await expect(page.locator(".menu-item.far")).toBeHidden();
    });
  });
}

for (const [width, height, touch, shown] of FULL_SCREEN) {
  test.describe(`the Full screen button at ${width} by ${height} with ${touch ? "a finger" : "a mouse"}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    test(shown ? "stands in gold left of Exit, with the bar's other items as they are" : "is not there, and Exit stands at the bar's far side", async ({ page }) => {
      await page.goto("/look.html?shot=table-4-players&lang=en");
      await page.waitForSelector("body[data-ready]");
      const button = page.locator(".menu-full");
      if (!shown) {
        await expect(button).toBeHidden();
        if (!touch || width >= 1366) {
          const exit = await page.locator(".menu-item.far").boundingBox();
          expect(exit!.x + exit!.width, "Exit at the far side").toBeCloseTo(width - 16, 0);
        }
        return;
      }
      await expect(button).toBeVisible();
      await expect(button).toHaveText("Full screen");
      expect(await button.locator("svg").count()).toBe(1);
      const where = await page.evaluate(() => {
        const full = document.querySelector(".menu-full")!;
        const exit = document.querySelector(".menu-item.far")!;
        const rules = document.querySelector('.menu-item[data-menu="rules"]')!;
        return { full: full.getBoundingClientRect().toJSON(), exit: exit.getBoundingClientRect().toJSON(), rules: rules.getBoundingClientRect().toJSON(), next: full.nextElementSibling === exit, style: getComputedStyle(full) };
      });
      expect(where.next, "Exit follows it in the tab order").toBe(true);
      expect(where.full.right, "left of Exit").toBeLessThanOrEqual(where.exit.left);
      expect(where.exit.right, "Exit at the far side").toBeCloseTo(width - 16, 0);
      expect(where.full.left, "right of Rules").toBeGreaterThanOrEqual(where.rules.right);
      expect(where.full.height, "as high as the other items").toBeCloseTo(where.exit.height, 0);
      const look = await button.evaluate((node) => {
        const probe = document.createElement("span");
        probe.style.color = "var(--bubble-text)";
        document.body.appendChild(probe);
        const dark = getComputedStyle(probe).color;
        probe.remove();
        return { background: getComputedStyle(node).backgroundImage, color: getComputedStyle(node).color, dark };
      });
      // The app's gold, bright above and plain below, with the bubbles' dark text on it.
      expect(look.background).toContain("rgb(242, 211, 140)");
      expect(look.background).toContain("rgb(201, 164, 92)");
      expect(look.color).toBe(look.dark);
    });
  });
}

test.describe("the Full screen button as the window changes", () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test("comes and goes with the windows just under the desktop's least size, across both lines", async ({ page }) => {
    await page.goto("/look.html?shot=table-4-players&lang=en");
    await page.waitForSelector("body[data-ready]");
    const button = page.locator(".menu-full");
    await expect(button).toBeHidden();
    for (const [width, height, shown] of [
      [1280, 720, true],
      [1366, 686, false],
      [1366, 685, true],
      [1024, 600, false],
      [1162, 584, true],
      [1161, 584, false],
      [1162, 700, true],
      [1920, 1080, false],
    ] as const) {
      await page.setViewportSize({ width, height });
      if (shown) {
        await expect(button, `${width} by ${height}`).toBeVisible();
      } else {
        await expect(button, `${width} by ${height}`).toBeHidden();
      }
    }
  });

  test("leaves the keyboard on the table when it is pressed with a mouse", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/look.html?shot=table-4-players&lang=en");
    await page.waitForSelector("body[data-ready]");
    const card = page.locator(".hand .hcard[tabindex='0']");
    await card.focus();
    await expect(card).toBeFocused();
    const box = (await page.locator(".menu-full").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect(card, "the press leaves the keyboard on the table").toBeFocused();
    // Released elsewhere, which is no click on the button.
    await page.mouse.move(box.x + box.width / 2, 300);
    await page.mouse.up();
  });
});

// The compact table, for tablets and narrow windows: every card slim, three icon buttons in place of the menu bar, the
// round panel on one line or two, and an edge panel that is its tab alone while it is closed.
const COMPACT: [number, number, boolean][] = [
  [1180, 820, true],
  [1180, 746, true],
  [1133, 660, true],
  [1024, 690, true],
  [960, 600, true],
  [1024, 640, false],
  [1100, 700, false],
];

async function openCompact(page: Page, shot: string, language: string, query = ""): Promise<void> {
  await page.goto(`/look.html?shot=${shot}&lang=${language}${query}`);
  await page.waitForSelector("body[data-ready]");
  await expect(page.locator(".window")).toHaveAttribute("data-layout", "desktop");
  await expect(page.locator(".window")).toHaveAttribute("data-compact", "");
  await expect(page.locator(".view")).toHaveAttribute("data-fit", "compact");
}

// What the compact form draws that the others do not: the corner's buttons and the round panel as they stand, and the text
// of the round panel as the eye has it.
async function compactParts(page: Page) {
  return page.evaluate(() => {
    const box = (node: Element) => node.getBoundingClientRect().toJSON() as { x: number; y: number; width: number; height: number; right: number; bottom: number };
    const text = (selector: string) => {
      const node = document.querySelector<HTMLElement>(selector)!;
      return { size: parseFloat(getComputedStyle(node).fontSize), words: node.textContent!.replace(/\s+/g, " ").trim() };
    };
    const buttons = Array.from(document.querySelectorAll<HTMLElement>(".corner-buttons .btn")).filter((node) => node.getClientRects().length > 0);
    const round = document.querySelector<HTMLElement>(".roundpanel")!;
    return {
      buttons: buttons.map((node) => ({ name: node.dataset.button!, ...box(node) })),
      round: { ...box(round), form: round.dataset.form },
      head: text(".rp-compact .rpc-head"),
      kind: text(".rp-compact .rpc-kind"),
      bids: text(".rp-compact .rpc-line"),
      scroll: { x: document.querySelector(".view")!.scrollLeft, y: document.querySelector(".view")!.scrollTop },
    };
  });
}

for (const [width, height, touch] of COMPACT) {
  test.describe(`the compact table at ${width} by ${height} with ${touch ? "a finger" : "a mouse"}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    for (const language of ["en", "ro"]) {
      for (const [players, shot] of SHOTS) {
        test(`keeps its buttons, panels, tabs and players apart with ${players} players in ${language}, open and folded, in text that reads`, async ({ page }) => {
          await openCompact(page, shot, language);
          const opened = await measure(page);
          const names = opened.panels.map((box) => box.name).filter((name) => name !== "scores" && name !== "trick panel");
          expect(names.sort()).toEqual(["button history", "button last-trick", "button menu", "left tab", "right tab", "round panel"]);
          expect(touching(opened), "as drawn").toEqual([]);
          for (const box of [...opened.panels, ...opened.others, ...(opened.hand === null ? [] : [opened.hand])]) {
            expect(box.x, `${box.name} left`).toBeGreaterThanOrEqual(-0.5);
            expect(box.y, `${box.name} top`).toBeGreaterThanOrEqual(-0.5);
            expect(box.r, `${box.name} right`).toBeLessThanOrEqual(width + 0.5);
            if (box !== opened.hand) {
              expect(box.b, `${box.name} bottom`).toBeLessThanOrEqual(height + 0.5);
            }
          }
          expect(opened.names.length, "names").toBe(players);
          // The table has no menu bar: the view is the window.
          expect(await page.locator(".menu-band").isHidden(), "no menu bar").toBe(true);
          expect((await page.locator(".view").boundingBox())!.y, "the view starts at the window's top").toBe(0);

          // The text is at its least size or more: panels 15, names 22, the top player's 15.
          expect(within(opened.text.scores, 15, 24), `scores ${opened.text.scores}`).toBe(true);
          expect(within(opened.text.trick, 15, 24), `trick panel ${opened.text.trick}`).toBe(true);
          for (const { seat, size } of opened.names) {
            const top = isTop(players, stepsFromBottom(players, 0, seat));
            expect(size, `the name of seat ${seat}`).toBeGreaterThanOrEqual((top ? 15 : 22) - 0.06);
            expect(size, `the name of seat ${seat}`).toBeLessThanOrEqual(34.06);
          }

          // Three buttons of 48, 6 apart and 8 in; the round panel 8 from the corner, on one line from 1150 wide.
          const parts = await compactParts(page);
          expect(parts.buttons.map((button) => button.name)).toEqual(["menu", "history", "last-trick"]);
          parts.buttons.forEach((button, at) => {
            expect(button.width, `${button.name} wide`).toBeCloseTo(48, 1);
            expect(button.height, `${button.name} high`).toBeCloseTo(48, 1);
            expect(button.x, `${button.name} left`).toBeCloseTo(8 + 54 * at, 1);
            expect(button.y, `${button.name} top`).toBeCloseTo(8, 1);
          });
          expect(parts.round.right, "the round panel's right").toBeCloseTo(width - 8, 1);
          expect(parts.round.y, "the round panel's top").toBeCloseTo(8, 1);
          expect(parts.round.form).toBe(width >= 1150 ? "line" : "lines");
          expect(parts.round.height).toBeCloseTo(width >= 1150 ? 48 : 56, 1);
          expect(parts.head.size, "the round panel's heading").toBeGreaterThanOrEqual(15);
          expect(parts.kind.size, "the round panel's second part").toBeCloseTo(15, 1);
          expect(parts.bids.size, "the round panel's bids").toBeCloseTo(15, 1);
          expect(parts.bids.words).toMatch(language === "en" ? /^Bids \d+ of \d+$/ : /^Licitate \d+ din \d+$/);
          expect(parts.scroll, "nothing scrolls").toEqual({ x: 0, y: 0 });

          // Folded and opened by their tabs, nothing touches either, and a closed panel is its tab alone at the window's edge.
          await fold(page);
          const folded = await measure(page);
          expect(folded.panels.map((box) => box.name).sort()).toEqual(["button history", "button last-trick", "button menu", "left tab", "right tab", "round panel"]);
          expect(touching(folded), "folded").toEqual([]);
          const tab = (m: Measured, name: string) => m.panels.find((box) => box.name === name)!;
          expect(tab(folded, "left tab").x, "the trick panel's tab at the left edge").toBeCloseTo(0, 1);
          expect(tab(folded, "right tab").r, "the scores' tab at the right edge").toBeCloseTo(width, 1);
        });
      }
    }

    for (const language of ["en", "ro"]) {
      for (const shot of ["bidding", "table-bidding-8"]) {
        test(`keeps the bid strip between the tray and your hand, with bids 44 apart, with ${shot} in ${language}`, async ({ page }) => {
          await openCompact(page, shot, language);
          for (const folded of [false, true]) {
            if (folded) {
              await fold(page);
            }
            const m = await measure(page);
            expect(m.strip, "the strip").not.toBeNull();
            expect(m.strip!.y, "under the tray").toBeGreaterThanOrEqual(m.tray!.b - 0.5);
            expect(m.strip!.b, "over your hand").toBeLessThanOrEqual(m.hand!.y + 0.5);
            expect(touching(m), folded ? "folded" : "as drawn").toEqual([]);
            expect(Math.abs((m.strip!.x + m.strip!.r) / 2 - width / 2), "centred across").toBeLessThan(1);
            if (m.text.question.length > 0) {
              expect(within(m.text.question, 22, 36), `the question ${m.text.question}`).toBe(true);
            }
            const bids = await page.locator(".bidstrip .opt:not([hidden])").evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON()));
            expect(bids.length).toBeGreaterThan(1);
            expect(bids[1].x - bids[0].x, "bids a finger's width apart").toBeGreaterThanOrEqual(43.5);
            // A touch up to 20 from a bid's middle, each way, is the bid's where a finger is the pointer: its touch area is made
            // up past its drawing. The strip takes touches once it has come in.
            const missed = () =>
              page.locator(".bidstrip .opt:not([hidden])").evaluateAll((nodes) =>
                nodes.flatMap((node) => {
                  const box = node.getBoundingClientRect();
                  return [-20, 20].flatMap((dx) => [-20, 20].map((dy) => ({ bid: node.textContent, hit: document.elementFromPoint(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy)?.closest(".opt") === node })));
                }).filter((point) => !point.hit),
              );
            if (touch) {
              await expect.poll(missed, "a bid is a target").toEqual([]);
            }
          }
        });
      }
    }

    test("keeps a tab's touch off every card, bid and button beside it, and the tab itself reachable", async ({ page }) => {
      for (const shot of ["table-4-players", "table-6-players", "bidding"]) {
        await openCompact(page, shot, "en");
        for (const folded of [false, true]) {
          if (folded) {
            await fold(page);
          }
          const found = await page.evaluate(() => {
            const hud = document.querySelector<HTMLElement>(".hud")!;
            const out: string[] = [];
            const near = Array.from(document.querySelectorAll<HTMLElement>(".seat:not([hidden]), .corner-buttons .btn, .roundpanel, .hand .hcard:not([hidden]), .bidstrip .opt:not([hidden])")).filter((node) => node.getClientRects().length > 0 && !node.matches('.seat[data-seat="0"]'));
            for (const edge of ["left", "right"] as const) {
              const tab = document.querySelector<HTMLElement>(`.edge[data-edge="${edge}"] .edge-tab`)!.getBoundingClientRect();
              const reach = parseFloat(hud.style.getPropertyValue(`--reach-${edge}`)) || 44;
              const high = Math.max(tab.height, 44);
              const touch = { left: edge === "left" ? tab.left : tab.right - reach, right: edge === "left" ? tab.left + reach : tab.right, top: tab.top + tab.height / 2 - high / 2, bottom: tab.top + tab.height / 2 + high / 2 };
              if (reach < tab.width - 0.5 || reach > 44.5) {
                out.push(`${edge}: reach ${reach}`);
              }
              for (const node of near) {
                const b = node.getBoundingClientRect();
                if (b.left < touch.right - 0.5 && b.right > touch.left + 0.5 && b.top < touch.bottom - 0.5 && b.bottom > touch.top + 0.5) {
                  out.push(`${edge} tab's touch reaches over ${node.className || node.tagName}`);
                }
              }
              const centre = document.elementFromPoint(tab.left + tab.width / 2, tab.top + tab.height / 2);
              if (centre?.closest(".edge-tab") === null) {
                out.push(`${edge} tab is covered by ${centre?.className}`);
              }
            }
            return out;
          });
          expect(found, `${shot}, ${folded ? "folded" : "as drawn"}`).toEqual([]);
        }
      }
    });

    for (const [players, shot] of SHOTS) {
      test(`covers the rank and suit of no card of yours, with ${players} players, folded or not, with your bid said`, async ({ page }) => {
        await openCompact(page, shot, "en");
        expect(await coverOfIndexes(page), "as it is").toEqual([]);
        await fold(page);
        expect(await coverOfIndexes(page), "folded").toEqual([]);
        await said(page, stateOf(shot), 0);
        expect(await coverOfIndexes(page), "with your bid said").toEqual([]);
      });
    }

    for (const shot of ["bidding", "table-bidding-8"]) {
      test(`covers no card of yours under the bid strip, with ${shot}`, async ({ page }) => {
        await openCompact(page, shot, "en");
        await fold(page);
        expect(await coverOfIndexes(page), "folded").toEqual([]);
      });
    }

    for (const players of [2, 4, 6]) {
      test(`keeps the top player's bid and presence whole in the view, with ${players} players`, async ({ page }) => {
        await openCompact(page, `table-${players}-players`, "en");
        const state = stateOf(`table-${players}-players`);
        const seat = players / 2;
        await said(page, state, seat);
        const tops = await page.evaluate((top) => {
          const chip = document.querySelector<HTMLElement>(`.seat[data-seat="${top}"] .presence`)!;
          chip.textContent = "Away";
          chip.hidden = false;
          const view = document.querySelector(".view")!.getBoundingClientRect().top;
          return { bubble: document.querySelector(".bubble:not([hidden]) .bubble-pill")!.getBoundingClientRect().top - view, presence: chip.getBoundingClientRect().top - view };
        }, seat);
        expect(tops.bubble).toBeGreaterThanOrEqual(-0.1);
        expect(tops.presence).toBeGreaterThanOrEqual(-0.1);
      });
    }

    for (const players of [2, 3, 4, 5, 6]) {
      test(`apart in a watched game, the bottom player's panel inside the window, with ${players} players`, async ({ page }) => {
        await openCompact(page, `table-${players}-players`, "en");
        const state = stateOf(`table-${players}-players`);
        state.snapshot.you = null;
        state.prompt = null;
        for (const each of state.snapshot.seats) {
          each.cards = 8;
          delete each.hand;
        }
        await lookApply(page, { type: "sync", seq: 0, ...state });
        await expect(page.locator(".hand .hcard:not([hidden])")).toHaveCount(0);
        const watched = await measure(page);
        expect(touching(watched)).toEqual([]);
        expect(watched.yours!.b, "the bottom player's panel is inside").toBeLessThanOrEqual(height + 0.5);
      });
    }

    test("does not scroll or leave the window while its fonts and panels are measured", async ({ page }) => {
      await openCompact(page, "table-6-players", "ro");
      const overflow = await page.evaluate(() => ({ w: document.documentElement.scrollWidth - window.innerWidth, h: document.documentElement.scrollHeight - window.innerHeight }));
      expect(overflow.w).toBeLessThanOrEqual(0);
      expect(overflow.h).toBeLessThanOrEqual(0);
    });
  });
}

// How much of each card of your hand shows past your own card: points in the card's own coordinates, as the ranks' are,
// with the gold ring of your turn, which stands 3 pixels out, counted as part of your card.
async function shownOfCards(page: Page): Promise<{ card: string; share: number }[]> {
  return page.evaluate(() => {
    const mine = document.querySelector<HTMLElement>('.seat[data-seat="0"]')!;
    const ring = mine.classList.contains("active") ? 3 : 0;
    const box = mine.getBoundingClientRect();
    const [left, right, top, bottom] = [box.left - ring, box.right + ring, box.top - ring, box.bottom + ring];
    return Array.from(document.querySelectorAll<HTMLElement>(".hand .hcard:not([hidden])"), (card) => {
      const probes: HTMLElement[] = [];
      for (let across = 0.025; across < 1; across += 0.05) {
        for (let down = 0.025; down < 1; down += 0.05) {
          const probe = document.createElement("div");
          probe.style.cssText = `position:absolute;left:${across * 100}%;top:${down * 100}%;width:0;height:0;pointer-events:none`;
          card.appendChild(probe);
          probes.push(probe);
        }
      }
      const at = probes.map((probe) => probe.getBoundingClientRect());
      probes.forEach((probe) => probe.remove());
      const covered = at.filter((point) => point.x > left && point.x < right && point.y > top && point.y < bottom).length;
      return { card: card.dataset.card!, share: 1 - covered / at.length };
    });
  });
}

// Where your card is drawn in the laid out windows, in the compact table and under the desktop's least size: half of each
// of your cards shows, from one card in hand to eight, with your turn's ring or without it, and with a short name or a long
// one. The desktop's own windows keep the share they had.
const HALF_WINDOWS: [number, number, boolean, boolean][] = [
  ...COVER_WINDOWS.filter(([width, height]) => width !== 1366 || height !== 686).map(([width, height]) => [width, height, false, false] as [number, number, boolean, boolean]),
  ...COMPACT.map(([width, height, touch]) => [width, height, touch, true] as [number, number, boolean, boolean]),
];

for (const [width, height, touch, compact] of HALF_WINDOWS) {
  test.describe(`half of each of your cards at ${width} by ${height} with ${touch ? "a finger" : "a mouse"}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    for (const language of ["en", "ro"]) {
      test(`shows, with from 1 to 8 cards, your turn or not, a short name or a long one, in ${language}`, async ({ page }) => {
        await (compact ? openCompact : open)(page, "hand-8-cards", language);
        for (const [name, active] of [
          ["You", 0],
          ["You", 1],
          ["Constantin-Alexandru", 0],
          ["Constantin-Alexandru", 1],
        ] as const) {
          for (const cards of [1, 2, 3, 4, 5, 6, 7, 8]) {
            await dealt(page, "hand-8-cards", cards, { active, name });
            for (const { card, share } of await shownOfCards(page)) {
              expect(share, `${card} of ${cards}, ${name}${active === 0 ? ", your turn" : ""}`).toBeGreaterThanOrEqual(0.5);
            }
          }
        }
      });
    }

    test("shows with the bidding table, with a short name and a long one", async ({ page }) => {
      await (compact ? openCompact : open)(page, "table-bidding-8", "en");
      for (const name of ["You", "Constantin-Alexandru"]) {
        const state = stateOf("table-bidding-8");
        state.table.seats[0].name = name;
        state.snapshot.seats[0].name = name;
        await lookApply(page, { type: "sync", seq: 0, ...state });
        await expect(page.locator(".hand .hcard:not([hidden])")).toHaveCount(8);
        for (const { card, share } of await shownOfCards(page)) {
          expect(share, `${card}, ${name}`).toBeGreaterThanOrEqual(0.5);
        }
      }
    });
  });
}

// Your card as one row, where the slim one would hide too much of your hand: with what a row says, in both languages.
const LONG_NAME = "Constantin-Alexandru";

interface Scene {
  name: string;
  // The server's fixtures: the bidding table where the row stands in every window below, and the hand where it
  // stands in all but the tallest.
  shot: "table-bidding-8" | "hand-8-cards";
  edit?: (state: ReturnType<typeof stateOf>) => void;
  // The seconds left of your turn, which stand in the row.
  seconds?: number;
  bubble?: boolean;
  chip?: boolean;
  away?: boolean;
  replaced?: boolean;
}

const SCENES: Scene[] = [
  { name: "your bid asked for", shot: "table-bidding-8" },
  {
    name: "your long name and your bid asked for",
    shot: "table-bidding-8",
    edit: (state) => {
      state.table.seats[0].name = LONG_NAME;
      state.snapshot.seats[0].name = LONG_NAME;
    },
  },
  {
    name: "no bid yet, with another's turn",
    shot: "table-bidding-8",
    edit: (state) => {
      state.snapshot.active = 1;
    },
  },
  {
    name: "your long name and no bid yet",
    shot: "table-bidding-8",
    edit: (state) => {
      state.snapshot.active = 1;
      state.table.seats[0].name = LONG_NAME;
      state.snapshot.seats[0].name = LONG_NAME;
    },
  },
  { name: "the last seconds of your bid", shot: "table-bidding-8", seconds: 6, chip: true },
  { name: "the urgent seconds of your bid", shot: "table-bidding-8", seconds: 3, chip: true },
  {
    name: "your long name and the last seconds",
    shot: "table-bidding-8",
    seconds: 6,
    chip: true,
    edit: (state) => {
      state.table.seats[0].name = LONG_NAME;
      state.snapshot.seats[0].name = LONG_NAME;
    },
  },
  { name: "your turn to play, with its seconds", shot: "hand-8-cards", seconds: 6, chip: true },
  {
    name: "you away",
    shot: "table-bidding-8",
    away: true,
    edit: (state) => {
      state.table.seats[0].presence = "away";
    },
  },
  {
    name: "a computer player in your place",
    shot: "table-bidding-8",
    replaced: true,
    edit: (state) => {
      state.table.seats[0].presence = "replaced";
    },
  },
  { name: "your bid said out loud", shot: "table-bidding-8", bubble: true },
  {
    name: "your long name and your bid said out loud",
    shot: "table-bidding-8",
    bubble: true,
    edit: (state) => {
      state.table.seats[0].name = LONG_NAME;
      state.snapshot.seats[0].name = LONG_NAME;
    },
  },
  { name: "your turn to play", shot: "hand-8-cards" },
  {
    name: "your long name and your turn to play",
    shot: "hand-8-cards",
    edit: (state) => {
      state.table.seats[0].name = LONG_NAME;
      state.snapshot.seats[0].name = LONG_NAME;
    },
  },
];

// The windows that have a row, with the compact table's the first two and with a finger, and whether the hand's table
// has it there too.
const ROW_WINDOWS: [number, number, boolean, boolean][] = [
  [960, 600, true, true],
  [1133, 660, true, true],
  [1162, 584, false, true],
  [1366, 650, false, false],
];

async function setScene(page: Page, scene: Scene): Promise<void> {
  const state = stateOf(scene.shot);
  scene.edit?.(state);
  await lookApply(page, { type: "sync", seq: 0, ...state });
  if (scene.seconds !== undefined) {
    const { prompt } = state;
    const asked = prompt.kind === "bet" ? { first: prompt.first, forbidden: prompt.forbidden, max: prompt.max, roundType: prompt.roundType } : { blind: false, legal: prompt.legal };
    const message = { type: "prompt", seq: 1, id: 9, kind: prompt.kind, ...asked, deadline: 15000, hand: prompt.hand };
    await page.evaluate(
      async ([text, now]) => {
        const { look } = window as unknown as { look: { apply(text: string, animate: boolean): Promise<void>; tick(now: number): void } };
        await look.apply(text as string, false);
        look.tick(now as number);
      },
      [JSON.stringify(message), 15000 - scene.seconds * 1000] as const,
    );
    await expect(page.locator('.seat[data-seat="0"] .presence')).toHaveText(/\d/);
  }
  if (scene.bubble) {
    await said(page, state, 0);
  }
}

// What your card holds, where it is and how large its text is, in the window's pixels.
async function rowOf(page: Page) {
  return page.evaluate(() => {
    const seat = document.querySelector<HTMLElement>('.seat[data-seat="0"]')!;
    const box = (node: Element | null) => {
      if (node === null || node.getClientRects().length === 0) {
        return null;
      }
      const at = node.getBoundingClientRect();
      return { left: at.left, right: at.right, top: at.top, bottom: at.bottom, width: at.width, height: at.height };
    };
    const scale = seat.getBoundingClientRect().width / seat.offsetWidth;
    const name = seat.querySelector<HTMLElement>(".name-text")!;
    const pill = seat.querySelector<HTMLElement>(".pill")!;
    const chip = seat.querySelector<HTMLElement>(".presence")!;
    return {
      row: seat.classList.contains("row"),
      through: seat.classList.contains("through"),
      seat: box(seat)!,
      scale,
      name: { box: box(name), cut: name.scrollWidth > name.clientWidth + 0.5, size: parseFloat(getComputedStyle(name).fontSize) * scale, text: name.textContent },
      pill: { box: box(pill), cut: pill.scrollWidth > pill.clientWidth + 0.5, text: pill.textContent, icon: pill.querySelector("svg") !== null },
      chip: { box: box(chip), cut: chip.scrollWidth > chip.clientWidth + 0.5, text: chip.textContent },
      badge: box(seat.querySelector(".badge")),
      portrait: box(seat.querySelector(".portrait")),
      ring: box(seat.querySelector("svg.ring:not([style*='none'])")),
      bubble: box(document.querySelector(".bubble:not([hidden]) .bubble-pill")),
      window: { width: window.innerWidth, height: window.innerHeight },
    };
  });
}

for (const [width, height, touch, hand] of ROW_WINDOWS) {
  test.describe(`your card as one row at ${width} by ${height} with ${touch ? "a finger" : "a mouse"}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    for (const language of ["en", "ro"]) {
      for (const scene of SCENES.filter((each) => hand || each.shot === "table-bidding-8")) {
        test(`is whole, in the window, clear of your cards' ranks and half of each card showing, with ${scene.name}, in ${language}`, async ({ page }) => {
          await (touch ? openCompact : open)(page, scene.shot, language);
          await setScene(page, scene);
          const found = await rowOf(page);
          expect(found.row, "your card is the row").toBe(true);
          expect(found.through, "a click goes through it").toBe(true);

          // The row is 259 by 46 units at the least size of a name, 22 over 25, centred, 8 pixels up from the window's foot.
          expect(found.scale, "drawn at the least size of a name").toBeCloseTo(22 / 25, 2);
          expect(found.seat.width).toBeCloseTo((259 * 22) / 25, 0);
          expect(found.seat.height).toBeCloseTo((46 * 22) / 25, 0);
          expect((found.seat.left + found.seat.right) / 2, "centred").toBeCloseTo(width / 2, 0);
          expect(found.seat.bottom, "8 up from the foot").toBeCloseTo(height - 8, 0);

          // The name is at its least size or more, and may be cut with its dots; the pill's words are whole, in the row.
          expect(found.name.size, "the name's size").toBeGreaterThanOrEqual(22 - 0.06);
          if (scene.name.includes("long name")) {
            expect(found.name.text).toBe(LONG_NAME);
          } else {
            expect(found.name.cut, "a short name is whole").toBe(false);
          }
          expect(found.pill.cut, `the pill "${found.pill.text}" is whole`).toBe(false);
          expect(found.pill.text !== "" || found.pill.icon, "the pill says something").toBe(true);
          const [name, pill] = [found.name.box!, found.pill.box!];
          expect(pill.left, "the pill is in the row").toBeGreaterThanOrEqual(found.seat.left + 2);
          expect(pill.right, "the pill is in the row").toBeLessThanOrEqual(found.seat.right - 2);
          expect(name.left, "the name is right of the portrait").toBeGreaterThanOrEqual(found.portrait!.right - 0.5);

          // The seconds stand between the name and the pill, whole, and only while they count; the ring is round the row.
          if (scene.chip === true) {
            const chip = found.chip.box!;
            expect(chip, "the seconds are shown").not.toBeNull();
            expect(found.chip.text).toMatch(/\d/);
            expect(found.chip.cut, "the seconds are whole").toBe(false);
            expect(chip.left, "after the name").toBeGreaterThanOrEqual(name.right - 0.5);
            expect(chip.right, "before the pill").toBeLessThanOrEqual(pill.left + 0.5);
            expect(chip.left, "in the row").toBeGreaterThanOrEqual(found.seat.left);
            expect(chip.top, "in the row").toBeGreaterThanOrEqual(found.seat.top);
            expect(chip.bottom, "in the row").toBeLessThanOrEqual(found.seat.bottom);
            expect(found.ring, "the ring").not.toBeNull();
            expect(Math.abs(found.ring!.width - found.seat.width), "the ring's width").toBeLessThan(4);
            expect(Math.abs(found.ring!.height - found.seat.height), "the ring's height").toBeLessThan(4);
          } else {
            expect(found.chip.box, "no chip").toBeNull();
          }
          if (scene.away === true) {
            expect(found.pill.icon, "the away sign takes the pill's place").toBe(true);
          }
          if (scene.replaced === true) {
            const badge = found.badge!;
            expect(badge, "the computer player's badge").not.toBeNull();
            expect(badge.left, "on the portrait").toBeGreaterThanOrEqual(found.seat.left);
            expect(badge.right, "before the name").toBeLessThanOrEqual(name.left + 0.5);
            expect(badge.bottom, "in the row").toBeLessThanOrEqual(found.seat.bottom);
          } else {
            expect(found.badge, "no badge").toBeNull();
          }

          // A bid said out loud stands on the row's foot, inside the window.
          if (scene.bubble === true) {
            const bubble = found.bubble!;
            expect(bubble.left, "in the window").toBeGreaterThanOrEqual(0);
            expect(bubble.right, "in the window").toBeLessThanOrEqual(width);
            expect(bubble.top, "in the window").toBeGreaterThanOrEqual(0);
            expect(Math.abs(bubble.bottom - found.seat.bottom), "stands on the row's foot").toBeLessThan(1.5);
          }

          expect(await coverOfIndexes(page), "nothing over a rank or a suit").toEqual([]);
          for (const { card, share } of await shownOfCards(page)) {
            expect(share, `${card} shows`).toBeGreaterThanOrEqual(0.5);
          }
          expect(found.window).toEqual({ width, height });
        });
      }
    }

    test("lets the pointer through to the card under it, and the card is the one that is hovered", async ({ page }) => {
      await (touch ? openCompact : open)(page, "table-bidding-8", "en");
      const at = await page.evaluate(() => {
        const row = document.querySelector('.seat[data-seat="0"]')!.getBoundingClientRect();
        const spots: { card: string; x: number; y: number }[] = [];
        for (let x = row.left + 6; x < row.right - 6; x += 6) {
          for (let y = row.top + 4; y < row.bottom - 3; y += 6) {
            // What the point lies on when the row is not there: the row takes no pointer, so the card is what is found.
            const hit = document.elementFromPoint(x, y)?.closest<HTMLElement>(".hcard");
            if (hit) {
              spots.push({ card: hit.dataset.card!, x, y });
            }
          }
        }
        return spots;
      });
      expect(new Set(at.map((spot) => spot.card)).size, "cards lie under the row").toBeGreaterThan(1);
      for (const spot of at.filter((_, index) => index % 7 === 0)) {
        await page.mouse.move(spot.x, spot.y);
        expect(await page.locator(`.hand [data-card="${spot.card}"]`).evaluate((node) => node.matches(":hover")), `${spot.card} is under the pointer`).toBe(true);
      }
    });
  });
}

// A window resized between one that has your card as a row and one that has it as the plaque says each in the words its
// look has room for: the row's short word and the away sign, then the whole words and the chip.
test.describe("your card as one row, with the window resized", () => {
  test.use({ viewport: { width: 1162, height: 584 } });

  for (const language of ["en", "ro"]) {
    test(`says its words in the look it has, going from the row to the plaque and back, in ${language}`, async ({ page }) => {
      await open(page, "bidding", language);
      const mine = page.locator('.seat[data-seat="0"]');
      const state = stateOf("bidding");
      state.table.seats[0].presence = "away";
      await lookApply(page, { type: "sync", seq: 0, ...state });
      const [short, whole] = language === "en" ? ["Bidding…", "Bidding…"] : ["…", "Licitează…"];

      await expect(mine).toHaveClass(/\brow\b/);
      await expect(mine.locator(".pill")).toHaveText("");
      await expect(mine.locator(".pill svg")).toHaveCount(1);
      await expect(mine.locator(".presence")).toBeHidden();

      await page.setViewportSize({ width: 1920, height: 1080 });
      await expect(mine).not.toHaveClass(/\brow\b/);
      await expect(mine.locator(".pill")).toHaveText(whole);
      await expect(mine.locator(".pill svg")).toHaveCount(0);
      await expect(mine.locator(".presence")).toBeVisible();

      await page.setViewportSize({ width: 1162, height: 584 });
      await expect(mine).toHaveClass(/\brow\b/);
      await expect(mine.locator(".pill svg")).toHaveCount(1);
      await expect(mine.locator(".presence")).toBeHidden();

      // Without the away sign the pill is the short word, and the whole words come back with the plaque.
      state.table.seats[0].presence = "here";
      await lookApply(page, { type: "sync", seq: 0, ...state });
      await expect(mine.locator(".pill")).toHaveText(short);
      await page.setViewportSize({ width: 1920, height: 1080 });
      await expect(mine).not.toHaveClass(/\brow\b/);
      await expect(mine.locator(".pill")).toHaveText(whole);
    });
  }
});

// The round panel keeps its width as the bids come in, and says in a called-out round, on two lines, which round it is after
// the round's number.
test.describe("the compact round panel", () => {
  for (const [width, height] of [
    [1180, 746],
    [1024, 690],
  ] as const) {
    test.describe(`at ${width} by ${height}`, () => {
      test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

      test("keeps its width while the bids come in", async ({ page }) => {
        await openCompact(page, "table-4-players", "en");
        const state = stateOf("table-4-players");
        const widthOf = () => page.locator(".roundpanel").evaluate((panel) => panel.getBoundingClientRect().width);
        const before = await widthOf();
        for (const [at, seat] of [1, 2, 3].entries()) {
          state.snapshot.seats[seat].bet = 2;
          await lookApply(page, { type: "game", seq: at + 1, game: 1, event: { kind: "betPlaced", seat, bet: 2 }, snapshot: state.snapshot });
          expect(await widthOf(), `after ${at + 1} bids`).toBeCloseTo(before, 1);
        }
      });

      test("puts the round type, in its own colour, after the round's number where it is called out on two lines", async ({ page }) => {
        await openCompact(page, "table-4-players", "en");
        const state = stateOf("table-4-players");
        state.snapshot.round.type = "forehead";
        await lookApply(page, { type: "sync", seq: 0, ...state });
        const shown = await page.evaluate(() => {
          const visible = (selector: string) => {
            const node = document.querySelector<HTMLElement>(selector)!;
            return node.getClientRects().length > 0 && getComputedStyle(node).display !== "none" ? { words: node.textContent!.trim(), color: getComputedStyle(node).color } : null;
          };
          const gold = (() => {
            const probe = document.createElement("span");
            probe.style.color = "var(--gold-bright)";
            document.body.appendChild(probe);
            const colour = getComputedStyle(probe).color;
            probe.remove();
            return colour;
          })();
          return { called: visible(".rpc-called"), type: visible(".rpc-type"), gold, form: document.querySelector<HTMLElement>(".roundpanel")!.dataset.form };
        });
        if (shown.form === "lines") {
          expect(shown.called?.words).toMatch(/Forehead$/);
          expect(shown.called?.color).toBe(shown.gold);
          expect(shown.type, "the type is not said twice").toBeNull();
        } else {
          expect(shown.called, "the type is not said twice").toBeNull();
          expect(shown.type?.words).toBe("Forehead");
          expect(shown.type?.color).toBe(shown.gold);
        }
      });
    });
  }
});

// The server's restart banner stays up for minutes: in the compact table it stands between the corner buttons and the
// round panel, inside the window and over nothing a finger has to reach.
for (const [width, height, touch] of [
  [960, 600, true],
  [1180, 746, true],
  [1024, 640, false],
] as const) {
  test.describe(`the restart banner over the compact table at ${width} by ${height} with ${touch ? "a finger" : "a mouse"}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    for (const language of ["en", "ro"]) {
      for (const shot of ["notice-restarting", "menu-restarting"]) {
        test(`over ${shot} in ${language} is inside the window and clear of every control`, async ({ page }) => {
          await page.goto(`/look.html?shot=${shot}&lang=${language}`);
          await page.waitForSelector("body[data-ready]");
          const banner = page.locator('.notice[data-kind="restart"]');
          await expect(banner).toBeVisible();
          await expect(banner).toContainText("18:45");
          const found = await page.evaluate(() => {
            const note = document.querySelector('.notice[data-kind="restart"]')!.getBoundingClientRect();
            const meets = (box: DOMRect) => box.left < note.right && box.right > note.left && box.top < note.bottom && box.bottom > note.top;
            const over = Array.from(document.querySelectorAll<HTMLElement>("button, a[href], .roundpanel, .edge-tab"))
              .filter((node) => !node.closest("[hidden]") && !node.closest(".notices") && node.getBoundingClientRect().width > 0)
              .filter((node) => meets(node.getBoundingClientRect()))
              .map((node) => `${node.className || node.tagName}: ${node.textContent}`);
            return { over, inside: note.left >= -0.5 && note.right <= window.innerWidth + 0.5 && note.top >= -0.5 && note.bottom <= window.innerHeight + 0.5 };
          });
          expect(found).toEqual({ over: [], inside: true });
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        });
      }
    }
  });
}

// A window resized into the compact table, or out of it, is drawn as one opened there, across every line of the table.
for (const [touch, windows] of [
  [false, [[1920, 1080], [1280, 720], [1100, 700], [1024, 640], [1366, 686], [1024, 600], [950, 600], [949, 600], [950, 599], [1162, 584], [1161, 700], [1200, 610]]],
  [true, [[1366, 1024], [1180, 820], [1024, 690], [960, 600], [949, 600], [950, 599], [844, 390], [1180, 746], [1366, 1024], [1024, 1366], [820, 1180]]],
] as [boolean, [number, number][]][]) {
  test.describe(`a window resized into the compact table with ${touch ? "a finger" : "a mouse"}`, () => {
    test.use({ viewport: { width: windows[0][0], height: windows[0][1] }, hasTouch: touch, isMobile: touch });

    for (const shot of ["table-4-players", "table-6-players", "bidding"]) {
      test(`is drawn as if it had been opened there, with ${shot}`, async ({ page, browser }) => {
        await open(page, shot, "en");
        for (const [width, height] of windows.slice(1)) {
          await page.setViewportSize({ width, height });
          await page.waitForTimeout(500);
          const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 });
          const opened = await context.newPage();
          await opened.goto(new URL(`/look.html?shot=${shot}&lang=en`, page.url()).href);
          await opened.waitForSelector("body[data-ready]");
          await opened.waitForTimeout(400);
          const fresh = await everything(opened);
          await context.close();
          expect(await everything(page), `${width} by ${height}`).toEqual(fresh);
          // The menu bar and the table agree: no bar where the table is compact or the phone's, a bar where it is the
          // desktop's, laid or whole.
          const barless = (await page.locator(".window").getAttribute("data-layout")) !== "desktop" || (await page.locator(".view").getAttribute("data-fit")) === "compact";
          expect(await page.locator(".menu-band").isHidden(), `${width} by ${height}: the bar goes with the table`).toBe(barless);
        }
      });
    }
  });
}

// An upright tablet where the compact table does not fit is given the whole table and a hint to turn it sideways.
test.describe("the hint to turn a tablet sideways", () => {
  test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true });

  const hint = (page: Page) => page.locator(".tablet-hint");

  for (const language of ["en", "ro"]) {
    for (const [players, shot] of SHOTS) {
      const compact = players === 2;
      test(`${compact ? "gives way to the compact table" : "stands in the empty band between the corner panels and the table"}, with ${players} players in ${language}`, async ({ page }) => {
        await page.goto(`/look.html?shot=${shot}&lang=${language}`);
        await page.waitForSelector("body[data-ready]");
        if (compact) {
          await expect(page.locator(".view")).toHaveAttribute("data-fit", "compact");
          await expect(hint(page)).toBeHidden();
          return;
        }
        await expect(page.locator(".view")).not.toHaveAttribute("data-fit", /^(compact|laid)$/);
        await expect(hint(page)).toBeVisible();
        await expect(hint(page)).toContainText(language === "en" ? "Turn your tablet sideways: the table needs the room." : "Rotește tableta: masa are nevoie de loc.");
        const found = await page.evaluate(() => {
          const rect = (node: Element) => node.getBoundingClientRect().toJSON() as { left: number; top: number; right: number; bottom: number; width: number; height: number };
          const mine = rect(document.querySelector(".tablet-hint")!);
          const others = Array.from(document.querySelectorAll<HTMLElement>(".corner-buttons .btn, .roundpanel, .seat:not([hidden]), .edge > .panel, .edge-tab, .hand .hcard:not([hidden]), .bidstrip:not([hidden]), .trump-tray, .notices .notice")).filter((node) => node.getClientRects().length > 0);
          return {
            mine,
            over: others.filter((node) => { const b = rect(node); return b.left < mine.right && b.right > mine.left && b.top < mine.bottom && b.bottom > mine.top; }).map((node) => String(node.className || node.tagName)),
            close: rect(document.querySelector(".tablet-hint .hint-close")!),
            full: document.querySelector(".tablet-hint .hint-btn") === null ? null : rect(document.querySelector(".tablet-hint .hint-btn")!),
            width: window.innerWidth,
            menuBar: document.querySelector(".menu-band") === null ? 0 : rect(document.querySelector(".menu-band")!).bottom,
          };
        });
        expect(found.over, "covers nothing").toEqual([]);
        expect(found.mine.left, "inside the window").toBeGreaterThanOrEqual(0);
        expect(found.mine.right, "inside the window").toBeLessThanOrEqual(found.width);
        expect(found.close.width, "its X is a target").toBeGreaterThanOrEqual(44);
        expect(found.close.height, "its X is a target").toBeGreaterThanOrEqual(44);
        expect(found.close.right, "its X in the top right").toBeLessThanOrEqual(found.mine.right + 0.5);
        expect(found.close.top, "its X in the top right").toBeLessThanOrEqual(found.mine.top + 10);
        expect(found.full, "a Full screen button where the browser has it").not.toBeNull();
      });
    }
  }

  test("is put away by its X for the visit, and stays away after a reload", async ({ page }) => {
    await page.goto("/look.html?shot=table-4-players&lang=en");
    await page.waitForSelector("body[data-ready]");
    await expect(hint(page)).toBeVisible();
    await hint(page).locator(".hint-close").click();
    await expect(hint(page)).toBeHidden();
    expect(await page.evaluate(() => window.sessionStorage.getItem("whist.turnHintDismissed"))).toBe("1");
    await page.reload();
    await page.waitForSelector("body[data-ready]");
    await expect(page.locator(".view")).not.toHaveAttribute("data-fit", /^(compact|laid)$/);
    await expect(hint(page)).toBeHidden();
  });

  test("is not at the main menu, and not under a mouse", async ({ page, browser }) => {
    await page.goto("/look.html?shot=menu&lang=en");
    await page.waitForSelector("body[data-ready]");
    await expect(hint(page)).toBeHidden();
    const context = await browser.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: false, deviceScaleFactor: 1 });
    const mouse = await context.newPage();
    await mouse.goto(new URL("/look.html?shot=table-4-players&lang=en", page.url()).href);
    await mouse.waitForSelector("body[data-ready]");
    await mouse.waitForTimeout(300);
    await expect(mouse.locator(".tablet-hint")).toBeHidden();
    await context.close();
  });

  test("is not given to a phone, which has its own", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/look.html?shot=table-4-players&lang=en");
    await page.waitForSelector("body[data-ready]");
    await expect(hint(page)).toBeHidden();
    await expect(page.locator(".rotate-hint")).toBeVisible();
  });

  test("goes where the window turns sideways, and comes back upright", async ({ page }) => {
    await page.goto("/look.html?shot=table-4-players&lang=en");
    await page.waitForSelector("body[data-ready]");
    await expect(hint(page)).toBeVisible();
    await expect(page.locator(".menu-band")).toBeVisible();
    await page.setViewportSize({ width: 1180, height: 820 });
    await expect(page.locator(".view")).toHaveAttribute("data-fit", "compact");
    await expect(hint(page)).toBeHidden();
    await expect(page.locator(".menu-band")).toBeHidden();
    await page.setViewportSize({ width: 820, height: 1180 });
    await expect(page.locator(".view")).not.toHaveAttribute("data-fit", /^(compact|laid)$/);
    await expect(hint(page)).toBeVisible();
    await expect(page.locator(".menu-band")).toBeVisible();
  });
});
