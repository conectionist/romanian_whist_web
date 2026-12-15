import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { expectScoreboardAligned } from "./scoreboard";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
// The sheets and pages on the scaled table, one folder for each size and language.
const OUT = join(ROOT, "build/shots/sheets");

type Placement = "side" | "bottom" | "page";

// Every sheet and page, where the scaled table puts it. The pause menu is the list on the scaled table, and
// the online game's is the same list with its own words.
const SHEETS: readonly (readonly [string, Placement])[] = [
  ["sheet-round", "bottom"],
  ["sheet-round-long", "bottom"],
  ["sheet-game-over", "bottom"],
  ["sheet-settings", "bottom"],
  ["sheet-pause", "bottom"],
  ["sheet-menu-online", "bottom"],
  ["sheet-history", "page"],
  ["sheet-rules", "page"],
  ["sheet-rules-full", "page"],
  ["sheet-last-trick", "side"],
  ["sheet-scores", "side"],
  ["sheet-new-game", "page"],
  ["sheet-new-game-more", "page"],
  ["sheet-new-game-all", "page"],
  ["sheet-online", "page"],
  ["sheet-create-table", "page"],
  ["sheet-lobby", "page"],
  ["sheet-about", "page"],
];

const SIZES = [
  [832, 384],
  [754, 247],
] as const;

const LANGUAGES = [
  ["en", ""],
  ["ro", "-ro"],
] as const;

const READY = "body[data-ready]";
const CONTROLS = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), [role="tab"], a[href]';

async function open(page: Page, name: string, language: string): Promise<void> {
  await page.goto(`/look.html?shot=${name}&lang=${language}`);
  await page.waitForSelector(READY);
  await expect(page.locator(".window")).toHaveAttribute("data-layout", "scaled");
}

// The controls that can be touched: the ones that take room, in the sheet that is open.
async function touchable(page: Page, within: string) {
  const all = await page.locator(`${within} :is(${CONTROLS})`).all();
  const found = [];
  for (const control of all) {
    if ((await control.boundingBox()) !== null && (await control.isVisible())) {
      found.push(control);
    }
  }
  return found;
}

// What a finger lands on at the middle of a control: the control itself, or the label it is in.
const landsOn = (control: ReturnType<Page["locator"]>) =>
  control.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return hit !== null && (node.contains(hit) || hit.contains(node));
  });

for (const [width, height] of SIZES) {
  test.describe(`the sheets and pages at ${width} by ${height} under a finger`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    for (const [language, suffix] of LANGUAGES) {
      for (const [name, placement] of SHEETS) {
        test(`${name} in ${language} is a ${placement === "page" ? "page" : `${placement} sheet`}, inside the window, with every control in reach`, async ({ page }) => {
          const problems: string[] = [];
          page.on("pageerror", (error) => problems.push(error.message));
          await open(page, name, language);
          const folder = join(OUT, `${width}x${height}${suffix}`);
          mkdirSync(folder, { recursive: true });
          const sheet = page.locator(".sheet:not([hidden])");
          await expect(sheet).toHaveCount(1);
          await expect(sheet).toHaveAttribute("data-placement", placement);
          // A sheet opens at its top.
          expect(await sheet.evaluate((node) => node.scrollTop)).toBe(0);
          await page.screenshot({ path: join(folder, `${name}.png`), animations: "disabled" });

          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
          const box = (await sheet.boundingBox())!;
          expect(box.x, "left").toBeGreaterThanOrEqual(-0.5);
          expect(box.x + box.width, "right").toBeLessThanOrEqual(width + 0.5);
          expect(box.y, "top").toBeGreaterThanOrEqual(-0.5);
          expect(box.y + box.height, "bottom").toBeLessThanOrEqual(height + 0.5);
          if (placement === "bottom") {
            // Risen from the foot of the window, in the middle of it.
            expect(box.y + box.height).toBeCloseTo(height, 0);
            expect(box.x + box.width / 2).toBeCloseTo(width / 2, 0);
          } else if (placement === "side") {
            // At the right, the whole height, no more than 0.46 of the window: the table stays in view.
            expect(box.x + box.width).toBeCloseTo(width, 0);
            expect(box.y).toBeCloseTo(0, 0);
            expect(box.height).toBeCloseTo(height, 0);
            expect(box.width).toBeLessThanOrEqual(width * 0.46 + 1);
          } else {
            expect(box.width).toBeCloseTo(width, 0);
            expect(box.height).toBeCloseTo(height, 0);
          }

          const controls = await touchable(page, ".sheet:not([hidden])");
          expect(controls.length, "controls").toBeGreaterThan(0);
          for (const control of controls) {
            // Scrolled to the middle of the sheet, where nothing pinned is over it, or as near as the end allows.
            await control.evaluate((node) => node.scrollIntoView({ block: "center", inline: "nearest" }));
            const label = ((await control.textContent()) || (await control.getAttribute("aria-label")) || (await control.getAttribute("type")) || "").trim();
            const at = (await control.boundingBox())!;
            expect(at.x, `${label} left`).toBeGreaterThanOrEqual(box.x - 0.5);
            expect(at.x + at.width, `${label} right`).toBeLessThanOrEqual(box.x + box.width + 0.5);
            expect(at.y, `${label} top`).toBeGreaterThanOrEqual(-0.5);
            expect(at.y + at.height, `${label} bottom`).toBeLessThanOrEqual(height + 0.5);
            // Nothing pinned over it: not the actions at the foot, nor a page's bar at the top.
            expect(await landsOn(control), `${label} is under something`).toBe(true);
          }
          expect(problems).toEqual([]);
        });
      }
    }

    test("a bottom sheet keeps its actions at its foot while its body scrolls under them, and a page keeps its bar at the top", async ({ page }) => {
      await open(page, "sheet-game-over", "en");
      const sheet = page.locator(".sheet:not([hidden])");
      await expect(sheet).toHaveAttribute("data-placement", "bottom");
      expect(await sheet.evaluate((node) => node.scrollHeight > node.clientHeight), "the results are longer than the sheet").toBe(true);
      const foot = async () => sheet.evaluate((node) => node.querySelector(".sheet-actions")!.getBoundingClientRect().bottom - node.getBoundingClientRect().bottom);
      expect(await foot()).toBeCloseTo(0, 0);
      await sheet.evaluate((node) => node.scrollTo(0, node.scrollHeight));
      expect(await sheet.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
      expect(await foot()).toBeCloseTo(0, 0);

      await open(page, "sheet-create-table", "en");
      const bar = async () => sheet.evaluate((node) => node.querySelector(".page-bar")!.getBoundingClientRect().top);
      expect(await bar()).toBeCloseTo(0, 0);
      await sheet.evaluate((node) => node.scrollTo(0, node.scrollHeight));
      expect(await bar()).toBeCloseTo(0, 0);
      // The bar has Back, the title, the line that says what is wrong, and the page's one action.
      const inBar = await sheet.locator(".page-bar").evaluate((node) => Array.from(node.children, (child) => child.className.split(" ")[0] || child.tagName));
      expect(inBar).toHaveLength(4);
      expect(inBar[0]).toBe("page-back");
      expect(inBar[1]).toBe("sheet-title");
      expect(inBar[2]).toBe("ng-error");
      await expect(sheet.locator('.page-bar [data-action="create"]')).toHaveCount(1);
    });

    for (const [language] of LANGUAGES) {
      test(`New Game in ${language} has nothing to scroll while it is folded, and is a column in the middle that cuts no name when it is open`, async ({ page }) => {
        await open(page, "sheet-new-game", language);
        const sheet = page.locator(".sheet:not([hidden])");
        expect(await sheet.evaluate((node) => node.scrollHeight - node.clientHeight)).toBe(0);
        await expect(sheet.locator('.page-bar [data-action="deal"]')).toBeInViewport({ ratio: 0.99 });
        await expect(sheet.locator(".ng-lineup")).toBeInViewport({ ratio: 0.99 });
        await expect(sheet.locator('[data-fold="more"]')).toBeInViewport({ ratio: 0.99 });

        await open(page, "sheet-new-game-all", language);
        for (const name of await sheet.locator('input[type="text"]').all()) {
          await name.fill("Alexandru-Constantin");
        }
        const found = await sheet.evaluate((node) => {
          const body = node.querySelector<HTMLElement>(".ng-body")!;
          const at = body.getBoundingClientRect();
          return {
            units: body.offsetWidth,
            left: at.left,
            right: window.innerWidth - at.right,
            cut: Array.from(node.querySelectorAll<HTMLInputElement>("input.field")).filter((field) => field.scrollWidth > field.clientWidth).map((field) => field.name),
            across: node.scrollWidth - node.clientWidth,
          };
        });
        expect(found.units).toBe(640);
        expect(Math.abs(found.left - found.right)).toBeLessThanOrEqual(1);
        expect(found.cut).toEqual([]);
        expect(found.across).toBe(0);
      });
    }

    // A phone's sheet has a width a name cannot widen, and a finger cannot hover for a tooltip: the names' column is as wide
    // as the longest name, and the rest is shared.
    test("the round results show the longest name whole, ending before the Bid column's text", async ({ page }) => {
      await open(page, "sheet-round-long", "en");
      const scale = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".window")!).getPropertyValue("--scale")));
      const rows = await page.locator(".sheet:not([hidden]) .sheet-table").evaluate((table) => {
        const columns = Number((table as HTMLElement).style.getPropertyValue("--columns"));
        const words = (node: Element) => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return range.getBoundingClientRect();
        };
        const cells = Array.from(table.querySelectorAll(".td"));
        return Array.from({ length: cells.length / columns }, (_, row) => {
          const name = cells[row * columns];
          const bid = cells[row * columns + 1];
          return {
            text: name.textContent,
            width: name.getBoundingClientRect().width,
            right: words(name).right,
            wordsWidth: words(name).width,
            cut: name.scrollWidth > name.clientWidth,
            title: name.getAttribute("title"),
            cellRight: name.getBoundingClientRect().right,
            bidLeft: words(bid).left,
          };
        });
      });
      expect(rows.map((row) => row.text)).toEqual(["Alexandru-Constantin", "Ana", "Bogdan", "Mălina-Ioana Popa", "Dan", "Elena"]);
      for (const row of rows) {
        expect(row.cut, `${row.text} is cut`).toBe(false);
        expect(row.title, `${row.text} has a tooltip`).toBeNull();
        expect(row.right, `${row.text} ends in its own cell`).toBeLessThanOrEqual(row.cellRight + 0.5);
        expect(row.right, `${row.text} ends before the Bid`).toBeLessThanOrEqual(row.bidLeft);
      }
      // More than the 134 a mouse's dialog leaves a name, in the sheet's own units, and a sheet that does not scroll sideways for it.
      expect(rows[0].wordsWidth / scale).toBeGreaterThan(134);
      expect(rows[0].width).toBeGreaterThanOrEqual(rows[0].wordsWidth + 16 * scale - 0.5);
      expect(await page.locator(".sheet:not([hidden])").evaluate((sheet) => sheet.scrollWidth <= sheet.clientWidth)).toBe(true);
    });

    test("the table under a sheet takes no touch: the dim over it catches it", async ({ page }) => {
      for (const name of ["sheet-last-trick", "sheet-settings"]) {
        await open(page, name, "en");
        const covered = await page.evaluate(() => {
          const hit = document.elementFromPoint(6, window.innerHeight / 2);
          return hit !== null && hit.closest(".sheet-layer") !== null && hit.closest(".sheet") === null;
        });
        expect(covered, name).toBe(true);
      }
    });

    for (const [language, suffix] of LANGUAGES) {
      test(`the scoreboard's two tabs in ${language}: the scores and the last trick are panels that fit the side sheet, and the history is a button between them that opens a page`, async ({ page }) => {
        await open(page, "sheet-scores", language);
        const folder = join(OUT, `${width}x${height}${suffix}`);
        mkdirSync(folder, { recursive: true });
        const sheet = page.locator(".sheet:not([hidden])");
        const tabs = sheet.locator('[role="tab"]');
        await expect(tabs).toHaveCount(2);
        await expect(sheet.locator('[role="tablist"]')).toHaveCount(1);
        await expect(sheet.locator('[role="tablist"] > *')).toHaveCount(2);
        await expect(sheet.locator('[role="tabpanel"]:not([hidden])')).toHaveCount(1);
        // The history is not a tab, and not a panel: it is a button that is in no tablist, and the table is not in the sheet.
        const history = sheet.locator('.sheet-tab[data-tab="history"]');
        await expect(history).toHaveCount(1);
        expect(await history.evaluate((node) => [node.tagName, node.getAttribute("role"), node.getAttribute("aria-controls"), node.closest('[role="tablist"]') === null])).toEqual(["BUTTON", null, null, true]);
        await expect(history).toHaveText(language === "en" ? "History" : "Istoric");
        await expect(sheet.locator(".sheet-table")).toHaveCount(0);
        // It looks as the tabs do, between them: the same height, in a row with them.
        const [first, between, second] = await Promise.all([tabs.first().boundingBox(), history.boundingBox(), tabs.last().boundingBox()]);
        expect(between!.x).toBeGreaterThanOrEqual(first!.x + first!.width - 0.5);
        expect(second!.x).toBeGreaterThanOrEqual(between!.x + between!.width - 0.5);
        expect(Math.abs(between!.height - first!.height)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(between!.y - first!.y)).toBeLessThanOrEqual(0.5);
        for (const [index, shot] of [
          [0, "sheet-scores"],
          [1, "sheet-scores-last-trick"],
        ] as const) {
          await tabs.nth(index).tap();
          await expect(tabs.nth(index)).toHaveAttribute("aria-selected", "true");
          await expect(sheet.locator('[role="tabpanel"]:not([hidden])')).toHaveCount(1);
          await expect(sheet.locator('[role="tabpanel"]:not([hidden])')).toHaveAttribute("id", (await tabs.nth(index).getAttribute("aria-controls"))!);
          const panel = (await sheet.locator('[role="tabpanel"]:not([hidden])').boundingBox())!;
          const box = (await sheet.boundingBox())!;
          expect(panel.x + panel.width, shot).toBeLessThanOrEqual(box.x + box.width + 0.5);
          expect(await sheet.evaluate((node) => node.scrollWidth <= node.clientWidth), `${shot} fits across`).toBe(true);
          await page.screenshot({ path: join(folder, `${shot}.png`), animations: "disabled" });
        }
      });
    }

    test("the scoreboard's two tabs are one Tab stop, the chosen one, before the history and Close", async ({ page }) => {
      await open(page, "sheet-scores", "en");
      const focused = () => page.evaluate(() => (document.activeElement as HTMLElement).dataset.tab ?? (document.activeElement as HTMLElement).dataset.action);
      const round: (string | undefined)[] = [await focused()];
      for (let presses = 0; presses < 3; presses++) {
        await page.keyboard.press("Tab");
        round.push(await focused());
      }
      expect(round).toEqual(["close", "scores", "history", "close"]);
      // With the other tab chosen, that one is the stop, and Shift and Tab go round the other way.
      await page.locator('.sheet-tab[data-tab="last-trick"]').tap();
      await page.keyboard.press("Tab");
      expect(await focused()).toBe("history");
      await page.keyboard.press("Shift+Tab");
      expect(await focused()).toBe("last-trick");
      await page.keyboard.press("Shift+Tab");
      expect(await focused()).toBe("close");
    });

    test("the scores tab centres the number columns, and the names start at the left edge, across the width of the sheet", async ({ page }) => {
      await open(page, "sheet-scores", "en");
      await expectScoreboardAligned(page.locator(".sheet:not([hidden]) .score-grid"));
    });

    for (const [language, suffix] of LANGUAGES) {
      test(`the main menu in ${language} has the logo beside its buttons, Settings, Rules and the language, all inside the window`, async ({ page }) => {
        await page.goto(`/look.html?shot=menu&lang=${language}`);
        await page.waitForSelector(READY);
        const folder = join(OUT, `${width}x${height}${suffix}`);
        mkdirSync(folder, { recursive: true });
        await page.screenshot({ path: join(folder, "menu.png"), animations: "disabled" });
        const logo = (await page.locator(".menu-logo").boundingBox())!;
        const buttons = (await page.locator(".menu-actions").boundingBox())!;
        // Side by side, the logo on the left.
        expect(logo.x + logo.width).toBeLessThanOrEqual(buttons.x + 0.5);
        for (const control of await touchable(page, ".menu-page")) {
          const at = (await control.boundingBox())!;
          const label = ((await control.textContent()) || (await control.getAttribute("aria-label")) || "").trim();
          expect(at.x, `${label} left`).toBeGreaterThanOrEqual(-0.5);
          expect(at.x + at.width, `${label} right`).toBeLessThanOrEqual(width + 0.5);
          expect(at.y, `${label} top`).toBeGreaterThanOrEqual(-0.5);
          expect(at.y + at.height, `${label} bottom`).toBeLessThanOrEqual(height + 0.5);
          expect(await landsOn(control), label).toBe(true);
        }
        for (const which of ["settings", "rules"]) {
          await expect(page.locator(`[data-menu-page="${which}"]`)).toBeVisible();
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      });
    }
  });
}

// Fixtures of sheets and pages with the banner up, which must start below it.
const BANNER_SHEETS = ["sheet-new-game-restarting", "sheet-about-restarting", "sheet-lobby-restarting", "sheet-rules-restarting"];

// The server's restart is told in a slim banner over the table and the main menu, in the words of both languages: inside
// the window, with the time of day, and clear of every control a finger has to reach. A touch window of 1024 by 600 is
// scaled too, and wider than the two phone sizes, where a rule for the desktop layout would show.
for (const [width, height] of [...SIZES, [1024, 600]] as const) {
  test.describe(`the restart banner at ${width} by ${height} under a finger`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    for (const [language, suffix] of LANGUAGES) {
      for (const name of ["menu-restarting", "notice-restarting", ...BANNER_SHEETS]) {
        test(`over ${name} in ${language} stays inside the window, and clear of the controls and of any sheet`, async ({ page }) => {
          await page.goto(`/look.html?shot=${name}&lang=${language}`);
          await page.waitForSelector(READY);
          await expect(page.locator(".window")).toHaveAttribute("data-layout", "scaled");
          const folder = join(OUT, `${width}x${height}${suffix}`);
          mkdirSync(folder, { recursive: true });
          const banner = page.locator('.notice[data-kind="restart"]');
          await expect(banner).toBeVisible();
          await expect(banner).toContainText("18:45");
          await page.screenshot({ path: join(folder, `${name}.png`), animations: "disabled" });
          const at = (await banner.boundingBox())!;
          expect(at.x, "left").toBeGreaterThanOrEqual(-0.5);
          expect(at.x + at.width, "right").toBeLessThanOrEqual(width + 0.5);
          expect(at.y, "top").toBeGreaterThanOrEqual(-0.5);
          expect(at.y + at.height, "bottom").toBeLessThanOrEqual(height + 0.5);
          const covered = await page.evaluate(() => {
            const banner = document.querySelector('.notice[data-kind="restart"]')!.getBoundingClientRect();
            const touches = Array.from(document.querySelectorAll<HTMLElement>("button, a[href]"))
              .filter((node) => !node.closest("[hidden]") && node.getBoundingClientRect().width > 0)
              .filter((node) => !node.closest(".notices"))
              .filter((node) => {
                const box = node.getBoundingClientRect();
                return box.left < banner.right && box.right > banner.left && box.top < banner.bottom && box.bottom > banner.top;
              });
            return touches.map((node) => `${node.className || node.tagName}: ${node.textContent}`);
          });
          expect(covered, "controls under the banner").toEqual([]);
          // The scaled layout keeps the notices clear of its corner controls, which the banner's own width must not undo.
          const room = await page.evaluate(() => {
            const scale = parseFloat(getComputedStyle(document.querySelector(".window")!).getPropertyValue("--scale"));
            return { allowed: window.innerWidth - 2 * 190 * scale, width: document.querySelector('.notice[data-kind="restart"]')!.getBoundingClientRect().width };
          });
          expect(room.width, "the banner's width").toBeLessThanOrEqual(room.allowed + 1);
          // Nor does a sheet start under it: its title and its bar are what the banner would hide.
          const sheetUnder = await page.evaluate(() => {
            const banner = document.querySelector('.notice[data-kind="restart"]')!.getBoundingClientRect();
            const open = document.querySelector<HTMLElement>(".sheet:not([hidden])");
            if (open === null) {
              return false;
            }
            const box = open.getBoundingClientRect();
            return box.left < banner.right && box.right > banner.left && box.top < banner.bottom && box.bottom > banner.top;
          });
          expect(sheetUnder, "a sheet under the banner").toBe(false);
          // With a sheet up, the strip the banner stands in is dimmed like the rest: what is at its edge is the layer.
          if (BANNER_SHEETS.includes(name)) {
            const dimmed = await page.evaluate(() => {
              const room = parseFloat(getComputedStyle(document.querySelector(".window")!).getPropertyValue("--banner-room"));
              const band = document.querySelector<HTMLElement>(".menu-band")?.getBoundingClientRect().bottom ?? 0;
              return document.elementFromPoint(4, band + room / 2)?.classList.contains("sheet-layer") === true;
            });
            expect(dimmed, "the strip beside the banner is dimmed").toBe(true);
          }
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        });
      }
    }
  });
}

// The round history is a page of its own, its table as wide as its words and scrolling under the bar where the window is
// too small for it: no heading or cell is cut, and the headings and the first column stay in view.
const HISTORIES = ["sheet-history-3", "sheet-history-4", "sheet-history-5", "sheet-history", "sheet-history-long"] as const;

for (const [width, height] of SIZES) {
  test.describe(`the round history at ${width} by ${height} under a finger`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    for (const [language, suffix] of LANGUAGES) {
      for (const name of HISTORIES) {
        test(`${name} in ${language} has no heading or cell cut, and its headings and first column stay in view as it scrolls`, async ({ page }) => {
          await open(page, name, language);
          const folder = join(OUT, `${width}x${height}${suffix}`);
          mkdirSync(folder, { recursive: true });
          const sheet = page.locator(".sheet:not([hidden])");
          await expect(sheet).toHaveAttribute("data-placement", "page");
          // Back and the title in the bar, and no Close at the foot.
          await expect(sheet.locator(".page-bar > .page-back")).toBeVisible();
          await expect(sheet.locator(".page-bar > .sheet-title")).toHaveText(language === "en" ? "Round history" : "Istoricul rundelor");
          await expect(sheet.locator(".sheet-actions")).toBeHidden();
          // It scrolls both ways under a finger, and not only by script.
          expect(await sheet.evaluate((node) => [getComputedStyle(node).overflowX, getComputedStyle(node).overflowY])).toEqual(["auto", "auto"]);
          await page.screenshot({ path: join(folder, `${name}.png`), animations: "disabled" });

          // Every heading and cell shows all of its words, whatever the window shows of the table.
          const cut = await sheet.evaluate((node) =>
            Array.from(node.querySelectorAll<HTMLElement>(".sheet-table .th, .sheet-table .td:not(.span)"))
              .filter((cell) => (cell.textContent ?? "") !== "")
              .filter((cell) => {
                const range = document.createRange();
                range.selectNodeContents(cell);
                const text = range.getBoundingClientRect();
                const box = cell.getBoundingClientRect();
                return cell.scrollWidth > cell.clientWidth + 1 || text.right > box.right + 1 || text.left < box.left - 1;
              })
              .map((cell) => cell.textContent),
          );
          expect(cut).toEqual([]);
          const headings = await sheet.locator(".sheet-table .th").allTextContents();
          expect(headings.slice(0, 2)).toEqual(language === "en" ? ["Round", "Cards"] : ["Runda", "Joc de"]);
          expect(headings.slice(2).every((each) => each.length > 1)).toBe(true);

          // The twelve rounds and no row of totals. A player's cell reads the bid, the taken and the score after the round, and the
          // headings are centred and, with nothing cut, have no tooltip.
          expect(await sheet.locator(".sheet-table .td.first").allTextContents()).toEqual(Array.from({ length: 12 }, (_, at) => String(at + 1)));
          const cells = await sheet.locator(".sheet-table .td:not(.first)").allTextContents();
          expect(cells).toHaveLength(12 * (headings.length - 1));
          cells.forEach((text, at) => {
            expect(text, `cell ${at}`).toMatch(at % (headings.length - 1) === 0 ? /^\d+$/ : /^(\d|–) \d −?\d+$/);
          });
          expect(await sheet.locator(".sheet-table .th").evaluateAll((nodes) => nodes.map((node) => [getComputedStyle(node).textAlign, node.hasAttribute("title")]))).toEqual(headings.map(() => ["center", false]));

          // The last column can be reached, and the page's own width is the window's.
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
          await sheet.evaluate((node) => node.scrollTo(node.scrollWidth, node.scrollHeight));
          const last = (await sheet.locator(".sheet-table .th").last().boundingBox())!;
          expect(last.x + last.width).toBeLessThanOrEqual(width + 0.5);
          expect(last.x).toBeGreaterThanOrEqual(0);

          // Scrolled, the first column is at the left edge and the headings are under the bar, which is where it was.
          const held = await sheet.evaluate((node) => {
            const bar = node.querySelector(".page-bar")!.getBoundingClientRect();
            const head = node.querySelector(".sheet-table .th:not(.first)")!.getBoundingClientRect();
            const first = node.querySelector(".sheet-table .td.first")!.getBoundingClientRect();
            const corner = node.querySelector(".sheet-table .th.first")!.getBoundingClientRect();
            return { scrolledDown: node.scrollTop > 0, scrolledAcross: node.scrollLeft > 0, bar: bar.top, headUnder: head.top - bar.bottom, first: first.left, corner: [corner.left, corner.top - bar.bottom] };
          });
          expect(held.bar).toBeCloseTo(0, 0);
          expect(held.headUnder).toBeGreaterThanOrEqual(-1.5);
          expect(held.headUnder).toBeLessThanOrEqual(2);
          expect(held.corner[1]).toBeGreaterThanOrEqual(-1.5);
          expect(held.corner[1]).toBeLessThanOrEqual(2);
          // Across, the first column is held at the edge; where the table fits, it is where it was.
          if (held.scrolledAcross) {
            expect(held.first).toBeCloseTo(0, 0);
            expect(held.corner[0]).toBeCloseTo(0, 0);
          } else {
            expect(held.corner[0]).toBeGreaterThanOrEqual(0);
            expect(held.corner[0]).toBeLessThanOrEqual(21);
          }
          // Twelve rounds do not fit the window, and six players with long names do not either.
          expect(held.scrolledDown).toBe(true);
          // Six players with the longest names are wider than the narrower window, which scrolls across to them.
          if (name === "sheet-history-long" && width === 832) {
            expect(held.scrolledAcross).toBe(true);
          }
        });
      }
    }
  });
}

// While the page is in full screen, the main menu's button and the menu list's row say how to leave it.
test.describe("the full-screen buttons while the page is in full screen, at 832 by 384", () => {
  test.use({ viewport: { width: 832, height: 384 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  for (const [language, suffix, words] of [
    ["en", "", "Exit full screen"],
    ["ro", "-ro", "Ieși de pe tot ecranul"],
  ] as const) {
    test(`say ${words} in ${language}, and say the other when it is not`, async ({ page }) => {
      const folder = join(OUT, `832x384${suffix}`);
      mkdirSync(folder, { recursive: true });
      await page.addInitScript(() => Object.defineProperty(document, "fullscreenElement", { get: () => document.documentElement, configurable: true }));
      for (const [shot, where] of [
        ["menu", ".menu-page"],
        ["sheet-pause", ".sheet:not([hidden])"],
      ] as const) {
        await open(page, shot, language);
        const button = page.locator(`${where} [data-action="fullscreen"]`);
        await expect(button).toBeVisible();
        await expect(button).toHaveText(words);
        await expect(button).toHaveAttribute("data-fullscreen", "exit");
        const at = (await button.boundingBox())!;
        expect(at.x).toBeGreaterThanOrEqual(0);
        expect(at.x + at.width).toBeLessThanOrEqual(832);
        expect(await button.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
        await page.screenshot({ path: join(folder, `${shot}-fullscreen.png`), animations: "disabled" });
      }
    });
  }

  test("say Full screen when it is not, and the buttons that only enter it are gone while it is", async ({ page }) => {
    await open(page, "menu", "en");
    await expect(page.locator('.menu-page [data-action="fullscreen"]')).toHaveText("Full screen");
    await expect(page.locator('.menu-page [data-action="fullscreen"]')).toHaveAttribute("data-fullscreen", "enter");
  });
});

// A finger needs room: at a window with a scale of 1 or more, every control of every sheet is 44 pixels or more
// across the way it is touched, and so are the main menu's.
test.describe("the controls at 832 by 384 under a finger", () => {
  test.use({ viewport: { width: 832, height: 384 }, hasTouch: true, isMobile: true });

  for (const [name] of SHEETS) {
    test(`${name} has no control under 44 pixels`, async ({ page }) => {
      await open(page, name, "en");
      const small: string[] = [];
      for (const control of await touchable(page, ".sheet:not([hidden])")) {
        await control.evaluate((node) => node.scrollIntoView({ block: "center", inline: "nearest" }));
        // A control in a label is touched through the label.
        const size = await control.evaluate((node) => {
          const own = node.getBoundingClientRect();
          const label = node.closest("label")?.getBoundingClientRect();
          return { width: Math.max(own.width, label?.width ?? 0), height: Math.max(own.height, label?.height ?? 0), text: node.textContent || node.getAttribute("aria-label") || node.className };
        });
        if (size.height < 43.5 || size.width < 43.5) {
          small.push(`${size.text}: ${Math.round(size.width)} by ${Math.round(size.height)}`);
        }
      }
      expect(small).toEqual([]);
    });
  }

  test("the main menu has no control under 44 pixels", async ({ page }) => {
    await page.goto("/look.html?shot=menu");
    await page.waitForSelector(READY);
    const small: string[] = [];
    for (const control of await touchable(page, ".menu-page")) {
      const at = (await control.boundingBox())!;
      if (at.height < 43.5 || at.width < 43.5) {
        small.push(`${(await control.textContent()) || (await control.getAttribute("aria-label"))}: ${Math.round(at.width)} by ${Math.round(at.height)}`);
      }
    }
    expect(small).toEqual([]);
  });
});

// The table drawn small says so, and offers full screen, over the top plate and clear of the hand, the strip and the
// round's chip.
test.describe("the notice for a table drawn small, at 754 by 247", () => {
  test.use({ viewport: { width: 754, height: 247 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  for (const [language, suffix] of LANGUAGES) {
    for (const shot of ["table-4-players", "bidding", "hand-8-cards"]) {
      test(`in ${language} shows over ${shot}, clear of the hand, the strip and the chip`, async ({ page }) => {
        await page.goto(`/look.html?shot=${shot}&lang=${language}`);
        await page.waitForSelector(READY);
        const folder = join(OUT, `754x247${suffix}`);
        mkdirSync(folder, { recursive: true });
        const notice = page.locator(".scaled-notice");
        await expect(notice).toBeVisible();
        await expect(notice).toHaveAttribute("role", "status");
        await expect(notice.locator(".notice-btn:not(.notice-dismiss)")).toBeVisible();
        await page.screenshot({ path: join(folder, `notice-${shot}.png`), animations: "disabled" });
        const at = (await notice.boundingBox())!;
        expect(at.x).toBeGreaterThanOrEqual(0);
        expect(at.x + at.width).toBeLessThanOrEqual(754 + 0.5);
        expect(at.y).toBeGreaterThanOrEqual(0);
        for (const covered of [".hand .hcard:not([hidden])", ".bidstrip .opt:not([hidden])", ".round-chip", ".round-btn", ".trump-corner", ".side-panel:not([hidden])"]) {
          for (const node of await page.locator(covered).all()) {
            const other = await node.boundingBox();
            if (other === null) {
              continue;
            }
            const across = at.x < other.x + other.width && other.x < at.x + at.width;
            const down = at.y < other.y + other.height && other.y < at.y + at.height;
            expect(across && down, `${covered} is under the notice`).toBe(false);
          }
        }
      });
    }
  }

  test("stands 8 from the top of the window, whatever height the browser's bars leave it, and is anchored to nothing else", async ({ page }) => {
    await page.goto("/look.html?shot=table-4-players&lang=ro");
    await page.waitForSelector(READY);
    const notice = page.locator(".scaled-notice");
    // A window the bars take more or less of: shorter with them showing, taller without.
    for (const height of [230, 247, 280, 330]) {
      await page.setViewportSize({ width: 754, height });
      await expect(notice).toBeVisible();
      // The table is drawn again for the new window a moment after it changes.
      await expect
        .poll(async () => {
          const scale = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".stage")!).getPropertyValue("--scale")));
          const at = await notice.boundingBox();
          return at === null ? null : [Math.abs(at.y - 8 * scale) < 0.5, at.y + at.height < height / 3];
        }, { message: `at ${height}` })
        .toEqual([true, true]);
      // It is positioned from the top of the stage, which is the top of the window, and not from the foot or by the page's scroll.
      expect(await notice.evaluate((node) => [getComputedStyle(node).position, node.style.bottom, getComputedStyle(node).top])).toEqual(["absolute", "", "8px"]);
      expect(await page.evaluate(() => [getComputedStyle(document.querySelector(".window")!).position, window.scrollY, document.scrollingElement?.scrollTop])).toEqual(["fixed", 0, 0]);
    }
  });

  test("says to add the page to the home screen where the browser has no full screen, with no button for it", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(document, "fullscreenEnabled", { value: false }));
    await page.goto("/look.html?shot=table-4-players&lang=en");
    await page.waitForSelector(READY);
    const notice = page.locator(".scaled-notice");
    await expect(notice).toContainText("Add the page to the home screen");
    await expect(notice.locator(".notice-btn:not(.notice-dismiss)")).toBeHidden();
    await page.screenshot({ path: join(OUT, "754x247", "notice-home-screen.png"), animations: "disabled" });
    await page.goto("/look.html?shot=table-4-players&lang=ro");
    await page.waitForSelector(READY);
    await expect(page.locator(".scaled-notice")).toContainText("adaugă pagina pe ecranul principal");
    await page.screenshot({ path: join(OUT, "754x247-ro", "notice-home-screen.png"), animations: "disabled" });
  });

  test("goes where the window is big enough for the table at full size, and comes back where it is not", async ({ page }) => {
    await page.goto("/look.html?shot=table-4-players");
    await page.waitForSelector(READY);
    await expect(page.locator(".scaled-notice")).toBeVisible();
    await page.setViewportSize({ width: 832, height: 384 });
    await expect(page.locator(".scaled-notice")).toBeHidden();
    await page.setViewportSize({ width: 754, height: 247 });
    await expect(page.locator(".scaled-notice")).toBeVisible();
  });
});

// Turning a device makes a page a dialog, and back. Back and the page's action are moved into the bar and out of it, and
// Back and Close are each shown in one of the two, so the keyboard would be left outside the sheet.
test.describe("a device turned while a page is open", () => {
  test.use({ viewport: { width: 832, height: 384 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  const focused = (page: Page) =>
    page.evaluate(() => {
      const node = document.activeElement as HTMLElement;
      return node.closest(".sheet:not([hidden])") === null ? "outside" : (node.dataset.action ?? node.dataset.view ?? node.className);
    });
  const turn = async (page: Page, upright: boolean) => {
    await page.setViewportSize(upright ? { width: 384, height: 832 } : { width: 832, height: 384 });
    await expect(page.locator(".sheet:not([hidden])")).toHaveAttribute("data-placement", upright ? "dialog" : "page");
  };

  for (const name of ["sheet-rules", "sheet-history"]) {
    test(`${name} has the keyboard on the way out that is shown, Back or Close`, async ({ page }) => {
      await open(page, name, "en");
      expect(await focused(page)).toBe("page-back");
      for (let turns = 0; turns < 2; turns++) {
        await turn(page, true);
        await expect.poll(() => focused(page)).toBe("close");
        await turn(page, false);
        await expect.poll(() => focused(page)).toBe("page-back");
      }
      await page.keyboard.press("Tab");
      expect(await focused(page)).not.toBe("outside");
    });
  }

  for (const [name, control, what] of [
    ["sheet-rules", '.switch-tab[data-view="glance"]', "glance"],
    ["sheet-new-game", '[data-action="deal"]', "deal"],
  ] as const) {
    test(`${name} keeps the keyboard on a control that both show`, async ({ page }) => {
      await open(page, name, "en");
      await page.locator(`.sheet:not([hidden]) ${control}`).focus();
      for (const upright of [true, false]) {
        await turn(page, upright);
        await expect.poll(() => focused(page)).toBe(what);
      }
    });
  }
});

// A mouse at the phone's window size has the desktop's table and every sheet as the centred dialog it was.
test.describe("every sheet under a mouse at 844 by 390", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: false, isMobile: false });

  for (const [name] of SHEETS) {
    test(`${name} is a centred dialog`, async ({ page }) => {
      await page.goto(`/look.html?shot=${name}`);
      await page.waitForSelector(READY);
      await expect(page.locator(".window")).toHaveAttribute("data-layout", "desktop");
      const sheet = page.locator(".sheet:not([hidden])");
      await expect(sheet).toHaveCount(1);
      await expect(sheet).toHaveAttribute("data-placement", "dialog");
      await expect(sheet.locator(".page-back")).toBeHidden();
      await expect(page.locator(".page-bar")).toHaveCount(0);
      const box = (await sheet.boundingBox())!;
      // A sheet as wide as its content is placed on whole pixels, which leaves it up to a pixel off the middle.
      expect(Math.abs(box.x + box.width / 2 - 844 / 2)).toBeLessThanOrEqual(1);
      expect(box.y).toBeGreaterThanOrEqual(16);
      expect(box.y + box.height).toBeLessThanOrEqual(390);
    });
  }
});

interface Entry {
  context: string;
  source: string;
  translation?: string;
}

const CATALOGUE = ["ro.desktop.json", "ro.page.json"].flatMap((file) => (JSON.parse(readFileSync(join(ROOT, "src/i18n", file), "utf8")) as { entries: Entry[] }).entries);

// What a form says is wrong in its own words, with the numbers and the name that fill the gaps in them.
const FORM_REASONS: readonly (readonly [string, string, readonly string[]])[] = [
  ["newgame", "A game needs between %1 and %2 players.", ["2", "6"]],
  ["newgame", "Every player needs a name.", []],
  ["newgame", "Names are at most %1 characters.", ["20"]],
  ["newgame", "Two players cannot both be called %1.", ["Alexandru-Constantin"]],
  ["newgame", 'Only a low-risk or a ducking computer player may have "LowRisk" or "Ducking" in its name.', []],
  ["newgame", "A name cannot hold control characters.", []],
  ["lobby", "Choose a name.", []],
];

// The sentences of the errors context that no refusal says: the banner's, the connection's, and the words that follow a refusal.
const LOST = "The table you left for it is gone.";
const NOT_REFUSALS = [LOST, "Play here", "The connection was lost. Trying again…", "The server is restarting. Games in progress can go on until %1. No new game can start."];

// Says a sentence of a context in a language, with the numbers and the name that fill the gaps in it.
function saying(language: "en" | "ro"): (context: string, source: string, ...args: string[]) => string {
  return (context, source, ...args) => {
    const found = CATALOGUE.find((entry) => entry.context === context && entry.source === source);
    const text = language === "en" ? source : found?.translation;
    expect(text, `${source} in ${language}`).toBeTruthy();
    return args.reduce((words, arg, at) => words.replace(`%${at + 1}`, arg), text!);
  };
}

// Every sentence a form's line can be given, in a language. The longest is a refusal followed by the words about the table left for it.
function reasonsIn(language: "en" | "ro"): string[] {
  const say = saying(language);
  const refusals = CATALOGUE.filter((entry) => entry.context === "errors" && !NOT_REFUSALS.includes(entry.source)).map((entry) => entry.source);
  return [
    ...FORM_REASONS.map(([context, source, args]) => say(context, source, ...args)),
    ...refusals.flatMap((source) => [say("errors", source), `${say("errors", source)} ${say("errors", LOST)}`]),
  ];
}

// Every sentence the lobby's line can be given, in a language: for one open seat, and for two to five, the most a host can have at
// a table of six.
function openSeatsIn(language: "en" | "ro"): string[] {
  const say = saying(language);
  return [
    say("lobby", "One seat is still open: ask someone to join, or fill it with a computer player."),
    ...[2, 3, 4, 5].map((open) => say("lobby", "%1 seats are still open: ask people to join, or fill them with computer players.", String(open))),
  ];
}

// What the line was measured to be, in the sheet's own units, and where its words are, in the pixels shown.
interface Fit {
  text: string;
  lines: number;
  bar: number;
  whole: boolean;
  wholeTitle: boolean;
  inBar: boolean;
  inWindow: boolean;
  clearOfTitle: boolean;
  clearOfButton: boolean;
  uncovered: boolean;
}

// Gives the page's line each of these in turn, as its sheet would, and says how each fits in the bar.
function fitEach(page: Page, selector: string, texts: readonly string[]): Promise<Fit[]> {
  const given = { all: texts, within: selector };
  return page.evaluate(({ all, within }) => {
    const bar = document.querySelector<HTMLElement>(".sheet:not([hidden]) .page-bar")!;
    const line = bar.querySelector<HTMLElement>(`:scope > ${within}`)!;
    const title = bar.querySelector<HTMLElement>(".sheet-title")!;
    const button = bar.querySelector<HTMLElement>(".sheet-btn")!;
    const was = line.textContent;
    const fits = all.map((text) => {
      line.textContent = text;
      const words = document.createRange();
      words.selectNodeContents(line);
      const at = words.getBoundingClientRect();
      const barBox = bar.getBoundingClientRect();
      const hit = document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2);
      return {
        text,
        // A row is 20 units high, and the line has 1 over it and 1 under it.
        lines: (line.offsetHeight - 2) / 20,
        bar: bar.offsetHeight,
        whole: line.scrollWidth <= line.clientWidth && line.scrollHeight <= line.clientHeight,
        wholeTitle: title.scrollWidth <= title.clientWidth,
        inBar: at.left >= barBox.left - 0.5 && at.right <= barBox.right + 0.5 && at.top >= barBox.top - 0.5 && at.bottom <= barBox.bottom + 0.5,
        inWindow: barBox.top >= -0.5 && barBox.bottom <= window.innerHeight + 0.5 && at.bottom <= window.innerHeight + 0.5,
        clearOfTitle: at.left >= title.getBoundingClientRect().right - 0.5,
        clearOfButton: at.right <= button.getBoundingClientRect().left + 0.5,
        uncovered: hit !== null && line.contains(hit),
      };
    });
    line.textContent = was;
    return fits;
  }, given);
}

// How a fit goes wrong, if it does, in words.
function faults(fit: Fit): string[] {
  const wrong: [boolean, string][] = [
    [!fit.whole, "is cut"],
    [!fit.wholeTitle, "cuts the title"],
    [!fit.inBar, "is not inside the bar"],
    [!fit.inWindow, "is not in the window"],
    [!fit.clearOfTitle, "overlaps the title"],
    [!fit.clearOfButton, "overlaps the button"],
    [!fit.uncovered, "is covered"],
    // The bar of 64 units holds three rows, with its own 1 under them, and grows only for a fourth.
    [fit.bar < 64 || fit.bar > Math.max(64, fit.lines * 20 + 3), `makes the bar ${fit.bar} units high for ${fit.lines} lines`],
  ];
  return wrong.filter(([bad]) => bad).map(([, what]) => `"${fit.text}" ${what}`);
}

// The most lines a form's longest sentence needs in a window of this width: the narrowest window, 640 units, is where the
// Romanian words need a fourth, and no window needs a fifth. The lobby's sentences need two at every size.
const FORM_LINES = (width: number): number => (width === 568 ? 4 : 3);
const LOBBY_LINES = (): number => 2;

// A page with a line in its bar: the selector of the line, how a person gets it to say something, the sentences it can be given
// and the most lines they need, and one sentence with the rows it may take, which must not make the bar taller.
interface WithAReason {
  name: string;
  line: string;
  give: (page: Page) => Promise<void>;
  says: (language: "en" | "ro") => string[];
  most: (width: number) => number;
  one: (language: "en" | "ro") => string;
  rows: readonly number[];
}

const A_FORM = { line: ".ng-error", says: reasonsIn, most: FORM_LINES, one: () => "Every player needs a name.", rows: [1] } as const;

const WITH_A_REASON: readonly WithAReason[] = [
  { ...A_FORM, name: "sheet-new-game", give: (page) => page.locator('.sheet:not([hidden]) input[name="humanName"]').fill("") },
  { ...A_FORM, name: "sheet-new-game-more", give: (page) => page.locator('.sheet:not([hidden]) input[name="humanName"]').fill("") },
  // The look page's host has no name, so the table already says so.
  { ...A_FORM, name: "sheet-create-table", give: async () => undefined },
  // The look page's host has two seats open, so the lobby already says so. The words fit a row in a wide window.
  { name: "sheet-lobby", line: ".lobby-note", give: async () => undefined, says: openSeatsIn, most: LOBBY_LINES, one: (language) => openSeatsIn(language)[0], rows: [1, 2] },
];

// What keeps a page from going ahead is said in its bar, between its title and the button it explains: in sight wherever
// the form is scrolled.
for (const [width, height] of [...SIZES, [568, 320]] as const) {
  test.describe(`the reason a page cannot go ahead, at ${width} by ${height} under a finger`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    for (const [language] of LANGUAGES) {
      for (const { name, line: selector, give, says } of WITH_A_REASON) {
        test(`${name} in ${language} says it in the bar, whole and clear of the title and the button, with the form at its top and at its foot`, async ({ page }) => {
          await open(page, name, language);
          await give(page);
          const sheet = page.locator(".sheet:not([hidden])");
          const line = sheet.locator(`.page-bar > ${selector}`);
          await expect(line).toHaveCount(1);
          await expect(line).not.toHaveText("");
          // It says one of the sentences that are measured, and no other words.
          expect(says(language)).toContain((await line.textContent()) ?? "");
          for (const [where, scroll] of [
            ["top", 0],
            ["foot", 1e6],
          ] as const) {
            await sheet.evaluate((node, to) => node.scrollTo(0, to), scroll);
            const [fit] = await fitEach(page, selector, [(await line.textContent()) ?? ""]);
            expect(faults(fit), `with the form at its ${where}`).toEqual([]);
          }
        });
      }

      test(`every sentence the line can be given in ${language} fits in the bar of its page, in ${width === 568 ? "four lines or fewer for a form" : "three lines or fewer for a form"}, and two for the lobby`, async ({ page }) => {
        const wrong: string[] = [];
        const most: string[] = [];
        for (const { name, line: selector, says, most: allowed } of WITH_A_REASON) {
          await open(page, name, language);
          const fits = await fitEach(page, selector, says(language));
          wrong.push(...fits.flatMap((fit) => faults(fit).map((fault) => `${name}: ${fault}`)));
          const lines = Math.max(...fits.map((fit) => fit.lines));
          if (lines > allowed(width)) {
            most.push(`${name} needs ${lines} lines, and ${allowed(width)} are allowed`);
          }
        }
        expect(wrong).toEqual([]);
        expect(most).toEqual([]);
      });

      for (const { name, line: selector, one: sentence, rows } of WITH_A_REASON) {
        test(`${name} in ${language} keeps its fields where they are as a line that fits its bar comes and goes, and its title and button where they were without one`, async ({ page }) => {
          await open(page, name, language);
          const sheet = page.locator(".sheet:not([hidden])");
          const fields = () =>
            sheet.evaluate((node) => Array.from(node.querySelectorAll("input, select"), (field) => field.getBoundingClientRect()).filter((box) => box.width > 0).map((box) => [box.left, box.top]));
          const bar = () =>
            sheet.evaluate((node, within) => {
              const bar = node.querySelector<HTMLElement>(".page-bar")!;
              const line = bar.querySelector<HTMLElement>(`:scope > ${within}`)!;
              const title = bar.querySelector<HTMLElement>(".sheet-title")!;
              const button = bar.querySelector<HTMLElement>(".sheet-btn")!;
              line.textContent = "";
              return {
                bar: bar.offsetHeight,
                back: bar.querySelector<HTMLElement>(".page-back")!.offsetLeft,
                title: title.offsetLeft,
                titleEnds: title.offsetLeft + title.offsetWidth,
                button: button.offsetLeft,
                buttonEnds: bar.clientWidth - (button.offsetLeft + button.offsetWidth),
                line: [line.offsetWidth, line.offsetHeight],
              };
            }, selector);
          const without = await bar();
          // Back, 4 from the bar's left; the title 4 and 4 after it; the button 8 from its right; and the 64 units.
          expect(without).toMatchObject({ bar: 64, back: 4, title: 60, buttonEnds: 8, line: [0, 0] });
          expect(without.titleEnds).toBe(without.button - 8);
          const before = await fields();
          await sheet.locator(`.page-bar > ${selector}`).evaluate((node, words) => (node.textContent = words), sentence(language));
          const [one] = await fitEach(page, selector, [sentence(language)]);
          expect(rows).toContain(one.lines);
          expect(await fields()).toEqual(before);
          await sheet.locator(`.page-bar > ${selector}`).evaluate((node) => (node.textContent = ""));
          expect(await fields()).toEqual(before);
          expect(await bar()).toEqual(without);
        });
      }

      // The bar of a host's lobby says why Start is grey, and the line under the title that says nearly the same is left out of
      // the page: a guest has no Start, so its bar says nothing and the line under its title stays.
      test(`sheet-lobby in ${language} has no line under a host's title, and three whole seats in view under the bar with the form at its top`, async ({ page }) => {
        await open(page, "sheet-lobby", language);
        const sheet = page.locator(".sheet:not([hidden])");
        await expect(sheet).toHaveAttribute("data-host", "true");
        const meta = sheet.locator(":scope > .sheet-meta");
        await expect(meta).toHaveCount(1);
        expect(await meta.evaluate((node) => node.getClientRects().length)).toBe(0);
        await expect(sheet.locator(":scope > .sheet-title")).toHaveCount(0);
        const seats = await sheet.evaluate((node) => {
          const bar = node.querySelector<HTMLElement>(".page-bar")!.getBoundingClientRect();
          return Array.from(node.querySelectorAll<HTMLElement>(".lobby-seat"))
            .filter((seat) => !seat.hidden)
            .map((seat) => seat.getBoundingClientRect())
            .filter((at) => at.top >= bar.bottom - 0.5 && at.bottom <= window.innerHeight + 0.5).length;
        });
        expect(seats).toBeGreaterThanOrEqual(3);
        // Without the mark of a host the line is there, as a guest's is.
        await sheet.evaluate((node) => node.removeAttribute("data-host"));
        expect(await meta.evaluate((node) => node.getClientRects().length)).toBeGreaterThan(0);
      });
    }
  });
}

// Play online is short, and its line stays in the form: close enough under the table's code for both to be seen in the share of
// the window that an on-screen keyboard leaves, where the bar may not be.
for (const [width, height] of [...SIZES, [568, 320]] as const) {
  test.describe(`the reason Play online cannot go ahead, at ${width} by ${height} under a finger`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    for (const [language] of LANGUAGES) {
      test(`stands under the table's code in ${language}, in the window and near enough to be seen with it over a keyboard`, async ({ page }) => {
        await open(page, "sheet-online", language);
        const sheet = page.locator(".sheet:not([hidden])");
        const code = sheet.locator('input[name="tableCode"]');
        const line = sheet.locator(":scope > .ng-error");
        await sheet.locator('input[name="profileName"]').fill("Maria");
        await code.fill("ab");
        await expect(line).not.toHaveText("");
        await expect(line).toBeInViewport({ ratio: 0.99 });
        const field = (await code.boundingBox())!;
        const said = (await line.boundingBox())!;
        expect(said.y).toBeGreaterThanOrEqual(field.y + field.height);
        expect(said.y + said.height - field.y).toBeLessThan(height * 0.45);
        await expect(sheet.locator(".page-bar > *")).toHaveCount(3);
      });
    }
  });
}

// The desktop's dialog has no bar: the line stands over the buttons, and takes room there.
test.describe("the line that says what is wrong in the dialog at 844 by 390 under a mouse", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: false, isMobile: false });

  for (const [name, selector, buttons, minHeight, marginTop, lineHeight] of [
    ["sheet-new-game", ".ng-error", "sheet-actions", "0px", "0px", "21px"],
    ["sheet-online", ".ng-error", "sheet-actions", "21px", "14px", "21px"],
    ["sheet-create-table", ".ng-error", "sheet-actions", "21px", "14px", "21px"],
    ["sheet-lobby", ".lobby-note", "sheet-actions lobby-actions", "21px", "14px", "normal"],
  ] as const) {
    test(`${name} has it directly over its buttons, outside any bar, with its own room`, async ({ page }) => {
      await page.goto(`/look.html?shot=${name}`);
      await page.waitForSelector(READY);
      await expect(page.locator(".window")).toHaveAttribute("data-layout", "desktop");
      const line = page.locator(`.sheet:not([hidden]) > ${selector}`);
      await expect(line).toHaveCount(1);
      expect(await line.evaluate((node) => node.nextElementSibling?.className)).toBe(buttons);
      expect(await line.evaluate((node) => ({ minHeight: getComputedStyle(node).minHeight, marginTop: getComputedStyle(node).marginTop, lineHeight: getComputedStyle(node).lineHeight }))).toEqual({
        minHeight,
        marginTop,
        lineHeight,
      });
    });
  }

  test("sheet-lobby keeps the line under the title for its host, and has no bar for it to be left out of", async ({ page }) => {
    await page.goto("/look.html?shot=sheet-lobby");
    await page.waitForSelector(READY);
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "desktop");
    const sheet = page.locator(".sheet:not([hidden])");
    await expect(sheet).toHaveAttribute("data-host", "true");
    await expect(sheet).toHaveAttribute("data-placement", "dialog");
    await expect(sheet.locator(".page-bar")).toHaveCount(0);
    const meta = sheet.locator(":scope > .sheet-meta");
    await expect(meta).toHaveText("Fill every seat, then start the game.");
    await expect(meta).toBeVisible();
    expect(await meta.evaluate((node) => node.previousElementSibling?.className)).toBe("sheet-title");
  });
});
