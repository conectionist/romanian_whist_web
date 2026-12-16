import { el, setAttr } from "../dom/el";
import { icon, type IconName } from "../dom/icons";
import { t } from "../i18n/t";
import type { Size } from "./space";

// The two buttons in the top-left corner, src/table/TableButtonItem.cpp, drawn as the desktop
// draws them. A click on one asks for its sheet.

function button(label: string, picture: IconName, name: string): HTMLButtonElement {
  return el(
    "button",
    { class: "panel btn", attrs: { type: "button" }, data: { button: name } },
    icon(picture),
    el("span", { text: label }),
  );
}

export class CornerButtons {
  readonly element: HTMLElement;
  readonly history: HTMLButtonElement;
  readonly lastTrick: HTMLButtonElement;

  // Told when either is clicked.
  onHistory(handler: () => void): void {
    this.history.addEventListener("click", handler);
  }

  onLastTrick(handler: () => void): void {
    this.lastTrick.addEventListener("click", handler);
  }

  constructor() {
    this.history = button(t("TableScene", "Round history"), "round-history", "history");
    this.lastTrick = button(t("TableScene", "Last trick"), "last-trick", "last-trick");
    this.element = el("div", { class: "corner-buttons" }, this.history, this.lastTrick);
  }

  // Draws the buttons as their icons alone, where the layout has no room for the labels. A label that is not
  // drawn is still the button's name to a screen reader, and its tooltip.
  setIconsOnly(only: boolean): void {
    for (const button of [this.history, this.lastTrick]) {
      button.classList.toggle("icon", only);
      const label = button.querySelector("span");
      label?.classList.toggle("sr-only", only);
      setAttr(button, "title", only ? (label?.textContent ?? null) : null);
    }
  }

  // How large each button is with its label, in its own units: the layout counts on the most it can be.
  fullSizes(): { history: Size; lastTrick: Size } {
    const only = this.history.classList.contains("icon");
    this.setIconsOnly(false);
    const sizes = {
      history: { w: this.history.offsetWidth, h: this.history.offsetHeight },
      lastTrick: { w: this.lastTrick.offsetWidth, h: this.lastTrick.offsetHeight },
    };
    this.setIconsOnly(only);
    return sizes;
  }
}
