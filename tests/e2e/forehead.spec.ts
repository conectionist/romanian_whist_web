import { expect, test, type Page } from "@playwright/test";
import { createTable, joinByLink, sheet } from "./online";
import { NOTICE, answer, keepSetup, readNotice, waitForTurn } from "./support";

// The notice that opens each Forehead round the player is in, and the hold behind it: the server and the computer players go
// on, and the player's own view waits until OK is pressed.

const SOLO = "/?solo=3&seed=7&speed=4&forehead=all";
const strip = (page: Page) => page.locator(".bidstrip:not([hidden])");
const notice = (page: Page) => page.locator(NOTICE);
const bubbles = (page: Page) => page.locator(".bubble:not([hidden])");
const pillOf = (page: Page, name: string) => page.locator(".seat:not([hidden])", { has: page.locator(".name-text", { hasText: name }) }).locator(".pill");

// The messages a page has been sent, read off its connection.
interface Heard {
  kinds: string[];
}

function listen(page: Page): Heard {
  const heard: Heard = { kinds: [] };
  page.on("websocket", (socket) =>
    socket.on("framereceived", (frame) => {
      const message = JSON.parse(String(frame.payload)) as { type: string; event?: { kind: string; seat?: number } };
      heard.kinds.push(message.type === "game" ? `${message.event?.kind}${message.event?.seat ?? ""}` : message.type);
    }),
  );
  return heard;
}

// Bob hosts a table of three with Alice and a computer player, and bids first, so that Alice's notice is up with Bob's bid
// waiting behind it. Every one-card round is a Forehead round.
async function aliceBehindBob(browser: Parameters<typeof joinByLink>[0], bob: Page, options: { timer?: string } = {}) {
  const code = await createTable(bob, "Bob", { seats: 3, others: ["open", "computer"], allOnesForehead: true, speed: "fastest", ...options });
  const heard: Heard = { kinds: [] };
  const alice = await joinByLink(browser, code, "Alice", (page) => Object.assign(heard, listen(page)));
  await sheet(bob, "lobby").locator('[data-action="start"]').click();
  await expect(alice.page.locator("body")).toHaveAttribute("data-status", "at a table");
  return { alice: alice.page, context: alice.context, heard };
}

test.describe("with nothing moving", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("whist.pace", "off"));
  });

  test("a Forehead round opens with a notice on the felt, and nothing is asked until OK is pressed", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.goto(SOLO);
    await expect(notice(page)).toBeVisible();
    await expect(notice(page).locator(".notice-title")).toHaveText("Forehead round");
    await expect(notice(page).locator(".notice-body")).toHaveText("You see everyone's card but your own. Hover over a player, or their card on the table, to see it larger.");
    await expect(notice(page).locator(".notice-ok")).toHaveText("OK");
    // A group named by its title, and no dialog: the cards it talks about can be pointed at while it is up.
    await expect(notice(page)).toHaveAttribute("role", "group");
    await expect(notice(page)).toHaveAccessibleName("Forehead round");
    await expect(notice(page)).not.toHaveAttribute("aria-modal", /.*/);
    expect(await notice(page).evaluate((node) => node.closest('[role="dialog"], dialog'))).toBeNull();
    // On the felt, as wide as the bid strip at the most, and over the panels.
    const box = await notice(page).boundingBox();
    const felt = await page.locator(".felt").boundingBox();
    expect(box!.x).toBeGreaterThan(felt!.x);
    expect(box!.x + box!.width).toBeLessThan(felt!.x + felt!.width);
    expect(box!.y).toBeGreaterThan(felt!.y);
    expect(box!.y + box!.height).toBeLessThan(felt!.y + felt!.height);
    // Nothing to answer, and the other players' cards are in sight.
    await expect(strip(page)).toHaveCount(0);
    await expect(page.locator(".rack-card.face")).toHaveCount(2);

    await readNotice(page);
    await expect(strip(page)).toBeVisible();
    await answer(page);
    expect(problems).toEqual([]);
  });

  test("a bid before yours has reached the browser and is not shown until OK is pressed, and then it is", async ({ page: bob, browser }) => {
    test.setTimeout(60_000);
    const { alice, context, heard } = await aliceBehindBob(browser, bob);
    await expect(notice(alice)).toBeVisible();
    await readNotice(bob);
    await answer(bob);

    // Bob's bid is on Alice's connection, behind the notice.
    await expect.poll(() => heard.kinds.includes("betPlaced0")).toBe(true);
    await expect(notice(alice)).toBeVisible();
    await expect(strip(alice)).toHaveCount(0);
    await expect(bubbles(alice)).toHaveCount(0);
    await expect(pillOf(alice, "Bob")).toHaveText("?/?");

    await readNotice(alice);
    await expect(strip(alice)).toBeVisible();
    await expect(pillOf(alice, "Bob")).toHaveText("0/0");
    await answer(alice);
    await context.close();
  });

  for (const how of ["Enter", "Space"] as const) {
    test(`${how} presses OK where the keyboard is on nothing`, async ({ page }) => {
      await page.goto(SOLO);
      await expect(notice(page)).toBeVisible();
      await expect(page.locator(".notice-ok")).not.toBeFocused();
      // A press in the first 0.4 seconds does nothing, so one that comes too soon is pressed again.
      await expect(async () => {
        await page.keyboard.press(how === "Space" ? " " : "Enter");
        await expect(notice(page)).toHaveCount(0, { timeout: 500 });
      }).toPass({ timeout: 10_000 });
      await expect(strip(page)).toBeVisible();
    });
  }

  test("Enter and Space are the control's own where the keyboard is on a control", async ({ page }) => {
    await page.goto(SOLO);
    await expect(notice(page)).toBeVisible();
    // On the table's menu bar the key is the control's own.
    await page.locator('[data-menu="settings"]').focus();
    await page.waitForTimeout(500);
    await page.keyboard.press("Enter");
    await expect(page.locator('.sheet[data-sheet="settings"]:not([hidden])')).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(notice(page)).toBeVisible();
    await page.locator('[data-menu="settings"]').focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("Escape");
    await readNotice(page);
    await expect(strip(page)).toBeVisible();
  });

  test("a press in the first 0.4 seconds does nothing, so that a double press on Continue cannot close it unread", async ({ page }) => {
    // The press is made in the task that sees the notice open.
    await page.addInitScript(() => {
      const pressed: boolean[] = [];
      (window as unknown as { early: boolean[] }).early = pressed;
      new MutationObserver((_, watcher) => {
        const notice = document.querySelector<HTMLElement>(".forehead-notice:not([hidden])");
        if (notice !== null) {
          watcher.disconnect();
          notice.querySelector<HTMLElement>(".notice-ok")!.click();
          window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
          document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
          pressed.push(document.querySelector(".forehead-notice:not([hidden])") === null);
        }
      }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden"] });
    });
    await page.goto(SOLO);
    await expect(notice(page)).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { early: boolean[] }).early)).toEqual([false]);
    await page.waitForTimeout(500);
    await expect(notice(page)).toBeVisible();
    await readNotice(page);
    await expect(strip(page)).toBeVisible();
  });

  test("a watched game has no notice, and plays through its Forehead round", async ({ page }) => {
    test.setTimeout(60_000);
    // The notice is never shown, not even for a moment: the game would go on without it, as a message that cannot wait ends it.
    // What the round panel first said is kept too: the fastest computer players are past the first round before a test
    // can look at it.
    await page.addInitScript(() => {
      const seen = window as unknown as { noticeSeen: boolean; firstRound?: string };
      new MutationObserver(() => {
        if (document.querySelector(".forehead-notice:not([hidden])") !== null) {
          seen.noticeSeen = true;
        }
        seen.firstRound ??= document.querySelector(".rp-round")?.textContent || undefined;
      }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden"] });
    });
    await page.goto("/");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
    await keepSetup(page, { spectator: true, allOneCardForehead: true, botSpeed: 4, waitAfterRound: false, bots: [
      { name: "Ana", gender: "female", level: "low-risk" },
      { name: "Bogdan", gender: "male", level: "ducking" },
    ] });
    await page.reload();
    await page.locator('[data-menu-page="new-game"]').click();
    await sheet(page, "new-game").getByRole("button", { name: "Deal" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    // The first round is a Forehead round, shown with the others' cards; the game goes past it with no one to read a notice.
    await expect(page.locator(".rp-round")).toHaveText(/Round (?!1 of)\d+ of/, { timeout: 30_000 });
    expect(await page.evaluate(() => (window as unknown as { firstRound?: string }).firstRound ?? "")).toContain("Round 1 of");
    await expect(page.locator(".forehead-notice")).toBeHidden();
    await expect(notice(page)).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { noticeSeen?: boolean }).noticeSeen === true)).toBe(false);
  });

  test("a reload while it is up brings it back, with nothing asked", async ({ page }) => {
    await page.goto(SOLO);
    await expect(notice(page)).toBeVisible();
    await page.reload();
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await expect(notice(page)).toBeVisible();
    await expect(strip(page)).toHaveCount(0);
    await readNotice(page);
    await expect(strip(page)).toBeVisible();
  });

  test("a connection lost while it is up brings it back; once it is read, a connection lost does not", async ({ page }) => {
    const routes: { close(): Promise<void> }[] = [];
    await page.routeWebSocket(/\/ws$/, (route) => {
      route.connectToServer();
      routes.push(route);
    });
    await page.goto(SOLO);
    await expect(notice(page)).toBeVisible();

    await routes[routes.length - 1].close();
    await expect(page.locator('.notice[data-notice="connection"]')).toBeVisible();
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table", { timeout: 15_000 });
    await expect(page.locator('.notice[data-notice="connection"]')).toHaveCount(0, { timeout: 15_000 });
    await expect(notice(page)).toBeVisible();
    await expect(strip(page)).toHaveCount(0);

    await readNotice(page);
    await expect(strip(page)).toBeVisible();
    const connections = routes.length;
    await routes[routes.length - 1].close();
    await expect.poll(() => routes.length, { timeout: 15_000 }).toBeGreaterThan(connections);
    await expect(page.locator('.notice[data-notice="connection"]')).toHaveCount(0, { timeout: 15_000 });
    await expect(strip(page)).toBeVisible();
    await expect(notice(page)).toHaveCount(0);
  });

  test("a setting changed while it is up is kept: Settings opens with it, and a second change does not undo it", async ({ page }) => {
    const sent: { botSpeed: number; waitAfterRound: boolean }[] = [];
    page.on("websocket", (socket) =>
      socket.on("framesent", (frame) => {
        const message = JSON.parse(String(frame.payload)) as { type: string; settings: { botSpeed: number; waitAfterRound: boolean } };
        if (message.type === "updateSettings") {
          sent.push(message.settings);
        }
      }),
    );
    await page.goto(SOLO);
    await expect(notice(page)).toBeVisible();
    const speed = sheet(page, "settings").locator('input[type="range"]').first();
    await page.locator('[data-menu="settings"]').click();
    await speed.focus();
    await page.keyboard.press("Home");
    const slowest = await speed.inputValue();
    await expect.poll(() => sent.length).toBe(1);
    await page.keyboard.press("Escape");
    await expect(sheet(page, "settings")).toHaveCount(0);

    await page.locator('[data-menu="settings"]').click();
    await expect(speed).toHaveValue(slowest);
    await sheet(page, "settings").locator('input[type="checkbox"]').first().click();
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[1].botSpeed).toBe(sent[0].botSpeed);
    expect(sent[1].waitAfterRound).toBe(!sent[0].waitAfterRound);
    await page.keyboard.press("Escape");
    await expect(notice(page)).toBeVisible();
    await readNotice(page);
    await expect(strip(page)).toBeVisible();
  });

  test("a screen reader is told that OK must be pressed, when the round starts and when a reload brings it back", async ({ page }) => {
    await page.goto(SOLO);
    await expect(notice(page)).toBeVisible();
    const said = page.locator('[role="log"][aria-live="polite"]');
    await expect(said).toContainText("You see everyone's card but your own. Press OK to bid.");
    await page.reload();
    await expect(notice(page)).toBeVisible();
    await expect(said).toHaveText("Forehead round. You see everyone's card but your own. Press OK to bid.");
    await readNotice(page);
    await expect(said).toContainText("Your bid.");
  });

  test("Main menu, New Game and Exit are not held behind it", async ({ page }) => {
    await page.goto(SOLO);
    await expect(notice(page)).toBeVisible();
    // Exit asks to leave, and the main menu is where it goes.
    await page.locator('[data-menu="exit"]').click();
    await sheet(page, "pause").getByRole("button", { name: "Main menu" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
    await expect(page.locator(".menu-page")).toBeVisible();
    await expect(notice(page)).toHaveCount(0);

    // New Game over a game with the notice up deals the next one, which has none: it is a plain round.
    await page.goto(SOLO);
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await expect(notice(page)).toBeVisible();
    await page.locator('[data-menu="new-game"]').click();
    await sheet(page, "new-game").getByRole("button", { name: "Deal" }).click();
    await expect(page.locator(".rp-round")).toHaveText("Round 1 of 26");
    await expect(notice(page)).toHaveCount(0);
    await waitForTurn(page);
    await expect(strip(page)).toBeVisible();
  });

  test("the next solo game opens with it again, though its game and its round have the numbers of the last", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
    await keepSetup(page, { allOneCardForehead: true, waitAfterRound: false });
    await page.goto(SOLO);
    await expect(notice(page)).toBeVisible();
    await readNotice(page);
    await waitForTurn(page);
    await page.locator('[data-menu="new-game"]').click();
    await sheet(page, "new-game").getByRole("button", { name: "Deal" }).click();
    await expect(notice(page)).toBeVisible();
    await expect(page.locator(".rp-round")).toContainText("Round 1 of");
    await readNotice(page);
    await waitForTurn(page);
    await expect(strip(page)).toBeVisible();
  });

  test("leaving an online table is not held behind it", async ({ page: bob, browser }) => {
    test.setTimeout(60_000);
    const { alice, context } = await aliceBehindBob(browser, bob);
    await expect(notice(alice)).toBeVisible();
    await readNotice(bob);
    await answer(bob);
    await alice.locator('[data-menu="exit"]').click();
    await sheet(alice, "leave").getByRole("button", { name: "Leave table" }).click();
    await expect(alice.locator("body")).toHaveAttribute("data-status", "at no table");
    await expect(alice.locator(".menu-page")).toBeVisible();
    await expect(notice(alice)).toHaveCount(0);
    await context.close();
  });

  test("with a turn timer it closes by itself when half the time to bid is gone, and the bid can still be made", async ({ page: bob, browser }) => {
    test.setTimeout(60_000);
    const { alice, context } = await aliceBehindBob(browser, bob, { timer: "10000" });
    await expect(notice(alice)).toBeVisible();
    await readNotice(bob);
    await answer(bob);
    const asked = Date.now();
    await expect(notice(alice)).toHaveCount(0, { timeout: 9000 });
    const read = Date.now() - asked;
    // Half of 10 seconds from when the question arrived, which was just before Bob's bid was seen.
    expect(read).toBeGreaterThan(3500);
    expect(read).toBeLessThan(7000);
    // The waiting bid is shown at once, and the strip is up with at least half the time left.
    await expect(pillOf(alice, "Bob")).toHaveText("0/0");
    await expect(strip(alice)).toBeVisible();
    const seconds = await alice.locator('.seat.active .presence[data-state="timer"]').textContent();
    expect(Number(/\d+/.exec(seconds ?? "")?.[0] ?? 0)).toBeGreaterThanOrEqual(4);
    await answer(alice);
    await expect(alice.locator(".seat.active .name-text")).not.toHaveText("Alice");
    await context.close();
  });
});

// The bids made while the notice was read come one after another, as they were made, which needs a table that moves. Each keeps
// the gap it arrived after the one before it, and no more than a second.
test("the bids that waited come one after another, at the pace they were made, once OK is pressed", async ({ page: bob, browser }) => {
  test.setTimeout(90_000);
  const code = await createTable(bob, "Bob", { seats: 3, others: ["computer", "open"], allOnesForehead: true, speed: "slowest" });
  const heard: Heard = { kinds: [] };
  const alice = await joinByLink(browser, code, "Alice", (page) => {
    Object.assign(heard, listen(page));
    void page.addInitScript(() => window.localStorage.setItem("whist.pace", "normal"));
  });
  await sheet(bob, "lobby").locator('[data-action="start"]').click();
  await expect(alice.page.locator("body")).toHaveAttribute("data-status", "at a table");
  // Bob reads for longer than a second, so that his bid arrives more than that after the round began; the computer player's
  // beat, at this speed, is more than a second too, so that Alice's own question comes that long after its bid.
  await readNotice(bob);
  await bob.waitForTimeout(1300);
  await answer(bob);
  await expect.poll(() => heard.kinds.includes("prompt"), { timeout: 20_000 }).toBe(true);
  await expect(notice(alice.page)).toBeVisible();
  await expect(strip(alice.page)).toHaveCount(0);
  await expect(pillOf(alice.page, "Bob")).toHaveText("?/?");

  await alice.page.evaluate(() => {
    const seen: Record<string, number> = {};
    const start = performance.now();
    new MutationObserver(() => {
      for (const seat of document.querySelectorAll(".seat:not([hidden])")) {
        const name = seat.querySelector(".name-text")?.textContent ?? "";
        if (/^\d\/\d$/.test(seat.querySelector(".pill")?.textContent ?? "") && seen[name] === undefined) {
          seen[name] = performance.now() - start;
        }
      }
      if (document.querySelector(".bidstrip:not([hidden])") !== null && seen.strip === undefined) {
        seen.strip = performance.now() - start;
      }
    }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
    (window as unknown as { seen: typeof seen }).seen = seen;
  });
  await readNotice(alice.page);
  await expect(strip(alice.page)).toBeVisible();
  const seen = await alice.page.evaluate(() => (window as unknown as { seen: Record<string, number> }).seen);
  expect(seen.Bob).toBeDefined();
  const bids = Object.entries(seen).filter(([name]) => name !== "strip");
  expect(bids.length).toBe(2);
  const first = Math.min(...bids.map(([, at]) => at));
  // Bob's bid came a second after his question was asked, the computer player's with it, and Alice's question a second later.
  expect(first).toBeGreaterThan(800);
  expect(first).toBeLessThan(1600);
  expect(seen.strip - first).toBeGreaterThan(800);
  expect(seen.strip - first).toBeLessThan(1700);
  await alice.context.close();
});

// A touch screen: the notice says only its first sentence, OK is pressed by a tap, and it is at least 44 pixels each way.
test.describe("under a finger", () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test("the notice has its first sentence only, and an OK of 44 pixels that a tap presses", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("whist.pace", "off"));
    await page.goto(SOLO);
    await expect(notice(page)).toBeVisible();
    await expect(notice(page).locator(".notice-body")).toHaveText("You see everyone's card but your own.");
    const ok = (await notice(page).locator(".notice-ok").boundingBox())!;
    expect(ok.width).toBeGreaterThanOrEqual(44);
    expect(ok.height).toBeGreaterThanOrEqual(44);
    await expect(async () => {
      const box = (await notice(page).locator(".notice-ok").boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await expect(notice(page)).toHaveCount(0, { timeout: 500 });
    }).toPass({ timeout: 10_000 });
    await expect(strip(page)).toBeVisible();
  });
});

// The phone's table has the first sentence for a mouse too, and its notice is where it covers no card, name or button.
test.describe("on the phone's table", () => {
  test.use({ viewport: { width: 832, height: 384 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test("the notice is tapped away", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("whist.pace", "off"));
    await page.goto(SOLO);
    await expect(notice(page)).toBeVisible();
    await expect(page.locator(".view")).toHaveClass(/phone/);
    await expect(notice(page).locator(".notice-body")).toHaveText("You see everyone's card but your own.");
    // A touch anywhere on the notice is its own, and reaches nothing under it.
    const body = (await notice(page).locator(".notice-body").boundingBox())!;
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest(".forehead-notice") !== null, [body.x + body.width / 2, body.y + body.height / 2]);
    expect(hit).toBe(true);
    await expect(async () => {
      const box = (await notice(page).locator(".notice-ok").boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await expect(notice(page)).toHaveCount(0, { timeout: 500 });
    }).toPass({ timeout: 10_000 });
    await expect(strip(page)).toBeVisible();
  });
});
