import { expect, test, type Page } from "@playwright/test";

// The panels of the desktop's table: the two buttons and the round panel in the corners, the trick panel and the
// scores at the edges, each with a tab. These tests measure them in the browser, where their sizes and the
// scale they are drawn at are real, and never let one touch another, a player's card, the tray or your hand.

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
}

async function open(page: Page, shot: string, language: string): Promise<void> {
  await page.goto(`/look.html?shot=${shot}&lang=${language}`);
  await page.waitForSelector("body[data-ready]");
  await expect(page.locator(".window")).toHaveAttribute("data-layout", "desktop");
}

async function measure(page: Page): Promise<Measured> {
  return page.evaluate(() => {
    const box = (name: string, node: Element): Box => {
      const b = node.getBoundingClientRect();
      return { name, x: b.x, y: b.y, r: b.right, b: b.bottom };
    };
    const shown = (selector: string) => Array.from(document.querySelectorAll(selector)).filter((node) => node.getClientRects().length > 0);
    const strip = document.querySelector(".bidstrip:not([hidden])");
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
        ...shown(".hand .hcard:not([hidden])").map((node) => box("a card of your hand", node)),
      ],
      strip: strip === null ? null : box("bid strip", strip),
    };
  });
}

const overlap = (a: Box, b: Box) => a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b;

// A tab stands against its own panel, overlapping its edge by a hair on purpose.
const OWN: Record<string, string> = { "left tab": "trick panel", "right tab": "scores" };

function expectApart(m: Measured, where: string): void {
  const touching: string[] = [];
  m.panels.forEach((a, at) => {
    for (const b of m.panels.slice(at + 1)) {
      if (overlap(a, b) && OWN[a.name] !== b.name && OWN[b.name] !== a.name) {
        touching.push(`${a.name} and ${b.name}`);
      }
    }
    for (const b of m.others) {
      if (overlap(a, b)) {
        touching.push(`${a.name} and ${b.name}`);
      }
    }
    if (m.strip !== null && overlap(a, m.strip)) {
      touching.push(`${a.name} and the bid strip`);
    }
  });
  expect(touching, where).toEqual([]);
}

// The windows the desktop's table gets, by a mouse and by a finger, and the numbers of players whose table is the
// compact one there: its menu button is a third button and its folded panels are their tabs alone.
const ALL = [2, 3, 4, 5, 6];
const WINDOWS: { width: number; height: number; touch: boolean; compact: number[] }[] = [
  { width: 1366, height: 640, touch: false, compact: [] },
  { width: 1366, height: 590, touch: false, compact: [] },
  { width: 1920, height: 1080, touch: false, compact: [] },
  { width: 1024, height: 768, touch: false, compact: ALL },
  { width: 1280, height: 800, touch: true, compact: ALL },
  { width: 1100, height: 740, touch: true, compact: ALL },
  { width: 820, height: 1180, touch: true, compact: [2] },
  { width: 744, height: 1133, touch: true, compact: [2] },
];

const SHOTS: [number, string][] = [
  [2, "table-2-players"],
  [3, "table-3-players"],
  [4, "table-4-players"],
  [5, "table-5-players"],
  [6, "table-6-players"],
];

for (const { width, height, touch, compact } of WINDOWS) {
  test.describe(`the panels at ${width} by ${height} with ${touch ? "a finger" : "a mouse"}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    for (const language of ["en", "ro"]) {
      for (const [players, shot] of SHOTS) {
        test(`touch nothing else with ${players} players in ${language}, open and folded`, async ({ page }) => {
          const is = compact.includes(players);
          await open(page, shot, language);
          if (is) {
            // The compact table opens the panels it has room for: the player's choice opens the rest.
            for (const side of ["right", "left"]) {
              const tab = page.locator(`.edge[data-edge="${side}"] .edge-tab`);
              if ((await tab.getAttribute("aria-expanded")) === "false") {
                await tab.click();
              }
              await expect(tab).toHaveAttribute("aria-expanded", "true");
            }
          }
          const open_ = await measure(page);
          const buttons = is ? ["button history", "button last-trick", "button menu"] : ["button history", "button last-trick"];
          expect(open_.panels.map((box) => box.name).sort()).toEqual([...buttons, "left tab", "right tab", "round panel", "scores", "trick panel"]);
          expectApart(open_, "open");

          await page.locator('.edge[data-edge="right"] .edge-tab').click();
          await page.locator('.edge[data-edge="left"] .edge-tab').click();
          const folded = await measure(page);
          const scores = (m: Measured) => m.panels.find((box) => box.name === "scores")!;
          if (is) {
            // Folded, the compact table keeps each panel's tab alone, at the window's edge.
            expect(folded.panels.map((box) => box.name).sort()).toEqual([...buttons, "left tab", "right tab", "round panel"]);
          } else {
            // Folded: the scores are narrower, and the trick panel is hidden, its tab alone.
            expect(folded.panels.map((box) => box.name).sort()).toEqual([...buttons, "left tab", "right tab", "round panel", "scores"]);
            expect(scores(folded).r - scores(folded).x).toBeLessThan(scores(open_).r - scores(open_).x);
          }
          expectApart(folded, "folded");
        });
      }
    }
  });
}

// The bids stand on top of every panel, on a mouse's table and a finger's.
for (const { width, height, touch } of WINDOWS) {
  test.describe(`the bid strip at ${width} by ${height} with ${touch ? "a finger" : "a mouse"}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    for (const shot of ["bidding", "table-bidding-8"]) {
      test(`${shot} is under no panel, folded or not`, async ({ page }) => {
        await open(page, shot, "en");
        const first = await measure(page);
        expect(first.strip).not.toBeNull();
        expectApart(first, "open");
        await page.locator('.edge[data-edge="right"] .edge-tab').click();
        await page.locator('.edge[data-edge="left"] .edge-tab').click();
        expectApart(await measure(page), "folded");
      });
    }
  });
}

for (const [width, height] of [
  [1366, 640],
  [1366, 590],
] as const) {
  test.describe(`the edge panels at ${width} by ${height}`, () => {
    test.use({ viewport: { width, height } });

    test("stand at the window's edges, about the middle of the height their table leaves them", async ({ page }) => {
      await open(page, "table-2-players", "en");
      const edges = await page.evaluate(() => {
        const view = document.querySelector(".view")!.getBoundingClientRect();
        const of = (side: string) => {
          const edge = document.querySelector(`.edge[data-edge="${side}"]`)!;
          const panel = edge.querySelector(".panel")!.getBoundingClientRect();
          const tab = edge.querySelector(".edge-tab")!.getBoundingClientRect();
          return { panelX: panel.x - view.x, panelR: view.right - panel.right, panelMiddle: (panel.top + panel.bottom) / 2 - view.y, tabMiddle: (tab.top + tab.bottom) / 2 - view.y };
        };
        return { height: view.height, left: of("left"), right: of("right") };
      });
      // Two players: half way down.
      for (const side of [edges.left, edges.right]) {
        expect(side.panelMiddle).toBeCloseTo(edges.height / 2, 0);
        expect(side.tabMiddle).toBeCloseTo(edges.height / 2, 0);
      }
      // The panels stand 8 from the window's edge.
      expect(edges.left.panelX).toBeCloseTo(8, 0);
      expect(edges.right.panelR).toBeCloseTo(8, 0);

      // A resize moves them with the window's middle.
      await page.setViewportSize({ width: 1280, height: 900 });
      await expect
        .poll(() =>
          page.evaluate(() => {
            const view = document.querySelector(".view")!.getBoundingClientRect();
            const panel = document.querySelector(".edge .panel")!.getBoundingClientRect();
            return Math.round((panel.top + panel.bottom) / 2 - view.y - view.height / 2);
          }),
        )
        .toBe(0);
    });

    test("have a tab with the desktop's proportions, which overlaps the panel's edge by 2", async ({ page }) => {
      await open(page, "table-4-players", "en");
      const tabs = await page.evaluate(() => {
        return ["left", "right"].map((side) => {
          const edge = document.querySelector(`.edge[data-edge="${side}"]`)!;
          const node = edge.querySelector<HTMLElement>(".panel")!;
          const panel = node.getBoundingClientRect();
          const tab = edge.querySelector(".edge-tab")!.getBoundingClientRect();
          // The panels are scaled by the table's scale, and the tab with them.
          const scale = panel.width / parseFloat(getComputedStyle(node).width);
          return { scale, w: tab.width, h: tab.height, overlap: side === "left" ? panel.right - tab.left : tab.right - panel.left };
        });
      });
      for (const tab of tabs) {
        // 1.4 and 3.6 of the 17 px text.
        expect(tab.w / tab.scale).toBeCloseTo(1.4 * 17, 0);
        expect(tab.h / tab.scale).toBeCloseTo(3.6 * 17, 0);
        expect(tab.overlap).toBeCloseTo(2, 0);
      }
    });

    test("hide the trick panel to its tab, which then stands on the window's very edge", async ({ page }) => {
      await open(page, "table-4-players", "en");
      await page.locator('.edge[data-edge="left"] .edge-tab').click();
      await expect(page.locator(".trickpanel")).toBeHidden();
      const x = await page.locator('.edge[data-edge="left"] .edge-tab').evaluate((tab) => tab.getBoundingClientRect().x);
      expect(x).toBeCloseTo(0, 1);
      // And the scores' tab stays against the scores, 8 from the edge, folded.
      await page.locator('.edge[data-edge="right"] .edge-tab').click();
      const folded = await page.evaluate(() => {
        const view = document.querySelector(".view")!.getBoundingClientRect();
        const panel = document.querySelector(".score")!.getBoundingClientRect();
        return { gap: view.right - panel.right };
      });
      expect(folded.gap).toBeCloseTo(8, 0);
    });

    for (const language of ["en", "ro"]) {
      test(`fold the scores down to the names, the bids and the tricks, the names in the column they have open, in ${language}`, async ({ page }) => {
        await open(page, "table-6-players", language);
        const names = () =>
          page.evaluate(() => {
            const grid = document.querySelector(".score-grid")!;
            const heads = Array.from(grid.querySelectorAll<HTMLElement>(".th"));
            const shown = heads.filter((head) => head.getClientRects().length > 0);
            const first = heads[0].getBoundingClientRect();
            // The grid's own width, before the panel's scale.
            const scale = first.width / parseFloat(getComputedStyle(heads[0]).width);
            return { shown: shown.map((head) => head.textContent), name: first.width / scale, panel: document.querySelector(".score")!.getBoundingClientRect().width / scale };
          });
        const open_ = await names();
        expect(open_.shown).toHaveLength(5);
        await page.locator('.edge[data-edge="right"] .edge-tab').click();
        const folded = await names();
        expect(folded.shown).toHaveLength(3);
        expect(folded.name).toBeCloseTo(open_.name, 1);
        expect(folded.panel).toBeLessThan(open_.panel);
        // And the panel opens again as it was.
        await page.locator('.edge[data-edge="right"] .edge-tab').click();
        expect(await names()).toEqual(open_);
      });
    }

    test("keep a long name's column as wide as it is open, whatever the names", async ({ page }) => {
      await open(page, "table-4-players", "en");
      const widths = await page.evaluate(async () => {
        const look = (window as unknown as { look: { apply(text: string, animate: boolean): Promise<void> } }).look;
        const name = () => {
          const head = document.querySelector<HTMLElement>(".score-grid .th.player")!;
          return parseFloat(getComputedStyle(head).width);
        };
        const board = document.querySelector<HTMLElement>(".score")!;
        const fold = () => document.querySelector<HTMLElement>('.edge[data-edge="right"] .edge-tab')!.click();
        const message = (long: string) => ({
          type: "game",
          seq: 1,
          game: 1,
          event: { kind: "trickStarted", trick: 3, leader: 3 },
          snapshot: {
            you: 0,
            status: "inProgress",
            phase: "playing",
            round: { index: 7, count: 26, type: "normal", tricks: 5, trick: 3, trump: "9S", leader: 3 },
            active: null,
            forbiddenBet: null,
            bets: { placed: 4, sum: 1 },
            table: { ledBy: 3, leadSuit: null, cards: [] },
            seats: [
              { name: "Player", bidOrder: 2, bet: 0, won: 0, cards: 3, roundScore: 0, total: 23, wins: 0, losses: 1, hand: ["QD", "7C", "8H"] },
              { name: long, bidOrder: 3, bet: 1, won: 1, cards: 3, roundScore: 0, total: 31, wins: 1, losses: 0 },
              { name: "Bogdan", bidOrder: 4, bet: 0, won: 0, cards: 3, roundScore: 0, total: 16, wins: 0, losses: 2 },
              { name: "Cristina", bidOrder: 1, bet: 0, won: 0, cards: 3, roundScore: 0, total: 5, wins: 0, losses: 3 },
            ],
          },
        });
        const out: Record<string, number> = {};
        fold();
        out.shortFolded = name();
        out.shortFoldedPanel = board.offsetWidth;
        // A name that is wider than the panel may be: it gives way in the open panel, and so in the folded one.
        await look.apply(JSON.stringify(message("Alexandrina-Magdalena Constantinescu")), false);
        out.longFolded = name();
        out.longFoldedPanel = board.offsetWidth;
        fold();
        out.longOpen = name();
        out.longOpenPanel = board.offsetWidth;
        return out;
      });
      expect(widths.longFolded).toBeGreaterThan(widths.shortFolded);
      // Open, the panel stops at 236; the names have what the numbers leave.
      expect(widths.longOpenPanel).toBeLessThanOrEqual(236.5);
      // Folded, the column is what it is open, so the panel is narrower by the points and the run.
      expect(widths.longFolded).toBeCloseTo(widths.longOpen, 1);
      expect(widths.longFoldedPanel).toBeLessThan(widths.longOpenPanel);
    });

    test("keep a choice through a resize", async ({ page }) => {
      await open(page, "table-4-players", "en");
      await expect(page.locator('.edge[data-edge="left"] .edge-tab')).toHaveAttribute("aria-expanded", "true");
      await expect(page.locator('.edge[data-edge="right"] .edge-tab')).toHaveAttribute("aria-expanded", "true");
      await page.locator('.edge[data-edge="left"] .edge-tab').click();
      await expect(page.locator('.edge[data-edge="left"] .edge-tab')).toHaveAttribute("aria-expanded", "false");
      await page.setViewportSize({ width: 1100, height: 700 });
      await expect(page.locator(".trickpanel")).toBeHidden();
      await page.setViewportSize({ width, height });
      await expect(page.locator(".trickpanel")).toBeHidden();
    });
  });
}

// A finger can take a tab: its touch area is 44 pixels each way, and a bid stays on top.
for (const [width, height] of [
  [820, 1180],
  [744, 1133],
] as const) {
  test.describe(`the tabs at ${width} by ${height} with a finger`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test("take a touch 21 pixels from their middle, up and down, and 42 from the panel's side, but not 25 and 47", async ({ page }) => {
      await open(page, "table-4-players", "en");
      for (const side of ["left", "right"] as const) {
        const found = await page.evaluate((edge) => {
          const tab = document.querySelector(`.edge[data-edge="${edge}"] .edge-tab`)!;
          const box = tab.getBoundingClientRect();
          const y = box.y + box.height / 2;
          const x = box.x + box.width / 2;
          const on = (px: number, py: number) => document.elementFromPoint(px, py)?.closest(".edge-tab") === tab;
          // The tab's flat side is against the panel or the window's edge, and its touch area grows away from it.
          const flat = edge === "left" ? box.left : box.right;
          const away = (by: number) => (edge === "left" ? flat + by : flat - by);
          return { up: on(x, y - 21), down: on(x, y + 21), beyondUp: on(x, y - 25), beyondDown: on(x, y + 25), outwardIn: on(away(42), y), outwardOut: on(away(47), y) };
        }, side);
        expect(found, side).toEqual({ up: true, down: true, beyondUp: false, beyondDown: false, outwardIn: true, outwardOut: false });
      }
    });
  });
}

// The restart banner stays up for minutes, over everything at the top of the table.
for (const [width, height] of [
  [390, 844],
  [375, 553],
  [360, 640],
] as const) {
  test.describe(`the hint to turn the phone at ${width} by ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    for (const language of ["en", "ro"]) {
      test(`stands clear below the restart banner, in ${language}`, async ({ page }) => {
        await open(page, "notice-restarting", language);
        await expect(page.locator(".rotate-hint")).toBeVisible();
        const gap = () =>
          page.evaluate(() => {
            const banner = document.querySelector('[data-notice="restart"]')!.getBoundingClientRect();
            return document.querySelector(".rotate-hint")!.getBoundingClientRect().top - banner.bottom;
          });
        await expect.poll(gap).toBeGreaterThanOrEqual(6);
        expect(await gap()).toBeLessThan(8);
      });
    }
  });
}
