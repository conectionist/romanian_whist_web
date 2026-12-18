import { el, setAttr } from "../dom/el";
import { icon } from "../dom/icons";
import { t } from "../i18n/t";
import { controlFor, enterFullscreen, fullscreenFacts, type PhoneControlKind } from "./fullscreen";
import type { Rect } from "./space";

// The control at the phone table's bottom left, where the table is drawn smaller than it was designed: Full screen, or,
// on a touch screen whose browser has none, Bigger table, which opens a small panel on how to add the web app to the home
// screen. While the panel is open a touch anywhere else only closes it.

const PANEL_ID = "bigger-table";

// Under this width the button is its icon alone, named for a screen reader and by its tooltip.
const ICON_ONLY = 60;

export class PhoneControl {
  readonly button: HTMLButtonElement;
  readonly panel: HTMLElement;
  readonly scrim: HTMLElement;
  readonly elements: HTMLElement[];
  private readonly label = el("span", { class: "control-label" });
  private readonly close: HTMLButtonElement;
  private kind: PhoneControlKind = null;
  private shrunk = false;
  private open = false;
  private readonly escape = (event: KeyboardEvent) => this.escapePressed(event);

  constructor() {
    this.button = el("button", { class: "panel phone-control", attrs: { type: "button", hidden: "" } }, icon("fullscreen"), this.label);
    this.button.addEventListener("click", () => this.pressed());
    this.close = el("button", { class: "bigger-close", attrs: { type: "button", "aria-label": t("historysheet", "Close") } }, icon("close"));
    this.close.addEventListener("click", () => this.setOpen(false, true));
    const title = el("h2", { class: "bigger-title", attrs: { id: `${PANEL_ID}-title` }, text: t("fullscreen", "A bigger table") });
    this.panel = el(
      "div",
      { class: "panel bigger-panel", attrs: { id: PANEL_ID, role: "group", "aria-labelledby": `${PANEL_ID}-title`, hidden: "" } },
      title,
      this.close,
      el("p", { class: "bigger-text", text: t("fullscreen", "Tap Share, then Add to Home Screen, and open the game from there.") }),
    );
    this.scrim = el("div", { class: "bigger-scrim", attrs: { hidden: "", "aria-hidden": "true" } });
    this.scrim.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    this.scrim.addEventListener("click", (event) => {
      event.stopPropagation();
      this.setOpen(false, false);
    });
    this.elements = [this.scrim, this.panel, this.button];
  }

  // Whether the table is drawn smaller than designed, which is where the control is offered; it is drawn again from what
  // the browser says now.
  setShrunk(shrunk: boolean): void {
    this.shrunk = shrunk;
    this.refresh();
  }

  // Shows the control for what the browser says now, and says whether it changed.
  refresh(): boolean {
    const kind = this.shrunk ? controlFor(fullscreenFacts(), true) : null;
    const changed = kind !== this.kind;
    this.kind = kind;
    this.button.hidden = kind === null;
    if (kind === null) {
      this.setOpen(false, false);
      return changed;
    }
    const name = kind === "fullscreen" ? t("fullscreen", "Full screen") : t("fullscreen", "Bigger table");
    this.label.textContent = name;
    setAttr(this.button, "data-control", kind);
    setAttr(this.button, "aria-label", name);
    setAttr(this.button, "title", name);
    if (kind === "bigger") {
      setAttr(this.button, "aria-controls", PANEL_ID);
      setAttr(this.button, "aria-expanded", String(this.open));
    } else {
      this.button.removeAttribute("aria-controls");
      this.button.removeAttribute("aria-expanded");
    }
    return changed;
  }

  get offered(): boolean {
    return this.kind !== null;
  }

  // How wide the button is with its words, in its own units, or none where it is not offered.
  wideWidth(): number | null {
    if (this.kind === null) {
      return null;
    }
    const was = this.button.classList.contains("icon-only");
    const placed = this.button.style.width;
    this.button.classList.remove("icon-only");
    this.button.style.width = "";
    const width = this.button.offsetWidth;
    this.button.style.width = placed;
    this.button.classList.toggle("icon-only", was);
    return width > 0 ? width : null;
  }

  // Puts the button in its box, with its words or as its icon alone, and the panel just above it.
  place(box: Rect | null, windowHeight: number): void {
    if (box === null) {
      return;
    }
    const style = this.button.style;
    style.left = `${box.x}px`;
    style.top = `${box.y}px`;
    style.width = `${box.w}px`;
    style.height = `${box.h}px`;
    this.button.classList.toggle("icon-only", box.w < ICON_ONLY);
    this.panel.style.left = `${box.x}px`;
    this.panel.style.bottom = `${windowHeight - box.y + 4}px`;
  }

  private pressed(): void {
    if (this.kind === "fullscreen") {
      void enterFullscreen(fullscreenFacts().coarse);
      return;
    }
    this.setOpen(!this.open, false);
  }

  // Opens or shuts the panel. Shutting it with its own X or with a key gives the keyboard back to the button.
  private setOpen(open: boolean, focusButton: boolean): void {
    const shown = open && this.kind === "bigger";
    this.open = shown;
    this.panel.hidden = !shown;
    this.scrim.hidden = !shown;
    if (this.kind === "bigger") {
      setAttr(this.button, "aria-expanded", String(shown));
    }
    if (shown) {
      document.addEventListener("keydown", this.escape, true);
      this.close.focus({ preventScroll: true });
      return;
    }
    document.removeEventListener("keydown", this.escape, true);
    if (focusButton && this.kind !== null) {
      this.button.focus({ preventScroll: true });
    }
  }

  // Esc shuts the panel and nothing else: it would pause the game, or open the menu, which this is not.
  private escapePressed(event: KeyboardEvent): void {
    if (event.key !== "Escape" || !this.open) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    this.setOpen(false, true);
  }
}
