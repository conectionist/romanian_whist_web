import { el } from "../dom/el";
import { easeOut } from "../play/bezier";
import { BUBBLE_MS, BUBBLE_STILL_MS } from "../play/motion";
import { t } from "../i18n/t";
import type { Rect } from "./space";

// A bid said out loud: a small gold pill that floats over a seat's panel for a moment as the bid is
// made, "Bids 2" for another seat and "You bid 2" for you. The bid is on the scoreboard and on the
// seat's pill as well; this is only the moment it is made, src/table/BidBubbleItem.cpp.

export function textFor(yours: boolean, bet: number): string {
  return yours ? t("BidBubbleItem", "You bid %1", [bet]) : t("BidBubbleItem", "Bids %1", [bet]);
}

// The pill rises 6 and fades in over the first 12% of its time, holds to 80%, then fades out.
const IN_ENDS = 0.12;
const OUT_STARTS = 0.8;
const RISE_FROM = 6;

// A bubble's opacity, and how far below its place it still is, `progress` of the way through.
// Each stretch eases out.
export interface Frame {
  opacity: number;
  rise: number;
}

export function frameAt(progress: number): Frame {
  if (progress <= IN_ENDS) {
    const eased = easeOut(progress / IN_ENDS);
    return { opacity: eased, rise: RISE_FROM * (1 - eased) };
  }
  if (progress <= OUT_STARTS) {
    return { opacity: 1, rise: 0 };
  }
  return { opacity: 1 - easeOut((progress - OUT_STARTS) / (1 - OUT_STARTS)), rise: 0 };
}

// The same, as keyframes for the Web Animations API, which eases each stretch as CSS does.
export function keyframes(): Keyframe[] {
  return [
    { offset: 0, opacity: 0, transform: `translateY(${RISE_FROM}px)`, easing: "ease-out" },
    { offset: IN_ENDS, opacity: 1, transform: "translateY(0)", easing: "linear" },
    { offset: OUT_STARTS, opacity: 1, transform: "translateY(0)", easing: "ease-out" },
    { offset: 1, opacity: 0, transform: "translateY(0)" },
  ];
}

// The pill is centred over its panel, its top this far above the panel's padding box: `top: -18px`
// inside a 1 px border.
export const ABOVE = 18;
const PANEL_BORDER = 1;

// Where the pill's top-centre goes over a panel, in table space. The panel is drawn `scale` times its own
// size, and the distance above it with it.
export function anchorOver(panel: Rect, scale = 1): { x: number; y: number } {
  return { x: panel.x + panel.w / 2, y: panel.y + (PANEL_BORDER - ABOVE) * scale };
}

export class BidBubble {
  readonly element: HTMLElement;
  private readonly pill: HTMLElement;
  private animation: Animation | null = null;
  private leastTop = -Infinity;

  constructor() {
    this.pill = el("div", { class: "bubble-pill" });
    this.element = el("div", { class: "bubble", attrs: { "aria-hidden": "true" } }, this.pill);
    this.element.hidden = true;
  }

  get text(): string {
    return this.pill.textContent ?? "";
  }

  // Shows `text` over the panel, which is drawn `scale` times its own size, and lets it go by itself. A new bid
  // replaces the one showing, from the start. `animate` false holds it still, there from the first moment to
  // the last. A panel at the top of a window has no room over it: `leastTop` keeps the pill on the window.
  say(text: string, panel: Rect, animate: boolean, leastTop = -Infinity, scale = 1): void {
    this.animation?.cancel();
    this.pill.textContent = text;
    this.leastTop = leastTop;
    this.stand(panel, scale);
    this.element.hidden = false;

    const frames: Keyframe[] = animate ? keyframes() : [{ opacity: 1 }, { opacity: 1 }];
    const animation = this.pill.animate(frames, { duration: animate ? BUBBLE_MS : BUBBLE_STILL_MS, fill: "backwards" });
    this.animation = animation;
    animation.onfinish = () => {
      if (this.animation === animation) {
        this.element.hidden = true;
      }
    };
  }

  // Moves a bubble that is showing with its panel, which has moved or been drawn another size: its fade goes on
  // as it was.
  follow(panel: Rect, scale: number): void {
    if (!this.element.hidden) {
      this.stand(panel, scale);
    }
  }

  // The pill hangs from the panel's top, centred, and is scaled about its top middle.
  private stand(panel: Rect, scale: number): void {
    const at = anchorOver(panel, scale);
    const style = this.element.style;
    style.left = `${at.x}px`;
    style.top = `${Math.max(at.y, this.leastTop)}px`;
    if (scale === 1) {
      style.removeProperty("--bubble-k");
    } else {
      style.setProperty("--bubble-k", String(scale));
    }
  }

  // Gone now: a new game, or a table with fewer seats.
  dismiss(): void {
    this.animation?.cancel();
    this.animation = null;
    this.element.hidden = true;
  }
}
