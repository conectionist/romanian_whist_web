import { el } from "../dom/el";
import { icon } from "../dom/icons";

// An edge panel, src/table/PanelTabItem.cpp and TableScene.cpp's toggleScores() and toggleTrick(): a panel at the
// window's left or right edge, and a tab beside it that folds it, or hides it and stays at the edge.

export type Edge = "left" | "right";

export interface EdgeOptions {
  edge: Edge;
  panel: HTMLElement;
  // The panel's id, which the tab controls.
  id: string;
  // The tab's name for a screen reader. It does not change with the panel: aria-expanded says which it is.
  name: string;
  // Draws the panel open, or as it is when it is not: folded to its names, or hidden.
  show(open: boolean): void;
}

export class EdgePanel {
  readonly element: HTMLElement;
  readonly tab: HTMLButtonElement;
  private open = true;
  // What the player chose with the tab, kept for the web app's life: null until they do.
  private chosen: boolean | null = null;
  private onChoose: () => void = () => undefined;

  constructor(private readonly options: EdgeOptions) {
    const { edge, panel, id, name } = options;
    panel.id = id;
    this.tab = el("button", { class: "edge-tab", attrs: { type: "button", "aria-label": name, "aria-expanded": "true", "aria-controls": id } }, icon("chevron"));
    this.element = el("div", { class: "edge", data: { edge } }, panel, this.tab);
    // A press with the mouse leaves the keyboard where it was: on a card, Enter still plays it, and the panel
    // is not folded by the next key. Reached with Tab, the tab is a button like any other.
    this.tab.addEventListener("mousedown", (event) => event.preventDefault());
    this.tab.addEventListener("click", () => {
      this.chosen = !this.open;
      this.setOpen(this.chosen);
      this.onChoose();
    });
    this.draw();
  }

  // The player's choice, or null while they have made none.
  get choice(): boolean | null {
    return this.chosen;
  }

  // Told when the player chooses with the tab, after the panel is drawn as they chose.
  setChooseHandler(handler: () => void): void {
    this.onChoose = handler;
  }

  // Draws the panel open or not, as the layout has room for it or the player chose. This is not a choice.
  setOpen(open: boolean): void {
    if (open !== this.open) {
      this.open = open;
      this.draw();
    }
  }

  private draw(): void {
    const { edge, show } = this.options;
    show(this.open);
    this.element.dataset.open = String(this.open);
    this.tab.setAttribute("aria-expanded", String(this.open));
    // Open, the arrow points to the window's edge the panel folds into, and folded, back out from it.
    this.tab.dataset.points = (edge === "right") === this.open ? "right" : "left";
  }
}
