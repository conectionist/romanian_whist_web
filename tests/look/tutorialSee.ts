import type { Page } from "@playwright/test";
import type { Step } from "../../src/tutorial/coach";
import type { Spot } from "../../src/tutorial/steps";

// What the tutorial's look tests share: what a step draws, read from the window, and where each part of a step is on the table.

export interface Box {
  x: number;
  y: number;
  r: number;
  b: number;
}

export interface Seen {
  layer: boolean;
  lesson: boolean;
  step: number;
  window: { w: number; h: number };
  bubble: Box;
  scrolls: boolean;
  clipped: boolean;
  // The same for the title and the foot, which stay in view when the words scroll.
  footClipped: boolean;
  holes: Box[];
  // The holes of the places the step lights: the others are the controls the lesson keeps usable.
  places: Box[];
  rings: number;
  // For each place a step names: whether the table draws it now and where the middle of what it is lies.
  named: { part: string; centres: { x: number; y: number }[]; boxes: Box[] }[];
  text: { name: string; size: number }[];
  foot: { leave: Box; count: Box; next: Box | null };
  next: boolean;
  ringBoxes: Box[];
  // The top of your name panel, which lies over the foot of your cards.
  plate: number;
  // The score panel: the players in the order it lists them, and the words of its points column.
  players: string[];
  points: Box[];
  // The sheets that are open.
  sheets: Box[];
  // For each paragraph with a line break of its own, whether what follows the break stands on a lower line.
  broken: boolean[];
  // Whether the bubble is folded to its tab, and where its title's words stand, which the fold button must keep clear of.
  folded: boolean;
  titleWords: Box;
  // The button that folds the bubble away, when it shows, and what it tells a screen reader.
  fold: { box: Box; label: string | null; expanded: string | null; controlled: boolean } | null;
}

// What on the table each part of a step is, by selectors written here and not taken from the lesson's own.
export function selectorOf(spot: Spot): string {
  const seat = spot.seat;
  const sheet = (name: string) => `.sheet-layer:not([hidden]) .sheet[data-sheet="${name}"]:not([hidden])`;
  switch (spot.part) {
    case "hand":
    case "handCard":
      return ".hand .hcard";
    case "bidStrip":
      return ".bidstrip:not([hidden])";
    case "bidButton":
      return ".bidstrip:not([hidden]) .opt";
    case "trump":
      return ".trump-tray";
    case "playerCard":
      return `.panel.seat[data-seat="${seat}"]`;
    case "openCards":
    case "openCard":
      return `.open-cards[data-seat="${seat}"] .card`;
    case "tableCard":
    case "tableCards":
      return ".trick .card";
    case "leadMark":
      return ".lead-mark";
    case "roundPanel":
      return ".roundpanel, .round-chip";
    case "cardsDealt":
      return ".roundpanel .rp-sub > span:first-child, .round-chip .chip-about";
    case "scoreboard":
      return "#edge-scores, #edge-scores ~ .edge-tab";
    case "runColumn":
      return "#edge-scores .run-column";
    case "trickPanel":
      return "#edge-trick";
    case "lastTrickButton":
      return '.corner-buttons [data-button="last-trick"]';
    case "lastTrickSheet":
      return sheet("last-trick");
    case "lastTrickClose":
      return `${sheet("last-trick")} [data-action="close"]`;
    case "roundResults":
      return `${sheet("round")} .sheet-table`;
    case "roundRow":
      return `${sheet("round")} .sheet-table [data-row="${seat}"]`;
    case "roundContinue":
      return `${sheet("round")} [data-action="continue"]`;
    case "standings":
      return `${sheet("game-over")} .sheet-table`;
    case "finalHistory":
      return `${sheet("game-over")} [data-action="history"]`;
    case "finalNewGame":
      return `${sheet("game-over")} [data-action="play-again"]`;
    case "finalMainMenu":
      return `${sheet("game-over")} [data-action="main-menu"]`;
    case "menuBar":
      return '.menu-band, .corner-buttons [data-button="menu"]';
  }
}

export interface LessonHook {
  playTo(step: number): Promise<boolean>;
  shown(): Step | null;
  on(): boolean;
  answer(): Promise<void>;
}

// The lesson is played to this step, which is then on show; false if it never gets there.
export const reach = (page: Page, step: number) => page.evaluate((target) => (window as unknown as { look: { lesson: LessonHook } }).look.lesson.playTo(target), step);
export const shown = (page: Page) => page.evaluate(() => (window as unknown as { look: { lesson: LessonHook } }).look.lesson.shown());

export async function settle(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

export async function see(page: Page, selectors: string[]): Promise<Seen> {
  return page.evaluate((wanted) => {
    const box = (node: Element): Box => {
      const b = node.getBoundingClientRect();
      return { x: b.x, y: b.y, r: b.right, b: b.bottom };
    };
    const layer = document.querySelector<HTMLElement>(".coach-layer");
    const bubble = document.querySelector<HTMLElement>(".coach-bubble")!;
    const frame = document.querySelector<HTMLElement>(".window")!;
    // A hole of the dim is a rounded rectangle: the path starts after the corner on the top edge, runs right to the corner,
    // and the first vertical run ends before the corner below.
    const holes: Box[] = [];
    const path = document.querySelector(".coach-dim path")?.getAttribute("d") ?? "";
    for (const part of path.split("Z").filter((piece) => piece.length > 0)) {
      const m = /^M(-?[\d.]+),(-?[\d.]+)H(-?[\d.]+)A(-?[\d.]+),[\d.]+ 0 0 1 [\d.]+,[\d.]+V(-?[\d.]+)/.exec(part);
      if (m !== null) {
        const [startX, startY, rightEdge, radius, lower] = m.slice(1).map(Number);
        holes.push({ x: startX - radius, y: startY, r: rightEdge + radius, b: lower + radius });
      }
    }
    const scaleOf = (node: HTMLElement) => (node.offsetWidth === 0 ? 1 : node.getBoundingClientRect().width / node.offsetWidth);
    const size = (node: HTMLElement) => parseFloat(getComputedStyle(node).fontSize) * scaleOf(node);
    const text: { name: string; size: number }[] = [];
    for (const [name, selector] of [
      ["title", ".coach-title"],
      ["text", ".coach-text p"],
      ["count", ".coach-count"],
      ["Leave", ".coach-leave"],
      ["Next", ".coach-next:not([hidden])"],
    ] as const) {
      for (const node of bubble.querySelectorAll<HTMLElement>(selector)) {
        text.push({ name, size: size(node) });
      }
    }
    const next = bubble.querySelector<HTMLElement>(".coach-next:not([hidden])");
    const origin = frame.getBoundingClientRect();
    const inWindow = (b: Box): Box => ({ x: b.x - origin.x, y: b.y - origin.y, r: b.r - origin.x, b: b.b - origin.y });
    // The hole of a control the lesson keeps usable is its box with 4 pixels of light round it.
    const keptBoxes = Array.from(document.querySelectorAll<HTMLElement>(".rotate-hint, .tablet-hint, .phone-control, .bigger-panel, .menu-band .menu-full"))
      .filter((node) => node.getClientRects().length > 0 && node.getBoundingClientRect().width > 0)
      .map((node) => inWindow(box(node)));
    const isKept = (hole: Box) => keptBoxes.some((kept) => [hole.x - (kept.x - 4), hole.y - (kept.y - 4), hole.r - (kept.r + 4), hole.b - (kept.b + 4)].every((gap) => Math.abs(gap) < 1.5));
    const named = wanted.map((selector) => {
      const boxes = Array.from(document.querySelectorAll<HTMLElement>(selector))
        .filter((node) => node.getClientRects().length > 0 && node.getBoundingClientRect().width > 0)
        .map((node) => inWindow(box(node)));
      return { part: selector, centres: boxes.map((b) => ({ x: (b.x + b.r) / 2, y: (b.y + b.b) / 2 })), boxes };
    });
    return {
      layer: layer !== null && !layer.hidden,
      lesson: frame.hasAttribute("data-lesson"),
      step: Number(/(\d+)/.exec(bubble.querySelector(".coach-count")?.textContent ?? "")?.[1] ?? 0),
      window: { w: origin.width, h: origin.height },
      bubble: inWindow(box(bubble)),
      scrolls: bubble.dataset.scrolls === "true",
      // Something of the bubble's words runs out of it: its pointer is meant to stand outside, and is left out.
      clipped: Array.from(bubble.querySelectorAll<HTMLElement>(".coach-title, .coach-text, .coach-text p, .coach-foot, .coach-leave, .coach-count, .coach-next:not([hidden])")).some((node) => {
        const inner = node.getBoundingClientRect();
        const outer = bubble.getBoundingClientRect();
        return inner.right > outer.right + 0.5 || inner.bottom > outer.bottom + 0.5 || inner.left < outer.left - 0.5 || inner.top < outer.top - 0.5 || node.scrollWidth > node.clientWidth + 1;
      }),
      footClipped: Array.from(bubble.querySelectorAll<HTMLElement>(".coach-title, .coach-foot, .coach-leave, .coach-count, .coach-next:not([hidden])")).some((node) => {
        const inner = node.getBoundingClientRect();
        const outer = bubble.getBoundingClientRect();
        return inner.right > outer.right + 0.5 || inner.bottom > outer.bottom + 0.5 || inner.left < outer.left - 0.5 || inner.top < outer.top - 0.5;
      }),
      holes,
      places: holes.filter((hole) => !isKept(hole)),
      rings: document.querySelectorAll(".coach-ring").length,
      named,
      text,
      foot: {
        leave: inWindow(box(bubble.querySelector(".coach-leave")!)),
        count: inWindow(box(bubble.querySelector(".coach-count")!)),
        next: next === null ? null : inWindow(box(next)),
      },
      next: next !== null,
      ringBoxes: Array.from(document.querySelectorAll(".coach-ring")).map((node) => inWindow(box(node))),
      plate: inWindow(box(document.querySelector('.panel.seat[data-seat="2"]')!)).y,
      players: Array.from(document.querySelectorAll("#edge-scores .name-text")).map((node) => node.textContent ?? ""),
      points: Array.from(document.querySelectorAll("#edge-scores .open-only:not(.run-column)")).flatMap((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        const words = range.getBoundingClientRect();
        return words.height > 0 && node.getBoundingClientRect().height > 0 ? [inWindow({ x: words.x, y: words.y, r: words.right, b: words.bottom })] : [];
      }),
      sheets: Array.from(document.querySelectorAll(".sheet-layer .sheet:not([hidden])")).map((node) => inWindow(box(node))),
      folded: bubble.dataset.folded === "true",
      titleWords: (() => {
        const range = document.createRange();
        range.selectNodeContents(bubble.querySelector(".coach-title")!);
        const words = range.getBoundingClientRect();
        return inWindow({ x: words.x, y: words.y, r: words.right, b: words.bottom });
      })(),
      fold: (() => {
        const button = bubble.querySelector<HTMLElement>(".coach-fold");
        if (button === null || button.getClientRects().length === 0 || button.getBoundingClientRect().width === 0) {
          return null;
        }
        return {
          box: inWindow(box(button)),
          label: button.getAttribute("aria-label"),
          expanded: button.getAttribute("aria-expanded"),
          controlled: document.getElementById(button.getAttribute("aria-controls") ?? "") !== null,
        };
      })(),
      broken: Array.from(bubble.querySelectorAll(".coach-text p")).flatMap((node) => {
        const words = node.firstChild as Text;
        const at = words.data.indexOf("\n");
        if (at < 0) {
          return [];
        }
        const foot = (from: number) => {
          const range = document.createRange();
          range.setStart(words, from);
          range.setEnd(words, from + 1);
          return range.getBoundingClientRect().bottom;
        };
        return [foot(at + 1) > foot(at - 1) + 5];
      }),
    };
  }, selectors);
}

export const overlap = (a: Box, b: Box) => a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5;
export const holds = (box: Box, point: { x: number; y: number }) => box.x - 1 <= point.x && point.x <= box.r + 1 && box.y - 1 <= point.y && point.y <= box.b + 1;


// What the table draws round a step, apart from what the step names: the controls a lesson keeps usable, each seat's open
// cards, and the other things an open row stands clear of.
export interface Around {
  // Each button the lesson keeps usable that a press reaches now, with the part it belongs to.
  kept: { part: string; box: Box }[];
  // Each seat's open cards, as one box, with each card's box, its seat and its seat's panel.
  rows: { seat: number; box: Box; cards: Box[]; panel: Box | null }[];
  // The things an open row stands clear of: each with a name.
  others: { name: string; box: Box }[];
}

export async function around(page: Page): Promise<Around> {
  return page.evaluate(() => {
    const frame = document.querySelector<HTMLElement>(".window")!;
    const origin = frame.getBoundingClientRect();
    const inWindow = (b: DOMRect): Box => ({ x: b.x - origin.x, y: b.y - origin.y, r: b.right - origin.x, b: b.bottom - origin.y });
    const visible = (node: Element): boolean => node.getClientRects().length > 0 && node.getBoundingClientRect().width > 0 && getComputedStyle(node).visibility !== "hidden";
    const kept: { part: string; box: Box }[] = [];
    for (const selector of [".rotate-hint", ".tablet-hint", ".phone-control", ".bigger-panel", ".menu-band .menu-full"]) {
      for (const node of Array.from(document.querySelectorAll<HTMLElement>(selector)).filter(visible)) {
        const buttons = node.matches("button") ? [node] : Array.from(node.querySelectorAll<HTMLElement>("button")).filter(visible);
        for (const button of buttons) {
          const b = button.getBoundingClientRect();
          const top = document.elementsFromPoint(b.x + b.width / 2, b.y + b.height / 2).find((each) => each.closest(".coach-layer") === null);
          if (top !== undefined && button.contains(top)) {
            kept.push({ part: selector, box: inWindow(b) });
          }
        }
      }
    }
    const rows = Array.from(document.querySelectorAll<HTMLElement>(".open-cards")).flatMap((node) => {
      const cards = Array.from(node.querySelectorAll<HTMLElement>(".card")).filter(visible).map((card) => inWindow(card.getBoundingClientRect()));
      if (node.hidden || cards.length === 0) {
        return [];
      }
      const box = { x: Math.min(...cards.map((c) => c.x)), y: Math.min(...cards.map((c) => c.y)), r: Math.max(...cards.map((c) => c.r)), b: Math.max(...cards.map((c) => c.b)) };
      const panel = Array.from(document.querySelectorAll<HTMLElement>(`.panel.seat[data-seat="${node.dataset.seat}"]`)).find(visible);
      return [{ seat: Number(node.dataset.seat), box, cards, panel: panel === undefined ? null : inWindow(panel.getBoundingClientRect()) }];
    });
    const selectors: [string, string][] = [
      ["a trick card", ".trick .card"],
      ["a bid said out loud", ".bubble"],
      ["a name panel", ".panel.seat"],
      ["a panel", ".panel:not(.seat):not(.tablet-hint):not(.rotate-hint)"],
      ["a tab", ".edge-tab"],
      ["the line above your hand", ".prompt-line"],
      ["the bid strip", ".bidstrip:not([hidden])"],
      ["the trump", ".trump-tray"],
      ["your hand", ".hand .hcard"],
      ["a hint", ".rotate-hint, .tablet-hint"],
      ["the phone's control", ".phone-control, .bigger-panel"],
    ];
    const others = selectors.flatMap(([name, selector]) =>
      Array.from(document.querySelectorAll<HTMLElement>(selector))
        .filter((node) => visible(node) && node.closest(".open-cards") === null && node.closest(".coach-layer") === null && node.closest(".sheet-layer") === null)
        .map((node) => ({ name, box: inWindow(node.getBoundingClientRect()) })),
    );
    return { kept, rows, others };
  });
}

// What the bubble is as a fold and a tab have it: where it stands, what the tab says, where the keyboard is, and what the dim draws.
export interface Folding {
  folded: boolean;
  window: { w: number; h: number };
  bubble: Box;
  // The tab's own box, null while it is not on show.
  tab: { box: Box; text: string; label: string | null; expanded: string | null; controlled: boolean } | null;
  // Which of the bubble's parts the keyboard is on.
  active: string;
  // The dim's holes, the shield and the rings, which a fold must leave as they are.
  drawn: string;
  // Whether anything of the step's text, Leave or Next shows.
  words: boolean;
}

export async function folding(page: Page): Promise<Folding> {
  return page.evaluate(() => {
    const bubble = document.querySelector<HTMLElement>(".coach-bubble")!;
    const origin = document.querySelector(".window")!.getBoundingClientRect();
    const inWindow = (node: Element): Box => {
      const b = node.getBoundingClientRect();
      return { x: b.x - origin.x, y: b.y - origin.y, r: b.right - origin.x, b: b.bottom - origin.y };
    };
    const shown = (node: Element | null): node is HTMLElement => node !== null && node.getClientRects().length > 0 && node.getBoundingClientRect().width > 0;
    const tab = bubble.querySelector<HTMLElement>(".coach-tab");
    const active = document.activeElement;
    const part = (name: string, selector: string) => (active !== null && active.matches(selector) ? name : null);
    return {
      folded: bubble.dataset.folded === "true",
      window: { w: origin.width, h: origin.height },
      bubble: inWindow(bubble),
      tab: shown(tab)
        ? {
            box: inWindow(tab),
            text: tab.textContent ?? "",
            label: tab.getAttribute("aria-label"),
            expanded: tab.getAttribute("aria-expanded"),
            controlled: document.getElementById(tab.getAttribute("aria-controls") ?? "") !== null,
          }
        : null,
      active: part("fold", ".coach-fold") ?? part("tab", ".coach-tab") ?? part("next", ".coach-next") ?? part("leave", ".coach-leave") ?? (active === bubble ? "bubble" : "other"),
      drawn: [
        ...Array.from(document.querySelectorAll(".coach-dim path")).map((node) => node.getAttribute("d")),
        ...Array.from(document.querySelectorAll(".coach-ring")).map((node) => JSON.stringify(inWindow(node))),
      ].join("|"),
      words: [".coach-title", ".coach-text", ".coach-leave", ".coach-next:not([hidden])"].some((selector) => shown(bubble.querySelector(selector))),
    };
  });
}
