import { el, setText } from "../dom/el";
import { t } from "../i18n/t";
import type { RoundResult, RoundSeatResult } from "../net/protocol";
import { DASH } from "../table/hudText";
import type { Sheet } from "./layer";
import { SheetButton, SheetTable, actions, sheetNumber, type Cell, type Mark, type Row, type TableFields } from "./parts";
import { nameOf, type Seating } from "./seating";

// The round history, src/ui/HistorySheet.cpp: every round of the game so far, one row each, and what
// each seat bid, took and stood on after it.

// The two marks of a seat's cell, the bid and then the tricks taken: both green for an exact bid, and a miss
// has its bid struck through. A dash in the bid's place for a seat that never bid.
export function marksFor(seat: RoundSeatResult): Mark[] {
  if (seat.bet === null) {
    return [{ text: DASH }, { text: String(seat.won) }];
  }
  if (seat.bet === seat.won) {
    return [
      { text: String(seat.bet), tone: "good" },
      { text: String(seat.won), tone: "good" },
    ];
  }
  return [{ text: String(seat.bet), struck: true }, { text: String(seat.won) }];
}

// The seat's total after the round: what it was on, plus what the round was worth.
export function scoreAfter(seat: RoundSeatResult): string {
  return sheetNumber(seat.total + seat.roundScore);
}

export interface HistoryFields {
  title: string;
  meta: string;
  table: TableFields;
}

export function fieldsFor(rounds: readonly RoundResult[], seating: Seating): HistoryFields {
  const seats = seating.names.length > 0 ? seating.names.length : (rounds[0]?.seats.length ?? 0);
  const columns: TableFields["columns"] = [
    { heading: t("historysheet", "Round"), align: "center" },
    { heading: t("historysheet", "Cards"), align: "center" },
    ...Array.from({ length: seats }, (_, seat) => ({ heading: nameOf(seating, seat), align: "center" as const, elide: true })),
  ];

  const rows: Row[] = rounds.map((round) => {
    const cells: Cell[] = [{ text: String(round.index + 1) }, { text: String(round.tricks) }];
    for (let seat = 0; seat < seats; seat++) {
      const result = round.seats[seat];
      cells.push(result === undefined ? { text: DASH } : { text: scoreAfter(result), marks: marksFor(result) });
    }
    return cells;
  });

  // The empty table: its headings and a line across them.
  if (rounds.length === 0) {
    rows.push({ note: t("historysheet", "No rounds finished yet.") });
  }

  return {
    title: t("historysheet", "Round history"),
    meta: t("historysheet", "Bid, taken, and the score after each round"),
    table: { columns, rows },
  };
}

export interface HistoryActions {
  close(): void;
}

export class HistorySheet implements Sheet {
  readonly element: HTMLElement;
  private readonly title = el("h2", { class: "sheet-title", attrs: { id: "sheet-history-title" } });
  private readonly meta = el("div", { class: "sheet-meta" });
  private readonly table = new SheetTable();
  private readonly close = new SheetButton(t("historysheet", "Close"), "primary", "close");

  constructor(handlers: HistoryActions) {
    this.table.element.classList.add("sheet-after-head");
    this.element = el(
      "section",
      { class: "sheet", data: { sheet: "history" }, attrs: { role: "dialog", "aria-modal": "true", "aria-labelledby": "sheet-history-title" } },
      this.title,
      this.meta,
      this.table.element,
      actions(this.close),
    );
    this.close.onClick(handlers.close);
  }

  update(fields: HistoryFields): void {
    // A round scored while the sheet is open keeps a reader who is at its foot at the foot, and one
    // who has scrolled up where they are.
    const sheet = this.element;
    const atFoot = sheet.scrollTop + sheet.clientHeight >= sheet.scrollHeight - 2;
    setText(this.title, fields.title);
    setText(this.meta, fields.meta);
    this.table.update(fields.table);
    if (atFoot) {
      sheet.scrollTop = sheet.scrollHeight;
    }
  }

  // The foot of a long history is what is read: the latest round, whose scores are the totals, and Close. A page has
  // Back in its bar and no Close.
  focusDefault(): void {
    const back = this.element.querySelector<HTMLElement>(".page-back");
    if (this.close.element.offsetParent === null && back !== null) {
      back.focus();
    } else {
      this.close.focus();
    }
  }
}
