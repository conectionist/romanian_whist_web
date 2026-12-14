import { expect, test, type Page } from "@playwright/test";

// The sheets as the desktop's centred dialog: each as wide as its widest line, its lines and buttons centred where
// the desktop centres them, and its table as wide as its columns' words.

const READY = "body[data-ready]";

async function open(page: Page, name: string, language = "en"): Promise<void> {
  await page.goto(`/look.html?shot=${name}&lang=${language}`);
  await page.waitForSelector(READY);
  await expect(page.locator(".sheet:not([hidden])")).toHaveAttribute("data-placement", "dialog");
}

interface Line {
  role: string;
  // Where the line's words, or its buttons, start and end across the page.
  left: number;
  right: number;
}

interface Measured {
  left: number;
  right: number;
  width: number;
  clientWidth: number;
  scrollWidth: number;
  // The sheet's own room, inside its border and padding.
  contentLeft: number;
  contentRight: number;
  lines: Line[];
}

// What the open sheet is made of, one entry for each line, row of buttons, table and row of cards it has.
async function measure(page: Page): Promise<Measured> {
  return page.evaluate(() => {
    const sheet = document.querySelector<HTMLElement>(".sheet:not([hidden])")!;
    const box = sheet.getBoundingClientRect();
    const style = getComputedStyle(sheet);
    const edge = (side: string) => parseFloat(style.getPropertyValue(`border-${side}-width`)) + parseFloat(style.getPropertyValue(`padding-${side}`));
    const words = (node: Element) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const at = range.getBoundingClientRect();
      return { left: at.left, right: at.right };
    };
    const extent = (nodes: Element[]) => {
      const boxes = nodes.map((node) => node.getBoundingClientRect());
      return { left: Math.min(...boxes.map((at) => at.left)), right: Math.max(...boxes.map((at) => at.right)) };
    };
    const lines: Line[] = [];
    for (const child of Array.from(sheet.children)) {
      if (child.getClientRects().length === 0) {
        continue;
      }
      const role = child.classList.contains("sheet-title")
        ? "title"
        : child.classList.contains("sheet-meta")
          ? "meta"
          : child.classList.contains("sheet-note")
            ? "note"
            : child.classList.contains("sheet-actions")
              ? "actions"
              : child.classList.contains("sheet-table")
                ? "table"
                : child.classList.contains("mini-row")
                  ? "cards"
                  : child.className;
      if (role === "actions" || role === "cards") {
        const parts = Array.from(child.children).filter((part) => part.getClientRects().length > 0);
        lines.push({ role, ...extent(parts.map((part) => (role === "cards" ? part.querySelector(".mini-face") ?? part : part))) });
      } else if (role === "table") {
        const natural = parseFloat((child as HTMLElement).style.getPropertyValue("--natural"));
        const at = child.getBoundingClientRect();
        lines.push({ role, left: at.left, right: at.left + natural });
      } else if (role === "title" || role === "meta" || role === "note") {
        lines.push({ role, ...words(child) });
      } else {
        const at = child.getBoundingClientRect();
        lines.push({ role, left: at.left, right: at.right });
      }
    }
    return {
      left: box.left,
      right: box.right,
      width: box.width,
      clientWidth: sheet.clientWidth,
      scrollWidth: sheet.scrollWidth,
      contentLeft: box.left + edge("left"),
      contentRight: box.right - edge("right"),
      lines,
    };
  });
}

const middle = (line: { left: number; right: number }) => (line.left + line.right) / 2;
const first = (lines: Line[], role: string) => lines.find((line) => line.role === role);

test.describe("the dialogs at 1920 by 1034 under a mouse", () => {
  test.use({ viewport: { width: 1920, height: 1034 }, hasTouch: false, isMobile: false });

  // Each is as wide as its widest line, and under the 720 that a sheet may be.
  const CONTENT_WIDE = ["sheet-round", "sheet-history", "sheet-game-over", "sheet-last-trick", "sheet-pause"];

  for (const name of CONTENT_WIDE) {
    test(`${name} is as wide as its widest line plus its padding`, async ({ page }) => {
      await open(page, name);
      const sheet = await measure(page);
      expect(sheet.width).toBeLessThan(720);
      expect(sheet.scrollWidth).toBeLessThanOrEqual(sheet.clientWidth);
      const widest = Math.max(...sheet.lines.map((line) => line.right - line.left));
      expect(Math.abs(sheet.contentRight - sheet.contentLeft - widest)).toBeLessThanOrEqual(2);
    });
  }

  test("the pause sheet, a title and two buttons, is under 360 wide", async ({ page }) => {
    await open(page, "sheet-pause");
    expect((await measure(page)).width).toBeLessThan(360);
  });

  for (const name of ["sheet-settings", "sheet-about", "sheet-last-trick"]) {
    test(`${name} is narrower than a full sheet`, async ({ page }) => {
      await open(page, name);
      expect((await measure(page)).width).toBeLessThan(720);
    });
  }

  for (const name of ["sheet-rules", "sheet-new-game", "sheet-online", "sheet-create-table", "sheet-lobby"]) {
    test(`${name} keeps the full 720`, async ({ page }) => {
      await open(page, name);
      expect((await measure(page)).width).toBe(720);
    });
  }

  for (const name of ["sheet-round", "sheet-history", "sheet-game-over", "sheet-last-trick", "sheet-pause", "sheet-settings", "sheet-rules", "sheet-about", "sheet-new-game", "sheet-online", "sheet-create-table", "sheet-lobby"]) {
    test(`${name} has its title in the middle`, async ({ page }) => {
      await open(page, name);
      const sheet = await measure(page);
      expect(Math.abs(middle(first(sheet.lines, "title")!) - (sheet.left + sheet.width / 2))).toBeLessThanOrEqual(1);
    });
  }

  for (const [name, roles] of [
    ["sheet-round", ["meta", "note"]],
    ["sheet-history", ["meta"]],
    ["sheet-game-over", ["meta"]],
    ["sheet-last-trick", ["meta"]],
    ["sheet-settings", ["meta"]],
  ] as const) {
    test(`${name} has its ${roles.join(" and ")} in the middle`, async ({ page }) => {
      await open(page, name);
      const sheet = await measure(page);
      for (const role of roles) {
        expect(Math.abs(middle(first(sheet.lines, role)!) - (sheet.left + sheet.width / 2)), role).toBeLessThanOrEqual(1);
      }
    });
  }

  for (const name of ["sheet-round", "sheet-history", "sheet-game-over", "sheet-last-trick", "sheet-pause", "sheet-settings", "sheet-rules", "sheet-about", "sheet-new-game"]) {
    test(`${name} has its buttons in the middle`, async ({ page }) => {
      await open(page, name);
      const sheet = await measure(page);
      expect(Math.abs(middle(first(sheet.lines, "actions")!) - (sheet.left + sheet.width / 2))).toBeLessThanOrEqual(1);
    });
  }

  test("the settings' wait is in the middle, and its row names are at the left", async ({ page }) => {
    await open(page, "sheet-settings");
    const sheet = await measure(page);
    const wait = await page.locator(".sheet:not([hidden]) > .check").evaluate((node) => {
      const at = node.getBoundingClientRect();
      return at.left + at.width / 2;
    });
    expect(Math.abs(wait - (sheet.left + sheet.width / 2))).toBeLessThanOrEqual(1);
    const names = await page.locator(".sheet:not([hidden]) .sliders .name").evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().left));
    for (const left of names) {
      expect(left).toBeCloseTo(sheet.contentLeft, 0);
    }
  });

  test("the rules' list is at the left", async ({ page }) => {
    await open(page, "sheet-rules");
    const align = await page.locator(".sheet:not([hidden]) .rules li").first().evaluate((node) => getComputedStyle(node).textAlign);
    expect(["left", "start"]).toContain(align);
  });

  for (const name of ["sheet-online", "sheet-create-table"]) {
    test(`${name} keeps its line at the left and its buttons at the right`, async ({ page }) => {
      await open(page, name);
      const sheet = await measure(page);
      const meta = first(sheet.lines, "meta")!;
      expect(meta.left).toBeCloseTo(sheet.contentLeft, 0);
      expect(first(sheet.lines, "actions")!.right).toBeCloseTo(sheet.contentRight, 0);
    });
  }

  test("the lobby keeps its buttons spread, the first at the left and the last at the right", async ({ page }) => {
    await open(page, "sheet-lobby");
    const sheet = await measure(page);
    const row = first(sheet.lines, "actions")!;
    expect(row.left).toBeCloseTo(sheet.contentLeft, 0);
    expect(row.right).toBeCloseTo(sheet.contentRight, 0);
  });

  // What the desktop's SheetTable::naturalWidth adds up, read from the page's own text: each column as wide as its
  // widest cell or its whole heading, and 16 more.
  async function table(page: Page) {
    return page.evaluate(() => {
      const node = document.querySelector<HTMLElement>(".sheet:not([hidden]) .sheet-table")!;
      const columns = Number(node.style.getPropertyValue("--columns"));
      const words = (cell: Element) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        return range.getBoundingClientRect().width;
      };
      const need: number[] = Array.from({ length: columns }, () => 0);
      const cells = Array.from(node.children).filter((cell) => !cell.classList.contains("span"));
      cells.forEach((cell, at) => {
        need[at % columns] = Math.max(need[at % columns], words(cell) + 16);
      });
      const widths = cells.slice(0, columns).map((cell) => cell.getBoundingClientRect().width);
      return {
        natural: need.reduce((sum, width) => sum + width + 16, 0),
        set: parseFloat(node.style.getPropertyValue("--natural")),
        width: node.getBoundingClientRect().width,
        left: node.getBoundingClientRect().left,
        need,
        widths,
        cut: cells.filter((cell) => cell.classList.contains("td") && cell.scrollWidth > cell.clientWidth).map((cell) => cell.textContent),
        headingsCut: cells.slice(0, columns).filter((cell) => cell.scrollWidth > cell.clientWidth).map((cell) => cell.textContent),
        classes: node.className,
      };
    });
  }

  for (const name of ["sheet-round", "sheet-game-over", "sheet-history", "sheet-history-5"]) {
    test(`${name}'s table is its columns' words and 16 a column wide, shared out equally, with nothing cut`, async ({ page }) => {
      await open(page, name);
      const sheet = await measure(page);
      const found = await table(page);
      // Measured from the page's text, to within what the browser rounds.
      expect(Math.abs(found.set - found.natural)).toBeLessThanOrEqual(1.5);
      // It is no narrower than that, and wider only where another line of the sheet is: it fills the sheet.
      expect(found.width).toBeGreaterThanOrEqual(found.set - 1);
      expect(Math.abs(found.width - Math.max(found.set, sheet.contentRight - sheet.contentLeft))).toBeLessThanOrEqual(1);
      expect(found.left).toBeGreaterThanOrEqual(sheet.contentLeft - 0.5);
      // The columns that were given more than their words all have the same share.
      const shares = found.widths.filter((width, at) => width > found.need[at] + 1.5);
      expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(1);
      expect(found.cut).toEqual([]);
      expect(found.headingsCut).toEqual([]);
    });
  }

  test("six long names are more than a sheet holds: their headings give way, and the cells and the other headings do not", async ({ page }) => {
    await open(page, "sheet-history-long");
    const sheet = await measure(page);
    const found = await table(page);
    expect(sheet.width).toBe(720);
    expect(found.set).toBeGreaterThan(sheet.contentRight - sheet.contentLeft);
    expect(found.width).toBeLessThanOrEqual(sheet.contentRight - sheet.contentLeft + 0.5);
    expect(found.cut).toEqual([]);
    expect(found.classes).toContain("squeezed");
    expect(found.headingsCut).not.toHaveLength(0);
    // Round and Cards are not names, and keep their words.
    const kept = await page.locator(".sheet:not([hidden]) .sheet-table .th:not(.elide)").evaluateAll((nodes) => nodes.map((node) => node.scrollWidth <= node.clientWidth));
    expect(kept).toEqual([true, true]);
  });
});

// A phone held upright, and any narrow window, gets the dialog no wider than the window less 16 each side.
for (const language of ["en", "ro"]) {
  test.describe(`the dialogs at 390 by 844 under a finger, in ${language === "en" ? "English" : "Romanian"}`, () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    for (const name of ["sheet-round", "sheet-game-over", "sheet-history"]) {
      test(`${name} cuts off no cell and no button, and its table is inside the sheet`, async ({ page }) => {
        await open(page, name, language);
        const found = await page.evaluate(() => {
          const sheet = document.querySelector<HTMLElement>(".sheet:not([hidden])")!;
          const box = sheet.getBoundingClientRect();
          const style = getComputedStyle(sheet);
          const edge = (side: string) => parseFloat(style.getPropertyValue(`border-${side}-width`)) + parseFloat(style.getPropertyValue(`padding-${side}`));
          const table = sheet.querySelector(".sheet-table")!.getBoundingClientRect();
          const buttons = Array.from(sheet.querySelectorAll(".sheet-actions .sheet-btn")).filter((button) => button.getClientRects().length > 0).map((button) => button.getBoundingClientRect());
          const crossing = buttons.some((at, index) => buttons.some((other, again) => again > index && at.left < other.right && other.left < at.right && at.top < other.bottom && other.top < at.bottom));
          return {
            sheet: { left: box.left, right: box.right, top: box.top, bottom: box.bottom },
            content: { left: box.left + edge("left"), right: box.right - edge("right") },
            table: { left: table.left, right: table.right },
            buttons: buttons.map((at) => ({ left: at.left, right: at.right })),
            crossing,
            cut: Array.from(sheet.querySelectorAll<HTMLElement>(".sheet-table .td")).filter((cell) => cell.scrollWidth > cell.clientWidth).map((cell) => cell.textContent),
            sheetCut: sheet.scrollWidth > sheet.clientWidth,
            pageCut: document.documentElement.scrollWidth > window.innerWidth,
          };
        });
        expect(found.cut).toEqual([]);
        expect(found.sheetCut).toBe(false);
        expect(found.pageCut).toBe(false);
        expect(found.table.left).toBeGreaterThanOrEqual(found.content.left - 0.5);
        expect(found.table.right).toBeLessThanOrEqual(found.content.right + 0.5);
        expect(found.sheet.left).toBeGreaterThanOrEqual(0);
        expect(found.sheet.right).toBeLessThanOrEqual(390);
        expect(found.sheet.top).toBeGreaterThanOrEqual(0);
        expect(found.sheet.bottom).toBeLessThanOrEqual(844);
        for (const button of found.buttons) {
          expect(button.left).toBeGreaterThanOrEqual(found.content.left - 0.5);
          expect(button.right).toBeLessThanOrEqual(found.content.right + 0.5);
        }
        expect(found.crossing, "buttons overlap").toBe(false);
      });
    }
  });
}
