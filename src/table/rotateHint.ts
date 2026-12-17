import { el } from "../dom/el";
import { t } from "../i18n/t";
import { TURN_HINT_KEY } from "../storage/keys";
import { fullscreenButton } from "./fullscreen";

// What a phone held upright is told: the table is fitted to the window's width, which makes it small there. The
// stylesheet shows it, only to a narrow upright touch screen. Where the browser has full screen the hint offers it,
// which holds the phone sideways too.
export function rotateHint(): HTMLElement {
  return el("div", { class: "panel rotate-hint", attrs: { role: "note" } }, el("span", { text: t("hint", "Turn your phone sideways: the table needs the room.") }), fullscreenButton("notice-btn hint-btn"));
}

// Where the tablet's hint may stand: the band of the view between what is above it and the table, and the width of the
// view. The form it takes follows the room: its text over its button, the three in a row, or none.
export interface HintBand {
  top: number;
  bottom: number;
  width: number;
}

const HINT_WIDTH = 560;
const HINT_ROW_WIDTH = 760;
const HINT_AIR = 16;

// Whether the hint was put away in this visit. Kept in the session's storage, which a private window may refuse.
let putAwayHere = false;

export function turnHintPutAway(): boolean {
  try {
    return window.sessionStorage.getItem(TURN_HINT_KEY) === "1";
  } catch {
    return putAwayHere;
  }
}

function putAwayTurnHint(): void {
  putAwayHere = true;
  try {
    window.sessionStorage.setItem(TURN_HINT_KEY, "1");
  } catch {
    // Kept in memory for the visit.
  }
}

// What an upright tablet is told where the compact table does not fit it: to turn it sideways, which it does, with full
// screen where the browser has it. It stands in the empty band between the corner panels and the table, and can be put
// away for the visit.
export class TabletHint {
  readonly element: HTMLElement;
  private readonly close: HTMLButtonElement;

  constructor() {
    this.close = el("button", { class: "hint-close", attrs: { type: "button", "aria-label": t("historysheet", "Close") }, text: "×" });
    this.close.addEventListener("click", () => {
      putAwayTurnHint();
      this.hide();
    });
    this.element = el(
      "div",
      { class: "panel tablet-hint", attrs: { role: "note" } },
      el("span", { class: "hint-text", text: t("hint", "Turn your tablet sideways: the table needs the room.") }),
      fullscreenButton("notice-btn hint-btn"),
      this.close,
    );
    this.element.hidden = true;
  }

  hide(): void {
    this.element.hidden = true;
  }

  // Stands in the band, centred, in the form that fits its height; hidden where neither does or it was put away.
  place(band: HintBand | null): void {
    if (band === null || turnHintPutAway()) {
      this.hide();
      return;
    }
    const room = band.bottom - band.top;
    const style = this.element.style;
    this.element.hidden = false;
    style.visibility = "hidden";
    for (const [form, width] of [["stacked", HINT_WIDTH], ["row", HINT_ROW_WIDTH]] as const) {
      this.element.dataset.form = form;
      style.width = `${Math.min(width, band.width - 2 * HINT_AIR)}px`;
      const height = this.element.offsetHeight;
      if (height <= room) {
        style.top = `${band.top + (room - height) / 2}px`;
        style.visibility = "";
        return;
      }
    }
    this.hide();
    style.visibility = "";
  }
}
