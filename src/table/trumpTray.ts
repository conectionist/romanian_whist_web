import { woodUrl } from "../assets/assets";
import { el, setAttr, setText, stamp } from "../dom/el";
import { t } from "../i18n/t";
import type { Card } from "../net/protocol";
import { CardView } from "./card";
import { cardNameFor } from "./cardNames";
import { centre, playedCardHeight, trumpTrayAir, trumpTrayFrame, trumpTraySize, z, type Rect } from "./space";

// The trump's tray in the middle of the felt, src/table/TrumpTrayItem.cpp: a wooden frame round a dark
// floor, the trump in it at a played card's size, and a sash with the tray's name across its corner. The
// tray is not a card of the trick, so the trump cannot be taken for one.

// The words on the sash, and the words cut in the floor, which the trump covers in every round but the
// round of 8.
export function sashWord(): string {
  return t("trumptray", "Trump", [], { comment: "The word on the trump tray's sash." });
}

export function floorText(): string {
  return t("trumptray", "No trump in rounds of 8", [], { comment: "Cut in the trump tray's floor, shown when it is empty." });
}

// The text with a non-breaking space before every number, so that a number never starts a line and "8"
// stays with the word before it.
export function keepNumbersApart(text: string): string {
  return text.replace(/ (?=\d+(?: |$))/g, "\u00a0");
}

// The tray's lengths that shrink with the cards at five or six players: the letters, the sash and where
// they stand. The air, the frame, the corner radii and the line widths do not.
export function trayScale(seatCount: number): number {
  return playedCardHeight(seatCount) / playedCardHeight(4);
}

// How wide a line of the floor's words may be: the floor, less the air and 13 either side, which keeps
// the words clear of the card's sides.
export function floorRoom(seatCount: number): number {
  const floor = trumpTraySize(seatCount).w - 2 * trumpTrayFrame;
  return floor - 2 * (trumpTrayAir + 13 * trayScale(seatCount));
}

// The floor's words on the phone's table, whose tray is too small for the long ones.
export function shortFloorText(): string {
  return t("trumptray", "No trump", [], { comment: "In the phone's trump tray when there is no trump." });
}

// The seats whose tray the phone draws smaller.
const PHONE_SEATS = 4;

export class TrumpTray {
  readonly element: HTMLElement;
  private readonly words = el("div", { class: "tray-words", attrs: { "aria-hidden": "true" }, text: keepNumbersApart(floorText()) });
  private readonly card = new CardView("played");
  private seats = 0;

  constructor() {
    const word = el("span", { class: "sash-word", text: sashWord() });
    const sash = el(
      "div",
      { class: "tray-sash", attrs: { "aria-hidden": "true" } },
      el("div", { class: "sash-cast" }, el("div", { class: "sash-band" }, word)),
    );
    this.element = el("div", { class: "trump-tray", attrs: { role: "img" } }, el("div", { class: "tray-floor" }), this.words, this.card.element, sash);
    this.element.style.zIndex = String(z.trumpTray);
    this.element.style.setProperty("--wood-texture", `url("${woodUrl}")`);
    this.element.hidden = true;
    stamp(this.element);
  }

  // Draws the tray for a table of this many seats, with the round's trump, or the floor's words for none.
  update(seatCount: number, trump: Card | null): void {
    if (seatCount !== this.seats) {
      this.seats = seatCount;
      const size = trumpTraySize(seatCount);
      const style = this.element.style;
      style.left = `${centre.x - size.w / 2}px`;
      style.top = `${centre.y - size.h / 2}px`;
      style.width = `${size.w}px`;
      style.height = `${size.h}px`;
      style.setProperty("--k", String(trayScale(seatCount)));
      // The letters are spaced 2.2 apart, and the spacing after the last one is room the line may use.
      this.words.style.width = `${floorRoom(seatCount) + 2.2 * trayScale(seatCount)}px`;
      this.card.setHeight(playedCardHeight(seatCount));
      this.card.placeAt({ x: size.w / 2, y: size.h / 2, rotation: 0 });
    }
    this.element.hidden = false;
    if (trump === null) {
      this.card.hide();
    } else {
      this.card.setCard(trump);
      this.card.show();
    }
    this.words.hidden = trump !== null;
    // One name for the whole tray: its sash and floor are lettering, and the card is named by it.
    setAttr(this.element, "aria-label", trump === null ? floorText() : t("announce", "Trump: %1", [cardNameFor(trump)]));
  }

  // Draws the tray in this box on the phone's table, in the window's own units: the desktop's tray made smaller, with words
  // and a sash large enough to read.
  updateSmall(box: Rect, trump: Card | null): void {
    this.seats = 0;
    this.update(PHONE_SEATS, trump);
    this.seats = 0;
    const size = trumpTraySize(PHONE_SEATS);
    const style = this.element.style;
    style.left = `${box.x + (box.w - size.w) / 2}px`;
    style.top = `${box.y + (box.h - size.h) / 2}px`;
    style.transform = `scale(${box.w / size.w})`;
    this.element.classList.add("small");
    this.element.classList.toggle("empty", trump === null);
    setText(this.words, shortFloorText());
    this.words.style.width = `${size.w - 2 * trumpTrayFrame}px`;
  }

  // Gives the tray back to the desktop's table, which sizes it from its seats.
  leaveSmall(): void {
    this.element.classList.remove("small", "empty");
    this.element.style.transform = "";
    setText(this.words, keepNumbersApart(floorText()));
  }

  hide(): void {
    this.element.hidden = true;
  }
}
