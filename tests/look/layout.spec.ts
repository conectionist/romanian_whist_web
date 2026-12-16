import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { flightStart } from "./flight";
import { fanBounds } from "../../src/table/geometry/hand";
import { isTop, stepsFromBottom } from "../../src/table/geometry/seats";

const HERE = dirname(fileURLToPath(import.meta.url));
const LOOK = join(HERE, "../../libs/romanian_whist_server/protocol/look");
// The table for two is the web app's own, and the others are the server's.
const stateOf = (name: string) => JSON.parse(readFileSync(join(name === "table-2-players" ? join(HERE, "fixtures") : LOOK, `${name}.json`), "utf8")).state;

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
        for (const button of await page.locator(".corner-buttons .btn").all()) {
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
// scaled one and back has its elements in another order.
const everything = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll(".view *"))
      .filter((node) => node.getClientRects().length > 0)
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
// cut down to: the prompt holds the hand while it asks for a card.
async function dealt(page: Page, shot: string, cards: number) {
  const state = stateOf(shot);
  state.snapshot.seats[0].hand = state.snapshot.seats[0].hand.slice(0, cards);
  state.snapshot.seats[0].cards = cards;
  state.prompt.hand = state.snapshot.seats[0].hand;
  state.prompt.legal = state.prompt.hand.map((_: string, at: number) => at);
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
  await expect(page.locator(".bubble:not([hidden])")).toHaveText(/bid/i);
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
        // The bubble hangs from the top of your panel in the last form, and above it otherwise.
        const where = await page.evaluate(() => ({ pill: document.querySelector(".bubble:not([hidden]) .bubble-pill")!.getBoundingClientRect().top, seat: document.querySelector('.seat[data-seat="0"]')!.getBoundingClientRect().top }));
        if ((await measure(page)).last) {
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

// The countdown stands on your panel while you bid, and what the panel says then is still to be read.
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
        return { says: pill.textContent, covered: over.left < text.right && over.right > text.left && over.top < baseline && over.bottom > text.top, foot: over.bottom };
      });
      expect(found.says).toMatch(/^(Bidding|Licitează)/);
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
        // The foot of each card that has some under your panel, at its left where the next card does not cover it.
        const spots = await page.evaluate(() => {
          const panel = document.querySelector('.seat[data-seat="0"]')!.getBoundingClientRect();
          return Array.from(document.querySelectorAll<HTMLElement>(".hand .hcard:not([hidden])"), (card) => {
            const probe = document.createElement("div");
            probe.style.cssText = "position:absolute;left:18%;top:60%;width:0;height:0;pointer-events:none";
            card.appendChild(probe);
            const at = probe.getBoundingClientRect();
            probe.remove();
            return { card: card.dataset.card!, x: at.x, y: at.y, under: at.x > panel.left + 2 && at.x < panel.right - 2 && at.y > panel.top + 2 && at.y < panel.bottom - 2 && at.y < window.innerHeight };
          }).filter((spot) => spot.under);
        });
        expect(spots.length, "some card has its foot under your panel").toBeGreaterThan(0);
        for (const spot of spots) {
          await page.mouse.move(spot.x, spot.y);
          const hit = await page.evaluate(([x, y]) => (document.elementFromPoint(x, y)?.closest(".hcard") as HTMLElement | null)?.dataset.card ?? null, [spot.x, spot.y]);
          expect(hit, `the foot of ${spot.card}`).toBe(spot.card);
          expect(await page.locator(`.hand [data-card="${spot.card}"]`).evaluate((node) => node.matches(":hover")), `${spot.card} is under the pointer`).toBe(true);
        }
      });
    }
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
  [1161, 584, false, false],
  [1024, 600, false, false],
  [1366, 1024, true, false],
  [1180, 820, true, false],
];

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
