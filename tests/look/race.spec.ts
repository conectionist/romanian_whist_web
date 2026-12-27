import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";

// The score race as it runs: what drives it, what leaves it alone, and the room it keeps.

const OWN = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const results = JSON.parse(readFileSync(join(OWN, "sheet-game-over.json"), "utf8"));

const SHEET = '.sheet[data-sheet="race"]';

interface Look {
  openMenu(menu: string | null): void;
  apply(text: string, animate: boolean): Promise<void>;
}

const meta = (page: Page) => page.locator(`${SHEET} .race-meta .race-said`);
const word = (page: Page) => page.locator(`${SHEET} [data-action="race-play"] .race-said`);
const slider = (page: Page) => page.locator(`${SHEET} input[type="range"]`);
const openMenu = (page: Page, menu: string | null) => page.evaluate((wanted) => (window as unknown as { look: Look }).look.openMenu(wanted), menu);

async function seek(page: Page, step: number): Promise<void> {
  await slider(page).evaluate((input: HTMLInputElement, to) => {
    input.value = String(to);
    input.dispatchEvent(new Event("input"));
  }, step);
}

// A race that has just been opened, on a clock the test moves. The twelve rounds pay a streak in some.
async function opened(page: Page, pace = "normal"): Promise<void> {
  await page.clock.install({ time: new Date("2026-10-17T10:00:00Z") });
  await page.goto(`/look.html?shot=sheet-race-start&pace=${pace}`);
  await page.clock.runFor(2000);
  await page.waitForSelector("body[data-ready]");
  await openMenu(page, null);
  await openMenu(page, "race");
}

const rows = (page: Page) => page.locator(`${SHEET} .race-row`).evaluateAll((all) => all.map((row) => (row as HTMLElement).style.transform));

test.describe("the race, running", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("starts by itself, pauses, goes on from where it was and ends with the winner", async ({ page }) => {
    await opened(page);
    await expect(word(page)).toHaveText("Pause");
    await expect(meta(page)).toHaveText("Before the first round");
    await page.clock.runFor(2000);
    await expect(meta(page)).toHaveText("Round 3 of 32 · 1 card");
    await page.locator(`${SHEET} [data-action="race-play"]`).click();
    await expect(word(page)).toHaveText("Play");
    await page.clock.runFor(3000);
    await expect(meta(page)).toHaveText("Round 3 of 32 · 1 card");
    await page.locator(`${SHEET} [data-action="race-play"]`).click();
    await page.clock.runFor(700);
    await expect(meta(page)).toHaveText("Round 4 of 32 · 1 card");
    await page.clock.runFor(20_000);
    await expect(word(page)).toHaveText("Replay");
    await expect(meta(page)).toHaveText("Ana wins with 81 points.");
    await expect(slider(page)).toHaveValue("12");
    await expect(page.locator(`${SHEET} [role="status"]`)).toHaveText("Ana wins with 81 points.");
    await page.locator(`${SHEET} [data-action="race-play"]`).click();
    await expect(word(page)).toHaveText("Pause");
    await expect(meta(page)).toHaveText("Before the first round");
    await expect(page.locator(`${SHEET} [role="status"]`)).toHaveText("");
  });

  test("is not started again by a redraw, nor by a sync while the game is over", async ({ page }) => {
    await opened(page);
    await page.clock.runFor(3500);
    const before = await meta(page).textContent();
    expect(before).not.toBe("Before the first round");
    const row = await page.locator(`${SHEET} .race-row`).first().elementHandle();
    await openMenu(page, "race");
    const state = JSON.parse(readFileSync(join(OWN, "sheet-race-start.json"), "utf8")).state;
    await page.evaluate((text) => (window as unknown as { look: Look }).look.apply(text, false), JSON.stringify({ type: "sync", seq: 0, ...state, history: [] }));
    await openMenu(page, "race");
    await expect(meta(page)).toHaveText(before!);
    await expect(word(page)).toHaveText("Pause");
    expect(await row!.evaluate((node) => node.isConnected)).toBe(true);
  });

  test("stops while another sheet is up, and starts over when it is opened again", async ({ page }) => {
    await opened(page);
    await page.clock.runFor(3500);
    await openMenu(page, "rules");
    await page.clock.runFor(3000);
    await openMenu(page, "race");
    await expect(meta(page)).toHaveText("Before the first round");
    await expect(word(page)).toHaveText("Pause");
  });

  test("steps a round with Left and Right from the Play button, and stands there", async ({ page }) => {
    await opened(page);
    await expect(page.locator(`${SHEET} [data-action="race-play"]`)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(word(page)).toHaveText("Play");
    await expect(slider(page)).toHaveValue("1");
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "Round 1 of 32 · 1 card");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowLeft");
    await expect(slider(page)).toHaveValue("1");
    await page.clock.runFor(3000);
    await expect(slider(page)).toHaveValue("1");
  });

  test("slides its rows between places", async ({ page }) => {
    await opened(page);
    const places = new Set<string>();
    for (let step = 0; step < 100; step++) {
      await page.clock.runFor(96);
      (await rows(page)).forEach((each) => places.add(each));
    }
    expect([...places].some((each) => !/\(\d00%\)|\(0%\)/.test(each))).toBe(true);
  });

  test("slides nothing and glows nothing with card animations Off, and still goes round by round", async ({ page }) => {
    await opened(page, "off");
    const seen = new Set<string>();
    for (let step = 0; step < 100; step++) {
      await page.clock.runFor(96);
      for (const each of await rows(page)) {
        expect(each).toMatch(/\(\d00%\)|\(0%\)/);
      }
      const glow = await page.locator(`${SHEET} .race-row`).evaluateAll((all) => all.map((row) => (row as HTMLElement).style.getPropertyValue("--glow")));
      expect(glow.every((each) => each === "0")).toBe(true);
      seen.add((await meta(page).textContent())!);
    }
    expect(seen.size).toBeGreaterThan(10);
  });
});

// Where the sheet and what is under the chart stand.
const room = (page: Page) =>
  page.evaluate((sheet) => {
    return [sheet, `${sheet} .race-chart`, `${sheet} [data-action="race-play"]`, `${sheet} input`, `${sheet} .race-streak`].map((selector) => {
      const box = document.querySelector(selector)!.getBoundingClientRect();
      return [selector, Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)].join(" ");
    });
  }, SHEET);

for (const [width, height, finger] of [
  [1920, 1034, false],
  [832, 384, true],
  [640, 360, true],
  [390, 844, true],
] as const) {
  test.describe(`the race at ${width} by ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: finger, isMobile: finger });

    for (const language of ["en", "ro"]) {
      for (const name of ["sheet-race-mid", "sheet-race-long"]) {
        test(`${name} in ${language} keeps its size from the first round to the end`, async ({ page }) => {
          await page.goto(`/look.html?shot=${name}&lang=${language}`);
          await page.waitForSelector("body[data-ready]");
          const rounds = Number(await slider(page).getAttribute("max"));
          await seek(page, 0);
          const first = await room(page);
          for (let step = 1; step <= rounds; step++) {
            await seek(page, step);
            expect(await room(page), `round ${step}`).toEqual(first);
          }
          await page.locator(`${SHEET} [data-action="race-play"]`).click();
          expect(await room(page), "playing").toEqual(first);
        });
      }
    }
  });
}

test.describe("the race on a phone", () => {
  test.use({ viewport: { width: 640, height: 360 }, hasTouch: true, isMobile: true });

  // The narrowest and lowest window the phone's table is drawn in, with the most to fit.
  for (const language of ["en", "ro"]) {
    for (const name of ["sheet-race-mid", "sheet-race-long"]) {
      test(`${name} in ${language} has six players, the controls and the streaks in sight without a scroll`, async ({ page }) => {
        await page.goto(`/look.html?shot=${name}&lang=${language}`);
        await page.waitForSelector("body[data-ready]");
        expect(await page.locator(SHEET).evaluate((node) => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(0);
        const cut = await page.locator(`${SHEET} :is(.race-score, .race-delta, [data-action="race-play"])`).evaluateAll((all) => all.filter((node) => node.scrollWidth > node.clientWidth).length);
        expect(cut).toBe(0);
      });
    }
  }

  // Solo, and online, whose words are its own.
  for (const language of ["en", "ro"]) {
    for (const mode of ["solo", "online"]) {
      test(`the results in ${language} of ${mode === "solo" ? "a solo" : "an online"} game have their four buttons in one row, each 44 tall or more`, async ({ page }) => {
        await page.goto(`/look.html?shot=sheet-game-over&lang=${language}`);
        await page.waitForSelector("body[data-ready]");
        if (mode === "online") {
          const state = structuredClone(results.state);
          state.table = { ...state.table, mode: "online", code: "JFXB3J", state: "finished" };
          const texts = [{ type: "sync", seq: 0, ...state }, ...results.messages].map((each, seq) => JSON.stringify({ ...each, seq }));
          await page.evaluate(async (all) => {
            const look = (window as unknown as { look: Look }).look;
            for (const text of all) {
              await look.apply(text, false);
            }
            look.openMenu(null);
          }, texts);
        }
        const boxes = await page.locator('.sheet[data-sheet="game-over"] .sheet-actions .sheet-btn:visible').evaluateAll((all) =>
          all.map((node) => {
            const box = node.getBoundingClientRect();
            return { top: box.top, height: box.height, right: box.right, cut: node.scrollWidth > node.clientWidth };
          }),
        );
        expect(boxes).toHaveLength(4);
        expect(new Set(boxes.map((box) => box.top)).size).toBe(1);
        expect(boxes.every((box) => box.height >= 44 && !box.cut && box.right <= 640)).toBe(true);
      });
    }
  }
});

test.describe("the race on a phone held upright", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("leaves out the portraits, and keeps the names and the bars", async ({ page }) => {
    await page.goto("/look.html?shot=sheet-race-long");
    await page.waitForSelector("body[data-ready]");
    await expect(page.locator(`${SHEET} .race-face:visible`)).toHaveCount(0);
    const bars = await page.locator(`${SHEET} .race-scale`).evaluateAll((all) => all.map((node) => node.getBoundingClientRect().width));
    expect(Math.min(...bars)).toBeGreaterThan(60);
    expect(await page.locator(SHEET).evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  });
});
