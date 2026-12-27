import { expect, test, type Locator, type Page } from "@playwright/test";
import { createTable } from "./online";
import { NOTICE, cardPoint, handRested, keepSetup, playByTap, questionOf, readNotice, swipe, tapCard, tapNothing, taken, unfold } from "./support";

// A phone held sideways: a touch screen of 844 by 390, which Chromium emulates with touch events and
// the coarse pointer the stylesheet asks about. Every answer here is a tap. A window smaller than 1100 by
// 740 has the phone table; a larger one the desktop's, with the enlargements a finger gets there.
test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

// Nothing flies, so what is on the table is what the server last said.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("whist.pace", "off"));
});

const sheet = (page: Page, name: string) => page.locator(`.sheet[data-sheet="${name}"]:not([hidden])`);
const bids = (page: Page) => page.locator(".bidstrip:not([hidden]) .opt:not(:disabled):not([hidden])");
const playable = (page: Page) => page.locator(".hand .hcard.playable");

// The first card that can be played, by its place in the fan: the order of the elements is not the order
// they are shown in.
async function firstCard(page: Page): Promise<Locator> {
  const slot = await page.evaluate(() => Math.min(...Array.from(document.querySelectorAll<HTMLElement>(".hand .hcard.playable"), (card) => Number(card.dataset.slot))));
  return page.locator(`.hand .hcard.playable[data-slot="${slot}"]`);
}

// How far a picked card is raised, in pixels: 30 table units on the desktop's table, and what the layout
// gives on the phone one.
async function lift(page: Page): Promise<number> {
  return page.evaluate(() => {
    const stage = document.querySelector<HTMLElement>(".stage");
    const set = stage === null || stage.hidden ? "" : getComputedStyle(stage).getPropertyValue("--lift-sel");
    return set === "" ? 30 : parseFloat(set);
  });
}

// The cards of the hand, by name. A back of a blind round has none.
async function held(page: Page): Promise<string[]> {
  return page.locator(".hand .hcard:not([hidden])").evaluateAll((cards) => cards.flatMap((card) => (card as HTMLElement).dataset.card ?? []));
}

// A card is played by one tap. Before that, unless it has been seen, a card picked with an arrow key is put down
// by a tap on nothing, which plays nothing. Says whether it has been seen.
async function playWithOneTap(page: Page, cleared: boolean): Promise<boolean> {
  const card = await firstCard(page);
  const felt = page.locator(".trick .card:not([hidden])");
  const question = await questionOf(page);
  // The hand is drawn again when a question arrives, and a tap while it moves lands on a neighbour of the card.
  await page.waitForFunction(() => document.getAnimations().length === 0, undefined, { timeout: 3000 }).catch(() => undefined);
  if (!cleared) {
    const before = await felt.count();
    await page.keyboard.press("ArrowRight");
    await expect(card).toHaveClass(/selected/);
    const raised = await lift(page);
    expect(await card.locator(".face").evaluate((face) => getComputedStyle(face).transform)).toBe(`matrix(1, 0, 0, 1, 0, -${raised})`);
    await tapNothing(page);
    await expect(card).not.toHaveClass(/selected/);
    expect(await felt.count()).toBe(before);
  }
  const name = await card.getAttribute("data-card");
  const beside = (await held(page)).filter((other) => other !== name);
  await tapCard(page, card);
  await taken(page, question);
  // The card tapped is the one that left the hand. No other round is dealt before the round's end is gone on from.
  if (name !== null) {
    await expect(page.locator(`.hand .hcard[data-card="${name}"]`)).toBeHidden();
    for (const other of beside) {
      await expect(page.locator(`.hand .hcard[data-card="${other}"]`)).toBeVisible();
    }
  }
  return true;
}

// A deal whose first rounds have eight cards, so the hand has cards in the middle of the window and turns to try them
// on. It is bid, and the first turn is open.
async function dealEight(page: Page): Promise<void> {
  await page.goto("/");
  await keepSetup(page, { bots: [{ name: "Dan", gender: "male", level: "low-risk" }], structure: "8-1-8", waitAfterRound: true, seed: 7 });
  await page.reload();
  await page.locator('[data-menu-page="new-game"]').tap();
  await sheet(page, "new-game").locator('[data-action="deal"]').tap();
  await bids(page).first().tap();
  await playable(page).first().waitFor();
}

// The card in the middle of those that can be played.
async function middleCard(page: Page): Promise<Locator> {
  const slots = await playable(page).evaluateAll((cards) => cards.map((card) => Number((card as HTMLElement).dataset.slot)).sort((a, b) => a - b));
  return page.locator(`.hand .hcard.playable[data-slot="${slots[(slots.length - 1) >> 1]}"]`);
}

// Whether a press at a point would reach a card that can be played.
async function cardAt(page: Page, at: { x: number; y: number }): Promise<boolean> {
  return page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest(".hcard.playable") != null, at);
}

test("a second tap on Resume plays nothing from the hand under it, and a tap after that plays", async ({ page }) => {
  await dealEight(page);
  await handRested(page);
  await page.locator('.stage [data-button="menu"]').tap();
  const box = (await sheet(page, "menu").locator('[data-action="resume"]').boundingBox())!;
  const resume = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const before = await held(page);
  await page.touchscreen.tap(resume.x, resume.y);
  await expect(sheet(page, "menu")).toHaveCount(0);
  await page.waitForTimeout(200);
  await page.touchscreen.tap(resume.x, resume.y);
  await handRested(page);
  expect(await cardAt(page, resume), "a card that can be played where Resume was").toBe(true);
  expect(await held(page)).toEqual(before);
  const name = await (await firstCard(page)).getAttribute("data-card");
  const card = page.locator(`.hand .hcard[data-card="${name}"]`);
  await tapCard(page, card);
  await expect(card).toBeHidden();
});

test("two taps in quick succession play one card, however soon the next turn comes", async ({ page }) => {
  await dealEight(page);
  // The turns after which a second tap had a card to play.
  let open = 0;
  while ((await held(page)).length >= 3) {
    await playable(page).first().waitFor();
    await handRested(page);
    const before = await held(page);
    const at = await cardPoint(await middleCard(page));
    await page.touchscreen.tap(at.x, at.y);
    await page.waitForTimeout(200);
    await page.touchscreen.tap(at.x, at.y);
    await handRested(page);
    expect(await held(page)).toHaveLength(before.length - 1);
    if (await cardAt(page, at)) {
      open += 1;
    }
  }
  expect(open).toBeGreaterThanOrEqual(2);
});

test("a tap on a card that cannot be played does not hold up a tap on one that can", async ({ page }) => {
  await dealEight(page);
  const illegal = page.locator(".hand .hcard.illegal:not([hidden])");
  // Play on until the hand holds a card that cannot be played.
  while ((await illegal.count()) === 0) {
    await playByTap(page, await middleCard(page));
    await playable(page).first().waitFor();
  }
  await handRested(page);
  const name = await (await firstCard(page)).getAttribute("data-card");
  const card = page.locator(`.hand .hcard[data-card="${name}"]`);
  const wrong = await cardPoint(illegal.first());
  const right = await cardPoint(card);
  await page.touchscreen.tap(wrong.x, wrong.y);
  await page.touchscreen.tap(right.x, right.y);
  await expect(card).toBeHidden();
});

test("a tap plays the card tapped, not one picked with a key, which stays", async ({ page }) => {
  await dealEight(page);
  await handRested(page);
  await page.keyboard.press("ArrowRight");
  const picked = page.locator(".hand .hcard.selected");
  await expect(picked).toHaveCount(1);
  const kept = page.locator(`.hand .hcard[data-card="${await picked.getAttribute("data-card")}"]`);
  const name = await page.locator(".hand .hcard.playable:not(.selected)").last().getAttribute("data-card");
  const card = page.locator(`.hand .hcard[data-card="${name}"]`);
  const before = await held(page);
  await tapCard(page, card);
  await expect(card).toBeHidden();
  await expect(kept).toBeVisible();
  expect(await held(page)).toHaveLength(before.length - 1);
});

// The raise a mouse gets must not come with a finger's tap, which would move the card as it leaves.
for (const [width, height] of [
  [1280, 800],
  [390, 844],
] as const) {
  test.describe(`a touch screen of ${width} by ${height} with cards that fly`, () => {
    test.use({ viewport: { width, height } });

    test("a tapped card starts its flight where it was last painted", async ({ page }) => {
      await page.addInitScript(() => window.localStorage.setItem("whist.pace", "slow"));
      await page.goto("/?solo=3&seed=7&speed=4&wait=1");
      await bids(page).first().tap();
      await playable(page).first().waitFor();
      await page.waitForFunction(() => document.getAnimations().length === 0, undefined, { timeout: 3000 }).catch(() => undefined);
      const name = await playable(page).first().getAttribute("data-card");
      const at = await cardPoint(playable(page).first());
      // Looks at every frame until the card flies: the middle of its face in the hand, then where its flight begins.
      await page.evaluate((card) => {
        const middle = (face: Element) => {
          const box = face.getBoundingClientRect();
          return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        };
        const seen: { hand?: { x: number; y: number }; flight?: { x: number; y: number } } = {};
        (window as unknown as { seen: typeof seen }).seen = seen;
        const look = () => {
          const flying = document.querySelector(`.trick .card[data-card="${card}"]:not([hidden]) .face`);
          if (flying !== null) {
            seen.flight = middle(flying);
            return;
          }
          const held = document.querySelector(`.hand .hcard[data-card="${card}"]:not([hidden]) .face`);
          if (held !== null) {
            seen.hand = middle(held);
          }
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      }, name);
      await page.waitForTimeout(100);
      await page.touchscreen.tap(at.x, at.y);
      await page.waitForFunction(() => (window as unknown as { seen: { flight?: unknown } }).seen.flight !== undefined);
      const seen = await page.evaluate(() => (window as unknown as { seen: { hand: { x: number; y: number }; flight: { x: number; y: number } } }).seen);
      expect(Math.hypot(seen.flight.x - seen.hand.x, seen.flight.y - seen.hand.y)).toBeLessThanOrEqual(2);
    });
  });
}

// The windows a game is played in by touch: a touch screen that has the desktop's table, and three phones' that have the
// phone one, the last inside a browser's bars.
for (const [width, height, layout] of [
  [1280, 800, "desktop"],
  [844, 390, "phone"],
  [832, 384, "phone"],
  [754, 247, "phone"],
] as const) {
  test.describe(`a touch screen of ${width} by ${height}`, () => {
    test.use({ viewport: { width, height } });

    test("a whole solo game is played by taps, from the first bid to the final results", async ({ page }) => {
      test.setTimeout(240_000);
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      await page.goto("/?solo=2&seed=7&speed=4&wait=1");
      await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
      await expect(page.locator(".window")).toHaveAttribute("data-layout", layout);

      const until = Date.now() + 200_000;
      let answered = 0;
      let cleared = false;
      while (Date.now() < until) {
        if ((await sheet(page, "game-over").count()) > 0) {
          break;
        }
        const next = sheet(page, "round").locator('[data-action="continue"]:not(:disabled)');
        if ((await next.count()) > 0) {
          await next.tap();
          continue;
        }
        if ((await page.locator(NOTICE).count()) > 0) {
          // A Forehead round opens with a notice, read before anything is asked.
          await readNotice(page, "tap");
        } else if ((await bids(page).count()) > 0) {
          // A bid takes one tap.
          await bids(page).first().tap();
          answered += 1;
        } else if ((await playable(page).count()) > 0) {
          cleared = await playWithOneTap(page, cleared);
          answered += 1;
        } else {
          await page.waitForTimeout(15);
        }
      }
      expect(answered).toBe(20 + 76);
      // A pick was put down by a tap on nothing in this game.
      expect(cleared).toBe(true);
      await expect(sheet(page, "game-over").locator(".sheet-title")).toHaveText("Final results");
      // The ways on are reached by taps: the sheet fits a window of this height, or scrolls to them.
      await sheet(page, "game-over").locator('[data-action="main-menu"]').tap();
      await expect(page.locator(".menu-page")).toBeVisible();
      expect(problems).toEqual([]);
    });
  });
}

// The smallest windows the page is asked to work in: a phone held sideways, and a smaller one.
for (const [width, height] of [
  [844, 390],
  [740, 360],
]) {
  test.describe(`a window of ${width} by ${height}`, () => {
    test.use({ viewport: { width, height } });

    test("the main menu, New Game and Deal, and Play online, Create and the lobby's Fill and Start, are all within a tap's reach", async ({ page }) => {
      await page.goto("/");
      await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
      // Nothing of the main menu is cut off at the top or the foot, whatever its size.
      const fits = await page.evaluate(() => {
        const bar = document.querySelector(".menu-band")!.getBoundingClientRect().bottom;
        const logo = document.querySelector(".menu-logo")!.getBoundingClientRect();
        const last = document.querySelector('[data-menu-page="online"]')!.getBoundingClientRect();
        return { top: logo.top >= bar, foot: last.bottom <= window.innerHeight, across: document.documentElement.scrollWidth <= window.innerWidth };
      });
      expect(fits).toEqual({ top: true, foot: true, across: true });

      await page.locator('[data-menu-page="new-game"]').tap();
      await expect(sheet(page, "new-game")).toBeVisible();
      // Folded, New Game has nothing to scroll to, and its Deal is in the bar.
      expect(await sheet(page, "new-game").evaluate((node) => node.scrollHeight - node.clientHeight)).toBe(0);
      await expect(sheet(page, "new-game").locator('[data-action="deal"]')).toBeInViewport({ ratio: 0.99 });

      // With its sections open it is taller than the window, and opens at its top.
      await keepSetup(page, { moreOptions: true, technicalOptions: true });
      await page.reload();
      await page.locator('[data-menu-page="new-game"]').tap();
      await expect(sheet(page, "new-game").locator('input[name="opponents"]')).toBeVisible();
      expect(await sheet(page, "new-game").evaluate((node) => node.scrollTop)).toBe(0);
      await expect(sheet(page, "new-game").locator('[data-action="deal"]')).toBeInViewport({ ratio: 0.99 });
      // A tap on a number of the opponents' slider chooses it.
      for (const number of ["5", "1", "2"]) {
        const spot = (await sheet(page, "new-game").locator(".numbers span", { hasText: number }).boundingBox())!;
        await page.touchscreen.tap(spot.x + spot.width / 2, spot.y + spot.height / 2);
        await expect(sheet(page, "new-game").locator('input[name="opponents"]')).toHaveValue(number);
        await expect(sheet(page, "new-game").locator(".ng-opponent")).toHaveCount(Number(number));
      }
      // Closed where it was scrolled to, it opens at its top again.
      await sheet(page, "new-game").evaluate((node) => (node.scrollTop = node.scrollHeight));
      expect(await sheet(page, "new-game").evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
      // A page has Back where the desktop's dialog has Cancel.
      await sheet(page, "new-game").locator(".page-back").tap();
      await expect(sheet(page, "new-game")).toHaveCount(0);
      await page.locator('[data-menu-page="new-game"]').tap();
      await expect(sheet(page, "new-game")).toBeVisible();
      expect(await sheet(page, "new-game").evaluate((node) => node.scrollTop)).toBe(0);
      await sheet(page, "new-game").locator(".page-back").tap();
      await expect(sheet(page, "new-game")).toHaveCount(0);

      await page.locator('[data-menu-page="online"]').tap();
      await expect(sheet(page, "online")).toBeVisible();
      await sheet(page, "online").locator('input[name="profileName"]').fill("Maria");
      await sheet(page, "online").locator('[data-action="create"]').tap();
      await sheet(page, "create-table").locator('[data-action="create"]').tap();
      const lobby = sheet(page, "lobby");
      await expect(lobby).toBeVisible();
      // "Take this seat" is 44 tall in the page, as every control a finger has to hit: a touch 21 above or below its
      // middle lands on it.
      const take = lobby.locator('[data-action="take-seat"]:visible').first();
      await take.evaluate((node) => node.scrollIntoView({ block: "center" }));
      const middle = (await take.boundingBox())!;
      const lands = (y: number) =>
        page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest("[data-action]")?.getAttribute("data-action") ?? null, [middle.x + middle.width / 2, y]);
      expect(middle.height).toBeGreaterThanOrEqual(44);
      expect([await lands(middle.y + middle.height / 2 - 21), await lands(middle.y + middle.height / 2 + 21)]).toEqual(["take-seat", "take-seat"]);
      await lobby.locator('[data-action="fill"]').tap();
      await lobby.locator('[data-action="start"]:not(:disabled)').tap();
      await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
      await page.locator(".bidstrip:not([hidden]) .opt:not(:disabled), .hand .hcard.playable").first().waitFor();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  });
}

// What keeps a form from going ahead is said in the bar, beside the button, where the form is scrolled to: it is the whole
// of the line, in the window, with nothing over it, with the form at its top and at its foot. A form's line is its error, and the
// lobby's is its note.
async function sayingInView(form: Locator, said: string | RegExp, selector = ".ng-error"): Promise<void> {
  const line = form.locator(`.page-bar > ${selector}`);
  await expect(line).toHaveText(said);
  for (const to of [0, 1e6]) {
    await form.evaluate((node, y) => node.scrollTo(0, y), to);
    await expect(line).toBeInViewport({ ratio: 0.99 });
    const untouched = await line.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return hit !== null && node.contains(hit);
    });
    expect(untouched, `nothing is over the line with the form scrolled to ${to === 0 ? "its top" : "its foot"}`).toBe(true);
  }
}

for (const [width, height] of [
  [844, 390],
  [754, 247],
] as const) {
  test.describe(`the reason New Game, Create table and the lobby cannot go ahead, on a touch screen of ${width} by ${height}`, () => {
    test.use({ viewport: { width, height } });

    async function newGame(page: Page): Promise<Locator> {
      await page.goto("/");
      await keepSetup(page, { moreOptions: true });
      await page.reload();
      await page.locator('[data-menu-page="new-game"]').tap();
      const game = sheet(page, "new-game");
      await expect(game).toBeVisible();
      await unfold(game, "more");
      // The form is taller than the window, so that the foot of it is somewhere else than the top.
      expect(await game.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeGreaterThan(100);
      return game;
    }

    test("is in view in New Game with More options open: an empty name, a name used twice, and a refusal from the server", async ({ page }) => {
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      const game = await newGame(page);
      await game.locator('input[name="humanName"]').fill("");
      await sayingInView(game, "Every player needs a name.");
      await expect(game.locator('[data-action="deal"]')).toBeDisabled();

      await game.locator('input[name="humanName"]').fill("Hana");
      await game.locator('input[name="botName0"]').fill("Dan");
      await game.locator('input[name="botName1"]').fill("Dan");
      await sayingInView(game, "Two players cannot both be called Dan.");
      await expect(game.locator('[data-action="deal"]')).toBeDisabled();

      // A full-width A is another letter to the web app and the same name to the server, which says so when Deal is tapped.
      await game.locator('input[name="botName1"]').fill("Radu");
      await game.locator('input[name="humanName"]').fill("\uFF21na");
      await game.locator('input[name="botName0"]').fill("Ana");
      await expect(game.locator(".ng-error")).toHaveText("");
      await game.evaluate((node) => node.scrollTo(0, 1e6));
      await game.locator('[data-action="deal"]').tap();
      await expect(game.locator(".ng-error")).not.toHaveText("");
      await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
      await sayingInView(game, /./);
      // Deal is not grey: the refusal is the only thing that says why nothing happened.
      await expect(game.locator('[data-action="deal"]')).toBeEnabled();
      expect(problems).toEqual([]);
    });

    test("is in view in Create table: a name used twice", async ({ page }) => {
      await page.goto("/");
      await page.locator('[data-menu-page="online"]').tap();
      const online = sheet(page, "online");
      await online.locator('input[name="profileName"]').fill("Maria");
      await online.locator('[data-action="create"]').tap();
      const create = sheet(page, "create-table");
      await expect(create).toBeVisible();
      expect(await create.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeGreaterThan(100);
      for (const seat of [0, 1]) {
        await create.locator(`select[name="seatKind${seat}"]`).selectOption("ducking");
      }
      await create.locator('input[name="seatName0"]').fill("Maria");
      await sayingInView(create, "Two players cannot both be called Maria.");
      await expect(create.locator('[data-action="create"]')).toBeDisabled();

      await create.locator('input[name="seatName0"]').fill("Ana");
      await create.locator('input[name="seatName1"]').fill("ana");
      await sayingInView(create, "Two players cannot both be called ana.");
      await create.locator('input[name="seatName1"]').fill("Bea");
      await expect(create.locator(".ng-error")).toHaveText("");
      await expect(create.locator('[data-action="create"]')).toBeEnabled();
    });

    test("is in view in the lobby of a host: five open seats, two, one, and none once they are filled, with Start grey until then", async ({ page }) => {
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      await createTable(page, "Maria", { seats: 6, others: ["open", "open", "open", "open", "open"] });
      const lobby = sheet(page, "lobby");
      const start = lobby.locator('[data-action="start"]');
      const note = lobby.locator(".page-bar > .lobby-note");
      await expect(lobby.locator(":scope > .sheet-meta")).toBeHidden();
      expect(await lobby.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeGreaterThan(100);
      await expect(start).toBeDisabled();
      await sayingInView(lobby, "5 seats are still open: ask people to join, or fill them with computer players.", ".lobby-note");
      for (const seat of [1, 2, 3]) {
        await lobby.locator(`select[name="lobbySeat${seat}"]`).selectOption("ducking");
      }
      await sayingInView(lobby, "2 seats are still open: ask people to join, or fill them with computer players.", ".lobby-note");
      await expect(start).toBeDisabled();
      await lobby.locator('select[name="lobbySeat4"]').selectOption("ducking");
      await sayingInView(lobby, "One seat is still open: ask someone to join, or fill it with a computer player.", ".lobby-note");
      await expect(start).toBeDisabled();

      // Filled, the line is empty and takes no room, and Start can be tapped.
      await lobby.locator('[data-action="fill"]').tap();
      await expect(note).toHaveText("");
      expect(await note.evaluate((node) => [(node as HTMLElement).offsetWidth, (node as HTMLElement).offsetHeight])).toEqual([0, 0]);
      await expect(lobby.locator(":scope > .sheet-meta")).toBeHidden();
      await expect(start).toBeEnabled();
      await expect(start).toBeInViewport({ ratio: 0.99 });
      await start.tap();
      await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
      expect(problems).toEqual([]);
    });
  });
}

// A slider moves under a finger at once, also when the finger is there to scroll the form.
for (const [width, height, scroller] of [
  [844, 390, ".sheet"],
  [390, 844, ".ng-body"],
] as const) {
  test(`New Game scrolled by a finger on a slider keeps what was set, at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await keepSetup(page, { botSpeed: 2, moreOptions: true });
    await page.reload();
    await page.locator('[data-menu="new-game"], [data-menu-page="new-game"]').locator("visible=true").first().tap();
    const game = sheet(page, "new-game");
    const scrolls = scroller === ".sheet" ? game : game.locator(scroller);
    const top = () => scrolls.evaluate((node) => node.scrollTop);
    await game.locator('input[name="botName1"]').fill("Grandma");
    await game.locator('input[name="botName1"]').blur();

    const opponents = game.locator('input[name="opponents"]');
    const speed = game.locator('.sliders input[type="range"]').first();
    for (const [slider, by] of [
      [opponents, -60],
      [speed, 60],
    ] as const) {
      await slider.evaluate((node) => node.scrollIntoView({ block: "center" }));
      const before = await top();
      await swipe(page, slider, 0.96, by);
      await expect.poll(async () => Math.sign(before - (await top())), "the form scrolls").toBe(Math.sign(by));
      await expect(slider).toHaveValue("2");
    }
    await expect(game.locator(".ng-opponent")).toHaveCount(2);
    await expect(game.locator('input[name="botName1"]')).toHaveValue("Grandma");
  });
}

// A sheet taller than the window opens at its top under a mouse too: focusing its Deal button does not scroll to it. A
// mouse has the phone's table here, whose New Game is a page: the whole page scrolls under its bar.
test.describe("a small window under a mouse", () => {
  test.use({ viewport: { width: 740, height: 360 }, hasTouch: false, isMobile: false });

  // New Game with its sections open, whose page scrolls under its bar.
  async function openTall(page: Page): Promise<Locator> {
    await page.goto("/");
    await keepSetup(page, { moreOptions: true, technicalOptions: true });
    await page.reload();
    await page.locator('[data-menu-page="new-game"]').click();
    const newGame = sheet(page, "new-game");
    await expect(newGame).toBeVisible();
    return newGame;
  }

  const scrolled = (newGame: Locator) => newGame.evaluate((node) => [node.scrollTop, node.querySelector(".ng-body")!.scrollTop]);

  test("New Game opens at its top, with its Deal button focused and in view", async ({ page }) => {
    const newGame = await openTall(page);
    await expect(newGame.locator('[data-action="deal"]')).toBeFocused();
    await expect(newGame.locator('[data-action="deal"]')).toBeInViewport({ ratio: 0.99 });
    expect(await scrolled(newGame)).toEqual([0, 0]);
  });

  test("a sheet scrolled and closed opens at its top again", async ({ page }) => {
    const newGame = await openTall(page);
    await newGame.evaluate((node) => (node.scrollTop = node.scrollHeight));
    expect((await scrolled(newGame))[0]).toBeGreaterThan(0);
    // The title and Deal stay in the bar, where they are.
    await expect(newGame.locator(".sheet-title")).toBeInViewport({ ratio: 0.99 });
    await expect(newGame.locator('[data-action="deal"]')).toBeInViewport({ ratio: 0.99 });
    await newGame.locator(".page-back").click();
    await expect(newGame).toHaveCount(0);
    await page.locator('[data-menu-page="new-game"]').click();
    await expect(newGame).toBeVisible();
    expect(await scrolled(newGame)).toEqual([0, 0]);
  });
});

// An upright tablet where the compact table does not fit has the whole table, with the touch enlargements.
test.describe("a touch screen that has the desktop's whole table", () => {
  test.use({ viewport: { width: 820, height: 1180 } });

  test("a bid is 44 pixels from the next one under a finger, and a corner button is 44 tall", async ({ page }) => {
    await page.goto("/?solo=3&seed=7&speed=4");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await bids(page).first().waitFor();
    const centres = await bids(page).evaluateAll((buttons) =>
      buttons.map((button) => {
        const box = button.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width };
      }),
    );
    expect(centres.length).toBeGreaterThan(1);
    for (let at = 1; at < centres.length; at++) {
      expect(centres[at].x - centres[at - 1].x).toBeGreaterThanOrEqual(43.5);
    }
    // A touch 22 above or below the middle of a bid, and half the way to its neighbour, still lands on it. The two
    // touch areas meet there, and the browser rounds where to a pixel.
    const lands = (x: number, y: number) => page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest(".opt")?.textContent ?? null, [x, y]);
    // The strip takes no touch in its first moment.
    await expect.poll(() => lands(centres[0].x, centres[0].y)).toBe("0");
    expect(await lands(centres[0].x, centres[0].y - 21)).toBe("0");
    expect(await lands(centres[0].x, centres[0].y + 21)).toBe("0");
    expect(await lands(centres[0].x + 20, centres[0].y)).toBe("0");
    expect(await lands(centres[0].x + 22, centres[0].y)).not.toBeNull();

    const corner = await page.evaluate(() => {
      const box = document.querySelector('[data-button="history"]')!.getBoundingClientRect();
      const at = (y: number) => document.elementFromPoint(box.x + box.width / 2, y)?.closest("[data-button]")?.getAttribute("data-button") ?? null;
      // The button stands under the window's top edge, so its touch area grows downward: 43 down from its top.
      return { top: at(box.top + 2), foot: at(box.top + 43), over: at(box.top + 46) };
    });
    expect(corner).toEqual({ top: "history", foot: "history", over: null });
  });
});

// The compact table's buttons are drawn 48 tall, so that no enlargement is needed.
test.describe("a touch screen that has the compact table", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("a bid is 44 pixels from the next one, and a corner button is 48 tall, which a touch 46 below its top is on and one 50 below is not", async ({ page }) => {
    await page.goto("/?solo=3&seed=7&speed=4");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await expect(page.locator(".view")).toHaveAttribute("data-fit", "compact");
    await bids(page).first().waitFor();
    const centres = await bids(page).evaluateAll((buttons) =>
      buttons.map((button) => {
        const box = button.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      }),
    );
    expect(centres.length).toBeGreaterThan(1);
    for (let at = 1; at < centres.length; at++) {
      expect(centres[at].x - centres[at - 1].x).toBeGreaterThanOrEqual(43.5);
    }
    const corner = await page.evaluate(() => {
      const box = document.querySelector('[data-button="history"]')!.getBoundingClientRect();
      const at = (y: number) => document.elementFromPoint(box.x + box.width / 2, y)?.closest("[data-button]")?.getAttribute("data-button") ?? null;
      return { height: box.height, top: at(box.top + 2), foot: at(box.top + 46), under: at(box.top + 50) };
    });
    expect(corner).toEqual({ height: 48, top: "history", foot: "history", under: null });
  });
});

// The strip appears over the place of the round's Continue, and at once when you bid first: a second tap of a quick
// pair would place a bid, which cannot be taken back.
for (const [width, height] of [
  [390, 844],
  [1180, 820],
  [832, 384],
] as const) {
  test.describe(`a touch screen of ${width} by ${height} between two rounds`, () => {
    test.use({ viewport: { width, height } });

    test("a bid takes no touch in the strip's first moment, and takes one soon after", async ({ page }) => {
      await page.goto("/?solo=2&seed=7&speed=4&wait=1");
      await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
      await bids(page).first().waitFor();
      // The first two rounds deal one card each, so the bids stand in the same places in both.
      const box = (await bids(page).first().boundingBox())!;
      // A tap refused in that moment is tried again by Playwright, which first scrolls what a finger cannot.
      await expect(page.locator(".bidstrip")).toHaveCSS("pointer-events", "auto");
      await bids(page).first().tap();
      await playable(page).first().waitFor();
      await playWithOneTap(page, true);
      const next = sheet(page, "round").locator('[data-action="continue"]:not(:disabled)');
      await next.waitFor();

      // What a touch there lands on, from the first frame the strip is shown in until it is a bid.
      const landings = page.evaluate(
        ([x, y]) =>
          new Promise<(string | null)[]>((resolve) => {
            const found: (string | null)[] = [];
            const look = () => {
              if (document.querySelector(".bidstrip:not([hidden])") !== null) {
                found.push(document.elementFromPoint(x, y)?.closest(".opt")?.textContent ?? null);
              }
              if (found.at(-1) || found.length > 600) {
                resolve(found);
              } else {
                requestAnimationFrame(look);
              }
            };
            look();
          }),
        [box.x + box.width / 2, box.y + box.height / 2],
      );
      await next.tap();
      const found = await landings;
      expect(found[0]).toBeNull();
      expect(found.at(-1)).toBe("0");
    });
  });
}

test("the table asks for no zoom and no callout, and selects nothing, whatever is held down", async ({ page }) => {
  await page.goto("/?solo=3&seed=7&speed=4");
  await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
  const styles = await page.evaluate(() => {
    const view = getComputedStyle(document.querySelector(".view")!);
    return { action: view.touchAction, select: view.userSelect };
  });
  expect(styles.action).toBe("manipulation");
  expect(styles.select).toBe("none");
});

test.describe("a phone held upright", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("is asked to turn it, in the page's language, and is not when it is turned", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
    const hint = page.locator(".rotate-hint");
    await expect(hint).toBeVisible();
    // And the button for full screen, where the browser has it.
    await expect(hint).toContainText("Turn your phone sideways: the table needs the room.");
    // It does not stand in the way of a touch, and on the main menu it stands at the foot.
    expect(await hint.evaluate((node) => getComputedStyle(node).pointerEvents)).toBe("none");
    expect(await hint.evaluate((node) => window.innerHeight - node.getBoundingClientRect().bottom)).toBeLessThan(40);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(hint).toBeHidden();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(hint).toBeVisible();

    await page.goto("/?lang=ro");
    await expect(page.locator(".rotate-hint")).toContainText("Rotește telefonul: masa are nevoie de loc.");
  });

  // At a table the hint stands over it, under the corner panels, and is there while the bids are up too. Its button
  // takes a touch and nothing else of it does.
  for (const [width, height] of [
    [390, 844],
    [360, 640],
    [375, 553],
  ] as const) {
    test(`is asked at a table too, in view and clear of the bids and the corner panels, while you bid and after, at ${width} by ${height}`, async ({ page }) => {
      await page.addInitScript(() => {
        // A headless browser has no full screen to offer: a stand-in that counts the requests for it.
        Object.defineProperty(document, "fullscreenEnabled", { value: true, configurable: true });
        Object.assign(window, { __asked: 0 });
        Element.prototype.requestFullscreen = function () {
          (window as unknown as { __asked: number }).__asked += 1;
          return Promise.resolve();
        };
      });
      await page.setViewportSize({ width, height });
      await page.goto("/?solo=3&seed=7&speed=4");
      await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
      const hint = page.locator(".rotate-hint");
      await bids(page).first().waitFor();
      await expect(page.locator(".bidstrip")).toHaveAttribute("data-form", "below");

      // What the hint covers: no bid, no corner button and not the round panel. It stands under the corner panels.
      const covered = () =>
        page.evaluate(() => {
          const box = document.querySelector(".rotate-hint")!.getBoundingClientRect();
          const over = (node: Element) => {
            const other = node.getBoundingClientRect();
            return box.left < other.right && other.left < box.right && box.top < other.bottom && other.top < box.bottom;
          };
          const panels = Array.from(document.querySelectorAll(".corner-buttons .btn, .roundpanel"));
          return {
            bids: Array.from(document.querySelectorAll(".bidstrip:not([hidden]) .opt:not([hidden])")).filter(over).length,
            panels: panels.filter(over).length,
            under: Math.min(...panels.map((node) => box.top - node.getBoundingClientRect().bottom)),
            inView: box.left >= 0 && box.right <= window.innerWidth && box.top >= 0 && box.bottom <= window.innerHeight,
          };
        });
      await expect(hint).toBeVisible();
      expect(await covered()).toMatchObject({ bids: 0, panels: 0, inView: true });
      expect((await covered()).under).toBeGreaterThanOrEqual(0);

      // A touch on a bid lands on it, and not on the hint's button or a panel.
      const uncovered = () =>
        bids(page).evaluateAll((options) =>
          options.every((option) => {
            const box = option.getBoundingClientRect();
            return [0.1, 0.5, 0.9].every((part) => document.elementFromPoint(box.x + box.width / 2, box.y + box.height * part)?.closest(".opt") === option);
          }),
        );
      await expect.poll(uncovered).toBe(true);

      // The hint's button takes a touch, though the hint takes none.
      expect(await hint.evaluate((node) => getComputedStyle(node).pointerEvents)).toBe("none");
      await hint.locator('[data-action="fullscreen"]').tap();
      expect(await page.evaluate(() => (window as unknown as { __asked: number }).__asked)).toBe(1);

      await bids(page).first().tap();
      await playable(page).first().waitFor();
      await expect(hint).toBeVisible();
      expect(await covered()).toMatchObject({ bids: 0, panels: 0, inView: true });
    });
  }
});

test.describe("a narrow upright window with a mouse", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: false, isMobile: false });

  test("is not asked to turn anything", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
    await expect(page.locator(".rotate-hint")).toBeHidden();
  });
});
