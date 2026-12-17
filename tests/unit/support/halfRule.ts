import { handCardHeight } from "../../../src/table/space";
import type { Layout } from "../../../src/table/geometry/layout";

// How far down the fan your card starts, in heights of a card of your hand: the share of each card that shows above it is
// the same, up to the outer cards' being a little lower.
export function startOf(layout: Layout): number {
  return (layout.seats[0].y - layout.fan.y) / (handCardHeight * layout.scales.hand);
}

// Where two layouts differ, as paths, leaving your card out and whether it is a row. Numbers are taken as equal within a
// millionth of a pixel, which a table that stays where it was comes out within.
export function differences(got: Layout, wanted: Layout): string[] {
  const found: string[] = [];
  const bare = (layout: Layout): unknown => ({ ...layout, seats: layout.seats.slice(1), forms: { ...layout.forms, rowYou: false } });
  const walk = (a: unknown, b: unknown, path: string): void => {
    if (typeof a === "number" && typeof b === "number") {
      if (!(Math.abs(a - b) < 1e-6)) {
        found.push(`${path}: ${a} against ${b}`);
      }
    } else if (typeof a === "object" && a !== null && typeof b === "object" && b !== null) {
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      for (const key of keys) {
        walk((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key], `${path}.${key}`);
      }
    } else if (a !== b) {
      found.push(`${path}: ${String(a)} against ${String(b)}`);
    }
  };
  walk(bare(got), bare(wanted), "layout");
  return found;
}
