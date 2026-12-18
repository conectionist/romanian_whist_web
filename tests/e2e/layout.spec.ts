import { expect, test, type Page } from "@playwright/test";
import { ASK, dealByKeys, sheet } from "./keyboard";

// The desktop's table laid out for a window that holds it, as a game is played: a window resized mid-game, the tabs'
// choices through it, and a panel a drag closed coming back.

// Nothing flies, so what is on the table is what the server last said.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("whist.pace", "off"));
});

test.use({ viewport: { width: 1920, height: 1080 } });

const tab = (page: Page, edge: "left" | "right") => page.locator(`.edge[data-edge="${edge}"] .edge-tab`);
const fit = (page: Page) => page.locator(".view");

// The first round deals one card, and the fastest computer players end it and deal the next before a test can look at
// the card it played. A round that waits for you when it is over leaves its last trick on the table.
const HELD = "/?solo=3&seed=7&speed=4&wait=1";

async function atTable(page: Page, path = "/?solo=3&seed=7&speed=4"): Promise<void> {
  await page.goto(path);
  await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
  await page.locator(ASK).first().waitFor();
}

// A window the table is laid out for, under a mouse, is 0.85 of 1366 by 686 or more both ways. A smaller one that is at
// least 950 by 600 and not taller than wide has the compact table, any other that is not taller than wide the phone's, and an
// upright one the whole table.
const laidFor = (width: number, height: number) => {
  if (Math.min(width / 1366, height / 686) >= 0.85) {
    return "laid";
  }
  if (height > width) {
    return "whole";
  }
  return width >= 950 && height >= 600 ? "compact" : "phone";
};

async function resize(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  const wanted = laidFor(width, height);
  if (wanted === "phone") {
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "phone");
  } else {
    await expect(fit(page)).toHaveAttribute("data-fit", wanted);
  }
  // The window has been still for longer than a drag, and the table has settled in it.
  await page.waitForTimeout(400);
}

// What the table shows of the game, which a resize must not change.
const state = (page: Page) =>
  page.evaluate(() => ({
    seats: Array.from(document.querySelectorAll(".seat:not([hidden])"), (seat) => seat.getAttribute("data-seat")),
    hand: Array.from(document.querySelectorAll(".hand .hcard:not([hidden])"), (card) => card.getAttribute("data-card")),
    asking: document.querySelector(".bidstrip:not([hidden])") !== null,
    round: document.querySelector(".roundpanel .rp-round")?.textContent ?? "",
  }));

test("a game goes on through a window dragged from a laid out table to a compact and a whole one and back, with nothing dealt again, across the lines", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await atTable(page, HELD);
  await expect(fit(page)).toHaveAttribute("data-fit", "laid");
  const before = await state(page);
  expect(before.seats.length).toBe(3);
  expect(before.hand.length).toBeGreaterThan(0);

  for (const [width, height] of [
    [1366, 686],
    [1280, 720],
    [1366, 650],
    [1024, 600],
    [1162, 584],
    [2560, 1300],
    [1161, 584],
    [1366, 686],
    [1920, 1080],
  ] as const) {
    await resize(page, width, height);
    expect(await state(page), `${width} by ${height}`).toEqual(before);
    // The panels and the bid strip are on the table, inside the window.
    const parts = laidFor(width, height) === "phone" ? [".round-chip", ".bidstrip:not([hidden])", ".seat.mine"] : [".roundpanel", ".bidstrip:not([hidden])", ".seat[data-seat='0']"];
    for (const selector of parts) {
      const box = (await page.locator(selector).boundingBox())!;
      expect(box.x, `${selector} at ${width} by ${height}`).toBeGreaterThanOrEqual(-0.5);
      expect(box.y, `${selector} at ${width} by ${height}`).toBeGreaterThanOrEqual(-0.5);
      expect(box.x + box.width, `${selector} at ${width} by ${height}`).toBeLessThanOrEqual(width + 0.5);
      expect(box.y + box.height, `${selector} at ${width} by ${height}`).toBeLessThanOrEqual(height + 0.5);
    }
  }

  // The game is played on, from the laid out table after all that: a bid, and then a card, which lies on the table
  // while the round it ended waits for you. Continue deals the next round.
  await page.keyboard.press("0");
  await expect(page.locator(".bidstrip:not([hidden])")).toBeHidden();
  const card = page.locator(".hand .hcard.playable").first();
  await card.waitFor();
  const played = await card.getAttribute("data-card");
  await card.click();
  await expect(page.locator(`.trick .card[data-card="${played}"]`)).toBeVisible();
  await sheet(page, "round").locator('[data-action="continue"]').click();
  await expect(page.locator(".rp-round")).toHaveText("Round 2 of 23");
  expect(problems).toEqual([]);
});

test("a card in the air when the window changes lands on the table, in a window that is laid out", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  // The default pace, with cards that fly.
  await page.addInitScript(() => window.localStorage.removeItem("whist.pace"));
  await atTable(page, "/?solo=3&seed=7&speed=1");
  await page.keyboard.press("0");
  const card = page.locator(".hand .hcard.playable").first();
  await card.waitFor();
  await card.click();
  // Resized while the computer players' cards are coming to the table.
  await page.setViewportSize({ width: 1366, height: 686 });
  await page.setViewportSize({ width: 1500, height: 800 });
  await expect(fit(page)).toHaveAttribute("data-fit", "laid");
  await expect.poll(() => page.locator(".trick .card:not([hidden])").count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  // Each card of the trick lies inside the window, on the wood.
  const wood = (await page.locator(".wood").first().boundingBox())!;
  for (const placed of await page.locator(".trick .card:not([hidden])").all()) {
    const box = (await placed.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(wood.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(wood.x + wood.width + 1);
  }
  expect(problems).toEqual([]);
});

test("a tab's choice holds through every resize and into the next game, and a panel the player never chose comes back", async ({ page }) => {
  await atTable(page);
  await expect(tab(page, "right")).toHaveAttribute("aria-expanded", "true");
  await expect(tab(page, "left")).toHaveAttribute("aria-expanded", "true");

  // The player folds the scores and hides the trick panel.
  await tab(page, "right").click();
  await tab(page, "left").click();
  await expect(tab(page, "right")).toHaveAttribute("aria-expanded", "false");
  await expect(tab(page, "left")).toHaveAttribute("aria-expanded", "false");

  for (const [width, height] of [
    [1366, 686],
    [1024, 600],
    [1162, 584],
    [2560, 1300],
    [1920, 1080],
  ] as const) {
    await resize(page, width, height);
    await expect(tab(page, "right"), `${width} by ${height}`).toHaveAttribute("aria-expanded", "false");
    await expect(tab(page, "left"), `${width} by ${height}`).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".trickpanel"), `${width} by ${height}`).toBeHidden();
  }

  // The next game: the choice is the player's for as long as the web app is open.
  await dealByKeys(page, { waitForMe: false });
  await page.locator(ASK).first().waitFor();
  await expect(tab(page, "right")).toHaveAttribute("aria-expanded", "false");
  await expect(tab(page, "left")).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".trickpanel")).toBeHidden();

  // Asked for again, they open, and stay open.
  await tab(page, "right").click();
  await tab(page, "left").click();
  await resize(page, 1366, 686);
  await expect(tab(page, "left")).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".trickpanel")).toBeVisible();
});

test("a panel that a drag closed for want of room opens again once the window has been still, where the player did not close it", async ({ page }) => {
  // Six players: the trick panel has no room in a window as small as 1366 by 686, and has in 1920 by 1080.
  await atTable(page, "/?solo=6&seed=7&speed=4");
  await expect(page.locator(".trickpanel")).toBeVisible();
  await expect(tab(page, "left")).toHaveAttribute("aria-expanded", "true");

  await page.setViewportSize({ width: 1366, height: 686 });
  await expect(page.locator(".trickpanel")).toBeHidden();
  // Dragged back at once, and the window rests: the panel opens again, which no choice of the player's holds shut.
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect(page.locator(".trickpanel")).toBeVisible({ timeout: 3000 });
  await expect(tab(page, "left")).toHaveAttribute("aria-expanded", "true");

  // A panel the player closed is not opened by any drag.
  await tab(page, "left").click();
  await expect(page.locator(".trickpanel")).toBeHidden();
  await page.setViewportSize({ width: 1366, height: 686 });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(500);
  await expect(page.locator(".trickpanel")).toBeHidden();
  await expect(tab(page, "left")).toHaveAttribute("aria-expanded", "false");
});

// In a window just under the desktop's least size, where your card lies over your cards, a click on the foot of a card,
// where your card is, plays that card. The card is the row there, which is lower than the slim card: the card's lower part.
for (const [width, height] of [
  [1366, 600],
  [1200, 610],
  [1162, 584],
] as const) {
  test(`a card is played by a click on its foot through your row at ${width} by ${height}`, async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.setViewportSize({ width, height });
    await atTable(page, HELD);
    await expect(fit(page)).toHaveAttribute("data-fit", "laid");
    await page.keyboard.press("0");
    await expect(page.locator(".bidstrip:not([hidden])")).toBeHidden();
    await page.locator(".hand .hcard.playable").first().waitFor();
    await expect(page.locator(".seat[data-seat='0']"), "the last form").toHaveClass(/through/);
    await expect(page.locator(".seat[data-seat='0']"), "the row").toHaveClass(/\brow\b/);

    // The foot of a card that can be played and has some of it under your panel, at its left, which the next card does not cover.
    const spot = await page.evaluate(() => {
      const panel = document.querySelector(".seat[data-seat='0']")!.getBoundingClientRect();
      for (const card of Array.from(document.querySelectorAll<HTMLElement>(".hand .hcard.playable"))) {
        for (const down of [60, 75, 90]) {
          const probe = document.createElement("div");
          probe.style.cssText = `position:absolute;left:18%;top:${down}%;width:0;height:0;pointer-events:none`;
          card.appendChild(probe);
          const at = probe.getBoundingClientRect();
          probe.remove();
          const under = at.x > panel.left + 2 && at.x < panel.right - 2 && at.y > panel.top + 2 && at.y < panel.bottom - 2 && at.y < window.innerHeight;
          if (under && document.elementFromPoint(at.x, at.y)?.closest(".hcard") === card) {
            return { card: card.dataset.card!, x: at.x, y: at.y };
          }
        }
      }
      return null;
    });
    expect(spot, "a playable card has its foot under your panel").not.toBeNull();
    const before = await page.locator(".hand .hcard:not([hidden])").count();
    await page.mouse.click(spot!.x, spot!.y);
    await expect(page.locator(`.trick .card[data-card="${spot!.card}"]`)).toBeVisible();
    await expect(page.locator(".hand .hcard:not([hidden])")).toHaveCount(before - 1);
    expect(problems).toEqual([]);
  });
}
