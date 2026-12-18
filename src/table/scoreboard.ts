import { el, setAttr, setText, stamp } from "../dom/el";
import { t } from "../i18n/t";
import type { TableModel } from "../play/model";
import { DASH } from "./hudText";
import type { ScoresForm } from "./geometry/phone";
import type { Size } from "./space";

// The scoreboard, src/table/ScoreboardItem.cpp: a row for each player in bidding order. Folded, it keeps the
// names, the bids and the tricks taken.

export type Streak = "none" | "winning" | "losing";

export interface Row {
  name: string;
  bid: string;
  taken: string;
  points: string;
  run: string;
  streak: Streak;
  turn: boolean;
}

// A row for each seat in bidding order. An order of 0 is "not known yet", and sorts after the known
// ones in seat order rather than claiming the top row.
export function rowsFor(model: TableModel): Row[] {
  // Nobody has taken a trick while the round is being bid.
  const bidding = model.phase === "betting" || model.phase === "notStarted";

  const order = model.seats.map((_, index) => index);
  order.sort((a, b) => {
    const first = model.seats[a].bidOrder;
    const second = model.seats[b].bidOrder;
    if (first === 0 || second === 0) {
      return first !== 0 && second === 0 ? -1 : first === 0 && second !== 0 ? 1 : a - b;
    }
    return first - second || a - b;
  });

  return order.map((index) => {
    const seat = model.seats[index];
    const row: Row = {
      name: seat.name,
      bid: seat.hasBet ? String(seat.bet) : DASH,
      taken: bidding ? DASH : String(seat.tricksWon),
      points: String(seat.totalScore),
      run: "",
      streak: "none",
      turn: model.activeSeat >= 0 && model.activeSeat === index,
    };
    // A win streak and a loss streak are never both running.
    if (seat.winStreak > 0) {
      row.run = t("scoreboard", "W%1", [seat.winStreak]);
      row.streak = "winning";
    } else if (seat.lossStreak > 0) {
      row.run = t("scoreboard", "L%1", [seat.lossStreak]);
      row.streak = "losing";
    }
    return row;
  });
}

export function headingPlayer(): string {
  return t("scoreboard", "Player");
}

// One letter each, so the panel is no wider than its numbers need.
export function headingBid(): string {
  return t("scoreboard", "B");
}

export function headingTaken(): string {
  return t("scoreboard", "T");
}

export function headingPoints(): string {
  return t("scoreboard", "Pts");
}

export function headingRun(): string {
  return t("scoreboard", "Run");
}

// Folded, the scoreboard keeps the first three columns: the names, the bids and the tricks taken.
const FOLDED_COLUMNS = 3;

// The last column, which the phone's table leaves out first.
const RUN_COLUMN = 4;

function columnClasses(column: number): string[] {
  return [...(column === 0 ? ["player"] : []), ...(column >= FOLDED_COLUMNS ? ["open-only"] : []), ...(column === RUN_COLUMN ? ["run-column"] : [])];
}

interface RowCells {
  name: HTMLElement;
  marker: HTMLElement;
  ghost: HTMLElement;
  nameText: HTMLElement;
  bid: HTMLElement;
  taken: HTMLElement;
  points: HTMLElement;
  run: HTMLElement;
}

export class Scoreboard {
  readonly element: HTMLElement;
  private readonly grid = el("div", { class: "score-grid" });
  private readonly nameHead: HTMLElement;
  private readonly sizerRow: HTMLElement[];
  private readonly rows: RowCells[] = [];
  private folded = false;
  // What the names' column was measured for, and what is on the rows now.
  private measuredFor = "";
  private showing = "";

  constructor() {
    const heads = [headingPlayer(), headingBid(), headingTaken(), headingPoints(), headingRun()].map((text, column) =>
      el("div", { class: ["th", ...columnClasses(column)].join(" "), text }),
    );
    this.nameHead = heads[0];
    this.grid.append(...heads);
    // One row no height, which holds the widest of each number column so the columns keep still as
    // the numbers change.
    this.sizerRow = ["", "8", "8", "-000", "W88"].map((text, column) =>
      el("div", { class: ["cell sizer", ...columnClasses(column)].join(" "), text, attrs: { "aria-hidden": "true" } }),
    );
    this.grid.append(...this.sizerRow);

    this.element = el("div", { class: "panel score" }, this.grid);
    stamp(this.element);
  }

  // Folded, the points and the run are left out and the names keep the column they have open, so the
  // panel is narrower whatever the names.
  setFolded(folded: boolean): void {
    if (folded === this.folded) {
      return;
    }
    this.folded = folded;
    if (folded) {
      this.measureNames();
    }
    this.element.classList.toggle("folded", folded);
  }

  // Shows every column, all but the run, or the folded ones.
  setColumns(form: ScoresForm): void {
    this.element.classList.toggle("no-run", form === "points");
    this.setFolded(form === "names");
  }

  // How large the panel is with these columns, in its own units, whichever it shows now.
  sizeWith(form: ScoresForm): Size {
    const withoutRun = this.element.classList.contains("no-run");
    this.element.classList.toggle("no-run", form === "points");
    const size = this.sizeWhen(form === "names");
    this.element.classList.toggle("no-run", withoutRun);
    return size;
  }

  // How large the panel is open or folded, in its own units: the layout counts on both, whichever it is now.
  sizeWhen(folded: boolean): Size {
    const was = this.folded;
    // A closed panel in the compact form is not drawn at all, and has no size until it is.
    const hidden = this.element.hidden;
    this.element.hidden = false;
    this.setFolded(folded);
    const size = { w: this.element.offsetWidth, h: this.element.offsetHeight };
    this.setFolded(was);
    this.element.hidden = hidden;
    return size;
  }

  // Gives back the names' column a measure fixed, for a panel that is drawn open: its columns then follow its names.
  forgetNames(): void {
    if (!this.folded) {
      this.measuredFor = "";
      this.element.style.removeProperty("--name-col");
    }
  }

  // The names' column as the open panel lays it out, which the folded one is given. Measured open, so the
  // panel's own rules are the ones that decide it, and again when the face has loaded.
  measure(): void {
    this.measuredFor = "";
    if (this.folded) {
      this.measureNames();
    }
  }

  private measureNames(): void {
    if (this.measuredFor === this.showing) {
      return;
    }
    const classes = this.element.classList;
    const wasFolded = classes.contains("folded");
    classes.remove("folded");
    // Zero or not a number while the panel is not drawn: left for the next draw.
    const width = parseFloat(getComputedStyle(this.nameHead).width);
    classes.toggle("folded", wasFolded);
    if (width > 0) {
      this.element.style.setProperty("--name-col", `${width}px`);
      this.measuredFor = this.showing;
    }
  }

  private rowAt(index: number): RowCells {
    while (this.rows.length <= index) {
      const marker = el("span", { class: "marker", text: "▸", attrs: { "aria-hidden": "true" } });
      // The marker is shown on the row to move only, but every row's column is as wide as with it: a
      // ghost the width of the marker stands after the name of every other row.
      const ghost = el("span", { class: "marker ghost", text: "▸", attrs: { "aria-hidden": "true" } });
      const nameText = el("span", { class: "name-text" });
      const cells: RowCells = {
        name: el("div", { class: "cell player" }, marker, nameText, ghost),
        marker,
        ghost,
        nameText,
        bid: el("div", { class: "cell number" }),
        taken: el("div", { class: "cell number" }),
        points: el("div", { class: "cell number open-only" }),
        run: el("div", { class: "cell number run run-column open-only" }),
      };
      this.grid.insertBefore(cells.name, this.sizerRow[0]);
      for (const cell of [cells.bid, cells.taken, cells.points, cells.run]) {
        this.grid.insertBefore(cell, this.sizerRow[0]);
      }
      this.rows.push(cells);
    }
    return this.rows[index];
  }

  update(model: TableModel): void {
    const rows = rowsFor(model);

    rows.forEach((row, index) => {
      const cells = this.rowAt(index);
      setText(cells.nameText, row.name);
      cells.marker.hidden = !row.turn;
      cells.ghost.hidden = row.turn;
      setText(cells.bid, row.bid);
      setText(cells.taken, row.taken);
      setText(cells.points, row.points);
      setText(cells.run, row.run);
      setAttr(cells.run, "data-streak", row.streak);
      for (const cell of [cells.name, cells.bid, cells.taken, cells.points, cells.run]) {
        cell.hidden = false;
        cell.classList.toggle("turn", row.turn);
      }
    });
    for (let index = rows.length; index < this.rows.length; index++) {
      const cells = this.rows[index];
      for (const cell of [cells.name, cells.bid, cells.taken, cells.points, cells.run]) {
        cell.hidden = true;
      }
    }

    this.showing = JSON.stringify(rows.map((row) => [row.name, row.bid, row.taken, row.points, row.run]));
    if (this.folded) {
      this.measureNames();
    }
  }
}
