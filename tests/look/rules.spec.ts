import { expect, test, type Page } from "@playwright/test";

// The rules in two views of one sheet, at a glance and in full: the place the views share, the switch between them, and
// what the sheet keeps when it is closed.

const VIEWS = ["glance", "full"] as const;
type View = (typeof VIEWS)[number];

async function open(page: Page, name = "sheet-rules", language = "en"): Promise<void> {
  await page.goto(`/look.html?shot=${name}&lang=${language}`);
  await page.waitForSelector("body[data-ready]");
  await expect(page.locator(".sheet:not([hidden])")).toHaveAttribute("data-sheet", "rules");
}

const sheetOf = (page: Page) => page.locator(".sheet:not([hidden])");
const tabOf = (page: Page, view: View) => page.locator(`.switch-tab[data-view="${view}"]`);
const viewOf = (page: Page, view: View) => page.locator(`.rules-view[data-view="${view}"]`);
const scrollTopOf = (page: Page, view: View) => viewOf(page, view).evaluate((node) => node.scrollTop);

// Every part's box, the place the views share, and what of the sheet and the views is longer than its room.
async function measure(page: Page) {
  return page.evaluate(() => {
    const sheet = document.querySelector<HTMLElement>(".sheet:not([hidden])")!;
    const part = (selector: string) => sheet.querySelector<HTMLElement>(selector)!;
    const box = (node: Element) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return { x, y, width, height };
    };
    const longer = (node: HTMLElement) => node.scrollHeight > node.clientHeight;
    return {
      sheet: box(sheet),
      title: box(part(".sheet-title")),
      tabs: box(part(".sheet-switch")),
      views: box(part(".rules-views")),
      close: box(part('[data-action="close"]')),
      sheetScrolls: longer(sheet),
      glance: { scrolls: longer(part('.rules-view[data-view="glance"]')), words: part(".rules").getBoundingClientRect().height },
      full: { scrolls: longer(part('.rules-view[data-view="full"]')) },
    };
  });
}

// What has the keyboard: a view's tab, a view, Close or Back.
const focused = (page: Page) =>
  page.evaluate(() => {
    const node = document.activeElement as HTMLElement;
    return [node.getAttribute("role") ?? node.dataset.action ?? node.className, node.dataset.view].filter((each) => each !== undefined).join(" ");
  });

async function expectShown(page: Page, shown: View): Promise<void> {
  for (const view of VIEWS) {
    await expect(tabOf(page, view)).toHaveAttribute("aria-selected", String(view === shown));
    await expect(viewOf(page, view)).toBeVisible({ visible: view === shown });
  }
}

for (const [width, height] of [
  [1920, 1034],
  [844, 390],
] as const) {
  test.describe(`the rules in a window of ${width} by ${height} under a mouse`, () => {
    test.use({ viewport: { width, height }, hasTouch: false, isMobile: false });

    for (const language of ["en", "ro"]) {
      test(`keep their size and place in ${language} when the view changes, and only the view scrolls`, async ({ page }) => {
        await open(page, "sheet-rules", language);
        await expect(sheetOf(page).locator(".sheet-title")).toHaveText(language === "en" ? "Rules" : "Reguli");
        await expect(page.locator(".switch-tab")).toHaveText(language === "en" ? ["At a glance", "Full rules"] : ["Pe scurt", "Regulile complete"]);
        await expectShown(page, "glance");
        const before = await measure(page);
        expect(before.sheetScrolls).toBe(false);

        await tabOf(page, "full").click();
        await expectShown(page, "full");
        expect(await measure(page)).toEqual(before);
        expect(before.full.scrolls).toBe(true);

        // The full rules scroll to their last line, and nothing else moves.
        const last = viewOf(page, "full").locator("p").last();
        await viewOf(page, "full").hover();
        await page.mouse.wheel(0, 20000);
        await expect.poll(() => last.evaluate((node) => node.getBoundingClientRect().bottom)).toBeLessThanOrEqual(before.views.y + before.views.height + 0.5);
        expect(await sheetOf(page).evaluate((node) => node.scrollTop)).toBe(0);
        expect(await measure(page)).toEqual(before);

        // A second click on the chosen view leaves it chosen, and the other is back where it was.
        await tabOf(page, "full").click();
        await expectShown(page, "full");
        await tabOf(page, "glance").click();
        await expectShown(page, "glance");
        expect(await measure(page)).toEqual(before);
      });
    }

    test("are reached by Tab once for the switch and once for the view, whose arrows and page keys scroll it", async ({ page }) => {
      await open(page);
      // A dialog has Close, and the phone's page has Back in its place.
      const way = height === 390 ? "page-back" : "close";
      expect(await focused(page)).toBe(way);
      const round = [];
      for (let presses = 0; presses < 3; presses++) {
        await page.keyboard.press("Tab");
        round.push(await focused(page));
      }
      expect(round).toEqual(["tab glance", "tabpanel glance", way]);

      // Left and Right choose the neighbouring view and take the keyboard there, and stop at the ends.
      await page.keyboard.press("Tab");
      for (const [key, view] of [
        ["ArrowLeft", "glance"],
        ["ArrowRight", "full"],
        ["ArrowRight", "full"],
        ["ArrowLeft", "glance"],
        ["End", "full"],
        ["Home", "glance"],
        ["ArrowRight", "full"],
      ] as const) {
        await page.keyboard.press(key);
        expect(await focused(page), key).toBe(`tab ${view}`);
        await expectShown(page, view);
      }

      await page.keyboard.press("Tab");
      expect(await focused(page)).toBe("tabpanel full");
      expect(await viewOf(page, "full").evaluate((node) => getComputedStyle(node).outlineStyle), "the view shows it has the keyboard").toBe("solid");
      await page.keyboard.press("ArrowDown");
      await expect.poll(() => scrollTopOf(page, "full")).toBeGreaterThan(0);
      await page.keyboard.press("End");
      await expect.poll(() => viewOf(page, "full").evaluate((node) => node.scrollHeight - node.clientHeight - node.scrollTop)).toBeLessThanOrEqual(1);
      const foot = await scrollTopOf(page, "full");
      await page.keyboard.press("PageUp");
      await expect.poll(() => scrollTopOf(page, "full")).toBeLessThan(foot);

      // And back the same way.
      await page.keyboard.press("Shift+Tab");
      expect(await focused(page)).toBe("tab full");
      await page.keyboard.press("Shift+Tab");
      expect(await focused(page)).toBe(way);
    });
  });
}

test("the switch leaves Alt and Left to the browser, which goes back", async ({ page }) => {
  await open(page, "sheet-rules-full");
  await tabOf(page, "full").focus();
  await page.evaluate(() => document.addEventListener("keydown", (event) => (document.body.dataset.kept = String(event.defaultPrevented))));
  for (const held of ["Alt", "Control", "Meta"]) {
    await tabOf(page, "full").dispatchEvent("keydown", { key: "ArrowLeft", altKey: held === "Alt", ctrlKey: held === "Control", metaKey: held === "Meta", bubbles: true, cancelable: true });
    await expect(page.locator("body"), held).toHaveAttribute("data-kept", "false");
    await expectShown(page, "full");
  }
});

test("the table of the cards has the desktop's 120 for its players, and less on a phone held upright", async ({ page }) => {
  const table = () =>
    page.locator(".rules-deck").evaluate((node) => ({
      players: node.querySelector("th")!.getBoundingClientRect().width,
    }));
  await page.setViewportSize({ width: 1920, height: 1034 });
  await open(page, "sheet-rules-full");
  expect((await table()).players).toBeCloseTo(120, 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await table()).players).toBeLessThan(90);
});

test.describe("the place the two views share, under a mouse", () => {
  // The menu bar and the margins leave 1034 with far more room than the 460, 620 with less, and 300 with less than 120.
  // They are upright windows: a lower one has the phone's page in the dialog's place.
  for (const [width, height, views, sheetScrolls] of [
    [900, 1034, 460, false],
    [600, 620, null, false],
    [290, 300, 120, true],
  ] as const) {
    test(`in a window ${width} by ${height} is ${views ?? "what the window leaves"} tall, and the sheet ${sheetScrolls ? "scrolls" : "does not scroll"}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page);
      const found = await measure(page);
      expect(found.sheetScrolls).toBe(sheetScrolls);
      if (views === null) {
        expect(found.views.height).toBeGreaterThan(120);
        expect(found.views.height).toBeLessThan(460);
        // All that the window leaves: the sheet is 16 from its edges.
        expect(found.sheet).toMatchObject({ y: 16, height: height - 32 });
      } else {
        expect(found.views.height).toBe(views);
      }
      await tabOf(page, "full").click();
      expect((await measure(page)).sheet).toEqual(found.sheet);
    });
  }

  test("is as tall as the list at a glance where that is taller than 460", async ({ page }) => {
    await page.setViewportSize({ width: 380, height: 1300 });
    await open(page, "sheet-rules", "ro");
    const found = await measure(page);
    expect(found.glance.words).toBeGreaterThan(470);
    expect(found.glance.scrolls).toBe(false);
    expect(Math.abs(found.views.height - found.glance.words)).toBeLessThanOrEqual(7);
    expect(found.sheetScrolls).toBe(false);
    await tabOf(page, "full").click();
    expect((await measure(page)).sheet).toEqual(found.sheet);
  });

  test("leaves Close in reach in a window too low for it, by scrolling the whole sheet", async ({ page }) => {
    await page.setViewportSize({ width: 290, height: 300 });
    await open(page);
    await sheetOf(page).evaluate((node) => node.scrollTo(0, node.scrollHeight));
    const { close, sheet } = await measure(page);
    expect(close.y + close.height).toBeLessThanOrEqual(sheet.y + sheet.height);
  });
});

const openMenu = (page: Page, menu: "rules" | "settings" | null) =>
  page.evaluate((each) => (window as unknown as { look: { openMenu(menu: string | null): void } }).look.openMenu(each), menu);

for (const [where, use] of [
  ["a dialog under a mouse", { viewport: { width: 1280, height: 760 }, hasTouch: false, isMobile: false }],
  ["a page under a finger", { viewport: { width: 754, height: 247 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }],
] as const) {
  test.describe(`the rules opened again, as ${where}`, () => {
    test.use(use);

    test("are on the view they were left on, at the place each was scrolled to", async ({ page }) => {
      await open(page);
      await expectShown(page, "glance");
      const glance = use.isMobile ? 40 : 0;
      await viewOf(page, "glance").evaluate((node, top) => node.scrollTo(0, top), glance);
      await tabOf(page, "full").click();
      await viewOf(page, "full").evaluate((node) => node.scrollTo(0, 700));

      for (const between of [null, "settings"] as const) {
        await openMenu(page, between);
        await expect(page.locator('.sheet[data-sheet="rules"]')).toBeHidden();
        await openMenu(page, "rules");
        await expectShown(page, "full");
        expect(await scrollTopOf(page, "full")).toBe(700);
      }
      await tabOf(page, "glance").click();
      expect(await scrollTopOf(page, "glance")).toBe(glance);
      await openMenu(page, null);
      await openMenu(page, "rules");
      await expectShown(page, "glance");
    });
  });
}

// A phone held upright has the dialog, whose switch has two long names in Romanian.
for (const width of [390, 360]) {
  test.describe(`the rules on a phone held upright, ${width} wide`, () => {
    test.use({ viewport: { width, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    for (const language of ["en", "ro"]) {
      test(`have a switch in ${language} that fits the sheet, each name whole on one line, and 44 to touch`, async ({ page }) => {
        await open(page, "sheet-rules", language);
        await expect(sheetOf(page)).toHaveAttribute("data-placement", "dialog");
        const { sheet, tabs, views } = await measure(page);
        expect(tabs.x).toBeGreaterThanOrEqual(views.x);
        expect(tabs.x + tabs.width).toBeLessThanOrEqual(views.x + views.width);
        expect(Math.abs(tabs.x + tabs.width / 2 - (sheet.x + sheet.width / 2))).toBeLessThanOrEqual(1);
        for (const view of VIEWS) {
          const at = await tabOf(page, view).evaluate((node) => {
            const range = document.createRange();
            range.selectNodeContents(node);
            const words = range.getBoundingClientRect();
            const box = node.getBoundingClientRect();
            return { lines: range.getClientRects().length, before: words.left - box.left, after: box.right - words.right, height: box.height, width: box.width };
          });
          expect(at.lines).toBe(1);
          expect(at.before).toBeGreaterThanOrEqual(8);
          expect(at.after).toBeGreaterThanOrEqual(8);
          expect(at.height).toBeGreaterThanOrEqual(44);
          expect(at.width).toBeGreaterThanOrEqual(44);
        }
        await tabOf(page, "full").tap();
        await expectShown(page, "full");
        for (const view of VIEWS) {
          expect(await viewOf(page, view).evaluate((node) => node.scrollWidth <= node.clientWidth), `${view} fits across`).toBe(true);
        }
      });

      test(`have each row of the cards' table in ${language} on one line`, async ({ page }) => {
        await open(page, "sheet-rules-full", language);
        const rows = await page.locator(".rules-deck tbody tr").evaluateAll((all) => all.map((row) => row.getBoundingClientRect().height));
        expect(rows).toHaveLength(5);
        expect(Math.max(...rows)).toBeLessThan(40);
      });
    }
  });
}

for (const [width, height] of [
  [832, 384],
  [754, 247],
] as const) {
  test.describe(`the rules' page at ${width} by ${height} under a finger`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    for (const language of ["en", "ro"]) {
      test(`has its switch in the bar in ${language}, clear of Back and the title, and the rest of the window for the view`, async ({ page }) => {
        await open(page, "sheet-rules", language);
        await expect(sheetOf(page)).toHaveAttribute("data-placement", "page");
        await expect(sheetOf(page).locator('[data-action="close"]')).toBeHidden();
        expect(await focused(page)).toBe("page-back");
        const at = await page.evaluate(() => {
          const sheet = document.querySelector<HTMLElement>(".sheet:not([hidden])")!;
          const edges = (node: Element | Range) => {
            const { left, right, top, bottom } = node.getBoundingClientRect();
            return { left, right, top, bottom };
          };
          const title = document.createRange();
          title.selectNodeContents(sheet.querySelector(".sheet-title")!);
          return { bar: edges(sheet.querySelector(".page-bar")!), title: edges(title), tabs: edges(sheet.querySelector(".sheet-switch")!), views: edges(sheet.querySelector(".rules-views")!) };
        });
        expect(at.tabs.left).toBeGreaterThan(at.title.right);
        expect(at.tabs.top).toBeGreaterThanOrEqual(at.bar.top);
        expect(at.tabs.bottom).toBeLessThanOrEqual(at.bar.bottom);
        expect(at.tabs.right).toBeLessThanOrEqual(width);
        expect(at.views.top).toBeCloseTo(at.bar.bottom, 0);
        expect(at.views.bottom).toBeCloseTo(height, 0);
        expect(at.views.left).toBeCloseTo(0, 0);
        expect(at.views.right).toBeCloseTo(width, 0);

        for (const view of VIEWS) {
          await tabOf(page, view).tap();
          await expectShown(page, view);
          // The view scrolls to its end, and the page under the bar does not scroll.
          const found = await viewOf(page, view).evaluate((node) => {
            node.scrollTo(0, node.scrollHeight);
            const words = node.firstElementChild!.getBoundingClientRect();
            return { scrolled: node.scrollTop > 0, bottom: words.bottom, middle: words.left + words.width / 2, across: node.scrollWidth <= node.clientWidth };
          });
          expect(found.scrolled).toBe(true);
          expect(found.bottom).toBeLessThanOrEqual(height);
          expect(Math.abs(found.middle - width / 2)).toBeLessThanOrEqual(1);
          expect(found.across).toBe(true);
          expect(await sheetOf(page).evaluate((node) => node.scrollHeight <= node.clientHeight)).toBe(true);
        }

        // A line of the full rules is short enough to read: about 80 letters.
        const longest = await viewOf(page, "full").evaluate((view) => {
          let most = 0;
          for (const paragraph of view.querySelectorAll(":is(p, li)")) {
            const range = document.createRange();
            range.selectNodeContents(paragraph);
            const lines = new Set(Array.from(range.getClientRects(), (box) => Math.round(box.bottom))).size;
            most = Math.max(most, lines > 2 ? paragraph.textContent!.length / lines : 0);
          }
          return most;
        });
        expect(longest).toBeGreaterThan(50);
        expect(longest).toBeLessThanOrEqual(85);
      });
    }
  });
}
