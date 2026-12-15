import { el } from "../dom/el";
import { tabAfter } from "./parts";

// The switch between a sheet's views, src/ui/SheetSwitch.cpp: a row of tabs in one pill, the chosen one green. The
// views share one place, and the ones not chosen are hidden by visibility, not by display, so that each keeps its
// share of the place's size and its own scroll.

export interface SwitchView {
  name: string;
  label: string;
  panel: HTMLElement;
}

export class SheetSwitch {
  readonly element: HTMLElement;
  private readonly tabs: HTMLButtonElement[];

  // `name` starts the ids, and `title` is the id of the sheet's title, which names the row.
  constructor(
    name: string,
    title: string,
    private readonly views: readonly SwitchView[],
  ) {
    this.tabs = views.map((view, index) => {
      const id = `${name}-tab-${view.name}`;
      const panel = `${name}-view-${view.name}`;
      const tab = el("button", { class: "switch-tab", attrs: { type: "button", role: "tab", id, "aria-controls": panel }, data: { view: view.name }, text: view.label });
      view.panel.id = panel;
      view.panel.setAttribute("role", "tabpanel");
      view.panel.setAttribute("aria-labelledby", id);
      tab.addEventListener("click", () => this.choose(index));
      tab.addEventListener("keydown", (event) => {
        const next = tabAfter(index, this.tabs.length, event.key);
        if (next !== null) {
          event.preventDefault();
          this.choose(next);
          this.tabs[next].focus({ preventScroll: true });
        }
      });
      return tab;
    });
    this.element = el("div", { class: "sheet-switch", attrs: { role: "tablist", "aria-labelledby": title } }, ...this.tabs);
    this.choose(0);
  }

  // The chosen tab is the row's one Tab stop, and its view, which the keyboard scrolls, is the next.
  private choose(index: number): void {
    this.tabs.forEach((tab, at) => {
      const { panel } = this.views[at];
      const chosen = at === index;
      tab.setAttribute("aria-selected", String(chosen));
      tab.tabIndex = chosen ? 0 : -1;
      panel.tabIndex = chosen ? 0 : -1;
      panel.style.visibility = chosen ? "" : "hidden";
    });
  }
}
