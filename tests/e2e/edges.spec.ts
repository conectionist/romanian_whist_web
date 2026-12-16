import { expect, test, type Page } from "@playwright/test";
import { ASK, sheet, tabTo } from "./keyboard";

// The tabs at the table's edges: the left one hides the trick panel, the right one folds the scores to the names, the
// bids and the tricks taken. Both start open, and a choice is kept until the page is loaded again.

// Nothing flies, so what is on the table is what the server last said.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("whist.pace", "off"));
});

const tab = (page: Page, edge: "left" | "right") => page.locator(`.edge[data-edge="${edge}"] .edge-tab`);

// How many headings the scores show: five open, three folded.
const columns = (page: Page) => page.locator(".score .th").evaluateAll((heads) => heads.filter((head) => head.getClientRects().length > 0).length);

async function atTable(page: Page, path = "/?solo=3&seed=7&speed=4"): Promise<void> {
  await page.goto(path);
  await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
  await page.locator(ASK).first().waitFor();
}

test.describe("with a mouse", () => {
  test("a click on the scores' tab folds them to the names, the bids and the tricks, and a second opens them again", async ({ page }) => {
    await atTable(page);
    await expect(tab(page, "right")).toHaveAttribute("aria-expanded", "true");
    expect(await columns(page)).toBe(5);
    const open = (await page.locator(".score").boundingBox())!;

    await tab(page, "right").click();
    await expect(tab(page, "right")).toHaveAttribute("aria-expanded", "false");
    expect(await columns(page)).toBe(3);
    const folded = (await page.locator(".score").boundingBox())!;
    expect(folded.width).toBeLessThan(open.width);
    // It folds into the window's edge, which it keeps its distance from.
    expect(folded.x + folded.width).toBeCloseTo(open.x + open.width, 0);
    // The names, the bids and the tricks are still there, and the points and the run are not.
    await expect(page.locator(".score .th:visible")).toHaveText(["Player", "B", "T"]);

    await tab(page, "right").click();
    await expect(tab(page, "right")).toHaveAttribute("aria-expanded", "true");
    expect(await columns(page)).toBe(5);
    expect((await page.locator(".score").boundingBox())!.width).toBeCloseTo(open.width, 0);
  });

  test("a click on the trick panel's tab hides the panel, and its tab stays at the window's edge", async ({ page }) => {
    await atTable(page);
    await expect(page.locator(".trickpanel")).toBeVisible();
    await tab(page, "left").click();
    await expect(page.locator(".trickpanel")).toBeHidden();
    await expect(tab(page, "left")).toHaveAttribute("aria-expanded", "false");
    expect((await tab(page, "left").boundingBox())!.x).toBeCloseTo(0, 1);
    await tab(page, "left").click();
    await expect(page.locator(".trickpanel")).toBeVisible();
    expect((await tab(page, "left").boundingBox())!.x).toBeGreaterThan(50);
  });

  test("the tabs' arrows point the way the panel will move", async ({ page }) => {
    await atTable(page);
    // Open, toward the edge the panel folds into; folded, back out from it.
    await expect(tab(page, "left")).toHaveAttribute("data-points", "left");
    await expect(tab(page, "right")).toHaveAttribute("data-points", "right");
    await tab(page, "left").click();
    await tab(page, "right").click();
    await expect(tab(page, "left")).toHaveAttribute("data-points", "right");
    await expect(tab(page, "right")).toHaveAttribute("data-points", "left");
  });

  test("Enter plays the picked card after a click on a tab, and the panel is folded by the click and by nothing else", async ({ page }) => {
    await atTable(page);
    await page.keyboard.press("0");
    const card = page.locator(".hand .hcard.playable").first();
    await expect(card).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(card).toHaveClass(/selected/);
    await expect(card).toBeFocused();

    await tab(page, "left").click();
    await expect(tab(page, "left")).toHaveAttribute("aria-expanded", "false");
    // The press did not take the keyboard off the card: Enter plays it, and does not open the panel again.
    await expect(card).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator(".hand .hcard.playable")).toHaveCount(0);
    await expect(tab(page, "left")).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".trickpanel")).toBeHidden();
  });

  test("a choice is kept into the next game, and through a resize", async ({ page }) => {
    await atTable(page);
    await tab(page, "left").click();
    await tab(page, "right").click();
    await page.setViewportSize({ width: 1100, height: 700 });
    await expect(page.locator(".trickpanel")).toBeHidden();
    expect(await columns(page)).toBe(3);

    // The next game: Escape raises the pause menu, which leaves for the main menu, where New Game deals.
    await page.keyboard.press("Escape");
    await sheet(page, "pause").getByRole("button", { name: "Main menu" }).click();
    await expect(page.locator(".menu-page")).toBeVisible();
    await page.locator('[data-menu-page="new-game"]').click();
    await sheet(page, "new-game").getByRole("button", { name: "Deal" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await page.locator(ASK).first().waitFor();
    await expect(page.locator(".trickpanel")).toBeHidden();
    await expect(tab(page, "left")).toHaveAttribute("aria-expanded", "false");
    await expect(tab(page, "right")).toHaveAttribute("aria-expanded", "false");
    expect(await columns(page)).toBe(3);

    // And loaded again, both are open.
    await atTable(page);
    await expect(page.locator(".trickpanel")).toBeVisible();
    expect(await columns(page)).toBe(5);
  });
});

test.describe("with the keyboard", () => {
  test("Tab reaches the tabs after the corner buttons, and Enter and Space work them and leave the keyboard on them", async ({ page }) => {
    await atTable(page);
    await tabTo(page, '[data-button="last-trick"]');
    await page.keyboard.press("Tab");
    await expect(tab(page, "left")).toBeFocused();
    // A focus that is seen, and a name that does not change with the panel.
    expect(await tab(page, "left").evaluate((node) => getComputedStyle(node).outlineStyle)).not.toBe("none");
    await expect(tab(page, "left")).toHaveAccessibleName("Trick details");
    await page.keyboard.press("Tab");
    await expect(tab(page, "right")).toBeFocused();
    await expect(tab(page, "right")).toHaveAccessibleName("Scores");

    await page.keyboard.press("Enter");
    await expect(tab(page, "right")).toHaveAttribute("aria-expanded", "false");
    await expect(tab(page, "right")).toBeFocused();
    expect(await columns(page)).toBe(3);
    await expect(tab(page, "right")).toHaveAccessibleName("Scores");
    await page.keyboard.press("Space");
    await expect(tab(page, "right")).toHaveAttribute("aria-expanded", "true");
    await expect(tab(page, "right")).toBeFocused();
    expect(await columns(page)).toBe(5);

    await page.keyboard.press("Shift+Tab");
    await expect(tab(page, "left")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator(".trickpanel")).toBeHidden();
    await expect(tab(page, "left")).toBeFocused();
    // The tab controls the panel it names.
    const controls = await tab(page, "left").getAttribute("aria-controls");
    expect(await page.locator(`#${controls}`).evaluate((node) => node.classList.contains("trickpanel"))).toBe(true);
  });

  test("a tab is named in Romanian too", async ({ page }) => {
    await atTable(page, "/?solo=3&seed=7&speed=4&lang=ro");
    await expect(tab(page, "left")).toHaveAccessibleName("Detaliile mâinii");
    await expect(tab(page, "right")).toHaveAccessibleName("Punctaje");
  });
});

test.describe("with a finger", () => {
  test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true });

  test("a tap on a tab, and 20 pixels from its middle, folds the scores and hides the trick panel", async ({ page }) => {
    await atTable(page);
    const right = (await tab(page, "right").boundingBox())!;
    // The tab is drawn 13 wide and 34 tall here, and takes a finger 44 each way.
    expect(right.height).toBeLessThan(44);
    await page.touchscreen.tap(right.x + right.width / 2, right.y + right.height / 2 - 20);
    await expect(tab(page, "right")).toHaveAttribute("aria-expanded", "false");
    expect(await columns(page)).toBe(3);

    await tab(page, "left").tap();
    await expect(page.locator(".trickpanel")).toBeHidden();
    await tab(page, "left").tap();
    await expect(page.locator(".trickpanel")).toBeVisible();
  });
});
