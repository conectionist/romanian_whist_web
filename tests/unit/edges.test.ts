import { describe, expect, it } from "vitest";
import { edgeMiddles, seatRects } from "../../src/table/geometry/edges";
import { panelRect } from "../../src/table/geometry/seats";
import { fitFor, type Fit } from "../../src/table/view";
import { fitBox } from "../../src/table/space";

// Where the view puts the table, for a view of this size.
function fitOf(w: number, h: number): Fit {
  const fit = fitFor({ w, h });
  if (fit === null) {
    throw new Error("a view with room");
  }
  return fit;
}

// A table unit's height in the view's pixels.
const pixelY = (fit: Fit, y: number) => fit.y + (y - fitBox.y) * fit.scale;

describe("the edge panels' middles", () => {
  it("are half way down the view with two, three or six players", () => {
    for (const seats of [2, 3, 6]) {
      expect(edgeMiddles(seats, seatRects(seats, fitOf(1366, 594)), 594), `${seats} players`).toEqual({ left: 297, right: 297 });
      expect(edgeMiddles(seats, seatRects(seats, fitOf(820, 1134)), 1134), `${seats} players`).toEqual({ left: 567, right: 567 });
    }
  });

  it("are half way from the side player's card to the foot with four players", () => {
    const fit = fitOf(1366, 594);
    const side = panelRect(4, 0, 1)!;
    const expected = (pixelY(fit, side.y + side.h) + 6 + 594 - 8) / 2;
    const { left, right } = edgeMiddles(4, seatRects(4, fit), 594);
    expect(left).toBeCloseTo(expected, 9);
    // The table is the same at both sides.
    expect(right).toBeCloseTo(expected, 9);
  });

  it("take the side player nearest the table's middle with five, who is the lower one", () => {
    const fit = fitOf(1024, 722);
    const lower = panelRect(5, 0, 1)!;
    const upper = panelRect(5, 0, 2)!;
    expect(upper.y).toBeLessThan(lower.y);
    const expected = (pixelY(fit, lower.y + lower.h) + 6 + 722 - 8) / 2;
    const { left, right } = edgeMiddles(5, seatRects(5, fit), 722);
    expect(left).toBeCloseTo(expected, 9);
    expect(right).toBeCloseTo(expected, 9);
  });

  it("stand below the side player and above the foot, in every window the desktop's table gets", () => {
    for (const [w, h] of [
      [1366, 594],
      [1920, 1034],
      [1024, 722],
      [1280, 754],
      [820, 1134],
      [390, 798],
    ]) {
      const fit = fitOf(w, h);
      for (const seats of [4, 5]) {
        const side = panelRect(seats, 0, 1)!;
        const { left, right } = edgeMiddles(seats, seatRects(seats, fit), h);
        for (const middle of [left, right]) {
          expect(middle, `${seats} players in ${w} by ${h}`).toBeGreaterThan(pixelY(fit, side.y + side.h) + 6);
          expect(middle, `${seats} players in ${w} by ${h}`).toBeLessThan(h - 8);
        }
      }
    }
  });
});
