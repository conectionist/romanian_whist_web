import { el, svg } from "../dom/el";
import { icon } from "../dom/icons";
import { t } from "../i18n/t";
import type { Step } from "./coach";
import {
  HOLE_RADIUS,
  POINTER_SIZE,
  RING_REACH,
  SHEET_DIM,
  SMALL_PIXELS,
  SOFT_REACH,
  addToRings,
  bodyPixels,
  countLeft,
  grown,
  place,
  placeFixed,
  placeFoldable,
  titlePixels,
  type Look,
  type Placement,
  type Rect,
  type Ring,
  type Surroundings,
} from "./placement";
import type { Targets } from "./targets";

// What the lesson draws over the table: the dim with holes where a step lights something, a gold ring round what it
// is about, the bubble that speaks, and a shield that keeps the mouse off all but what is asked for. It decides
// nothing: it shows the step it is given, and tells which button was pressed. A bubble that covers much of a place its step
// lights can be folded to a small tab, which stands where nothing is lit, and opened again.

export interface LayerEvents {
  next(): void;
  leave(): void;
}

// A rounded rectangle as a path, for a hole in the dim.
function holePath(rect: Rect): string {
  const r = Math.min(HOLE_RADIUS, rect.w / 2, rect.h / 2);
  const { x, y, w, h } = rect;
  return `M${x + r},${y}H${x + w - r}A${r},${r} 0 0 1 ${x + w},${y + r}V${y + h - r}A${r},${r} 0 0 1 ${x + w - r},${y + h}H${x + r}A${r},${r} 0 0 1 ${x},${y + h - r}V${y + r}A${r},${r} 0 0 1 ${x + r},${y}Z`;
}

// What the fold button and the tab say they open and close.
const TEXT_ID = "coach-text";

export class CoachLayer {
  readonly element: HTMLElement;
  private readonly dim: SVGSVGElement;
  private readonly fill: SVGRectElement;
  private readonly cover: SVGRectElement;
  private readonly cutout: SVGPathElement;
  private readonly shield: SVGPathElement;
  // What lies over the control asked for, and is kept off it as the rest is.
  private readonly over: SVGPathElement;
  private readonly rings: HTMLElement;
  private readonly bubble: HTMLElement;
  private readonly title: HTMLElement;
  private readonly text: HTMLElement;
  private readonly foot: HTMLElement;
  private readonly leaveButton: HTMLButtonElement;
  private readonly count: HTMLElement;
  private readonly nextButton: HTMLButtonElement;
  private readonly pointer: HTMLElement;
  private readonly foldButton: HTMLButtonElement;
  // The tab the bubble is folded to, and the step's count that it shows.
  private readonly tab: HTMLButtonElement;
  private readonly tabCount: HTMLElement;
  private folded = false;
  private step: Step | null = null;
  private placed: Placement | null = null;

  constructor(
    frame: HTMLElement,
    private readonly targets: Targets,
    events: LayerEvents,
  ) {
    // The dim is a rectangle seen through a mask that the lit places are cut out of: holes that overlap are one hole.
    this.cover = svg("rect", { attrs: { fill: "white" } });
    this.cutout = svg("path", { attrs: { fill: "black" } });
    const mask = svg("mask", { attrs: { id: "coach-mask", maskUnits: "userSpaceOnUse" } }, this.cover, this.cutout);
    this.fill = svg("rect", { class: "coach-dim-fill", attrs: { mask: "url(#coach-mask)" } });
    this.shield = svg("path", { class: "coach-shield", attrs: { "fill-rule": "evenodd" } });
    this.over = svg("path", { class: "coach-shield" });
    this.dim = svg("svg", { class: "coach-dim", attrs: { "aria-hidden": "true" } }, svg("defs", {}, mask), this.fill, this.shield, this.over);
    this.rings = el("div", { class: "coach-rings", attrs: { "aria-hidden": "true" } });
    this.title = el("h2", { class: "coach-title" });
    this.text = el("div", { class: "coach-text", attrs: { id: TEXT_ID } });
    this.leaveButton = el("button", { class: "coach-leave", attrs: { type: "button" }, text: t("tutorial", "Leave tutorial") });
    this.count = el("span", { class: "coach-count" });
    this.nextButton = el("button", { class: "coach-next", attrs: { type: "button" }, text: t("tutorial", "Next") });
    this.foot = el("div", { class: "coach-foot" }, this.leaveButton, this.count, this.nextButton);
    // Points down, and is turned for the other sides.
    const tip = svg("svg", { attrs: { viewBox: "-14 -1 28 16" } }, svg("path", { attrs: { d: `M${-POINTER_SIZE},0L0,${POINTER_SIZE}L${POINTER_SIZE},0Z` } }));
    this.pointer = el("div", { class: "coach-pointer", attrs: { "aria-hidden": "true" } }, tip);
    const fold = t("tutorial", "Fold the bubble away");
    this.foldButton = el("button", { class: "coach-fold", attrs: { type: "button", "aria-label": fold, title: fold, "aria-expanded": "true", "aria-controls": TEXT_ID } }, icon("chevron"));
    this.tabCount = el("span", { class: "coach-tab-count" });
    this.tab = el("button", { class: "coach-tab", attrs: { type: "button", "aria-expanded": "false", "aria-controls": TEXT_ID } }, this.tabCount, icon("chevron"));
    this.bubble = el("div", { class: "coach-bubble", attrs: { role: "group", tabindex: "-1" } }, this.pointer, this.title, this.text, this.foot, this.foldButton, this.tab);
    this.element = el("div", { class: "coach-layer" }, this.dim, this.rings, this.bubble);
    this.element.hidden = true;
    this.leaveButton.addEventListener("click", () => events.leave());
    this.nextButton.addEventListener("click", () => events.next());
    this.foldButton.addEventListener("click", () => this.fold(true));
    this.tab.addEventListener("click", () => this.fold(false));
    frame.append(this.element);
    new ResizeObserver(() => this.refresh()).observe(frame);
    // A card rises under the pointer, and at a press that only picks it: its light goes with it, and the bubble stays.
    for (const type of ["pointerover", "pointerout", "click"]) {
      frame.addEventListener(type, () => requestAnimationFrame(() => this.light()));
    }
  }

  get shown(): Step | null {
    return this.step;
  }

  get bubbleElement(): HTMLElement {
    return this.bubble;
  }

  get next(): HTMLButtonElement | null {
    return this.nextButton.hidden ? null : this.nextButton;
  }

  get leave(): HTMLButtonElement {
    return this.leaveButton;
  }

  // The buttons the keyboard can stop on in the bubble, in the order of its stops: the tab alone while the bubble is folded.
  get buttons(): HTMLButtonElement[] {
    if (this.folded) {
      return [this.tab];
    }
    return [...(this.next === null ? [] : [this.next]), this.leaveButton, ...(this.foldButton.hidden ? [] : [this.foldButton])];
  }

  // Whether this is the button that folds the bubble away or the tab that opens it again.
  isFold(node: Node | null): boolean {
    return node === this.foldButton || node === this.tab;
  }

  // Whether this element is the bubble or in it.
  holds(node: Node | null): boolean {
    return node !== null && this.bubble.contains(node);
  }

  // A step on show again, worded anew for a table that changed, stays as folded or open as it was.
  show(step: Step): void {
    if (this.step?.number !== step.number) {
      this.folded = false;
    }
    this.step = step;
    this.title.textContent = step.title;
    this.bubble.setAttribute("aria-label", step.title);
    this.bubble.dataset.step = String(step.number);
    this.text.replaceChildren(...step.body.split("\n\n").map((paragraph) => el("p", { text: paragraph })));
    this.count.textContent = t("tutorial", "Step %1 of %2", [step.number, step.count]);
    this.tabCount.textContent = this.count.textContent;
    this.tab.setAttribute("aria-label", t("tutorial", "Open the bubble again, step %1 of %2", [step.number, step.count]));
    this.nextButton.hidden = step.ending !== "next";
    this.element.hidden = false;
    this.refresh();
  }

  hide(): void {
    this.step = null;
    this.placed = null;
    this.element.hidden = true;
  }

  // Draws the dim, its holes and the rings where the table now has what the step lights, and says where that is.
  private light(): { window: Rect; lit: Rect[]; ringed: Rect[]; places: Rect[]; nodes: HTMLElement[]; kept: Rect[] } | null {
    const step = this.step;
    if (step === null) {
      return null;
    }
    const window = this.targets.windowRect();
    this.dim.setAttribute("viewBox", `0 0 ${window.w} ${window.h}`);

    const lit: Rect[] = [];
    const ringed: Rect[] = [];
    const rings: Ring[] = [];
    const holes: Rect[] = [];
    const lights: HTMLElement[] = [];
    for (const spot of step.lit) {
      const nodes = this.targets.elementsOf(spot);
      const rect = this.targets.shownRectOf(spot, nodes);
      if (rect === null) {
        continue;
      }
      lights.push(...nodes);
      lit.push(rect);
      if (spot.ring) {
        ringed.push(rect);
        addToRings(rings, spot.part, rect);
      } else {
        holes.push(grown(rect, SOFT_REACH));
      }
    }
    const ringBoxes = rings.map((ring) => grown(ring.rect, RING_REACH));
    holes.push(...ringBoxes);
    // The places the step lights, as the dim shows them.
    const places = [...holes];
    // What the lesson keeps usable is lit with the rest and left out of the shield, whatever the step.
    const kept = this.targets.kept().flatMap((node) => this.targets.rectOf([node]) ?? []);
    holes.push(...kept.map((rect) => grown(rect, SOFT_REACH)));

    for (const rect of [this.fill, this.cover]) {
      rect.setAttribute("width", String(window.w));
      rect.setAttribute("height", String(window.h));
    }
    this.cutout.setAttribute("d", holes.map(holePath).join(""));
    this.placeShield(step, window, kept);
    this.dim.style.opacity = this.targets.sheetIsUp() ? String(SHEET_DIM) : "1";

    this.rings.replaceChildren(
      ...ringBoxes.map((box) => {
        const ring = el("div", { class: "coach-ring" });
        ring.style.left = `${box.x}px`;
        ring.style.top = `${box.y}px`;
        ring.style.width = `${box.w}px`;
        ring.style.height = `${box.h}px`;
        return ring;
      }),
    );

    return { window, lit, ringed, places, nodes: lights, kept };
  }

  // Draws the step on show again where the table now has its parts, for a window that changed or a table that moved.
  refresh(): void {
    const drawn = this.light();
    if (drawn === null) {
      return;
    }
    const { window, lit, ringed, places, nodes, kept } = drawn;
    const around = { panels: this.targets.panelsAround(nodes), sheets: this.targets.sheetsAround(), table: this.targets.tableRect() };
    this.bubble.dataset.folded = String(this.folded);
    if (this.folded) {
      this.placeTab(window, lit, ringed, around, kept);
      return;
    }
    // A window too narrow for the foot to stand in one row gets it in two.
    const placeAll = () => place((look) => this.measure(look, false), window, lit, ringed, around, kept) ?? place((look) => this.measure(look, true), window, lit, ringed, around, kept);
    // A bubble that covers much of what is lit has a button to fold it away, and its title keeps clear of the button.
    const { placement, foldable } = placeFoldable((room) => {
      this.bubble.dataset.foldable = String(room);
      return placeAll();
    }, places);
    this.foldButton.hidden = !foldable;
    this.placed = placement;
    if (placement === null) {
      return;
    }
    this.setLook(placement.look);
    this.bubble.dataset.stacked = String(this.countAt(placement.look, placement.box.w) === null);
    const style = this.bubble.style;
    style.width = `${placement.box.w}px`;
    style.left = `${placement.box.x}px`;
    style.top = `${placement.box.y}px`;
    style.height = placement.scrolls ? `${placement.box.h}px` : "";
    this.bubble.dataset.scrolls = String(placement.scrolls);
    this.bubble.dataset.side = placement.side;
    this.pointer.style.left = placement.side === "top" || placement.side === "bottom" ? `${placement.along}px` : "";
    this.pointer.style.top = placement.side === "left" || placement.side === "right" ? `${placement.along}px` : "";
    this.positionCount(placement.look, placement.box.w);
  }

  // The bubble folded to its tab, which stands where nothing lit and nothing kept is.
  private placeTab(window: Rect, lit: Rect[], ringed: Rect[], around: Surroundings, kept: Rect[]): void {
    const style = this.bubble.style;
    style.width = "";
    style.height = "";
    const tab = placeFixed({ w: this.bubble.offsetWidth, h: this.bubble.offsetHeight }, window, lit, ringed, around, kept);
    this.placed = tab;
    if (tab === null) {
      return;
    }
    style.left = `${tab.box.x}px`;
    style.top = `${tab.box.y}px`;
    this.bubble.dataset.side = "none";
    this.bubble.dataset.scrolls = "false";
  }

  // Folds the bubble to its tab, or opens it again, and puts the keyboard on the button that undoes it.
  private fold(folded: boolean): void {
    this.folded = folded;
    this.refresh();
    const back = folded ? this.tab : this.foldButton.hidden ? (this.next ?? this.bubble) : this.foldButton;
    back.focus({ preventScroll: true });
  }

  // The shield has a hole for each control the step asks for, and covers what lies over it there: the rest of the window
  // does not light up or rise under the mouse, as it would not be taken. Its shapes are changed and never made anew: a new
  // one under the mouse would be entered, which draws the light again, without end.
  private placeShield(step: Step, window: Rect, kept: readonly Rect[]): void {
    const open: Rect[] = [...kept];
    const over: Rect[] = [];
    for (const spot of step.click) {
      const nodes = this.targets.elementsOf(spot);
      const rect = this.targets.shownRectOf(spot, nodes);
      if (rect === null) {
        continue;
      }
      open.push(rect);
      if (spot.part === "handCard") {
        over.push(...this.targets.cardsOver(nodes));
      }
    }
    const box = ({ x, y, w, h }: Rect) => `M${x},${y}h${w}v${h}h${-w}Z`;
    this.shield.setAttribute("d", [window, ...open].map(box).join(""));
    this.over.setAttribute("d", over.map(box).join(""));
  }

  private setLook(look: Look): void {
    const style = this.bubble.style;
    style.setProperty("--coach-body", `${bodyPixels(look)}px`);
    style.setProperty("--coach-title", `${titlePixels(look)}px`);
    style.setProperty("--coach-small", `${SMALL_PIXELS}px`);
    style.setProperty("--coach-pad", `${Math.round(24 * look.scale)}px`);
    style.setProperty("--coach-foot", `${Math.round(38 * look.scale)}px`);
    style.setProperty("--coach-next-pad", `${Math.round(22 * look.scale)}px`);
  }

  // Where the count stands in the foot, or null when Leave, the count and Next do not fit side by side.
  private countAt(look: Look, width: number): number | null {
    const pad = Math.round(24 * look.scale);
    return countLeft(width, pad, this.leaveButton.offsetWidth, this.count.offsetWidth, this.next === null ? null : this.nextButton.offsetWidth);
  }

  private positionCount(look: Look, width: number): void {
    const left = this.bubble.dataset.stacked === "true" ? null : this.countAt(look, width);
    this.count.style.left = left === null ? "" : `${left - Math.round(24 * look.scale)}px`;
  }

  // The size the bubble is in a look, or null when its foot has no room at that width in one row and `stacked` is not asked for.
  private measure(look: Look, stacked: boolean): { w: number; h: number } | null {
    this.setLook(look);
    const style = this.bubble.style;
    style.width = `${look.width}px`;
    style.height = "";
    this.bubble.dataset.scrolls = "false";
    this.bubble.dataset.stacked = "false";
    if (this.countAt(look, look.width) === null) {
      if (!stacked) {
        return null;
      }
      this.bubble.dataset.stacked = "true";
    }
    return { w: look.width, h: this.bubble.offsetHeight };
  }

  get placement(): Placement | null {
    return this.placed;
  }
}
