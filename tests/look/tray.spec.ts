import { expect, test, type Page } from "@playwright/test";

// The trump tray, the bid strip and your hand share the middle of the table. These tests measure them in the
// browser, where the strip's size and the touch enlargement are real, and never let them overlap.

interface Box {
  x: number;
  y: number;
  r: number;
  b: number;
}

interface Measured {
  form: string | undefined;
  scale: string;
  strip: Box;
  tray: Box;
  handTop: number;
  handBottom: number;
  panelBottom: number;
  bids: Box[];
  windowSize: { w: number; h: number };
}

async function measure(page: Page): Promise<Measured> {
  return page.evaluate(() => {
    const box = (b: DOMRect) => ({ x: b.x, y: b.y, r: b.right, b: b.bottom });
    const strip = document.querySelector<HTMLElement>(".bidstrip")!;
    const cards = Array.from(document.querySelectorAll(".hand .hcard:not([hidden])")).map((card) => card.getBoundingClientRect());
    return {
      form: strip.dataset.form,
      scale: getComputedStyle(strip).scale,
      strip: box(strip.getBoundingClientRect()),
      tray: box(document.querySelector(".trump-tray")!.getBoundingClientRect()),
      handTop: Math.min(...cards.map((card) => card.top)),
      handBottom: Math.max(...cards.map((card) => card.bottom)),
      panelBottom: document.querySelector('.seat[data-seat="0"]')!.getBoundingClientRect().bottom,
      bids: Array.from(strip.querySelectorAll(".opt:not([hidden])")).map((option) => box(option.getBoundingClientRect())),
      windowSize: { w: window.innerWidth, h: window.innerHeight },
    };
  });
}

async function open(page: Page, shot: string, language: string): Promise<void> {
  await page.goto(`/look.html?shot=${shot}&lang=${language}`);
  await page.waitForSelector("body[data-ready]");
}

// The form each size gets, which follows from the room between the tray and your hand: `bidding` has six
// players, so a smaller tray and a little more room, and `table-bidding-8` has four.
type Form = "question" | "bids" | "below";
const TOUCH: [number, number, Record<string, Form>][] = [
  [1280, 800, { bidding: "question", "table-bidding-8": "question" }],
  [1180, 820, { bidding: "question", "table-bidding-8": "question" }],
  [1100, 740, { bidding: "question", "table-bidding-8": "question" }],
  [820, 1180, { bidding: "bids", "table-bidding-8": "bids" }],
  [744, 1133, { bidding: "bids", "table-bidding-8": "bids" }],
  [701, 1000, { bidding: "bids", "table-bidding-8": "below" }],
  [390, 844, { bidding: "below", "table-bidding-8": "below" }],
  [1920, 1080, { bidding: "question", "table-bidding-8": "question" }],
];
// Windows the table is drawn whole in under a mouse: upright ones, no wider than a phone. Any other is laid out, compact or
// the phone's, in tests/look/layout.spec.ts and tests/look/phone.spec.ts.
const MOUSE: [number, number][] = [
  [690, 900],
  [600, 1000],
];

function expectApart(strip: Box, tray: Box, handTop: number, handBottom: number, panelBottom: number, form: string | undefined): void {
  if (form === "below") {
    // Under the table and its name panel, where the window is empty.
    expect(strip.y).toBeGreaterThanOrEqual(Math.max(handBottom, panelBottom, tray.b));
    return;
  }
  expect(strip.y).toBeGreaterThanOrEqual(tray.b);
  expect(strip.b).toBeLessThanOrEqual(handTop);
}

for (const [width, height, forms] of TOUCH) {
  test.describe(`the bid strip under a finger at ${width} by ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    for (const language of ["en", "ro"]) {
      for (const shot of ["bidding", "table-bidding-8"]) {
        test(`${shot} in ${language} takes the form ${forms[shot]}, apart from the tray and your hand, with its bids a finger apart`, async ({ page }) => {
          await open(page, shot, language);
          await expect(page.locator(".window")).toHaveAttribute("data-layout", "desktop");
          const m = await measure(page);
          expect(m.form).toBe(forms[shot]);
          expectApart(m.strip, m.tray, m.handTop, m.handBottom, m.panelBottom, m.form);
          // Every bid inside the window, and 44 px from the next, or a little less for nine of them on a phone.
          expect(m.bids.length).toBe(shot === "bidding" ? 2 : 9);
          expect(m.bids[0].x).toBeGreaterThanOrEqual(-0.5);
          expect(m.bids[m.bids.length - 1].r).toBeLessThanOrEqual(width + 0.5);
          expect(m.strip.b).toBeLessThanOrEqual(height);
          expect(m.bids[1].x - m.bids[0].x).toBeGreaterThanOrEqual(width < 420 && shot === "table-bidding-8" ? 40.5 : 43.5);
          // Two bids leave the strip all its padding at every size. Nine may take some of it.
          if (shot === "bidding") {
            expect(m.bids[0].x - m.strip.x).toBeGreaterThan(15);
            expect(m.strip.r - m.bids[1].r).toBeGreaterThan(15);
          }
        });
      }
    }
  });
}

// Phones too narrow for nine bids 44 px apart.
for (const [width, height] of [
  [390, 664],
  [375, 667],
  [360, 640],
  [320, 568],
] as const) {
  test.describe(`the bid strip on a narrow phone of ${width} by ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test("has air at both sides of nine bids and of their strip, and draws two bids 44 px apart", async ({ page }) => {
      await open(page, "table-bidding-8", "en");
      const nine = await measure(page);
      expect(nine.form).toBe("below");
      expect(nine.bids).toHaveLength(9);
      expect(nine.strip.x).toBeCloseTo(4, 0);
      expect(width - nine.strip.r).toBeCloseTo(4, 0);
      for (const air of [nine.bids[0].x - nine.strip.x, nine.strip.r - nine.bids[8].r]) {
        expect(air).toBeGreaterThan(7);
        expect(air).toBeLessThan(11);
      }
      await open(page, "bidding", "en");
      const two = await measure(page);
      expect(two.bids[1].x - two.bids[0].x).toBeGreaterThanOrEqual(43.5);
    });
  });
}

for (const [width, height] of MOUSE) {
  test.describe(`the bid strip under a mouse at ${width} by ${height}`, () => {
    test.use({ viewport: { width, height } });

    for (const language of ["en", "ro"]) {
      for (const shot of ["bidding", "table-bidding-8"]) {
        test(`${shot} in ${language} keeps its question, is not enlarged and is centred between the tray and your hand`, async ({ page }) => {
          await open(page, shot, language);
          const m = await measure(page);
          expect(m.form).toBe("question");
          expect(m.scale).toBe("none");
          const above = m.strip.y - m.tray.b;
          const below = m.handTop - m.strip.b;
          expect(above).toBeGreaterThan(0);
          expect(below).toBeGreaterThan(0);
          expect(Math.abs(above - below)).toBeLessThan(1.5);
          expect(Math.abs((m.strip.x + m.strip.r) / 2 - width / 2)).toBeLessThan(1);
        });
      }
    }
  });
}

test.describe("the bid strip follows the window's size", () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true, isMobile: true });

  test("changing form as the window narrows and widens again", async ({ page }) => {
    await open(page, "table-bidding-8", "en");
    expect((await measure(page)).form).toBe("question");
    for (const [width, height, form] of [
      [820, 1180, "bids"],
      [390, 844, "below"],
      [1280, 800, "question"],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect(page.locator(".bidstrip")).toHaveAttribute("data-form", form);
      const m = await measure(page);
      expectApart(m.strip, m.tray, m.handTop, m.handBottom, m.panelBottom, m.form);
    }
  });

  test("the question is still the strip's name when it is not drawn", async ({ page }) => {
    await open(page, "table-bidding-8", "en");
    await page.setViewportSize({ width: 820, height: 1180 });
    await expect(page.locator(".bidstrip")).toHaveAttribute("data-form", "bids");
    await expect(page.locator(".bidstrip")).toHaveAccessibleName(/\S/);
    const question = await page.locator(".bidstrip .bid-question").evaluate((node) => ({ text: node.textContent, box: node.getBoundingClientRect().width }));
    expect(question.text).toMatch(/\S/);
    expect(question.box).toBeLessThanOrEqual(1);
  });
});

test.describe("the bid strip under a mouse follows the window's size", () => {
  test.use({ viewport: { width: 1366, height: 640 } });

  test("staying centred between the tray and your hand", async ({ page }) => {
    await open(page, "table-bidding-8", "en");
    // Across the line where the table stops being laid out, at 0.85 of 1366 by 686.
    for (const [width, height] of [
      [1920, 1080],
      [1366, 640],
      [1366, 590],
      [1366, 640],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(async () => {
          const m = await measure(page);
          return Math.abs(m.strip.y - m.tray.b - (m.handTop - m.strip.b)) < 1.5 && Math.abs((m.strip.x + m.strip.r) / 2 - width / 2) < 1;
        })
        .toBe(true);
    }
  });
});

for (const [width, height] of [
  [1366, 640],
  [1366, 590],
] as const) {
  test.describe(`the trump tray at ${width} by ${height}`, () => {
    test.use({ viewport: { width, height } });

    test("shows the trump card in a round of 1 and says its name", async ({ page }) => {
      await open(page, "bidding", "en");
      const tray = page.locator(".trump-tray");
      await expect(tray).toBeVisible();
      await expect(tray).toHaveAttribute("aria-label", /^Trump: .+ of .+$/);
      await expect(tray.locator(".tray-words")).toBeHidden();
      await expect(tray.locator(".tray-sash")).toBeVisible();
    });

    test("shows the floor's words in a round of 8, and says them", async ({ page }) => {
      await open(page, "table-bidding-8", "en");
      const tray = page.locator(".trump-tray");
      await expect(tray.locator(".tray-words")).toBeVisible();
      await expect(tray).toHaveAttribute("aria-label", "No trump in rounds of 8");
      await expect(tray.locator(".card")).toBeHidden();
    });

    test("says its words in Romanian", async ({ page }) => {
      await open(page, "bidding", "ro");
      await expect(page.locator(".trump-tray")).toHaveAttribute("aria-label", /^Atu: .+/);
    });

    test("keeps the words inside the tray's floor, in both languages", async ({ page }) => {
      for (const language of ["en", "ro"]) {
        await open(page, "table-bidding-8", language);
        const inside = await page.evaluate(() => {
          const floor = document.querySelector(".tray-floor")!.getBoundingClientRect();
          const words = document.querySelector(".tray-words")!.getBoundingClientRect();
          return { floorLeft: floor.left, floorRight: floor.right, left: words.left, right: words.right };
        });
        expect(inside.left).toBeGreaterThanOrEqual(inside.floorLeft);
        expect(inside.right).toBeLessThanOrEqual(inside.floorRight);
      }
    });
  });
}

test.describe("the phone's table", () => {
  test.use({ viewport: { width: 832, height: 384 }, hasTouch: true, isMobile: true });

  for (const language of ["en", "ro"]) {
    test(`has the trump in a tray of its own, with the sash, and the tray says when there is none, in ${language}`, async ({ page }) => {
      await open(page, "table-trick-4", language);
      await expect(page.locator(".window")).toHaveAttribute("data-layout", "phone");
      const tray = page.locator(".trump-tray.small");
      await expect(tray).toBeVisible();
      await expect(tray.locator(".tray-sash")).toBeVisible();
      await expect(tray.locator(".card")).toBeVisible();
      await expect(tray.locator(".tray-words")).toBeHidden();

      await open(page, "table-bidding-8", language);
      await expect(tray).toBeVisible();
      await expect(tray.locator(".tray-sash")).toBeHidden();
      await expect(tray.locator(".tray-words")).toHaveText(language === "en" ? "No trump" : "Fără atu");
      // The words are whole inside the tray's floor, at a size to read.
      const found = await page.evaluate(() => {
        const floor = document.querySelector(".tray-floor")!.getBoundingClientRect();
        const words = document.querySelector<HTMLElement>(".tray-words")!;
        const range = document.createRange();
        range.selectNodeContents(words);
        const text = Array.from(range.getClientRects());
        const scale = words.getBoundingClientRect().width / words.offsetWidth;
        return { inside: text.every((line) => line.left >= floor.left && line.right <= floor.right && line.top >= floor.top && line.bottom <= floor.bottom), lines: text.length, size: parseFloat(getComputedStyle(words).fontSize) * scale };
      });
      expect(found.inside).toBe(true);
      expect(found.lines).toBeGreaterThan(0);
      expect(found.size).toBeGreaterThanOrEqual(9);
    });
  }
});
