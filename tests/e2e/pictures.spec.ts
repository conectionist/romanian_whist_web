import { expect, test, type Page } from "@playwright/test";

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
