import { el, setAttr, setText, stamp } from "../dom/el";
import { renderRuns, textOf, type Line } from "../dom/runs";
import { t } from "../i18n/t";
import type { TableModel } from "../play/model";
import type { Size } from "./space";
import { cardsText, isCalledOut, roundText, roundTypeText } from "./roundText";

// The round panel, src/table/RoundPanelItem.cpp: the round, the cards dealt and the round type, and how
// the bids stand. The scaled table's scores sheet shows the bid line alone, above its rows.

export interface Header {
  round: string;
  dealt: string;
  roundType: string;
  calledOut: boolean;
}

// "6 cards dealt", or "1 card dealt": two strings and not a plural form, so each is a line of a catalogue.
export function dealtText(trickCount: number): string {
  return trickCount === 1 ? t("roundpanel", "1 card dealt") : t("roundpanel", "%1 cards dealt", [trickCount]);
}

export function headerFor(model: TableModel): Header {
  return {
    round: roundText(model.roundNumber, model.roundCount),
    dealt: dealtText(model.trickCount),
    roundType: roundTypeText(model.roundType),
    calledOut: isCalledOut(model.roundType),
  };
}

// The tension's four sentences: while the bids come in, then over, under or even.
export type Tension = "soFar" | "over" | "under" | "even";

// One of them with its numbers in, the bid total bold. `difference` is the "by" of over and under,
// and unused by the others; `oneTrick` picks the singular.
export function tensionText(form: Tension, bids: string, tricks: string, difference: string, oneTrick: boolean): Line {
  let sentence: string;
  switch (form) {
    case "soFar":
      sentence = oneTrick ? t("roundpanel", "Bids so far: %1 of %2 trick") : t("roundpanel", "Bids so far: %1 of %2 tricks");
      break;
    case "over":
      sentence = oneTrick
        ? t("roundpanel", "Bids total %1 for %2 trick: over by %3")
        : t("roundpanel", "Bids total %1 for %2 tricks: over by %3");
      break;
    case "under":
      sentence = oneTrick
        ? t("roundpanel", "Bids total %1 for %2 trick: under by %3")
        : t("roundpanel", "Bids total %1 for %2 tricks: under by %3");
      break;
    case "even":
      sentence = oneTrick ? t("roundpanel", "Bids total %1 for %2 trick") : t("roundpanel", "Bids total %1 for %2 tricks");
      break;
  }
  const by = form === "over" || form === "under";

  return boldBids(sentence, bids, tricks, by ? difference : null);
}

// A sentence with the bid total bold: %1 is swapped for a character no translation holds, the rest is filled in by
// name (a translation may leave %2 or %3 out), and the sentence is split at the character.
function boldBids(template: string, bids: string, tricks: string, difference: string | null): Line {
  const cut = "\uE000";
  let sentence = template.replace("%1", cut).replace("%2", tricks);
  if (difference !== null) {
    sentence = sentence.replace("%3", difference);
  }
  const at = sentence.indexOf(cut);
  if (at < 0) {
    return [{ text: sentence }];
  }
  const line: Line = [];
  if (at > 0) {
    line.push({ text: sentence.slice(0, at) });
  }
  line.push({ text: bids, strong: true });
  if (at + 1 < sentence.length) {
    line.push({ text: sentence.slice(at + 1) });
  }
  return line;
}

// "Bids 4 of 7", the compact form's line: the bid total bold.
export function bidsText(bids: string, tricks: string): Line {
  return boldBids(t("roundpanel", "Bids %1 of %2"), bids, tricks, null);
}

// How the bids stand: over or under once every bid is in. The forbidden bid means the total never
// equals the tricks once the last bid is made, but the sentence says nothing wrong if it ever does.
export function tensionFor(model: TableModel): Line {
  const tricks = model.trickCount;
  const bids = model.betSum;
  const text = (form: Tension, difference: number) =>
    tensionText(form, String(bids), String(tricks), String(difference), tricks === 1);

  if (model.betsPlaced < model.seats.length) {
    return text("soFar", 0);
  }
  if (bids > tricks) {
    return text("over", bids - tricks);
  }
  if (bids < tricks) {
    return text("under", tricks - bids);
  }
  return text("even", 0);
}

// The four sentences at their widest, in the font's widest digits, so the panel's width never changes
// as the bids come in: a total and a difference of two digits at most, and one digit of tricks.
export function widestTensions(widestDigit: string, widestBoldDigit: string): string[] {
  const one = widestDigit;
  const two = widestDigit.repeat(2);
  const boldOne = widestBoldDigit;
  const boldTwo = widestBoldDigit.repeat(2);
  return [
    textOf(tensionText("soFar", boldTwo, one, "", false)),
    textOf(tensionText("over", boldTwo, one, two, false)),
    textOf(tensionText("under", boldOne, one, one, false)),
    textOf(tensionText("even", boldOne, one, "", false)),
  ];
}

let context: CanvasRenderingContext2D | null | undefined;

// The widest of the ten digits in a face, which the tension's proportional figures are measured in:
// a 0 and a 4 are wider than an 8 in Alegreya Sans.
function widestDigit(font: string): string {
  if (context === undefined) {
    context = document.createElement("canvas").getContext("2d");
  }
  if (context === null) {
    return "8";
  }
  context.font = font;
  let widest = "0";
  for (const digit of "123456789") {
    if (context.measureText(digit).width > context.measureText(widest).width) {
      widest = digit;
    }
  }
  return widest;
}

// The line of how the bids stand, and the four sentences at their widest in a box with no height, so that a
// panel that holds it is never narrower than the widest.
export class BidLine {
  readonly element: HTMLElement;
  private readonly line = el("div", { class: "rp-tension" });
  private readonly sizers = el("div", { class: "rp-sizers", attrs: { "aria-hidden": "true" } });
  private last = "";

  constructor() {
    this.element = el("div", { class: "rp-bid" }, this.line, this.sizers);
    this.measure();
  }

  // The widest sentences, in the digits this face has the widest of. Measured again once the face has
  // loaded.
  measure(): void {
    const plain = widestDigit('400 14.5px "Alegreya Sans", "Gill Sans", "Segoe UI", sans-serif');
    const bold = widestDigit('700 14.5px "Alegreya Sans", "Gill Sans", "Segoe UI", sans-serif');
    this.sizers.replaceChildren(...widestTensions(plain, bold).map((text) => el("div", { text })));
  }

  update(model: TableModel): void {
    const tension = tensionFor(model);
    const now = JSON.stringify(tension);
    if (now !== this.last) {
      this.last = now;
      renderRuns(this.line, tension);
    }
  }
}

// How the compact form's round panel is drawn: its parts on one line, or the round over the cards and the bids.
export type RoundForm = "line" | "lines";

// The compact form of the round panel, drawn in place of the desktop's three lines, which stay in the panel for a screen
// reader. Where it is on two lines a round that is called out says so after the round's number.
class CompactRound {
  readonly element: HTMLElement;
  private readonly round = el("span", { class: "rpc-round" });
  private readonly called = el("span", { class: "rpc-called" });
  private readonly cards = el("span", { class: "rpc-cards" });
  private readonly type = el("span", { class: "rpc-type" });
  private readonly bidsLine = el("span", { class: "rpc-line" });
  private readonly bidsSizer = el("span", { class: "rpc-sizer", attrs: { "aria-hidden": "true" } });
  private last = "";

  constructor() {
    this.element = el(
      "div",
      { class: "rp-compact", attrs: { "aria-hidden": "true" } },
      el("span", { class: "rpc-head" }, this.round, this.called),
      el("span", { class: "rpc-kind" }, this.cards, el("span", { class: "rpc-dot", text: "\u00b7" }), this.type),
      el("span", { class: "rpc-bids" }, this.bidsLine, this.bidsSizer),
    );
  }

  // The widest bids line, in the digits this face has the widest of: a total of two digits over a count of one.
  measure(plain: string, bold: string): void {
    setText(this.bidsSizer, textOf(bidsText(bold.repeat(2), plain)));
  }

  update(model: TableModel, header: Header): void {
    setText(this.round, header.round);
    setText(this.cards, cardsText(model.trickCount));
    setText(this.type, header.roundType);
    this.type.classList.toggle("called", header.calledOut);
    setText(this.called, header.calledOut ? ` \u00b7 ${header.roundType}` : "");
    this.called.classList.toggle("called", header.calledOut);
    const bids = bidsText(String(model.betSum), String(model.trickCount));
    const now = JSON.stringify(bids);
    if (now !== this.last) {
      this.last = now;
      renderRuns(this.bidsLine, bids);
    }
  }
}

export class RoundPanel {
  readonly element: HTMLElement;
  private readonly round = el("div", { class: "rp-round" });
  private readonly dealt = el("span");
  private readonly type = el("span", { class: "rp-type" });
  private readonly bids = new BidLine();
  private readonly compact = new CompactRound();
  private said = "";

  constructor() {
    this.element = el(
      "div",
      { class: "panel roundpanel" },
      this.round,
      el("div", { class: "rp-sub" }, this.dealt, " · ", this.type),
      this.bids.element,
      this.compact.element,
    );
    stamp(this.element);
  }

  measure(): void {
    this.bids.measure();
    const font = (weight: number) => `${weight} 15px "Alegreya Sans", "Gill Sans", "Segoe UI", sans-serif`;
    this.compact.measure(widestDigit(font(400)), widestDigit(font(700)));
  }

  // Draws the panel as the compact form on one line or two, or as the desktop's.
  setForm(form: RoundForm | null): void {
    setAttr(this.element, "data-form", form);
  }

  // How large the panel is in this form, in its own units: the layout counts on it, whichever form it is in now.
  sizeIn(form: RoundForm | null): Size {
    const was = this.element.getAttribute("data-form");
    this.setForm(form);
    const size = { w: this.element.offsetWidth, h: this.element.offsetHeight };
    setAttr(this.element, "data-form", was);
    return size;
  }

  // Draws the panel for the model, and says whether its heading changed: the panel's size follows the heading.
  update(model: TableModel): boolean {
    const header = headerFor(model);
    setText(this.round, header.round);
    setText(this.dealt, header.dealt);
    setText(this.type, header.roundType);
    this.type.classList.toggle("called", header.calledOut);
    this.bids.update(model);
    this.compact.update(model, header);
    const said = `${header.round}|${header.dealt}|${header.roundType}`;
    const changed = said !== this.said;
    this.said = said;
    return changed;
  }
}
