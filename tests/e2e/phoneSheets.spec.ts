import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { createTable, sheet } from "./online";
import { NOTICE, playByTap, questionOf, readNotice, unfold } from "./support";

// The sheets and pages of the phone's table, played by touch at the window of a phone held sideways: where each opens,
// that it closes to the one it was opened from, and the games that go through them.
const touch = { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } as const;
const PHONE = { width: 832, height: 384 } as const;

const placementOf = (page: Page, name: string) => sheet(page, name).getAttribute("data-placement");
const layoutOf = (page: Page) => page.locator(".window").getAttribute("data-layout");
const bids = (page: Page) => page.locator(".bidstrip:not([hidden]) .opt:not(:disabled):not([hidden])");
const playable = (page: Page) => page.locator(".hand .hcard.playable");
const noSheet = (page: Page) => expect(page.locator(".sheet:not([hidden])")).toHaveCount(0);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("whist.pace", "off"));
});

// Opens a sheet and says what it is: where it was put, with the placement the page gives it.
async function opens(page: Page, name: string, placement: string): Promise<void> {
  await expect(sheet(page, name), `${name} is open`).toBeVisible();
  expect(await placementOf(page, name), `${name}'s placement`).toBe(placement);
  // One sheet at a time, and a sheet opens at its top.
  await expect(page.locator(".sheet:not([hidden])")).toHaveCount(1);
  expect(await sheet(page, name).evaluate((node) => node.scrollTop)).toBe(0);
}

// Answers what the table asks, by touch: a bid or a card is one tap.
async function answerByTouch(page: Page): Promise<boolean> {
  // A Forehead round opens with a notice, which is read first and is not an answer.
  if ((await page.locator(NOTICE).count()) > 0) {
    await readNotice(page, "tap");
    return false;
  }
  if ((await bids(page).count()) > 0) {
    await bids(page).first().tap();
    return true;
  }
  if ((await playable(page).count()) === 0) {
    return false;
  }
  const slot = await page.evaluate(() => Math.min(...Array.from(document.querySelectorAll<HTMLElement>(".hand .hcard.playable"), (card) => Number(card.dataset.slot))));
  // The prompt may close between looking at the hand and tapping it.
  try {
    await playByTap(page, page.locator(`.hand .hcard.playable[data-slot="${slot}"]`), 3000);
  } catch {
    return false;
  }
  return true;
}

// Plays what is asked and goes on at every round's end, until the results are up.
async function playToTheResults(pages: Page[], limit: number, onRound: (page: Page) => Promise<void> = async () => undefined): Promise<void> {
  const until = Date.now() + limit;
  let rounds = 0;
  while (Date.now() < until) {
    if ((await sheet(pages[0], "game-over").count()) > 0) {
      return;
    }
    let moved = false;
    for (const page of pages) {
      const next = sheet(page, "round").locator('[data-action="continue"]:not(:disabled)');
      if ((await next.count()) > 0) {
        if (rounds++ === 0) {
          await onRound(page);
        }
        await next.tap();
        moved = true;
      } else if (await answerByTouch(page)) {
        moved = true;
      }
    }
    if (!moved) {
      await pages[0].waitForTimeout(15);
    }
  }
  throw new Error("the game did not get to its results");
}

// A sheet opened from this one, and closed, is this one again: the round history from a round's end or the results.
async function historyAndBack(page: Page, from: "round" | "game-over"): Promise<void> {
  await sheet(page, from).locator('[data-action="history"]').tap();
  await opens(page, "history", "page");
  await sheet(page, "history").locator(".page-back").tap();
  await opens(page, from, "bottom");
}

// The score race from the results: at its end it names the winner the results name, and Back is the results again.
async function raceAndBack(page: Page): Promise<void> {
  const announced = (await sheet(page, "game-over").locator(".sheet-meta").textContent()) ?? "";
  await sheet(page, "game-over").locator('[data-action="race"]').tap();
  await opens(page, "race", "page");
  const race = sheet(page, "race");
  await race.locator('input[type="range"]').focus();
  await page.keyboard.press("End");
  await expect(race.locator(".race-meta .race-said")).toHaveText(announced);
  await expect(race.locator('[data-action="race-play"] .race-said')).toHaveText("Replay");
  await race.locator(".page-back").tap();
  await opens(page, "game-over", "bottom");
}

test.describe("under a finger at 832 by 384, without a table", () => {
  test.use({ viewport: PHONE, ...touch });

  test("the main menu reaches Settings and Rules, the pages go Back to where they were opened from, and Deal starts a game", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.goto("/");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
    expect(await layoutOf(page)).toBe("phone");
    // The logo beside the buttons, and Settings, Rules and the language at hand.
    await expect(page.locator(".menu-page")).toBeVisible();
    for (const which of ["new-game", "online", "settings", "rules", "language"]) {
      await expect(page.locator(`[data-menu-page="${which}"]`)).toBeVisible();
    }

    // With no table, Settings is a bottom sheet and Rules a page, and both close to the menu.
    for (const [which, placement, close] of [
      ["settings", "bottom", '[data-action="done"]'],
      ["rules", "page", ".page-back"],
    ] as const) {
      await page.locator(`[data-menu-page="${which}"]`).tap();
      await opens(page, which, placement);
      await sheet(page, which).locator(close).tap();
      await noSheet(page);
      await expect(page.locator(".menu-page")).toBeVisible();
    }
    await page.locator('[data-menu-page="settings"]').tap();
    await opens(page, "settings", "bottom");
    await page.keyboard.press("Escape");
    await noSheet(page);

    // A page has a bar with Back, its title and its one action, and Esc and Back close it.
    await page.locator('[data-menu-page="new-game"]').tap();
    await opens(page, "new-game", "page");
    await expect(sheet(page, "new-game").locator('.page-bar [data-action="deal"]')).toBeVisible();
    await sheet(page, "new-game").locator(".page-back").tap();
    await noSheet(page);
    await page.locator('[data-menu-page="new-game"]').tap();
    await opens(page, "new-game", "page");
    await page.keyboard.press("Escape");
    await noSheet(page);

    // Create a table is opened from Play online, and Back goes to Play online, and then to the menu.
    await page.locator('[data-menu-page="online"]').tap();
    await opens(page, "online", "page");
    await sheet(page, "online").locator('input[name="profileName"]').fill("Maria");
    await sheet(page, "online").locator('[data-action="create"]').tap();
    await opens(page, "create-table", "page");
    await sheet(page, "create-table").locator(".page-back").tap();
    await opens(page, "online", "page");
    await sheet(page, "online").locator(".page-back").tap();
    await noSheet(page);

    // And Deal, in the bar, starts the game.
    await page.locator('[data-menu-page="new-game"]').tap();
    await sheet(page, "new-game").locator('.page-bar [data-action="deal"]').tap();
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await noSheet(page);
    expect(problems).toEqual([]);
  });

  test("the menu list at a table opens each sheet it lists, and each goes back to the list; Resume and Esc go on with the game", async ({ page }) => {
    await page.goto("/?solo=3&seed=7&speed=4&wait=1");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await bids(page).first().waitFor();
    // A solo game waits while the menu is open, and goes on when it is closed.
    await page.locator('.stage [data-button="menu"]').tap();
    await opens(page, "menu", "bottom");
    await expect(sheet(page, "menu").locator(".sheet-title")).toHaveText("Paused");
    for (const [item, name, placement, close] of [
      ["history", "history", "page", ".page-back"],
      ["last-trick", "last-trick", "side", '[data-action="close"]'],
      ["settings", "settings", "bottom", '[data-action="done"]'],
      ["rules", "rules", "page", ".page-back"],
    ] as const) {
      await sheet(page, "menu").locator(`[data-menu-item="${item}"]`).tap();
      await opens(page, name, placement);
      await sheet(page, name).locator(close).tap();
      await opens(page, "menu", "bottom");
    }
    // Esc closes the sheet on top and no more: from Rules it goes back to the list, and from the list to the table.
    await sheet(page, "menu").locator('[data-menu-item="rules"]').tap();
    await opens(page, "rules", "page");
    await sheet(page, "rules").locator('.switch-tab[data-view="full"]').tap();
    await page.keyboard.press("Escape");
    await opens(page, "menu", "bottom");
    // Opened again, the rules are on the view they were left on.
    await sheet(page, "menu").locator('[data-menu-item="rules"]').tap();
    await opens(page, "rules", "page");
    await expect(sheet(page, "rules").locator('.rules-view[data-view="full"]')).toBeVisible();
    await page.keyboard.press("Escape");
    await opens(page, "menu", "bottom");
    await sheet(page, "menu").locator('[data-action="resume"]').tap();
    await noSheet(page);
    await page.locator('.stage [data-button="menu"]').tap();
    await opens(page, "menu", "bottom");
    await page.keyboard.press("Escape");
    await noSheet(page);
    // The game went on: the strip still asks for a bid, which one tap answers.
    await expect(bids(page).first()).toBeVisible();
  });

  test("the table under a sheet takes no touch, and Tab stays in the sheet", async ({ page }) => {
    await page.goto("/?solo=3&seed=7&speed=4&wait=1");
    await bids(page).first().waitFor();
    await page.locator('.stage [data-button="menu"]').tap();
    await opens(page, "menu", "bottom");
    // A tap on the round history button, at the top on the left where the sheet is not, does nothing: the sheet is still
    // up and no other has opened.
    const before = await questionOf(page);
    const button = (await page.locator('.stage [data-button="history"]').boundingBox())!;
    await page.touchscreen.tap(button.x + button.width / 2, button.y + button.height / 2);
    await expect(sheet(page, "menu")).toBeVisible();
    await expect(page.locator(".sheet:not([hidden])")).toHaveCount(1);
    expect(await questionOf(page)).toBe(before);
    // Tab goes round the controls of the sheet, and never to the table's.
    const inside = async () => page.evaluate(() => document.activeElement?.closest(".sheet") !== null);
    for (let step = 0; step < 12; step++) {
      await page.keyboard.press("Tab");
      expect(await inside(), `Tab ${step}`).toBe(true);
    }
    for (let step = 0; step < 12; step++) {
      await page.keyboard.press("Shift+Tab");
      expect(await inside(), `Shift+Tab ${step}`).toBe(true);
    }
  });

  test("a layout change while a sheet is open places it again: turned upright and back, it is where it was", async ({ page }) => {
    await page.goto("/?solo=3&seed=7&speed=4&wait=1");
    await bids(page).first().waitFor();
    await page.locator('.stage [data-button="last-trick"]').tap();
    await opens(page, "last-trick", "side");
    const before = (await sheet(page, "last-trick").boundingBox())!;
    expect(before.x + before.width).toBeCloseTo(PHONE.width, 0);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "desktop");
    // The desktop's table has no side place for a sheet: the sheet is a dialog in the middle of the window.
    expect(await placementOf(page, "last-trick")).toBe("dialog");
    const dialog = (await sheet(page, "last-trick").boundingBox())!;
    // In the middle of the window, to the half pixel a dialog of an odd width rounds to.
    expect(Math.abs(dialog.x + dialog.width / 2 - 640)).toBeLessThanOrEqual(1);
    await page.setViewportSize(PHONE);
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "phone");
    expect(await placementOf(page, "last-trick")).toBe("side");
    const after = (await sheet(page, "last-trick").boundingBox())!;
    expect(after.x).toBeCloseTo(before.x, 0);
    expect(after.width).toBeCloseTo(before.width, 0);
  });
});

test.describe("a page open when the window changes", () => {
  test.use({ viewport: PHONE, ...touch });

  test("is the desktop's dialog again with its title, its Deal and no Back where the desktop has them, and a page once more when turned back", async ({ page }) => {
    await page.goto("/");
    await page.locator('[data-menu-page="new-game"]').tap();
    await opens(page, "new-game", "page");
    const where = () =>
      sheet(page, "new-game").evaluate((node) => ({
        title: node.querySelector(":scope > .sheet-title") !== null,
        bar: node.querySelector(":scope > .page-bar") !== null,
        dealIn: node.querySelector('[data-action="deal"]')?.parentElement?.className ?? null,
        back: getComputedStyle(node.querySelector(".page-back")!).display,
      }));
    expect(await where()).toEqual({ title: false, bar: true, dealIn: "page-bar", back: "grid" });
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "desktop");
    expect(await placementOf(page, "new-game")).toBe("dialog");
    expect(await where()).toEqual({ title: true, bar: false, dealIn: "sheet-actions", back: "none" });
    await page.setViewportSize(PHONE);
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "phone");
    expect(await placementOf(page, "new-game")).toBe("page");
    expect(await where()).toEqual({ title: false, bar: true, dealIn: "page-bar", back: "grid" });
  });

  // What New Game says is wrong, and the lobby's why Start is grey, stand in the bar, between the title and the button, and in
  // the dialog over the buttons. Play online's stays over its buttons. It is the one element each time, with the
  // words it had, and the line under a host's title in the lobby is left out of the page and back in the dialog.
  for (const [name, selector, role, onThePage, meta, open, change, said] of [
    [
      "new-game",
      ".ng-error",
      "alert",
      "in its bar",
      [null, null],
      async (page: Page) => page.locator('[data-menu-page="new-game"]').tap(),
      async (page: Page) => sheet(page, "new-game").locator('input[name="humanName"]').fill(""),
      "Every player needs a name.",
    ],
    [
      "online",
      ".ng-error",
      "alert",
      "over its buttons",
      ["block", "block"],
      async (page: Page) => page.locator('[data-menu-page="online"]').tap(),
      async (page: Page) => {
        await sheet(page, "online").locator('input[name="profileName"]').fill("Maria");
        await sheet(page, "online").locator('input[name="tableCode"]').fill("ab");
      },
      "A table's code is six letters and digits.",
    ],
    [
      "lobby",
      ".lobby-note",
      "status",
      "in its bar",
      ["none", "block"],
      async (page: Page) => {
        await createTable(page, "Alice", { seats: 3, others: ["open", "open"] });
      },
      async () => undefined,
      "2 seats are still open: ask people to join, or fill them with computer players.",
    ],
  ] as const) {
    test(`keeps ${name}'s line that says what keeps it from going ahead: ${onThePage} on the page, over its buttons in the dialog, and ${onThePage} once more when turned back`, async ({ page }) => {
      await page.goto("/");
      await open(page);
      await opens(page, name, "page");
      await change(page);
      const line = sheet(page, name).locator(selector);
      await line.evaluate((node) => ((window as unknown as { line: Element }).line = node));
      const where = () =>
        sheet(page, name).evaluate((node, within) => {
          const line = node.querySelector(within)!;
          const under = node.querySelector(":scope > .sheet-meta");
          return {
            same: line === (window as unknown as { line: Element }).line,
            lines: node.querySelectorAll(within).length,
            text: line.textContent,
            parent: line.parentElement!.classList.contains("page-bar") ? "bar" : line.parentElement === node ? "sheet" : "elsewhere",
            before: line.previousElementSibling?.className.split(" ")[0] ?? null,
            after: line.nextElementSibling?.className.split(" ")[0] ?? null,
            role: line.getAttribute("role"),
            under: under === null ? null : getComputedStyle(under).display,
          };
        }, selector);
      const inTheBar = { same: true, lines: 1, text: said, parent: "bar", before: "sheet-title", after: "sheet-btn", role, under: meta[0] };
      const overTheButtons = { same: true, lines: 1, text: said, parent: "sheet", before: expect.any(String), after: "sheet-actions", role, under: meta[1] };
      const asAPage = onThePage === "in its bar" ? inTheBar : overTheButtons;
      expect(await where()).toEqual(asAPage);
      await page.setViewportSize({ width: 1280, height: 800 });
      await expect(page.locator(".window")).toHaveAttribute("data-layout", "desktop");
      expect(await placementOf(page, name)).toBe("dialog");
      expect(await where()).toEqual(overTheButtons);
      await expect(line).toBeInViewport();
      await page.setViewportSize(PHONE);
      await expect(page.locator(".window")).toHaveAttribute("data-layout", "phone");
      expect(await placementOf(page, name)).toBe("page");
      expect(await where()).toEqual(asAPage);
    });
  }

  test("keeps New Game's open section and what is set in it as the phone is turned, and its scroll moves to the fields", async ({ page }) => {
    await page.goto("/");
    await page.locator('[data-menu-page="new-game"]').tap();
    const game = sheet(page, "new-game");
    await unfold(game, "more");
    await game.locator('input[name="opponents"]').fill("5");
    await game.locator('input[name="botName0"]').fill("Alexandru-Constantin");
    // What scrolls: the whole page under its bar, or the fields between a dialog's title and its buttons.
    const scrolls = () => game.evaluate((node) => [node, node.querySelector(".ng-body")!].map((each) => each.scrollHeight > each.clientHeight && getComputedStyle(each).overflowY !== "visible"));
    const kept = async () => {
      await expect(game.locator('[data-fold="more"]')).toHaveAttribute("aria-expanded", "true");
      await expect(game.locator(".ng-opponent")).toHaveCount(5);
      await expect(game.locator('input[name="botName0"]')).toHaveValue("Alexandru-Constantin");
      await expect(game.locator('[data-action="deal"]')).toBeInViewport({ ratio: 0.99 });
    };
    expect(await scrolls()).toEqual([true, false]);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "desktop");
    await kept();
    expect(await scrolls()).toEqual([false, true]);
    await page.setViewportSize(PHONE);
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "phone");
    await kept();
    expect(await scrolls()).toEqual([true, false]);
  });
});

test.describe("leaving an online table under a finger at 832 by 384", () => {
  test.use({ viewport: PHONE, ...touch });

  const WARNING = "The game goes on without you: a computer player takes your seat.";

  async function playing(page: Page): Promise<void> {
    await createTable(page, "Alice", { seats: 2, others: ["computer"], speed: "fastest" });
    await sheet(page, "lobby").locator('[data-action="start"]').click();
    await expect(page.locator(".stage .seat:not([hidden])")).toHaveCount(2);
  }

  test("is asked about first: the row opens the offer to leave, Stay and Esc go back to the list, and the table is joined until Leave table", async ({ page }) => {
    await playing(page);
    const status = page.locator("body");
    await page.locator('.stage [data-button="menu"]').tap();
    await opens(page, "menu", "bottom");
    await sheet(page, "menu").locator('[data-menu-item="leave"]').tap();
    await opens(page, "leave", "bottom");
    await expect(sheet(page, "leave").locator(".sheet-meta")).toHaveText(WARNING);
    await expect(status).toHaveAttribute("data-status", "at a table");
    // Stay goes back to the list, and so does Esc.
    await sheet(page, "leave").locator('[data-action="stay"]').tap();
    await opens(page, "menu", "bottom");
    await expect(status).toHaveAttribute("data-status", "at a table");
    await sheet(page, "menu").locator('[data-menu-item="leave"]').tap();
    await opens(page, "leave", "bottom");
    await page.keyboard.press("Escape");
    await opens(page, "menu", "bottom");
    await expect(status).toHaveAttribute("data-status", "at a table");
    // Only Leave table leaves.
    await sheet(page, "menu").locator('[data-menu-item="leave"]').tap();
    await opens(page, "leave", "bottom");
    await sheet(page, "leave").locator('[data-action="leave"]').tap();
    await expect(status).toHaveAttribute("data-status", "at no table");
  });

  test("is asked about first too by a New Game's Deal over the table: the offer to leave, not the list, and Stay goes back to New Game", async ({ page }) => {
    await playing(page);
    await page.keyboard.press("Alt+N");
    await opens(page, "new-game", "page");
    await sheet(page, "new-game").locator('.page-bar [data-action="deal"]').tap();
    await opens(page, "leave", "bottom");
    await expect(sheet(page, "leave").locator(".sheet-meta")).toHaveText(WARNING);
    await expect(page.locator(".menu-sheet:not([hidden])")).toHaveCount(0);
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await sheet(page, "leave").locator('[data-action="stay"]').tap();
    await opens(page, "new-game", "page");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    // Leaving for the new game makes it.
    await sheet(page, "new-game").locator('.page-bar [data-action="deal"]').tap();
    await opens(page, "leave", "bottom");
    await sheet(page, "leave").locator('[data-action="leave"]').tap();
    // The new game is dealt: a solo table, in which the bid is asked for and nothing is up over it.
    await bids(page).first().waitFor();
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await noSheet(page);
  });

  test("is not asked about in a solo game, whose Main menu row leaves at once", async ({ page }) => {
    await page.goto("/?solo=3&seed=7&speed=4&wait=1");
    await bids(page).first().waitFor();
    await page.locator('.stage [data-button="menu"]').tap();
    await opens(page, "menu", "bottom");
    await sheet(page, "menu").locator('[data-menu-item="leave"]').tap();
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
  });
});

test.describe("a whole solo game under a finger at 832 by 384", () => {
  test.use({ viewport: PHONE, ...touch });

  test("is played to the results, with the round's end and the results as bottom sheets that the history goes back to", async ({ page }) => {
    test.setTimeout(280_000);
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.goto("/?solo=2&seed=7&speed=4&wait=1");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    expect(await layoutOf(page)).toBe("phone");
    await bids(page).first().waitFor();

    await playToTheResults([page], 260_000, async (on) => {
      await opens(on, "round", "bottom");
      await historyAndBack(on, "round");
    });
    await opens(page, "game-over", "bottom");
    await expect(sheet(page, "game-over").locator(".sheet-title")).toHaveText("Final results");
    await historyAndBack(page, "game-over");
    await raceAndBack(page);
    await sheet(page, "game-over").locator('[data-action="main-menu"]').tap();
    await expect(page.locator(".menu-page")).toBeVisible();
    expect(problems).toEqual([]);
  });
});

// A phone's context, with a page that plays at the speed the tests do.
async function phone(browser: Browser): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport: PHONE, ...touch });
  await context.addInitScript(() => window.localStorage.setItem("whist.pace", "off"));
  return { context, page: await context.newPage() };
}

test.describe("a whole online game under a finger at 832 by 384", () => {
  test("is made on the Play online and Create a table pages, joined by its link, started from the lobby page and played to the results by two phones", async ({ browser }) => {
    test.setTimeout(290_000);
    const alice = await phone(browser);
    const bob = await phone(browser);
    const problems: string[] = [];
    for (const each of [alice, bob]) {
      each.page.on("pageerror", (error) => problems.push(error.message));
    }
    const page = alice.page;
    await page.goto("/");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
    await page.locator('[data-menu-page="online"]').tap();
    await opens(page, "online", "page");
    await sheet(page, "online").locator('input[name="profileName"]').fill("Alice");
    await sheet(page, "online").locator('[data-action="create"]').tap();
    await opens(page, "create-table", "page");
    const create = sheet(page, "create-table");
    await create.locator('input[name="seats"]').fill("2");
    await create.locator('select[name="seatKind0"]').selectOption("open");
    await create.locator('input[name="waitEachRound"]').check();
    await create.locator('.sliders input[type="range"]').first().focus();
    await page.keyboard.press("End");
    await create.locator('.page-bar [data-action="create"]').tap();
    await opens(page, "lobby", "page");
    const code = /Table ([A-Z0-9]{6})/.exec((await sheet(page, "lobby").locator(".sheet-title").textContent()) ?? "")?.[1];
    expect(code).toBeDefined();
    await expect(sheet(page, "lobby").locator('.page-bar [data-action="start"]')).toBeDisabled();
    // The host's bar says why, and the line under the title is left out of the page.
    await expect(sheet(page, "lobby").locator(".page-bar > .lobby-note")).toHaveText("One seat is still open: ask someone to join, or fill it with a computer player.");
    await expect(sheet(page, "lobby").locator(":scope > .sheet-meta")).toBeHidden();

    // Bob comes by the link, to the Play online page with the code in it, and joins.
    await bob.page.goto(`/t/${code}`);
    await opens(bob.page, "online", "page");
    await expect(sheet(bob.page, "online").locator('input[name="tableCode"]')).toHaveValue(code!);
    await sheet(bob.page, "online").locator('input[name="profileName"]').fill("Bob");
    await sheet(bob.page, "online").locator('.page-bar [data-action="join"]').tap();
    await opens(bob.page, "lobby", "page");
    // A guest has no Start and nothing in the bar, and the line under the title says the host starts the game.
    const guest = sheet(bob.page, "lobby");
    await expect(guest.locator(":scope > .sheet-meta")).toHaveText("Waiting for the host to start the game.");
    await expect(guest.locator(":scope > .sheet-meta")).toBeVisible();
    await expect(guest.locator('.page-bar [data-action="start"]')).toBeHidden();
    await expect(guest.locator(".page-bar > .lobby-note")).toHaveText("");
    expect(await guest.locator(".page-bar > .lobby-note").evaluate((node) => [(node as HTMLElement).offsetWidth, (node as HTMLElement).offsetHeight])).toEqual([0, 0]);
    // With every seat taken the host's line is empty too, and the line under the title is still left out.
    await expect(sheet(page, "lobby").locator(".page-bar > .lobby-note")).toHaveText("");
    await expect(sheet(page, "lobby").locator(":scope > .sheet-meta")).toBeHidden();

    await sheet(page, "lobby").locator('.page-bar [data-action="start"]:not(:disabled)').tap();
    for (const each of [alice, bob]) {
      await expect(each.page.locator("body")).toHaveAttribute("data-status", "at a table");
      expect(await layoutOf(each.page)).toBe("phone");
      await expect(each.page.locator(".stage .seat:not([hidden])")).toHaveCount(2);
    }
    // The menu at an online table is the same list, which does not hold the game.
    await bob.page.locator('.stage [data-button="menu"]').tap();
    await opens(bob.page, "menu", "bottom");
    await expect(sheet(bob.page, "menu").locator(".sheet-title")).toHaveText("Menu");
    await expect(sheet(bob.page, "menu").locator('[data-menu-item="leave"]')).toContainText("Leave table");
    await sheet(bob.page, "menu").locator('[data-action="stay"]').tap();
    await noSheet(bob.page);

    await playToTheResults([alice.page, bob.page], 270_000, async (on) => {
      await opens(on, "round", "bottom");
      await historyAndBack(on, "round");
    });
    await opens(alice.page, "game-over", "bottom");
    await expect(sheet(alice.page, "game-over").locator(".sheet-title")).toHaveText("Final results");
    await historyAndBack(alice.page, "game-over");
    await raceAndBack(alice.page);
    await expect(sheet(alice.page, "game-over").getByRole("button", { name: "Leave table" })).toBeVisible();
    expect(problems).toEqual([]);
    await alice.context.close();
    await bob.context.close();
  });
});

// Full screen, which a headless browser cannot be put in the way a phone is: the page's request for it is observed by
// a stand-in for requestFullscreen and for the orientation lock, and a page in full screen is shown to it by a stand-in
// for what it asks the document, with the window made larger as a phone's is.
const STUBS = () => {
  const seen = { fullscreen: 0, exit: 0, lock: [] as string[], refuse: false };
  Object.assign(window, { __seen: seen, __fullscreenElement: null });
  Object.defineProperty(document, "fullscreenEnabled", { value: true, configurable: true });
  Object.defineProperty(document, "fullscreenElement", { get: () => (window as unknown as { __fullscreenElement: Element | null }).__fullscreenElement, configurable: true });
  document.exitFullscreen = () => {
    seen.exit += 1;
    return Promise.resolve();
  };
  Element.prototype.requestFullscreen = function () {
    seen.fullscreen += 1;
    return seen.refuse ? Promise.reject(new Error("refused")) : Promise.resolve();
  };
  Object.defineProperty(screen, "orientation", {
    value: {
      lock: (orientation: string) => {
        seen.lock.push(orientation);
        return seen.refuse ? Promise.reject(new Error("refused")) : Promise.resolve();
      },
      unlock: () => undefined,
    },
    configurable: true,
  });
};

type Seen = { fullscreen: number; exit: number; lock: string[]; refuse: boolean };
const seenOf = (page: Page) => page.evaluate(() => (window as unknown as { __seen: Seen }).__seen);
const fullscreenIs = (page: Page, on: boolean) =>
  page.evaluate((now) => {
    (window as unknown as { __fullscreenElement: Element | null }).__fullscreenElement = now ? document.documentElement : null;
    document.dispatchEvent(new Event("fullscreenchange"));
  }, on);

test.describe("full screen", () => {
  test.use({ viewport: { width: 754, height: 247 }, ...touch });

  const control = (page: Page) => page.locator(".stage .phone-control");

  test("is asked for by the control at a table drawn small, and then the phone is asked to be held sideways", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.addInitScript(STUBS);
    await page.goto("/?solo=3&seed=7&speed=4&wait=1");
    await bids(page).first().waitFor();
    await expect(control(page)).toBeVisible();
    await expect(control(page)).toHaveAttribute("data-control", "fullscreen");
    await expect(control(page)).toHaveAccessibleName("Full screen");
    expect(await seenOf(page)).toEqual({ fullscreen: 0, exit: 0, lock: [], refuse: false });
    await control(page).tap();
    expect(await seenOf(page)).toEqual({ fullscreen: 1, exit: 0, lock: ["landscape"], refuse: false });
    // The control is up until the web app is in full screen, which the browser says.
    await expect(control(page)).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("is a request the browser may refuse, which the web app ignores", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
    await page.addInitScript(STUBS);
    await page.goto("/?solo=3&seed=7&speed=4&wait=1");
    await bids(page).first().waitFor();
    await page.evaluate(() => ((window as unknown as { __seen: Seen }).__seen.refuse = true));
    await control(page).tap();
    await expect.poll(async () => (await seenOf(page)).fullscreen).toBe(1);
    // A refused request leaves the web app as it was, and the lock asked for after it is refused too.
    expect((await seenOf(page)).lock).toEqual(["landscape"]);
    await expect(control(page)).toBeVisible();
    await expect(page.locator(".stage .seat:not([hidden])")).toHaveCount(3);
    expect(problems).toEqual([]);
  });

  test("entering and leaving it redraws the table for the window it then has, and hides and shows the control", async ({ page }) => {
    await page.addInitScript(STUBS);
    await page.goto("/?solo=3&seed=7&speed=4&wait=1");
    await bids(page).first().waitFor();
    const scale = () => page.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".stage")!).getPropertyValue("--scale")));
    const plate = async () => (await page.locator(".stage .seat.mine").boundingBox())!;
    expect(await scale()).toBeCloseTo(247 / 360, 2);
    await expect(control(page)).toBeVisible();
    const small = await plate();

    // In full screen the window is the screen, which is larger, and the browser says so.
    await fullscreenIs(page, true);
    await page.setViewportSize({ width: 915, height: 412 });
    await expect(control(page)).toBeHidden();
    // Each is polled: the window's size reaches the table a moment after the browser's say-so does.
    await expect.poll(scale).toBeGreaterThan(1);
    // The table is drawn again for the larger window, not stretched: its plate has moved with the window's middle.
    await expect.poll(async () => Math.abs((await plate()).x - small.x)).toBeGreaterThan(1);
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "phone");
    await expect(page.locator(".stage .seat:not([hidden])")).toHaveCount(3);

    // And out of it, the table is drawn small again with the control.
    await fullscreenIs(page, false);
    await page.setViewportSize({ width: 754, height: 247 });
    await expect(control(page)).toBeVisible();
    await expect.poll(scale).toBeCloseTo(247 / 360, 2);
    await expect.poll(async () => Math.abs((await plate()).x - small.x)).toBeLessThan(1);

    // The browser saying so is enough to hide it, without the window changing size.
    await fullscreenIs(page, true);
    await expect(control(page)).toBeHidden();
    await fullscreenIs(page, false);
    await expect(control(page)).toBeVisible();
  });

  test("is not offered to the web app from the home screen, is a mouse's too where the table is drawn small, and a browser with none is offered a bigger table", async ({ page, browser }) => {
    // From the home screen.
    await page.addInitScript(STUBS);
    await page.addInitScript(() => {
      const ask = window.matchMedia.bind(window);
      window.matchMedia = (query: string) => {
        const real = ask(query);
        return /display-mode: (standalone|fullscreen)/.test(query) ? ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined } as unknown as MediaQueryList) : real;
      };
    });
    await page.goto("/?solo=3&seed=7&speed=4&wait=1");
    await bids(page).first().waitFor();
    await expect(control(page)).toBeHidden();

    // A mouse has the phone's table in a window this small too, with the control, which does not ask the screen to turn.
    const mouse = await browser.newContext({ viewport: { width: 754, height: 247 }, hasTouch: false, isMobile: false });
    const there = await mouse.newPage();
    await there.addInitScript(STUBS);
    await there.addInitScript(() => window.localStorage.setItem("whist.pace", "off"));
    await there.goto("/?solo=3&seed=7&speed=4&wait=1");
    await expect(there.locator(".window")).toHaveAttribute("data-layout", "phone");
    await expect(there.locator(".stage .phone-control")).toBeVisible();
    await there.locator(".stage .phone-control").click();
    expect(await seenOf(there)).toEqual({ fullscreen: 1, exit: 0, lock: [], refuse: false });
    await mouse.close();

    // A browser with no full screen is offered a bigger table on a touch screen.
    const bare = await browser.newContext({ viewport: { width: 754, height: 247 }, ...touch });
    const none = await bare.newPage();
    await none.addInitScript(() => {
      window.localStorage.setItem("whist.pace", "off");
      Object.defineProperty(document, "fullscreenEnabled", { value: false, configurable: true });
    });
    await none.goto("/?solo=3&seed=7&speed=4&wait=1");
    await expect(none.locator(".stage .phone-control")).toHaveAttribute("data-control", "bigger");
    await expect(none.locator(".stage .phone-control")).toHaveAccessibleName("Bigger table");
    await expect(none.locator("#bigger-table")).toBeHidden();
    await bare.close();
  });

  test("is offered on the upright hint, the too-small page, the main menu and the menu list", async ({ page }) => {
    await page.addInitScript(STUBS);
    await page.goto("/");
    await expect(page.locator('.menu-page [data-action="fullscreen"]')).toBeVisible();
    await page.locator('.menu-page [data-action="fullscreen"]').tap();
    expect((await seenOf(page)).fullscreen).toBe(1);

    // The menu list at a window that draws the table at its size or larger.
    await page.setViewportSize(PHONE);
    await page.goto("/?solo=3&seed=7&speed=4&wait=1");
    await bids(page).first().waitFor();
    await page.locator('.stage [data-button="menu"]').tap();
    await expect(sheet(page, "menu").locator('[data-action="fullscreen"]')).toBeVisible();
    await sheet(page, "menu").locator('[data-action="fullscreen"]').tap();
    expect((await seenOf(page)).fullscreen).toBe(1);
    await page.keyboard.press("Escape");

    // The hint on a phone held upright, and the page for a window below the floor.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('.rotate-hint [data-action="fullscreen"]')).toBeVisible();
    await page.setViewportSize({ width: 380, height: 213 });
    await expect(page.locator('.too-small [data-action="fullscreen"]')).toBeVisible();
  });
});

// A phone with no full screen, as an iPhone's browser has none: the control offers a bigger table, and its panel says how to
// get it. The panel closes by its X, by Esc, by a touch anywhere else, which does nothing else, and by the control.
test.describe("a bigger table", () => {
  test.use({ viewport: { width: 754, height: 247 }, ...touch });

  const control = (page: Page) => page.locator(".stage .phone-control");
  const panel = (page: Page) => page.locator("#bigger-table");

  test("is offered by the control, says how to get it, and closes each way without anything else happening", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(document, "fullscreenEnabled", { value: false, configurable: true }));
    await page.goto("/?solo=3&seed=7&speed=4&wait=1");
    await bids(page).first().waitFor();
    await expect(control(page)).toHaveAttribute("data-control", "bigger");
    await expect(control(page)).toHaveAttribute("aria-expanded", "false");
    const before = await questionOf(page);

    await control(page).tap();
    await expect(panel(page)).toBeVisible();
    await expect(control(page)).toHaveAttribute("aria-expanded", "true");
    await expect(panel(page).locator(".bigger-title")).toHaveText("A bigger table");
    await expect(panel(page)).toContainText("Tap Share, then Add to Home Screen, and open the game from there.");
    // The panel is inside the window, under the control.
    const box = (await panel(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(754);
    const over = (await control(page).boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(over.y + over.height);
    expect(box.y + box.height).toBeLessThanOrEqual(247);

    // Its X closes it.
    await panel(page).locator(".bigger-close").tap();
    await expect(panel(page)).toBeHidden();
    await expect(control(page)).toHaveAttribute("aria-expanded", "false");

    // So does Esc, and Esc does nothing else: no menu list is raised.
    await control(page).tap();
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();
    await expect(page.locator(".sheet:not([hidden])")).toHaveCount(0);

    // And so does the control itself.
    await control(page).tap();
    await expect(panel(page)).toBeVisible();
    await control(page).tap();
    await expect(panel(page)).toBeHidden();

    // A touch anywhere else closes it and does nothing else: a bid under it is not made.
    await control(page).tap();
    await expect(panel(page)).toBeVisible();
    const bid = (await bids(page).first().boundingBox())!;
    await page.touchscreen.tap(bid.x + bid.width / 2, bid.y + bid.height / 2);
    await expect(panel(page)).toBeHidden();
    expect(await questionOf(page)).toBe(before);
    await expect(bids(page).first()).toBeVisible();
  });
});

test.describe("leaving full screen", () => {
  test.use({ viewport: PHONE, ...touch });

  test("is the main menu's button and the menu list's row while the page is in full screen, which then say so and leave it", async ({ page }) => {
    await page.addInitScript(STUBS);
    await page.goto("/");
    const foot = page.locator('.menu-page [data-action="fullscreen"]');
    await expect(foot).toHaveText("Full screen");
    await fullscreenIs(page, true);
    await expect(foot).toBeVisible();
    await expect(foot).toHaveText("Exit full screen");
    await foot.tap();
    expect(await seenOf(page)).toMatchObject({ fullscreen: 0, exit: 1 });
    // Out of it, the button asks for it again.
    await fullscreenIs(page, false);
    await expect(foot).toHaveText("Full screen");
    await foot.tap();
    expect(await seenOf(page)).toMatchObject({ fullscreen: 1, exit: 1 });

    await page.goto("/?solo=3&seed=7&speed=4&wait=1");
    await bids(page).first().waitFor();
    await fullscreenIs(page, true);
    await page.locator('.stage [data-button="menu"]').tap();
    const row = sheet(page, "menu").locator('[data-action="fullscreen"]');
    await expect(row).toHaveText("Exit full screen");
    await row.tap();
    expect(await seenOf(page)).toMatchObject({ fullscreen: 0, exit: 1 });
  });

  test("is left from a page that a browser calls display-mode fullscreen while the page is in full screen through the browser", async ({ page }) => {
    await page.addInitScript(STUBS);
    await page.addInitScript(() => {
      const ask = window.matchMedia.bind(window);
      window.matchMedia = (query: string) =>
        /display-mode: fullscreen/.test(query) ? ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined } as unknown as MediaQueryList) : ask(query);
    });
    await page.goto("/");
    const foot = page.locator('.menu-page [data-action="fullscreen"]');
    // Not in full screen, a page the browser calls fullscreen is one from the home screen, which has none to enter.
    await expect(foot).toBeHidden();
    await fullscreenIs(page, true);
    await expect(foot).toBeVisible();
    await expect(foot).toHaveText("Exit full screen");
    await foot.tap();
    expect(await seenOf(page)).toMatchObject({ fullscreen: 0, exit: 1 });
  });

  test("is not offered by the buttons that only enter it: the hint and the notice of a window that is too small", async ({ page }) => {
    await page.addInitScript(STUBS);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.locator('.rotate-hint [data-action="fullscreen"]')).toBeVisible();
    await fullscreenIs(page, true);
    await expect(page.locator('.rotate-hint [data-action="fullscreen"]')).toBeHidden();
    await page.setViewportSize({ width: 380, height: 213 });
    await expect(page.locator('.too-small [data-action="fullscreen"]')).toBeHidden();
  });
});

// A mouse's Full screen button, in the menu bar of a window just under the desktop's least size. A press asks for full
// screen and nothing else: only a phone is asked to be held sideways.
test.describe("a mouse's Full screen button", () => {
  const mouse = { hasTouch: false, isMobile: false } as const;
  const button = (page: Page) => page.locator('.menu-band [data-action="fullscreen"]');

  test.describe("in a window just under the desktop's least", () => {
    test.use({ viewport: { width: 1280, height: 720 }, ...mouse });

    test("asks for full screen without asking the screen to turn, goes while the web app is in it, and comes back when it is left", async ({ page }) => {
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      await page.addInitScript(STUBS);
      await page.goto("/");
      await expect(button(page)).toBeVisible();
      await expect(button(page)).toHaveText("Full screen");
      await button(page).click();
      expect(await seenOf(page)).toEqual({ fullscreen: 1, exit: 0, lock: [], refuse: false });
      // The bar says nothing till the browser does.
      await expect(button(page)).toBeVisible();
      await fullscreenIs(page, true);
      await expect(button(page)).toBeHidden();
      await fullscreenIs(page, false);
      await expect(button(page)).toBeVisible();

      // At a table too, where it stays through the game.
      await page.goto("/?solo=3&seed=7&speed=4&wait=1");
      await bids(page).first().waitFor();
      await expect(button(page)).toBeVisible();
      await fullscreenIs(page, true);
      await expect(button(page)).toBeHidden();
      expect(problems).toEqual([]);
    });

    test("is a request the browser may refuse, which the web app ignores", async ({ page }) => {
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
      await page.addInitScript(STUBS);
      await page.goto("/");
      await page.evaluate(() => ((window as unknown as { __seen: Seen }).__seen.refuse = true));
      await button(page).click();
      await expect.poll(async () => (await seenOf(page)).fullscreen).toBe(1);
      await expect(button(page)).toBeVisible();
      expect(problems).toEqual([]);
    });

    test("goes with F11, which the browser calls display-mode fullscreen with no element in full screen, and comes back with it", async ({ page }) => {
      await page.addInitScript(STUBS);
      await page.addInitScript(() => {
        const ask = window.matchMedia.bind(window);
        const listeners: (() => void)[] = [];
        Object.assign(window, { __f11: false, __f11change: () => listeners.forEach((listener) => listener()) });
        window.matchMedia = (query: string) =>
          /display-mode: fullscreen/.test(query)
            ? ({
                get matches() {
                  return (window as unknown as { __f11: boolean }).__f11;
                },
                media: query,
                addEventListener: (_: string, listener: () => void) => listeners.push(listener),
                removeEventListener: () => undefined,
              } as unknown as MediaQueryList)
            : ask(query);
      });
      await page.goto("/");
      await expect(button(page)).toBeVisible();
      await page.evaluate(() => {
        (window as unknown as { __f11: boolean }).__f11 = true;
        (window as unknown as { __f11change: () => void }).__f11change();
      });
      await expect(button(page)).toBeHidden();
      await page.evaluate(() => {
        (window as unknown as { __f11: boolean }).__f11 = false;
        (window as unknown as { __f11change: () => void }).__f11change();
      });
      await expect(button(page)).toBeVisible();
    });

    test("is a button of the bar like the others to the keyboard, after Rules and before Exit", async ({ page }) => {
      await page.addInitScript(STUBS);
      // At a table, where Exit is live: a greyed item is skipped.
      await page.goto("/?solo=3&seed=7&speed=4&wait=1");
      await bids(page).first().waitFor();
      await page.locator('.menu-band [data-menu="rules"]').focus();
      await page.keyboard.press("Tab");
      await expect(button(page)).toBeFocused();
      await page.keyboard.press("Enter");
      expect((await seenOf(page)).fullscreen).toBe(1);
      await page.keyboard.press("Tab");
      await expect(page.locator('.menu-band [data-menu="exit"]')).toBeFocused();
    });

    test("is not offered to the web app opened from the home screen, nor by a browser with no full screen", async ({ page, browser }) => {
      await page.addInitScript(STUBS);
      await page.addInitScript(() => {
        const ask = window.matchMedia.bind(window);
        window.matchMedia = (query: string) =>
          /display-mode: (standalone|fullscreen)/.test(query) ? ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined } as unknown as MediaQueryList) : ask(query);
      });
      await page.goto("/");
      await expect(page.locator(".menu-band")).toBeVisible();
      await expect(button(page)).toBeHidden();

      const none = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...mouse });
      const bare = await none.newPage();
      await bare.addInitScript(() => Object.defineProperty(document, "fullscreenEnabled", { value: false, configurable: true }));
      await bare.goto(new URL("/", page.url()).href);
      await expect(bare.locator(".menu-band")).toBeVisible();
      await expect(button(bare)).toBeHidden();
      await none.close();
    });
  });

  test.describe("across the lines", () => {
    test.use({ viewport: { width: 1920, height: 1080 }, ...mouse });

    test("comes and goes as the window is dragged through them, and is not there at the desktop's least, or under 0.85 of it", async ({ page }) => {
      await page.addInitScript(STUBS);
      await page.goto("/");
      await expect(page.locator(".menu-band")).toBeVisible();
      await expect(button(page)).toBeHidden();
      for (const [width, height, shown] of [
        [1366, 686, false],
        [1366, 685, true],
        [1162, 584, true],
        [1161, 584, false],
        [1024, 600, false],
        [1280, 720, true],
        [1920, 1080, false],
      ] as const) {
        await page.setViewportSize({ width, height });
        if (shown) {
          await expect(button(page), `${width} by ${height}`).toBeVisible();
        } else {
          await expect(button(page), `${width} by ${height}`).toBeHidden();
        }
      }
    });
  });

  test.describe("under a finger", () => {
    test.use({ viewport: { width: 1366, height: 1024 }, ...touch });

    test("is not in the menu bar", async ({ page }) => {
      await page.addInitScript(STUBS);
      await page.goto("/");
      await expect(page.locator(".menu-band")).toBeVisible();
      await expect(button(page)).toBeHidden();
      await page.goto("/?solo=3&seed=7&speed=4&wait=1");
      await bids(page).first().waitFor();
      await expect(button(page)).toBeHidden();
    });
  });
});

test.describe("the web app manifest", () => {
  test("is served by the game server as JSON, with icons that are PNG files of the sizes it says, linked from the page and allowed by its policy", async ({ page, request }) => {
    const violations: string[] = [];
    await page.addInitScript(() => document.addEventListener("securitypolicyviolation", (event) => ((window as unknown as { __blocked: string[] }).__blocked = [...((window as unknown as { __blocked?: string[] }).__blocked ?? []), event.blockedURI])));
    await page.goto("/");
    const links = await page.evaluate(() => ({
      manifest: document.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.href ?? null,
      apple: document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]')?.href ?? null,
      theme: document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content ?? null,
    }));
    expect(links.manifest).toMatch(/\/manifest\.json$/);
    const response = await request.get(links.manifest!);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toMatch(/^application\/(manifest\+)?json/);
    const manifest = await response.json();
    expect(manifest).toMatchObject({ name: "Romanian Whist", display: "fullscreen", orientation: "landscape", start_url: "/", scope: "/" });
    expect(links.theme).toBe(manifest.theme_color);
    for (const icon of [...manifest.icons, { src: new URL(links.apple!).pathname, sizes: "180x180", type: "image/png" }]) {
      const file = await request.get(icon.src);
      expect(file.status(), icon.src).toBe(200);
      expect(file.headers()["content-type"], icon.src).toBe(icon.type);
      const bytes = await file.body();
      expect(bytes.subarray(1, 4).toString(), icon.src).toBe("PNG");
      expect(`${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`, icon.src).toBe(icon.sizes);
    }
    // The page's own fetches of them are allowed by its policy: nothing is blocked.
    await page.evaluate(async (urls) => {
      for (const url of urls) {
        const image = new Image();
        image.src = url;
        await image.decode();
      }
    }, [new URL(links.apple!).pathname, ...manifest.icons.map((icon: { src: string }) => icon.src)]);
    await page.evaluate(async (url) => (await fetch(url)).json(), links.manifest!);
    violations.push(...((await page.evaluate(() => (window as unknown as { __blocked?: string[] }).__blocked)) ?? []));
    expect(violations).toEqual([]);
  });
});

test.describe("a mouse at 844 by 390", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: false, isMobile: false });

  test("has the phone's table and its sheets, which the corner buttons, the shortcuts and Esc raise, with no menu bar", async ({ page }) => {
    await page.goto("/?solo=3&seed=7&speed=4&wait=1");
    await bids(page).first().waitFor();
    expect(await layoutOf(page)).toBe("phone");
    await expect(page.locator(".menu-band")).toBeHidden();
    await page.keyboard.press("Alt+S");
    await opens(page, "settings", "bottom");
    await sheet(page, "settings").locator('[data-action="done"]').click();
    await page.keyboard.press("Alt+R");
    await opens(page, "rules", "page");
    await sheet(page, "rules").locator(".page-back").click();
    await page.locator('[data-button="history"]').click();
    await opens(page, "history", "page");
    await sheet(page, "history").locator(".page-back").click();
    await page.keyboard.press("Escape");
    await opens(page, "menu", "bottom");
    await expect(sheet(page, "pause")).toHaveCount(0);
  });
});
