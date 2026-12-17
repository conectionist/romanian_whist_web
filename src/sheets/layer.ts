import { el, setAttr } from "../dom/el";
import { icon } from "../dom/icons";
import { t } from "../i18n/t";
import { settleTables } from "./parts";
import { PAGE_ACTION, placementFor, REASON_IN_BAR, type SheetKey } from "./placement";

// What the layer shows: a panel of its own, made once, and the button the keyboard starts on.
export interface Sheet {
  readonly element: HTMLElement;
  focusDefault(): void;
}

// A page's bar holds its Back button, its title, its one action and, where the form is long, the line that says what keeps
// it from going ahead, and stays where it is while the rest scrolls under it. The title, the line and the action are the
// sheet's own elements, moved into the bar for the scaled table and put back where they were for the desktop's dialog.
const homes = new WeakMap<HTMLElement, { primary: HTMLElement | null; before: Node | null; reason: HTMLElement | null; bar: HTMLElement }>();

function arrangePage(sheet: HTMLElement, scaled: boolean): void {
  const home = homes.get(sheet);
  if (scaled && home === undefined) {
    const back = sheet.querySelector(":scope > .page-back");
    const title = sheet.querySelector(":scope > .sheet-title");
    const name = sheet.dataset.sheet ?? "";
    const line = REASON_IN_BAR[name];
    const reason = line === undefined ? null : sheet.querySelector<HTMLElement>(`:scope > ${line}`);
    const action = PAGE_ACTION[name];
    const primary = sheet.querySelector<HTMLElement>(`:scope > .sheet-actions [data-action="${action}"]`);
    const bar = el("div", { class: "page-bar" });
    homes.set(sheet, { primary, before: primary?.nextSibling ?? null, reason, bar });
    bar.append(...[back, title, reason, primary].filter((node): node is Element | HTMLElement => node !== null));
    sheet.prepend(bar);
  } else if (!scaled && home !== undefined) {
    const parent = sheet.querySelector(":scope > .sheet-actions");
    const [back, title] = [home.bar.querySelector(".page-back"), home.bar.querySelector(".sheet-title")];
    if (home.primary !== null && parent !== null) {
      parent.insertBefore(home.primary, home.before);
    }
    if (home.reason !== null) {
      sheet.insertBefore(home.reason, parent);
    }
    home.bar.remove();
    sheet.prepend(...[back, title].filter((node): node is Element => node !== null));
    homes.delete(sheet);
  }
}

function nameOf(sheet: Sheet): SheetKey {
  return (sheet.element.dataset.sheet ?? "") as SheetKey;
}

// A control with a tabindex of -1 is reached some other way, as the arrows reach the tabs of a row.
const FOCUSABLE = ":is(button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href], [tabindex]):not([tabindex='-1'])";

// The dim over the page and the one sheet on it, as MainWindow arranges them: one open at a time,
// each made once and hidden when another is shown. Over everything but the menu bar, which stays
// live. A press on the dim goes nowhere: the sheet is modal, and closes through its own buttons.
export class SheetLayer {
  readonly element: HTMLElement;
  private open: Sheet | null = null;
  private returnTo: Element | null = null;
  private tookKeyboard = false;
  private readonly beside: HTMLElement[] = [];
  private readonly besideAsks = new Set<string>();
  private scaledPlacement = false;
  private readonly watcher: ResizeObserver;

  // `back` is what the Back button of a page does, on the scaled table.
  constructor(
    private readonly sheets: readonly Sheet[],
    back: () => void = () => undefined,
  ) {
    this.element = el("div", { class: "sheet-layer" }, ...sheets.map((sheet) => sheet.element));
    this.element.hidden = true;
    for (const sheet of sheets) {
      sheet.element.hidden = true;
      // A page has its Back button in its bar, which the desktop's dialog does not show.
      if (placementFor(nameOf(sheet), true) === "page") {
        const label = t("sheets", "Back");
        const button = el("button", { class: "page-back", attrs: { type: "button", "aria-label": label, title: label } }, icon("back"));
        button.addEventListener("click", back);
        sheet.element.prepend(button);
      }
    }
    this.placeAll();
    this.element.addEventListener("pointerdown", (event) => {
      if (event.target === this.element) {
        event.preventDefault();
      }
    });
    this.element.addEventListener("keydown", (event) => this.keep(event));
    // The sheet follows the page and its own words, as the desktop's overlay follows its parent.
    this.watcher = new ResizeObserver(() => this.place());
    this.watcher.observe(this.element);
    for (const sheet of sheets) {
      this.watcher.observe(sheet.element);
    }
  }

  // Draws the sheets as the scaled table's side, bottom and page sheets, or as the desktop's centred dialog. The
  // stylesheet places the first by the attribute, and the dialog is placed here.
  setScaledPlacement(scaled: boolean): void {
    if (scaled === this.scaledPlacement) {
      return;
    }
    this.scaledPlacement = scaled;
    const focused = document.activeElement;
    const held = focused instanceof HTMLElement && this.open?.element.contains(focused) === true ? focused : null;
    const ringed = held?.matches(":focus-visible") === true;
    for (const sheet of this.sheets) {
      if (placementFor(nameOf(sheet), true) === "page") {
        arrangePage(sheet.element, scaled);
      }
    }
    this.placeAll();
    for (const sheet of this.sheets) {
      sheet.element.style.left = "";
      sheet.element.style.top = "";
    }
    this.place();
    if (held !== null) {
      this.holdFocus(held, ringed);
    }
  }

  // A control that is moved into a page's bar or out of it loses the keyboard, and so does one that the new placement
  // does not show, as Back and Close replace each other.
  private holdFocus(held: HTMLElement, ringed: boolean): void {
    if (held.getClientRects().length === 0) {
      this.focusOpen();
    } else if (document.activeElement !== held) {
      held.focus({ focusVisible: ringed, preventScroll: true } as FocusOptions);
    }
  }

  private placeAll(): void {
    for (const sheet of this.sheets) {
      sheet.element.dataset.placement = placementFor(nameOf(sheet), this.scaledPlacement);
    }
  }

  // The open sheet in the middle, on whole pixels, as Qt places it: a half pixel would be drawn blurred.
  private place(): void {
    const node = this.open?.element;
    if (node === undefined || this.scaledPlacement) {
      return;
    }
    // The sheet is as wide as its table, which is measured once the sheet is shown.
    settleTables(node);
    node.style.left = `${Math.max(0, Math.floor((this.element.clientWidth - node.offsetWidth) / 2))}px`;
    node.style.top = `${Math.max(0, Math.floor((this.element.clientHeight - node.offsetHeight) / 2))}px`;
  }

  get current(): Sheet | null {
    return this.open;
  }

  // A strip outside the layer whose buttons are among the open sheet's Tab stops.
  keepBeside(strip: HTMLElement): void {
    this.beside.push(strip);
    strip.addEventListener("keydown", (event) => this.keep(event));
  }

  // The keyboard goes back to the open sheet, if the sheet has taken it: to its own button, or to its first enabled
  // one where that is disabled, since from the body the next Tab would leave the sheet.
  takeKeyboardBack(): void {
    if (this.tookKeyboard) {
      this.focusOpen();
    }
  }

  private focusOpen(): void {
    if (this.open === null) {
      return;
    }
    this.open.focusDefault();
    if (!this.open.element.contains(document.activeElement)) {
      this.stopsIn([this.open.element])[0]?.focus();
    }
  }

  // While a notice beside the sheet has a button, the sheet is not modal: a screen reader that kept to the sheet
  // would not read what the keyboard can be sent to. `notice` names the one that has a button now, or has none.
  setBesideAsks(notice: string, asks: boolean): void {
    if (asks) {
      this.besideAsks.add(notice);
    } else {
      this.besideAsks.delete(notice);
    }
    this.markModal();
  }

  private markModal(): void {
    for (const sheet of this.sheets) {
      setAttr(sheet.element, "aria-modal", sheet === this.open && this.besideAsks.size > 0 ? "false" : "true");
    }
  }

  // Shows this sheet, or none. Says whether another is up now than was: a sheet put up again with new
  // words keeps the keyboard where it is, and one that waits for nothing does not take it.
  show(sheet: Sheet | null, takesKeyboard = true): boolean {
    if (sheet === this.open) {
      // A sheet put up resting and then made to wait for the person is given the keyboard by its owner, and a
      // notice that goes takes it back there.
      this.tookKeyboard ||= sheet !== null && takesKeyboard;
      return false;
    }
    if (sheet !== null && !this.sheets.includes(sheet)) {
      throw new Error("That sheet is not one of this layer's");
    }
    const hadOne = this.open !== null;
    if (!hadOne && sheet !== null) {
      this.returnTo = document.activeElement;
    }
    this.open = sheet;
    this.tookKeyboard = sheet !== null && takesKeyboard;
    for (const each of this.sheets) {
      each.element.hidden = each !== sheet;
    }
    this.element.hidden = sheet === null;
    this.markModal();
    this.place();
    if (sheet === null) {
      this.giveBack();
      return true;
    }
    // A scroller keeps its offset while it is not displayed, and a sheet opens at its top.
    sheet.element.scrollTop = 0;
    if (takesKeyboard) {
      sheet.focusDefault();
    }
    this.dropHiddenFocus();
    return true;
  }

  // The keyboard goes back to where it was before the first sheet came up, if that is still there.
  private giveBack(): void {
    const target = this.returnTo;
    this.returnTo = null;
    if (target instanceof HTMLElement && target.isConnected && !target.closest("[inert]")) {
      target.focus();
    }
    this.dropHiddenFocus();
  }

  // A hidden element keeps the keyboard until the next frame, so a key pressed in between would reach a
  // sheet no longer shown. Neither body.focus() nor a sheet that waits for nothing takes it from there.
  private dropHiddenFocus(): void {
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && this.element.contains(focused) && !(this.open?.element.contains(focused) ?? false)) {
      focused.blur();
    }
  }

  // Tab stays inside the sheet, as the desktop's does, and the strips beside it: walking out would reach the
  // table under the dim. The stops go in the page's order, so Shift+Tab walks back the same way.
  private keep(event: KeyboardEvent): void {
    if (event.key !== "Tab" || this.open === null) {
      return;
    }
    const stops = this.stopsIn([...this.beside, this.open.element]);
    if (stops.length === 0) {
      event.preventDefault();
      return;
    }
    const at = stops.indexOf(document.activeElement as HTMLElement);
    const next = at < 0 ? (event.shiftKey ? stops.length - 1 : 0) : (at + (event.shiftKey ? stops.length - 1 : 1)) % stops.length;
    event.preventDefault();
    stops[next].focus();
  }

  // What Tab stops at in these, as drawn, in the page's order.
  private stopsIn(roots: HTMLElement[]): HTMLElement[] {
    return roots
      .flatMap((root) => Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)))
      .filter((node) => node.offsetParent !== null)
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  }
}
