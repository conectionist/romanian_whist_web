import { expect, test, type Page } from "@playwright/test";
import { createTable, sheet } from "./online";
import { NOTICE, questionOf, readNotice, tapCard, taken, unfold } from "./support";

// The compact table, played by touch at a tablet's window held sideways: it has no menu bar, three buttons at its corner
// in place of one, and a menu that is a list in a dialog.
const touch = { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } as const;
const TABLET = { width: 1180, height: 820 } as const;

test.use({ viewport: TABLET, ...touch });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("whist.pace", "off"));
});

const view = (page: Page) => page.locator(".view");
const bids = (page: Page) => page.locator(".bidstrip:not([hidden]) .opt:not(:disabled):not([hidden])");
const playable = (page: Page) => page.locator(".hand .hcard.playable");
const noSheet = (page: Page) => expect(page.locator(".sheet:not([hidden])")).toHaveCount(0);
const placement = (page: Page, name: string) => sheet(page, name).getAttribute("data-placement");

// The three buttons and the menu bar's absence are what make the table compact.
async function expectCompact(page: Page): Promise<void> {
  await expect(page.locator(".window")).toHaveAttribute("data-compact", "");
  await expect(view(page)).toHaveAttribute("data-fit", "compact");
  await expect(page.locator(".menu-band")).toBeHidden();
  await expect(page.locator(".corner-buttons .btn")).toHaveCount(3);
  for (const name of ["menu", "history", "last-trick"]) {
    await expect(page.locator(`.corner-buttons [data-button="${name}"]`)).toBeVisible();
  }
}

// Answers what the table asks, by touch: a bid is one tap and a card is two, the first picking it.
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
  const card = page.locator(`.hand .hcard.playable[data-slot="${slot}"]`);
  const question = await questionOf(page);
  try {
    for (let tries = 0; tries < 20; tries++) {
      await tapCard(page, card, 3000);
      if (await card.evaluate((node) => node.classList.contains("selected"), undefined, { timeout: 3000 })) {
        await tapCard(page, card, 3000);
        await taken(page, question);
        return true;
      }
      await page.waitForTimeout(50);
    }
  } catch {
    return false;
  }
  return false;
}

// Plays what is asked and goes on at every round's end, until the results are up.
async function playToTheResults(pages: Page[], limit: number): Promise<void> {
  const until = Date.now() + limit;
  while (Date.now() < until) {
    if ((await sheet(pages[0], "game-over").count()) > 0) {
      return;
    }
    let moved = false;
    for (const page of pages) {
      const next = sheet(page, "round").locator('[data-action="continue"]:not(:disabled)');
      if ((await next.count()) > 0) {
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

// The menu button's list and each of its rows, which open their sheets as dialogs and come back to the list: nothing but
// the list's own Resume or Stay goes on to the table.
async function menuRows(page: Page, kind: "solo" | "online"): Promise<void> {
  await page.locator('.corner-buttons [data-button="menu"]').tap();
  await expect(sheet(page, "menu")).toBeVisible();
  expect(await placement(page, "menu"), "the list is a dialog").toBe("dialog");
  await expect(sheet(page, "menu").locator(".sheet-title")).toHaveText(kind === "solo" ? "Paused" : "Menu");
  await expect(sheet(page, "menu").locator('[data-menu-item="leave"]')).toContainText(kind === "solo" ? "Main menu" : "Leave table");
  await expect(page.locator(".sheet:not([hidden])")).toHaveCount(1);
  for (const item of ["history", "last-trick", "settings", "rules"]) {
    await sheet(page, "menu").locator(`[data-menu-item="${item}"]`).tap();
    await expect(page.locator(".sheet:not([hidden])"), `${item} is the one sheet`).toHaveCount(1);
    await expect(sheet(page, "menu"), `${item} replaces the list`).toHaveCount(0);
    // Escape takes it back to where it was opened from.
    await page.keyboard.press("Escape");
    await expect(sheet(page, "menu"), `Escape from ${item}`).toBeVisible();
  }
  await sheet(page, "menu").locator(kind === "solo" ? '[data-action="resume"]' : '[data-action="stay"]').tap();
  await noSheet(page);
}

test.describe("a solo game at a tablet's window", () => {
  test("is played by touch from the main menu to the results, with the menu button's list and rows on the way", async ({ page }) => {
    test.setTimeout(300_000);
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.goto("/");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
    // No table: the window is compact all the same, with no bar, and the foot of the main menu has what the bar would.
    await expect(page.locator(".window")).toHaveAttribute("data-compact", "");
    await expect(page.locator(".menu-band")).toBeHidden();
    for (const which of ["new-game", "online", "settings", "rules"]) {
      await expect(page.locator(`[data-menu-page="${which}"]`)).toBeVisible();
    }
    await expect(page.locator('.menu-foot [data-action="fullscreen"]')).toBeVisible();
    await page.locator('[data-menu-page="settings"]').tap();
    await expect(sheet(page, "settings")).toBeVisible();
    expect(await placement(page, "settings"), "the settings are a dialog").toBe("dialog");
    await page.keyboard.press("Escape");
    await noSheet(page);

    await page.locator('[data-menu-page="new-game"]').tap();
    const game = sheet(page, "new-game");
    await expect(game).toBeVisible();
    expect(await placement(page, "new-game"), "New Game is a dialog").toBe("dialog");
    // Two players, at the fastest speed, so that the whole game can be played by touch.
    await unfold(game, "more", "technical");
    await game.locator('input[name="opponents"]').fill("1");
    await game.locator('.sliders input[type="range"]').first().focus();
    await page.keyboard.press("End");
    await game.getByRole("button", { name: "Deal" }).tap();
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await expectCompact(page);
    await expect(page.locator(".seat:not([hidden])")).toHaveCount(2);

    // Answers up to the first trick, then the menu: a round's end is gone on from, so that no sheet is over the table.
    for (let answers = 0; answers < 6; answers++) {
      for (let tries = 0; tries < 200 && !(await answerByTouch(page)); tries++) {
        const next = sheet(page, "round").locator('[data-action="continue"]:not(:disabled)');
        if ((await next.count()) > 0) {
          await next.tap();
        }
        await page.waitForTimeout(25);
      }
    }
    // The game waits for an answer, which it does only with no round's end up: nothing moves while the menus are tried.
    await expect(async () => {
      const next = sheet(page, "round").locator('[data-action="continue"]:not(:disabled)');
      if ((await next.count()) > 0) {
        await next.tap();
      }
      await expect(page.locator(".bidstrip:not([hidden]) .opt:not(:disabled), .hand .hcard.playable")).not.toHaveCount(0, { timeout: 1000 });
      await expect(page.locator(".sheet:not([hidden])")).toHaveCount(0, { timeout: 500 });
    }).toPass();
    await menuRows(page, "solo");
    // The buttons beside it open their sheets as dialogs, and close to the table.
    for (const [button, name] of [
      ["history", "history"],
      ["last-trick", "last-trick"],
    ] as const) {
      await page.locator(`.corner-buttons [data-button="${button}"]`).tap();
      await expect(sheet(page, name)).toBeVisible();
      expect(await placement(page, name), `${name} is a dialog`).toBe("dialog");
      await page.keyboard.press("Escape");
      await noSheet(page);
    }
    // Alt+N, S and R open their sheets from the table, which Escape closes; Escape on the table pauses.
    for (const [key, name] of [
      ["n", "new-game"],
      ["s", "settings"],
      ["r", "rules"],
    ] as const) {
      await page.keyboard.press(`Alt+${key}`);
      await expect(sheet(page, name), `Alt+${key}`).toBeVisible();
      expect(await placement(page, name), `${name} is a dialog`).toBe("dialog");
      await page.keyboard.press("Escape");
      await noSheet(page);
    }
    await page.keyboard.press("Escape");
    await expect(sheet(page, "menu")).toBeVisible();
    await sheet(page, "menu").locator('[data-action="resume"]').tap();
    await noSheet(page);

    await playToTheResults([page], 240_000);
    await expect(sheet(page, "game-over").locator(".sheet-title")).toHaveText("Final results");
    expect(await placement(page, "game-over"), "the results are a dialog").toBe("dialog");
    await sheet(page, "game-over").locator('[data-action="main-menu"]').tap();
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
    await expect(page.locator(".window")).toHaveAttribute("data-compact", "");
    expect(problems).toEqual([]);
  });

  test("keeps what a tab chose through a round and a resize, and a tap on an open panel puts it away", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/?solo=3&seed=7&speed=4");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await expectCompact(page);
    const tab = (edge: "left" | "right") => page.locator(`.edge[data-edge="${edge}"] .edge-tab`);
    const panel = (edge: "left" | "right") => page.locator(`.edge[data-edge="${edge}"] > .panel`);
    // The panels open where there is room for them, and the player puts each away or brings it back.
    for (const edge of ["left", "right"] as const) {
      const open = (await tab(edge).getAttribute("aria-expanded")) === "true";
      await tab(edge).tap();
      await expect(tab(edge)).toHaveAttribute("aria-expanded", open ? "false" : "true");
      if (open) {
        await expect(panel(edge)).toBeHidden();
      } else {
        await expect(panel(edge)).toBeVisible();
      }
    }
    // The trick panel is open now, or its tab was the one tapped last: tap it open if it is not.
    if ((await tab("left").getAttribute("aria-expanded")) !== "true") {
      await tab("left").tap();
    }
    await expect(panel("left")).toBeVisible();
    // A tap on the panel puts it away, and the tab says so.
    await panel("left").tap({ position: { x: 20, y: 20 } });
    await expect(tab("left")).toHaveAttribute("aria-expanded", "false");
    await expect(panel("left")).toBeHidden();

    // Through answers, a round's end and a resize, the choice holds.
    for (let answers = 0; answers < 12; answers++) {
      for (let tries = 0; tries < 200 && !(await answerByTouch(page)); tries++) {
        const next = sheet(page, "round").locator('[data-action="continue"]:not(:disabled)');
        if ((await next.count()) > 0) {
          await next.tap();
        }
        await page.waitForTimeout(25);
      }
    }
    await expect(tab("left")).toHaveAttribute("aria-expanded", "false");
    await page.setViewportSize({ width: 1024, height: 690 });
    await expect(view(page)).toHaveAttribute("data-fit", "compact");
    await page.waitForTimeout(400);
    await expect(tab("left")).toHaveAttribute("aria-expanded", "false");
    await page.setViewportSize(TABLET);
    await page.waitForTimeout(400);
    await expect(tab("left")).toHaveAttribute("aria-expanded", "false");
    await expect(panel("left")).toBeHidden();
  });

  test("turned upright and back in the middle of a game, goes from the compact table with no bar to the whole table with one, and back", async ({ page }) => {
    await page.goto("/?solo=4&seed=42&speed=4");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await expectCompact(page);
    for (let answers = 0; answers < 4; answers++) {
      for (let tries = 0; tries < 200 && !(await answerByTouch(page)); tries++) {
        await page.waitForTimeout(25);
      }
    }
    const roundNumber = async () => Number(/Round (\d+) of/.exec((await page.locator(".rp-round").textContent()) ?? "")?.[1]);
    const round = await roundNumber();
    await page.setViewportSize({ width: 820, height: 1180 });
    // Four players do not fit upright with the question, so the whole table stands there with its bar and a hint to turn.
    await expect(view(page)).toHaveAttribute("data-fit", "whole");
    await expect(page.locator(".menu-band")).toBeVisible();
    await expect(page.locator(".tablet-hint")).toBeVisible();
    await expect(page.locator(".window")).not.toHaveAttribute("data-compact", "");
    // The game is the one that was played, a round on at most.
    await expect.poll(roundNumber).toBeGreaterThanOrEqual(round);
    expect(await roundNumber()).toBeLessThanOrEqual(round + 1);
    // The game goes on from there, and a turn back is the compact table again, with the bar gone.
    for (let answers = 0; answers < 2; answers++) {
      for (let tries = 0; tries < 200 && !(await answerByTouch(page)); tries++) {
        await page.waitForTimeout(25);
      }
    }
    await page.setViewportSize(TABLET);
    await expectCompact(page);
    await expect(page.locator(".tablet-hint")).toBeHidden();
    await expect(page.locator(".menu-band")).toBeHidden();
    await expect(page.locator(".seat:not([hidden])")).toHaveCount(4);
  });
});

// A window where even the slim card would hide too much of your hand has your card as one row, which a finger goes through.
test.describe("your card as one row at a small tablet's window", () => {
  test.use({ viewport: { width: 960, height: 600 }, ...touch });

  test("passes a tap to the card under it, which picks the card, and the card is played by a second tap", async ({ page }) => {
    test.setTimeout(120_000);
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.goto("/?solo=4&seed=42&speed=4");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await expectCompact(page);
    await expect(page.locator('.seat[data-seat="0"]')).toHaveClass(/\brow\b/);

    // A point of a card that can be played, where your row lies over it: the row takes no touch, so the card does.
    const underRow = () =>
      page.evaluate(() => {
        const row = document.querySelector('.seat[data-seat="0"]')!.getBoundingClientRect();
        for (const card of Array.from(document.querySelectorAll<HTMLElement>(".hand .hcard.playable"))) {
          for (let x = row.left + 6; x < row.right - 6; x += 4) {
            for (let y = row.top + 4; y < row.bottom - 3; y += 4) {
              if (document.elementFromPoint(x, y)?.closest(".hcard") === card) {
                return { card: card.dataset.card!, x, y };
              }
            }
          }
        }
        return null;
      });

    let through = 0;
    for (let tries = 0; tries < 600 && through < 3; tries++) {
      const spot = await underRow();
      if (spot !== null) {
        const card = page.locator(`.hand .hcard[data-card="${spot.card}"]`);
        const question = await questionOf(page);
        await page.touchscreen.tap(spot.x, spot.y);
        await expect(card, `the tap under the row picks ${spot.card}`).toHaveClass(/\bselected\b/);
        await tapCard(page, card, 3000);
        await taken(page, question);
        through++;
      } else if (!(await answerByTouch(page))) {
        const next = sheet(page, "round").locator('[data-action="continue"]:not(:disabled)');
        if ((await next.count()) > 0) {
          await next.tap();
        }
        await page.waitForTimeout(25);
      }
    }
    expect(through, "cards picked and played through the row").toBe(3);
    expect(problems).toEqual([]);
  });
});

test.describe("an online game at a tablet's window", () => {
  test("has the menu button's list, which does not pause the game, and the way out of the table", async ({ page }) => {
    test.setTimeout(120_000);
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await createTable(page, "Alice", { seats: 3, others: ["computer", "computer"], speed: "fastest" });
    await sheet(page, "lobby").locator('[data-action="start"]').tap();
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await expectCompact(page);
    await expect(page.locator('.corner-buttons [data-button="menu"]')).toHaveAccessibleName("Menu");
    await menuRows(page, "online");
    // Escape is the same list, and Leave table asks first.
    await page.keyboard.press("Escape");
    await expect(sheet(page, "menu")).toBeVisible();
    await sheet(page, "menu").locator('[data-menu-item="leave"]').tap();
    await expect(sheet(page, "leave")).toBeVisible();
    expect(await placement(page, "leave"), "the offer to leave is a dialog").toBe("dialog");
    // Stay goes back to the list, which the table is joined from until Back to the table.
    await sheet(page, "leave").getByRole("button", { name: "Stay" }).tap();
    await expect(sheet(page, "menu")).toBeVisible();
    await sheet(page, "menu").locator('[data-action="stay"]').tap();
    await noSheet(page);
    expect(problems).toEqual([]);
  });
});

test.describe("the hint to turn an upright tablet", () => {
  test.use({ viewport: { width: 820, height: 1180 } });

  test("is put away by its X, and stays away after the web app is reloaded", async ({ page }) => {
    await page.goto("/?solo=4&seed=42&speed=4");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await expect(page.locator(".tablet-hint")).toBeVisible();
    await expect(page.locator(".tablet-hint")).toContainText("Turn your tablet sideways: the table needs the room.");
    const close = page.locator(".tablet-hint .hint-close");
    const box = (await close.boundingBox())!;
    expect(box.width, "the X is a target").toBeGreaterThanOrEqual(44);
    expect(box.height, "the X is a target").toBeGreaterThanOrEqual(44);
    await close.tap();
    await expect(page.locator(".tablet-hint")).toBeHidden();
    await page.reload();
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await expect(view(page)).not.toHaveAttribute("data-fit", /^(compact|laid)$/);
    await expect(page.locator(".tablet-hint")).toBeHidden();
    // The visit's storage holds it, under its own name, and About lists that name.
    expect(await page.evaluate(() => window.sessionStorage.getItem("whist.turnHintDismissed"))).toBe("1");
  });

  test("is there again after a reload while the game waits for a bid, its X not pressed", async ({ page }) => {
    await page.goto("/?solo=4&seed=42&speed=4");
    await expect(page.locator(".bidstrip")).toBeVisible();
    await expect(page.locator(".tablet-hint")).toBeVisible();
    await page.reload();
    await expect(page.locator(".bidstrip")).toBeVisible();
    await expect(page.locator(".tablet-hint")).toBeVisible();
  });

  test("is not at the main menu", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
    await expect(page.locator(".tablet-hint")).toBeHidden();
  });
});
