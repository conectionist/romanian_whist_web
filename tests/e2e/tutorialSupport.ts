import { expect, type Page } from "@playwright/test";
import { handRested } from "./support";

// What the tutorial's end-to-end tests share: the bubble of a step, and the places on an element that a press or a tap reaches.

export const BUBBLE = ".coach-layer:not([hidden]) .coach-bubble";
export const at = (step: number) => `${BUBBLE}[data-step="${step}"]`;

// The bubble's fold button, and the tab it folds to.
export const FOLD = `${BUBBLE} .coach-fold`;
export const TAB = `${BUBBLE} .coach-tab`;

// The step on show, waited for.
export const onShow = (page: Page, step: number) => expect(page.locator(at(step))).toBeVisible();

export interface Point {
  x: number;
  y: number;
}

// Points inside a card, or other element, or null where there is none: one where a press reaches it; one that is its own, on
// which nothing lies but the lesson's shield; and one that something else on the table covers.
export async function points(page: Page, selector: string): Promise<{ clear: Point | null; own: Point | null; covered: Point | null }> {
  if (selector.includes(".hcard")) {
    await handRested(page);
  }
  return page.evaluate((wanted) => {
    const node = document.querySelector<HTMLElement>(wanted)!;
    const box = node.getBoundingClientRect();
    let clear: { x: number; y: number } | null = null;
    let own: { x: number; y: number } | null = null;
    let covered: { x: number; y: number } | null = null;
    for (let y = box.top + 3; y < box.bottom - 3; y += 3) {
      for (let x = box.left + 3; x < box.right - 3; x += 3) {
        const under = document.elementsFromPoint(x, y);
        const top = under.find((each) => each.closest(".coach-shield") === null);
        if (top === undefined) {
          continue;
        }
        if (node.contains(top)) {
          own ??= { x, y };
          clear ??= under[0] === top ? { x, y } : null;
        } else {
          covered ??= { x, y };
        }
      }
    }
    return { clear, own, covered };
  }, selector);
}

