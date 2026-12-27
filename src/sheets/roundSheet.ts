import { el, setText } from "../dom/el";
import { t } from "../i18n/t";
import type { RoundResult, RoundSeatResult } from "../net/protocol";
import { DASH } from "../table/hudText";
import { cardsText, roundTypeText } from "../table/roundText";
import type { Sheet } from "./layer";
import { SheetButton, SheetTable, actions, joinNames, sheetNumber, type Tone, type TableFields } from "./parts";
import { genderOf, nameOf, type Seating } from "./seating";

// The round sheet, src/ui/RoundSheet.cpp: what the round just scored was worth, per seat.

// "Round 7 · 6 cards · Normal": the three facts that identify a round, as the scoreboard says them.
export function titleFor(result: RoundResult): string {
  return t("roundsheet", "Round %1 · %2 · %3", [result.index + 1, cardsText(result.tricks), roundTypeText(result.type)]);
}

// What a seat's result reads, "34 +6 → 40": the total before the round, what the round scored and the total
// after it, two totals that mean different things either side of the scoring.
export interface ResultParts {
  before: string;
  score: string;
  after: string;
}

export function resultFor(seat: RoundSeatResult): ResultParts {
  return { before: sheetNumber(seat.total), score: roundScoreFor(seat), after: sheetNumber(seat.total + seat.roundScore) };
}

// A score with its sign, which is what carries the meaning: the colour only makes it quick.
export function signedScore(value: number): string {
  return value > 0 ? `+${value}` : sheetNumber(value);
}

export function roundScoreFor(seat: RoundSeatResult): string {
  return signedScore(seat.roundScore);
}

export function toneFor(seat: RoundSeatResult): Tone {
  if (seat.roundScore > 0) {
    return "good";
  }
  return seat.roundScore < 0 ? "bad" : "plain";
}

// The engine pays 10 on the fifth exact bid or miss in a row, and a player cannot see it coming
// without counting rounds, so a seat on four is told.
const PAYOUT = 10;
const WARN_AT = 4;

// One line for each seat on four, in table order. Silent when the next round deals one card, which
// neither adds to a run nor breaks one, so there is no fifth to reach.
export function streakWarnings(result: RoundResult, seating: Seating): string[] {
  if (!result.nextCountsForStreaks) {
    return [];
  }
  const lines: string[] = [];
  result.seats.forEach((seat, index) => {
    const name = nameOf(seating, index);
    if (seat.losses === WARN_AT) {
      lines.push(t("roundsheet", "%1 has missed four in a row - a fifth costs %2.", [name, PAYOUT]));
    }
    if (seat.wins === WARN_AT) {
      lines.push(t("roundsheet", "%1 has hit four in a row - a fifth is worth %2.", [name, PAYOUT]));
    }
  });
  return lines;
}

export interface RoundFields {
  title: string;
  table: TableFields;
  warnings: string[];
}

// What the names' column takes, with its padding: the desktop's room for about fifteen letters.
const NAME_ROOM = 150;

export function fieldsFor(result: RoundResult, seating: Seating): RoundFields {
  return {
    title: titleFor(result),
    table: {
      columns: [
        { heading: t("roundsheet", "Player"), align: "left", widest: NAME_ROOM },
        { heading: t("roundsheet", "Bid"), align: "center" },
        { heading: t("roundsheet", "Taken"), align: "center" },
        { heading: t("roundsheet", "Result"), align: "center" },
      ],
      // Your own name in bold: a table of names is read by finding your own first. A dash for a seat
      // that never bid. Only the round's score has a colour: the totals either side of it are plain.
      rows: result.seats.map((seat, index) => {
        const parts = resultFor(seat);
        return [
          { text: nameOf(seating, index), strong: seating.you === index },
          { text: seat.bet === null ? DASH : String(seat.bet) },
          { text: String(seat.won) },
          { lead: `${parts.before} `, text: parts.score, tail: ` → ${parts.after}`, tone: toneFor(seat) },
        ];
      }),
    },
    warnings: streakWarnings(result, seating),
  };
}

// Who the round hold waits for, and for how long, as the sheet says it: "Waiting for Ana and Bogdan: 23
// s". Nothing when it waits for nobody in particular, as in a watched solo game, or has no deadline.
export function holdNote(waitingFor: readonly number[], seating: Seating, secondsLeft: number | null): string {
  if (waitingFor.length === 0) {
    return "";
  }
  const who = joinNames(waitingFor.map((seat) => nameOf(seating, seat)));
  const seconds = secondsLeft === null ? null : Math.max(0, Math.ceil(secondsLeft));
  const women = waitingFor.every((seat) => genderOf(seating, seat) === "female");
  if (waitingFor.length === 1) {
    return waitingText(who, seconds, women ? "woman" : "man");
  }
  return waitingText(who, seconds, women ? "women" : "several");
}

// Whom the hold waits for, in the sentence that agrees with them: Romanian says him, her, them with a
// man among them, or them, of one man, one woman, several people or several women.
function waitingText(who: string, seconds: number | null, people: "man" | "woman" | "several" | "women"): string {
  switch (people) {
    case "man":
      return seconds === null
        ? t("online", "Waiting for %1.", [who], { comment: "about a man" })
        : t("online", "Waiting for %1: %2 s", [who, seconds], { comment: "about a man" });
    case "woman":
      return seconds === null
        ? t("online", "Waiting for %1.", [who], { comment: "about a woman" })
        : t("online", "Waiting for %1: %2 s", [who, seconds], { comment: "about a woman" });
    case "women":
      return seconds === null
        ? t("online", "Waiting for %1.", [who], { comment: "about several women" })
        : t("online", "Waiting for %1: %2 s", [who, seconds], { comment: "about several women" });
    case "several":
      return seconds === null
        ? t("online", "Waiting for %1.", [who], { comment: "about several, a man among them" })
        : t("online", "Waiting for %1: %2 s", [who, seconds], { comment: "about several, a man among them" });
  }
}

export interface RoundActions {
  history(): void;
  continueRound(): void;
}

export class RoundSheet implements Sheet {
  readonly element: HTMLElement;
  private readonly title = el("h2", { class: "sheet-title" });
  private readonly table = new SheetTable();
  private readonly warning = el("div", { class: "sheet-note streak", attrs: { role: "status" } });
  private readonly history = new SheetButton(t("roundsheet", "Round history"), "quiet", "history");
  private readonly continueButton = new SheetButton(t("roundsheet", "Continue"), "primary", "continue");
  private readonly hold = el("div", { class: "sheet-note hold", attrs: { role: "status" } });

  constructor(handlers: RoundActions) {
    this.table.element.classList.add("sheet-after-head");
    this.element = el(
      "section",
      { class: "sheet", data: { sheet: "round" }, attrs: { role: "dialog", "aria-modal": "true", "aria-labelledby": "sheet-round-title" } },
      this.title,
      this.table.element,
      this.warning,
      this.hold,
      actions(this.history, this.continueButton),
    );
    this.title.id = "sheet-round-title";
    this.history.onClick(handlers.history);
    this.continueButton.onClick(handlers.continueRound);
  }

  // `waiting` says who the game waits for at an online table and for how long: nothing in a solo game.
  update(fields: RoundFields, options: { continueDisabled: boolean; waiting?: string }): void {
    setText(this.hold, options.waiting ?? "");
    this.hold.hidden = (options.waiting ?? "") === "";
    setText(this.title, fields.title);
    this.table.update(fields.table);
    setText(this.warning, fields.warnings.join("\n"));
    this.warning.hidden = fields.warnings.length === 0;
    this.continueButton.disabled = options.continueDisabled;
  }

  focusDefault(): void {
    this.continueButton.focus();
  }
}
