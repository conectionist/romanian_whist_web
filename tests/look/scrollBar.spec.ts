import { expect, test } from "@playwright/test";

// A sheet is as wide as its content, and hides what overflows across it: a strip lost to the scroll bar would be cut off
// without a sign. Headless Chromium hides scroll bars, so they are turned back on for this file; playwright takes the
// option only at the top of a file.
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

test.describe("a sheet that scrolls, with its scroll bar showing", () => {
  test.use({ viewport: { width: 1920, height: 300 }, hasTouch: false, isMobile: false });

  for (const name of ["sheet-history", "sheet-round", "sheet-game-over", "sheet-last-trick"]) {
    test(`${name} loses no strip of its width to the bar`, async ({ page }) => {
      await page.goto(`/look.html?shot=${name}`);
      await page.waitForSelector("body[data-ready]");
      const found = await page.evaluate(() => {
        const sheet = document.querySelector<HTMLElement>(".sheet:not([hidden])")!;
        const table = sheet.querySelector<HTMLElement>(".sheet-table");
        const bar = sheet.offsetWidth - sheet.clientWidth - 2 * parseFloat(getComputedStyle(sheet).borderLeftWidth);
        return {
          scrolls: sheet.scrollHeight > sheet.clientHeight,
          bar,
          sheetCut: sheet.scrollWidth > sheet.clientWidth,
          cut: Array.from(sheet.querySelectorAll<HTMLElement>(".sheet-table .td")).filter((cell) => cell.scrollWidth > cell.clientWidth).map((cell) => cell.textContent),
          tableCut: table !== null && table.scrollWidth > table.clientWidth,
        };
      });
      expect(found.scrolls, "the sheet scrolls").toBe(true);
      expect(found.bar, "the bar takes room").toBeGreaterThan(0);
      expect(found.sheetCut).toBe(false);
      expect(found.cut).toEqual([]);
      expect(found.tableCut).toBe(false);
    });
  }

  for (const width of [560, 600]) {
    test(`sheet-rules has room between its words and the bar of its view in a window ${width} wide`, async ({ page }) => {
      await page.setViewportSize({ width, height: 480 });
      await page.goto("/look.html?shot=sheet-rules&lang=ro");
      await page.waitForSelector("body[data-ready]");
      const found = await page.evaluate(() => {
        const view = document.querySelector<HTMLElement>('.sheet:not([hidden]) .rules-view[data-view="glance"]')!;
        const words = document.createRange();
        words.selectNodeContents(view.querySelector(".rules")!);
        const right = Math.max(...Array.from(words.getClientRects(), (box) => box.right));
        return { bar: view.offsetWidth - view.clientWidth, gap: view.getBoundingClientRect().left + view.clientWidth - right };
      });
      expect(found.bar, "the bar takes room").toBeGreaterThan(0);
      expect(found.gap).toBeGreaterThanOrEqual(8);
    });
  }

  test("sheet-rules-full has the bar of its view beside the words, and none of its own where the window has room", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 600 });
    await page.goto("/look.html?shot=sheet-rules-full");
    await page.waitForSelector("body[data-ready]");
    const found = await page.evaluate(() => {
      const sheet = document.querySelector<HTMLElement>(".sheet:not([hidden])")!;
      const view = sheet.querySelector<HTMLElement>('.rules-view[data-view="full"]')!;
      const words = view.querySelector(".full-rules")!.getBoundingClientRect();
      const bar = view.offsetWidth - view.clientWidth;
      return { sheetBar: sheet.scrollHeight > sheet.clientHeight, bar, gap: view.getBoundingClientRect().right - bar - words.right, cut: view.scrollWidth > view.clientWidth };
    });
    expect(found.sheetBar).toBe(false);
    expect(found.bar, "the bar takes room").toBeGreaterThan(0);
    expect(found.gap).toBeGreaterThanOrEqual(8);
    expect(found.cut).toBe(false);
  });

  test("sheet-new-game-all has the bar of its fields beside them, which keep their width and place whether or not they scroll", async ({ page }) => {
    const at = async (height: number) => {
      await page.setViewportSize({ width: 1920, height });
      await page.goto("/look.html?shot=sheet-new-game-all");
      await page.waitForSelector("body[data-ready]");
      return page.evaluate(() => {
        const sheet = document.querySelector<HTMLElement>(".sheet:not([hidden])")!;
        const body = sheet.querySelector<HTMLElement>(".ng-body")!;
        const fields = body.querySelector(".ng-you")!.getBoundingClientRect();
        const right = body.getBoundingClientRect().right;
        const bar = body.offsetWidth - body.clientWidth;
        return { bar, gap: right - bar - fields.right, inside: sheet.getBoundingClientRect().right - right, left: fields.left, width: fields.width, cut: body.scrollWidth > body.clientWidth, sheetScrolls: sheet.scrollHeight > sheet.clientHeight };
      });
    };
    const whole = await at(1034);
    const low = await at(600);
    expect(whole.bar).toBe(0);
    expect(low.bar, "the bar takes room").toBeGreaterThan(0);
    expect(low.gap).toBeGreaterThanOrEqual(8);
    // It stands inside the line that runs round the sheet within its border.
    expect(low.inside).toBeGreaterThanOrEqual(6);
    expect([low.left, low.width]).toEqual([whole.left, whole.width]);
    expect([low.cut, low.sheetScrolls]).toEqual([false, false]);
  });
});
