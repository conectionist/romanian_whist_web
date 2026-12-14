import { el, setText } from "../dom/el";
import { renderSuited } from "../dom/runs";
import { t } from "../i18n/t";

// The parts every sheet is made of, src/ui/Overlay.cpp: lines of a role, buttons, and tables.

// A whole number as a sheet's table writes it: a negative one with U+2212, the minus sign that is as
// wide as a digit in tabular figures. A hyphen is narrower, and one column would carry two kinds.
export function sheetNumber(value: number): string {
  return value < 0 ? `−${-value}` : String(value);
}

// "Ana", "Ana and Bogdan", "Ana, Bogdan and Dan": the last name joined with "and" however many there
// are. The separators are translated too, since a language may not join a list with ", " and " and ".
export function joinNames(names: readonly string[]): string {
  let joined = "";
  names.forEach((name, index) => {
    if (index > 0) {
      joined += index + 1 === names.length ? t("gameover", " and ") : t("gameover", ", ");
    }
    joined += name;
  });
  return joined;
}

export type Kind = "primary" | "quiet";

// A sheet's button: the green one is what the sheet is for, and goes last; a quiet one has no fill.
export class SheetButton {
  readonly element: HTMLButtonElement;

  constructor(label: string, kind: Kind, action: string) {
    this.element = el("button", { class: "sheet-btn", attrs: { type: "button" }, data: { action }, text: label });
    this.setKind(kind);
  }

  setKind(kind: Kind): void {
    this.element.classList.toggle("primary", kind === "primary");
  }

  setLabel(label: string): void {
    setText(this.element, label);
  }

  set disabled(value: boolean) {
    this.element.disabled = value;
  }

  onClick(handler: () => void): void {
    this.element.addEventListener("click", handler);
  }

  // The sheet puts the keyboard on its default button when it opens. The button is lit only when it
  // is under the pointer or reached by Tab, as the desktop's are, so a focus the page moved there
  // itself shows no ring. A sheet taller than the window opens at its top, not scrolled to the button.
  focus(): void {
    this.element.focus({ focusVisible: false, preventScroll: true } as FocusOptions);
  }
}

export function actions(...buttons: SheetButton[]): HTMLElement {
  return el("div", { class: "sheet-actions" }, ...buttons.map((button) => button.element));
}

// A line with the suits in their colours, for the line under a title.
export function suitedLine(node: HTMLElement, text: string): void {
  renderSuited(node, text);
}

export type Tone = "plain" | "good" | "bad" | "muted";

export interface Column {
  heading: string;
  align: "left" | "right";
  // A heading that gives way, with an ellipsis, to the room the others leave: a player's name over a
  // column of numbers.
  elide?: boolean;
}

export interface Cell {
  text: string;
  tone?: Tone;
  // Bold: your own row, or a winner's.
  strong?: boolean;
  // A second, smaller part after the text, in the muted note type on the text's baseline.
  note?: string;
  // A cell of a row that is taller than one line of figures.
  tall?: boolean;
}

// A row of cells, or one muted line across every column: what a table says when it has nothing in it yet.
export type Row = Cell[] | { note: string };

export function isNote(row: Row): row is { note: string } {
  return !Array.isArray(row);
}

// What a table shows, as plain data: headings and rows.
export interface TableFields {
  columns: Column[];
  rows: Row[];
}

// What a column keeps around its words, on top of them: the desktop's columnAir.
const COLUMN_AIR = 16;

const tables = new WeakMap<Element, SheetTable>();

// Measures again every table under `root`. A table in a sheet that is not shown has nothing to measure, so
// the layer calls this when a sheet is shown or changes size.
export function settleTables(root: Element): void {
  for (const node of root.querySelectorAll(".sheet-table")) {
    tables.get(node)?.settle();
  }
}

// A table as a grid of labels, filled again when what it shows changes. Text goes in as text only.
export class SheetTable {
  readonly element: HTMLElement;
  private shown = "";

  constructor() {
    this.element = el("div", { class: "sheet-table" });
    tables.set(this.element, this);
    // A face that loads late changes every width measured before it.
    document.fonts.addEventListener("loadingdone", () => this.settle());
  }

  update(fields: TableFields): void {
    const key = JSON.stringify(fields);
    if (key === this.shown) {
      return;
    }
    this.shown = key;
    this.element.style.setProperty("--columns", String(fields.columns.length));

    const nodes: HTMLElement[] = fields.columns.map((column, at) =>
      el("div", {
        class: ["th", column.align === "right" ? "right" : "", at === 0 ? "first" : "", column.elide === true ? "elide" : ""].filter(Boolean).join(" "),
        text: column.heading,
      }),
    );
    for (const row of fields.rows) {
      if (isNote(row)) {
        nodes.push(el("div", { class: "td span", text: row.note }));
      } else {
        row.forEach((cell, column) => nodes.push(cellFor(cell, fields.columns[column]?.align ?? "left", column === 0)));
      }
    }
    this.element.replaceChildren(...nodes);
    this.settle();
  }

  // The dialog gives the table its columns' natural width, as the desktop's SheetTable::naturalWidth adds it
  // up: the widest cell or whole heading of each, and COLUMN_AIR more. Where the sheet has less room, nothing
  // is cut while the whole headings fit; then the headings that elide give way, then all of them, and past
  // that the table scrolls.
  settle(): void {
    const table = this.element;
    const sheet = table.closest<HTMLElement>(".sheet");
    if (sheet === null || table.getClientRects().length === 0) {
      return;
    }
    if (sheet.dataset.placement !== "dialog") {
      this.reach(sheet, false);
      return;
    }
    // Each shape the table is laid out in on the way can be shorter than where it was scrolled to, and the
    // browser keeps the scroll within it.
    const { scrollLeft } = table;
    const { scrollTop } = sheet;
    this.fit();
    table.scrollLeft = scrollLeft;
    sheet.scrollTop = scrollTop;
    this.reach(sheet, table.scrollWidth > table.clientWidth);
  }

  private fit(): void {
    const table = this.element;
    table.classList.add("measuring");
    const tracks = getComputedStyle(table).gridTemplateColumns.split(" ").map(parseFloat).filter(Number.isFinite);
    table.classList.remove("measuring");
    const natural = Math.ceil(tracks.reduce((sum, width) => sum + width, 0)) + COLUMN_AIR * tracks.length;
    table.style.setProperty("--natural", `${natural}px`);

    table.classList.remove("squeezed", "tight");
    if (table.offsetWidth >= natural || table.scrollWidth <= table.clientWidth) {
      return;
    }
    for (const give of ["squeezed", "tight"]) {
      table.classList.add(give);
      if (table.scrollWidth <= table.clientWidth) {
        return;
      }
    }
    table.classList.remove("squeezed", "tight");
  }

  // A table that scrolls sideways is a stop of its own, so the keyboard can scroll it and a screen reader
  // names it by the sheet's title.
  private reach(sheet: HTMLElement, scrolls: boolean): void {
    const table = this.element;
    const title = sheet.getAttribute("aria-labelledby");
    if (scrolls && title !== null) {
      table.setAttribute("tabindex", "0");
      table.setAttribute("role", "region");
      table.setAttribute("aria-labelledby", title);
    } else {
      table.removeAttribute("tabindex");
      table.removeAttribute("role");
      table.removeAttribute("aria-labelledby");
    }
  }
}

function cellFor(cell: Cell, align: "left" | "right", first: boolean): HTMLElement {
  const classes = ["td"];
  if (first) {
    classes.push("first");
  }
  if (align === "right") {
    classes.push("right");
  }
  if (cell.strong === true) {
    classes.push("strong");
  }
  if (cell.tall === true) {
    classes.push("tall");
  }
  if (cell.tone !== undefined && cell.tone !== "plain") {
    classes.push(cell.tone);
  }
  const node = el("div", { class: classes.join(" "), text: cell.text });
  if (cell.note !== undefined && cell.note !== "") {
    // The gap is a space of the text's own face; the note keeps its colour whatever the tone is.
    node.append(" ", el("span", { class: "side", text: cell.note }));
  }
  return node;
}
