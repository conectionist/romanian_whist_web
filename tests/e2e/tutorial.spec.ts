import { expect, test, type Locator, type Page } from "@playwright/test";
import { dealByKeys, sheet, tabTo } from "./keyboard";
import { visitor, withServer } from "./ownServer";
import { keepSetup } from "./support";

// The lesson on a computer's table: the 45 steps are played with the mouse and with the keyboard alone, in both languages,
// and everything the step does not ask for does nothing. The window is the smallest the desktop's table is made for.
test.use({ viewport: { width: 1366, height: 686 } });

// Nothing flies, so what is on the table is what the lesson last said.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("whist.pace", "off"));
});

const LANGUAGES = [
  ["en", "Welcome!", "Leave tutorial", "Next"],
  ["ro", "Bine ai venit!", "Ieși din tutorial", "Mai departe"],
] as const;

const COUNT = 45;
const BUBBLE = ".coach-layer:not([hidden]) .coach-bubble";
const at = (step: number) => `${BUBBLE}[data-step="${step}"]`;

async function inLanguage(page: Page, language: string): Promise<void> {
  await page.addInitScript((code) => window.localStorage.setItem("whist.language", code), language);
}

// The main menu, and the lesson begun from it.
async function begin(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
  await page.locator('[data-menu-page="tutorial"]').click();
  await expect(page.locator(at(1))).toBeVisible();
}

// The step on show, waited for.
const onShow = (page: Page, step: number) => expect(page.locator(at(step))).toBeVisible();

interface Point {
  x: number;
  y: number;
}

// Points inside a card, or other element, or null where there is none: one where a press reaches it; one that is its own, on
// which nothing lies but the lesson's shield; and one that something else on the table covers.
async function points(page: Page, selector: string): Promise<{ clear: Point | null; own: Point | null; covered: Point | null }> {
  return page.evaluate((wanted) => {
    const node = document.querySelector<HTMLElement>(wanted)!;
    const box = node.getBoundingClientRect();
    let clear: { x: number; y: number } | null = null;
    let own: { x: number; y: number } | null = null;
    let covered: { x: number; y: number } | null = null;
    for (let y = box.top + 3; y < box.bottom - 3; y += 3) {
      for (let x = box.left + 3; x < box.right - 3; x += 3) {
        const under = document.elementsFromPoint(x, y);
        const top = under.find((each) => each.closest(".coach-shield") === null);
        if (top === undefined) {
          continue;
        }
        if (node.contains(top)) {
          own ??= { x, y };
          clear ??= under[0] === top ? { x, y } : null;
        } else {
          covered ??= { x, y };
        }
      }
    }
    return { clear, own, covered };
  }, selector);
}

// Presses it where a press reaches it, once the table has drawn it.
async function clickOn(page: Page, selector: string): Promise<void> {
  await expect.poll(async () => (await points(page, selector)).clear, { message: `a place on ${selector} that a press reaches` }).not.toBeNull();
  const { clear } = await points(page, selector);
  await page.mouse.click(clear!.x, clear!.y);
}

// What the step on show asks, by the mouse.
async function answerByMouse(page: Page, step: number): Promise<void> {
  switch (step) {
    case 12:
      await clickOn(page, '.bidstrip .opt[data-bid="0"]');
      return;
    case 19:
      await clickOn(page, '.hand .hcard[data-card="QC"]');
      return;
    case 23:
      await clickOn(page, '.corner-buttons [data-button="last-trick"]');
      return;
    case 24:
      await clickOn(page, '.sheet[data-sheet="last-trick"] [data-action="close"]');
      return;
    case 27:
      await clickOn(page, '.hand .hcard[data-card="JC"]');
      return;
    case 34:
      await clickOn(page, '.hand .hcard[data-card="TC"]');
      return;
    case 40:
      await clickOn(page, '.sheet[data-sheet="round"] [data-action="continue"]');
      return;
    case 45:
      await clickOn(page, '.sheet[data-sheet="game-over"] [data-action="main-menu"]');
      return;
    default:
      await page.locator(`${at(step)} .coach-next`).click();
  }
}

// What it asks, by keys: Enter on Next, a digit for a bid or the card's place in the hand, and Tab to the control that is asked.
async function answerByKeys(page: Page, step: number): Promise<void> {
  const slotOf = (card: string) => page.evaluate((wanted) => Number(document.querySelector<HTMLElement>(`.hand .hcard[data-card="${wanted}"]`)!.dataset.slot) + 1, card);
  switch (step) {
    case 12:
      await page.keyboard.press("0");
      return;
    case 19:
    case 27:
    case 34:
      await page.keyboard.press(String(await slotOf(step === 19 ? "QC" : step === 27 ? "JC" : "TC")));
      return;
    case 23:
      await tabTo(page, '.corner-buttons [data-button="last-trick"]');
      break;
    case 24:
      await tabTo(page, '.sheet[data-sheet="last-trick"] [data-action="close"]');
      break;
    case 40:
      await tabTo(page, '.sheet[data-sheet="round"] [data-action="continue"]');
      break;
    case 45:
      await tabTo(page, '.sheet[data-sheet="game-over"] [data-action="main-menu"]');
      break;
    default:
      break;
  }
  await page.keyboard.press("Enter");
}

type How = "mouse" | "keys";

// Plays the lesson from its step on show to the step asked, which is then on show, or to its end when it is 0.
async function playTo(page: Page, how: How, target: number, from = 1): Promise<void> {
  for (let step = from; target === 0 ? step <= COUNT : step < target; step++) {
    await onShow(page, step);
    await (how === "mouse" ? answerByMouse(page, step) : answerByKeys(page, step));
  }
  if (target !== 0) {
    await onShow(page, target);
  }
}

// How many clicks reach this element while `press` runs.
async function pressesOn(page: Page, target: Locator, press: () => Promise<void>): Promise<number> {
  await target.evaluate((node) => {
    (window as unknown as { pressed: number }).pressed = 0;
    node.addEventListener("click", () => (window as unknown as { pressed: number }).pressed++);
  });
  await press();
  return page.evaluate(() => (window as unknown as { pressed: number }).pressed);
}

// What a press that does nothing must leave as it was.
async function state(page: Page): Promise<string> {
  return page.evaluate(() => {
    const cards = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector)).map((node) => `${node.dataset.card}:${node.className}`);
    return JSON.stringify({
      step: document.querySelector<HTMLElement>(".coach-bubble")?.dataset.step,
      layer: document.querySelector<HTMLElement>(".coach-layer")?.hidden,
      status: document.body.dataset.status,
      sheets: Array.from(document.querySelectorAll(".sheet-layer .sheet:not([hidden])")).map((node) => node.getAttribute("data-sheet")),
      menu: document.querySelector<HTMLElement>(".menu-page")?.hidden,
      strip: document.querySelector(".bidstrip:not([hidden])") !== null,
      hand: cards(".hand .hcard"),
      trick: cards(".trick .card"),
      scores: document.querySelector("#edge-scores")?.textContent,
    });
  });
}

// Presses what a person might press on the way: every control of the table and of the window that the step does not ask for, a
// click in the dim, and keys. `except` names what the step asks, which is left alone.
async function pokeAround(page: Page, except: string[] = []): Promise<void> {
  const spots = await page.evaluate((spared) => {
    const asked = spared.flatMap((selector) => Array.from(document.querySelectorAll(selector)));
    const found: { x: number; y: number; name: string }[] = [];
    for (const selector of [".menu-band button", ".corner-buttons .btn", ".edge-tab", ".panel.seat", ".roundpanel", ".trump-tray", ".hand .hcard", ".bidstrip .opt", ".sheet-layer .sheet:not([hidden]) button", ".sheet-layer .sheet:not([hidden]) .sheet-table"]) {
      for (const node of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
        const box = node.getBoundingClientRect();
        if (box.width === 0 || box.height === 0 || asked.some((on) => on.contains(node) || node.contains(on))) {
          continue;
        }
        const x = box.left + box.width / 2;
        const y = box.top + box.height / 2;
        if (x > 0 && y > 0 && x < window.innerWidth && y < window.innerHeight) {
          found.push({ x, y, name: `${selector} ${node.textContent?.trim().slice(0, 12) ?? ""}` });
        }
      }
    }
    return found;
  }, except);
  for (const spot of spots) {
    await page.mouse.click(spot.x, spot.y);
  }
  // Where nothing is lit, in each corner of the dim, and a press of the other button and a double one.
  for (const [x, y] of [[4, 60], [1360, 60], [4, 680], [1360, 680], [683, 343]] as const) {
    await page.mouse.click(x, y);
    await page.mouse.click(x, y, { button: "right" });
    await page.mouse.dblclick(x, y);
  }
  for (const key of ["Escape", "Alt+n", "Alt+s", "Alt+r", "Alt+x", "ArrowLeft", "ArrowRight", "Home", "End", "Backspace", "h", "n", "5", "9"]) {
    await page.keyboard.press(key);
  }
}

for (const [language, welcome, leave, next] of LANGUAGES) {
  test.describe(`the lesson in ${language}`, () => {
    test.beforeEach(async ({ page }) => inLanguage(page, language));

    test("is played through with the mouse, from the main menu to the main menu", async ({ page }) => {
      test.setTimeout(120_000);
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      await begin(page);
      await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
      await expect(page.locator(`${at(1)} .coach-title`)).toHaveText(welcome);
      await expect(page.locator(`${at(1)} .coach-leave`)).toHaveText(leave);
      await expect(page.locator(`${at(1)} .coach-next`)).toHaveText(next);
      await expect(page.locator(".window")).toHaveAttribute("data-lesson", "");
      await playTo(page, "mouse", 0);
      await expect(page.locator(".menu-page")).toBeVisible();
      await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
      await expect(page.locator(".coach-layer")).toBeHidden();
      await expect(page.locator(".window")).not.toHaveAttribute("data-lesson", /.*/);
      expect(problems).toEqual([]);
    });

    test("is played through with the keyboard alone, from the main menu to the main menu", async ({ page }) => {
      test.setTimeout(120_000);
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      await page.goto("/");
      await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
      // The button is reached by Tab and pressed by Enter, as the other buttons of the main menu are.
      await tabTo(page, '[data-menu-page="tutorial"]');
      await page.keyboard.press("Enter");
      await onShow(page, 1);
      await playTo(page, "keys", 0);
      await expect(page.locator(".menu-page")).toBeVisible();
      await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
      expect(problems).toEqual([]);
    });
  });
}

test.describe("what the lesson does not take", () => {
  test("a bid other than the one asked, a press anywhere, and every key but its own do nothing, and the bid asked is taken", async ({ page }) => {
    test.setTimeout(120_000);
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await begin(page);
    await playTo(page, "mouse", 12);
    // The strip takes no press in its first moments, when a wrong bid would be refused for nothing the lesson does.
    await expect.poll(async () => (await points(page, '.bidstrip .opt[data-bid="0"]')).clear).not.toBeNull();
    const before = await state(page);
    await pokeAround(page, ['.bidstrip .opt[data-bid="0"]']);
    expect(await state(page)).toBe(before);
    await onShow(page, 12);
    await expect(page.locator(".bidstrip:not([hidden])")).toBeVisible();

    // Each of the others is pressed by itself, the keys that bid among them.
    for (const bid of ["1", "2", "3"]) {
      const button = page.locator(`.bidstrip .opt[data-bid="${bid}"]`);
      expect(await button.count()).toBe(1);
      const { own } = await points(page, `.bidstrip .opt[data-bid="${bid}"]`);
      expect(own, `a place on the ${bid}`).not.toBeNull();
      await page.mouse.click(own!.x, own!.y);
      await page.keyboard.press(bid);
    }
    expect(await state(page)).toBe(before);

    await clickOn(page, '.bidstrip .opt[data-bid="0"]');
    await onShow(page, 13);
    expect(problems).toEqual([]);
  });

  test("a card other than the one asked does nothing, and neither does a press on the part of the neighbour that covers it", async ({ page }) => {
    test.setTimeout(120_000);
    await begin(page);
    await playTo(page, "mouse", 19);
    const before = await state(page);
    await pokeAround(page, ['.hand .hcard[data-card="QC"]']);
    expect(await state(page)).toBe(before);

    // Every other card of the hand, at a place that is its own, and the asked card at a place that its neighbour covers.
    const cards = await page.locator(".hand .hcard").evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.card!));
    expect(cards.length).toBeGreaterThan(1);
    let covered = 0;
    for (const card of cards) {
      const selector = `.hand .hcard[data-card="${card}"]`;
      const where = await points(page, selector);
      if (card !== "QC") {
        expect(where.own, `a place on ${card}`).not.toBeNull();
        await page.mouse.click(where.own!.x, where.own!.y);
        await page.mouse.dblclick(where.own!.x, where.own!.y);
      } else if (where.covered !== null) {
        covered++;
        await page.mouse.click(where.covered.x, where.covered.y);
      }
    }
    // The cards of the hand overlap, so that there is a part of the asked card that another covers.
    expect(covered, "the asked card has a part that its neighbour covers").toBe(1);
    // Keys for the other cards' places.
    const slot = await page.evaluate(() => Number(document.querySelector<HTMLElement>('.hand .hcard[data-card="QC"]')!.dataset.slot) + 1);
    for (const digit of ["1", "2", "3"].filter((digit) => digit !== String(slot))) {
      await page.keyboard.press(digit);
    }
    expect(await state(page)).toBe(before);
    await onShow(page, 19);

    await clickOn(page, '.hand .hcard[data-card="QC"]');
    await onShow(page, 20);
  });

  test("only the card asked for rises under the mouse, and no other card or button reacts to it", async ({ page }) => {
    await begin(page);
    await playTo(page, "mouse", 19);
    const raised = () => page.locator(".hand .hcard").evaluateAll((nodes) => nodes.filter((node) => new DOMMatrix(getComputedStyle(node.querySelector(".face")!).transform).m42 < -1).map((node) => (node as HTMLElement).dataset.card));
    const hover = async (selector: string) => {
      const { own } = await points(page, selector);
      await page.mouse.move(own!.x, own!.y);
    };
    for (const card of ["JC", "TC"]) {
      await hover(`.hand .hcard[data-card="${card}"]`);
      expect(await raised(), `the mouse on ${card}`).toEqual([]);
    }
    for (const selector of ['.corner-buttons [data-button="last-trick"]', ".menu-band button", "#edge-scores ~ .edge-tab"]) {
      await hover(selector);
      expect(await page.locator(selector).first().evaluate((node) => node.matches(":hover")), `${selector} under the mouse`).toBe(false);
    }
    // The asked card rises, and its light and ring with it, while the bubble stays where it is.
    const places = () => page.evaluate(() => ({ face: document.querySelector('.hand .hcard[data-card="QC"] .face')!.getBoundingClientRect().top, ring: document.querySelector(".coach-ring")!.getBoundingClientRect().top, bubble: JSON.stringify(document.querySelector(".coach-bubble")!.getBoundingClientRect()) }));
    const before = await places();
    await hover('.hand .hcard[data-card="QC"]');
    expect(await raised()).toEqual(["QC"]);
    await expect.poll(async () => (await places()).ring).toBeLessThan(before.ring - 5);
    const after = await places();
    expect(after.face - after.ring).toBeGreaterThan(0);
    expect(after.face - after.ring).toBeLessThan(10);
    expect(after.bubble).toBe(before.bubble);
  });

  test("the Last trick button asked for, and then Close, are the only ones taken: the others, the menu bar and Escape do nothing", async ({ page }) => {
    test.setTimeout(120_000);
    await begin(page);
    await playTo(page, "mouse", 23);
    let before = await state(page);
    await pokeAround(page, ['.corner-buttons [data-button="last-trick"]']);
    expect(await state(page)).toBe(before);
    await clickOn(page, '.corner-buttons [data-button="last-trick"]');
    await onShow(page, 24);
    await expect(sheet(page, "last-trick")).toBeVisible();

    before = await state(page);
    await pokeAround(page, ['.sheet[data-sheet="last-trick"] [data-action="close"]']);
    // The sheet stays up under Escape, a press on its scrim and the shortcuts.
    await expect(sheet(page, "last-trick")).toBeVisible();
    expect(await state(page)).toBe(before);
    await clickOn(page, '.sheet[data-sheet="last-trick"] [data-action="close"]');
    await onShow(page, 25);
    await expect(sheet(page, "last-trick")).toHaveCount(0);
  });

  test("the round's Continue is taken when it is asked for, and not Space, Escape or a press on the sheet's other buttons", async ({ page }) => {
    test.setTimeout(120_000);
    await begin(page);
    await playTo(page, "mouse", 40);
    await expect(sheet(page, "round")).toBeVisible();
    await expect(page.locator('.sheet[data-sheet="round"] .hold')).toBeHidden();
    const before = await state(page);
    await pokeAround(page, ['.sheet[data-sheet="round"] [data-action="continue"]']);
    await page.keyboard.press("Space");
    await page.keyboard.press("Enter");
    expect(await state(page)).toBe(before);
    await clickOn(page, '.sheet[data-sheet="round"] [data-action="continue"]');
    await onShow(page, 41);
  });

  test("the last step takes New Game and Main menu, and not Round history or the menu bar", async ({ page }) => {
    test.setTimeout(120_000);
    await begin(page);
    await playTo(page, "mouse", 45);
    await expect(sheet(page, "game-over")).toBeVisible();
    const before = await state(page);
    await pokeAround(page, ['.sheet[data-sheet="game-over"] [data-action="main-menu"]', '.sheet[data-sheet="game-over"] [data-action="play-again"]']);
    expect(await state(page)).toBe(before);
    await onShow(page, 45);
    await clickOn(page, '.sheet[data-sheet="game-over"] [data-action="main-menu"]');
    await expect(page.locator(".menu-page")).toBeVisible();
  });

  test("the lesson does nothing by itself: a step waits for its press", async ({ page }) => {
    await begin(page);
    await playTo(page, "mouse", 3);
    const before = await state(page);
    await page.waitForTimeout(3000);
    expect(await state(page)).toBe(before);
    await page.locator(`${at(3)} .coach-next`).click();
    await onShow(page, 4);
  });
});

test.describe("the keys of the bubble", () => {
  test("a held Enter or Space moves one step, and not on to the next", async ({ page }) => {
    await begin(page);
    await playTo(page, "keys", 2);
    for (const key of ["Enter", "Space"]) {
      const step = Number(await page.locator(BUBBLE).getAttribute("data-step"));
      await page.keyboard.down(key);
      for (let repeats = 0; repeats < 6; repeats++) {
        await page.keyboard.down(key);
      }
      await page.keyboard.up(key);
      await onShow(page, step + 1);
      await page.waitForTimeout(300);
      await onShow(page, step + 1);
    }
  });

  test("Tab stays among the bubble's buttons and what is asked, and Shift+Tab goes back", async ({ page }) => {
    await begin(page);
    await playTo(page, "keys", 2);
    const focused = () => page.evaluate(() => document.activeElement?.className ?? "");
    expect(await focused()).toContain("coach-next");
    await page.keyboard.press("Tab");
    expect(await focused()).toContain("coach-leave");
    await page.keyboard.press("Tab");
    expect(await focused()).toContain("coach-next");
    await page.keyboard.press("Shift+Tab");
    expect(await focused()).toContain("coach-leave");
    for (let presses = 0; presses < 9; presses++) {
      await page.keyboard.press("Tab");
      expect(await focused()).toMatch(/coach-(next|leave)/);
    }
    // At a step that asks for a press, the asked control is one of the stops.
    await playTo(page, "keys", 12, 2);
    const stops = new Set<string>();
    for (let presses = 0; presses < 5; presses++) {
      await page.keyboard.press("Tab");
      stops.add(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.bid ?? document.activeElement?.className ?? ""));
    }
    expect(stops).toContain("0");
    expect([...stops].filter((stop) => stop !== "0" && !stop.includes("coach-"))).toEqual([]);
  });

  test("Escape and the menu's shortcuts open nothing, and Enter on Leave ends the lesson", async ({ page }) => {
    await begin(page);
    await playTo(page, "keys", 3);
    for (const key of ["Escape", "Alt+n", "Alt+s", "Alt+r", "Alt+x"]) {
      await page.keyboard.press(key);
    }
    await expect(page.locator(".sheet-layer .sheet:not([hidden])")).toHaveCount(0);
    await onShow(page, 3);
    await tabTo(page, ".coach-leave");
    await page.keyboard.press("Enter");
    await expect(page.locator(".menu-page")).toBeVisible();
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
  });
});

test.describe("leaving, and what comes after", () => {
  test("Leave tutorial in the middle goes back to the main menu with nothing of the lesson left, and a game is a game", async ({ page }) => {
    test.setTimeout(120_000);
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.goto("/");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
    // What the window's own parts say to a screen reader: the lesson hides them and gives them back.
    const hidden = () => page.evaluate(() => Array.from(document.querySelectorAll(".window > *")).map((node) => `${node.className}:${node.getAttribute("aria-hidden")}`));
    const before = await hidden();

    await page.locator('[data-menu-page="tutorial"]').click();
    await playTo(page, "mouse", 14);
    await page.locator(`${at(14)} .coach-leave`).click();
    await expect(page.locator(".menu-page")).toBeVisible();
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
    await expect(page.locator(".coach-layer")).toBeHidden();
    await expect(page.locator(".window")).not.toHaveAttribute("data-lesson", /.*/);
    expect(await hidden()).toEqual(before);

    // A game of its own: no open cards, no dim, no layer, and the table answers what is pressed.
    await dealByKeys(page, { waitForMe: true });
    await expect(page.locator(".hand .hcard:not([hidden])").first()).toBeVisible();
    await expect(page.locator(".coach-layer")).toBeHidden();
    await expect(page.locator(".open-cards:not([hidden])")).toHaveCount(0);
    await expect(page.locator(".window")).not.toHaveAttribute("data-lesson", /.*/);
    const asked = page.locator(".bidstrip:not([hidden]) .opt:not(:disabled), .hand .hcard.playable").first();
    await asked.waitFor();
    await asked.click();
    await expect(page.locator(".open-cards:not([hidden])")).toHaveCount(0);
    // What the lesson hid from a screen reader is back: the hand, the buttons of the table and the menu bar.
    for (const selector of [".hand .hcard:not([hidden])", ".corner-buttons .btn", ".menu-band button", ".panel.seat:not([hidden])"]) {
      const covered = await page.locator(selector).evaluateAll((nodes) => nodes.filter((node) => node.closest('[aria-hidden="true"]') !== null).length);
      expect(covered, `${selector} out of a screen reader's reach`).toBe(0);
    }
    expect(problems).toEqual([]);
  });

  test("the lesson can be played again after it", async ({ page }) => {
    test.setTimeout(120_000);
    await begin(page);
    await playTo(page, "mouse", 6);
    await page.locator(`${at(6)} .coach-leave`).click();
    await expect(page.locator(".menu-page")).toBeVisible();
    await page.locator('[data-menu-page="tutorial"]').click();
    await onShow(page, 1);
    await expect(page.locator(".window")).toHaveAttribute("data-lesson", "");
    await playTo(page, "mouse", 8);
    await expect(page.locator(".open-cards:not([hidden]) .card").first()).toBeVisible();
  });

  test("New Game at the end opens New Game on the setup that was kept, and the lesson leaves the setup as it was", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
    await keepSetup(page, { human: { name: "Hana", gender: "female" }, structure: "1-8-1" });
    await page.reload();
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
    const kept = await page.evaluate(() => window.localStorage.getItem("whist.setup.en"));
    await page.locator('[data-menu-page="tutorial"]').click();
    await playTo(page, "mouse", 45, 1);
    await clickOn(page, '.sheet[data-sheet="game-over"] [data-action="play-again"]');
    const game = sheet(page, "new-game");
    await expect(game).toBeVisible();
    await expect(game.locator('input[name="humanName"]')).toHaveValue("Hana");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
    await expect(page.locator(".coach-layer")).toBeHidden();
    expect(await page.evaluate(() => window.localStorage.getItem("whist.setup.en"))).toBe(kept);
  });

  test("a reload in the middle is the main menu, with no lesson", async ({ page }) => {
    await begin(page);
    await playTo(page, "mouse", 10);
    await page.reload();
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
    await expect(page.locator(".menu-page")).toBeVisible();
    await expect(page.locator(".coach-layer")).toBeHidden();
    await expect(page.locator(".window")).not.toHaveAttribute("data-lesson", /.*/);
  });
});

test("with the cards flying, a step starts when all have landed, yours too, and lights them where they lie", async ({ page }) => {
  test.setTimeout(120_000);
  // Put in after the pace that keeps everything still, so this is the one that counts.
  await page.addInitScript(() => window.localStorage.setItem("whist.pace", "normal"));
  await begin(page);
  await playTo(page, "mouse", 35);
  const seen = await page.evaluate(() => ({
    flying: Array.from(document.querySelectorAll(".trick .card")).filter((node) => node.getAnimations().length > 0).length,
    rings: Array.from(document.querySelectorAll(".coach-ring")).map((node) => node.getBoundingClientRect().toJSON() as DOMRect),
    cards: Array.from(document.querySelectorAll<HTMLElement>(".trick .card"))
      .map((node) => node.getBoundingClientRect())
      .filter((box) => box.width > 0)
      .map((box) => box.toJSON() as DOMRect),
  }));
  expect(seen.flying).toBe(0);
  expect(seen.cards).toHaveLength(4);
  const lowest = Math.max(...seen.cards.map((box) => box.bottom));
  const highest = Math.min(...seen.cards.map((box) => box.top));
  const round = seen.rings.find((ring) => ring.top < highest && ring.bottom > lowest);
  expect(round, "a ring round the four cards").toBeDefined();
  expect(round!.bottom - lowest).toBeLessThan(8);
  expect(highest - round!.top).toBeLessThan(8);
});

test("the main menu offers no lesson in a window the table is not laid out for", async ({ page }) => {
  await page.setViewportSize({ width: 1161, height: 583 });
  await page.goto("/");
  await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
  await expect(page.locator(".menu-page")).toBeVisible();
  await expect(page.locator('[data-menu-page="tutorial"]')).toBeHidden();
  await page.setViewportSize({ width: 1162, height: 584 });
  await expect(page.locator('[data-menu-page="tutorial"]')).toBeVisible();
});

test.describe("under a finger", () => {
  // A touch screen as large as a computer's window: the same table, and the words say tap.
  test.use({ viewport: { width: 1366, height: 686 }, hasTouch: true, isMobile: true });

  async function tapOn(page: Page, selector: string): Promise<void> {
    await expect.poll(async () => (await points(page, selector)).own, { message: `a place on ${selector}` }).not.toBeNull();
    const { own } = await points(page, selector);
    await page.touchscreen.tap(own!.x, own!.y);
  }

  test("is taught by taps: a tap on what is not asked does nothing, and a card asked for is picked by a first tap and played by a second", async ({ page }) => {
    test.setTimeout(120_000);
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.goto("/");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
    await tapOn(page, '[data-menu-page="tutorial"]');
    await onShow(page, 1);
    await expect(page.locator(`${at(1)} .coach-text`)).toContainText("tap");
    for (let step = 1; step < 12; step++) {
      await tapOn(page, `${at(step)} .coach-next`);
      await onShow(page, step + 1);
    }
    let before = await state(page);
    await tapOn(page, '.bidstrip .opt[data-bid="1"]');
    await page.touchscreen.tap(4, 60);
    await page.touchscreen.tap(683, 343);
    expect(await state(page)).toBe(before);
    await tapOn(page, '.bidstrip .opt[data-bid="0"]');
    await onShow(page, 13);
    for (let step = 13; step < 19; step++) {
      await tapOn(page, `${at(step)} .coach-next`);
      await onShow(page, step + 1);
    }

    before = await state(page);
    const where = await points(page, '.hand .hcard[data-card="QC"]');
    expect(where.covered, "a part of the asked card that its neighbour covers").not.toBeNull();
    await page.touchscreen.tap(where.covered!.x, where.covered!.y);
    for (const card of ["JC", "TC"]) {
      await tapOn(page, `.hand .hcard[data-card="${card}"]`);
    }
    expect(await state(page)).toBe(before);
    await tapOn(page, '.hand .hcard[data-card="QC"]');
    await expect(page.locator('.hand .hcard[data-card="QC"]')).toHaveClass(/selected/);
    await onShow(page, 19);
    await tapOn(page, '.hand .hcard[data-card="QC"]');
    await onShow(page, 20);
    expect(problems).toEqual([]);
  });

  test("a window made too small has its Full screen button taken by a tap, and the lesson waits on its step", async ({ page }) => {
    await page.goto("/");
    await tapOn(page, '[data-menu-page="tutorial"]');
    await onShow(page, 1);
    await tapOn(page, `${at(1)} .coach-next`);
    await onShow(page, 2);
    await page.setViewportSize({ width: 380, height: 210 });
    const button = page.locator(".too-small button");
    await expect(button).toBeVisible();
    // Full screen is not entered, so that the window's size can be set again.
    await page.evaluate(() => {
      Element.prototype.requestFullscreen = () => Promise.resolve();
    });
    expect(await pressesOn(page, button, () => button.tap())).toBe(1);
    await page.setViewportSize({ width: 1366, height: 686 });
    await expect(page.locator(".too-small")).toBeHidden();
    await onShow(page, 2);
  });
});

test.describe("the window while the lesson is on", () => {
  test("hides what is dimmed from a screen reader, keeps the asked control and the bubble, and says each step", async ({ page }) => {
    await begin(page);
    await playTo(page, "mouse", 12);
    // Not the table, nor the menu bar, nor the main menu's buttons: only the lesson's layer, the announcer and what is asked.
    await expect(page.getByRole("button", { name: "Settings" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Leave tutorial" })).toHaveCount(1);
    const asked = page.locator('.bidstrip .opt[data-bid="0"]');
    expect(await asked.evaluate((node) => node.closest('[aria-hidden="true"]') === null)).toBe(true);
    expect(await page.locator(".menu-band").evaluate((node) => node.closest('[aria-hidden="true"]') !== null)).toBe(true);
    expect(await page.locator(".hand").evaluate((node) => node.closest('[aria-hidden="true"]') !== null)).toBe(true);
    const log = page.locator('[role="log"]');
    expect(await log.evaluate((node) => node.closest('[aria-hidden="true"]') === null)).toBe(true);
    // What the live region has said: the step's title, then its words, after the game's own announcements.
    const title = await page.locator(`${at(12)} .coach-title`).textContent();
    const said = await log.locator("div").allTextContents();
    expect(said.some((line) => line.startsWith(title!))).toBe(true);
    // And it is back as it was when the asked control has been pressed.
    await clickOn(page, '.bidstrip .opt[data-bid="0"]');
    await onShow(page, 13);
    await expect(page.getByRole("button", { name: "Settings" })).toHaveCount(0);
  });

  test("says that you won, and tells a screen reader that a sheet beside the bubble is no modal dialog until the lesson ends", async ({ page }) => {
    test.setTimeout(120_000);
    await begin(page);
    await playTo(page, "mouse", 24);
    await expect(sheet(page, "last-trick")).toHaveAttribute("aria-modal", "false");
    await playTo(page, "mouse", 42, 24);
    await expect(sheet(page, "game-over")).toHaveAttribute("aria-modal", "false");
    const said = await page.locator('[role="log"] div').allTextContents();
    expect(said).toContain("Game over. You win with 5 points.");
    await page.locator(`${at(42)} .coach-leave`).click();
    await expect(page.locator(".menu-page")).toBeVisible();
    // A sheet of no lesson is a modal dialog again.
    await page.locator('[data-menu-page="about"]').click();
    await expect(sheet(page, "about")).toHaveAttribute("aria-modal", "true");
  });

  test("leaves its keys and presses to the notice of a window made too small, and waits on the step it was at", async ({ page }) => {
    await begin(page);
    await playTo(page, "mouse", 2);
    await page.setViewportSize({ width: 1366, height: 200 });
    const notice = page.locator(".too-small");
    await expect(notice).toBeVisible();
    for (let presses = 0; presses < 3; presses++) {
      await page.keyboard.press("Enter");
    }
    // A press on the notice reaches it.
    expect(await pressesOn(page, notice.locator(".panel"), () => notice.locator(".panel").click())).toBe(1);
    await page.setViewportSize({ width: 1366, height: 686 });
    await expect(notice).toBeHidden();
    await onShow(page, 2);
    await expect(page.locator(BUBBLE)).toHaveCount(1);
  });

  test("keeps the connection's notice out of sight and shows it afterwards, if the connection is still lost", async ({ browser }) => {
    test.setTimeout(120_000);
    await withServer(8094, {}, async (running, keep) => {
      const context = await visitor(browser, 8094);
      keep(context);
      const page = await context.newPage();
      await page.goto("/");
      await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
      await page.locator('[data-menu-page="tutorial"]').click();
      await playTo(page, "mouse", 5);

      running.process.kill("SIGKILL");
      await expect.poll(async () => page.locator("body").getAttribute("data-status"), { timeout: 20_000 }).toMatch(/^(closed|connecting)$/);
      const notice = page.locator('.notice[data-notice="connection"]');
      await expect(notice).toHaveCount(1);
      await expect(notice).toBeHidden();
      // The lesson goes on: it is the web app's own.
      await page.locator(`${at(5)} .coach-next`).click();
      await onShow(page, 6);
      await expect(notice).toBeHidden();

      await page.locator(`${at(6)} .coach-leave`).click();
      await expect(page.locator(".coach-layer")).toBeHidden();
      await expect(notice).toBeVisible();
      await expect(notice).toHaveText("The connection was lost. Trying again…");
    });
  });

  test("keeps a restart of the server out of sight, with the sheet, its light and its button where they were", async ({ browser }) => {
    test.setTimeout(120_000);
    await withServer(8094, { drain_ms: 60_000 }, async (running, keep) => {
      const context = await visitor(browser, 8094);
      keep(context);
      const page = await context.newPage();
      await page.goto("/");
      await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
      // A game someone is at keeps the server up while it waits to restart.
      const other = await visitor(browser, 8094);
      keep(other);
      const game = await other.newPage();
      await game.goto("/?solo=4");
      await expect(game.locator("body")).toHaveAttribute("data-status", "at a table");

      await page.locator('[data-menu-page="tutorial"]').click();
      await playTo(page, "mouse", 40);
      const where = () => page.evaluate(() => [".sheet-layer", '.sheet[data-sheet="round"] [data-action="continue"]', ".coach-bubble"].map((selector) => JSON.stringify(document.querySelector(selector)!.getBoundingClientRect())));
      const before = await where();
      running.process.kill("SIGTERM");
      const banner = page.locator('.notice[data-kind="restart"]');
      await expect(banner).toHaveCount(1);
      await expect(banner).toBeHidden();
      expect(await where()).toEqual(before);
      await clickOn(page, '.sheet[data-sheet="round"] [data-action="continue"]');
      await onShow(page, 41);

      await page.locator(`${at(41)} .coach-leave`).click();
      await expect(page.locator(".menu-page")).toBeVisible();
      await expect(banner).toBeVisible();
      // The main menu makes its room for it again.
      expect(await page.evaluate(() => getComputedStyle(document.querySelector(".window")!).getPropertyValue("--banner-room"))).toMatch(/^\d+px$/);
    });
  });
});
