import { describe, expect, it } from "vitest";
import { MENU_BAR, choiceFor, drawingFor } from "../../src/table/drawing";
import { layoutChoiceFor } from "../../src/table/layoutChoice";

const window = (w: number, h: number, coarse: boolean) => ({ choice: layoutChoiceFor({ w, h }, coarse), size: { w, h } });

describe("what a choice of table draws", () => {
  it("gives the desktop's table, laid or whole, the menu bar, and the compact table none, the view being the window", () => {
    const laid = drawingFor(layoutChoiceFor({ w: 1500, h: 800 }, false), { w: 1500, h: 800 });
    expect(laid).toMatchObject({ band: MENU_BAR, compact: false, barless: false, scaledSheets: false, turnHint: false });
    expect(laid.view).toEqual({ kind: "desktop", fit: "laid" });

    const compact = drawingFor(layoutChoiceFor({ w: 1180, h: 746 }, true), { w: 1180, h: 746 });
    expect(compact).toMatchObject({ band: 0, compact: true, barless: true, scaledSheets: false, turnHint: false });
    expect(compact.view).toEqual({ kind: "desktop", fit: "compact" });

    const whole = drawingFor(layoutChoiceFor({ w: 800, h: 500 }, false), { w: 800, h: 500 });
    expect(whole).toMatchObject({ band: MENU_BAR, compact: false, barless: false });
    expect(whole.view).toEqual({ kind: "desktop", fit: "whole" });
  });

  it("gives the scaled table no bar either, and the sheets that are its own", () => {
    const scaled = drawingFor(layoutChoiceFor({ w: 844, h: 390 }, true), { w: 844, h: 390 });
    expect(scaled).toMatchObject({ band: 0, compact: false, barless: true, scaledSheets: true, turnHint: false });
    expect(scaled.scale).toBeCloseTo(390 / 360, 9);
  });

  it("tells an upright tablet's whole table to give the hint, and a phone's not", () => {
    expect(drawingFor(choiceFor(window(820, 1180, true), () => false), { w: 820, h: 1180 })).toMatchObject({ band: MENU_BAR, compact: false, turnHint: true });
    expect(drawingFor(choiceFor(window(820, 1180, true), () => true), { w: 820, h: 1180 })).toMatchObject({ band: 0, compact: true, turnHint: false });
    expect(drawingFor(choiceFor(window(412, 915, true), () => false), { w: 412, h: 915 })).toMatchObject({ band: MENU_BAR, turnHint: false });
  });

  it("settles a window by what the table says, and without a table as sideways compact and upright whole", () => {
    expect(choiceFor(window(1180, 746, true), () => false)).toMatchObject({ fit: "whole" });
    expect(choiceFor(window(1180, 746, true), () => true)).toMatchObject({ fit: "compact" });
    expect(choiceFor(window(1180, 746, true), () => null)).toMatchObject({ fit: "compact" });
    expect(choiceFor(window(820, 1180, true), () => null)).toMatchObject({ fit: "whole" });
    // What asks nothing is not asked.
    let asked = 0;
    choiceFor(window(1500, 900, false), () => (asked++, true));
    choiceFor(window(412, 915, true), () => (asked++, true));
    expect(asked).toBe(0);
  });
});
