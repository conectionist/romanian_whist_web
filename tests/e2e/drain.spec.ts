import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { sheet, tabTo } from "./keyboard";
import { originOf, visitor as ownVisitor, withServer as withOwnServer, type Running } from "./ownServer";

// A server of its own, so that stopping it is the test's to do: the one the other tests share stays up. It waits at
// most fifteen seconds for the games someone is at, which leaves a slow machine time to do all that the test asks
// of the page while the drain goes on.
const PORT = 8091;
const ORIGIN = originOf(PORT);
const DRAIN_MS = 15_000;

function withServer(more: Record<string, number>, body: (running: Running, keep: (context: BrowserContext) => void) => Promise<void>): Promise<void> {
  return withOwnServer(PORT, { drain_ms: DRAIN_MS, ...more }, body);
}

function visitor(browser: Browser): Promise<BrowserContext> {
  return ownVisitor(browser, PORT);
}

// The time of day as the banner writes it, in this machine's zone, which the browser shares.
const clock = (at: number) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });

// Every time of day the banner may name: it adds what is left of the drain to the moment the page was told, which was
// after the stop and not long after.
function nameableTimes(stopped: number): string[] {
  const times = new Set<string>();
  for (let at = stopped; at <= stopped + DRAIN_MS + 3000; at += 1000) {
    times.add(clock(at));
  }
  return [...times];
}

test("a restart is told in a banner, no new game starts, and the game someone is at is cut at the deadline", async ({ browser }) => {
  await withServer({}, async (running, keep) => {
    const player = await visitor(browser);
    keep(player);
    const game = await player.newPage();
    await game.goto("/?solo=4");
    await expect(game.locator("body")).toHaveAttribute("data-status", "at a table");
    await game.locator(".hand .hcard").first().waitFor();
    const banner = game.locator('.notice[data-kind="restart"]');
    await expect(banner).toHaveCount(0);

    const stopped = Date.now();
    running.process.kill("SIGTERM");

    // The game's page is told at once: until when the games in progress can go on, and that no new one starts.
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(/^The server is restarting\. Games in progress can go on until \d\d:\d\d\. No new game can start\.$/);
    expect(nameableTimes(stopped)).toContain((await banner.textContent())!.match(/until (\d\d:\d\d)/)![1]);
    // It is in the strip that a screen reader reads out as it is added, as the connection's notices are.
    await expect(game.locator('.notices[role="status"][aria-live="polite"] .notice[data-kind="restart"]')).toHaveCount(1);
    // The game goes on meanwhile.
    await expect(game.locator("body")).toHaveAttribute("data-status", "at a table");

    // A page that comes in during the drain is told right after its welcome, and shows it over the main menu.
    const late = await (await visitor(browser)).newPage();
    keep(late.context());
    await late.goto("/");
    await expect(late.locator("body")).toHaveAttribute("data-status", "at no table");
    await expect(late.locator('.notice[data-kind="restart"]')).toBeVisible();
    await expect(late.locator(".menu-page")).toBeVisible();

    // The server says so for a proxy or a monitor, and takes no new game.
    expect((await fetch(`${ORIGIN}/health`)).status).toBe(503);
    const refused = await (await visitor(browser)).newPage();
    keep(refused.context());
    await refused.goto("/?solo=2");
    await expect(refused.locator('.notice[data-kind="error"]')).toHaveText("The server is restarting and takes no new games just now.");

    // At the deadline the game is cut: the page shows the connection lost, and the banner, which was about a connection
    // that is gone, is gone with it.
    await expect.poll(async () => game.locator("body").getAttribute("data-status"), { timeout: DRAIN_MS + 15_000 }).toMatch(/^(closed|connecting)$/);
    await expect(game.locator('.notice[data-notice="connection"]')).toHaveText("The connection was lost. Trying again…");
    await expect(banner).toHaveCount(0);

    // And the server leaves of its own accord, with no failure.
    const left = await Promise.race([running.exited, new Promise<null>((resolve) => setTimeout(() => resolve(null), 20_000))]);
    expect(left).toEqual({ code: 0, signal: null });
  });
});

const banner = (page: Page) => page.locator('.notice[data-kind="restart"]');
const roomOf = (page: Page) => page.evaluate(() => document.querySelector<HTMLElement>(".window")!.style.getPropertyValue("--banner-room"));

// The web app's connection, through a route that can close it while the server is stopping, and lets the web app come back
// to the same server, and that can make the next restart it is told of end later.
async function viaRoute(page: Page): Promise<{ drop(): Promise<void>; told(): number; laterBy(ms: number): void }> {
  const routes: { close(): Promise<void> }[] = [];
  let told = 0;
  let later = 0;
  await page.routeWebSocket(/\/ws$/, (route) => {
    const server = route.connectToServer();
    routes.push(route);
    server.onMessage((message) => {
      const parsed = JSON.parse(String(message)) as { type: string; deadline?: number };
      if (parsed.type !== "restarting") {
        route.send(message);
        return;
      }
      told += 1;
      route.send(JSON.stringify({ ...parsed, deadline: (parsed.deadline ?? 0) + later }));
    });
  });
  return { drop: () => routes[routes.length - 1].close(), told: () => told, laterBy: (ms) => void (later = ms) };
}

// The connection goes and comes back, and the web app has been welcomed and told what the server tells it again when it is.
async function dropAndWait(page: Page, route: Awaited<ReturnType<typeof viaRoute>>): Promise<void> {
  const body = page.locator("body");
  const before = route.told();
  await route.drop();
  await expect(page.locator('.notice[data-notice="connection"]')).toHaveText("The connection was lost. Trying again…");
  // The banner was about the connection that is gone.
  await expect(banner(page)).toHaveCount(0);
  await expect.poll(route.told, { timeout: 15_000 }).toBe(before + 1);
  // The sync comes after the word of the restart, so it is in by the time the web app is at no table again.
  await expect(body).toHaveAttribute("data-status", "at no table", { timeout: 15_000 });
  await expect(page.locator('.notice[data-notice="connection"]')).toHaveCount(0);
}

test("the banner's X puts it away, by a click or a key, for the rest of that restart, over a connection that drops, and a reload brings it back", async ({ browser }) => {
  test.setTimeout(180_000);
  // Long enough for all that is done here, on a slow machine too. A game someone is at keeps the server up while the others
  // come and go.
  await withServer({ drain_ms: 150_000 }, async (running, keep) => {
    const holder = await (await visitor(browser)).newPage();
    keep(holder.context());
    await holder.goto("/?solo=2");
    await expect(holder.locator("body")).toHaveAttribute("data-status", "at a table");
    const player = await (await visitor(browser)).newPage();
    keep(player.context());
    await player.goto("/?solo=4");
    await expect(player.locator("body")).toHaveAttribute("data-status", "at a table");
    await player.locator(".hand .hcard").first().waitFor();

    running.process.kill("SIGTERM");

    // Over the table: the X is an icon with a name and with no letters, so the banner's words are still only its own.
    await expect(banner(player)).toBeVisible();
    const cross = banner(player).locator(".notice-close");
    await expect(cross).toHaveAccessibleName("Close");
    await expect(cross).toHaveAccessibleDescription(/^The server is restarting\./);
    await expect(banner(player)).toHaveText(/^The server is restarting\. Games in progress can go on until \d\d:\d\d\. No new game can start\.$/);
    expect(await roomOf(player)).not.toBe("");
    await cross.click();
    await expect(banner(player)).toHaveCount(0);
    expect(await roomOf(player)).toBe("");
    await expect(player.locator("body")).toHaveAttribute("data-status", "at a table");

    // A reload is a new visit: it is shown again, over the table and with a sheet up. Tab reaches the X as it reaches the
    // notices' other buttons, and a key on it puts it away and gives the keyboard back to the sheet.
    await player.reload();
    await expect(banner(player)).toBeVisible();
    await expect(player.locator("body")).toHaveAttribute("data-status", "at a table");
    await player.locator(".hand .hcard").first().waitFor();
    await player.keyboard.press("Escape");
    const pause = sheet(player, "pause");
    await expect(pause).toBeVisible();
    await expect(pause.locator('[data-action="resume"]')).toBeFocused();
    // A screen reader is not kept to the sheet while the X is beside it.
    await expect(pause).toHaveAttribute("aria-modal", "false");
    await tabTo(player, ".notice-close");
    await player.keyboard.press("Enter");
    await expect(banner(player)).toHaveCount(0);
    expect(await roomOf(player)).toBe("");
    await expect(pause).toHaveAttribute("aria-modal", "true");
    await expect(pause).toBeVisible();
    await expect(pause.locator('[data-action="resume"]')).toBeFocused();

    // Space does it as well, with the pause menu up again, which the server holds.
    await player.reload();
    await expect(banner(player)).toBeVisible();
    await expect(player.locator("body")).toHaveAttribute("data-status", "at a table");
    await player.locator(".hand .hcard").first().waitFor();
    await expect(pause).toBeVisible();
    await tabTo(player, ".notice-close");
    await player.keyboard.press("Space");
    await expect(banner(player)).toHaveCount(0);

    // Someone who comes in during the drain, at the main menu, which makes room for the banner and gives it back.
    const late = await (await visitor(browser)).newPage();
    keep(late.context());
    const route = await viaRoute(late);
    await late.goto("/");
    await expect(late.locator("body")).toHaveAttribute("data-status", "at no table");
    await expect(banner(late)).toBeVisible();
    const flag = late.locator('[data-menu-page="language"]');
    const lowered = (await flag.boundingBox())!.y;
    // A banner that is not put away goes with the connection and comes back with it.
    await dropAndWait(late, route);
    await expect(banner(late)).toBeVisible();

    await banner(late).locator(".notice-close").click();
    await expect(banner(late)).toHaveCount(0);
    expect(await roomOf(late)).toBe("");
    await expect.poll(async () => (await flag.boundingBox())!.y).toBeLessThan(lowered);
    // A connection that drops and comes back is told of the same restart again, and it stays away.
    await dropAndWait(late, route);
    await expect(banner(late)).toHaveCount(0);
    expect(await roomOf(late)).toBe("");

    // A reload brings it back, and so does a restart that ends more than a minute later than the one put away.
    await late.reload();
    await expect(banner(late)).toBeVisible();
    await banner(late).locator(".notice-close").focus();
    await late.keyboard.press("Enter");
    await expect(banner(late)).toHaveCount(0);
    // With no sheet there is nothing to give the keyboard to: it is on the body, as it is when a notice's other button goes.
    expect(await late.evaluate(() => document.activeElement === document.body)).toBe(true);
    route.laterBy(5 * 60_000);
    await dropAndWait(late, route);
    await expect(banner(late)).toBeVisible();
    await expect(banner(late)).toContainText("No new game can start.");
    await expect.poll(async () => (await flag.boundingBox())!.y).toBeCloseTo(lowered, 0);

    // A click on the X leaves the keyboard in the field someone types in: the rest of the name goes on there.
    await late.locator('[data-menu-page="online"]').click();
    const name = sheet(late, "online").locator('input[name="profileName"]');
    await name.fill("Dan");
    await banner(late).locator(".notice-close").click();
    await expect(banner(late)).toHaveCount(0);
    await late.keyboard.type("iel");
    await expect(name).toHaveValue("Daniel");
  });
});

test("a server that runs as many games as it may says so in words, to the page that asks for one more", async ({ browser }) => {
  await withServer({ max_running_games: 1 }, async (_running, keep) => {
    const first = await (await visitor(browser)).newPage();
    keep(first.context());
    await first.goto("/?solo=4");
    await expect(first.locator("body")).toHaveAttribute("data-status", "at a table");

    const second = await (await visitor(browser)).newPage();
    keep(second.context());
    await second.goto("/?solo=4");
    await expect(second.locator('.notice[data-kind="error"]')).toHaveText("The server has as many games or tables as it can take. Try again in a few minutes.");
    await expect(second.locator("body")).toHaveAttribute("data-status", "at no table");
  });
});
