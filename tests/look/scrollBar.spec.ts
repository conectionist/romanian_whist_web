import { expect, test } from "@playwright/test";

// A sheet is as wide as its content, and its sheet hides what overflows across it: a strip lost to the scroll bar would
// be cut off without a sign. Headless Chromium hides scroll bars, so they are turned back on for this file; playwright
// takes the option only at the top of a file.
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

// Headless Chromium hides scroll bars, so a sheet that scrolls would show no bar and lose nothing to one.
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
});
