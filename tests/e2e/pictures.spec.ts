import { expect, test, type Page, type Route } from "@playwright/test";
import { sheet } from "./online";
import { questionOf, tapCard, taken } from "./support";

// A card's picture, under the name the build gave it, and which card it is of.
const CARD = /\/assets\/([2-9TJQKA][CDHS])-[\w-]+\.webp$/;

const cardOf = (url: string): string | null => CARD.exec(new URL(url).pathname)?.[1] ?? null;

// Whether every card of the hand shows its face: a picture that failed has no size of its own.
async function handDrawn(page: Page): Promise<boolean> {
  return page.locator(".hand .hcard:not([hidden]) img").evaluateAll(
    (pictures) => pictures.length > 0 && pictures.every((picture) => (picture as HTMLImageElement).complete && (picture as HTMLImageElement).naturalWidth > 0),
  );
}

test("a card whose picture is lost on the way is asked for again, and drawn", async ({ page }) => {
  const asked = new Map<string, number>();
  // The first request for each card fails as a connection that resets does; every later one goes through.
  await page.route(CARD, (route) => {
    const card = cardOf(route.request().url()) ?? "";
    const before = asked.get(card) ?? 0;
    asked.set(card, before + 1);
    return before === 0 ? route.abort("connectionreset") : route.continue();
  });

  await page.goto("/?solo=4&seed=42&speed=4");
  await page.locator(".hand .hcard").first().waitFor();
  await expect.poll(() => handDrawn(page), { timeout: 10_000 }).toBe(true);

  const hand = await page.locator(".hand .hcard:not([hidden])").evaluateAll((cards) => cards.map((card) => (card as HTMLElement).dataset.card ?? ""));
  for (const card of hand) {
    expect(asked.get(card), card).toBeGreaterThanOrEqual(2);
  }
});

test("a card whose request stalls is let go of when its time is up, asked for again, and drawn", async ({ page }) => {
  test.setTimeout(60_000);
  const asked = new Map<string, number>();
  // The first request for each card is never answered; every later one goes through.
  await page.route(CARD, async (route) => {
    const card = cardOf(route.request().url()) ?? "";
    const before = asked.get(card) ?? 0;
    asked.set(card, before + 1);
    if (before > 0) {
      await route.continue();
    }
  });

  await page.goto("/?solo=4&seed=42&speed=4");
  await page.locator(".hand .hcard").first().waitFor();
  expect(await handDrawn(page)).toBe(false);
  // A request has twenty seconds the first time.
  await expect.poll(() => handDrawn(page), { timeout: 30_000 }).toBe(true);

  const hand = await page.locator(".hand .hcard:not([hidden])").evaluateAll((cards) => cards.map((card) => (card as HTMLElement).dataset.card ?? ""));
  for (const card of hand) {
    expect(asked.get(card), card).toBeGreaterThanOrEqual(2);
  }
});

test.describe("on the scaled table", () => {
  test.use({ viewport: { width: 832, height: 384 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test("a picture whose request fails while its sheet is closed is drawn when the sheet opens again", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("whist.pace", "off"));
    const asked = new Set<string>();
    const held: Route[] = [];
    let holding = true;
    // The first request for each card is held, to fail when the test says, or fails at once after that.
    await page.route(CARD, async (route) => {
      const card = cardOf(route.request().url()) ?? "";
      if (asked.has(card)) {
        await route.continue();
        return;
      }
      asked.add(card);
      if (holding) {
        held.push(route);
      } else {
        await route.abort("connectionreset");
      }
    });
    const drawn = (selector: string) =>
      page.locator(selector).evaluateAll((pictures) => pictures.length > 0 && pictures.every((picture) => (picture as HTMLImageElement).complete && (picture as HTMLImageElement).naturalWidth > 0));

    await page.goto("/?solo=3&seed=7&speed=4&wait=1");
    const bids = page.locator(".bidstrip:not([hidden]) .opt:not(:disabled):not([hidden])");
    await bids.first().waitFor();
    // The first round deals one card each: a bid and a card play it, and its trick is the last one when the next round starts.
    const before = await questionOf(page);
    await bids.first().tap();
    await taken(page, before);
    const card = page.locator(".hand .hcard.playable").first();
    await card.waitFor();
    for (let tries = 0; tries < 20; tries++) {
      await tapCard(page, card, 3000);
      if (await card.evaluate((node) => node.classList.contains("selected"))) {
        await tapCard(page, card, 3000);
        break;
      }
      await page.waitForTimeout(50);
    }
    await sheet(page, "round").locator('[data-action="continue"]:not(:disabled)').tap();
    await bids.first().waitFor();

    // The last trick's sheet has pictures of its own, asked for while it is open and failing after it has closed.
    await page.locator('.stage [data-round-button="last-trick"]').tap();
    await expect(sheet(page, "last-trick")).toBeVisible();
    await expect(sheet(page, "last-trick").locator(".mini-face")).toHaveCount(3);
    await expect(sheet(page, "last-trick").locator(".mini-face").first()).toHaveAttribute("src", CARD);
    expect(await drawn(".sheet:not([hidden]) .mini-face")).toBe(false);
    await sheet(page, "last-trick").locator('[data-action="close"]').tap();
    await expect(page.locator(".sheet:not([hidden])")).toHaveCount(0);

    holding = false;
    await Promise.all(held.map((route) => route.abort("connectionreset")));
    // The table's own trump card is asked for again, and so are the cards the closed sheet keeps.
    await expect.poll(() => drawn(".stage .trump-card"), { timeout: 10_000 }).toBe(true);

    await page.locator('.stage [data-round-button="last-trick"]').tap();
    await expect(sheet(page, "last-trick")).toBeVisible();
    await expect.poll(() => drawn(".sheet:not([hidden]) .mini-face"), { timeout: 5000 }).toBe(true);
  });
});

test("the whole deck is fetched when the table opens, ahead of the deals", async ({ page }) => {
  const asked = new Set<string>();
  page.on("request", (request) => {
    const card = cardOf(request.url());
    if (card !== null) {
      asked.add(card);
    }
  });

  await page.goto("/?solo=4&seed=42&speed=4");
  await page.locator(".hand .hcard").first().waitFor();
  // Four players play with 32 cards, and the first round deals one each: the rest are asked for by no deal yet.
  await expect.poll(() => asked.size, { timeout: 10_000 }).toBe(48);
  expect([...asked].filter((card) => card.startsWith("2"))).toEqual([]);
});
