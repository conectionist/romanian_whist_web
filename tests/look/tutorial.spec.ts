import { expect, test, type Page } from "@playwright/test";
import { around, holds, overlap, reach, see, selectorOf, settle, shown, type LessonHook } from "./tutorialSee";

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

async function open(page: Page, language: string): Promise<void> {
  await page.goto(`/look.html?lesson=1&lang=${language}`);
  await page.waitForSelector("body[data-ready]");
  await expect(page.locator(".window")).toHaveAttribute("data-layout", "desktop");
  await expect(page.locator(".view")).toHaveAttribute("data-fit", "laid");
}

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
        // Nothing but what the lesson keeps usable, which is the menu bar's Full screen button where the window has one.
        if (lit.length === 0) {
          const { kept } = await around(page);
          for (const hole of seen.holes) {
            expect(kept.some((control) => overlap(hole, control.box)), `${where}: a step that lights nothing but a lit place ${JSON.stringify(hole)}`).toBe(true);
          }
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
  for (const [width, height] of [
    [1920, 1080],
    [1366, 686],
    [1162, 584],
    [1161, 583],
    [1024, 600],
    [844, 390],
    [390, 844],
  ] as const) {
    test(`is there at ${width} by ${height}, between New Game and Play online`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/look.html?shot=menu&lang=en");
      await page.waitForSelector("body[data-ready]");
      const button = page.locator('.menu-page [data-menu-page="tutorial"]');
      await expect(button).toBeVisible();
      await expect(button).toHaveText("Tutorial");
      const order = await page.locator(".menu-buttons [data-menu-page]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-menu-page")));
      expect(order).toEqual(["new-game", "tutorial", "online"]);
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
