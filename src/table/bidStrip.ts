import { el, setAttr, setText, stamp } from "../dom/el";
import { t } from "../i18n/t";
import { translateGendered, yourGender, type Gendered } from "../i18n/person";
import type { TableModel } from "../play/model";
import { rowHasWords, type RowForm } from "./geometry/phone";
import { centre, fitBox, handTop, stage, trumpTraySize, type Point, type Rect, type Size } from "./space";

// The bid strip, src/table/BidStripItem.cpp: a panel while you bid, which offers every bid from 0 to the
// most the hand allows. The desktop's table puts it between the tray and your hand; the phone's puts it in a
// row over your hand, with "Your bid" beside the bids and the note on how the bids stand, or which one you may not make,
// left to a screen reader.

// "You bid last", which Romanian says as a man or as a woman: "Licitezi ultimul", "Licitezi ultima".
const YOU_BID_LAST: Gendered = {
  male: {
    source: "You bid last. %1 would make the bids add up to %2, and somebody has to be wrong.",
    comment: "about you, a man",
  },
  female: {
    source: "You bid last. %1 would make the bids add up to %2, and somebody has to be wrong.",
    comment: "about you, a woman",
  },
};

export interface Fields {
  question: string;
  note: string;
  // The most you may bid: the number of tricks, which is the number of cards in the hand.
  highest: number;
  // The one bid you may not make, when you bid last: a forbidden bid of 0 is still forbidden.
  forbidden: number | null;
}

// What the strip asks, which is also what names it to a screen reader.
function questionText(): string {
  return t("bidstrip", "How many tricks will you take?");
}

// What the strip says, or null when there is no bid to ask for.
export function fieldsFor(model: TableModel): Fields | null {
  const prompt = model.prompt;
  if (prompt === null || prompt.kind !== "bet") {
    return null;
  }
  const highest = prompt.max;
  const fields: Fields = {
    question: questionText(),
    note: "",
    highest,
    forbidden: prompt.forbidden,
  };

  // The forbidden bid is only ever sent to the seat that closes the bidding, so its presence is the
  // fact, and the sentence can say so outright.
  if (prompt.forbidden !== null) {
    fields.note = translateGendered("bidstrip", YOU_BID_LAST, yourGender(model), [prompt.forbidden, highest]);
    return fields;
  }

  // Otherwise how the bids stand: the bids already in and what they add up to, against this round's
  // tricks, singular or plural on the trick count.
  const bids = [model.betsPlaced, model.betSum, highest];
  fields.note =
    highest === 1
      ? t("bidstrip", "%1 bid so far, totalling %2 of %3 trick.", bids)
      : t("bidstrip", "%1 bid so far, totalling %2 of %3 tricks.", bids);
  return fields;
}

// Whether the strip offers this bid. A forbidden bid of zero is still forbidden, which is why this
// tests that there is one and not its value: zero is a legal bid.
export function offers(fields: Pick<Fields, "highest" | "forbidden">, bet: number): boolean {
  return bet >= 0 && bet <= fields.highest && !(fields.forbidden !== null && fields.forbidden === bet);
}

// The shapes the desktop's strip takes: with its question, bids only, or bids only below the table. A
// finger enlarges the strip, and where it is then too tall for the room between the tray and your hand it
// drops its question, and where it is still too tall it stands under the table.
export type StripForm = "question" | "bids" | "below";

// Table units the strip must have to spare, in all, before it counts as fitting its room.
export const STRIP_SPARE = 12;

// How far under the fit box's foot, or your card's where that is lower, the strip stands when it is below the table, in
// table units.
export const STRIP_BELOW_GAP = 24;

// How far apart the desktop's strip has its bids, a bid and the gap after it, in table units.
const DESKTOP_BID_PITCH = 52;
const DESKTOP_BID_GAP = 8;

// The least room at each side: table units between the strip's edge and its bids, and pixels between the
// window's edge and the strip. The stylesheet's max-width has the pixels too.
const BIDS_AIR = 12;
const STRIP_AIR = 4;

// How far apart a finger's bids are drawn, in pixels: 44, or less on a phone too narrow for all of them.
export function fingerPitchFor(bids: number, width: number): number {
  const strip = bids * DESKTOP_BID_PITCH - DESKTOP_BID_GAP + 2 * BIDS_AIR;
  return Math.min(44, ((width - 2 * STRIP_AIR) * DESKTOP_BID_PITCH) / strip);
}

export interface StripFacts {
  seatCount: number;
  // The strip's height as laid out, which its enlargement does not change: with the question, and without.
  heights: { question: number; bids: number };
  // How much the stylesheet draws the strip and the hand larger than the table's scale, 1 under a mouse.
  strip: number;
  hand: number;
  // Your card's foot, in table units.
  foot: number;
}

// The room for the strip: from the tray's foot to the top of your hand, which a finger enlarges about
// the table's foot.
function roomFor(seatCount: number, hand: number): { top: number; bottom: number } {
  return { top: centre.y + trumpTraySize(seatCount).h / 2, bottom: stage.h - (stage.h - handTop) * hand };
}

export function stripFormFor(facts: StripFacts): StripForm {
  const room = roomFor(facts.seatCount, facts.hand);
  const fits = (height: number) => height * facts.strip + STRIP_SPARE <= room.bottom - room.top;
  if (fits(facts.heights.question)) {
    return "question";
  }
  return fits(facts.heights.bids) ? "bids" : "below";
}

// Where the top of the strip's box is for this form. The strip is enlarged about its middle, so it is
// the middle that stands in the middle of the room, or the enlarged strip's top that stands the gap
// under the table.
export function stripTopFor(form: StripForm, facts: StripFacts): number {
  const height = form === "question" ? facts.heights.question : facts.heights.bids;
  if (form === "below") {
    return Math.max(fitBox.y + fitBox.h, facts.foot) + STRIP_BELOW_GAP + (height * facts.strip) / 2 - height / 2;
  }
  const room = roomFor(facts.seatCount, facts.hand);
  return (room.top + room.bottom) / 2 - height / 2;
}

export class BidStrip {
  readonly element: HTMLElement;
  private readonly question = el("div", { class: "bid-question" });
  // "Your bid", which stands in the phone's row where the question does on the desktop's.
  private readonly label = el("div", { class: "bid-label", attrs: { "aria-hidden": "true" }, text: t("bidstrip", "Your bid") });
  private readonly row = el("div", { class: "bid-row" });
  private readonly note = el("div", { class: "bid-note" });
  private placed: (Rect & { form: RowForm }) | null = null;
  private readonly buttons: HTMLButtonElement[] = [];
  private onBid: (bet: number) => void = () => undefined;
  private onFocus: (bet: number) => void = () => undefined;
  private fields: Fields | null = null;
  // The bid picked with the keys, which is lit as the one under the cursor is.
  private selected: number | null = null;

  constructor() {
    this.question.id = "bid-question";
    this.element = el("div", { class: "panel bidstrip", attrs: { role: "group", "aria-labelledby": "bid-question" } }, this.question, this.label, this.row, this.note);
    this.element.hidden = true;
    stamp(this.element);
    // Where no row places it, the strip is the desktop's, which has no note.
    this.place(null);
  }

  // Told which bid was chosen.
  setHandler(onBid: (bet: number) => void): void {
    this.onBid = onBid;
  }

  // Told which bid took the keyboard, if it is offered, so that Tab picks as an arrow does.
  setFocusHandler(onFocus: (bet: number) => void): void {
    this.onFocus = onFocus;
  }

  // Lights the picked bid, and puts the keyboard on it when asked.
  select(bet: number | null, focus = false): void {
    this.selected = bet;
    this.paintSelection();
    if (focus && bet !== null) {
      this.buttons[bet]?.focus({ preventScroll: true });
    }
  }

  private paintSelection(): void {
    this.buttons.forEach((button, bet) => {
      const offered = !button.disabled && !button.hidden;
      button.classList.toggle("selected", bet === this.selected && offered);
      // A bid that is offered is a button that is pressed when it is the pick, which a screen reader says.
      if (offered) {
        button.setAttribute("aria-pressed", String(bet === this.selected));
      } else {
        button.removeAttribute("aria-pressed");
      }
    });
  }

  private button(bet: number): HTMLButtonElement {
    while (this.buttons.length <= bet) {
      const number = this.buttons.length;
      const button = el("button", { class: "opt", attrs: { type: "button" }, data: { bid: String(number) }, text: String(number) });
      button.addEventListener("click", () => {
        if (this.fields !== null && offers(this.fields, number)) {
          this.onBid(number);
        }
      });
      button.addEventListener("focus", () => {
        if (this.fields !== null && offers(this.fields, number)) {
          this.onFocus(number);
        }
      });
      this.buttons.push(button);
      this.row.append(button);
    }
    return this.buttons[bet];
  }

  // Draws the strip as the phone's row, in the room the layout gives it, or as the desktop's on the felt, as the stylesheet
  // puts it, for none.
  place(box: (Rect & { form: RowForm }) | null): void {
    this.placed = box;
    const style = this.element.style;
    if (box === null) {
      for (const name of ["left", "top", "width", "height", "transform", "translate", "scale"] as const) {
        style[name] = "";
      }
      this.element.removeAttribute("data-row");
      this.note.hidden = true;
      this.setForm("question");
      return;
    }
    this.setForm(null);
    setAttr(this.element, "data-row", box.form);
    this.showWords();
    // The box is the most room the row takes, nine bids; it is as wide as the bids offered, about the middle of the box.
    style.left = `${box.x + box.w / 2}px`;
    style.top = `${box.y}px`;
    style.width = "";
    style.height = `${box.h}px`;
    style.transform = "";
    this.note.hidden = false;
  }

  private showWords(): void {
    this.label.hidden = this.placed !== null && this.fields !== null && !rowHasWords(this.placed.form, this.fields.highest + 1);
  }

  // The desktop's strip with or without its question. A question that is not drawn is still what names the
  // strip to a screen reader. The phone's row has no forms.
  private setForm(form: StripForm | null): void {
    setAttr(this.element, "data-form", form);
    this.question.classList.toggle("sr-only", form === "bids" || form === "below");
  }

  // Stands the strip where a laid-out table has it: its middle at `middle` in table units, drawn `scale` times its
  // own size about it, with or without its question. None gives the strip back to the table's own scale.
  stand(laid: { middle: Point; scale: number; question: boolean } | null): void {
    const style = this.element.style;
    if (laid === null) {
      this.place(null);
      return;
    }
    this.placed = null;
    this.setForm(laid.question ? "question" : "bids");
    style.left = `${laid.middle.x}px`;
    style.top = `${laid.middle.y}px`;
    style.translate = "-50% -50%";
    style.scale = String(laid.scale);
    style.removeProperty("transform");
  }

  // How much the stylesheet draws the strip larger than the table's scale: 1 where it does not, as under a
  // mouse.
  enlargement(): number {
    const scale = getComputedStyle(this.element).scale;
    const value = scale === "none" ? 1 : parseFloat(scale);
    return Number.isFinite(value) ? value : 1;
  }

  // Chooses the desktop's strip's form for the room it has, and stands it there. `hand` is how much the
  // stylesheet enlarges your hand, and `foot` is your card's foot in table units.
  fit(seatCount: number, hand: number, foot: number): void {
    if (this.placed !== null || this.element.hidden || this.fields === null) {
      return;
    }
    this.element.style.setProperty("--pitch", String(fingerPitchFor(this.fields.highest + 1, window.innerWidth)));
    // Each form's height, as the stylesheet lays it out.
    this.setForm("question");
    const question = this.element.offsetHeight;
    this.setForm("bids");
    const bids = this.element.offsetHeight;
    const facts = { seatCount, heights: { question, bids }, strip: this.enlargement(), hand, foot };
    const form = stripFormFor(facts);
    this.setForm(form);
    this.element.style.top = `${stripTopFor(form, facts)}px`;
  }

  // The strip at its largest, with its question and without, in its own units: the table is laid out for the
  // most room it takes. It is drawn in `parent` unseen and taken away again.
  static largest(parent: HTMLElement): { question: Size; bids: Size } {
    const probe = new BidStrip();
    probe.show({ question: questionText(), note: "", highest: 8, forbidden: null });
    probe.element.style.visibility = "hidden";
    probe.element.classList.add("measured");
    parent.append(probe.element);
    const sizeIn = (form: StripForm): Size => {
      probe.setForm(form);
      return { w: probe.element.offsetWidth, h: probe.element.offsetHeight };
    };
    const sizes = { question: sizeIn("question"), bids: sizeIn("bids") };
    probe.element.remove();
    return sizes;
  }

  update(model: TableModel | null): void {
    this.show(model === null ? null : fieldsFor(model));
  }

  private show(fields: Fields | null): void {
    this.fields = fields;
    this.element.hidden = fields === null;
    if (fields === null) {
      return;
    }
    setText(this.question, fields.question);
    setText(this.note, fields.note);
    for (let bet = 0; bet <= fields.highest; bet++) {
      const button = this.button(bet);
      button.hidden = false;
      button.disabled = !offers(fields, bet);
    }
    for (let bet = fields.highest + 1; bet < this.buttons.length; bet++) {
      this.buttons[bet].hidden = true;
    }
    this.showWords();
    this.paintSelection();
  }
}
