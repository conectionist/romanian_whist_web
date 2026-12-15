import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../../src/i18n/language";
import { playedCardHeight, trumpTraySize } from "../../src/table/space";
import { floorRoom, floorText, keepNumbersApart, sashWord, trayScale } from "../../src/table/trumpTray";

afterEach(() => setLanguage("en"));

describe("the trump's tray's words", () => {
  it("are the sash's word and the floor's, and Romanian has both", () => {
    expect(sashWord()).toBe("Trump");
    expect(floorText()).toBe("No trump in rounds of 8");
    setLanguage("ro");
    expect(sashWord()).toBe("Atu");
    expect(floorText()).toBe("Nu există atu la jocurile de 8");
  });

  it("keep the 8 with the word before it, by a space that does not break", () => {
    expect(keepNumbersApart("No trump in rounds of 8")).toBe("No trump in rounds of\u00a08");
    setLanguage("ro");
    expect(keepNumbersApart(floorText())).toBe("Nu există atu la jocurile de\u00a08");
  });

  it("leave a line nowhere to break before a number, wherever the lines are cut", () => {
    for (const text of ["No trump in rounds of 8", "round 10 of 26 and 8", "8 first"]) {
      // A line breaks at a space only; the number stands in the unit of the word before it, or first.
      const units = keepNumbersApart(text).split(" ");
      expect(units.filter((unit) => /^\d+$/.test(unit)), text).toEqual(text.startsWith("8") ? ["8"] : []);
    }
  });

  it("change no space that is not before a number", () => {
    expect(keepNumbersApart("a b2 c 3d e")).toBe("a b2 c 3d e");
  });
});

describe("the trump's tray's size", () => {
  it("is the card's with the air and the frame on every side", () => {
    expect(trumpTraySize(4)).toEqual({ w: 159, h: 223 });
    expect(trumpTraySize(6)).toEqual({ w: 143, h: 199 });
  });

  it("shrinks its letters and its sash with the cards from five players, and nothing else", () => {
    expect(trayScale(2)).toBe(1);
    expect(trayScale(4)).toBe(1);
    expect(trayScale(5)).toBeCloseTo(181.2 / 205.2, 12);
    expect(trayScale(6)).toBe(trayScale(5));
    expect(trayScale(6)).toBe(playedCardHeight(6) / playedCardHeight(4));
  });

  it("leaves the floor's words the floor less the air and 13 either side, 13 shrunk with the cards", () => {
    // 159 less the frame is 147; the air and 13 on each side take 32.
    expect(floorRoom(4)).toBe(115);
    expect(floorRoom(6)).toBeCloseTo(143 - 12 - 2 * (3 + 13 * trayScale(6)), 9);
    expect(floorRoom(6)).toBeLessThan(floorRoom(4));
  });
});
