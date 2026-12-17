import { settled, type LayoutChoice } from "./layoutChoice";
import type { WindowLayout } from "./layoutWatch";
import type { Size } from "./space";
import type { ViewLayout } from "./view";

// The menu bar's height, where the window has one.
export const MENU_BAR = 46;

// What a choice of table draws, everything that depends on it in one place, so that the menu bar and the table cannot
// disagree: the compact table and the scaled one have no bar, and the sheets and the menu take that from here.
export interface Drawing {
  // The menu bar's height: none where there is no bar.
  band: number;
  // The window is just under the line, which the bar's Full screen button is for.
  under: boolean;
  // The scale of the scaled table, 1 for any other.
  scale: number;
  // Whether the table is the compact one, which the stylesheet draws its dialogs and notices to suit.
  compact: boolean;
  // Whether the table has no menu bar: its pause menu and its offer to leave are a list.
  barless: boolean;
  // Whether the sheets are the scaled table's side, bottom and page sheets, and not the desktop's centred dialogs.
  scaledSheets: boolean;
  // Whether the table is drawn whole in an upright window the compact table does not fit, which a tablet is told to turn.
  turnHint: boolean;
  view: ViewLayout;
}

export function drawingFor(choice: LayoutChoice, size: Size): Drawing {
  const scaled = choice.kind === "scaled";
  const compact = choice.kind === "desktop" && choice.fit === "compact";
  return {
    band: choice.kind === "desktop" && !compact ? MENU_BAR : 0,
    under: choice.kind === "desktop" && choice.under,
    scale: scaled ? choice.scale : 1,
    compact,
    barless: choice.kind !== "desktop" || compact,
    scaledSheets: scaled,
    turnHint: choice.kind === "desktop" && choice.fit === "whole" && choice.ask === "question",
    view: scaled ? { kind: "scaled", size, scale: choice.scale } : { kind: "desktop", fit: choice.kind === "desktop" ? choice.fit : "whole" },
  };
}

// The choice for a window with its question answered by the table: whether the compact table fits a window this size,
// or none where no table is on screen.
export function choiceFor({ choice, size }: WindowLayout, fits: (size: Size) => boolean | null): LayoutChoice {
  return settled(choice, choice.kind === "desktop" && choice.ask !== undefined ? fits(size) : null);
}
