import { expect, test, type Page } from "@playwright/test";

// The notice that opens a Forehead round, in both languages, on every table the web app draws: the desktop's laid out, the
// compact one and the whole one, the phone's, and an upright window. And the card pointed at, which a mouse shows larger over
// its player's picture and a finger always sees.

const READY = "body[data-ready]";
const LANGUAGES = ["en", "ro"] as const;
type Language = (typeof LANGUAGES)[number];

const TITLE: Record<Language, string> = { en: "Forehead round", ro: "Fruntea" };
const FIRST: Record<Language, string> = { en: "You see everyone's card but your own.", ro: "Vezi cartea fiecăruia, în afară de a ta." };
const FULL: Record<Language, string> = {
  en: "You see everyone's card but your own. Hover over a player, or their card on the table, to see it larger.",
  ro: "Vezi cartea fiecăruia, în afară de a ta. Ține mouse-ul pe un jucător sau pe cartea lui de pe masă ca s-o vezi mai mare.",
};

// A window, and whether it is a touch screen.
type Window = readonly [number, number, boolean];

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const overlap = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

async function open(page: Page, shot: string, language: Language, notice = true): Promise<void> {
  await page.goto(`/look.html?shot=${shot}&lang=${language}${notice ? "&notice=1" : ""}`);
  await page.waitForSelector(READY);
}

interface Found {
  box: Box;
  ok: Box;
  title: string;
  body: string;
  titleSize: number;
  bodySize: number;
  // What is cut: where a line of words is wider than its box.
  cut: string[];
  window: { w: number; h: number };
  felt: Box | null;
  // What the notice must leave bare, each with its name.
  bare: { name: string; box: Box }[];
}

// The notice as it is drawn, and what it stands among.
function measure(page: Page): Promise<Found> {
  return page.evaluate(() => {
    const notice = document.querySelector<HTMLElement>(".forehead-notice:not([hidden])")!;
    const rect = (node: Element): Box => {
      const at = node.getBoundingClientRect();
      return { x: at.x, y: at.y, w: at.width, h: at.height };
    };
    const shown = (node: Element) => node.getClientRects().length > 0 && node.closest("[hidden]") === null;
    const parts = ["title", "body", "ok"].map((name) => notice.querySelector<HTMLElement>(`.notice-${name}`)!);
    const cut = [notice, ...parts].filter((node) => node.scrollWidth > node.clientWidth + 0.5 || node.scrollHeight > node.clientHeight + 0.5).map((node) => node.className);
    const bare: Found["bare"] = [];
    const add = (name: string, selector: string) =>
      Array.from(document.querySelectorAll(selector))
        .filter((node) => shown(node) && !notice.contains(node))
        .forEach((node, index) => bare.push({ name: `${name} ${index}`, box: rect(node) }));
    add("plate", ".seat");
    add("held card", ".seat .held-face .face");
    add("button", ".corner-buttons .btn");
    add("chip", ".round-chip");
    add("tab", ".edge > .edge-tab, .columns-tab");
    add("control", ".phone-control");
    const felt = document.querySelector(".felt");
    return {
      box: rect(notice),
      ok: rect(parts[2]),
      title: parts[0].textContent ?? "",
      body: parts[1].textContent ?? "",
      titleSize: parseFloat(getComputedStyle(parts[0]).fontSize),
      bodySize: parseFloat(getComputedStyle(parts[1]).fontSize),
      cut,
      window: { w: window.innerWidth, h: window.innerHeight },
      felt: felt === null ? null : rect(felt),
      bare,
    };
  });
}

// The notice's four corners lie on the felt, as the desktop narrows it until they do.
function cornersOnFelt(found: Found): number {
  const felt = found.felt!;
  const [cx, cy] = [felt.x + felt.w / 2, felt.y + felt.h / 2];
  const far = Math.hypot(found.box.w / 2, found.box.h / 2);
  expect(Math.abs(found.box.x + found.box.w / 2 - cx), "centred across").toBeLessThanOrEqual(1.5);
  expect(Math.abs(found.box.y + found.box.h / 2 - cy), "centred down").toBeLessThanOrEqual(1.5);
  return far - felt.w / 2;
}

// The tables a mouse is given: the desktop's laid out, just under it, and the compact one.
const MOUSE: readonly Window[] = [
  [1920, 1080, false],
  [1366, 686, false],
  [1280, 752, false],
  [1024, 640, false],
];

for (const [width, height, touch] of MOUSE) {
  test.describe(`the Forehead notice in a window of ${width} by ${height} under a mouse`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    for (const language of LANGUAGES) {
      test(`stands on the felt with the desktop's words, in ${language}`, async ({ page }) => {
        await open(page, "table-forehead-open", language);
        const found = await measure(page);
        expect(found.title).toBe(TITLE[language]);
        expect(found.body).toBe(FULL[language]);
        expect(found.cut).toEqual([]);
        // Its corners are on the felt, and it is no smaller than the least size of its words.
        expect(cornersOnFelt(found)).toBeLessThanOrEqual(0.5);
        expect(found.titleSize).toBeGreaterThanOrEqual(17);
        expect(found.bodySize).toBeGreaterThanOrEqual(14);
        // It is over no player's panel.
        for (const other of found.bare.filter((each) => each.name.startsWith("plate"))) {
          expect(overlap(found.box, other.box), other.name).toBe(false);
        }
        expect(found.ok.h).toBeGreaterThan(20);
      });
    }
  });
}

// The notice is as wide as the bid strip it stands in the place of, and narrower where its corners would be off the felt.
for (const [width, height] of [
  [1920, 1080],
  [1366, 686],
  [1024, 640],
] as const) {
  test(`the Forehead notice is no wider than the bid strip, in a window of ${width} by ${height}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    // The strip as wide as it is for nine bids.
    await open(page, "table-bidding-8", "en", false);
    const strip = await page.locator(".bidstrip:not([hidden])").boundingBox();
    await page.evaluate(() => (window as unknown as { look: { notice(up: boolean): Promise<void> } }).look.notice(true));
    await expect(page.locator(".bidstrip:not([hidden])")).toHaveCount(0);
    const found = await measure(page);
    expect(found.box.w).toBeLessThanOrEqual(strip!.width + 1);
    expect(found.box.w).toBeGreaterThan(strip!.width / 2);
    expect(cornersOnFelt(found)).toBeLessThanOrEqual(0.5);
    await context.close();
  });
}

// Tablets, held either way, and phones held upright: a finger, and the first sentence only.
const TOUCH: readonly Window[] = [
  [1366, 1024, true],
  [1180, 746, true],
  [1133, 660, true],
  [960, 600, true],
  [820, 1180, true],
  [768, 1024, true],
  [390, 844, true],
];

for (const [width, height] of TOUCH) {
  test.describe(`the Forehead notice in a window of ${width} by ${height} under a finger`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    for (const language of LANGUAGES) {
      test(`has its first sentence and an OK a finger can press, in ${language}`, async ({ page }) => {
        await open(page, "table-forehead-open", language);
        const found = await measure(page);
        expect(found.title).toBe(TITLE[language]);
        expect(found.body).toBe(FIRST[language]);
        expect(found.cut).toEqual([]);
        expect(found.ok.w).toBeGreaterThanOrEqual(44 - 0.5);
        expect(found.ok.h).toBeGreaterThanOrEqual(44 - 0.5);
        expect(found.bodySize).toBeGreaterThanOrEqual(14);
        // It lies inside the window, clear of the hint to turn the device, and of every player's panel.
        expect(found.box.x).toBeGreaterThanOrEqual(0);
        expect(found.box.y).toBeGreaterThanOrEqual(0);
        expect(found.box.x + found.box.w).toBeLessThanOrEqual(found.window.w);
        expect(found.box.y + found.box.h).toBeLessThanOrEqual(found.window.h);
        const hint = await page.evaluate(() => {
          const node = document.querySelector(".rotate-hint:not([hidden]), .tablet-hint:not([hidden])");
          if (node === null) {
            return null;
          }
          const at = node.getBoundingClientRect();
          return { x: at.x, y: at.y, w: at.width, h: at.height };
        });
        if (hint !== null) {
          expect(overlap(found.box, hint), "the hint to turn the device").toBe(false);
        }
        // The table of an upright phone is drawn at a third of its size and the notice is not, so it covers all of the felt and
        // touches the plates round it.
        for (const other of found.bare.filter((each) => width > 700 && each.name.startsWith("plate"))) {
          expect(overlap(found.box, other.box), other.name).toBe(false);
        }
        // Where the felt is on show, its corners are on it.
        if (width > 700) {
          expect(cornersOnFelt(found)).toBeLessThanOrEqual(0.5);
        }
      });
    }
  });
}

// The phone's table, drawn for 640 by 360 and scaled whole: the notice stands among the plates, the cards held up and the
// buttons, over none of them, at every size and for every number of players.
const PHONES: readonly Window[] = [
  [832, 384, true],
  [754, 247, true],
  [740, 360, true],
  [667, 375, true],
  [640, 360, true],
  [940, 599, true],
];
const TABLES = [
  ["table-forehead-3", 3],
  ["table-forehead-open", 4],
  ["table-forehead-5", 5],
  ["table-forehead-6", 6],
] as const;

for (const [width, height] of PHONES) {
  test.describe(`the Forehead notice on the phone's table of ${width} by ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    for (const language of LANGUAGES) {
      for (const [shot, players] of TABLES) {
        test(`stands clear of everything, with ${players} players in ${language}`, async ({ page }) => {
          await open(page, shot, language);
          await expect(page.locator(".stage")).toBeVisible();
          const found = await measure(page);
          expect(found.title).toBe(TITLE[language]);
          expect(found.body).toBe(FIRST[language]);
          expect(found.cut).toEqual([]);
          expect(found.bodySize).toBeGreaterThanOrEqual(14);
          // OK is 44 pixels each way as the screen has them.
          expect(found.ok.w).toBeGreaterThanOrEqual(44 - 0.5);
          expect(found.ok.h).toBeGreaterThanOrEqual(44 - 0.5);
          expect(found.box.x).toBeGreaterThanOrEqual(0);
          expect(found.box.y).toBeGreaterThanOrEqual(0);
          expect(found.box.x + found.box.w).toBeLessThanOrEqual(found.window.w + 0.5);
          expect(found.box.y + found.box.h).toBeLessThanOrEqual(found.window.h + 0.5);
          expect(found.bare.filter((each) => each.name.startsWith("plate"))).toHaveLength(players);
          for (const other of found.bare) {
            expect(overlap(found.box, other.box), `over ${other.name}`).toBe(false);
          }
        });
      }
    }
  });
}

// What is held up in front of a player's picture: how large it is, and whether it is shown.
interface Held {
  shown: boolean;
  card: Box;
  portrait: Box;
  // Whether a screen reader is kept from the card: the rack beside the panel is the one it hears.
  silent: boolean;
}

function heldOf(page: Page, seat: number): Promise<Held> {
  return page.evaluate((index) => {
    const node = document.querySelector(`.seat[data-seat="${index}"]`)!;
    const face = node.querySelector(".held-face .face");
    const rect = (target: Element | null): Box => {
      const at = target === null ? new DOMRect() : target.getBoundingClientRect();
      return { x: at.x, y: at.y, w: at.width, h: at.height };
    };
    return {
      shown: face !== null && face.getClientRects().length > 0,
      card: rect(face),
      portrait: rect(node.querySelector(".portrait")),
      silent: node.querySelector(".held-face")?.getAttribute("aria-hidden") === "true",
    };
  }, seat);
}

const centreOf = (box: Box) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });

// A card held up over a portrait is 1.08 times the portrait's height, which a card of whole units comes within a hundredth of,
// and centred on it.
function expectOverPortrait(held: Held, where: string): void {
  expect(held.shown, `${where}: shown`).toBe(true);
  expect(held.silent, `${where}: a screen reader hears the rack's card, not this`).toBe(true);
  expect(held.card.h / held.portrait.h, `${where}: its height against the portrait's`).toBeGreaterThan(1.07);
  expect(held.card.h / held.portrait.h, `${where}: its height against the portrait's`).toBeLessThan(1.09);
  expect(Math.abs(centreOf(held.card).x - centreOf(held.portrait).x), `${where}: centred across`).toBeLessThanOrEqual(1);
  expect(Math.abs(centreOf(held.card).y - centreOf(held.portrait).y), `${where}: centred down`).toBeLessThanOrEqual(1);
}

for (const [width, height] of [
  [1920, 1080],
  [1366, 686],
  [1024, 640],
] as const) {
  test.describe(`the card pointed at in a window of ${width} by ${height} under a mouse`, () => {
    test.use({ viewport: { width, height } });

    test("is shown larger over a player's picture while the player is hovered over, and for no one else", async ({ page }) => {
      await open(page, "table-forehead-open", "en");
      for (const seat of [1, 2, 3]) {
        expect((await heldOf(page, seat)).shown, `seat ${seat} before`).toBe(false);
      }
      await page.locator('.seat[data-seat="2"]').hover();
      expectOverPortrait(await heldOf(page, 2), "the panel hovered");
      expect((await heldOf(page, 1)).shown).toBe(false);
      expect((await heldOf(page, 3)).shown).toBe(false);
      expect((await heldOf(page, 0)).shown, "your own panel holds none").toBe(false);
      await page.mouse.move(2, height - 2);
      expect((await heldOf(page, 2)).shown, "after the mouse leaves").toBe(false);
    });

    test("is shown as well while their card in the rack is hovered over", async ({ page }) => {
      await open(page, "table-forehead-open", "en");
      await page.locator(".rack:has(+ .seat[data-seat='3']) .rack-card.face").hover();
      expectOverPortrait(await heldOf(page, 3), "the rack's card hovered");
      expect((await heldOf(page, 1)).shown).toBe(false);
    });
  });
}

for (const [width, height] of [
  [1180, 746],
  [960, 600],
] as const) {
  test.describe(`the card pointed at in a window of ${width} by ${height} under a finger`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test("is always shown larger over each of the others' pictures, and not over yours", async ({ page }) => {
      await open(page, "table-forehead-open", "en", false);
      for (const seat of [1, 2, 3]) {
        expectOverPortrait(await heldOf(page, seat), `seat ${seat}`);
      }
      expect((await heldOf(page, 0)).shown).toBe(false);
    });
  });
}

// The hand you see in any other round is your own: it lies in front of you, and is held up over no picture, a hand of one card
// either. On every table, under a finger, and under a mouse on the panel it points at.
const OTHER_ROUNDS = ["table-trick-4", "table-trick-6", "hand-8-cards", "hand-4-cards", "hand-1-card", "table-bidding-8"];

const heldUp = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll(".seat:not([hidden])"))
      .filter((seat) => Array.from(seat.querySelectorAll(".held-face")).some((face) => face.getClientRects().length > 0) || seat.classList.contains("holding"))
      .map((seat) => `seat ${(seat as HTMLElement).dataset.seat}`),
  );

for (const [width, height, touch] of [[832, 384, true], [667, 375, true], [960, 600, true], [1024, 768, true], [1180, 746, true], [1366, 1024, true], [390, 844, true], [1024, 640, false], [1366, 686, false], [1920, 1080, false]] as const) {
  test.describe(`a round that is no Forehead round in a window of ${width} by ${height} under a ${touch ? "finger" : "mouse"}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    test("has no card held up over a picture", async ({ page }) => {
      for (const shot of OTHER_ROUNDS) {
        await open(page, shot, "en", false);
        expect(await heldUp(page), shot).toEqual([]);
        // Near both ends of each panel, since your hand may lie over the middle of yours.
        for (const seat of touch ? [] : await page.locator(".seat:not([hidden])").all()) {
          const box = (await seat.boundingBox())!;
          for (const across of [4, box.width - 4]) {
            await page.mouse.move(box.x + across, box.y + box.height - 4);
            expect(await heldUp(page), `${shot}, pointed at`).toEqual([]);
          }
        }
      }
    });
  });
}

// The panels are placed again, in another look, when a window is resized: each holds its card as it is drawn there.
for (const [shot, others] of [
  ["table-forehead-open", [1, 2, 3]],
  ["table-forehead-6", [1, 2, 3, 4, 5]],
] as const) {
  test.describe(`the card pointed at after a window is resized, with ${shot}`, () => {
    const windows = [[1920, 1080], [1024, 640], [1366, 686], [960, 600], [1180, 746]] as const;

    test.describe("under a finger", () => {
      test.use({ viewport: { width: 1366, height: 686 }, hasTouch: true, isMobile: true });

      test("is over each of the others' pictures, at the size and place of the look it has now", async ({ page }) => {
        await open(page, shot, "en", false);
        for (const [width, height] of windows) {
          await page.setViewportSize({ width, height });
          await page.waitForTimeout(500);
          for (const seat of others) {
            expectOverPortrait(await heldOf(page, seat), `${width} by ${height}, seat ${seat}`);
          }
        }
      });
    });

    test.describe("under a mouse", () => {
      test.use({ viewport: { width: 1366, height: 686 } });

      test("is shown over the picture hovered, and for no one else", async ({ page }) => {
        await open(page, shot, "en", false);
        for (const [width, height] of windows) {
          await page.setViewportSize({ width, height });
          await page.waitForTimeout(500);
          await page.locator('.seat[data-seat="2"]').hover();
          expectOverPortrait(await heldOf(page, 2), `${width} by ${height}`);
          await page.mouse.move(2, height - 2);
        }
      });
    });
  });
}

test.describe("the card pointed at on the phone's table", () => {
  test.use({ viewport: { width: 832, height: 384 }, hasTouch: true, isMobile: true });

  test("is always shown over each plate's picture, as before", async ({ page }) => {
    await open(page, "table-forehead-open", "en", false);
    for (const seat of [1, 2, 3]) {
      const held = await heldOf(page, seat);
      expect(held.shown, `seat ${seat}`).toBe(true);
      // The plates have no rack beside them, so the card they hold is the one a screen reader hears.
      expect(held.silent, `seat ${seat}: heard`).toBe(false);
    }
    expect((await heldOf(page, 0)).shown).toBe(false);
  });
});
