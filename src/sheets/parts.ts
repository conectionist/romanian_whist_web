import { el, setText, type Child } from "../dom/el";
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

// The keyboard starts on Close, or on a page, whose bar has Back and whose Close is not shown, on Back.
export function focusWayOut(sheet: HTMLElement, close: SheetButton): void {
  const back = sheet.querySelector<HTMLElement>(".page-back");
  if (close.element.offsetParent === null && back !== null) {
    back.focus();
  } else {
    close.focus();
  }
}

// The tab a key moves to from this one: Left and Right a step, and not past the ends, Home and End to the first
// and the last. Null for a key that moves nothing, as one with a modifier, which is the browser's: Alt and Left go back.
export function tabAfter(current: number, count: number, press: Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey">): number | null {
  if (press.altKey || press.ctrlKey || press.metaKey || press.shiftKey) {
    return null;
  }
  switch (press.key) {
    case "ArrowLeft":
      return Math.max(0, current - 1);
    case "ArrowRight":
      return Math.min(count - 1, current + 1);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

export type Tone = "plain" | "good" | "bad" | "muted";

export interface Column {
  heading: string;
  // A heading is aligned like its cells.
  align: "left" | "right" | "center";
  // A heading that gives way, with an ellipsis, to the room the others leave: a player's name over a
  // column of numbers. While the table is squeezed the other columns take only what their words need.
  elide?: boolean;
  // The most a cell takes across, padding included, in the dialog under a mouse: a longer one is cut with
  // an ellipsis and has its whole text as a tooltip. Under a finger, and on a phone's sheet, nothing is cut.
  // The column is as wide as its widest cell and takes no share of the room the others share.
  widest?: number;
}

// A figure before a cell's text, with a tone of its own; a struck one has a red line across it.
export interface Mark {
  text: string;
  tone?: Tone;
  struck?: boolean;
}

export interface Cell {
  text: string;
  tone?: Tone;
  // Bold: your own row, or a winner's.
  strong?: boolean;
  // Plain text before and after the text, which alone has the tone: "34 +6 → 40".
  lead?: string;
  tail?: string;
  // Marks before the text: "2 1 40". A marked cell has no lead or tail.
  marks?: Mark[];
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

// Widths are laid out in 64ths of a pixel: less than one is no overflow.
const LAYOUT_NOISE = 0.01;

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
    // The cap holds only under a mouse.
    if (typeof window.matchMedia === "function") {
      window.matchMedia("(pointer: coarse)").addEventListener("change", () => this.settle());
    }
  }

  update(fields: TableFields): void {
    const key = JSON.stringify(fields);
    if (key === this.shown) {
      return;
    }
    this.shown = key;
    this.element.style.setProperty("--columns", String(fields.columns.length));
    if (fields.columns.some((column) => column.widest !== undefined)) {
      this.element.style.setProperty("--tracks", fields.columns.map((column) => (column.widest === undefined ? "minmax(auto, 1fr)" : "auto")).join(" "));
    } else {
      this.element.style.removeProperty("--tracks");
    }
    // A squeezed table lets the columns that do not elide reach their words before the others share what is left.
    if (fields.columns.some((column) => column.elide === true)) {
      this.element.style.setProperty("--squeezed-tracks", fields.columns.map((column) => (column.elide === true ? "minmax(auto, 1fr)" : "auto")).join(" "));
    } else {
      this.element.style.removeProperty("--squeezed-tracks");
    }
    const slots = slotsOf(fields);

    const nodes: HTMLElement[] = fields.columns.map((column, at) =>
      el("div", {
        class: ["th", alignClass(column), at === 0 ? "first" : "", column.elide === true ? "elide" : ""].filter(Boolean).join(" "),
        text: column.heading,
      }),
    );
    fields.rows.forEach((row, at) => {
      if (isNote(row)) {
        nodes.push(el("div", { class: "td span", text: row.note, data: { row: String(at) } }));
      } else {
        // The row each cell is in, which names it where the table is a flat grid.
        row.forEach((cell, column) => {
          const node = cellFor(cell, fields.columns[column], column === 0, slots[column] ?? "");
          node.dataset.row = String(at);
          nodes.push(node);
        });
      }
    });
    this.element.replaceChildren(...nodes);
    this.settle();
  }

  // The dialog gives the table its columns' natural width, as the desktop's SheetTable::naturalWidth adds it
  // up: the widest cell or whole heading of each, and COLUMN_AIR more. Where the sheet has less room, nothing
  // is cut while the whole headings fit; under a mouse the headings that elide then give way, then all of them,
  // and past that the table scrolls, as it does at once under a finger.
  settle(): void {
    const table = this.element;
    const sheet = table.closest<HTMLElement>(".sheet");
    if (sheet === null || table.getClientRects().length === 0) {
      return;
    }
    if (sheet.dataset.placement !== "dialog") {
      this.reach(sheet, false);
      this.tipCut();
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
    this.tipCut();
  }

  private fit(): void {
    const table = this.element;
    const capped = Array.from(table.querySelectorAll<HTMLElement>(".td.capped"));
    // A floor from an earlier pass would count in this one.
    for (const cell of capped) {
      cell.style.removeProperty("--floor");
    }
    table.classList.add("measuring");
    const tracks = getComputedStyle(table).gridTemplateColumns.split(" ").map(parseFloat).filter(Number.isFinite);
    const floors = capped.map((cell) => cell.getBoundingClientRect().width);
    table.classList.remove("measuring");
    // A capped cell is no narrower than its words up to the cap, so a narrow window shortens headings and then scrolls
    // before it cuts a name that has the room.
    capped.forEach((cell, at) => cell.style.setProperty("--floor", `${floors[at]}px`));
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

  // A cell the cap cuts, or a heading that has given way, has its whole text as a tooltip, and one that is not cut
  // has none. The stylesheet says where either is cut, by clipping the text with an ellipsis. The browser draws the
  // ellipsis on any overflow, so the widths compared are not rounded.
  private tipCut(): void {
    for (const node of this.element.querySelectorAll<HTMLElement>(".td.capped, .th")) {
      const style = getComputedStyle(node);
      let cut = false;
      if (style.textOverflow === "ellipsis") {
        const range = document.createRange();
        range.selectNodeContents(node);
        const room = node.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        cut = range.getBoundingClientRect().width > room + LAYOUT_NOISE;
      }
      if (cut) {
        node.title = node.textContent ?? "";
      } else {
        node.removeAttribute("title");
      }
    }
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

function alignClass(column: Column | undefined): string {
  return column === undefined || column.align === "left" ? "" : column.align;
}

// The longest score of each column that has marked cells, as the text its slots take their width from.
function slotsOf(fields: TableFields): string[] {
  const slots = fields.columns.map(() => "");
  for (const row of fields.rows) {
    if (!isNote(row)) {
      row.forEach((cell, column) => {
        if (cell.marks !== undefined && column < slots.length && cell.text.length > slots[column].length) {
          slots[column] = cell.text;
        }
      });
    }
  }
  return slots;
}

function cellFor(cell: Cell, column: Column | undefined, first: boolean, slot: string): HTMLElement {
  const marked = cell.marks !== undefined;
  const around = !marked && ((cell.lead ?? "") !== "" || (cell.tail ?? "") !== "");
  const tone = cell.tone === undefined || cell.tone === "plain" ? undefined : cell.tone;
  const classes = ["td"];
  if (first) {
    classes.push("first");
  }
  const align = alignClass(column);
  if (align !== "") {
    classes.push(align);
  }
  if (cell.strong === true) {
    classes.push("strong");
  }
  if (cell.tall === true) {
    classes.push("tall");
  }
  if (column?.widest !== undefined) {
    classes.push("capped");
  }
  if (marked) {
    classes.push("marked");
  }
  // Where marks or plain text stand round the text, the tone is the text's alone.
  if (tone !== undefined && !around && !marked) {
    classes.push(tone);
  }
  const shown = classes.join(" ");
  const node = marked
    ? markedCell(shown, cell, tone, slot)
    : around
      ? el("div", { class: shown }, cell.lead, el("span", tone === undefined ? { text: cell.text } : { class: tone, text: cell.text }), cell.tail)
      : el("div", { class: shown, text: cell.text });
  if (column?.widest !== undefined) {
    node.style.setProperty("--widest", `${column.widest}px`);
  }
  return node;
}

// The marks and then the text, a space between the parts, so that the copied text reads "2 1 40".
function markedCell(classes: string, cell: Cell, tone: Tone | undefined, slot: string): HTMLElement {
  const parts: Child[] = [];
  const marks = cell.marks ?? [];
  marks.forEach((mark, at) => {
    const markTone = mark.tone === undefined || mark.tone === "plain" ? "" : ` ${mark.tone}`;
    parts.push(
      el("span", { class: `mark${markTone}${mark.struck === true ? " struck" : ""}`, text: mark.text }),
      el("span", { class: at === marks.length - 1 ? "gap before-slot" : "gap", text: " " }),
    );
  });
  parts.push(el("span", { class: tone === undefined ? "slot" : `slot ${tone}`, data: { slot }, text: cell.text }));
  return el("div", { class: classes }, ...parts);
}
