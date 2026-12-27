import { expect, test, type BrowserContext, type ConsoleMessage, type Page, type Route } from "@playwright/test";
import { policyFor } from "../../tools/smoke.mjs";
import { reportedPath } from "../rybbit";
import { sheet } from "./online";
import { answer } from "./support";

// The Rybbit these tests name is a stand-in that they answer for themselves. No browser here reaches a real one.
const SCRIPT_URL = "https://rybbit.example.org/api/script.js";
const TRACK_URL = "https://rybbit.example.org/api/track";
const SETTINGS = { siteId: "site-1", scriptUrl: SCRIPT_URL };
const SOLO = "/?solo=4&speed=4";

// What the stand-in notes of how it was run, before it sends a visit, as Rybbit does.
const COUNTS = `
  const script = document.currentScript;
  window.counted = {
    ...script.dataset,
    afterLoad: performance.getEntriesByType("navigation")[0].loadEventStart > 0,
    asking: document.querySelector(".lang-page") !== null,
  };
  fetch(new URL("track", script.src), { method: "POST", body: "{}" });
`;

// What the stand-in would send at each later change of the address, as Rybbit does.
const FOLLOWS = `
  ${reportedPath.toString()}
  const masks = JSON.parse(document.currentScript.dataset.maskPatterns);
  window.reports = [];
  const report = () => window.reports.push(reportedPath(location.pathname, location.hash, masks));
  addEventListener("popstate", report);
  addEventListener("hashchange", report);
`;

// Chromium takes a document the test has answered for to be from outside this machine, and would refuse it the
// WebSocket to the test server.
test.beforeEach(async ({ context, browserName }) => {
  if (browserName === "chromium") {
    await context.grantPermissions(["local-network-access"]);
  }
});

type Answer = (route: Route) => Promise<void> | void;

const json = (body: unknown): Answer => (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
const script = (body: string): Answer => (route) => route.fulfill({ contentType: "text/javascript", body });
// A request that is held and never answered.
const never: Answer = () => {};

// What a deployment with these settings does: /analytics.json says them, and the policy lets their Rybbit in. The test
// server's own policy lets in no other origin, so the document is given the one that goes with the settings.
async function deployed(context: BrowserContext, origin: string, rybbit: Answer = script(COUNTS)): Promise<void> {
  await context.route(
    (url) => url.origin === origin,
    async (route) => {
      if (route.request().resourceType() !== "document") {
        await route.fallback();
        return;
      }
      const response = await route.fetch();
      await route.fulfill({ response, headers: { ...response.headers(), "content-security-policy": policyFor(SETTINGS) } });
    },
  );
  await context.route("**/analytics.json", json(SETTINGS));
  await context.route(SCRIPT_URL, rybbit);
  await context.route(TRACK_URL, (route) => route.fulfill({ status: 204, headers: { "access-control-allow-origin": origin } }));
}

interface Said {
  // What the web app says of analytics.
  ours: string[];
  // Every other error, of a script or of the console, but for the browser's own word that a request of analytics failed.
  others: string[];
  // Every request for the settings or to Rybbit.
  asked: string[];
  violations(): Promise<string[]>;
}

const ofAnalytics = (url: string) => url.startsWith("https://rybbit.example.org/") || url.endsWith("/analytics.json");

// WebKit calls the viewport's interactive-widget, which it does not know, an error.
async function watch(page: Page): Promise<Said> {
  const said: Said = {
    ours: [],
    others: [],
    asked: [],
    violations: () => page.evaluate(() => (window as unknown as { violations: string[] }).violations),
  };
  page.on("console", (message: ConsoleMessage) => {
    if (message.text().startsWith("Analytics is off")) {
      said.ours.push(`${message.type()}: ${message.text()}`);
    } else if (message.type() === "error" && !ofAnalytics(message.location().url) && !message.text().startsWith("Viewport argument key")) {
      said.others.push(message.text());
    }
  });
  page.on("pageerror", (error) => said.others.push(error.message));
  page.on("request", (request) => {
    if (ofAnalytics(request.url())) {
      said.asked.push(new URL(request.url()).pathname);
    }
  });
  await page.addInitScript(() => {
    window.localStorage.setItem("whist.pace", "off");
    const seen: string[] = [];
    (window as unknown as { violations: string[] }).violations = seen;
    document.addEventListener("securitypolicyviolation", (event) => seen.push(`${event.violatedDirective}: ${event.blockedURI}`));
  });
  return said;
}

const counted = (page: Page) => page.evaluate(() => (window as unknown as { counted?: Record<string, unknown> }).counted ?? null);
const reports = (page: Page) => page.evaluate(() => (window as unknown as { reports?: string[] }).reports ?? null);
const MASKS = '["/","/index.html","/t/*","/**"]';

// The web app starts, deals a solo game and takes a move.
async function playsOn(page: Page): Promise<void> {
  await page.goto(SOLO);
  await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
  await answer(page);
}

async function about(page: Page): Promise<void> {
  await page.locator('[data-menu-page="about"]').click();
  await expect(sheet(page, "about")).toBeVisible();
}

async function menu(page: Page, path = "/"): Promise<void> {
  await page.goto(path);
  await expect(page.locator(".menu-page")).toBeVisible();
}

const privacy = (page: Page) => page.locator(".about-privacy");
const NOT_COUNTED = "asks no other site for anything";

test("a visit is counted once, after load, with the site's id, the tables masked and no recording", async ({ page, context, baseURL }) => {
  await deployed(context, baseURL!);
  const said = await watch(page);
  const sent = page.waitForRequest(TRACK_URL);
  await playsOn(page);
  await sent;
  expect(await counted(page)).toEqual({ siteId: "site-1", maskPatterns: MASKS, replaySampleRate: "0", afterLoad: true, asking: false });
  await expect(page.locator("script[data-site-id]")).toHaveCount(1);
  expect(said.asked).toEqual(["/analytics.json", "/api/script.js", "/api/track"]);
  expect(said.ours).toEqual([]);
  expect(said.others).toEqual([]);
  expect(await said.violations()).toEqual([]);
});

test("nothing of analytics is asked for before load", async ({ page, context, baseURL }) => {
  await deployed(context, baseURL!);
  const said = await watch(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  // A picture that has not come yet, which holds load back.
  await context.route("**/held.png", async (route) => {
    await held;
    await route.fulfill({ contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64") });
  });
  await page.addInitScript(() => (new Image().src = "/held.png"));
  await page.goto(SOLO, { waitUntil: "domcontentloaded" });
  await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
  await answer(page);
  expect(said.asked).toEqual([]);
  release();
  await expect.poll(() => counted(page)).not.toBeNull();
});

test("a table's link is counted too, from the same settings", async ({ page, context, baseURL }) => {
  await deployed(context, baseURL!);
  const said = await watch(page);
  await page.goto("/t/K7QM4P");
  await expect.poll(() => counted(page)).toMatchObject({ siteId: "site-1", maskPatterns: MASKS });
  expect(said.asked.slice(0, 2)).toEqual(["/analytics.json", "/api/script.js"]);
  expect(said.others).toEqual([]);
});

// A server that knows nothing of analytics lets a browser keep its answer for an hour.
test("the settings are asked for afresh at each load", async ({ page, context, baseURL }) => {
  await deployed(context, baseURL!);
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = (input, init) => {
      if (input === "/analytics.json") {
        (window as unknown as { cached?: string }).cached = init?.cache;
      }
      return real(input, init);
    };
  });
  await menu(page);
  await expect.poll(() => counted(page)).not.toBeNull();
  expect(await page.evaluate(() => (window as unknown as { cached?: string }).cached)).toBe("no-cache");
});

// The test server serves the web app for both, and the web app takes neither for a table's link.
for (const mistyped of ["/t%2FK7QM4P", "/%74/K7QM4P"]) {
  test(`a mistyped table link, ${mistyped}, is not counted`, async ({ page, context, baseURL }) => {
    await deployed(context, baseURL!);
    const said = await watch(page);
    await menu(page, mistyped);
    await page.waitForLoadState("load");
    await about(page);
    // Long enough for the settings to be asked for and the script to be added, were they going to be.
    await page.waitForTimeout(1000);
    await expect(privacy(page)).toContainText(NOT_COUNTED);
    await expect(page.locator("script[data-site-id]")).toHaveCount(0);
    expect(said.asked).toEqual([]);
    expect(said.ours).toEqual([]);
    expect(said.others).toEqual([]);
    await expect(page).toHaveURL(`${baseURL}${mistyped}`);
  });
}

test("Back can reach a mistyped link with the script in, and what would be sent holds no code", async ({ page, context, baseURL }) => {
  await deployed(context, baseURL!, script(COUNTS + FOLLOWS));
  const said = await watch(page);
  // A table made from a mistyped link, and then a reload, which is at the table's link and is counted.
  await menu(page, "/t%2FK7QM4P");
  await page.locator('[data-menu-page="online"]').click();
  await sheet(page, "online").locator('input[name="profileName"]').fill("Alice");
  await sheet(page, "online").getByRole("button", { name: "Create a table" }).click();
  await sheet(page, "create-table").getByRole("button", { name: "Create", exact: true }).click();
  await expect(sheet(page, "lobby")).toBeVisible();
  await expect(page).toHaveURL(/\/t\/[A-Z0-9]{6}$/);
  expect(said.asked).toEqual([]);
  await page.reload();
  await expect.poll(() => reports(page)).not.toBeNull();

  // Back asks before leaving the table, and leaving goes back again, to where the person came from.
  await expect(sheet(page, "lobby")).toBeVisible();
  await page.goBack();
  await sheet(page, "leave").getByRole("button", { name: "Leave table" }).click();
  await expect(page).toHaveURL(`${baseURL}/t%2FK7QM4P`);
  // The same document, with the script still in it.
  await expect(page.locator("script[data-site-id]")).toHaveCount(1);
  await expect.poll(async () => (await reports(page))?.at(-1)).toBe("/**");

  // A fragment typed into the address counts as its path.
  await page.evaluate(() => (window.location.hash = "#//t/K7QM4P"));
  await expect.poll(async () => (await reports(page))?.at(-1)).toBe("/**");
  expect((await reports(page))!.join(" ")).not.toMatch(/[A-Z0-9]{6}/);
  expect(said.others).toEqual([]);
});

test.describe("in a browser that has not chosen a language", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("someone at the language question is counted", async ({ page, context, baseURL }) => {
    await deployed(context, baseURL!);
    const said = await watch(page);
    await page.goto("/");
    await expect(page.locator(".lang-page")).toBeVisible();
    await expect.poll(() => counted(page)).toMatchObject({ asking: true, afterLoad: true });
    await expect(page.locator(".lang-page")).toBeVisible();
    expect(said.ours).toEqual([]);
    expect(said.others).toEqual([]);
  });
});

test("a document the browser prepares ahead of a visit is counted once it is shown", async ({ page, context, baseURL }) => {
  await deployed(context, baseURL!);
  const said = await watch(page);
  await page.addInitScript(() => {
    let prerendering = true;
    Object.defineProperty(document, "prerendering", { configurable: true, get: () => prerendering });
    (window as unknown as { activate(): void }).activate = () => {
      prerendering = false;
      document.dispatchEvent(new Event("prerenderingchange"));
    };
  });
  await playsOn(page);
  expect(said.asked).toEqual([]);
  await page.evaluate(() => (window as unknown as { activate(): void }).activate());
  await expect.poll(() => counted(page)).not.toBeNull();
  await expect(page.locator("script[data-site-id]")).toHaveCount(1);
});

test("About names the Rybbit that counts, in either language", async ({ page, context, baseURL }) => {
  await deployed(context, baseURL!);
  await watch(page);
  for (const path of ["/", "/?lang=ro"]) {
    await menu(page, path);
    await about(page);
    await expect(privacy(page)).toContainText("rybbit.example.org");
    await expect(privacy(page)).toContainText("Rybbit");
    await expect(privacy(page)).not.toContainText(NOT_COUNTED);
    await expect(privacy(page)).not.toContainText("altor site-uri");
  }
});

test("an About that is open when the answer arrives is filled again", async ({ page, context, baseURL }) => {
  await deployed(context, baseURL!);
  await watch(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await context.route("**/analytics.json", async (route) => {
    await held;
    await json(SETTINGS)(route);
  });
  await menu(page);
  await about(page);
  await expect(privacy(page)).toContainText(NOT_COUNTED);
  release();
  await expect(privacy(page)).toContainText("rybbit.example.org");
  await expect(privacy(page)).not.toContainText(NOT_COUNTED);
  await expect(sheet(page, "about")).toBeVisible();
});

// A Rybbit that is not as it should be: what the web app says of it, and what the browser says of its script.
const BROKEN: { what: string; rybbit: Answer; warns: boolean; throws?: string }[] = [
  { what: "refuses the connection", rybbit: (route) => route.abort("connectionrefused"), warns: true },
  { what: "never answers", rybbit: never, warns: false },
  { what: "answers 500", rybbit: (route) => route.fulfill({ status: 500, body: "no" }), warns: true },
  { what: "sends a script that throws", rybbit: script('throw new Error("stand-in");'), warns: false, throws: "stand-in" },
];

for (const { what, rybbit, warns, throws } of BROKEN) {
  test(`the web app plays on when Rybbit ${what}`, async ({ page, context, baseURL }) => {
    await deployed(context, baseURL!, rybbit);
    const said = await watch(page);
    const requested = page.waitForRequest(SCRIPT_URL);
    await playsOn(page);
    await requested;
    if (warns) {
      await expect.poll(() => said.ours).toEqual([`warning: Analytics is off: ${SCRIPT_URL} did not load`]);
    } else {
      expect(said.ours).toEqual([]);
    }
    if (throws === undefined) {
      expect(said.others).toEqual([]);
    } else {
      await expect.poll(() => said.others).toEqual([throws]);
    }
    expect(said.asked).toEqual(["/analytics.json", "/api/script.js"]);
    // The next move is taken as well as the first.
    await answer(page);
  });
}

// What /analytics.json may answer instead of settings. None of them adds a script, and each but null is worth a warning.
const UNUSABLE: { what: string; settings: Answer; warns: boolean }[] = [
  { what: "says null", settings: json(null), warns: false },
  { what: 'says "invalid"', settings: json("invalid"), warns: true },
  { what: "says something else", settings: json({ siteId: "site-1" }), warns: true },
  { what: "is not there", settings: (route) => route.fulfill({ status: 404, body: "" }), warns: true },
  { what: "is an error", settings: (route) => route.fulfill({ status: 500, contentType: "application/json", body: "null" }), warns: true },
  { what: "is a document, not JSON", settings: (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>no</title>" }), warns: true },
  { what: "cannot be reached", settings: (route) => route.abort("connectionrefused"), warns: true },
  { what: "is never answered", settings: never, warns: true },
];

for (const { what, settings, warns } of UNUSABLE) {
  test(`the web app plays on, uncounted, when /analytics.json ${what}`, async ({ page, context, baseURL }) => {
    await deployed(context, baseURL!);
    await context.route("**/analytics.json", settings);
    const said = await watch(page);
    // About first, while there is no game to come back to: it says what it says of a web app that counts nothing.
    await menu(page);
    await about(page);
    // An answer that does not come is given up on after a few seconds.
    await expect.poll(() => said.ours.length, { timeout: 10_000 }).toBe(warns ? 1 : 0);
    await expect(privacy(page)).toContainText(NOT_COUNTED);

    said.ours.length = 0;
    said.asked.length = 0;
    await playsOn(page);
    await expect.poll(() => said.ours.length, { timeout: 10_000 }).toBe(warns ? 1 : 0);
    if (warns) {
      expect(said.ours[0]).toMatch(/^warning: Analytics is off:/);
    }
    await answer(page);
    await expect(page.locator("script[data-site-id]")).toHaveCount(0);
    expect(said.asked).toEqual(["/analytics.json"]);
    expect(said.others).toEqual([]);
    expect(await counted(page)).toBeNull();
  });
}

test("with nothing routed, the web app as built and served is not counted and says so", async ({ page }) => {
  const said = await watch(page);
  const answered = page.waitForResponse((response) => response.url().endsWith("/analytics.json"));
  await menu(page);
  expect(await (await answered).json()).toBeNull();
  await about(page);
  await expect(privacy(page)).toContainText(NOT_COUNTED);
  expect(said.ours).toEqual([]);
  expect(said.others).toEqual([]);
});
