import { expect, test, type Page } from "@playwright/test";

// The X of the restart banner, over the table, the main menu and a sheet, in both languages, in windows of every kind: a
// phone held sideways or upright, tablets held either way, laptops and the desktop. It stands in the banner's own padding,
// so the banner is no taller than it would be without it, and its touch area is no wider than the banner's right edge.

// A window, and whether it is a touch screen.
type Window = readonly [number, number, boolean];

const WINDOWS: readonly Window[] = [
  [390, 844, true],
  [754, 247, true],
  [667, 375, true],
  [800, 360, true],
  [940, 599, true],
  [960, 600, true],
  [1133, 660, true],
  [1180, 746, true],
  [1366, 1024, true],
  [820, 1180, true],
  [768, 1024, true],
  [800, 500, false],
  [1024, 640, false],
  [1162, 584, false],
  [1280, 752, false],
  [1366, 650, false],
  [1920, 1080, false],
];

const SHOTS = ["notice-restarting", "menu-restarting", "sheet-new-game-restarting"] as const;
const LANGUAGES = ["en", "ro"] as const;
const READY = "body[data-ready]";
const BANNER = '.notice[data-kind="restart"]';

// Every width the table and the main menu are drawn at on a screen held sideways, by a step narrower than the bands of
// widths in which a few pixels more would push the words onto another line.
const SWEEP = { from: 660, to: 1400, step: 4 } as const;
const SWEPT: readonly { height: number; touch: boolean }[] = [
  { height: 412, touch: true },
  { height: 810, touch: true },
  { height: 700, touch: false },
];

// What a finger or a mouse could press on, and a card or a bid, which a touch must not reach by mistake.
const CONTROLS = 'button, a[href], input, select, textarea, [role="tab"], .edge-tab, .hcard, .opt';

async function open(page: Page, shot: string, language: string, query = ""): Promise<void> {
  await page.goto(`/look.html?shot=${shot}&lang=${language}${query}`);
  await page.waitForSelector(READY);
}

// Where every element of the window is and how it is painted, and what is set on the window itself, which is what a drawing
// of it is made of. A picture of it is not held to the pixel: a shadow's soft edge is not drawn the same twice.
function drawn(page: Page): Promise<{ style: string; boxes: string[] }> {
  return page.evaluate(() => {
    const frame = document.querySelector<HTMLElement>(".window")!;
    const boxes = Array.from(frame.querySelectorAll("*"))
      .filter((node) => node.getClientRects().length > 0)
      .map((node) => {
        const box = node.getBoundingClientRect();
        const rounded = [box.x, box.y, box.width, box.height].map((value) => (Math.round(value * 2) / 2).toFixed(1));
        const style = getComputedStyle(node);
        const painted = [style.color, style.backgroundColor, style.opacity, style.visibility, style.boxShadow, style.transform, style.fontSize, style.zIndex].join(" ");
        return `${node.tagName} ${[...node.classList].sort().join(".")} ${rounded.join(" ")} ${painted}`;
      })
      .sort();
    return { style: frame.style.cssText, boxes };
  });
}

// Two frames on, which is when what a resize observer saw is drawn.
const settled = (page: Page) => page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));

for (const [width, height, touch] of WINDOWS) {
  test.describe(`the restart banner's X in a window of ${width} by ${height} under ${touch ? "a finger" : "a mouse"}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    for (const language of LANGUAGES) {
      for (const shot of SHOTS) {
        const name = `over ${shot} in ${language}`;

        test(`${name} is whole, inside the banner and clear of its words, and the banner is no taller than without it`, async ({ page }) => {
          await open(page, shot, language);
          const found = await page.evaluate(() => {
            const note = document.querySelector<HTMLElement>('.notice[data-kind="restart"]')!;
            const cross = note.querySelector<HTMLElement>(".notice-close")!;
            const words = note.querySelector<HTMLElement>(".notice-text")!;
            // Where the glyphs end and how many lines they take, as the eye has them and not as their box does.
            const measure = () => {
              const range = document.createRange();
              range.selectNodeContents(words);
              const rects = Array.from(range.getClientRects());
              const box = note.getBoundingClientRect();
              return { width: box.width, height: box.height, lines: new Set(rects.map((rect) => Math.round(rect.top))).size, right: Math.max(...rects.map((rect) => rect.right)) };
            };
            // A banner with no X has as much padding at the right as at the left, and no margin at the sides.
            const before = getComputedStyle(note).paddingLeft;
            const withIt = measure();
            const at = cross.getBoundingClientRect();
            const box = note.getBoundingClientRect();
            cross.style.display = "none";
            note.style.paddingRight = before;
            note.style.margin = "-6px 0 0";
            const without = measure();
            cross.style.display = "";
            note.style.paddingRight = "";
            note.style.margin = "";
            return { withIt, without, inside: at.left >= box.left - 0.5 && at.right <= box.right + 0.5 && at.top >= box.top - 0.5 && at.bottom <= box.bottom + 0.5, clear: withIt.right <= at.left + 0.5 };
          });
          expect(found.inside, "the X is inside the banner").toBe(true);
          expect(found.clear, "the X is clear of the words").toBe(true);
          expect(found.withIt.lines, "the words keep their lines").toBe(found.without.lines);
          expect(found.withIt.height, "the banner keeps its height").toBeCloseTo(found.without.height, 0);
          expect(found.withIt.width - found.without.width, "the banner is no more than 8 wider").toBeLessThanOrEqual(8.5);
        });

        test(`${name} takes ${touch ? "a finger's 44 by 44" : "a mouse's 24 by 24"}, no further than the banner's right edge, and covers no control the banner does not`, async ({ page }) => {
          await open(page, shot, language);
          const found = await page.evaluate((controls) => {
            const note = document.querySelector<HTMLElement>('.notice[data-kind="restart"]')!;
            const cross = note.querySelector<HTMLElement>(".notice-close")!;
            const box = cross.getBoundingClientRect();
            const edge = note.getBoundingClientRect();
            const hits: { x: number; y: number }[] = [];
            for (let y = Math.floor(box.top) - 30; y <= box.bottom + 30; y++) {
              for (let x = Math.floor(box.left) - 50; x <= box.right + 30; x++) {
                if (document.elementFromPoint(x + 0.5, y + 0.5)?.closest(".notice-close") === cross) {
                  hits.push({ x, y });
                }
              }
            }
            // What would be pressed there if the X were not: only the points the banner itself does not stand on count.
            cross.style.pointerEvents = "none";
            const under = new Set<string>();
            for (const { x, y } of hits) {
              const inBanner = x + 0.5 >= edge.left && x + 0.5 <= edge.right && y + 0.5 >= edge.top && y + 0.5 <= edge.bottom;
              const control = inBanner ? null : document.elementFromPoint(x + 0.5, y + 0.5)?.closest(controls);
              if (control !== null && control !== undefined) {
                under.add(`${control.className || control.tagName}: ${control.textContent}`);
              }
            }
            cross.style.pointerEvents = "";
            const xs = hits.map((hit) => hit.x);
            const ys = hits.map((hit) => hit.y);
            return { width: Math.max(...xs) - Math.min(...xs) + 1, height: Math.max(...ys) - Math.min(...ys) + 1, right: Math.max(...xs) + 1, edge: edge.right, under: [...under] };
          }, CONTROLS);
          expect(found.width, "the touch area's width").toBeGreaterThanOrEqual(touch ? 44 : 24);
          expect(found.height, "the touch area's height").toBeGreaterThanOrEqual(touch ? 44 : 24);
          expect(found.width, "the touch area is no wider than needed").toBeLessThanOrEqual(touch ? 46 : 26);
          expect(found.right, "the touch area stops at the banner's right edge").toBeLessThanOrEqual(found.edge + 0.5);
          expect(found.under, "controls under the X").toEqual([]);
        });

        test(`${name} is used, and the window is drawn as if there had never been a banner`, async ({ page, browser }) => {
          await open(page, shot, language);
          const room = () => page.evaluate(() => document.querySelector<HTMLElement>(".window")!.style.getPropertyValue("--banner-room"));
          expect(await room(), "the banner has made room").not.toBe("");
          const cross = page.locator(`${BANNER} .notice-close`);
          await (touch ? cross.tap() : cross.click());
          await expect(page.locator(BANNER)).toHaveCount(0);
          await page.mouse.move(1, height - 1);
          await settled(page);
          expect(await room(), "the room is given back").toBe("");

          // The same window with no restart in it.
          const never = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
          try {
            const other = await never.newPage();
            await open(other, shot, language, "&restarting=off");
            await other.mouse.move(1, height - 1);
            await settled(other);
            expect(await drawn(page), "everything is where it is, and painted as it is, without a banner").toEqual(await drawn(other));
          } finally {
            await never.close();
          }
        });
      }
    }
  });
}

for (const { height, touch } of SWEPT) {
  test.describe(`the restart banner in every width, ${height} high, under ${touch ? "a finger" : "a mouse"}`, () => {
    test.use({ viewport: { width: SWEEP.from, height }, hasTouch: touch, isMobile: touch });

    for (const language of LANGUAGES) {
      for (const shot of ["notice-restarting", "menu-restarting"] as const) {
        test(`over ${shot} in ${language} is no taller with its X than without, and covers no more of a control`, async ({ page }) => {
          test.setTimeout(120_000);
          await open(page, shot, language);
          const worse: string[] = [];
          for (let width = SWEEP.from; width <= SWEEP.to; width += SWEEP.step) {
            await page.setViewportSize({ width, height });
            await settled(page);
            const found = await page.evaluate((controls) => {
              const note = document.querySelector<HTMLElement>('.notice[data-kind="restart"]')!;
              const cross = note.querySelector<HTMLElement>(".notice-close")!;
              const beside = Array.from(document.querySelectorAll(`${controls}, .roundpanel`)).filter((node) => node.getClientRects().length > 0 && node.closest(".notices") === null);
              const measure = () => {
                const banner = note.getBoundingClientRect();
                let covered = 0;
                for (const node of beside) {
                  const box = node.getBoundingClientRect();
                  if (box.top < banner.bottom && box.bottom > banner.top) {
                    covered += Math.max(0, Math.min(box.right, banner.right) - Math.max(box.left, banner.left));
                  }
                }
                return { height: banner.height, covered };
              };
              const withIt = measure();
              cross.style.display = "none";
              note.style.paddingRight = getComputedStyle(note).paddingLeft;
              note.style.margin = "-6px 0 0";
              const without = measure();
              cross.style.display = "";
              note.style.paddingRight = "";
              note.style.margin = "";
              return { taller: withIt.height - without.height, more: withIt.covered - without.covered };
            }, CONTROLS);
            if (found.taller > 0.5 || found.more > 0.5) {
              worse.push(`${width}: ${found.taller} taller, ${found.more} more covered`);
            }
          }
          expect(worse).toEqual([]);
        });
      }
    }
  });
}

for (const touch of [true, false]) {
  test.describe(`a press of the X by ${touch ? "a finger" : "a mouse"}`, () => {
    test.use({ viewport: { width: 1133, height: 660 }, hasTouch: touch, isMobile: touch });

    test("leaves the keyboard in the sheet's field it was in", async ({ page }) => {
      await open(page, "sheet-new-game-restarting", "en");
      const field = page.locator('.sheet:not([hidden]) input[name="humanName"]');
      await field.focus();
      await expect(field).toBeFocused();
      const cross = page.locator(`${BANNER} .notice-close`);
      await (touch ? cross.tap() : cross.click());
      await expect(page.locator(BANNER)).toHaveCount(0);
      await expect(field).toBeFocused();
    });
  });
}

test.describe("the X by the keyboard", () => {
  test.use({ viewport: { width: 1366, height: 650 } });

  for (const key of ["Enter", "Space"]) {
    test(`is put away by ${key} while it has the keyboard, and the banner stays away`, async ({ page }) => {
      await open(page, "menu-restarting", "en");
      const cross = page.locator(`${BANNER} .notice-close`);
      await cross.focus();
      await expect(cross).toBeFocused();
      await expect(cross).toHaveAccessibleName("Close");
      await page.keyboard.press(key);
      await expect(page.locator(BANNER)).toHaveCount(0);
    });
  }

  test("is no text, so that what the banner says is only its own words", async ({ page }) => {
    await open(page, "notice-restarting", "en");
    await expect(page.locator(BANNER)).toHaveText("The server is restarting. Games in progress can go on until 18:45. No new game can start.");
    await expect(page.locator(`${BANNER} .notice-close`)).toHaveText("");
  });
});
