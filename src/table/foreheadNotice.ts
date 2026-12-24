import { el, setText } from "../dom/el";
import { t } from "../i18n/t";
import type { Point, Size } from "./space";

// The notice that opens a Forehead round, src/table/ForeheadNoticeItem.cpp: a title, a sentence and OK on the felt, over
// the panels and under the bid strip. It is a named group and no dialog, so the cards it talks about can be pointed at
// while it is up.

// The text the desktop explains the round with, and the sentence that is all a touch screen or the phone's table has
// room for, where nothing is hovered over.
export function foreheadTitle(): string {
  return t("ForeheadNotice", "Forehead round");
}

function fullText(): string {
  return t("ForeheadNotice", "You see everyone's card but your own. Hover over a player, or their card on the table, to see it larger.");
}

// The first sentence of the notice, which a screen reader is told when the round starts.
export function foreheadSentence(): string {
  return t("ForeheadNotice", "You see everyone's card but your own.");
}

function okText(): string {
  return t("ForeheadNotice", "OK");
}

// The text sizes in pixels that the table's scales give: the strip's question for the title and the trick panel's text for
// the body, but never smaller than these, which a small table would make unreadable.
export const NOTICE_TITLE_LEAST = 17;
export const NOTICE_BODY_LEAST = 14;

// The narrowest the notice gets on a small felt, and the step it narrows by.
export const NARROWEST = 200;
const NARROW_STEP = 4;

// What the notice is drawn with on a table in the view's own pixels.
export interface NoticeFit {
  // Where its middle stands.
  centre: Point;
  // The text sizes.
  title: number;
  body: number;
  // As wide as the bid strip, and narrower until its corners are no further from the middle than `reach`, the felt's radius.
  widest: number;
  reach: number;
}

export class ForeheadNoticeView {
  readonly element: HTMLElement;
  private readonly title = el("div", { class: "notice-title", attrs: { id: "forehead-title" }, text: foreheadTitle() });
  private readonly body = el("div", { class: "notice-body" });
  private readonly ok = el("button", { class: "notice-ok", attrs: { type: "button" }, text: okText() });
  private short: boolean | null = null;
  private up = false;
  // The width found for a fit, which is measured again only when the words, the sizes or the room change.
  private found = new Map<string, Size>();

  constructor() {
    this.element = el("div", { class: "panel forehead-notice", attrs: { role: "group", "aria-labelledby": "forehead-title" } }, this.title, this.body, this.ok);
    this.element.hidden = true;
    this.setShort(false);
  }

  // Told when OK is pressed, by a click or a tap.
  onOk(handler: () => void): void {
    this.ok.addEventListener("click", handler);
  }

  get isUp(): boolean {
    return this.up;
  }

  setUp(up: boolean): void {
    this.up = up;
    this.element.hidden = !up;
  }

  // Whether the body is the first sentence only.
  setShort(short: boolean): void {
    if (short === this.short) {
      return;
    }
    this.short = short;
    setText(this.body, short ? foreheadSentence() : fullText());
    this.found.clear();
  }

  // The sizes and the measurements taken with fonts that stood in for the real ones are not to be kept.
  forget(): void {
    this.found.clear();
  }

  // Stands the notice on a table in the view's own pixels, as wide as the strip and narrower until its corners are on the
  // felt, as ForeheadNoticeItem::setMetrics does.
  fit(fit: NoticeFit): Size {
    const style = this.element.style;
    style.setProperty("--nt", `${fit.title}px`);
    style.setProperty("--nb", `${fit.body}px`);
    const widest = Math.max(fit.widest, NARROWEST);
    const key = [this.short, fit.title, fit.body, widest, fit.reach].map((part) => (typeof part === "number" ? Math.round(part * 10) / 10 : part)).join(" ");
    let size = this.found.get(key);
    if (size === undefined) {
      size = this.narrowed(widest, fit.reach);
      this.found.set(key, size);
    }
    style.width = `${size.w}px`;
    style.left = `${fit.centre.x}px`;
    style.top = `${fit.centre.y}px`;
    return size;
  }

  private narrowed(widest: number, reach: number): Size {
    let width = widest;
    let height = this.heightAt(width);
    while (width > NARROWEST && Math.hypot(width / 2, height / 2) > reach) {
      width -= NARROW_STEP;
      height = this.heightAt(width);
    }
    return { w: width, h: height };
  }

  private heightAt(width: number): number {
    this.element.style.width = `${width}px`;
    return this.element.offsetHeight;
  }

  // The phone's table: sizes from the stylesheet, `width` units wide. The height is what the words make it, so the layout can
  // find the place that has room for the whole notice.
  measure(width: number): Size {
    const style = this.element.style;
    style.removeProperty("--nt");
    style.removeProperty("--nb");
    const key = `phone ${this.short} ${width}`;
    let size = this.found.get(key);
    if (size === undefined) {
      size = { w: width, h: this.heightAt(width) };
      this.found.set(key, size);
    }
    style.width = `${width}px`;
    return size;
  }

  // The phone's notice, by its middle.
  stand(centre: Point): void {
    this.element.style.left = `${centre.x}px`;
    this.element.style.top = `${centre.y}px`;
  }
}
