import { el, setAttr, setText, stamp } from "../dom/el";
import { icon } from "../dom/icons";
import { renderRuns, renderSuited, textOf, type Line } from "../dom/runs";
import { t } from "../i18n/t";
import type { TableModel } from "../play/model";
import { cardsText, isCalledOut, roundText, roundTypeText } from "./roundText";
import { bidsText, widestDigit } from "./roundPanel";
import { fieldsFor as trickFields } from "./trickPanel";
import type { Rect, Size } from "./space";
import { z } from "./space";

// What the phone's table draws besides the table: the round chip at the top right, which opens the scores, and the line above
// your hand that says what to do.

// The line above your hand says what to do, in the voice of the trick panel's prompt. Null when there is nothing to do: the
// bids are asked for, and between turns the table shows whose it is.
export function promptLineFor(model: TableModel): Line | null {
  if (model.prompt?.kind === "bet") {
    return null;
  }
  const yours = model.humanSeat >= 0 && model.activeSeat === model.humanSeat && model.phase === "playing";
  return yours ? trickFields(model).prompt : null;
}

// What the round chip says: the round on its first line, and how many cards it has before the bids on the second. A round that
// is called out has its type there instead, in its own colour: it is always of one card, which the bids say too. The round
// stands alone because the chip's width is taken from the plates beside it.
export interface ChipLines {
  round: string;
  about: string;
  called: boolean;
  cards: string;
  bids: Line;
}

export function chipLinesFor(model: TableModel): ChipLines {
  const called = isCalledOut(model.roundType);
  const cards = cardsText(model.trickCount);
  return {
    round: roundText(model.roundNumber, model.roundCount),
    about: called ? roundTypeText(model.roundType) : cards,
    called,
    cards,
    bids: bidsText(String(model.betSum), String(model.trickCount)),
  };
}

// The chip as one sentence for a screen reader, which is also what says it opens the scores.
export function chipSentence(lines: ChipLines): string {
  const first = [lines.round, ...(lines.called ? [lines.about] : []), lines.cards].join(", ");
  return `${first}. ${textOf(lines.bids)}. ${t("scoreboard", "Scores")}`;
}

export class PhoneChip {
  readonly element: HTMLButtonElement;
  private readonly round = el("span", { class: "chip-line chip-first" });
  private readonly about = el("span", { class: "chip-about" });
  private readonly bids = el("span", { class: "chip-bids" });
  // The widest of what each line says, in a box with no height, so that the chip is never narrower than it and does not
  // change width as the bids come in.
  private readonly sizers = el("div", { class: "chip-sizers", attrs: { "aria-hidden": "true" } });
  private last = "";

  constructor(toggle: () => void) {
    this.element = el(
      "button",
      { class: "panel round-chip", attrs: { type: "button", "aria-controls": "edge-scores", "aria-expanded": "false" } },
      this.round,
      el("span", { class: "chip-line chip-second" }, this.about, el("span", { class: "chip-dot", text: " \u00b7 " }), this.bids),
      this.sizers,
    );
    this.element.addEventListener("click", toggle);
    stamp(this.element);
    this.measure();
  }

  // The widest lines, in the digits each face has the widest of. Measured again once the faces have loaded.
  measure(): void {
    const head = widestDigit('400 15px "Belleza", "Cinzel", Georgia, serif');
    const plain = widestDigit('400 13px "Alegreya Sans", "Gill Sans", "Segoe UI", sans-serif');
    const bold = widestDigit('700 13px "Alegreya Sans", "Gill Sans", "Segoe UI", sans-serif');
    const bids = (): HTMLElement => {
      const line = el("span", { class: "chip-bids" });
      renderRuns(line, bidsText(bold.repeat(2), plain));
      return line;
    };
    const abouts = [cardsText(1), cardsText(plain), roundTypeText("forehead"), roundTypeText("hidden")];
    this.sizers.replaceChildren(
      el("div", { class: "sized-first", text: roundText(head.repeat(2), head.repeat(2)) }),
      ...abouts.map((about) => el("div", { class: "sized-second" }, `${about} \u00b7 `, bids())),
    );
  }

  // Draws the chip for the model, and for whether the scores it opens are open.
  update(model: TableModel, expanded: boolean): void {
    const lines = chipLinesFor(model);
    const now = JSON.stringify(lines);
    setAttr(this.element, "aria-expanded", String(expanded));
    if (now === this.last) {
      return;
    }
    this.last = now;
    setText(this.round, lines.round);
    setText(this.about, lines.about);
    this.about.classList.toggle("called", lines.called);
    renderRuns(this.bids, lines.bids);
    setAttr(this.element, "aria-label", chipSentence(lines));
  }

  // How large the chip is, in its own units, or none while it is not drawn.
  size(): Size | null {
    const size = { w: this.element.offsetWidth, h: this.element.offsetHeight };
    return size.w > 0 && size.h > 0 ? size : null;
  }

  place(box: Rect): void {
    const style = this.element.style;
    style.left = `${box.x}px`;
    style.top = `${box.y}px`;
  }
}

// The tab of the scores' columns there is no room for: it shows them over whatever is beside the panel, and puts them away.
export class ColumnsTab {
  readonly element: HTMLButtonElement;
  private shown = false;

  constructor(private readonly onChange: () => void) {
    this.element = el("button", { class: "edge-tab columns-tab", attrs: { type: "button", "aria-label": t("scoreboard", "All columns"), "aria-controls": "edge-scores" } }, icon("chevron"));
    this.element.hidden = true;
    // As the panel's own tab does, a press with the mouse leaves the keyboard where it was.
    this.element.addEventListener("mousedown", (event) => event.preventDefault());
    this.element.addEventListener("click", () => {
      this.shown = !this.shown;
      this.onChange();
    });
  }

  // Whether the player has asked for every column.
  get showsAll(): boolean {
    return this.shown;
  }

  // Stands the tab in its box, or takes it away where every column shows anyway or the panel is shut. `held` says every column
  // shows for another reason than the player's asking.
  place(box: Rect | null, held = false): void {
    const shown = this.shown || held;
    this.element.hidden = box === null;
    setAttr(this.element, "aria-expanded", String(shown));
    this.element.dataset.points = shown ? "right" : "left";
    if (box !== null) {
      this.element.style.left = `${box.x}px`;
      this.element.style.top = `${box.y}px`;
    }
  }
}

// The line above your hand: what to do. It stands over the hand's lifted cards and under nothing.
export class PromptLine {
  readonly element: HTMLElement;
  private key = "";

  constructor() {
    this.element = el("div", { class: "panel prompt-line", attrs: { role: "status" } });
    this.element.hidden = true;
    this.element.style.zIndex = String(z.hud + 5);
    stamp(this.element);
  }

  // Says the line for the model in the box the layout gives it, or hides it. Its words are set again only when they change:
  // a line that is said, whose node is rewritten, is said again.
  update(model: TableModel | null, box: Rect | null): void {
    const line = model === null || box === null ? null : promptLineFor(model);
    this.element.hidden = line === null;
    if (line === null || box === null) {
      return;
    }
    const style = this.element.style;
    style.left = `${box.x + box.w / 2}px`;
    style.top = `${box.y}px`;
    style.height = `${box.h}px`;
    const key = JSON.stringify(line);
    if (key !== this.key) {
      this.key = key;
      renderSuited(this.element, textOf(line));
    }
  }
}
