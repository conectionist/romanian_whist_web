import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { analyticsOf, policyFor } from "../../tools/smoke.mjs";

// What the container says of counting visits, asked past anything a test answers for the browser.
async function analyticsNow(request: APIRequestContext) {
  const analytics = analyticsOf(await (await request.get("/analytics.json")).json());
  expect(analytics).not.toBeUndefined();
  return analytics!;
}

// A violation, a script error, a failed request or an error answer means the web app needs something the policy refuses,
// or the image does not serve.
async function watch(page: Page): Promise<{ problems: string[]; violations(): Promise<string[]> }> {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`error: ${error.message}`));
  page.on("requestfailed", (request) => problems.push(`failed: ${request.url()}`));
  page.on("response", (response) => {
    if (response.status() >= 400) {
      problems.push(`${response.status()}: ${response.url()}`);
    }
  });
  page.on("console", (message) => {
    if (message.type() === "error") {
      problems.push(`console: ${message.text()}`);
    }
  });
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { violations: string[] }).violations = seen;
    document.addEventListener("securitypolicyviolation", (event) => {
      seen.push(`${event.violatedDirective}: ${event.blockedURI}`);
    });
  });
  return { problems, violations: () => page.evaluate(() => (window as unknown as { violations: string[] }).violations) };
}

test("the web app starts a solo game under the image's content-security-policy", async ({ page, request }) => {
  const analytics = await analyticsNow(request);
  // Whatever the container is set to, this test gives no Rybbit a visit.
  await page.route("**/analytics.json", (route) => route.fulfill({ contentType: "application/json", body: "null" }));
  const watched = await watch(page);

  // Not at Instant: a run again soon after would find the last run's game still counting against this address.
  const response = await page.goto("/?solo=4&speed=3");
  expect(await response?.headerValue("content-security-policy")).toBe(policyFor(analytics));
  await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
  await page.locator(".hand .hcard").first().waitFor();

  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return Array.from(document.fonts).map((face) => `${face.family}: ${face.status}`);
  });
  expect(fonts.filter((face) => face.endsWith(": error"))).toEqual([]);
  expect(await watched.violations()).toEqual([]);
  expect(watched.problems).toEqual([]);
});

// Only a container set to rybbit.example.org is tried with its own answer: that name is nobody's, and the test answers
// for it.
test("an image that counts at rybbit.example.org lets the script in, and what it sends", async ({ page, request }) => {
  const analytics = await analyticsNow(request);
  if (analytics === null || analytics === "invalid" || new URL(analytics.scriptUrl).hostname !== "rybbit.example.org") {
    test.skip(true, "the container does not count at rybbit.example.org");
    return;
  }
  const track = new URL("track", analytics.scriptUrl).href;
  await page.route(analytics.scriptUrl, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: 'fetch(new URL("track", document.currentScript.src), { method: "POST", body: "{}" }).then((r) => r.text()).then(() => (window.sent = true));',
    }),
  );
  await page.route(track, (route) => route.fulfill({ contentType: "application/json", body: "{}", headers: { "access-control-allow-origin": "*" } }));
  const watched = await watch(page);

  await page.goto("/");
  await expect(page.locator("script[data-site-id]")).toHaveAttribute("data-site-id", analytics.siteId);
  await expect.poll(() => page.evaluate(() => (window as unknown as { sent?: boolean }).sent)).toBe(true);
  expect(await watched.violations()).toEqual([]);
  expect(watched.problems).toEqual([]);
});
