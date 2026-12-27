import { expect, type Locator, type Page } from "@playwright/test";

const ASK = ".bidstrip:not([hidden]) .opt:not(:disabled), .hand .hcard.playable";

// The notice that opens a Forehead round: nothing is asked until its OK is pressed.
export const NOTICE = ".forehead-notice:not([hidden])";

// Reads the notice that is up: presses its OK, by a click or by a tap, until it is down. A press in its first 0.4 seconds
// does nothing, so one that comes too soon is pressed again.
export async function readNotice(page: Page, how: "click" | "tap" = "click"): Promise<void> {
  const notice = page.locator(NOTICE);
  await expect(async () => {
    if ((await notice.count()) > 0) {
      await notice.locator(".notice-ok")[how]({ timeout: 1000 });
    }
    await expect(notice).toHaveCount(0, { timeout: 700 });
  }).toPass({ timeout: 15_000 });
}

// Opens New Game's folded sections that are not open yet: Technical options stands inside More options.
export async function unfold(game: Locator, ...names: ("more" | "technical")[]): Promise<void> {
  for (const name of names) {
    const fold = game.locator(`[data-fold="${name}"]`);
    if ((await fold.getAttribute("aria-expanded")) !== "true") {
      await fold.click();
    }
    await expect(fold).toHaveAttribute("aria-expanded", "true");
  }
}

// A finger that goes down on something, at a part of its width, and moves down the screen by so much, or up.
export async function swipe(page: Page, on: Locator, across: number, by: number): Promise<void> {
  const box = (await on.boundingBox())!;
  const x = box.x + box.width * across;
  const y = box.y + box.height / 2;
  const touch = await page.context().newCDPSession(page);
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let step = 1; step <= 10; step++) {
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + (by * step) / 10 }] });
  }
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await touch.detach();
}

// Keeps a setup in the browser's storage, as a Deal does, for the next load of the page: Hana and two computer players,
// with what a test sets.
export async function keepSetup(page: Page, change: object): Promise<void> {
  await page.evaluate((changed) => {
    const bot = (name: string) => ({ name, gender: "male", level: "low-risk" });
    const setup = {
      spectator: false,
      human: { name: "Hana", gender: "female" },
      bots: [bot("Dan"), bot("Radu")],
      structure: "1-8-1",
      foreheadAndHidden: true,
      allOneCardForehead: false,
      botSpeed: 4,
      waitAfterRound: false,
      seed: null,
    };
    window.localStorage.setItem("whist.setup.en", JSON.stringify({ ...setup, ...changed }));
  }, change);
}

// The desktop's screenshot tool's rule for the person: the lowest bid the strip offers, and the first
// legal card in the order the hand is shown. A decision is a bid or a card.
export async function decide(page: Page): Promise<void> {
  await waitForTurn(page);
  if ((await page.locator(".bidstrip:not([hidden])").count()) > 0) {
    await page.locator(".bidstrip:not([hidden]) .opt:not(:disabled)").first().click();
    return;
  }
  // The slots in display order, not the order their elements were made in.
  const slot = await page.evaluate(() => {
    const playable = Array.from(document.querySelectorAll<HTMLElement>(".hand .hcard.playable"));
    return playable.map((card) => Number(card.dataset.slot)).sort((a, b) => a - b)[0];
  });
  await page.locator(`.hand .hcard.playable[data-slot="${slot}"]`).click();
}

// Waits until the table asks for a bid or a card, reading the Forehead notice of a round that opens with one.
export async function waitForTurn(page: Page): Promise<void> {
  for (;;) {
    await page.locator(`${ASK}, ${NOTICE}`).first().waitFor();
    if ((await page.locator(NOTICE).count()) === 0) {
      return;
    }
    await readNotice(page);
  }
}

// The question the table is on: its round, and the bidding or the trick. The person answers each once.
export async function questionOf(page: Page): Promise<string> {
  return page.evaluate(() => [".rp-round", ".tp-title"].map((part) => document.querySelector(part)?.textContent ?? "").join(" / "));
}

// Waits until an answer is taken: nothing is asked, or the table is on a later question. A computer
// player at the top speed answers before the page can be looked at, so the moment with nothing asked
// may never be seen.
export async function taken(page: Page, before: string, timeout?: number): Promise<void> {
  await expect.poll(async () => (await page.locator(ASK).count()) === 0 || (await questionOf(page)) !== before, { timeout }).toBe(true);
}

// The hand takes no pointer for a moment after a press: waits that out, before anything that asks what a press on a card
// would reach, or presses one without waiting for it.
export async function handRested(page: Page): Promise<void> {
  await expect(page.locator(".hand.resting")).toHaveCount(0);
}

// Decides, and waits until the answer is taken.
export async function answer(page: Page): Promise<void> {
  await waitForTurn(page);
  const before = await questionOf(page);
  await decide(page);
  await taken(page, before);
}

// Where a finger would land on a card: the point nearest its middle that is not under another card, since the cards of
// a fan overlap and the middle of one may be another's. Waits for one, as a resting hand has none.
export async function cardPoint(card: Locator, timeout?: number): Promise<{ x: number; y: number }> {
  let at: { x: number; y: number } | null = null;
  await expect
    .poll(
      async () => {
        at = await card.evaluate((node) => {
          const box = node.getBoundingClientRect();
          const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
          let best: { x: number; y: number } | null = null;
          for (let row = 1; row < 16; row++) {
            for (let column = 1; column < 16; column++) {
              const x = box.x + (box.width * column) / 16;
              const y = box.y + (box.height * row) / 16;
              if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight || document.elementFromPoint(x, y)?.closest(".hcard") !== node) {
                continue;
              }
              if (best === null || Math.hypot(x - middle.x, y - middle.y) < Math.hypot(best.x - middle.x, best.y - middle.y)) {
                best = { x, y };
              }
            }
          }
          return best;
        }, undefined, { timeout });
        return at;
      },
      { message: "a part of the card that a finger could land on", intervals: [50], timeout },
    )
    .not.toBeNull();
  return at!;
}

export async function tapCard(page: Page, card: Locator, timeout?: number): Promise<void> {
  const at = await cardPoint(card, timeout);
  await page.touchscreen.tap(at.x, at.y);
}

// Plays a card by one tap and waits until the answer is taken. A card can be drawn as playable a moment after its
// answer was taken, so it is tapped again only while the same question is still open.
export async function playByTap(page: Page, card: Locator, timeout?: number): Promise<void> {
  const before = await questionOf(page);
  await expect(async () => {
    if ((await page.locator(ASK).count()) > 0 && (await questionOf(page)) === before) {
      await tapCard(page, card, timeout);
    }
    // Short, so a tap that was not taken is soon made again.
    await taken(page, before, 500);
  }).toPass({ timeout: 15_000 });
}

// A tap on the table where nothing is: not a card and not a control, found by asking the page.
export async function tapNothing(page: Page): Promise<void> {
  const at = await page.evaluate(() => {
    for (const [fx, fy] of [
      [0.01, 0.5],
      [0.99, 0.5],
      [0.5, 0.02],
      [0.01, 0.75],
      [0.99, 0.3],
    ]) {
      const x = window.innerWidth * fx;
      const y = window.innerHeight * fy;
      // Nothing within a finger's width of it either: a panel's edge is no place for a tap that is to do nothing.
      const clear = [-8, 0, 8].every((dx) => [-8, 0, 8].every((dy) => document.elementFromPoint(x + dx, y + dy)?.closest("button, .hcard, input, a") === null));
      if (clear) {
        return { x, y };
      }
    }
    return null;
  });
  expect(at, "a place on the table with nothing in it").not.toBeNull();
  await page.touchscreen.tap(at!.x, at!.y);
}
