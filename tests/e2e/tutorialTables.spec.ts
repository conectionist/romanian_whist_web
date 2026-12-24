import { expect, test, type Page } from "@playwright/test";
import { BUBBLE, FOLD, TAB, at, onShow, points } from "./tutorialSupport";

// The lesson on the tables a computer's laid one is not: the compact table, the phone's, and the whole table in a window held
// upright. It is played by taps, because those are the windows of a finger.
const touch = { hasTouch: true, isMobile: true } as const;
const COUNT = 45;

// Nothing flies, so what is on the table is what the lesson last said.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("whist.pace", "off"));
});

// Full screen is asked of the browser and not entered, so that the window's size can be set again, and the asks are counted.
const countFullscreen = () => {
  (window as unknown as { asked: number }).asked = 0;
  Element.prototype.requestFullscreen = function () {
    (window as unknown as { asked: number }).asked++;
    return Promise.resolve();
  };
};
const asked = (page: Page) => page.evaluate(() => (window as unknown as { asked: number }).asked);

async function tapOn(page: Page, selector: string): Promise<void> {
  await expect.poll(async () => (await points(page, selector)).own, { message: `a place on ${selector}` }).not.toBeNull();
  const { own } = await points(page, selector);
  await page.touchscreen.tap(own!.x, own!.y);
}

// Taps where the shield has a hole, which is where a press reaches the element: what the lesson keeps usable is there.
async function tapThrough(page: Page, selector: string): Promise<void> {
  await expect.poll(async () => (await points(page, selector)).clear, { message: `a place on ${selector} that a tap reaches` }).not.toBeNull();
  const { clear } = await points(page, selector);
  await page.touchscreen.tap(clear!.x, clear!.y);
}

async function begin(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
  await tapOn(page, '[data-menu-page="tutorial"]');
  await onShow(page, 1);
}

// What the step on show asks, by taps: a bid is one, a card is two, the first picking it.
async function answerByTap(page: Page, step: number): Promise<void> {
  const card = async (name: string) => {
    await tapOn(page, `.hand .hcard[data-card="${name}"]`);
    await expect(page.locator(`.hand .hcard[data-card="${name}"]`)).toHaveClass(/selected/);
    await tapOn(page, `.hand .hcard[data-card="${name}"]`);
  };
  switch (step) {
    case 12:
      await tapOn(page, '.bidstrip .opt[data-bid="0"]');
      return;
    case 19:
      await card("QC");
      return;
    case 23:
      await tapOn(page, '.corner-buttons [data-button="last-trick"]');
      return;
    case 24:
      await tapOn(page, '.sheet[data-sheet="last-trick"] [data-action="close"]');
      return;
    case 27:
      await card("JC");
      return;
    case 34:
      await card("TC");
      return;
    case 40:
      await tapOn(page, '.sheet[data-sheet="round"] [data-action="continue"]');
      return;
    case 45:
      await tapOn(page, '.sheet[data-sheet="game-over"] [data-action="main-menu"]');
      return;
    default:
      await tapOn(page, `${at(step)} .coach-next`);
  }
}

// Plays the lesson from the step on show to the step asked, which is then on show, or to its end when it is 0.
async function playTo(page: Page, target: number, from = 1): Promise<void> {
  for (let step = from; target === 0 ? step <= COUNT : step < target; step++) {
    await onShow(page, step);
    await answerByTap(page, step);
  }
  if (target !== 0) {
    await onShow(page, target);
  }
}

const LANGUAGES = [
  ["en", "Welcome!"],
  ["ro", "Bine ai venit!"],
] as const;

const TABLES = [
  { name: "the phone's table", width: 832, height: 384, layout: "phone" },
  { name: "the compact table", width: 1024, height: 700, layout: "desktop" },
] as const;

for (const { name, width, height, layout } of TABLES) {
  for (const [language, welcome] of LANGUAGES) {
    test.describe(`${name}, ${width} by ${height}, in ${language}`, () => {
      test.use({ viewport: { width, height }, ...touch });
      test.beforeEach(async ({ page }) => {
        await page.addInitScript((code) => window.localStorage.setItem("whist.language", code), language);
      });

      test("the lesson is played through by taps, from the main menu to the main menu", async ({ page }) => {
        test.setTimeout(180_000);
        const problems: string[] = [];
        page.on("pageerror", (error) => problems.push(error.message));
        await begin(page);
        await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
        await expect(page.locator(".window")).toHaveAttribute("data-layout", layout);
        await expect(page.locator(`${at(1)} .coach-title`)).toHaveText(welcome);
        await expect(page.locator(".window")).toHaveAttribute("data-lesson", "");
        await playTo(page, 0);
        await expect(page.locator(".menu-page")).toBeVisible();
        await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
        await expect(page.locator(".coach-layer")).toBeHidden();
        expect(problems).toEqual([]);
      });
    });
  }
}

test.describe("the phone's scores", () => {
  test.use({ viewport: { width: 640, height: 360 }, ...touch });

  // How many columns of the scores are drawn, and whether the tab that shows them all says it does.
  const columns = (page: Page) =>
    page.evaluate(() => {
      const shown = (node: Element) => node.getClientRects().length > 0 && node.getBoundingClientRect().width > 0;
      return {
        run: Array.from(document.querySelectorAll("#edge-scores .run-column")).filter(shown).length,
        points: Array.from(document.querySelectorAll("#edge-scores .open-only")).filter(shown).length,
        pressed: document.querySelector(".columns-tab")?.getAttribute("aria-expanded"),
      };
    });

  test("show every column while a step is about the whole table, and go back to the player's own choice after", async ({ page }) => {
    test.setTimeout(120_000);
    await begin(page);
    await playTo(page, 21);
    const before = await columns(page);
    // The window has no room for them beside the bid row: the tab offers the rest.
    expect(before.run).toBe(0);
    expect(before.pressed).toBe("false");

    await tapOn(page, `${at(21)} .coach-next`);
    await onShow(page, 22);
    await expect.poll(async () => (await columns(page)).run).toBeGreaterThan(0);
    expect((await columns(page)).points).toBeGreaterThan(0);
    expect((await columns(page)).pressed).toBe("true");

    await tapOn(page, `${at(22)} .coach-next`);
    await onShow(page, 23);
    await expect.poll(async () => (await columns(page)).run).toBe(0);
    expect((await columns(page)).pressed).toBe("false");

    // The round's results come back to the scores at step 41, which is about them again.
    await playTo(page, 41, 23);
    await expect.poll(async () => (await columns(page)).run).toBeGreaterThan(0);
    await tapOn(page, `${at(41)} .coach-next`);
    await onShow(page, 42);
    await expect.poll(async () => (await columns(page)).run).toBe(0);
  });

  test("are let go of as soon as the step is gone, and not only when the next is on show", async ({ page }) => {
    test.setTimeout(120_000);
    await begin(page);
    await playTo(page, 22);
    await expect.poll(async () => (await columns(page)).run).toBeGreaterThan(0);
    // The next step waits for the others to play, which takes a while at the usual pace: until then no step is on show.
    await page.evaluate(() => {
      window.localStorage.setItem("whist.pace", "normal");
      const seen = { gone: 0, held: false };
      (window as unknown as { gap: typeof seen }).gap = seen;
      const look = () => {
        if (document.querySelector(".coach-layer:not([hidden]) .coach-bubble") === null) {
          seen.gone++;
          const runs = Array.from(document.querySelectorAll("#edge-scores .run-column"));
          seen.held = runs.some((node) => node.getClientRects().length > 0 && node.getBoundingClientRect().width > 0);
        }
        requestAnimationFrame(look);
      };
      look();
    });
    await tapOn(page, `${at(22)} .coach-next`);
    await onShow(page, 23);
    const seen = await page.evaluate(() => (window as unknown as { gap: { gone: number; held: boolean } }).gap);
    expect(seen.gone).toBeGreaterThan(5);
    expect(seen.held).toBe(false);
  });

  test("are let go of when the lesson ends in the middle of such a step", async ({ page }) => {
    test.setTimeout(120_000);
    await begin(page);
    await playTo(page, 22);
    await expect.poll(async () => (await columns(page)).run).toBeGreaterThan(0);
    await tapOn(page, `${at(22)} .coach-leave`);
    await expect(page.locator(".menu-page")).toBeVisible();
    // A game played afterwards, in the same window, has the scores as the player leaves them.
    await page.locator('[data-menu-page="new-game"]').tap();
    await page.locator('.sheet[data-sheet="new-game"]').getByRole("button", { name: "Deal" }).tap();
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await expect(page.locator("#edge-scores")).toBeVisible();
    await expect.poll(async () => (await columns(page)).run).toBe(0);
    expect((await columns(page)).pressed).toBe("false");
  });
});

for (const { name, width, height, hint, close } of [
  { name: "a tablet held upright", width: 820, height: 1180, hint: ".tablet-hint", close: true },
  { name: "a phone held upright", width: 390, height: 844, hint: ".rotate-hint", close: false },
] as const) {
  test.describe(`${name}, ${width} by ${height}`, () => {
    test.use({ viewport: { width, height }, ...touch });

    test("keeps its hint lit and usable on every step: Full screen asks for the screen and the X puts the hint away", async ({ page }) => {
      test.setTimeout(120_000);
      await page.addInitScript(countFullscreen);
      await begin(page);
      await expect(page.locator(hint)).toBeVisible();
      let step = 1;
      let presses = 0;
      for (const target of [1, 2, 6, 12]) {
        await playTo(page, target, step);
        step = target;
        await onShow(page, step);
        // A tap reaches the button through the dim, and the bubble stands off the hint.
        await tapThrough(page, `${hint} [data-action="fullscreen"]`);
        presses += 1;
        expect(await asked(page), `Full screen asked at step ${step}`).toBe(presses);
        await onShow(page, step);
        const bubble = (await page.locator(at(step)).boundingBox())!;
        const over = (await page.locator(hint).boundingBox())!;
        expect(bubble.y >= over.y + over.height || bubble.y + bubble.height <= over.y || bubble.x >= over.x + over.width || bubble.x + bubble.width <= over.x, `the bubble off the hint at step ${step}`).toBe(true);
      }
      if (close) {
        await tapThrough(page, `${hint} .hint-close`);
        await expect(page.locator(hint)).toBeHidden();
        await onShow(page, 12);
        // The lesson goes on from where it was.
        await answerByTap(page, 12);
        await onShow(page, 13);
      }
    });
  });
}

test.describe("a phone held upright, whose browser has no full screen", () => {
  test.use({ viewport: { width: 390, height: 844 }, ...touch });

  test("keeps the turn hint lit, in a screen reader's reach and clear of the bubble, though it has no button", async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => Object.defineProperty(document, "fullscreenEnabled", { value: false, configurable: true }));
    await begin(page);
    const hint = page.locator(".rotate-hint");
    await expect(hint).toBeVisible();
    await expect(page.locator('.rotate-hint [data-action="fullscreen"]')).toBeHidden();
    let step = 1;
    for (const target of [1, 2, 6, 12]) {
      await playTo(page, target, step);
      step = target;
      await onShow(page, step);
      // The shield has a hole over it, as over what a step lights. The hint lets touches through, so a tap cannot find it.
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const box = document.querySelector(".rotate-hint")!.getBoundingClientRect();
              return document.elementsFromPoint(box.x + box.width / 2, box.y + box.height / 2).some((each) => each.closest(".coach-shield") !== null);
            }),
          { message: `the hint lit at step ${step}` },
        )
        .toBe(false);
      await expect(page.getByRole("note").filter({ hasText: "Turn your phone sideways" }), `the hint in a screen reader's reach at step ${step}`).toBeVisible();
      const bubble = (await page.locator(at(step)).boundingBox())!;
      const over = (await hint.boundingBox())!;
      expect(bubble.y >= over.y + over.height || bubble.y + bubble.height <= over.y || bubble.x >= over.x + over.width || bubble.x + bubble.width <= over.x, `the bubble off the hint at step ${step}`).toBe(true);
    }
  });
});

// Each pair is a window held one way and then the other.
for (const { name, upright, sideways, before } of [
  { name: "a tablet", upright: { width: 820, height: 1180 }, sideways: { width: 1180, height: 820 }, before: ".tablet-hint" },
  { name: "a phone", upright: { width: 390, height: 844 }, sideways: { width: 844, height: 390 }, before: ".rotate-hint" },
] as const) {
  test.describe(`${name} turned during the lesson`, () => {
    test.use({ viewport: upright, ...touch });

    test("stays on its step, lit and placed again, whichever way it is held", async ({ page }) => {
      test.setTimeout(180_000);
      await begin(page);
      let step = 1;
      for (const target of [3, 12, 19, 24, 36]) {
        await playTo(page, target, step);
        step = target;
        const ringsBefore = await page.locator(".coach-ring").count();
        await page.setViewportSize(sideways);
        await onShow(page, step);
        await expect(page.locator(".coach-layer")).toBeVisible();
        await expect(page.locator(before)).toBeHidden();
        await expect.poll(() => bubbleInside(page, sideways), { message: `the bubble inside the window held sideways at step ${step}` }).toBe(true);
        await expect.poll(() => page.locator(".coach-ring").count(), { message: `a ring where the step has one, sideways, at step ${step}` }).toBe(ringsBefore);
        await page.setViewportSize(upright);
        await onShow(page, step);
        await expect.poll(() => bubbleInside(page, upright), { message: `the bubble inside the window held upright at step ${step}` }).toBe(true);
        await expect.poll(() => page.locator(".coach-ring").count(), { message: `a ring where the step has one, upright, at step ${step}` }).toBe(ringsBefore);
      }
      // The lesson still plays from there.
      await playTo(page, 0, step);
      await expect(page.locator(".menu-page")).toBeVisible();
    });
  });
}

async function bubbleInside(page: Page, window: { width: number; height: number }): Promise<boolean> {
  const box = await page.locator(BUBBLE).boundingBox();
  return box !== null && box.x >= -0.5 && box.y >= -0.5 && box.x + box.width <= window.width + 0.5 && box.y + box.height <= window.height + 0.5;
}

test.describe("Full screen and Bigger table pressed in the middle of the lesson", () => {
  test.use({ viewport: { width: 754, height: 247 }, ...touch });

  test("Full screen on the phone's table is asked for, and the lesson stays on its step with the control lit", async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(countFullscreen);
    await begin(page);
    await playTo(page, 5);
    const control = ".stage .phone-control";
    await expect(page.locator(control)).toHaveAttribute("data-control", "fullscreen");
    await tapThrough(page, control);
    expect(await asked(page)).toBe(1);
    await onShow(page, 5);
    // It is lit: the bubble stands off it, and a tap on the dim beside it does nothing.
    const bubble = (await page.locator(at(5)).boundingBox())!;
    const over = (await page.locator(control).boundingBox())!;
    expect(bubble.x >= over.x + over.width || bubble.x + bubble.width <= over.x || bubble.y >= over.y + over.height || bubble.y + bubble.height <= over.y).toBe(true);
    await page.touchscreen.tap(over.x + over.width + 4, over.y + over.height + 40);
    await onShow(page, 5);
    await playTo(page, 7, 5);
  });

  test("Bigger table opens its panel on the lesson's step, which the bubble stands off, and its X shuts it", async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => Object.defineProperty(document, "fullscreenEnabled", { value: false, configurable: true }));
    await begin(page);
    await playTo(page, 18);
    const control = ".stage .phone-control";
    await expect(page.locator(control)).toHaveAttribute("data-control", "bigger");
    await tapThrough(page, control);
    await expect(page.locator("#bigger-table")).toBeVisible();
    await onShow(page, 18);
    // The panel opens where the bubble stood on this step: the bubble moves off it, and the panel and its X are lit and reachable.
    await expect.poll(async () => (await points(page, "#bigger-table .bigger-close")).clear).not.toBeNull();
    await expect
      .poll(async () => {
        const bubble = await page.locator(at(18)).boundingBox();
        const panel = await page.locator("#bigger-table").boundingBox();
        return bubble !== null && panel !== null && (bubble.x >= panel.x + panel.width || bubble.x + bubble.width <= panel.x || bubble.y >= panel.y + panel.height || bubble.y + bubble.height <= panel.y);
      }, { message: "the bubble stands off the panel" })
      .toBe(true);
    await tapThrough(page, "#bigger-table .bigger-close");
    await expect(page.locator("#bigger-table")).toBeHidden();
    await onShow(page, 18);
    await playTo(page, 20, 18);
  });
});

test.describe("the other tables' texts", () => {
  test.use({ viewport: { width: 832, height: 384 }, ...touch });

  test("the phone's table says what its buttons do where the menu bar would have", async ({ page }) => {
    test.setTimeout(120_000);
    await begin(page);
    await playTo(page, 22);
    await expect(page.locator(`${at(22)} .coach-text`)).toContainText("The double arrow above it folds it away and opens it again. The single arrow shows the columns that do not fit.");
    await playTo(page, 43, 22);
    await expect(page.locator(`${at(43)} .coach-text`)).toContainText("It opens from here, and during a game from the second button at the top left.");
    await tapOn(page, `${at(43)} .coach-next`);
    await onShow(page, 44);
    await expect(page.locator(`${at(44)} .coach-text`)).toContainText("The first button at the top left pauses the game.");
  });
});

// A bubble that covers what its step lights can be folded to a tab. The smallest phone window has no room beside much of what the
// lesson lights, so it is where the button shows on most of the steps that ask for something.
test.describe("the bubble folded away on the smallest phone window", () => {
  test.use({ viewport: { width: 754, height: 247 }, ...touch });

  const boxOf = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;
  // The box round every cell of a row.
  const rowBox = (page: Page, selector: string) =>
    page.evaluate((wanted) => {
      const boxes = Array.from(document.querySelectorAll(wanted), (node) => node.getBoundingClientRect());
      const x = Math.min(...boxes.map((box) => box.left));
      const y = Math.min(...boxes.map((box) => box.top));
      return { x, y, width: Math.max(...boxes.map((box) => box.right)) - x, height: Math.max(...boxes.map((box) => box.bottom)) - y };
    }, selector);
  const overlaps = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
    a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;
  const folded = (page: Page) => page.locator(BUBBLE).getAttribute("data-folded");
  const JOHN = '.sheet[data-sheet="round"] .sheet-table [data-row="0"]';
  const BOB = '.sheet[data-sheet="round"] .sheet-table [data-row="3"]';

  test("shows what a step lights that the bubble covered, and the tab opens the bubble again where it was", async ({ page }) => {
    test.setTimeout(120_000);
    await begin(page);
    await playTo(page, 38);
    await expect(page.locator(FOLD)).toBeVisible();
    // The bubble lies over John's row of the round's results, which the step is about.
    const bubble = await boxOf(page, at(38));
    expect(overlaps(bubble, await rowBox(page, JOHN))).toBe(true);
    expect((await points(page, JOHN)).covered).not.toBeNull();

    // A screen reader reaches the button and the tab by their names, as nothing of the lesson's layer is hidden from it.
    await expect(page.getByRole("button", { name: "Fold the bubble away" })).toBeVisible();
    await tapOn(page, FOLD);
    await expect(page.locator(TAB)).toBeVisible();
    await expect(page.locator(TAB)).toHaveText("Step 38 of 45");
    await expect(page.getByRole("button", { name: "Open the bubble again, step 38 of 45" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Fold the bubble away" })).toBeHidden();
    await expect(page.locator(`${at(38)} .coach-title`)).toBeHidden();
    expect(await folded(page)).toBe("true");
    const tab = await boxOf(page, TAB);
    expect(overlaps(tab, await rowBox(page, JOHN))).toBe(false);
    expect((await points(page, JOHN)).covered).toBeNull();
    expect(tab.x >= 0 && tab.y >= 0 && tab.x + tab.width <= 754 && tab.y + tab.height <= 247).toBe(true);
    // It is a tab and not the bubble: a small one.
    expect(tab.width).toBeLessThan(250);
    expect(tab.height).toBeLessThan(60);

    await tapOn(page, TAB);
    await expect(page.locator(`${at(38)} .coach-title`)).toBeVisible();
    expect(await folded(page)).toBe("false");
    const again = await boxOf(page, at(38));
    expect([again.x, again.y, again.width, again.height].map(Math.round)).toEqual([bubble.x, bubble.y, bubble.width, bubble.height].map(Math.round));
    await expect(page.locator(FOLD)).toBeVisible();

    // Next goes on to the step after, which shows open.
    await tapOn(page, `${at(38)} .coach-next`);
    await onShow(page, 39);
    expect(await folded(page)).toBe("false");
    await expect(page.locator(`${at(39)} .coach-title`)).toBeVisible();
  });

  test("lets a step be answered while it is folded, and the step after it shows open", async ({ page }) => {
    test.setTimeout(120_000);
    await begin(page);
    await playTo(page, 12);
    await expect(page.locator(FOLD)).toBeVisible();
    // The bubble lies over the strip of bids, with the 0 the step asks for beside it.
    const strip = await boxOf(page, ".bidstrip");
    expect(overlaps(await boxOf(page, at(12)), strip)).toBe(true);

    await tapOn(page, FOLD);
    await expect(page.locator(TAB)).toBeVisible();
    expect(overlaps(await boxOf(page, TAB), strip)).toBe(false);
    // A bid that is not asked for is not taken, folded or not.
    const other = await boxOf(page, '.bidstrip .opt[data-bid="2"]');
    await page.touchscreen.tap(other.x + other.width / 2, other.y + other.height / 2);
    await onShow(page, 12);
    expect(await folded(page)).toBe("true");
    await tapOn(page, '.bidstrip .opt[data-bid="0"]');
    await onShow(page, 13);
    expect(await folded(page)).toBe("false");
    await expect(page.locator(`${at(13)} .coach-title`)).toBeVisible();
    await expect(page.locator(TAB)).toBeHidden();
  });

  test("stays folded through the first tap on a card, which only picks it, and the second plays it", async ({ page }) => {
    test.setTimeout(120_000);
    await begin(page);
    await playTo(page, 19);
    await expect(page.locator(FOLD)).toBeVisible();
    await tapOn(page, FOLD);
    await expect(page.locator(TAB)).toBeVisible();
    await tapOn(page, '.hand .hcard[data-card="QC"]');
    await expect(page.locator('.hand .hcard[data-card="QC"]')).toHaveClass(/selected/);
    await onShow(page, 19);
    expect(await folded(page)).toBe("true");
    await expect(page.locator(TAB)).toBeVisible();
    await tapOn(page, '.hand .hcard[data-card="QC"]');
    await onShow(page, 20);
    expect(await folded(page)).toBe("false");
  });

  test("keeps the tab inside the window, folded, while the window is resized or turned, and the button goes when the bubble no longer covers", async ({ page }) => {
    test.setTimeout(120_000);
    await begin(page);
    await playTo(page, 38);
    await tapOn(page, FOLD);
    await expect(page.locator(TAB)).toBeVisible();
    // The compact table is not the phone's: the step is worded again for it, and stays folded.
    for (const size of [{ width: 640, height: 360 }, { width: 740, height: 360 }, { width: 754, height: 247 }, { width: 1024, height: 700 }, { width: 640, height: 360 }]) {
      await page.setViewportSize(size);
      await onShow(page, 38);
      await expect(page.locator(TAB)).toBeVisible();
      expect(await folded(page)).toBe("true");
      await expect
        .poll(async () => {
          const tab = await boxOf(page, TAB);
          const rows = [await rowBox(page, JOHN), await rowBox(page, BOB)];
          return tab.width < 250 && tab.x >= -0.5 && tab.y >= -0.5 && tab.x + tab.width <= size.width + 0.5 && tab.y + tab.height <= size.height + 0.5 && rows.every((row) => !overlaps(tab, row));
        }, { message: `the tab inside the window ${size.width} by ${size.height}, and off the rows the step lights` })
        .toBe(true);
    }
    // A window where the open bubble covers nothing: once it is open the button is gone, and the keyboard is on Next.
    await page.setViewportSize({ width: 832, height: 384 });
    await expect(page.locator(TAB)).toBeVisible();
    await tapOn(page, TAB);
    await expect(page.locator(`${at(38)} .coach-title`)).toBeVisible();
    await expect(page.locator(FOLD)).toBeHidden();
    await expect(page.locator(`${at(38)} .coach-next`)).toBeFocused();
    // The step asks nothing of the person but Next, which still works.
    await tapOn(page, `${at(38)} .coach-next`);
    await onShow(page, 39);
  });
});

// The keyboard, with a mouse's window of the same size.
test.describe("the keyboard on the smallest phone window, with a mouse", () => {
  test.use({ viewport: { width: 754, height: 247 }, hasTouch: false, isMobile: false });

  const click = async (page: Page, selector: string) => {
    await expect.poll(async () => (await points(page, selector)).own, { message: `a place on ${selector}` }).not.toBeNull();
    const { own } = await points(page, selector);
    await page.mouse.click(own!.x, own!.y);
  };
  const active = (page: Page) => page.evaluate(() => document.activeElement?.className ?? "");

  // What the keyboard is on, as a name.
  const where = async (page: Page) => {
    const name = await active(page);
    return ["coach-fold", "coach-tab", "coach-leave", "coach-next", "phone-control"].find((part) => name.includes(part)) ?? (name.includes("opt") ? "bid" : name);
  };
  // Plays the lesson from step `from` to the step before `target`, by the mouse.
  const playBy = async (page: Page, from: number, target: number) => {
    for (let step = from; step < target; step++) {
      await onShow(page, step);
      switch (step) {
        case 12:
          await click(page, '.bidstrip .opt[data-bid="0"]');
          break;
        case 19:
        case 27:
        case 34:
          await click(page, `.hand .hcard[data-card="${step === 19 ? "QC" : step === 27 ? "JC" : "TC"}"]`);
          break;
        case 23:
          await click(page, '.corner-buttons [data-button="last-trick"]');
          break;
        case 24:
          await click(page, '.sheet[data-sheet="last-trick"] [data-action="close"]');
          break;
        default:
          await click(page, `${at(step)} .coach-next`);
      }
    }
    await onShow(page, target);
  };

  test("Tab reaches the fold button and the tab, and Enter and Space on them fold and open, and do nothing else", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
    await click(page, '[data-menu-page="tutorial"]');
    await playBy(page, 1, 12);

    // A step that asks for a bid: Tab goes from the bubble to the bid, the control the lesson keeps usable, Leave and the fold
    // button, and Enter on the fold button folds the bubble. The tab is then a stop with the bid and the control, and Enter on the
    // bid answers the step.
    await expect(page.locator(FOLD)).toBeVisible();
    const along: string[] = [];
    for (let press = 0; press < 6 && along.at(-1) !== "coach-fold"; press++) {
      await page.keyboard.press("Tab");
      along.push(await where(page));
    }
    expect(along).toEqual(["bid", "phone-control", "coach-leave", "coach-fold"]);
    await page.keyboard.press("Enter");
    await expect(page.locator(TAB)).toBeFocused();
    for (const next of ["bid", "phone-control", "coach-tab"]) {
      await page.keyboard.press("Tab");
      expect(await where(page)).toBe(next);
    }
    for (const back of ["phone-control", "bid"]) {
      await page.keyboard.press("Shift+Tab");
      expect(await where(page)).toBe(back);
    }
    await page.keyboard.press("Enter");
    await onShow(page, 13);
    expect(await folded(page)).toBe("false");

    await playBy(page, 13, 38);
    await expect(page.locator(FOLD)).toBeVisible();
    // The keyboard starts on Next. Tab goes along the stops until it is on the fold button, and Shift+Tab goes back to Leave.
    await expect(page.locator(`${at(38)} .coach-next`)).toBeFocused();
    const stops: string[] = [];
    for (let press = 0; press < 8 && stops.at(-1) !== "coach-fold"; press++) {
      await page.keyboard.press("Tab");
      stops.push(await where(page));
    }
    expect(stops).toEqual(["coach-leave", "coach-fold"]);
    await page.keyboard.press("Shift+Tab");
    expect(await where(page)).toBe("coach-leave");
    await page.keyboard.press("Tab");
    expect(await where(page)).toBe("coach-fold");

    for (const key of ["Enter", " "]) {
      // The key folds the bubble, with the keyboard on the tab; the lesson has not moved.
      await page.keyboard.press(key);
      await expect(page.locator(TAB)).toBeVisible();
      await expect(page.locator(TAB)).toBeFocused();
      expect(await folded(page)).toBe("true");
      await onShow(page, 38);
      // The tab is the one stop there is.
      await page.keyboard.press("Tab");
      await expect(page.locator(TAB)).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(page.locator(TAB)).toBeFocused();
      // And the key on it opens the bubble, with the keyboard on the fold button.
      await page.keyboard.press(key);
      await expect(page.locator(`${at(38)} .coach-title`)).toBeVisible();
      await expect(page.locator(FOLD)).toBeFocused();
      expect(await folded(page)).toBe("false");
      await onShow(page, 38);
    }
    // Neither moved the lesson on, nor left it.
    await expect(page.locator(".coach-layer")).toBeVisible();
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    // Next is still Next, two stops back from the fold button.
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(page.locator(`${at(38)} .coach-next`)).toBeFocused();
    await page.keyboard.press("Enter");
    await onShow(page, 39);
    expect(await folded(page)).toBe("false");
  });

  test("Enter and Space on Full screen, which the lesson keeps usable, ask for it on a step that ends with Next, and do not move the lesson on", async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(countFullscreen);
    await page.goto("/");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
    await click(page, '[data-menu-page="tutorial"]');
    await onShow(page, 1);
    await expect(page.locator(".stage .phone-control")).toHaveAttribute("data-control", "fullscreen");
    let presses = 0;
    for (const key of ["Enter", " "]) {
      for (let press = 0; press < 6 && (await where(page)) !== "phone-control"; press++) {
        await page.keyboard.press("Tab");
      }
      expect(await where(page)).toBe("phone-control");
      await page.keyboard.press(key);
      presses += 1;
      await expect.poll(() => asked(page), { message: `Full screen asked by ${JSON.stringify(key)}` }).toBe(presses);
      await onShow(page, 1);
    }
    // Next still moves the lesson on.
    for (let press = 0; press < 6 && (await where(page)) !== "coach-next"; press++) {
      await page.keyboard.press("Tab");
    }
    await page.keyboard.press("Enter");
    await onShow(page, 2);
    expect(await asked(page)).toBe(presses);
  });

  async function folded(page: Page): Promise<string | null> {
    return page.locator(BUBBLE).getAttribute("data-folded");
  }
});

// The game's clock writes the name panels again four times a second, with what they already show. A step being read is not
// lit and placed again for that.
test.describe("a step being read", () => {
  test.use({ viewport: { width: 832, height: 384 }, ...touch });

  // How many changes the lesson's layer has in two seconds, longer than the clock's tick many times over.
  const changes = (page: Page) =>
    page.evaluate(
      () =>
        new Promise<number>((done) => {
          let count = 0;
          const watcher = new MutationObserver((records) => (count += records.length));
          watcher.observe(document.querySelector(".coach-layer")!, { subtree: true, childList: true, attributes: true, characterData: true });
          window.setTimeout(() => {
            watcher.disconnect();
            done(count);
          }, 2000);
        }),
    );

  test("leaves the bubble as it is while the game's clock ticks", async ({ page }) => {
    test.setTimeout(60_000);
    await begin(page);
    await expect.poll(() => changes(page), { message: "two seconds with nothing drawn again at step 1", timeout: 15_000 }).toBe(0);
    await tapOn(page, `${at(1)} .coach-next`);
    await onShow(page, 2);
    await expect.poll(() => changes(page), { message: "two seconds with nothing drawn again at step 2", timeout: 15_000 }).toBe(0);
  });
});
