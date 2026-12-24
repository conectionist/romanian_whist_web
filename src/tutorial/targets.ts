import type { Card } from "../net/protocol";
import type { Step } from "./coach";
import { HUMAN_SEAT } from "./lesson";
import { intersects, united, type Rect } from "./placement";
import type { Spot } from "./steps";

// What on the screen each part of a step is: the elements, and their rectangles in the window's pixels.

const VISIBLE_SHEET = ".sheet-layer:not([hidden]) .sheet:not([hidden])";

// What a lesson keeps lit and usable, on any table and at any step: the hint to turn a phone or a tablet sideways, the phone's
// control with the panel it opens, and the menu bar's Full screen button. Each is also a Full screen or Bigger table button,
// which a lesson would otherwise shut away from the person with the rest.
const KEPT = [".rotate-hint", ".tablet-hint", ".phone-control", ".bigger-panel", ".menu-band .menu-full"].join(", ");

export interface TargetSource {
  // The card a seat has on the felt, which is what its card in the trick is called by.
  cardOnTable(seat: number): Card | null;
}

function isShown(node: Element): boolean {
  if (!(node instanceof HTMLElement) || node.hidden) {
    return false;
  }
  const box = node.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
}

function shown(nodes: Iterable<Element>): HTMLElement[] {
  return Array.from(nodes).filter((node): node is HTMLElement => isShown(node));
}

export class Targets {
  constructor(
    private readonly frame: HTMLElement,
    private readonly source: TargetSource,
  ) {}

  private all(selector: string): HTMLElement[] {
    return shown(this.frame.querySelectorAll(selector));
  }

  private one(selector: string): HTMLElement[] {
    return this.all(selector).slice(0, 1);
  }

  private sheet(name: string): string {
    return `${VISIBLE_SHEET}[data-sheet="${name}"]`;
  }

  // The elements a spot is, none when the table does not draw it in this form.
  elementsOf(spot: Spot): HTMLElement[] {
    const seat = spot.seat;
    switch (spot.part) {
      case "hand":
        return this.all(".hand .hcard");
      case "handCard":
        return spot.card === null ? [] : this.all(`.hand .hcard[data-card="${spot.card}"]`);
      case "bidStrip":
        return this.one(".bidstrip");
      case "bidButton":
        return this.all(`.bidstrip .opt[data-bid="${spot.index}"]`);
      case "trump":
        return this.one(".trump-tray");
      case "playerCard":
        return this.all(`.panel.seat[data-seat="${seat}"]`);
      case "openCards":
        return this.all(`.open-cards[data-seat="${seat}"] .card`);
      case "openCard":
        return spot.card === null ? [] : this.all(`.open-cards[data-seat="${seat}"] .card[data-card="${spot.card}"]`);
      case "tableCard": {
        const card = this.source.cardOnTable(seat);
        return card === null ? [] : this.all(`.trick .card[data-card="${card}"]`);
      }
      case "tableCards":
        return this.all(".trick .card");
      case "leadMark":
        return this.one(".lead-mark");
      case "roundPanel":
        return this.one(".roundpanel, .round-chip");
      case "cardsDealt":
        return this.one(".roundpanel .rp-sub > span:first-child, .round-chip .chip-about");
      case "scoreboard":
        return this.all("#edge-scores, #edge-scores ~ .edge-tab");
      case "runColumn":
        return this.all("#edge-scores .run-column");
      case "trickPanel":
        return this.all("#edge-trick, #edge-trick ~ .edge-tab");
      case "lastTrickButton":
        return this.one('.corner-buttons [data-button="last-trick"]');
      case "lastTrickSheet":
        return this.one(this.sheet("last-trick"));
      case "lastTrickClose":
        return this.one(`${this.sheet("last-trick")} [data-action="close"]`);
      case "roundResults":
        return this.one(`${this.sheet("round")} .sheet-table`);
      case "roundRow":
        return this.all(`${this.sheet("round")} .sheet-table [data-row="${seat}"]`);
      case "roundContinue":
        return this.one(`${this.sheet("round")} [data-action="continue"]`);
      case "standings":
        // The words above the table are what it says, so they are lit with it.
        return this.all(`${this.sheet("game-over")} :is(.sheet-title, .sheet-meta, .sheet-table)`);
      case "finalHistory":
        return this.one(`${this.sheet("game-over")} [data-action="history"]`);
      case "finalNewGame":
        return this.one(`${this.sheet("game-over")} [data-action="play-again"]`);
      case "finalMainMenu":
        return this.one(`${this.sheet("game-over")} [data-action="main-menu"]`);
      case "menuBar":
        return this.one('.menu-band, .corner-buttons [data-button="menu"]');
    }
  }

  // The window's own origin, which every rectangle is counted from.
  private origin(): { x: number; y: number } {
    const box = this.frame.getBoundingClientRect();
    return { x: box.left, y: box.top };
  }

  rectOf(nodes: readonly HTMLElement[]): Rect | null {
    if (nodes.length === 0) {
      return null;
    }
    const origin = this.origin();
    let left = Number.POSITIVE_INFINITY;
    let top = Number.POSITIVE_INFINITY;
    let right = Number.NEGATIVE_INFINITY;
    let bottom = Number.NEGATIVE_INFINITY;
    for (const node of nodes) {
      const box = node.getBoundingClientRect();
      left = Math.min(left, box.left);
      top = Math.min(top, box.top);
      right = Math.max(right, box.right);
      bottom = Math.max(bottom, box.bottom);
    }
    return { x: left - origin.x, y: top - origin.y, w: right - left, h: bottom - top };
  }

  // Where a spot shows, which is what is lit of it. A card of your hand rises out of its place under the mouse, and your
  // name panel lies over its foot. The run column's cells are wider than their words, which would put the ring through the
  // column beside it.
  shownRectOf(spot: Spot, nodes: readonly HTMLElement[]): Rect | null {
    const rect = this.rectOf(nodes);
    if (rect === null) {
      return null;
    }
    if (spot.part === "hand" || spot.part === "handCard") {
      const faces = this.rectOf(nodes.flatMap((node) => Array.from(node.querySelectorAll<HTMLElement>(".face"))));
      const cards = faces === null ? rect : united(rect, faces);
      const panel = this.rectOf(this.all(`.panel.seat[data-seat="${HUMAN_SEAT}"]`));
      return panel !== null && intersects(panel, cards) && panel.y > cards.y ? { ...cards, h: panel.y - cards.y } : cards;
    }
    if (spot.part === "runColumn") {
      const words = nodes.flatMap((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        const box = range.getBoundingClientRect();
        return box.width > 0 ? [box.left - this.origin().x] : [];
      });
      const left = Math.min(...words, rect.x + rect.w);
      return { ...rect, x: left, w: rect.x + rect.w - left };
    }
    return rect;
  }

  // What of a hand lies over the card asked for: the cards after it, each drawn on top of the one before.
  cardsOver(nodes: readonly HTMLElement[]): Rect[] {
    const slot = Number(nodes[0]?.dataset.slot);
    return this.all(".hand .hcard")
      .filter((node) => Number(node.dataset.slot) > slot)
      .flatMap((node) => this.rectOf([node]) ?? []);
  }

  // The table's wood, which a bubble over it hides what is played on it.
  tableRect(): Rect {
    const wood = this.frame.querySelector<HTMLElement>(".table-top .wood");
    return (wood !== null && isShown(wood) ? this.rectOf([wood]) : null) ?? this.windowRect();
  }

  // The window as a rectangle.
  windowRect(): Rect {
    const box = this.frame.getBoundingClientRect();
    return { x: 0, y: 0, w: box.width, h: box.height };
  }

  // What a step's press goes through to: the controls it asks for, as the table draws them now.
  askedOf(step: Step): HTMLElement[] {
    return step.click.flatMap((spot) => this.elementsOf(spot));
  }

  // The elements the lesson keeps lit and usable that a press reaches now. A sheet over the table, or a window the notice for
  // one too small covers, takes them out of reach.
  kept(): HTMLElement[] {
    return this.all(KEPT).filter((node) => this.reachable(node));
  }

  // The buttons among those, which the keyboard has as stops.
  keptButtons(): HTMLElement[] {
    return this.kept().flatMap((node) => (node.matches("button") ? [node] : shown(node.querySelectorAll("button"))));
  }

  // Whether a press on one of the buttons of this element, or on it if it is one, reaches it: nothing but the lesson's own layer
  // lies over its middle. The turn hint takes a touch only on its button, which a browser with no full screen does not show; it
  // is then kept while no sheet or notice lies over its middle.
  private reachable(node: HTMLElement): boolean {
    const topAt = (part: HTMLElement): Element | undefined => {
      const box = part.getBoundingClientRect();
      return document.elementsFromPoint(box.left + box.width / 2, box.top + box.height / 2).find((each) => each.closest(".coach-layer") === null);
    };
    const buttons = node.matches("button") ? [node] : shown(node.querySelectorAll("button"));
    if (buttons.length === 0) {
      return topAt(node)?.closest(".sheet-layer, .notices, .too-small") == null;
    }
    return buttons.some((button) => {
      const top = topAt(button);
      return top !== undefined && button.contains(top);
    });
  }

  // The things the table draws that a step does not light, as one rectangle each, which a bubble should keep off.
  panelsAround(lit: readonly HTMLElement[]): Rect[] {
    const candidates = this.all(
      [
        ".panel.seat",
        ".roundpanel",
        ".round-chip",
        ".prompt-line",
        "#edge-scores",
        "#edge-trick",
        ".edge-tab",
        ".trump-tray",
        ".corner-buttons .btn",
        ".bidstrip",
        ".menu-band",
        ".lead-mark",
      ].join(", "),
    );
    const cards = this.all(".hand .hcard, .open-cards .card, .trick .card");
    const kept = [...candidates, ...cards].filter((node) => !lit.some((on) => on === node || on.contains(node) || node.contains(on)));
    return kept.flatMap((node) => {
      const rect = this.rectOf([node]);
      return rect === null ? [] : [rect];
    });
  }

  // The sheets that are open, with the one that holds what a step lights: its other rows are worth reading too.
  sheetsAround(): Rect[] {
    return this.all(VISIBLE_SHEET).flatMap((sheet) => {
      const rect = this.rectOf([sheet]);
      return rect === null ? [] : [rect];
    });
  }

  // Whether a sheet is open, over a table the dim of the sheet is already on.
  sheetIsUp(): boolean {
    return this.all(VISIBLE_SHEET).length > 0;
  }
}
