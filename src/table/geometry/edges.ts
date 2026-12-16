import type { Fit } from "../view";
import { centre, fitBox, hudInset, type Rect } from "../space";
import { isTop, panelRect } from "./seats";

// The room kept between any two panels, in pixels.
export const GAP = 6;

// Where the edge panels' middles stand in the view, in pixels from its top: the trick panel's at the left
// edge, the scores' at the right. src/table/TableLayout.cpp edgeMiddles().
export interface EdgeMiddles {
  left: number;
  right: number;
}

// The seats' panels where the view puts the whole table, in the view's pixels, by steps from the bottom.
export function seatRects(seatCount: number, fit: Fit): Rect[] {
  return Array.from({ length: seatCount }, (_, step) => {
    const panel = panelRect(seatCount, 0, step) ?? { x: 0, y: 0, w: 0, h: 0 };
    return { x: fit.x + (panel.x - fitBox.x) * fit.scale, y: fit.y + (panel.y - fitBox.y) * fit.scale, w: panel.w * fit.scale, h: panel.h * fit.scale };
  });
}

// Half way down the view, or with four or five players half way from that side's player to the foot: the
// panel stands in the room below the side player. The side's player is the one nearest the table's middle
// in height among the seats at the sides. `seats` are the seats' panels in the view's pixels, by steps from
// the bottom, and `height` is the view's.
export function edgeMiddles(seatCount: number, seats: readonly Rect[], height: number): EdgeMiddles {
  const half = height / 2;
  if (seatCount !== 4 && seatCount !== 5) {
    return { left: half, right: half };
  }

  const under = (onLeft: boolean): number => {
    let side: Rect | null = null;
    let nearest = 0;
    for (let step = 1; step < seatCount; step++) {
      const panel = panelRect(seatCount, 0, step);
      if (panel === null || isTop(seatCount, step)) {
        continue;
      }
      const middle = { x: panel.x + panel.w / 2, y: panel.y + panel.h / 2 };
      const away = Math.abs(middle.y - centre.y);
      if (middle.x < centre.x === onLeft && (side === null || away < nearest)) {
        nearest = away;
        side = seats[step];
      }
    }
    if (side === null) {
      return half;
    }
    return (side.y + side.h + GAP + height - hudInset) / 2;
  };

  return { left: under(true), right: under(false) };
}
