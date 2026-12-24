import { expect, test, type Page } from "@playwright/test";
import type { Step } from "../../src/tutorial/coach";
import type { Spot } from "../../src/tutorial/steps";

// The lesson drawn at the sizes a computer's table is laid out for, in both languages. Each test plays the lesson through once
// and looks at every step as it comes: the bubble stays inside the window and off what the step lights, its type is
// readable, and something is lit where the step names it.

// The smallest window a mouse gets the laid table in is 1162 by 584: one pixel less in either way is the compact table.
const SIZES = [
  [1920, 1080],
  [1366, 686],
  [1162, 584],
] as const;

const LANGUAGES = ["en", "ro"] as const;

interface Box {
  x: number;
  y: number;
  r: number;
  b: number;
}

interface Seen {
  layer: boolean;
  lesson: boolean;
  step: number;
  window: { w: number; h: number };
  bubble: Box;
  scrolls: boolean;
  clipped: boolean;
  holes: Box[];
  rings: number;
  // For each place a step names: whether the table draws it now and where the middle of what it is lies.
  named: { part: string; centres: { x: number; y: number }[] }[];
  text: { name: string; size: number }[];
  foot: { leave: Box; count: Box; next: Box | null };
  next: boolean;
  ringBoxes: Box[];
  // The top of your name panel, which lies over the foot of your cards.
  plate: number;
  // The score panel: the players in the order it lists them, and the words of its points column.
  players: string[];
  points: Box[];
  // The sheets that are open.
  sheets: Box[];
  // For each paragraph with a line break of its own, whether what follows the break stands on a lower line.
  broken: boolean[];
}

// What on the table each part of a step is, by selectors written here and not taken from the lesson's own.
function selectorOf(spot: Spot): string {
  const seat = spot.seat;
  const sheet = (name: string) => `.sheet-layer:not([hidden]) .sheet[data-sheet="${name}"]:not([hidden])`;
  switch (spot.part) {
    case "hand":
    case "handCard":
      return ".hand .hcard";
    case "bidStrip":
      return ".bidstrip:not([hidden])";
    case "bidButton":
      return ".bidstrip:not([hidden]) .opt";
    case "trump":
      return ".trump-tray";
    case "playerCard":
      return `.panel.seat[data-seat="${seat}"]`;
    case "openCards":
    case "openCard":
      return `.open-cards[data-seat="${seat}"] .card`;
    case "tableCard":
    case "tableCards":
      return ".trick .card";
    case "leadMark":
      return ".lead-mark";
    case "roundPanel":
      return ".roundpanel";
    case "cardsDealt":
      return ".roundpanel .rp-sub > span:first-child";
    case "scoreboard":
      return "#edge-scores";
    case "runColumn":
      return "#edge-scores .run-column";
    case "trickPanel":
      return "#edge-trick";
    case "lastTrickButton":
      return '.corner-buttons [data-button="last-trick"]';
    case "lastTrickSheet":
      return sheet("last-trick");
    case "lastTrickClose":
      return `${sheet("last-trick")} [data-action="close"]`;
    case "roundResults":
      return `${sheet("round")} .sheet-table`;
    case "roundRow":
      return `${sheet("round")} .sheet-table [data-row="${seat}"]`;
    case "roundContinue":
      return `${sheet("round")} [data-action="continue"]`;
    case "standings":
      return `${sheet("game-over")} .sheet-table`;
    case "finalHistory":
      return `${sheet("game-over")} [data-action="history"]`;
    case "finalNewGame":
      return `${sheet("game-over")} [data-action="play-again"]`;
    case "finalMainMenu":
      return `${sheet("game-over")} [data-action="main-menu"]`;
    case "menuBar":
      return ".menu-band";
  }
}

async function open(page: Page, language: string): Promise<void> {
  await page.goto(`/look.html?lesson=1&lang=${language}`);
  await page.waitForSelector("body[data-ready]");
  await expect(page.locator(".window")).toHaveAttribute("data-layout", "desktop");
  await expect(page.locator(".view")).toHaveAttribute("data-fit", "laid");
}

interface LessonHook {
  playTo(step: number): Promise<boolean>;
  shown(): Step | null;
  on(): boolean;
  answer(): Promise<void>;
}

// The lesson is played to this step, which is then on show; false if it never gets there.
const reach = (page: Page, step: number) => page.evaluate((target) => (window as unknown as { look: { lesson: LessonHook } }).look.lesson.playTo(target), step);
const shown = (page: Page) => page.evaluate(() => (window as unknown as { look: { lesson: LessonHook } }).look.lesson.shown());

async function settle(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

async function see(page: Page, selectors: string[]): Promise<Seen> {
  return page.evaluate((wanted) => {
    const box = (node: Element): Box => {
      const b = node.getBoundingClientRect();
      return { x: b.x, y: b.y, r: b.right, b: b.bottom };
    };
    const layer = document.querySelector<HTMLElement>(".coach-layer");
    const bubble = document.querySelector<HTMLElement>(".coach-bubble")!;
    const frame = document.querySelector<HTMLElement>(".window")!;
    // A hole of the dim is a rounded rectangle: the path starts after the corner on the top edge, runs right to the corner,
    // and the first vertical run ends before the corner below.
    const holes: Box[] = [];
    const path = document.querySelector(".coach-dim path")?.getAttribute("d") ?? "";
    for (const part of path.split("Z").filter((piece) => piece.length > 0)) {
      const m = /^M(-?[\d.]+),(-?[\d.]+)H(-?[\d.]+)A(-?[\d.]+),[\d.]+ 0 0 1 [\d.]+,[\d.]+V(-?[\d.]+)/.exec(part);
      if (m !== null) {
        const [startX, startY, rightEdge, radius, lower] = m.slice(1).map(Number);
        holes.push({ x: startX - radius, y: startY, r: rightEdge + radius, b: lower + radius });
      }
    }
    const scaleOf = (node: HTMLElement) => (node.offsetWidth === 0 ? 1 : node.getBoundingClientRect().width / node.offsetWidth);
    const size = (node: HTMLElement) => parseFloat(getComputedStyle(node).fontSize) * scaleOf(node);
    const text: { name: string; size: number }[] = [];
    for (const [name, selector] of [
      ["title", ".coach-title"],
      ["text", ".coach-text p"],
      ["count", ".coach-count"],
      ["Leave", ".coach-leave"],
      ["Next", ".coach-next:not([hidden])"],
    ] as const) {
      for (const node of bubble.querySelectorAll<HTMLElement>(selector)) {
        text.push({ name, size: size(node) });
      }
    }
    const next = bubble.querySelector<HTMLElement>(".coach-next:not([hidden])");
    const origin = frame.getBoundingClientRect();
    const inWindow = (b: Box): Box => ({ x: b.x - origin.x, y: b.y - origin.y, r: b.r - origin.x, b: b.b - origin.y });
    const named = wanted.map((selector) => ({
      part: selector,
      centres: Array.from(document.querySelectorAll<HTMLElement>(selector))
        .filter((node) => node.getClientRects().length > 0 && node.getBoundingClientRect().width > 0)
        .map((node) => {
          const b = inWindow(box(node));
          return { x: (b.x + b.r) / 2, y: (b.y + b.b) / 2 };
        }),
    }));
    return {
      layer: layer !== null && !layer.hidden,
      lesson: frame.hasAttribute("data-lesson"),
      step: Number(/(\d+)/.exec(bubble.querySelector(".coach-count")?.textContent ?? "")?.[1] ?? 0),
      window: { w: origin.width, h: origin.height },
      bubble: inWindow(box(bubble)),
      scrolls: bubble.dataset.scrolls === "true",
      // Something of the bubble's words runs out of it: its pointer is meant to stand outside, and is left out.
      clipped: Array.from(bubble.querySelectorAll<HTMLElement>(".coach-title, .coach-text, .coach-text p, .coach-foot, .coach-leave, .coach-count, .coach-next:not([hidden])")).some((node) => {
        const inner = node.getBoundingClientRect();
        const outer = bubble.getBoundingClientRect();
        return inner.right > outer.right + 0.5 || inner.bottom > outer.bottom + 0.5 || inner.left < outer.left - 0.5 || inner.top < outer.top - 0.5 || node.scrollWidth > node.clientWidth + 1;
      }),
      holes,
      rings: document.querySelectorAll(".coach-ring").length,
      named,
      text,
      foot: {
        leave: inWindow(box(bubble.querySelector(".coach-leave")!)),
        count: inWindow(box(bubble.querySelector(".coach-count")!)),
        next: next === null ? null : inWindow(box(next)),
      },
      next: next !== null,
      ringBoxes: Array.from(document.querySelectorAll(".coach-ring")).map((node) => inWindow(box(node))),
      plate: inWindow(box(document.querySelector('.panel.seat[data-seat="2"]')!)).y,
      players: Array.from(document.querySelectorAll("#edge-scores .name-text")).map((node) => node.textContent ?? ""),
      points: Array.from(document.querySelectorAll("#edge-scores .open-only:not(.run-column)")).flatMap((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        const words = range.getBoundingClientRect();
        return words.height > 0 && node.getBoundingClientRect().height > 0 ? [inWindow({ x: words.x, y: words.y, r: words.right, b: words.bottom })] : [];
      }),
      sheets: Array.from(document.querySelectorAll(".sheet-layer .sheet:not([hidden])")).map((node) => inWindow(box(node))),
      broken: Array.from(bubble.querySelectorAll(".coach-text p")).flatMap((node) => {
        const words = node.firstChild as Text;
        const at = words.data.indexOf("\n");
        if (at < 0) {
          return [];
        }
        const foot = (from: number) => {
          const range = document.createRange();
          range.setStart(words, from);
          range.setEnd(words, from + 1);
          return range.getBoundingClientRect().bottom;
        };
        return [foot(at + 1) > foot(at - 1) + 5];
      }),
    };
  }, selectors);
}

const overlap = (a: Box, b: Box) => a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5;
const holds = (box: Box, point: { x: number; y: number }) => box.x - 1 <= point.x && point.x <= box.r + 1 && box.y - 1 <= point.y && point.y <= box.b + 1;

for (const [width, height] of SIZES) {
  for (const language of LANGUAGES) {
    test(`play the lesson through at ${width} by ${height} in ${language}, and every step is drawn as it should be`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width, height });
      await open(page, language);
      expect(await reach(page, 1)).toBe(true);
      const count = (await shown(page))!.count;
      expect(count).toBe(45);
      let players: string[] | null = null;
      for (let number = 1; number <= count; number++) {
        expect(await reach(page, number), `step ${number} is reached`).toBe(true);
        await settle(page);
        const def = (await shown(page))!;
        const lit = def.lit;
        const seen = await see(page, lit.map(selectorOf));
        const where = `step ${number} at ${width} by ${height} in ${language}`;

        expect(seen.layer, `${where}: the layer is up`).toBe(true);
        expect(seen.lesson, `${where}: the window is in the lesson`).toBe(true);
        expect(seen.step, `${where}: the step on show`).toBe(number);
        expect(seen.next, `${where}: Next is there when the step ends with it, and only then`).toBe(def.ending === "next");

        // The bubble is inside the window.
        const { bubble, window } = seen;
        expect(bubble.x, `${where}: the bubble's left`).toBeGreaterThanOrEqual(0);
        expect(bubble.y, `${where}: the bubble's top`).toBeGreaterThanOrEqual(0);
        expect(bubble.r, `${where}: the bubble's right`).toBeLessThanOrEqual(window.w + 0.5);
        expect(bubble.b, `${where}: the bubble's foot`).toBeLessThanOrEqual(window.h + 0.5);

        // It covers nothing that is lit.
        for (const hole of seen.holes) {
          expect(overlap(bubble, hole), `${where}: the bubble over a lit place ${JSON.stringify(hole)} (bubble ${JSON.stringify(bubble)})`).toBe(false);
        }

        // Nor anything of an open sheet but its border, lit or not. The smallest window has no room beside the sheets.
        if (width >= 1366) {
          const within = seen.sheets.map((sheet) => ({ x: sheet.x + 2, y: sheet.y + 2, r: sheet.r - 2, b: sheet.b - 2 }));
          expect(within.some((sheet) => overlap(bubble, sheet)), `${where}: the bubble over the sheet`).toBe(false);
        }

        // Its words are all there, in a size that reads: 15 pixels or more.
        expect(seen.clipped, `${where}: its text runs out of the bubble`).toBe(false);
        for (const piece of seen.text) {
          expect(piece.size, `${where}: the ${piece.name}`).toBeGreaterThanOrEqual(15);
        }

        // Leave, the count and Next stand apart and inside the bubble, so that Next and Leave can be pressed.
        const { leave, count, next } = seen.foot;
        for (const [name, part] of [["Leave", leave], ["the count", count], ["Next", next]] as const) {
          if (part !== null) {
            expect(part.x, `${where}: ${name} inside the bubble`).toBeGreaterThanOrEqual(bubble.x - 0.5);
            expect(part.r, `${where}: ${name} inside the bubble`).toBeLessThanOrEqual(bubble.r + 0.5);
            expect(part.b, `${where}: ${name} inside the bubble`).toBeLessThanOrEqual(bubble.b + 0.5);
          }
        }
        expect(overlap(leave, count), `${where}: Leave over the count`).toBe(false);
        if (next !== null) {
          expect(overlap(count, next), `${where}: the count over Next`).toBe(false);
          expect(overlap(leave, next), `${where}: Leave over Next`).toBe(false);
        }

        // Where the step names something that the table draws, something is lit there; a step that names nothing is all dim.
        if (lit.length === 0) {
          expect(seen.holes, `${where}: a step that lights nothing`).toHaveLength(0);
        }
        for (const named of seen.named) {
          if (named.centres.length > 0) {
            expect(
              named.centres.some((centre) => seen.holes.some((hole) => holds(hole, centre))),
              `${where}: ${named.part} is lit`,
            ).toBe(true);
          }
        }
        // Your name panel is not lit with the cards it lies over, nor run through by their ring.
        if (lit.some((spot) => spot.part === "hand" || spot.part === "handCard")) {
          const low = seen.holes.filter((hole) => hole.b > seen.plate + 7);
          expect(low, `${where}: the light on your cards ends where your name panel begins`).toEqual([]);
        }

        // No ring runs through the points, which stand beside the run column.
        for (const ring of seen.ringBoxes.filter((ring) => def.lit.some((spot) => spot.part === "runColumn") && ring.r - ring.x < 120)) {
          expect(seen.points.length, `${where}: the points column is there`).toBeGreaterThanOrEqual(5);
          expect(seen.points.some((words) => overlap(words, ring)), `${where}: the ring over the points`).toBe(false);
        }

        // The score panel lists the players in one order for the whole round.
        players ??= seen.players;
        expect(seen.players, `${where}: the order of the players`).toEqual(players);
        expect(players).toHaveLength(4);

        // A heading inside the text stands on a line of its own.
        expect(seen.broken, `${where}: the headings in the text`).toEqual(number === 4 ? [true, true] : []);

        const ringed = seen.named.some((named, at) => lit[at].ring && named.centres.length > 0);
        expect(seen.rings > 0, `${where}: a ring where the step has one`).toBe(ringed);
      }

      // The last step ends the lesson.
      await page.evaluate(() => (window as unknown as { look: { lesson: LessonHook } }).look.lesson.answer());
      expect(await page.evaluate(() => (window as unknown as { look: { lesson: LessonHook } }).look.lesson.on())).toBe(false);
      await expect(page.locator(".coach-layer")).toBeHidden();
    });
  }
}

// The button for the lesson is on the main menu where the table is laid out for a computer, and nowhere else.
test.describe("the Tutorial button on the main menu", () => {
  for (const [width, height, shown] of [
    [1920, 1080, true],
    [1366, 686, true],
    [1162, 584, true],
    [1161, 583, false],
    [1161, 584, false],
    [1162, 583, false],
    [1024, 600, false],
    [844, 390, false],
    [390, 844, false],
  ] as const) {
    test(`is ${shown ? "there" : "not there"} at ${width} by ${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/look.html?shot=menu&lang=en");
      await page.waitForSelector("body[data-ready]");
      const button = page.locator('.menu-page [data-menu-page="tutorial"]');
      if (shown) {
        await expect(button).toBeVisible();
        await expect(button).toHaveText("Tutorial");
        // Between New Game and Play online, as the desktop has it.
        const order = await page.locator(".menu-buttons [data-menu-page]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-menu-page")));
        expect(order).toEqual(["new-game", "tutorial", "online"]);
      } else {
        await expect(button).toBeHidden();
      }
    });
  }

  // The column of the plaque and three buttons is 600 tall: it is drawn smaller from 660 down, and fits at every height between.
  for (const [width, height] of [
    [1162, 584],
    [1200, 610],
    [1300, 640],
    [1366, 650],
    [1366, 660],
    [1366, 661],
    [1366, 686],
    [1920, 1080],
  ] as const) {
    test(`fits between the bar and the foot with it, at ${width} by ${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/look.html?shot=menu&lang=en");
      await page.waitForSelector("body[data-ready]");
      await expect(page.locator('.menu-page [data-menu-page="tutorial"]')).toBeVisible();
      const menu = await page.evaluate(() => {
        const bar = document.querySelector(".menu-band")!.getBoundingClientRect().bottom;
        const logo = document.querySelector(".menu-logo")!.getBoundingClientRect();
        const last = document.querySelector('[data-menu-page="online"]')!.getBoundingClientRect();
        const source = document.querySelector(".menu-source")!.getBoundingClientRect();
        const page = document.querySelector(".menu-page")!;
        return {
          top: logo.top >= bar,
          foot: last.bottom <= window.innerHeight,
          source: source.top >= last.bottom && source.bottom <= window.innerHeight,
          across: document.documentElement.scrollWidth <= window.innerWidth,
          // The page does not scroll: everything is in view at once.
          still: page.scrollHeight <= page.clientHeight,
        };
      });
      expect(menu).toEqual({ top: true, foot: true, source: true, across: true, still: true });
    });
  }

  test("says its name in Romanian", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 686 });
    await page.goto("/look.html?shot=menu&lang=ro");
    await page.waitForSelector("body[data-ready]");
    await expect(page.locator('.menu-page [data-menu-page="tutorial"]')).toHaveText("Tutorial");
  });
});
