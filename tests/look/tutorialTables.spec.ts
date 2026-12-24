import { expect, test, type Page } from "@playwright/test";
import { around, folding, holds, overlap, reach, see, selectorOf, settle, shown, type Box, type Seen } from "./tutorialSee";

// The lesson drawn on the tables that are not the computer's laid one, in both languages: the compact table, the phone's, and the
// whole table in a window held upright. Each test plays the lesson through once and looks at every step as it comes: the bubble
// stays inside the window and off what the step lights and off the controls the lesson keeps usable, its type is readable or it
// scrolls with its foot in view, something is lit where the step names it, and each seat's open cards are in view and clear of
// the panels.

interface Case {
  name: string;
  width: number;
  height: number;
  touch: boolean;
  form: "laid" | "compact" | "phone" | "whole";
  // How much of any one lit place the bubble may cover: a sliver where the window has room beside what is lit, and no limit
  // where the window is so short or so narrow that the least bubble, which is 330 wide and has its foot in one row, covers
  // whole panels or cards wherever it stands.
  most: number;
}

const CASES: Case[] = [
  { name: "a mouse in a window just under the laid table's own", width: 1162, height: 584, touch: false, form: "laid", most: 0.05 },
  { name: "a tablet under a finger", width: 1024, height: 700, touch: true, form: "compact", most: 0.05 },
  { name: "a large tablet under a finger", width: 1180, height: 746, touch: true, form: "compact", most: 0.05 },
  { name: "a small window with a mouse", width: 1000, height: 650, touch: false, form: "compact", most: 0.05 },
  { name: "a wide phone", width: 832, height: 384, touch: true, form: "phone", most: 1 },
  { name: "the smallest phone window", width: 754, height: 247, touch: true, form: "phone", most: 1 },
  { name: "a phone", width: 740, height: 360, touch: true, form: "phone", most: 1 },
  { name: "the narrowest phone", width: 640, height: 360, touch: true, form: "phone", most: 1 },
  { name: "a tablet held upright", width: 820, height: 1180, touch: true, form: "whole", most: 0.05 },
  { name: "a phone held upright", width: 390, height: 844, touch: true, form: "whole", most: 1 },
];

const LANGUAGES = ["en", "ro"] as const;

// What the fold button and the tab say, as a screen reader hears it and as the tab shows the count.
const WORDS = {
  en: { fold: "Fold the bubble away", tab: (step: number, count: number) => `Open the bubble again, step ${step} of ${count}`, count: (step: number, count: number) => `Step ${step} of ${count}` },
  ro: { fold: "Strânge caseta", tab: (step: number, count: number) => `Deschide din nou caseta, pasul ${step} din ${count}`, count: (step: number, count: number) => `Pasul ${step} din ${count}` },
} as const;

// A bubble that covers more than this share of a lit place has a button to fold it away.
const FOLD_SHARE = 0.05;
// How near that share a measure counts as on it: the web app measures a bubble in whole pixels, and this reads it as the browser draws it.
const NEAR = 0.004;

async function open(page: Page, language: string, form: Case["form"]): Promise<void> {
  await page.goto(`/look.html?lesson=1&lang=${language}`);
  await page.waitForSelector("body[data-ready]");
  if (form === "phone") {
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "phone");
  } else {
    await expect(page.locator(".window")).toHaveAttribute("data-layout", "desktop");
    if (form === "compact" || form === "laid") {
      await expect(page.locator(".view")).toHaveAttribute("data-fit", form);
    } else {
      await expect(page.locator(".rotate-hint:visible, .tablet-hint:visible")).toHaveCount(1);
    }
  }
}

const within = (box: Box, window: { w: number; h: number }) => box.x >= -0.5 && box.y >= -0.5 && box.r <= window.w + 0.5 && box.b <= window.h + 0.5;

// How much of `box` the bubble lies over, as a share of its area.
function coverage(bubble: Box, box: Box): number {
  const across = Math.max(0, Math.min(bubble.r, box.r) - Math.max(bubble.x, box.x));
  const down = Math.max(0, Math.min(bubble.b, box.b) - Math.max(bubble.y, box.y));
  return (across * down) / Math.max(1, (box.r - box.x) * (box.b - box.y));
}


// The fold button is there exactly when the bubble covers more than a twentieth of a lit place, never on the tables where the bubble
// stands beside what is lit. Where it is, it folds the bubble to a tab that is inside the window and covers neither what is lit nor
// a control the lesson keeps usable, which opens the bubble again where it was, and a step that comes after a fold is open.
async function checkFold(page: Page, where: string, seen: Seen, kept: Box[], language: (typeof LANGUAGES)[number], touch: boolean, never: boolean): Promise<void> {
  const { bubble } = seen;
  const worst = Math.max(0, ...seen.places.map((place) => coverage(bubble, place)));
  if (Math.abs(worst - FOLD_SHARE) > NEAR) {
    expect.soft(seen.fold !== null, `${where}: the fold button, with the bubble over ${worst.toFixed(3)} of a lit place`).toBe(worst > FOLD_SHARE);
  }
  if (never) {
    expect.soft(seen.fold, `${where}: no fold button on this table`).toBeNull();
  }
  expect.soft(seen.folded, `${where}: the step starts open`).toBe(false);
  if (seen.fold === null) {
    return;
  }

  const words = WORDS[language];
  expect.soft(seen.fold.label, `${where}: the fold button's name`).toBe(words.fold);
  expect.soft(seen.fold.expanded, `${where}: the fold button says the bubble is open`).toBe("true");
  expect.soft(seen.fold.controlled, `${where}: the fold button names what it folds`).toBe(true);
  expect.soft(within(seen.fold.box, seen.window), `${where}: the fold button inside the window`).toBe(true);
  expect.soft(seen.fold.box.x >= bubble.x - 0.5 && seen.fold.box.r <= bubble.r + 0.5 && seen.fold.box.y >= bubble.y - 0.5 && seen.fold.box.b <= bubble.b + 0.5, `${where}: the fold button inside the bubble`).toBe(true);
  expect.soft(seen.fold.box.r - bubble.x > (bubble.r - bubble.x) / 2, `${where}: the fold button in the bubble's right half`).toBe(true);
  expect.soft(overlap(seen.fold.box, seen.titleWords), `${where}: the title ${JSON.stringify(seen.titleWords)} over the fold button ${JSON.stringify(seen.fold.box)}`).toBe(false);
  for (const control of [seen.foot.leave, seen.foot.count, seen.foot.next]) {
    if (control !== null) {
      expect.soft(overlap(seen.fold.box, control), `${where}: the fold button over the foot`).toBe(false);
    }
  }

  const press = (selector: string) => (touch ? page.locator(selector).tap() : page.locator(selector).click());
  const before = await folding(page);
  for (const open of [true, false]) {
    await press(".coach-fold");
    await settle(page);
    const folded = await folding(page);
    expect.soft(folded.folded, `${where}: folded`).toBe(true);
    expect.soft(folded.words, `${where}: no words show while it is folded`).toBe(false);
    expect.soft(folded.active, `${where}: the keyboard on the tab`).toBe("tab");
    expect.soft(folded.drawn, `${where}: the dim, its holes and the rings are as they were`).toBe(before.drawn);
    expect.soft(folded.tab, `${where}: the tab shows`).not.toBeNull();
    if (folded.tab !== null) {
      const tab = folded.tab;
      expect.soft(tab.text, `${where}: the tab's count`).toBe(words.count(seen.step, 45));
      expect.soft(tab.label, `${where}: the tab's name`).toBe(words.tab(seen.step, 45));
      expect.soft(tab.expanded, `${where}: the tab says the bubble is shut`).toBe("false");
      expect.soft(tab.controlled, `${where}: the tab names what it opens`).toBe(true);
      expect.soft(within(tab.box, folded.window), `${where}: the tab ${JSON.stringify(tab.box)} inside the window`).toBe(true);
      for (const place of seen.places) {
        expect.soft(coverage(tab.box, place), `${where}: the tab ${JSON.stringify(tab.box)} over a lit place ${JSON.stringify(place)}`).toBeLessThanOrEqual(FOLD_SHARE);
      }
      for (const control of kept) {
        expect.soft(overlap(tab.box, control), `${where}: the tab ${JSON.stringify(tab.box)} over a control ${JSON.stringify(control)}`).toBe(false);
      }
    }
    if (!open) {
      // Left folded: the next step shows open, which its own check reads.
      break;
    }
    await press(".coach-tab");
    await settle(page);
    const again = await folding(page);
    expect.soft(again.folded, `${where}: opened again`).toBe(false);
    expect.soft(again.words, `${where}: the words are back`).toBe(true);
    expect.soft(again.active, `${where}: the keyboard on the fold button`).toBe("fold");
    expect.soft(again.drawn, `${where}: the dim is as it was after the bubble opens`).toBe(before.drawn);
    for (const [part, then, now] of [["left", before.bubble.x, again.bubble.x], ["top", before.bubble.y, again.bubble.y], ["right", before.bubble.r, again.bubble.r], ["bottom", before.bubble.b, again.bubble.b]] as const) {
      expect.soft(now, `${where}: the bubble's ${part} where it was`).toBeCloseTo(then, 0);
    }
  }
}

for (const { name, width, height, touch, form, most } of CASES) {
  test.describe(`${name}, ${width} by ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    for (const language of LANGUAGES) {
      test(`play the lesson through in ${language}, and every step is drawn as it should be`, async ({ page }) => {
        test.setTimeout(240_000);
        await open(page, language, form);
        expect(await reach(page, 1)).toBe(true);
        const count = (await shown(page))!.count;
        expect(count).toBe(45);
        let players: string[] | null = null;
        for (let number = 1; number <= count; number++) {
          expect(await reach(page, number), `step ${number} is reached`).toBe(true);
          await settle(page);
          const def = (await shown(page))!;
          const lit = def.lit;
          const seen = await see(page, lit.map(selectorOf));
          const table = await around(page);
          const where = `step ${number} at ${width} by ${height} in ${language}`;

          expect.soft(seen.layer, `${where}: the layer is up`).toBe(true);
          expect.soft(seen.lesson, `${where}: the window is in the lesson`).toBe(true);
          expect.soft(seen.step, `${where}: the step on show`).toBe(number);
          expect.soft(seen.next, `${where}: Next is there when the step ends with it, and only then`).toBe(def.ending === "next");

          // The bubble is inside the window, and covers nothing that is lit, nor a control that stays usable.
          const { bubble, window } = seen;
          expect.soft(within(bubble, window), `${where}: the bubble ${JSON.stringify(bubble)} inside the window ${JSON.stringify(window)}`).toBe(true);
          for (const named of seen.named) {
            for (const lit of named.boxes) {
              expect.soft(coverage(bubble, lit), `${where}: the bubble ${JSON.stringify(bubble)} over ${named.part} ${JSON.stringify(lit)}`).toBeLessThanOrEqual(most);
            }
          }
          for (const control of table.kept) {
            expect.soft(overlap(bubble, control.box), `${where}: the bubble over ${control.part} ${JSON.stringify(control.box)} (bubble ${JSON.stringify(bubble)})`).toBe(false);
            expect.soft(
              seen.holes.some((hole) => holds(hole, { x: (control.box.x + control.box.r) / 2, y: (control.box.y + control.box.b) / 2 })),
              `${where}: ${control.part} is lit`,
            ).toBe(true);
          }

          // Its words are all there, in a size that reads: 15 pixels or more. Where they run on, they scroll, with the foot in view.
          if (seen.scrolls) {
            expect.soft(seen.footClipped, `${where}: the foot of a bubble that scrolls`).toBe(false);
          } else {
            expect.soft(seen.clipped, `${where}: its text runs out of the bubble`).toBe(false);
          }
          for (const piece of seen.text) {
            expect.soft(piece.size, `${where}: the ${piece.name}`).toBeGreaterThanOrEqual(15);
          }

          // Leave, the count and Next stand apart and inside the bubble, so that Next and Leave can be pressed.
          const { leave, count: place, next } = seen.foot;
          for (const [part, box] of [["Leave", leave], ["the count", place], ["Next", next]] as const) {
            if (box !== null) {
              expect.soft(box.x, `${where}: ${part} inside the bubble`).toBeGreaterThanOrEqual(bubble.x - 0.5);
              expect.soft(box.r, `${where}: ${part} inside the bubble`).toBeLessThanOrEqual(bubble.r + 0.5);
              expect.soft(box.b, `${where}: ${part} inside the bubble`).toBeLessThanOrEqual(bubble.b + 0.5);
            }
          }
          expect.soft(overlap(leave, place), `${where}: Leave over the count`).toBe(false);
          if (next !== null) {
            expect.soft(overlap(place, next), `${where}: the count over Next`).toBe(false);
            expect.soft(overlap(leave, next), `${where}: Leave over Next`).toBe(false);
          }

          // Where the step names something that the table draws, something is lit there; a step that names nothing lights only
          // what the lesson keeps usable.
          for (const hole of lit.length === 0 ? seen.holes : []) {
            expect.soft(
              table.kept.some((control) => overlap(hole, control.box)),
              `${where}: a step that lights nothing but a lit place ${JSON.stringify(hole)}`,
            ).toBe(true);
          }
          lit.forEach((spot, at) => {
            const named = seen.named[at];
            if (spot.part === "openCards" || spot.part === "openCard") {
              expect.soft(named.centres.length, `${where}: the open cards of seat ${spot.seat} are drawn`).toBeGreaterThan(0);
            }
            if (named.centres.length > 0) {
              expect.soft(
                named.centres.some((centre) => seen.holes.some((hole) => holds(hole, centre))),
                `${where}: ${named.part} is lit`,
              ).toBe(true);
            }
          });

          // Each row of open cards is in the window, shows the corner of each card, and keeps clear of the table's other parts.
          for (const row of table.rows) {
            expect.soft(within(row.box, window), `${where}: the open cards of seat ${row.seat} ${JSON.stringify(row.box)} are in the window`).toBe(true);
            const cards = [...row.cards].sort((a, b) => a.x - b.x);
            cards.slice(1).forEach((card, at) => {
              expect.soft(card.x - cards[at].x, `${where}: the corner of a card of seat ${row.seat} shows`).toBeGreaterThanOrEqual((card.r - card.x) / 4 - 0.5);
            });
            // The row stands beside its player's name, as near as what else is there lets it.
            if (row.panel !== null) {
              const apart = Math.hypot(Math.max(0, row.panel.x - row.box.r, row.box.x - row.panel.r), Math.max(0, row.panel.y - row.box.b, row.box.y - row.panel.b));
              expect.soft(apart, `${where}: the open cards of seat ${row.seat} are far from their panel`).toBeLessThanOrEqual(form === "phone" ? 100 : 60);
            }
            for (const other of table.others) {
              expect.soft(overlap(row.box, other.box), `${where}: the open cards of seat ${row.seat} ${JSON.stringify(row.box)} over ${other.name} ${JSON.stringify(other.box)}`).toBe(false);
            }
          }

          // The score panel lists the players in one order for the whole round.
          players ??= seen.players;
          expect.soft(seen.players, `${where}: the order of the players`).toEqual(players);
          expect.soft(players).toHaveLength(4);

          // A heading inside the text stands on a line of its own.
          expect.soft(seen.broken, `${where}: the headings in the text`).toEqual(number === 4 ? [true, true] : []);

          const ringed = seen.named.some((named, at) => lit[at].ring && named.centres.length > 0);
          expect.soft(seen.rings > 0, `${where}: a ring where the step has one`).toBe(ringed);

          await checkFold(page, where, seen, table.kept.map((control) => control.box), language, touch, most <= 0.05);
        }

        // The last step ends the lesson.
        await page.evaluate(() => (window as unknown as { look: { lesson: { answer(): Promise<void> } } }).look.lesson.answer());
        expect(await page.evaluate(() => (window as unknown as { look: { lesson: { on(): boolean } } }).look.lesson.on())).toBe(false);
        await expect(page.locator(".coach-layer")).toBeHidden();
      });
    }
  });
}

// The main menu with the third button, in each window the web app draws a table in: the three buttons are in view, the plaque
// and the foot keep a little room from the bar and the window's edge, and the menu does not scroll, under a mouse and under a
// finger. The last windows are the shortest each zoom step of the column has to serve.
const MENUS = [
  [true, 1180, 746],
  [true, 1024, 700],
  [false, 1000, 650],
  [false, 1161, 583],
  [false, 950, 600],
  [true, 950, 600],
  [true, 832, 384],
  [true, 754, 247],
  [true, 740, 360],
  [true, 667, 375],
  [true, 640, 360],
  [true, 844, 390],
  [false, 754, 247],
  [true, 820, 1180],
  [true, 390, 844],
  [false, 320, 324],
  [false, 320, 368],
  [false, 368, 428],
  [false, 416, 476],
  [false, 504, 564],
  [false, 604, 664],
  [true, 320, 330],
  [true, 320, 380],
  [true, 384, 444],
  [true, 432, 492],
  [true, 524, 584],
  [true, 620, 680],
  [true, 616, 676],
] as const;

for (const language of LANGUAGES) {
  for (const [touch, width, height] of MENUS) {
    test.describe(`the main menu at ${width} by ${height} ${touch ? "under a finger" : "with a mouse"}`, () => {
      test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
      test(`has all three buttons in view, and does not scroll, in ${language}`, async ({ page }) => {
        await page.goto(`/look.html?shot=menu&lang=${language}`);
        await page.waitForSelector("body[data-ready]");
        const menu = await page.evaluate(() => {
          const rects = ["new-game", "tutorial", "online"].map((name) => document.querySelector(`.menu-page [data-menu-page="${name}"]`)!.getBoundingClientRect());
          const source = document.querySelector(".menu-source")!.getBoundingClientRect();
          const logo = document.querySelector(".menu-logo")!.getBoundingClientRect();
          const band = document.querySelector<HTMLElement>(".menu-band");
          const page = document.querySelector(".menu-page")!;
          return {
            inView: rects.every((rect) => rect.width > 0 && rect.top >= 0 && rect.bottom <= window.innerHeight && rect.left >= 0 && rect.right <= window.innerWidth),
            source: source.bottom <= window.innerHeight - 3,
            clear: logo.top - (band === null || band.hidden ? 0 : band.getBoundingClientRect().bottom) >= 4,
            apart: rects.every((rect, at) => at === 0 || rect.top >= rects[at - 1].bottom),
            still: page.scrollHeight <= page.clientHeight,
            across: document.documentElement.scrollWidth <= window.innerWidth,
          };
        });
        expect(menu).toEqual({ inView: true, source: true, clear: true, apart: true, still: true, across: true });
      });
    });
  }
}
