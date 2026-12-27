import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type ElementHandle, type Page } from "@playwright/test";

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
  // An installed clock goes on by itself between the times a test moves it, until it is paused.
  await page.clock.pauseAt(new Date("2026-10-17T11:00:00Z"));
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

  // A finger on the slider which the browser then takes for a scroll. `to` is the round it moves the slider to first.
  const scrolledAway = (page: Page, to: number | null, between: () => Promise<void> = async () => undefined) =>
    test.step("a finger lands on the slider and scrolls", async () => {
      await slider(page).dispatchEvent("pointerdown", { isPrimary: true });
      if (to !== null) {
        await seek(page, to);
      }
      await between();
      await slider(page).dispatchEvent("pointercancel", { isPrimary: true });
    });

  test("runs on from where it was after a scroll that began on the slider", async ({ page }) => {
    await opened(page);
    await page.clock.runFor(2000);
    await expect(meta(page)).toHaveText("Round 3 of 32 · 1 card");
    await scrolledAway(page, 9, async () => {
      await expect(slider(page)).toHaveValue("9");
      await expect(word(page)).toHaveText("Play");
    });
    await expect(slider(page)).toHaveValue("3");
    await expect(word(page)).toHaveText("Pause");
    await page.clock.runFor(700);
    await expect(meta(page)).toHaveText("Round 4 of 32 · 1 card");
  });

  test("is not taken back by a scroll that began on the slider and did not move it", async ({ page }) => {
    await opened(page);
    await page.clock.runFor(700);
    await expect(slider(page)).toHaveValue("1");
    await scrolledAway(page, null, () => page.clock.runFor(1400));
    await expect(slider(page)).toHaveValue("3");
    await expect(word(page)).toHaveText("Pause");
  });

  test("stands where it stood after a scroll that began on the slider while it was paused", async ({ page }) => {
    await opened(page);
    await seek(page, 5);
    await scrolledAway(page, 9);
    await expect(slider(page)).toHaveValue("5");
    await expect(word(page)).toHaveText("Play");
    await page.clock.runFor(3000);
    await expect(slider(page)).toHaveValue("5");
  });

  test("lets go of the pictures of the rows it replaces", async ({ page }) => {
    await opened(page);
    const pictures = await page.locator(`${SHEET} .race-scale .race-face img`).elementHandles() as ElementHandle<HTMLImageElement>[];
    expect(pictures.length).toBeGreaterThan(0);
    await openMenu(page, null);
    await openMenu(page, "race");
    for (const picture of pictures) {
      expect(await picture.evaluate((node) => [node.isConnected, node.hasAttribute("src")])).toEqual([false, false]);
    }
    await expect(page.locator(`${SHEET} .race-scale .race-face img[src]`)).toHaveCount(pictures.length);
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

test.describe("the race after an online game", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  // The table once its game is over: Ana, of the second seat, has left, and Bogdan has moved to it.
  const { state } = JSON.parse(readFileSync(join(OWN, "sheet-race-end.json"), "utf8"));
  const [first, , bogdan, ...rest] = state.table.seats;
  const after = { ...state.table, mode: "online", state: "finished", seats: [first, bogdan, { kind: "open" }, ...rest] };
  const portraits = (page: Page) =>
    page.locator(`${SHEET} .race-row`).evaluateAll((all) =>
      all.map((row) => {
        const face = row.querySelector<HTMLElement>(".race-scale .race-face")!;
        return face.checkVisibility() ? face.querySelector("img")!.getAttribute("src") : null;
      }),
    );
  const reopened = async (page: Page, ...messages: object[]) => {
    await page.evaluate(async (texts) => {
      const look = (window as unknown as { look: Look }).look;
      look.openMenu(null);
      for (const text of texts) {
        await look.apply(text, false);
      }
      look.openMenu("race");
    }, messages.map((each, seq) => JSON.stringify({ seq, ...each })));
    return portraits(page);
  };

  test("has the portraits of those who played, also when they have left or moved", async ({ page }) => {
    await page.goto("/look.html?shot=sheet-race-end");
    await page.waitForSelector("body[data-ready]");
    const played = await portraits(page);
    expect(played).toHaveLength(6);
    expect(played).not.toContain(null);
    expect(await reopened(page, { type: "tableState", ...after })).toEqual(played);
    expect(await reopened(page, { type: "sync", ...state, table: after })).toEqual(played);
  });

  test("leaves out the portrait of one who had left before the web app was opened, and gives nobody another's", async ({ page }) => {
    await page.goto("/look.html?shot=sheet-race-end");
    await page.waitForSelector("body[data-ready]");
    const played = await portraits(page);
    const none = { type: "sync", ...state, table: null, game: null, snapshot: null, history: [], lastTrick: null, prompt: null, held: null };
    expect(await reopened(page, none, { type: "sync", ...state, table: after })).toEqual(played.map((each, seat) => (seat === 1 ? null : each)));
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

for (const [width, height] of [
  [390, 844],
  [360, 640],
  [320, 568],
] as const) {
  test.describe(`the race on a phone held upright, ${width} by ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test("leaves out the portraits, and keeps the names and the bars", async ({ page }) => {
      await page.goto("/look.html?shot=sheet-race-long");
      await page.waitForSelector("body[data-ready]");
      await expect(page.locator(`${SHEET} .race-face:visible`)).toHaveCount(0);
      const widths = (part: string) => page.locator(`${SHEET} .race-row ${part}`).evaluateAll((all) => all.map((node) => node.getBoundingClientRect().width));
      expect(Math.min(...(await widths(".race-scale")))).toBeGreaterThanOrEqual(72);
      expect(Math.min(...(await widths(".race-name")))).toBeGreaterThan(50);
      expect(await page.locator(SHEET).evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
      const inside = await page.locator(SHEET).evaluate((sheet) => {
        const right = sheet.getBoundingClientRect().right;
        return [...sheet.querySelectorAll(".race-row .race-delta")].every((node) => node.getBoundingClientRect().right <= right);
      });
      expect(inside).toBe(true);
    });
  });
}
