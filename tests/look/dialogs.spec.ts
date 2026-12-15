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

// What the desktop's SheetTable::naturalWidth adds up, read from the table's own text: each column as wide as its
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

test.describe("the dialogs at 1920 by 1034 under a mouse", () => {
  test.use({ viewport: { width: 1920, height: 1034 }, hasTouch: false, isMobile: false });

  // Each is as wide as its widest line, and under the 720 that a sheet may be.
  const CONTENT_WIDE = ["sheet-round", "sheet-game-over", "sheet-last-trick", "sheet-pause"];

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

  for (const name of ["sheet-rules", "sheet-rules-full", "sheet-online", "sheet-create-table", "sheet-lobby", "sheet-scores"]) {
    test(`${name} keeps the full 720`, async ({ page }) => {
      await open(page, name);
      expect((await measure(page)).width).toBe(720);
    });
  }

  test("the scores' tabs, in the dialog a phone turned upright makes of them, each keep to one line", async ({ page }) => {
    await open(page, "sheet-scores");
    const lines = await page.locator(".sheet:not([hidden]) .sheet-tab").evaluateAll((tabs) =>
      tabs.map((tab) => {
        const range = document.createRange();
        range.selectNodeContents(tab);
        return new Set(Array.from(range.getClientRects()).map((box) => Math.round(box.top))).size;
      }),
    );
    expect(lines.length).toBeGreaterThan(1);
    expect(new Set(lines)).toEqual(new Set([1]));
  });

  for (const name of ["sheet-round", "sheet-history", "sheet-game-over", "sheet-last-trick", "sheet-pause", "sheet-settings", "sheet-rules", "sheet-rules-full", "sheet-about", "sheet-new-game", "sheet-new-game-all", "sheet-online", "sheet-create-table", "sheet-lobby"]) {
    test(`${name} has its title in the middle`, async ({ page }) => {
      await open(page, name);
      const sheet = await measure(page);
      expect(Math.abs(middle(first(sheet.lines, "title")!) - (sheet.left + sheet.width / 2))).toBeLessThanOrEqual(1);
    });
  }

  for (const [name, roles] of [
    ["sheet-round", ["note"]],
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

  for (const name of ["sheet-round", "sheet-history", "sheet-game-over", "sheet-last-trick", "sheet-pause", "sheet-settings", "sheet-rules", "sheet-rules-full", "sheet-about", "sheet-new-game", "sheet-new-game-all"]) {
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

  for (const name of ["sheet-round", "sheet-game-over", "sheet-history-5"]) {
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
      expect(shares.length, "some column is given more than its words").toBeGreaterThan(0);
      expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(1);
      expect(found.cut).toEqual([]);
      expect(found.headingsCut).toEqual([]);
    });
  }

  // The history's marks need more than the 720 holds, as they do on the desktop, whose sheet is as wide. The headings fit with the
  // room the table has, so none is shortened, and the columns share it equally.
  test("sheet-history is the desktop's 720 wide, its columns sharing the room equally with nothing cut or shortened", async ({ page }) => {
    await open(page, "sheet-history");
    const sheet = await measure(page);
    const found = await table(page);
    expect(sheet.width).toBe(720);
    expect(sheet.scrollWidth).toBeLessThanOrEqual(sheet.clientWidth);
    expect(Math.abs(found.width - (sheet.contentRight - sheet.contentLeft))).toBeLessThanOrEqual(1);
    expect(found.set, "the table's natural width is a little more than its room").toBeGreaterThan(found.width);
    expect(found.classes).not.toMatch(/squeezed|tight/);
    expect(Math.max(...found.widths) - Math.min(...found.widths), "the columns share equally").toBeLessThanOrEqual(1);
    expect(found.cut).toEqual([]);
    expect(found.headingsCut).toEqual([]);
    expect(await page.locator(".sheet:not([hidden]) .sheet-table").evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  });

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

  // The history's table: twelve rounds of six players, so eight columns of thirteen rows, the headings and then the rounds.
  test("sheet-history centres every heading and cell, the marked ones as a group, and has no row of totals", async ({ page }) => {
    await open(page, "sheet-history");
    const cells = await page.evaluate(() => {
      const node = document.querySelector<HTMLElement>(".sheet:not([hidden]) .sheet-table")!;
      const columns = Number(node.style.getPropertyValue("--columns"));
      return Array.from(node.children).map((cell, at) => {
        const box = cell.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(cell);
        const words = range.getBoundingClientRect();
        return {
          column: at % columns,
          text: cell.textContent,
          heading: cell.classList.contains("th"),
          centred: cell.classList.contains("center"),
          align: getComputedStyle(cell).textAlign,
          before: words.left - box.left,
          after: box.right - words.right,
        };
      });
    });
    expect(cells).toHaveLength(8 * 13);
    for (const cell of cells) {
      const where = `${cell.heading ? "heading" : "cell"} of column ${cell.column}, ${cell.text}`;
      expect(cell.centred, where).toBe(true);
      expect(cell.align, where).toBe("center");
      expect(Math.abs(cell.before - cell.after), where).toBeLessThanOrEqual(1);
    }
    // The last round is the last row: its scores are the totals.
    expect(cells.slice(-8, -6).map((cell) => cell.text)).toEqual(["12", "7"]);
    expect(cells.filter((cell) => cell.text === "Total")).toEqual([]);
  });

  test("sheet-history's marked cells read the bid, the taken and the score after the round", async ({ page }) => {
    await open(page, "sheet-history");
    const texts = await page.locator(".sheet:not([hidden]) .sheet-table .td").allTextContents();
    expect(texts).toHaveLength(8 * 12);
    texts.forEach((text, at) => {
      expect(text, `cell ${at}`).toMatch(at % 8 < 2 ? /^\d+$/ : /^(\d|–) \d −?\d+$/);
    });
    // Round 1 of one card: Ana bid 1 and took it, Dan bid 1 and took none, and the other four bid 0 and took none. The score after
    // it is 6, −1 and 5.
    expect(texts.slice(0, 8)).toEqual(["1", "1", "0 0 5", "1 1 6", "0 0 5", "0 0 5", "1 0 −1", "0 0 5"]);
  });

  // The text of a cell as it is drawn and as it is copied: one plain space between the parts, and not a line for each.
  test("sheet-history's marked cells read '2 1 40' as drawn and as copied, with single plain spaces", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page, "sheet-history");
    const cells = page.locator(".sheet:not([hidden]) .sheet-table .td.marked");
    const drawn = await cells.evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).innerText));
    expect(drawn).toHaveLength(6 * 12);
    for (const text of drawn) {
      expect(text).toMatch(/^(\d|–) \d −?\d+$/);
    }
    expect(drawn.slice(0, 6)).toEqual(["0 0 5", "1 1 6", "0 0 5", "0 0 5", "1 0 −1", "0 0 5"]);

    const copy = async () => {
      await page.keyboard.press("Control+C");
      return page.evaluate(() => navigator.clipboard.readText());
    };
    // Dan's cell of round 1, selected and copied.
    await cells.nth(4).evaluate((node) => getSelection()!.selectAllChildren(node));
    expect(await page.evaluate(() => getSelection()!.toString())).toBe("1 0 −1");
    expect(await copy()).toBe("1 0 −1");
    // The whole of round 1: its cells are lines, and each marked one is one line.
    await page.evaluate(() => {
      const children = Array.from(document.querySelector(".sheet:not([hidden]) .sheet-table")!.children);
      const range = document.createRange();
      range.setStartBefore(children[8]);
      range.setEndAfter(children[15]);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(range);
    });
    expect((await copy()).split("\n").filter((line) => line !== "")).toEqual(["1", "1", "0 0 5", "1 1 6", "0 0 5", "0 0 5", "1 0 −1", "0 0 5"]);
  });

  // An exact bid has both figures green; a miss has them plain, with a red line struck across the bid, and the score after the round
  // is plain whatever it is.
  test("sheet-history colours an exact bid's two marks, strikes a missed bid, and leaves the score plain", async ({ page }) => {
    await open(page, "sheet-history");
    const found = await page.evaluate(() => {
      const colourOf = (variable: string) => {
        const probe = document.createElement("span");
        probe.style.color = `var(${variable})`;
        document.body.append(probe);
        const colour = getComputedStyle(probe).color;
        probe.remove();
        return colour;
      };
      const ch = (() => {
        const probe = document.createElement("span");
        probe.style.cssText = "position:absolute;width:100ch";
        document.querySelector(".sheet:not([hidden]) .sheet-table .td.marked")!.append(probe);
        const width = probe.getBoundingClientRect().width / 100;
        probe.remove();
        return width;
      })();
      const cells = Array.from(document.querySelectorAll<HTMLElement>(".sheet:not([hidden]) .sheet-table .td.marked")).map((cell) => {
        const [bid, taken, ...more] = Array.from(cell.querySelectorAll<HTMLElement>(".mark"));
        const slot = cell.querySelector<HTMLElement>(".slot")!;
        const line = getComputedStyle(bid, "::after");
        return {
          text: cell.textContent,
          marks: more.length + 2,
          bid: bid.textContent,
          taken: taken.textContent,
          bidColour: getComputedStyle(bid).color,
          takenColour: getComputedStyle(taken).color,
          slotColour: getComputedStyle(slot).color,
          cellColour: getComputedStyle(cell).color,
          slotClass: slot.className,
          struck: [bid.classList.contains("struck"), taken.classList.contains("struck")],
          takenLine: getComputedStyle(taken, "::after").content,
          line: {
            content: line.content,
            position: line.position,
            background: line.backgroundImage,
            left: parseFloat(line.left),
            right: parseFloat(line.right),
            top: parseFloat(line.top),
            bottom: parseFloat(line.bottom),
            markHeight: bid.getBoundingClientRect().height,
          },
        };
      });
      return { cells, good: colourOf("--good"), bad: colourOf("--bad"), ch };
    });
    expect(found.cells).toHaveLength(6 * 12);
    const exact = found.cells.filter((cell) => cell.bid === cell.taken);
    const missed = found.cells.filter((cell) => cell.bid !== cell.taken);
    expect(exact.length, "the history has an exact bid").toBeGreaterThan(0);
    expect(missed.length, "the history has a miss").toBeGreaterThan(0);
    for (const cell of found.cells) {
      expect(cell.marks, cell.text!).toBe(2);
      expect(cell.slotColour, `${cell.text}'s score is plain`).toBe(cell.cellColour);
      expect(cell.slotClass, `${cell.text}'s score has no tone`).toBe("slot");
      expect(cell.struck[1], `${cell.text}'s taken is never struck`).toBe(false);
      expect(cell.takenLine, `${cell.text}'s taken has no line`).toBe("none");
    }
    for (const cell of exact) {
      expect([cell.bidColour, cell.takenColour], `${cell.text} is exact`).toEqual([found.good, found.good]);
      expect(cell.struck[0], `${cell.text} is exact, with no line`).toBe(false);
      expect(cell.line.content, `${cell.text} is exact, with no line`).toBe("none");
    }
    for (const cell of missed) {
      expect([cell.bidColour, cell.takenColour], `${cell.text} is a miss, with plain marks`).toEqual([cell.cellColour, cell.cellColour]);
      expect(cell.cellColour).not.toBe(found.good);
      expect(cell.struck[0], `${cell.text} is a miss, with its bid struck`).toBe(true);
      expect(cell.line.position).toBe("absolute");
      expect(cell.line.background, `${cell.text}'s line is red`).toContain(found.bad);
      // 0.15 of a figure past the figure on each side, and from below its foot to above its top.
      expect(cell.line.left).toBeCloseTo(-0.15 * found.ch, 1);
      expect(cell.line.right).toBeCloseTo(-0.15 * found.ch, 1);
      expect(cell.line.top).toBeGreaterThanOrEqual(-2);
      expect(cell.line.markHeight - cell.line.bottom).toBeLessThanOrEqual(cell.line.markHeight + 2);
      expect(cell.line.markHeight - cell.line.bottom - cell.line.top).toBeGreaterThan(10);
    }
  });

  // The marks are 0.6 of a figure apart, a figure's gap comes before the score, and the score is right-aligned in a slot as
  // wide as the column's widest: so the same parts of every row stand in the same place.
  test("sheet-history lines up the marks and the scores from row to row, 0.6 and one figure apart", async ({ page }) => {
    await open(page, "sheet-history");
    const found = await page.evaluate(() => {
      const node = document.querySelector<HTMLElement>(".sheet:not([hidden]) .sheet-table")!;
      const probe = document.createElement("span");
      probe.style.cssText = "position:absolute;width:100ch";
      node.querySelector(".td.marked")!.append(probe);
      const ch = probe.getBoundingClientRect().width / 100;
      probe.remove();
      const columns: Record<number, { scoreRight: number[]; slotRight: number[]; slotWidth: number[]; widest: number; groupLeft: number[]; groupRight: number[]; marksGap: number[]; slotGap: number[] }> = {};
      Array.from(node.children).forEach((cell, at) => {
        const column = at % Number(node.style.getPropertyValue("--columns"));
        if (!cell.classList.contains("marked")) {
          return;
        }
        const [first, second] = Array.from(cell.querySelectorAll<HTMLElement>(".mark")).map((mark) => mark.getBoundingClientRect());
        const slot = cell.querySelector<HTMLElement>(".slot")!;
        const box = slot.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(slot);
        const score = range.getBoundingClientRect();
        const entry = (columns[column] ??= { scoreRight: [], slotRight: [], slotWidth: [], widest: 0, groupLeft: [], groupRight: [], marksGap: [], slotGap: [] });
        entry.scoreRight.push(score.right);
        entry.slotRight.push(box.right);
        entry.slotWidth.push(box.width);
        entry.widest = Math.max(entry.widest, score.width);
        entry.groupLeft.push(first.left);
        entry.groupRight.push(box.right);
        entry.marksGap.push(second.left - first.right);
        entry.slotGap.push(box.left - second.right);
      });
      return { ch, columns: Object.entries(columns).map(([column, entry]) => ({ column: Number(column), ...entry })) };
    });
    expect(found.columns.map((column) => column.column)).toEqual([2, 3, 4, 5, 6, 7]);
    const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
    for (const column of found.columns) {
      const where = `column ${column.column}`;
      expect(spread(column.scoreRight), `${where}: the scores' right edges`).toBeLessThanOrEqual(0.5);
      expect(spread(column.slotRight), `${where}: the slots' right edges`).toBeLessThanOrEqual(0.5);
      expect(spread(column.groupLeft), `${where}: the groups' left edges`).toBeLessThanOrEqual(0.5);
      expect(spread(column.slotWidth), `${where}: the slots' widths`).toBeLessThanOrEqual(0.5);
      // A slot is as wide as the widest score, and no wider.
      expect(Math.abs(column.slotWidth[0] - column.widest), `${where}: the slot is as wide as the widest score`).toBeLessThanOrEqual(0.5);
      for (const gap of column.marksGap) {
        expect(Math.abs(gap - 0.6 * found.ch), `${where}: the marks' gap`).toBeLessThanOrEqual(0.5);
      }
      for (const gap of column.slotGap) {
        expect(Math.abs(gap - found.ch), `${where}: the gap before the score`).toBeLessThanOrEqual(0.5);
      }
    }
  });

  // Round and Cards take only their words, and the names share what is left, as the desktop's sharedWidths does.
  test("sheet-history-long gives Round and Cards only their words, and the names the rest in equal shares, with each cut name a tooltip", async ({ page }) => {
    await open(page, "sheet-history-long");
    const found = await table(page);
    expect(found.classes).toContain("squeezed");
    for (const column of [0, 1]) {
      expect(found.widths[column], `column ${column} is no wider than its words`).toBeLessThanOrEqual(found.need[column] + 1);
      expect(found.widths[column], `column ${column} is as wide as its words`).toBeGreaterThanOrEqual(found.need[column] - 1);
    }
    const names = found.widths.slice(2);
    expect(Math.max(...names) - Math.min(...names), "the names share equally").toBeLessThanOrEqual(1);
    expect(found.widths.reduce((sum, width) => sum + width, 0)).toBeCloseTo(found.width, 0);
    expect(found.cut).toEqual([]);
    // A heading that is cut has its whole name as a tooltip, which one that is not cut does not have.
    const headings = await page.locator(".sheet:not([hidden]) .sheet-table .th").evaluateAll((nodes) =>
      nodes.map((node) => {
        const style = getComputedStyle(node);
        const range = document.createRange();
        range.selectNodeContents(node);
        const room = node.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        return { text: node.textContent, cut: range.getBoundingClientRect().width > room + 0.01, title: node.getAttribute("title") };
      }),
    );
    expect(headings.filter((heading) => heading.cut).length, "some names are cut").toBeGreaterThan(0);
    for (const heading of headings) {
      expect(heading.title, `${heading.text}'s tooltip`).toBe(heading.cut ? heading.text : null);
    }
    expect(headings.slice(0, 2).map((heading) => heading.cut)).toEqual([false, false]);
  });

  // The round's table: Bid, Taken and Result are centred in their columns, headings and cells, and Player is at the left.
  test("sheet-round centres Bid, Taken and Result, headings and cells, and keeps Player at the left", async ({ page }) => {
    await open(page, "sheet-round");
    const cells = await page.evaluate(() => {
      const node = document.querySelector<HTMLElement>(".sheet:not([hidden]) .sheet-table")!;
      const columns = Number(node.style.getPropertyValue("--columns"));
      return Array.from(node.children).map((cell, at) => {
        const box = cell.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(cell);
        const words = range.getBoundingClientRect();
        return {
          column: at % columns,
          heading: cell.classList.contains("th"),
          centred: cell.classList.contains("center"),
          align: getComputedStyle(cell).textAlign,
          before: words.left - box.left,
          after: box.right - words.right,
        };
      });
    });
    expect(cells).toHaveLength(4 * 7);
    for (const cell of cells) {
      const where = `${cell.heading ? "heading" : "cell"} of column ${cell.column}`;
      if (cell.column === 0) {
        expect(cell.centred, where).toBe(false);
        expect(["left", "start"], where).toContain(cell.align);
        // Its words start after the cell's own padding, and not in the middle.
        expect(cell.before, where).toBeLessThanOrEqual(8.5);
      } else {
        expect(cell.centred, where).toBe(true);
        expect(cell.align, where).toBe("center");
        expect(Math.abs(cell.before - cell.after), where).toBeLessThanOrEqual(1);
      }
    }
  });

  test("sheet-round's Result cell reads '34 +6 → 40', with only the round's score coloured", async ({ page }) => {
    await open(page, "sheet-round");
    const results = await page.locator(".sheet:not([hidden]) .sheet-table .td:nth-child(4n)").evaluateAll((cells) =>
      cells.map((cell) => {
        const inner = cell.querySelector("span");
        const colour = (node: Element) => getComputedStyle(node).color;
        const plain = colour(cell);
        return {
          text: cell.textContent,
          classes: cell.className,
          inner: inner === null ? null : { text: inner.textContent, classes: inner.className, differs: colour(inner) !== plain },
          // The words round the score are the cell's own text nodes, in its plain colour.
          around: Array.from(cell.childNodes).filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent),
        };
      }),
    );
    expect(results.map((result) => result.text)).toEqual(["34 +6 → 40", "41 −1 → 40", "28 +5 → 33", "19 −1 → 18", "37 −1 → 36", "30 +5 → 35"]);
    expect(results.map((result) => result.inner?.text)).toEqual(["+6", "−1", "+5", "−1", "−1", "+5"]);
    expect(results.map((result) => result.inner?.classes)).toEqual(["good", "bad", "good", "bad", "bad", "good"]);
    expect(results.map((result) => result.inner?.differs)).toEqual(Array(6).fill(true));
    for (const result of results) {
      expect(result.classes).not.toMatch(/good|bad/);
      expect(result.around).toHaveLength(2);
    }
  });

  // A name longer than the names' column holds is cut at 150 under a mouse and shown whole in a tooltip. A name that fits has
  // no tooltip, and the table's natural width counts no more than 150 for the column.
  test("sheet-round-long cuts a name that is more than 134 pixels at the cell's 150, with its whole name as a tooltip", async ({ page }) => {
    await open(page, "sheet-round-long");
    const names = await page.locator(".sheet:not([hidden]) .sheet-table .td.first").evaluateAll((cells) =>
      cells.map((cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        return {
          text: cell.textContent,
          width: cell.getBoundingClientRect().width,
          words: range.getBoundingClientRect().width,
          cut: cell.scrollWidth > cell.clientWidth,
          title: cell.getAttribute("title"),
          ellipsis: getComputedStyle(cell).textOverflow,
        };
      }),
    );
    expect(names.map((name) => name.text)).toEqual(["Alexandru-Constantin", "Ana", "Bogdan", "Mălina-Ioana Popa", "Dan", "Elena"]);
    for (const name of names) {
      // The cell's 150 leaves 134 for the words.
      const long = name.words > 134;
      expect(name.cut, `${name.text} is cut`).toBe(long);
      expect(name.title, `${name.text}'s tooltip`).toBe(long ? name.text : null);
      expect(name.width, `${name.text}'s cell`).toBeLessThanOrEqual(150.5);
    }
    expect(names[0].words, "the longest name is more than the room").toBeGreaterThan(134);
    expect(names[0].ellipsis).toBe("ellipsis");
    // A name of 17 letters is 128 wide in this face, so it has the room.
    expect(names[3].words).toBeLessThanOrEqual(134);
    // The longest name's cell is the cap, so the column is as wide as the longest name allows.
    expect(names[0].width).toBeCloseTo(150, 0);

    const found = await table(page);
    expect(found.need[0], "the names' words are wider than the cap").toBeGreaterThan(150);
    // Player counts 150 and its 16, and every other column its words and 16.
    const natural = 150 + 16 + found.need.slice(1).reduce((sum, width) => sum + width + 16, 0);
    expect(Math.abs(found.set - natural)).toBeLessThanOrEqual(1.5);
    // The capped column takes no share of what the others share: it is its cap, and the table is the natural width.
    expect(found.widths[0]).toBeCloseTo(150, 0);
    expect(found.cut).toEqual(["Alexandru-Constantin"]);
  });

  test("a tooltip on a name that is not cut goes when the window changes, and a cut name keeps its own", async ({ page }) => {
    await open(page, "sheet-round-long");
    const cells = page.locator(".sheet:not([hidden]) .sheet-table .td.first");
    await cells.nth(1).evaluate((cell) => cell.setAttribute("title", "stale"));
    await expect(cells.nth(1)).toHaveAttribute("title", "stale");
    await page.setViewportSize({ width: 1920, height: 1000 });
    await expect(cells.nth(1)).not.toHaveAttribute("title", /.*/);
    await expect(cells.nth(0)).toHaveAttribute("title", "Alexandru-Constantin");
  });

  // The browser draws the ellipsis on any overflow, a fraction of a pixel included, so the tooltip is given on any.
  test("a name cut by a fraction of a pixel has its tooltip too", async ({ page }) => {
    await open(page, "sheet-round-long");
    const cell = page.locator(".sheet:not([hidden]) .sheet-table .td.first").nth(3);
    await expect(cell).not.toHaveAttribute("title", /.*/);
    // Spaced out until its words are 134.1 to 134.4 wide in a room of 134: the integer widths cannot tell.
    const overflow = await cell.evaluate((node) => {
      const element = node as HTMLElement;
      const words = () => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getBoundingClientRect().width;
      };
      const base = words();
      const letters = (element.textContent ?? "").length;
      for (let step = 0; step < 400; step++) {
        element.style.letterSpacing = `${(134.25 - base) / letters + (step - 200) * 0.0005}px`;
        const width = words();
        if (width > 134.1 && width < 134.4) {
          return { words: width, whole: element.scrollWidth <= element.clientWidth };
        }
      }
      return null;
    });
    expect(overflow, "words of a fraction over the room were found").not.toBeNull();
    expect(overflow!.whole, "the integer widths see no overflow").toBe(true);
    await page.setViewportSize({ width: 1920, height: 1000 });
    await expect(cell).toHaveAttribute("title", "Mălina-Ioana Popa");
  });

  // A table is measured again when the primary pointer changes, since the cap depends on it. The test stands in for the
  // media query list, so that the change can be told without the window changing.
  test("a table is measured again when the primary pointer changes", async ({ page }) => {
    await page.addInitScript(() => {
      const real = window.matchMedia.bind(window);
      const listeners: ((event: Event) => void)[] = [];
      window.matchMedia = (query: string) => {
        if (query !== "(pointer: coarse)") {
          return real(query);
        }
        const found = real(query);
        return {
          get matches() {
            return found.matches;
          },
          media: query,
          addEventListener: (_type: string, listener: (event: Event) => void) => listeners.push(listener),
          removeEventListener: () => undefined,
        } as unknown as MediaQueryList;
      };
      (window as unknown as { tellPointerChange: () => void }).tellPointerChange = () => listeners.forEach((listener) => listener(new Event("change")));
    });
    await open(page, "sheet-round-long");
    const cell = page.locator(".sheet:not([hidden]) .sheet-table .td.first").nth(1);
    await cell.evaluate((node) => node.setAttribute("title", "stale"));
    await page.evaluate(() => (window as unknown as { tellPointerChange: () => void }).tellPointerChange());
    await expect(cell).not.toHaveAttribute("title", /.*/);
  });

  // The desktop's sheet is 418 wide, set by its title; the web app's title is a pixel or two narrower in its own face.
  test("sheet-round is as wide as the desktop's, 418, to within a few pixels", async ({ page }) => {
    await open(page, "sheet-round");
    expect(Math.abs((await measure(page)).width - 418)).toBeLessThanOrEqual(3);
  });

  // Forget puts its question where the buttons were. The question is as wide as the sheet is, and the sheet does not
  // jump when it comes up.
  for (const language of ["en", "ro"]) {
    test(`the about sheet keeps its width and place when Forget asks its question, in ${language}`, async ({ page }) => {
      await open(page, "sheet-about", language);
      const before = await measure(page);
      await page.locator('.sheet:not([hidden]) [data-action="forget"]').click();
      await expect(page.locator(".sheet:not([hidden]) .about-confirm")).toBeVisible();
      const after = await measure(page);
      expect(after.width).toBe(before.width);
      expect(after.left).toBe(before.left);
      const asked = await page.locator(".sheet:not([hidden]) .about-confirm").evaluate((row) => {
        const at = row.getBoundingClientRect();
        return {
          buttons: Array.from(row.querySelectorAll(".sheet-btn")).map((button) => ({ left: button.getBoundingClientRect().left, right: button.getBoundingClientRect().right })),
          left: at.left,
          right: at.right,
          cut: row.scrollWidth > row.clientWidth,
        };
      });
      expect(asked.buttons).toHaveLength(2);
      for (const button of asked.buttons) {
        expect(button.left).toBeGreaterThanOrEqual(after.contentLeft - 0.5);
        expect(button.right).toBeLessThanOrEqual(after.contentRight + 0.5);
      }
      expect(asked.cut).toBe(false);
    });
  }

  // The round's hold line counts seconds down. However long its names, it wraps in the sheet and the sheet is as wide as
  // it is without the line, so a second more or less never moves it.
  test("the round sheet's hold line never sets the sheet's width, whatever it says", async ({ page }) => {
    await open(page, "sheet-round");
    const widthWith = async (text: string) => {
      await page.locator(".sheet:not([hidden]) .hold").evaluate((line, said) => {
        line.textContent = said;
        (line as HTMLElement).hidden = said === "";
      }, text);
      return (await measure(page)).width;
    };
    const without = await widthWith("");
    const names = "Alexandrina-Maria, Constantin-Mihai, Gheorghița Elena, Bogdănescu Radu and Ecaterina Ioana";
    expect(await widthWith(`Waiting for ${names}: 23 s`)).toBe(without);
    expect(await widthWith(`Waiting for ${names}: 9 s`)).toBe(without);
  });
});

// A window with less room than the table's natural width, though not less than its words.
test.describe("a dialog narrower than its table's natural width, under a mouse", () => {
  test.use({ viewport: { width: 660, height: 1034 }, hasTouch: false, isMobile: false });

  test("sheet-history shortens no heading while its whole headings fit", async ({ page }) => {
    await open(page, "sheet-history");
    const found = await table(page);
    const room = await page.locator(".sheet:not([hidden]) .sheet-table").evaluate((node) => node.clientWidth);
    expect(found.set, "the table's natural width is more than its room").toBeGreaterThan(room);
    expect(found.classes).not.toMatch(/squeezed|tight/);
    expect(found.headingsCut).toEqual([]);
    expect(found.cut).toEqual([]);
    const scrolls = await page.locator(".sheet:not([hidden]) .sheet-table").evaluate((node) => node.scrollWidth > node.clientWidth);
    expect(scrolls).toBe(false);
  });
});

test.describe("a dialog narrower than its table's words, under a mouse", () => {
  test.use({ viewport: { width: 600, height: 1034 }, hasTouch: false, isMobile: false });

  test("sheet-history shortens the names' headings, and no cell", async ({ page }) => {
    await open(page, "sheet-history");
    const found = await table(page);
    expect(found.classes).toContain("squeezed");
    expect(found.headingsCut).not.toHaveLength(0);
    expect(found.cut).toEqual([]);
  });

  test("sheet-history's tooltips on its cut headings go when the window has the room for them", async ({ page }) => {
    await open(page, "sheet-history");
    const headings = page.locator(".sheet:not([hidden]) .sheet-table .th");
    const cut = await headings.evaluateAll((nodes) => nodes.filter((node) => node.scrollWidth > node.clientWidth).map((node) => [node.textContent, node.getAttribute("title")]));
    expect(cut).not.toHaveLength(0);
    for (const [text, title] of cut) {
      expect(title).toBe(text);
    }
    await page.setViewportSize({ width: 1920, height: 1034 });
    await expect(page.locator(".sheet:not([hidden]) .sheet-table .th[title]")).toHaveCount(0);
  });
});

// A window narrower than the round results' table under a mouse: a name that fits its 134 is never cut. The headings that
// elide give way first, then all of them, and then the table scrolls and is a stop of the keyboard.
for (const language of ["en", "ro"]) {
  for (const width of [400, 360]) {
    test.describe(`the round results in a dialog ${width} wide under a mouse, in ${language}`, () => {
      test.use({ viewport: { width, height: 1034 }, hasTouch: false, isMobile: false });

      // What the open sheet's table is: its names, its column of them, and the shape it has been given.
      async function shape(page: Page) {
        return page.evaluate(() => {
          const node = document.querySelector<HTMLElement>(".sheet:not([hidden]) .sheet-table")!;
          const names = Array.from(node.querySelectorAll<HTMLElement>(".td.first")).map((cell) => {
            const range = document.createRange();
            range.selectNodeContents(cell);
            const words = range.getBoundingClientRect().width;
            return { text: cell.textContent, words, cut: words > cell.getBoundingClientRect().width - 16 + 0.01, title: cell.getAttribute("title") };
          });
          return {
            names,
            player: node.querySelector<HTMLElement>(".th")!.getBoundingClientRect().width,
            scrolls: node.scrollWidth > node.clientWidth,
            classes: node.className,
            tabindex: node.getAttribute("tabindex"),
            role: node.getAttribute("role"),
            headingsCut: Array.from(node.querySelectorAll<HTMLElement>(".th")).filter((heading) => heading.scrollWidth > heading.clientWidth).map((heading) => heading.textContent),
          };
        });
      }

      for (const name of ["sheet-round", "sheet-round-long"]) {
        test(`${name} cuts no name that has the room, and gives way in the order of the headings, then the scroll`, async ({ page }) => {
          await open(page, name, language);
          const found = await shape(page);
          for (const each of found.names) {
            if (each.words <= 134) {
              expect(each.cut, `${each.text} is cut`).toBe(false);
              expect(each.title, `${each.text} has a tooltip`).toBeNull();
            }
          }
          // The column is as wide as its widest name, up to the 150 of the cap.
          expect(found.player).toBeGreaterThanOrEqual(Math.min(Math.max(...found.names.map((each) => each.words)) + 16, 150) - 0.5);
          // A heading is cut only once the headings have been let give way, and a table that scrolls has done with that.
          if (found.headingsCut.length > 0) {
            expect(found.classes).toContain("squeezed");
          }
          if (found.scrolls) {
            expect(found.classes).not.toMatch(/squeezed|tight/);
            expect(found.headingsCut).toEqual([]);
            expect(found.tabindex).toBe("0");
            expect(found.role).toBe("region");
          }
        });
      }

      test(`sheet-round-long ${width === 400 ? "gives its headings the room, and does not scroll" : "scrolls, with no heading cut"}`, async ({ page }) => {
        await open(page, "sheet-round-long", language);
        const found = await shape(page);
        // Only the name over the cap is cut, at the cap.
        expect(found.names.filter((each) => each.cut).map((each) => each.text)).toEqual(["Alexandru-Constantin"]);
        if (width === 400) {
          expect(found.classes).toContain("tight");
          expect(found.headingsCut).toHaveLength(2);
          expect(found.scrolls).toBe(false);
          expect(found.tabindex).toBeNull();
        } else {
          expect(found.scrolls).toBe(true);
          expect(found.headingsCut).toEqual([]);
          expect(found.tabindex).toBe("0");
        }
      });
    });
  }
}

// A tablet, or a window under a finger that is wide enough for the dialog, cannot hover for a tooltip: no name is cut.
test.describe("the dialogs at 1180 by 820 under a finger", () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test("sheet-round-long shows every name whole, with no tooltip", async ({ page }) => {
    await open(page, "sheet-round-long");
    // The cap is lifted by the pointer, so the pointer is what the test needs to be sure of.
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    const names = await page.locator(".sheet:not([hidden]) .sheet-table .td.first").evaluateAll((cells) =>
      cells.map((cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        return {
          text: cell.textContent,
          width: cell.getBoundingClientRect().width,
          words: range.getBoundingClientRect().width,
          cut: cell.scrollWidth > cell.clientWidth,
          title: cell.getAttribute("title"),
        };
      }),
    );
    expect(names.map((name) => name.text)).toEqual(["Alexandru-Constantin", "Ana", "Bogdan", "Mălina-Ioana Popa", "Dan", "Elena"]);
    for (const name of names) {
      expect(name.cut, `${name.text} is cut`).toBe(false);
      expect(name.title, `${name.text} has a tooltip`).toBeNull();
      expect(name.width, `${name.text}'s cell`).toBeGreaterThanOrEqual(name.words + 16 - 0.5);
    }
    // The column is as wide as the longest name, which is more than the cap of a mouse.
    expect(Math.max(...names.map((name) => name.width))).toBeGreaterThan(150);
    const found = await table(page);
    expect(found.cut).toEqual([]);
    expect(found.set).toBeGreaterThan(150 + 16 + found.need.slice(1).reduce((sum, width) => sum + width + 16, 0));
  });

  // The history's six long names are more than the dialog holds. Under a mouse they are shortened, with a tooltip; under a finger
  // there is no tooltip to give, so every heading stays whole and the table scrolls sideways.
  test("sheet-history-long cuts no heading and gives none a tooltip, and scrolls sideways", async ({ page }) => {
    await open(page, "sheet-history-long");
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    const node = page.locator(".sheet:not([hidden]) .sheet-table");
    const found = await node.evaluate((table) => ({
      classes: table.className,
      scrolls: table.scrollWidth > table.clientWidth,
      headings: Array.from(table.querySelectorAll<HTMLElement>(".th")).map((heading) => {
        const style = getComputedStyle(heading);
        const range = document.createRange();
        range.selectNodeContents(heading);
        const room = heading.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        return { text: heading.textContent, cut: range.getBoundingClientRect().width > room + 0.01 || heading.scrollWidth > heading.clientWidth, title: heading.getAttribute("title") };
      }),
    }));
    expect(found.headings.map((heading) => heading.text)).toEqual(["Round", "Cards", "Alexandrina-Maria", "Constantin-Mihai", "Gheorghița Elena", "Bogdănescu Radu", "Ecaterina Ioana", "Mălina-Ioana Ana"]);
    expect(found.headings.filter((heading) => heading.cut)).toEqual([]);
    expect(found.headings.filter((heading) => heading.title !== null)).toEqual([]);
    expect(found.classes).not.toMatch(/squeezed|tight/);
    expect(found.scrolls).toBe(true);
    await expect(node).toHaveAttribute("tabindex", "0");
    await expect(node).toHaveAttribute("role", "region");
    expect(await table(page).then((each) => each.cut)).toEqual([]);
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

// A table wider than its sheet scrolls sideways, and what the reader did to it stays when the window changes.
test.describe("a history that scrolls sideways at 390 by 844 under a finger", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  const TABLE = ".sheet:not([hidden]) .sheet-table";

  // The sheet is placed again, and its tables measured again, whenever the window changes size: the phone's address bar
  // showing or hiding is one.
  test("keeps where it was scrolled to when the window is a little taller or shorter", async ({ page }) => {
    await open(page, "sheet-history");
    const scrolled = await page.locator(TABLE).evaluate((node) => {
      node.scrollLeft = 120;
      return { left: node.scrollLeft, room: node.scrollWidth - node.clientWidth };
    });
    expect(scrolled.room, "the table scrolls sideways").toBeGreaterThan(120);
    expect(scrolled.left).toBe(120);
    for (const height of [800, 880]) {
      const top = await page.locator(".sheet:not([hidden])").evaluate((node) => node.getBoundingClientRect().top);
      await page.setViewportSize({ width: 390, height });
      // The sheet stands in the middle, so it has been placed, and its table measured, once its top has moved.
      await expect.poll(() => page.locator(".sheet:not([hidden])").evaluate((node) => node.getBoundingClientRect().top)).not.toBe(top);
      expect(await page.locator(TABLE).evaluate((node) => node.scrollLeft), `at ${height} high`).toBe(120);
    }
  });

  // A note under the rows asks nothing of the columns, so measuring them leaves it out and the sheet is shorter for a moment.
  test("keeps where its sheet was scrolled down to, with a note under the rows, when the window is a little taller or shorter", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 500 });
    await open(page, "sheet-history");
    const sheet = page.locator(".sheet:not([hidden])");
    const scrolled = await sheet.evaluate((node) => {
      const note = document.createElement("div");
      note.className = "td span";
      note.textContent = "A long note, and then some more words after it. ".repeat(40);
      node.querySelector(".sheet-table")!.append(note);
      node.scrollTop = node.scrollHeight;
      return { top: node.scrollTop };
    });
    expect(scrolled.top, "the sheet is scrolled to its foot").toBeGreaterThan(300);
    const height = await sheet.evaluate((node) => node.getBoundingClientRect().height);
    await page.setViewportSize({ width: 390, height: 480 });
    // A sheet taller than the window is as tall as the window less 32, so it has been placed once that has changed.
    await expect.poll(() => sheet.evaluate((node) => node.getBoundingClientRect().height)).not.toBe(height);
    expect(await sheet.evaluate((node) => node.scrollTop)).toBe(scrolled.top);
  });

  test("is a stop of the keyboard, named by the sheet's title, and the arrow keys scroll it", async ({ page }) => {
    await open(page, "sheet-history");
    const node = page.locator(TABLE);
    await expect(node).toHaveAttribute("tabindex", "0");
    await expect(node).toHaveAttribute("role", "region");
    await expect(node).toHaveAttribute("aria-labelledby", "sheet-history-title");
    await expect(page.locator("#sheet-history-title")).toHaveCount(1);
    await page.locator('.sheet:not([hidden]) [data-action="close"]').focus();
    await page.keyboard.press("Shift+Tab");
    await expect(node).toBeFocused();
    const ring = await node.evaluate((table) => ({ visible: table.matches(":focus-visible"), style: getComputedStyle(table).outlineStyle }));
    expect(ring).toEqual({ visible: true, style: "solid" });
    expect(await node.evaluate((table) => table.scrollLeft)).toBe(0);
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => node.evaluate((table) => table.scrollLeft)).toBeGreaterThan(0);
  });
});

test.describe("a history that stops scrolling sideways, under a mouse", () => {
  test.use({ viewport: { width: 480, height: 900 }, hasTouch: false, isMobile: false });

  test("is a stop of the keyboard only while it scrolls", async ({ page }) => {
    await open(page, "sheet-history");
    const node = page.locator(".sheet:not([hidden]) .sheet-table");
    await expect(node).toHaveAttribute("tabindex", "0");
    await page.setViewportSize({ width: 1920, height: 1034 });
    await expect(node).not.toHaveAttribute("tabindex", /.*/);
    await expect(node).not.toHaveAttribute("role", /.*/);
    await expect(node).not.toHaveAttribute("aria-labelledby", /.*/);
  });
});

const NEW_GAME = ["sheet-new-game", "sheet-new-game-more", "sheet-new-game-all"];

// The fields and lists of New Game whose words do not fit in them, when every name is as long as a name may be. A list is
// as wide as its longest choice when its width is left to it.
async function cutFields(page: Page): Promise<string[]> {
  const sheet = page.locator(".sheet:not([hidden])");
  for (const name of await sheet.locator('input[type="text"]:visible').all()) {
    await name.fill("Alexandru-Constantin");
  }
  return sheet.evaluate((node) => {
    const cut: string[] = [];
    for (const field of Array.from(node.querySelectorAll<HTMLInputElement | HTMLSelectElement>(".field")).filter((each) => each.checkVisibility())) {
      let whole = field.scrollWidth <= field.clientWidth;
      if (field instanceof HTMLSelectElement) {
        const natural = field.cloneNode(true) as HTMLElement;
        natural.style.cssText = "position: absolute; width: auto";
        node.append(natural);
        whole = field.offsetWidth >= natural.offsetWidth;
        natural.remove();
      }
      if (!whole) {
        cut.push(field.name);
      }
    }
    return cut;
  });
}

// What is out of the fields' column, or takes more lines than it may.
async function overflowing(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const body = document.querySelector<HTMLElement>(".sheet:not([hidden]) .ng-body")!;
    const column = body.querySelector(".ng-you")!.getBoundingClientRect();
    return Array.from(body.querySelectorAll<HTMLElement>("*"))
      .filter((node) => node.checkVisibility() && node.closest(".slider, .switch") === null)
      .filter((node) => {
        const at = node.getBoundingClientRect();
        return at.width > 0 && (at.left < column.left - 0.5 || at.right > column.right + 0.5);
      })
      .map((node) => node.className || node.tagName);
  });
}

// Where the title and the buttons are, what scrolls, and whether the buttons are whole in the window.
async function pinned(page: Page) {
  return page.evaluate(() => {
    const sheet = document.querySelector<HTMLElement>(".sheet:not([hidden])")!;
    const body = sheet.querySelector<HTMLElement>(".ng-body")!;
    const box = (selector: string) => sheet.querySelector(selector)!.getBoundingClientRect();
    return {
      title: box(".sheet-title").top,
      titleFoot: box(".sheet-title").bottom,
      actions: box(".sheet-actions").top,
      actionsFoot: box(".sheet-actions").bottom,
      fields: { top: body.getBoundingClientRect().top, foot: body.getBoundingClientRect().bottom, scroll: body.scrollHeight - body.clientHeight },
      sheet: { foot: sheet.getBoundingClientRect().bottom, scroll: sheet.scrollHeight - sheet.clientHeight },
      window: window.innerHeight,
    };
  });
}

for (const language of ["en", "ro"]) {
  test.describe(`New Game's dialog under a mouse, in ${language === "en" ? "English" : "Romanian"}`, () => {
    test.use({ viewport: { width: 1920, height: 1034 }, hasTouch: false, isMobile: false });

    test("is 460 wide while it is folded and 640 with More options open, whatever Technical options is", async ({ page }) => {
      const widths: number[] = [];
      for (const name of NEW_GAME) {
        await open(page, name, language);
        widths.push((await measure(page)).width);
      }
      expect(widths).toEqual([460, 640, 640]);

      await open(page, "sheet-new-game", language);
      const press = async (fold: string) => {
        await page.locator(`.sheet:not([hidden]) [data-fold="${fold}"]`).click();
        // The dialog is put in the middle again in the frame after its size changes.
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        return { width: (await measure(page)).width, technical: (await page.locator('.sheet:not([hidden]) [data-fold="technical"]').boundingBox())?.y };
      };
      const more = await press("more");
      const technical = await press("technical");
      expect([more.width, technical.width]).toEqual([640, 640]);
      // What Technical options opens stands beside its heading, so the heading does not move either.
      expect(technical.technical).toBeCloseTo(more.technical!, 0);
      expect((await press("more")).width).toBe(460);
    });

    test("cuts no name and no choice, and has nothing out of its column", async ({ page }) => {
      for (const name of NEW_GAME) {
        await open(page, name, language);
        expect(await cutFields(page), name).toEqual([]);
        expect(await overflowing(page), name).toEqual([]);
      }
    });

    test("fits a window 900 tall whole, with everything open", async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await open(page, "sheet-new-game-all", language);
      const at = await pinned(page);
      expect([at.fields.scroll, at.sheet.scroll]).toEqual([0, 0]);
    });

    test("keeps its title and its buttons in view at 1366 by 640, while only the fields between them scroll", async ({ page }) => {
      await page.setViewportSize({ width: 1366, height: 640 });
      await open(page, "sheet-new-game-all", language);
      const top = await pinned(page);
      expect(top.sheet.scroll, "the sheet does not scroll").toBe(0);
      expect(top.fields.scroll, "the fields do").toBeGreaterThan(0);
      expect(top.title).toBeGreaterThanOrEqual(0);
      expect(top.fields.top).toBeGreaterThanOrEqual(top.titleFoot);
      expect(top.fields.foot).toBeLessThanOrEqual(top.actions);
      expect(top.actionsFoot).toBeLessThanOrEqual(top.sheet.foot);
      expect(top.sheet.foot).toBeLessThanOrEqual(top.window);
      await page.locator(".sheet:not([hidden]) .ng-body").evaluate((node) => (node.scrollTop = node.scrollHeight));
      const foot = await pinned(page);
      expect([foot.title, foot.actions]).toEqual([top.title, top.actions]);
      const seed = (await page.locator('.sheet:not([hidden]) input[name="seed"]').boundingBox())!;
      expect(seed.y + seed.height).toBeLessThanOrEqual(foot.fields.foot);
    });

    test("shows what is wrong over its buttons, and takes no room for it while nothing is", async ({ page }) => {
      await page.setViewportSize({ width: 1366, height: 640 });
      await open(page, "sheet-new-game-all", language);
      const line = page.locator(".sheet:not([hidden]) .ng-error");
      expect(await line.evaluate((node) => node.getBoundingClientRect().height)).toBe(0);
      await page.locator('.sheet:not([hidden]) input[name="humanName"]').fill("");
      const wrong = (await line.boundingBox())!;
      const at = await pinned(page);
      expect(wrong.height).toBeGreaterThan(10);
      expect(wrong.y).toBeGreaterThanOrEqual(at.fields.foot);
      expect(wrong.y + wrong.height).toBeLessThanOrEqual(at.actions);
      expect(at.actionsFoot).toBeLessThanOrEqual(at.sheet.foot);
    });

    test("scrolls whole in a window too low for its fields to have 120 between the title and the buttons", async ({ page }) => {
      await page.setViewportSize({ width: 740, height: 260 });
      await open(page, "sheet-new-game-all", language);
      const at = await pinned(page);
      expect(at.sheet.scroll).toBeGreaterThan(0);
      expect(at.fields.foot - at.fields.top).toBeCloseTo(120, 0);
      const deal = page.locator('.sheet:not([hidden]) [data-action="deal"]');
      await deal.scrollIntoViewIfNeeded();
      await expect(deal).toBeInViewport({ ratio: 0.99 });
    });
  });

  // A phone held upright, and the narrowest one: a finger cannot reach a tooltip, so a name that is cut is lost.
  for (const [width, height] of [
    [390, 844],
    [360, 640],
  ] as const) {
    test.describe(`New Game's dialog at ${width} by ${height} under a finger, in ${language === "en" ? "English" : "Romanian"}`, () => {
      test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

      for (const name of NEW_GAME) {
        test(`${name} cuts no name and no choice, has nothing out of its column, and keeps its buttons in view`, async ({ page }) => {
          await open(page, name, language);
          expect(await cutFields(page)).toEqual([]);
          expect(await overflowing(page)).toEqual([]);
          const sheet = await measure(page);
          expect(sheet.scrollWidth).toBeLessThanOrEqual(sheet.clientWidth);
          const at = await pinned(page);
          expect(at.sheet.scroll).toBe(0);
          expect(at.title).toBeGreaterThanOrEqual(0);
          expect(at.actionsFoot).toBeLessThanOrEqual(at.window);
        });
      }

      test("says what a seed is for in a line, where there is no tooltip", async ({ page }) => {
        await open(page, "sheet-new-game-all", language);
        const seed = page.locator('.sheet:not([hidden]) input[name="seed"]');
        const note = page.locator(`#${await seed.getAttribute("aria-describedby")}`);
        await expect(note).toBeVisible();
        await expect(note).toHaveText((await seed.getAttribute("title"))!);
      });
    });
  }
}
