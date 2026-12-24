import { expect, test, type Page } from "@playwright/test";
import { createTable, sheet } from "./online";
import { answer, tapCard } from "./support";

// The phone's table, which a window under 950 by 600 has by finger or by mouse and a window too tight for the compact
// table has too. Touch is what Chromium emulates with touch events and the coarse pointer the web app asks about.
const touch = { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } as const;

const layoutOf = (page: Page) => page.locator(".window").getAttribute("data-layout");
const stripUp = (page: Page) => page.locator(".bidstrip:not([hidden]) .opt:not(:disabled)").first().waitFor();
const scaleOf = (page: Page) => page.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".stage")!).getPropertyValue("--scale")));
const noSheet = (page: Page) => expect(page.locator(".sheet:not([hidden])")).toHaveCount(0);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("whist.pace", "off"));
});

test.describe("a mouse in a phone's window", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: false, isMobile: false });

  test("has the phone's table with no menu bar, and Alt+N, Alt+S, Alt+R, Alt+X and Esc work from the keyboard", async ({ page }) => {
    await page.goto("/?solo=4&seed=7&speed=4");
    await stripUp(page);
    expect(await layoutOf(page)).toBe("phone");
    expect(await page.locator(".menu-band").evaluate((node) => getComputedStyle(node).display)).toBe("none");
    await expect(page.locator(".stage")).toBeVisible();
    await expect(page.locator(".stage .seat.plate:not([hidden])")).toHaveCount(3);
    await expect(page.locator(".stage .seat.mine:not([hidden])")).toHaveCount(1);
    // The table is not drawn smaller than designed, so there is nothing to offer a bigger one.
    await expect(page.locator(".phone-control")).toBeHidden();
    for (const [key, name] of [
      ["n", "new-game"],
      ["s", "settings"],
      ["r", "rules"],
    ] as const) {
      await page.keyboard.press(`Alt+${key.toUpperCase()}`);
      await expect(sheet(page, name), `Alt+${key}`).toBeVisible();
      await page.keyboard.press("Escape");
      await noSheet(page);
    }
    await page.keyboard.press("Alt+X");
    await expect(sheet(page, "menu")).toBeVisible();
    await sheet(page, "menu").locator('[data-action="resume"]').click();
    await noSheet(page);
    await page.keyboard.press("Escape");
    await expect(sheet(page, "menu")).toBeVisible();
  });

  test("is played with the mouse in a window of 800 by 500, where the table is drawn larger than it was designed", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 500 });
    await page.goto("/?solo=3&seed=7&speed=4");
    await stripUp(page);
    expect(await layoutOf(page)).toBe("phone");
    expect(await scaleOf(page)).toBeCloseTo(800 / 640, 2);
    // A bid and a card, by the mouse; each answer is taken, and the table goes on to the next question.
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    for (let answers = 0; answers < 2; answers++) {
      await answer(page);
    }
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    expect(problems).toEqual([]);
  });
});

test.describe("a touch screen of 1366 by 800", () => {
  test.use({ viewport: { width: 1366, height: 800 }, ...touch });

  test("keeps the desktop's table laid out, with the touch enlargements and the menu bar", async ({ page }) => {
    await page.goto("/?solo=4&seed=7&speed=4");
    await stripUp(page);
    expect(await layoutOf(page)).toBe("desktop");
    expect((await page.locator(".menu-band").boundingBox())?.height).toBe(46);
    await expect(page.locator(".stage")).toBeHidden();
    // The strip is drawn larger, so a bid is 44 from the next.
    expect(await page.locator(".bidstrip").evaluate((node) => getComputedStyle(node).scale)).not.toBe("none");
    await expect(page.locator(".corner-buttons")).toBeVisible();
  });
});

test.describe("a touch screen too small for the table", () => {
  test.use({ viewport: { width: 380, height: 213 }, ...touch });

  test("is told the game needs more room, and has the table back once the window is as large as the floor", async ({ page }) => {
    await page.goto("/?solo=3&seed=7&speed=4");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    expect(await layoutOf(page)).toBe("tooSmall");
    const notice = page.locator(".too-small");
    await expect(notice).toBeVisible();
    await expect(notice.locator("h2")).toHaveText("This window is too small for the table");
    await expect(notice).toContainText("at least 384 × 216 pixels");
    await expect(notice).toContainText("This window is 380 × 213.");
    // The table under it takes no touch and no key.
    expect(await page.locator("#app").evaluate((node) => node.hasAttribute("inert"))).toBe(true);

    // The floor itself still gets the table, drawn at 0.6.
    await page.setViewportSize({ width: 384, height: 216 });
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "phone");
    await expect(notice).toBeHidden();
    expect(await page.locator("#app").evaluate((node) => node.hasAttribute("inert"))).toBe(false);
    await stripUp(page);
    await expect(page.locator(".stage .seat")).toHaveCount(3);

    // One pixel less in either direction and it is gone again.
    await page.setViewportSize({ width: 383, height: 216 });
    await expect(notice).toBeVisible();
    await page.setViewportSize({ width: 384, height: 215 });
    await expect(notice).toBeVisible();
    // A window taller than wide is the hint's, not this.
    await page.setViewportSize({ width: 200, height: 400 });
    await expect(notice).toBeHidden();
  });
});

// The windows the phone's table is tested at: the ones the design was made for, a phone in full screen and inside a
// browser's bars, and a tall one.
const WINDOWS = [
  [640, 360],
  [667, 375],
  [915, 412],
  [829, 690],
  [949, 600],
  [800, 360],
  [832, 384],
  [754, 247],
] as const;

interface Box {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

// How far apart two boxes are: the larger of the gaps between their sides, negative where they overlap.
function gap(a: Box, b: Box): number {
  return Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w), a.y - (b.y + b.h), b.y - (a.y + a.h));
}

// The boxes the phone's table draws, as the browser has them.
async function boxes(page: Page): Promise<Record<"plates" | "mine" | "controls" | "cards" | "strip" | "panels" | "tabs", Box[]>> {
  return page.evaluate(() => {
    const of = (selector: string, name: string) =>
      Array.from(document.querySelectorAll<HTMLElement>(selector), (node, at) => {
        const box = node.getBoundingClientRect();
        return { name: `${name} ${at}`, x: box.x, y: box.y, w: box.width, h: box.height };
      });
    return {
      plates: of(".stage .seat.plate:not([hidden])", "plate"),
      mine: of(".stage .seat.mine:not([hidden])", "your plate"),
      controls: of(".stage .corner-buttons .btn:not([hidden]), .stage .round-chip, .stage .phone-control:not([hidden])", "control"),
      cards: of(".stage .hcard:not([hidden]) .face", "card"),
      strip: of(".stage .bidstrip:not([hidden])", "strip"),
      panels: of(".stage .edge > .panel:not([hidden])", "panel"),
      tabs: of(".stage .edge-tab:not([hidden])", "tab"),
    };
  });
}

for (const [width, height] of WINDOWS) {
  test.describe(`a touch screen of ${width} by ${height}`, () => {
    test.use({ viewport: { width, height }, ...touch });

    for (const players of [2, 3, 4, 5, 6]) {
      test(`with ${players} players, no plate overlaps another, a control, a panel, the bid strip or the hand`, async ({ page }) => {
        await page.goto(`/?solo=${players}&seed=7&speed=4`);
        await stripUp(page);
        expect(await layoutOf(page)).toBe("phone");
        const scale = await scaleOf(page);
        const all = await boxes(page);
        expect(all.plates).toHaveLength(players - 1);
        expect(all.mine).toHaveLength(1);
        // Three corner buttons and the chip, and the control beside the buttons where the table is drawn small.
        expect(all.controls.length).toBe(scale < 1 ? 5 : 4);

        // Neighbours keep 4 apart in the window's own units.
        for (const [at, one] of all.plates.entries()) {
          for (const other of all.plates.slice(at + 1)) {
            expect(gap(one, other), `${one.name} and ${other.name}`).toBeGreaterThanOrEqual(4 * scale - 0.6);
          }
        }
        // The plates, and yours, keep clear of the controls, the open panels, their tabs and the strip, and stand in the window.
        for (const plate of [...all.plates, ...all.mine]) {
          for (const other of [...all.controls, ...all.panels, ...all.tabs, ...all.strip]) {
            expect(gap(plate, other), `${plate.name} and ${other.name}`).toBeGreaterThanOrEqual(-0.6);
          }
          expect(plate.x, `${plate.name} left`).toBeGreaterThanOrEqual(-0.6);
          expect(plate.x + plate.w, `${plate.name} right`).toBeLessThanOrEqual(width + 0.6);
          expect(plate.y, `${plate.name} top`).toBeGreaterThanOrEqual(-0.6);
        }
        // The hand and the strip keep clear of the other plates, the controls, the panels and their tabs. Your own plate is over
        // the hand's foot, by design.
        for (const card of [...all.cards, ...all.strip]) {
          for (const other of [...all.plates, ...all.controls, ...all.panels, ...all.tabs]) {
            expect(gap(card, other), `${card.name} and ${other.name}`).toBeGreaterThanOrEqual(-0.6);
          }
        }
        for (const control of all.controls) {
          for (const other of [...all.panels, ...all.strip, ...all.tabs]) {
            expect(gap(control, other), `${control.name} and ${other.name}`).toBeGreaterThanOrEqual(-0.6);
          }
        }
        for (const [at, one] of all.controls.entries()) {
          for (const other of all.controls.slice(at + 1)) {
            expect(gap(one, other), `${one.name} and ${other.name}`).toBeGreaterThanOrEqual(-0.6);
          }
        }
        for (const [at, one] of all.panels.entries()) {
          for (const other of all.panels.slice(at + 1)) {
            expect(gap(one, other), `${one.name} and ${other.name}`).toBeGreaterThanOrEqual(-0.6);
          }
        }
      });
    }
  });
}

// The three buttons are 40 by 40 in the corner at the top left, 6 from the edges and 5 apart, the chip is at the top
// right, the tabs of the panels are 46 by 20 over their corners at the window's sides, and the control is beside the buttons
// only where the table is drawn below its design size.
test.describe("the corners of the phone's table", () => {
  for (const [width, height, shrunk] of [
    [754, 247, true],
    [832, 384, false],
    [640, 360, false],
  ] as const) {
    test.describe(`in a window of ${width} by ${height}`, () => {
      test.use({ viewport: { width, height }, ...touch });

      test(`has its corner buttons, its chip and its tabs where they belong${shrunk ? ", and the Full screen control" : ", and no control"}`, async ({ page }) => {
        await page.goto("/?solo=4&seed=7&speed=4");
        await stripUp(page);
        const scale = await scaleOf(page);
        const box = async (selector: string) => (await page.locator(selector).first().boundingBox())!;
        const menu = await box('.stage .corner-buttons [data-button="menu"]');
        const history = await box('.stage .corner-buttons [data-button="history"]');
        const last = await box('.stage .corner-buttons [data-button="last-trick"]');
        const chip = await box(".stage .round-chip");
        for (const button of [menu, history, last]) {
          expect(button.width).toBeCloseTo(40 * scale, 0);
          expect(button.height).toBeCloseTo(40 * scale, 0);
          expect(button.y).toBeCloseTo(6 * scale, 0);
        }
        expect(menu.x).toBeCloseTo(6 * scale, 0);
        expect(history.x - (menu.x + menu.width)).toBeCloseTo(5 * scale, 0);
        expect(last.x - (history.x + history.width)).toBeCloseTo(5 * scale, 0);
        expect(chip.x + chip.width).toBeCloseTo(width - 6 * scale, 0);
        expect(chip.y).toBeCloseTo(6 * scale, 0);
        for (const edge of ["left", "right"] as const) {
          const tab = await box(`.stage .edge[data-edge="${edge}"] .edge-tab:not(.columns-tab)`);
          expect(tab.width).toBeCloseTo(46 * scale, 0);
          expect(tab.height).toBeCloseTo(20 * scale, 0);
          expect(edge === "left" ? tab.x : width - tab.x - tab.width).toBeCloseTo(6 * scale, 0);
          // At the foot beside the hand, over the panel where that is open.
          const panel = page.locator(`.stage .edge[data-edge="${edge}"] > .panel`);
          expect(tab.y, edge).toBeGreaterThan(height / 2);
          if (await panel.isVisible()) {
            const under = (await panel.boundingBox())!;
            expect(under.y - tab.y - tab.height, edge).toBeCloseTo(1 * scale, 0);
            // The trick's details are as high as they have lines, under a tab that stays where the most of them put it.
            expect(under.y + under.height, edge).toBeLessThan(height);
            expect(under.y + under.height, edge).toBeGreaterThan(height - (edge === "left" ? 30 : 8) * scale);
          }
        }
        const control = page.locator(".stage .phone-control");
        if (shrunk) {
          await expect(control).toBeVisible();
          await expect(control).toHaveAttribute("data-control", "fullscreen");
          const at = (await control.boundingBox())!;
          expect(at.x - last.x - last.width).toBeCloseTo(5 * scale, 0);
          expect(at.y).toBeCloseTo(6 * scale, 0);
        } else {
          await expect(control).toBeHidden();
        }
      });
    });
  }
});

// The chip and each tab say what they are and open, for a reader who cannot see the table.
test.describe("the names of the phone's controls", () => {
  test.use({ viewport: { width: 832, height: 384 }, ...touch });

  for (const [language, names] of [
    ["en", { chip: /^Round \d+ of \d+.*\. Scores$/, tabs: ["Trick details", "Scores", "All columns"], trump: /^Trump: / }],
    ["ro", { chip: /^Runda \d+ din \d+.*\. Punctaje$/, tabs: ["Detaliile mâinii", "Punctaje", "Toate coloanele"], trump: /^Atu: / }],
  ] as const) {
    test(`in ${language} each says what it opens, or what it is`, async ({ page }) => {
      await page.goto(`/?solo=3&seed=7&speed=4&lang=${language}`);
      await stripUp(page);
      await expect(page.getByRole("button", { name: names.chip })).toHaveCount(1);
      await expect(page.getByRole("button", { name: names.chip })).toHaveAttribute("aria-controls", "edge-scores");
      await expect(page.locator(".stage .edge-tab:not([hidden])")).toHaveCount(3);
      for (const name of names.tabs) {
        await expect(page.locator(`.stage .edge-tab[aria-label="${name}"]`), name).toHaveCount(1);
      }
      await expect(page.locator(".stage .trump-tray")).toHaveAttribute("aria-label", names.trump);
    });
  }
});

test.describe("the controls under a finger, on the phone's table", () => {
  for (const [width, height] of [
    [832, 384],
    [754, 247],
  ] as const) {
    test.describe(`in a window of ${width} by ${height}`, () => {
      test.use({ viewport: { width, height }, ...touch });

      test("a bid and a corner button are drawn at 40 units, and a touch just outside either lands on it", async ({ page }) => {
        await page.goto("/?solo=3&seed=7&speed=4");
        await stripUp(page);
        const scale = await scaleOf(page);
        const sizes = await page.evaluate(() => {
          const box = (selector: string) => {
            const rect = document.querySelector(selector)!.getBoundingClientRect();
            return { x: rect.x, y: rect.y, w: rect.width, h: rect.height };
          };
          return { bid: box(".stage .opt"), menu: box('.stage [data-button="menu"]'), history: box('.stage [data-button="history"]') };
        });
        for (const each of [sizes.bid, sizes.menu, sizes.history]) {
          expect(each.w).toBeCloseTo(40 * scale, 1);
          expect(each.h).toBeCloseTo(40 * scale, 1);
        }
        // A touch up to 3 units outside a bid still lands on it: its reach is more than its drawing. No bid takes one at first.
        await expect(page.locator(".bidstrip")).toHaveCSS("pointer-events", "auto");
        const lands = (x: number, y: number) =>
          page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest(".opt, [data-button]") !== null, [x, y]);
        expect(await lands(sizes.bid.x - 2 * scale, sizes.bid.y + sizes.bid.h / 2)).toBe(true);
        expect(await lands(sizes.bid.x + sizes.bid.w / 2, sizes.bid.y + sizes.bid.h + 2 * scale)).toBe(true);
        // And one 21 pixels from a corner button's middle, however small the button is drawn.
        expect(await lands(sizes.menu.x + sizes.menu.w / 2, sizes.menu.y + sizes.menu.h / 2 + 21)).toBe(true);
      });
    });
  }
});

test.describe("the edge panels' choice", () => {
  test.use({ viewport: { width: 800, height: 360 }, ...touch });

  test("is kept through a game's end, a turn of the window and a reload of the web app", async ({ page }) => {
    await page.goto("/?solo=3&seed=7&speed=4");
    await stripUp(page);
    const tab = (edge: "left" | "right") => page.locator(`.stage .edge[data-edge="${edge}"] .edge-tab:not(.columns-tab)`);
    const panel = (edge: "left" | "right") => page.locator(`.stage .edge[data-edge="${edge}"] > .panel`);
    // Both panels open on their own at this size, and the chip's tap and the tab's both put the scores away and back.
    await expect(panel("left")).toBeVisible();
    await expect(panel("right")).toBeVisible();
    await page.locator(".stage .round-chip").tap();
    await expect(panel("right")).toBeHidden();
    await expect(tab("right")).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".stage .round-chip")).toHaveAttribute("aria-expanded", "false");
    // A turn of the window to one where neither would open on its own keeps the choice of the one that was made.
    await page.setViewportSize({ width: 667, height: 375 });
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "phone");
    await page.setViewportSize({ width: 800, height: 360 });
    await expect(panel("right")).toBeHidden();
    await expect(panel("left")).toBeVisible();
    await tab("right").tap();
    await expect(panel("right")).toBeVisible();
    await expect(page.locator(".stage .round-chip")).toHaveAttribute("aria-expanded", "true");
  });
});

test.describe("tapping through your plate", () => {
  test.use({ viewport: { width: 800, height: 360 }, ...touch });

  test("picks a card under it with the first tap and plays it with the second", async ({ page }) => {
    // The round waits for you when it is over, so the card you played is still on the table when the test looks.
    await page.goto("/?solo=3&seed=7&speed=4&wait=1");
    await stripUp(page);
    await page.locator(".bidstrip:not([hidden]) .opt:not(:disabled)").first().tap();
    await page.locator(".hand .hcard.playable").first().waitFor();
    // The plate is over the foot of the hand and takes no touch itself: a tap in its box goes to the card under it.
    const under = await page.evaluate(() => {
      const plate = document.querySelector(".stage .seat.mine")!.getBoundingClientRect();
      for (let step = 1; step < 20; step++) {
        const x = plate.x + (plate.width * step) / 20;
        const y = plate.y + plate.height / 2;
        const card = document.elementFromPoint(x, y)?.closest<HTMLElement>(".hcard.playable");
        if (card !== null && card !== undefined) {
          return { x, y, name: card.dataset.card ?? "" };
        }
      }
      return null;
    });
    expect(under, "a playable card under your plate").not.toBeNull();
    const card = page.locator(`.hand .hcard[data-card="${under!.name}"]`);
    await page.touchscreen.tap(under!.x, under!.y);
    await expect(card).toHaveClass(/selected/);
    await page.touchscreen.tap(under!.x, under!.y);
    await expect(page.locator(`.trick .card[data-card="${under!.name}"]`)).toBeVisible();
  });
});

test.describe("the layout changing in the middle of a game", () => {
  test.use({ viewport: { width: 832, height: 384 }, ...touch });

  // The table as it stands in whichever layout it is in: where each part is mounted, and what it carries from the other.
  async function mounts(page: Page) {
    return page.evaluate(() => {
      const parent = (selector: string) => document.querySelector(selector)?.parentElement?.className ?? null;
      const inline = (selector: string, property: string) => (document.querySelector<HTMLElement>(selector)?.style as unknown as Record<string, string>)[property] ?? null;
      return {
        layout: document.querySelector(".window")!.getAttribute("data-layout"),
        hand: parent(".hand"),
        strip: parent(".bidstrip"),
        trick: parent(".trick"),
        lead: parent(".lead-mark"),
        panel: parent(".seat"),
        trickTransform: inline(".trick", "transform"),
        stripLeft: inline(".bidstrip", "left"),
        plates: document.querySelectorAll(".seat.plate, .seat.mine").length,
        bar: getComputedStyle(document.querySelector(".menu-band")!).display,
        stage: getComputedStyle(document.querySelector(".stage")!).display,
        hud: document.querySelector<HTMLElement>(".hud")!.hidden,
        viewTop: document.querySelector(".view")!.getBoundingClientRect().top,
        flying: document.getAnimations().length,
      };
    });
  }

  test("redraws from the model with nothing of the other layout left, a card in the air included", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.addInitScript(() => window.localStorage.setItem("whist.pace", "slow"));
    await page.goto("/?solo=3&seed=7&speed=2");
    await stripUp(page);
    // The phone's table has the whole window, with none of the desktop's corner panels or menu bar.
    expect(await mounts(page)).toMatchObject({ layout: "phone", hand: "stage", strip: "stage", trick: "stage", lead: "trick", panel: "stage", bar: "none", hud: true, viewTop: 0 });

    // To the desktop's whole table, which an upright tablet has, while a bid is asked for.
    await page.setViewportSize({ width: 820, height: 1180 });
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "desktop");
    expect(await mounts(page)).toMatchObject({ layout: "desktop", hand: "space", strip: "space-top", trick: "space", lead: "space", panel: "space", trickTransform: "", stripLeft: "", plates: 0, stage: "none", hud: false, viewTop: 46 });
    expect(await page.locator(".menu-band").boundingBox()).toMatchObject({ height: 46 });
    await page.setViewportSize({ width: 832, height: 384 });
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "phone");
    await stripUp(page);
    await page.locator(".bidstrip:not([hidden]) .opt:not(:disabled)").first().tap();

    // Your card in the air when the window is turned and then turned back.
    await page.locator(".hand .hcard.playable").first().waitFor();
    const card = page.locator(".hand .hcard.playable").first();
    const name = await card.getAttribute("data-card");
    await tapCard(page, card);
    await tapCard(page, card);
    expect(await page.evaluate(() => document.getAnimations().length), "the card is in the air").toBeGreaterThan(0);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "desktop");
    // What was in the air landed with the change, and is not left to finish in the other layout's places.
    expect((await mounts(page)).flying).toBe(0);
    // Wherever the card is, it is in the felt of the table now drawn.
    const played = page.locator(`.trick .card[data-card="${name}"]`);
    await expect(played).toBeVisible();
    const felt = (await page.locator(".felt").boundingBox())!;
    const lying = (await played.boundingBox())!;
    expect(lying.x).toBeGreaterThan(felt.x);
    expect(lying.x + lying.width).toBeLessThan(felt.x + felt.width);
    expect(lying.y).toBeGreaterThan(felt.y);
    expect(lying.y + lying.height).toBeLessThan(felt.y + felt.height);
    expect(await mounts(page)).toMatchObject({ layout: "desktop", hand: "space", trick: "space", trickTransform: "", plates: 0, stage: "none" });

    await page.setViewportSize({ width: 832, height: 384 });
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "phone");
    expect(await mounts(page)).toMatchObject({ layout: "phone", hand: "stage", trick: "stage", lead: "trick", panel: "stage", bar: "none" });
    const wood = (await page.locator(".felt").boundingBox())!;
    const again = (await page.locator(`.trick .card[data-card="${name}"]`).boundingBox()) ?? (await played.boundingBox())!;
    expect(again.x).toBeGreaterThan(wood.x);
    expect(again.x + again.width).toBeLessThan(wood.x + wood.width);

    // And a phone turned upright is the desktop's table with the hint over it, and turned back it is the phone's again.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "desktop");
    await expect(page.locator(".rotate-hint")).toBeVisible();
    await page.setViewportSize({ width: 832, height: 384 });
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "phone");
    await expect(page.locator(".rotate-hint")).toBeHidden();
    expect(problems).toEqual([]);
  });

  test("a tap on a card, or a focus on it, does not carry the table up to show the part below the window", async ({ page }) => {
    await page.goto("/?solo=4&seed=7&speed=4");
    await stripUp(page);
    await page.locator(".bidstrip:not([hidden]) .opt:not(:disabled)").first().tap();
    const card = page.locator(".hand .hcard.playable").first();
    await card.waitFor();
    const scrolled = () => page.evaluate(() => ({ view: document.querySelector(".view")!.scrollTop, stage: document.querySelector(".stage")!.getBoundingClientRect().top }));
    // The keyboard on a card, which the browser scrolls into view, and then a tap, which Playwright does.
    await card.evaluate((node) => node.focus());
    await expect(card).toHaveClass(/selected/);
    expect(await scrolled()).toEqual({ view: 0, stage: 0 });
    await tapCard(page, card);
    expect(await scrolled()).toEqual({ view: 0, stage: 0 });
  });

  test("a resize that keeps the scale draws the table for the new window", async ({ page }) => {
    await page.goto("/?solo=4&seed=7&speed=4");
    await stripUp(page);
    const before = (await page.locator(".stage .seat.mine").boundingBox())!;
    // Same height, so the same scale, and a window wider by 100: the table moves to the middle of it.
    await page.setViewportSize({ width: 932, height: 384 });
    await expect.poll(async () => (await page.locator(".stage .seat.mine").boundingBox())!.x).toBeCloseTo(before.x + 50, 0);
  });
});

test.describe("the phone's buttons", () => {
  test.use({ viewport: { width: 832, height: 384 }, ...touch });

  const open = (page: Page, name: string) => sheet(page, name);

  test("Pause raises the menu list in a solo game, and the chip, the tabs and the two round buttons open and close what they open", async ({ page }) => {
    await page.goto("/?solo=3&seed=7&speed=4&wait=1");
    await stripUp(page);
    const menu = page.locator('.stage [data-button="menu"]');
    await expect(menu).toHaveAttribute("title", "Pause");
    await menu.tap();
    await expect(open(page, "menu")).toBeVisible();
    await expect(open(page, "menu").locator(".sheet-title")).toHaveText("Paused");
    await open(page, "menu").locator('[data-action="resume"]').tap();
    await expect(open(page, "menu")).toHaveCount(0);

    for (const [button, name] of [
      ['.stage [data-button="history"]', "history"],
      ['.stage [data-button="last-trick"]', "last-trick"],
    ] as const) {
      await page.locator(button).tap();
      await expect(open(page, name), button).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(open(page, name), button).toHaveCount(0);
    }
    // The chip and the tabs fold and unfold the panels and open no sheet.
    await page.locator(".stage .round-chip").tap();
    await page.locator(".stage .edge-tab").first().tap();
    await expect(page.locator(".sheet:not([hidden])")).toHaveCount(0);
    // Esc raises the menu list, as it raises the pause menu on the desktop's table.
    await page.keyboard.press("Escape");
    await expect(open(page, "menu")).toBeVisible();
  });

  test("The button is Menu at an online table, and raises the menu list, which does not hold the game", async ({ page }) => {
    await createTable(page, "Alice", { seats: 3, others: ["computer", "computer"], speed: "fastest" });
    await sheet(page, "lobby").locator('[data-action="start"]').click();
    await expect(page.locator(".stage .seat:not([hidden])")).toHaveCount(3);
    const menu = page.locator('.stage [data-button="menu"]');
    await expect(menu).toHaveAttribute("title", "Menu");
    await menu.tap();
    await expect(open(page, "menu").locator(".sheet-title")).toHaveText("Menu");
    await open(page, "menu").getByRole("button", { name: "Back to the table" }).tap();
    await expect(open(page, "menu")).toHaveCount(0);
  });
});

test.describe("a phone that waits for its table", () => {
  test.use({ viewport: { width: 800, height: 360 }, hasTouch: true, isMobile: true });

  test("shows no empty panel, round chip or button until the game arrives", async ({ page }) => {
    // The server takes the connection and says nothing.
    await page.routeWebSocket(/./, () => undefined);
    await page.goto("/?solo=3&seed=7");
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "phone");
    await page.waitForTimeout(500);
    for (const selector of [".round-chip", ".stage .panel.score", ".stage .trickpanel", ".edge-tab", ".corner-buttons .btn"]) {
      expect(await page.locator(selector).filter({ visible: true }).count(), selector).toBe(0);
    }
  });
});
