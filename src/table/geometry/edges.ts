import type { Fit } from "../view";
import { centre, fitBox, hudInset } from "../space";
import { panelRect } from "./seats";

// The room kept between any two panels, in pixels.
const GAP = 6;

// Where the edge panels' middles stand in the view, in pixels from its top: the trick panel's at the left
// edge, the scores' at the right. src/table/TableLayout.cpp edgeMiddles().
export interface EdgeMiddles {
  left: number;
  right: number;
}

// Whether a seat's panel stands wholly above the table, where it is no side player.
function isTop(seatCount: number, step: number): boolean {
  const panel = panelRect(seatCount, 0, step);
  return panel !== null && panel.y + panel.h < 0;
}

// Half way down the view, or with four or five players half way from that side's player to the foot: the
// panel stands in the room below the side player. The side's player is the one nearest the table's middle
// in height among the seats at the sides. `height` is the view's, and `fit` where the view puts the table.
export function edgeMiddles(seatCount: number, fit: Fit, height: number): EdgeMiddles {
  const half = height / 2;
  if (seatCount !== 4 && seatCount !== 5) {
    return { left: half, right: half };
  }

  const under = (onLeft: boolean): number => {
    let bottom: number | null = null;
    let nearest = 0;
    for (let step = 1; step < seatCount; step++) {
      const panel = panelRect(seatCount, 0, step);
      if (panel === null || isTop(seatCount, step)) {
        continue;
      }
      const middle = { x: panel.x + panel.w / 2, y: panel.y + panel.h / 2 };
      const away = Math.abs(middle.y - centre.y);
      if (middle.x < centre.x === onLeft && (bottom === null || away < nearest)) {
        nearest = away;
        bottom = panel.y + panel.h;
      }
    }
    if (bottom === null) {
      return half;
    }
    const seatBottom = fit.y + (bottom - fitBox.y) * fit.scale;
    return (seatBottom + GAP + height - hudInset) / 2;
  };

  return { left: under(true), right: under(false) };
}
