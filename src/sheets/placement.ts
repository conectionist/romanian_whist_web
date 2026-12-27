import type { SheetName } from "../play/sheets";

// Where a sheet is placed on the phone's table: a side sheet for a quick look at the table's records, a bottom sheet for what
// ends or pauses the game and for settings, a page for what is filled in before a table and for the history, the score race
// and the rules, which need the whole window. The desktop's table has the centred dialog for all.
export type Placement = "dialog" | "side" | "bottom" | "page";

// What the layer calls a sheet: the sheets the flow names, and the menu list that replaces the pause and the
// offer to leave where the menu bar is gone.
export type SheetKey = SheetName | "menu";

const SIDE: readonly SheetKey[] = ["last-trick"];
const PAGE: readonly SheetKey[] = ["history", "race", "rules", "new-game", "online", "create-table", "lobby", "about"];

export function placementFor(name: SheetKey, phone: boolean): Placement {
  if (!phone) {
    return "dialog";
  }
  if (SIDE.includes(name)) {
    return "side";
  }
  return PAGE.includes(name) ? "page" : "bottom";
}

// A side sheet is as wide as this much of the window, up to the most, so the table stays in view beside it.
export const SIDE_SHARE = 0.46;
export const SIDE_MOST = 420;

export function sideWidthFor(windowWidth: number): number {
  return Math.min(SIDE_MOST, Math.round(windowWidth * SIDE_SHARE));
}

// The action a page holds in its bar: the one that does what the page is for. The history, the race and the rules have
// none, only Back.
export const PAGE_ACTION: Readonly<Record<string, string>> = {
  "new-game": "deal",
  online: "join",
  "create-table": "create",
  lobby: "start",
};

// The pages that say in their bar what keeps them from going ahead, and the selector of the line that says it: their forms are
// longer than the window. Play online says it under the table's code, since a keyboard on the screen can leave the field in
// sight and its bar out of it.
export const REASON_IN_BAR: Readonly<Record<string, string>> = {
  "new-game": ".ng-error",
  "create-table": ".ng-error",
  lobby: ".lobby-note",
};
