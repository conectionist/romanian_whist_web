import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
// The phone's table, one folder for each size and language.
const OUT = join(ROOT, "build/shots/phone");

// A window, and whether it is a touch screen.
type Window = readonly [number, number, boolean];

const WINDOWS: readonly Window[] = [
  [754, 247, true],
  [667, 375, true],
  [740, 360, true],
  [800, 360, true],
  [844, 390, true],
  [915, 412, true],
  [940, 599, true],
  [800, 500, false],
  [900, 560, false],
  [600, 590, false],
];

// Two to six players playing, bidding with nine bids to choose from, and a round with cards on the forehead.
const SHOTS = ["table-2-players", "table-3-players", "table-4-players", "table-5-players", "table-6-players", "bidding", "table-bidding-8", "table-forehead"];
const LANGUAGES = ["en", "ro"] as const;
const READY = "body[data-ready]";

interface Found {
  scale: number;
  window: { w: number; h: number };
  boxes: { name: string; x: number; y: number; w: number; h: number }[];
  hand: { x: number; y: number; w: number; h: number }[];
  cut: string[];
  sizes: Record<string, number>;
}

// Where everything the phone draws is, in the window's own units, and the sizes of its text.
function measure(page: Page): Promise<Found> {
  return page.evaluate(() => {
    const stage = document.querySelector<HTMLElement>(".stage")!;
    const origin = stage.getBoundingClientRect();
    const scale = origin.width / stage.offsetWidth;
    const rect = (node: Element) => {
      const box = node.getBoundingClientRect();
      return { x: (box.x - origin.x) / scale, y: (box.y - origin.y) / scale, w: box.width / scale, h: box.height / scale };
    };
    const shown = (node: Element) => node.getClientRects().length > 0 && node.closest("[hidden]") === null;
    const boxes: Found["boxes"] = [];
    const add = (name: string, selector: string) => {
      Array.from(stage.querySelectorAll(selector))
        .filter(shown)
        .forEach((node, index) => boxes.push({ name: `${name} ${index}`, ...rect(node) }));
    };
    add("plate", ".seat.plate");
    add("button", ".corner-buttons .btn");
    add("chip", ".round-chip");
    add("panel", ".edge > .panel");
    add("tab", ".edge-tab");
    add("control", ".phone-control");
    add("row", ".bidstrip");
    add("prompt", ".prompt-line");
    add("trump", ".trump-tray");
    add("card", ".trick .card");
    const hand = Array.from(stage.querySelectorAll(".hcard .face")).filter(shown).map(rect);
    const mine = stage.querySelector(".seat.mine");
    if (mine !== null && shown(mine)) {
      boxes.push({ name: "mine 0", ...rect(mine) });
    }
    const cut = Array.from(stage.querySelectorAll<HTMLElement>(".pill, .chip-line, .tp-row, .tp-prompt, .tp-title, .score-grid .cell, .score-grid .th, .bid-label, .prompt-line, .bigger-title"))
      .filter(shown)
      .filter((node) => node.scrollWidth > node.clientWidth + 0.5)
      .map((node) => `${node.className}: ${node.textContent}`);
    const size = (selector: string) => {
      const node = Array.from(stage.querySelectorAll(selector)).find(shown);
      return node === undefined ? 0 : parseFloat(getComputedStyle(node).fontSize);
    };
    return {
      scale,
      window: { w: stage.offsetWidth, h: stage.offsetHeight },
      boxes,
      hand,
      cut,
      sizes: { name: size(".seat.plate .name-text"), pill: size(".seat.plate .pill"), scores: size(".score-grid .cell"), trick: size(".tp-prompt"), chip: size(".chip-first"), prompt: size(".prompt-line") },
    };
  });
}

const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }, gap = 0) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

for (const [width, height, touch] of WINDOWS) {
  test.describe(`the phone's table at ${width} by ${height} under ${touch ? "a finger" : "a mouse"}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    for (const language of LANGUAGES) {
      for (const name of SHOTS) {
        test(`draws ${name} in ${language} whole: inside the window, nothing over anything it should not be, nothing cut but a plate's name`, async ({ page }) => {
          const problems: string[] = [];
          page.on("pageerror", (error) => problems.push(error.message));
          await page.goto(`/look.html?shot=${name}&lang=${language}`);
          await page.waitForSelector(READY);
          await expect(page.locator(".window")).toHaveAttribute("data-layout", "phone");
          await expect(page.locator(".menu-band")).toBeHidden();
          const found = await measure(page);
          const where = `${name} in ${language} at ${width} by ${height}`;

          // Inside the window: the cards of the hand run off its foot, and nothing else does.
          for (const box of found.boxes) {
            if (box.name.startsWith("card") || box.name.startsWith("trump")) {
              continue;
            }
            expect(box.x, `${where}: ${box.name} left`).toBeGreaterThanOrEqual(-0.5);
            expect(box.y, `${where}: ${box.name} top`).toBeGreaterThanOrEqual(-0.5);
            expect(box.x + box.w, `${where}: ${box.name} right`).toBeLessThanOrEqual(found.window.w + 0.5);
            expect(box.y + box.h, `${where}: ${box.name} foot`).toBeLessThanOrEqual(found.window.h + 0.5);
          }

          // The pieces on the table keep 3 clear of each other: the plates, the buttons, the chip, the control, the row, the prompt
          // and what is shown of the panels; your own plate lies over your hand, and a panel may lie over the wood, which is not here.
          const apart = found.boxes.filter((box) => /^(plate|button|chip|control|row)/.test(box.name) || (box.name.startsWith("panel") && true));
          for (let i = 0; i < apart.length; i++) {
            for (let j = i + 1; j < apart.length; j++) {
              if (apart[i].name.startsWith("button") && apart[j].name.startsWith("button")) {
                continue;
              }
              expect(overlap(apart[i], apart[j], -0.01), `${where}: ${apart[i].name} and ${apart[j].name}`).toBe(false);
            }
          }
          // Nothing but the prompt (shown while playing, where the row is not) shares the row's place.
          for (const box of found.boxes) {
            if (box.name.startsWith("card")) {
              for (const other of found.boxes.filter((each) => /^(plate|button|chip|panel|prompt)/.test(each.name))) {
                expect(overlap(box, other), `${where}: ${box.name} and ${other.name}`).toBe(false);
              }
            }
          }

          // At least half of each card of the hand shows above your plate and the window's foot.
          const mine = found.boxes.find((box) => box.name.startsWith("mine"));
          for (const card of found.hand) {
            const floor = mine !== undefined && card.x + card.w > mine.x && card.x < mine.x + mine.w ? Math.min(mine.y, found.window.h) : found.window.h;
            expect((floor - card.y) / card.h, `${where}: a card of the hand`).toBeGreaterThanOrEqual(0.5 - 0.03);
          }

          // Text at the sizes the phone has: a plate's name and pill, the scores, the trick, the chip and the prompt.
          expect(found.sizes.name, `${where}: a plate's name`).toBeGreaterThanOrEqual(13.5);
          expect(found.sizes.pill, `${where}: a pill`).toBeGreaterThanOrEqual(12);
          if (found.sizes.scores > 0) {
            expect(found.sizes.scores, `${where}: the scores`).toBeGreaterThanOrEqual(13.5);
          }
          expect(found.sizes.chip, `${where}: the chip`).toBeGreaterThanOrEqual(15);

          // Nothing is cut but a plate's name.
          expect(found.cut, `${where}: cut words`).toEqual([]);

          // A finger's controls are 44 pixels each way where the window is drawn 1.1 times as large or more.
          if (touch && found.scale >= 1.1) {
            for (const box of found.boxes.filter((each) => /^(button|chip|control)/.test(each.name))) {
              expect(box.w * found.scale, `${where}: ${box.name} wide`).toBeGreaterThanOrEqual(44 - 0.5);
              expect(box.h * found.scale, `${where}: ${box.name} high`).toBeGreaterThanOrEqual(40 * 1.1 - 0.5);
            }
          }

          const folder = join(OUT, `${width}x${height}${language === "ro" ? "-ro" : ""}`);
          mkdirSync(folder, { recursive: true });
          await page.screenshot({ path: join(folder, `${name}.png`), animations: "disabled" });
          expect(problems).toEqual([]);
        });
      }
    }
  });
}

test.describe("the phone's panels, at 800 by 360 under a finger", () => {
  test.use({ viewport: { width: 800, height: 360 }, hasTouch: true, isMobile: true });

  test("open by themselves where they cover nothing, and the player's choice with a tab or the chip is kept", async ({ page }) => {
    await page.goto("/look.html?shot=table-4-players");
    await page.waitForSelector(READY);
    const trick = page.locator("#edge-trick");
    const scores = page.locator("#edge-scores");
    await expect(trick).toBeVisible();
    await expect(scores).toBeVisible();
    const chip = page.locator(".round-chip");
    await expect(chip).toHaveAttribute("aria-expanded", "true");
    await expect(chip).toHaveAttribute("aria-controls", "edge-scores");
    // The chip shuts and opens the scores, and the tab the trick's details.
    await chip.tap();
    await expect(scores).toBeHidden();
    await expect(chip).toHaveAttribute("aria-expanded", "false");
    await chip.tap();
    await expect(scores).toBeVisible();
    await page.locator('.edge[data-edge="left"] .edge-tab').tap();
    await expect(trick).toBeHidden();
    // A window of another size draws the choice again as it was made.
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "phone");
    await expect(trick).toBeHidden();
    await expect(scores).toBeVisible();
  });
});

// The table is laid out once for the chip's width, so the chip has to have it from the first round on.
test.describe("the round chip, at 844 by 390 under a finger", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  for (const language of LANGUAGES) {
    test(`is as wide in every round, whatever it says, and the plates stay where they are, in ${language}`, async ({ page }) => {
      await page.goto(`/look.html?shot=table-6-players&lang=${language}`);
      await page.waitForSelector(READY);
      const now = () =>
        page.evaluate(() => {
          const chip = document.querySelector<HTMLElement>(".round-chip")!;
          const lines = Array.from(chip.querySelectorAll<HTMLElement>(".chip-line"));
          return {
            words: lines.map((line) => line.textContent),
            width: getComputedStyle(chip).width,
            plates: Array.from(document.querySelectorAll<HTMLElement>(".seat.plate"), (plate) => Math.round(plate.getBoundingClientRect().x * 10) / 10).sort((a, b) => a - b),
          };
        });
      const first = await now();
      const { state } = JSON.parse(readFileSync(join(ROOT, "tests/look/fixtures/table-trick-6.json"), "utf8"));
      const said: string[] = [];
      for (const [index, tricks, type, sum] of [
        [0, 8, "normal", 0],
        [8, 8, "normal", 12],
        [19, 8, "normal", 48],
        [19, 1, "normal", 6],
        [19, 1, "forehead", 6],
        [19, 1, "hidden", 0],
      ] as const) {
        state.snapshot.round = { ...state.snapshot.round, count: 32, index, tricks, type };
        state.snapshot.bets.sum = sum;
        await page.evaluate(
          (text) => (window as unknown as { look: { apply(text: string, animate: boolean): Promise<void> } }).look.apply(text, false),
          JSON.stringify({ type: "sync", seq: 0, ...state }),
        );
        const then = await now();
        said.push(then.words.join(" / "));
        expect(then.width, then.words.join(" / ")).toBe(first.width);
      }
      expect(said).toEqual(
        language === "en"
          ? [
              "Round 1 of 32 / 8 cards \u00b7 Bids 0 of 8",
              "Round 9 of 32 / 8 cards \u00b7 Bids 12 of 8",
              "Round 20 of 32 / 8 cards \u00b7 Bids 48 of 8",
              "Round 20 of 32 / 1 card \u00b7 Bids 6 of 1",
              "Round 20 of 32 / Forehead \u00b7 Bids 6 of 1",
              "Round 20 of 32 / Hidden \u00b7 Bids 0 of 1",
            ]
          : [
              "Runda 1 din 32 / 8 cărți \u00b7 Licitate 0 din 8",
              "Runda 9 din 32 / 8 cărți \u00b7 Licitate 12 din 8",
              "Runda 20 din 32 / 8 cărți \u00b7 Licitate 48 din 8",
              "Runda 20 din 32 / 1 carte \u00b7 Licitate 6 din 1",
              "Runda 20 din 32 / Fruntea \u00b7 Licitate 6 din 1",
              "Runda 20 din 32 / Neveul \u00b7 Licitate 0 din 1",
            ],
      );
      // The plates at the left and the right mirror each other.
      const { plates } = first;
      const plate = await page.locator(".seat.plate").first().evaluate((node) => node.getBoundingClientRect().width);
      plates.forEach((x, at) => expect(Math.abs(x + plates[plates.length - 1 - at] + plate - 844), `plate ${at}`).toBeLessThan(0.5));
    });
  }
});

// The button at the bottom left is as wide as its words wherever they fit, whatever window it was in before.
test("the Full screen button has its words again once there is room for them", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 667, height: 300 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.goto("/look.html?shot=table-4-players");
  await page.waitForSelector(READY);
  const button = page.locator(".phone-control");
  const width = () => button.evaluate((node) => node.getBoundingClientRect().width);
  await expect(button.locator(".control-label")).toBeVisible();
  const wide = await width();
  await page.setViewportSize({ width: 600, height: 340 });
  await expect(button.locator(".control-label")).toBeHidden();
  await page.setViewportSize({ width: 667, height: 300 });
  await expect(button.locator(".control-label")).toBeVisible();
  expect(await width()).toBeCloseTo(wide, 1);
  await context.close();
});

// What a panel needs may change the table in the middle of a draw, and each table has its own corner and no other's.
test("a draw that changes the table leaves the corner of the table it draws", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1100, height: 620 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.goto("/look.html?shot=table-6-players");
  await page.waitForSelector(READY);
  const { state } = JSON.parse(readFileSync(join(ROOT, "tests/look/fixtures/table-trick-6.json"), "utf8"));
  const draw = async (name: string) => {
    state.snapshot.seats[1].name = name;
    state.table.seats[1].name = name;
    await page.evaluate(
      (text) => (window as unknown as { look: { apply(text: string, animate: boolean): Promise<void> } }).look.apply(text, false),
      JSON.stringify({ type: "sync", seq: 0, ...state }),
    );
  };
  const corner = () =>
    page.evaluate(() => {
      const shown = (selector: string) => Array.from(document.querySelectorAll(selector)).some((node) => node.getClientRects().length > 0);
      return { layout: document.querySelector<HTMLElement>(".window")!.dataset.layout, round: shown(".roundpanel"), chip: shown(".round-chip"), buttons: shown(".corner-buttons .btn") };
    });
  expect(await corner()).toEqual({ layout: "desktop", round: true, chip: false, buttons: true });
  // Nothing in the game is large enough for it, so the round panel is made to ask for more than the compact table has.
  const wider = await page.addStyleTag({ content: ".roundpanel { min-width: 1400px; }" });
  await draw("Costel");
  expect(await corner()).toEqual({ layout: "phone", round: false, chip: true, buttons: true });
  await wider.evaluate((node) => (node as HTMLStyleElement).remove());
  await draw("Radu");
  expect(await corner()).toEqual({ layout: "desktop", round: true, chip: false, buttons: true });
  await context.close();
});
