import { describe, expect, it } from "vitest";
import { MENU_BAR, choiceFor, drawingFor } from "../../src/table/drawing";
import { layoutChoiceFor } from "../../src/table/layoutChoice";

const window = (w: number, h: number, coarse: boolean) => ({ choice: layoutChoiceFor({ w, h }, coarse), size: { w, h } });

describe("what a choice of table draws", () => {
  it("gives the desktop's table, laid or whole, the menu bar, and the compact table none, the view being the window", () => {
    const laid = drawingFor(layoutChoiceFor({ w: 1500, h: 800 }, false), { w: 1500, h: 800 });
    expect(laid).toMatchObject({ band: MENU_BAR, compact: false, barless: false, phoneSheets: false, turnHint: false });
    expect(laid.view).toEqual({ kind: "desktop", fit: "laid" });

    const compact = drawingFor(layoutChoiceFor({ w: 1180, h: 746 }, true), { w: 1180, h: 746 });
    expect(compact).toMatchObject({ band: 0, compact: true, barless: true, phoneSheets: false, turnHint: false });
    expect(compact.view).toEqual({ kind: "desktop", fit: "compact" });

    const whole = drawingFor(layoutChoiceFor({ w: 690, h: 900 }, false), { w: 690, h: 900 });
    expect(whole).toMatchObject({ band: MENU_BAR, compact: false, barless: false });
    expect(whole.view).toEqual({ kind: "desktop", fit: "whole" });
  });

  it("gives the phone's table no bar either, by a finger or a mouse, and the sheets that are its own", () => {
    for (const coarse of [true, false]) {
      const phone = drawingFor(layoutChoiceFor({ w: 844, h: 390 }, coarse), { w: 844, h: 390 });
      expect(phone, `coarse ${coarse}`).toMatchObject({ band: 0, compact: false, barless: true, phoneSheets: true, turnHint: false });
      expect(phone.scale).toBeCloseTo(390 / 360, 9);
      expect(phone.view).toEqual({ kind: "phone", size: { w: 844, h: 390 }, scale: 390 / 360 });
    }
    // A mouse in a window the desktop's table was drawn whole in has the phone's now.
    expect(drawingFor(layoutChoiceFor({ w: 800, h: 500 }, false), { w: 800, h: 500 })).toMatchObject({ band: 0, barless: true, phoneSheets: true });
  });

  it("tells an upright tablet's whole table to give the hint, and a phone's not", () => {
    expect(drawingFor(choiceFor(window(820, 1180, true), () => false), { w: 820, h: 1180 })).toMatchObject({ band: MENU_BAR, compact: false, turnHint: true });
    expect(drawingFor(choiceFor(window(820, 1180, true), () => true), { w: 820, h: 1180 })).toMatchObject({ band: 0, compact: true, turnHint: false });
    expect(drawingFor(choiceFor(window(412, 915, true), () => false), { w: 412, h: 915 })).toMatchObject({ band: MENU_BAR, turnHint: false });
  });

  it("settles a window by what the table says, and without a table as sideways compact and upright whole", () => {
    expect(choiceFor(window(1180, 746, true), () => false)).toEqual({ kind: "phone", scale: 1180 / 640 });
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
