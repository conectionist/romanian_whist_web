import { cardBackUrl, feltUrl, woodUrl } from "../assets/assets";
import { el, svg } from "../dom/el";
import { t } from "../i18n/t";
const ORNAMENT_WIDTH = 120;
const ORNAMENT_HEIGHT = 12;

// The lettering's lines from the phrase the catalogue gives: split at line breaks, one line or two.
export function logoLinesFrom(phrase: string): string[] {
  return phrase
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

export function logoLines(): string[] {
  return logoLinesFrom(t("TableTopItem", "Romanian\nWhist", [], { comment: "The logo on the table: its lines, split by line breaks. One line or two." }));
}

// One of the two ornaments: strokes over the lettering, waves under it, and a diamond in both. The
// dots are over the lettering only.
export function ornament(wavy: boolean): SVGSVGElement {
  const stroke = { "stroke-width": "1.2", stroke: "currentColor" };
  const path = (d: string, fill: string) =>
    svg("path", { attrs: { d, fill, ...stroke, "stroke-linejoin": "miter", "stroke-miterlimit": "4" } });
  const parts: SVGElement[] = [
    path(wavy ? "M2 6C20 0 30 12 48 6M72 6C90 0 100 12 118 6" : "M2 6H48M72 6H118", "none"),
    path("M60 1L65 6L60 11L55 6Z", "currentColor"),
  ];
  if (!wavy) {
    for (const cx of ["50", "70"]) {
      parts.push(svg("circle", { attrs: { cx, cy: "6", r: "1.6", fill: "currentColor", ...stroke } }));
    }
  }
  return svg("svg", { attrs: { viewBox: `0 0 ${ORNAMENT_WIDTH} ${ORNAMENT_HEIGHT}`, "aria-hidden": "true" } }, ...parts);
}

// The rectangular plaque the main menu page and the language dialog show: the lettering between its
// two ornaments, and a club at each end, at the size its page sets.
export function plaqueFor(lines: readonly string[]): HTMLElement {
  const letters = el("div", { class: "medal-letters" }, ...lines.map((line) => el("div", { text: line })));
  const stack = el("div", { class: "medal-stack" }, ornament(false), letters, ornament(true));
  return el(
    "div",
    { class: "medal plaque" },
    stack,
    el("span", { class: "club left", attrs: { "aria-hidden": "true" }, text: "♣" }),
    el("span", { class: "club right", attrs: { "aria-hidden": "true" }, text: "♣" }),
  );
}

// The wooden rim, the bead and the felt, which are one picture on the table.
export class TableTop {
  readonly element: HTMLElement;

  constructor() {
    this.element = el("div", { class: "table-top" }, el("div", { class: "wood" }), el("div", { class: "felt" }, el("div", { class: "felt-line" })));
    this.element.style.setProperty("--wood-texture", `url("${woodUrl}")`);
    this.element.style.setProperty("--felt-texture", `url("${feltUrl}")`);
  }
}

// The URLs a first paint of the table needs, for a page that waits for them.
export const TABLE_PICTURES: readonly string[] = [woodUrl, feltUrl, cardBackUrl];
