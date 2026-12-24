import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../../src/i18n/language";
import type { SeatView } from "../../src/play/model";
import { countdownFor, foreheadFaceFor, nameLineFor, panelScale, pillFor, pillWordsFor, shortPillFor, signPillFor } from "../../src/table/seatPanel";

afterEach(() => setLanguage("en"));

function seat(overrides: Partial<SeatView> = {}): SeatView {
  return {
    seat: 1,
    name: "Ana",
    gender: "female",
    avatar: "woman-shoulder-hair",
    kind: "computer",
    level: "low-risk",
    presence: null,
    bidOrder: 1,
    isHuman: false,
    hasBet: false,
    bet: 0,
    tricksWon: 0,
    cardsLeft: 3,
    roundScore: 0,
    totalScore: 0,
    winStreak: 0,
    lossStreak: 0,
    hand: [],
    ...overrides,
  };
}

describe("the pill", () => {
  it("says ?/? for a seat that has not bid", () => {
    expect(pillFor(seat(), false, true)).toEqual({ text: "?/?", state: "neutral" });
  });

  it("says Bidding… only for the seat to bid while bids are still coming in", () => {
    expect(pillFor(seat(), true, true)).toEqual({ text: "Bidding…", state: "neutral" });
    expect(pillFor(seat(), true, false)).toEqual({ text: "?/?", state: "neutral" });
  });

  it("shows tricks taken first, then the bid, and judges nothing while bids are coming in", () => {
    expect(pillFor(seat({ hasBet: true, bet: 2, tricksWon: 0 }), false, true)).toEqual({
      text: "0/2",
      state: "neutral",
    });
  });

  it("colours a pill once every seat has bid: on target, owing, over", () => {
    expect(pillFor(seat({ hasBet: true, bet: 1, tricksWon: 1 }), false, false)).toEqual({
      text: "1/1",
      state: "good",
    });
    expect(pillFor(seat({ hasBet: true, bet: 2, tricksWon: 1 }), false, false).state).toBe("warn");
    expect(pillFor(seat({ hasBet: true, bet: 0, tricksWon: 1 }), false, false).state).toBe("bad");
  });

  it("tells a bid of zero from no bid", () => {
    expect(pillFor(seat({ hasBet: true, bet: 0 }), false, false).text).toBe("0/0");
  });

  it("is the numbers alone in every language, and the question mark pair too", () => {
    setLanguage("ro");
    expect(pillFor(seat({ hasBet: true, bet: 2, tricksWon: 1 }), false, false).text).toBe("1/2");
    expect(pillFor(seat(), false, true).text).toBe("?/?");
    expect(pillFor(seat(), true, true).text).toBe("Licitează…");
  });

  it("is what your card as one row shows for a bid, with its own words for no bid", () => {
    const bid = seat({ hasBet: true, bet: 2, tricksWon: 1 });
    expect(shortPillFor(bid, false, false)).toBe(pillFor(bid, false, false).text);
    expect(shortPillFor(seat(), false, true)).toBe("No bid");
  });

  it("is what a phone's plate shows for a bid, with a sign and no words for no bid and for being asked, in every language", () => {
    const bid = seat({ hasBet: true, bet: 2, tricksWon: 1 });
    for (const language of ["en", "ro"] as const) {
      setLanguage(language);
      expect(signPillFor(bid, false, false)).toBe("1/2");
      expect(signPillFor(seat(), false, true)).toBe("–");
      expect(signPillFor(seat(), true, true)).toBe("…");
      expect(signPillFor(seat(), true, false)).toBe("–");
    }
  });
});

describe("the pill in words, which a screen reader is given", () => {
  it("keeps the words the pill had, since 1/2 says nothing aloud", () => {
    expect(pillWordsFor(seat({ hasBet: true, bet: 2, tricksWon: 1 }), false, false)).toBe("Taken/Bid: 1/2");
    expect(pillWordsFor(seat({ hasBet: true, bet: 0, tricksWon: 0 }), false, true)).toBe("Taken/Bid: 0/0");
    expect(pillWordsFor(seat(), false, true)).toBe("No bid yet");
  });

  it("says Bidding… for the seat to bid while bids are coming in", () => {
    expect(pillWordsFor(seat(), true, true)).toBe("Bidding…");
    expect(pillWordsFor(seat(), true, false)).toBe("No bid yet");
  });

  it("is said in Romanian", () => {
    setLanguage("ro");
    expect(pillWordsFor(seat({ hasBet: true, bet: 2, tricksWon: 1 }), false, false)).toBe("Făcut/Lic.: 1/2");
    expect(pillWordsFor(seat(), false, true)).toBe("Fără licitație");
    expect(pillWordsFor(seat(), true, true)).toBe("Licitează…");
  });
});

describe("the name line", () => {
  it("puts a marker before the name of the seat to move", () => {
    expect(nameLineFor(seat(), true)).toEqual({ marker: "▸", name: "Ana" });
    expect(nameLineFor(seat(), false)).toEqual({ marker: "", name: "Ana" });
  });

  it("keeps a name exactly as the server cleaned it", () => {
    const name = "Ștefan <b>&amp;</b> %1";
    expect(nameLineFor(seat({ name }), false).name).toBe(name);
  });
});

describe("the ring round your panel for a turn's last seconds", () => {
  it("is nothing with no timer, and nothing until 15 seconds are left", () => {
    expect(countdownFor(null, 0)).toBeNull();
    expect(countdownFor(60000, 44000)).toBeNull();
    expect(countdownFor(60000, 45000)).toEqual({ seconds: 15, fraction: 1, urgent: false });
  });

  it("empties as the seconds go, and counts a part of a second as the whole", () => {
    expect(countdownFor(60000, 52500)).toEqual({ seconds: 8, fraction: 0.5, urgent: false });
    expect(countdownFor(60000, 59001)).toMatchObject({ seconds: 1 });
  });

  it("is urgent for the last five, with the seconds written as well as the colour", () => {
    expect(countdownFor(60000, 55000)).toMatchObject({ seconds: 5, urgent: true });
    expect(countdownFor(60000, 54999)).toMatchObject({ seconds: 6, urgent: false });
  });

  it("is gone once the time is up", () => {
    expect(countdownFor(60000, 60000)).toEqual({ seconds: 0, fraction: 0, urgent: true });
    expect(countdownFor(60000, 60001)).toBeNull();
  });

  it("counts from the time the page was told, which the prompt's deadline already is", () => {
    // A prompt received at 1000 ms with 20 s to go has its deadline at 21000.
    expect(countdownFor(1000 + 20000, 1000 + 4000)).toBeNull();
    expect(countdownFor(1000 + 20000, 1000 + 6000)).toMatchObject({ seconds: 14 });
  });
});

describe("how large a panel is drawn", () => {
  it("is its width over the width of its look's own", () => {
    expect(panelScale("plaque", { x: 0, y: 0, w: 259, h: 118 })).toBe(1);
    expect(panelScale("plaque", { x: 0, y: 0, w: 129.5, h: 59 })).toBe(0.5);
    expect(panelScale("slim", { x: 0, y: 0, w: 227, h: 86 })).toBe(1);
    expect(panelScale("slim", { x: 0, y: 0, w: 113.5, h: 43 })).toBe(0.5);
    expect(panelScale("plate", { x: 0, y: 0, w: 198, h: 54 })).toBe(1.5);
    expect(panelScale("mine", { x: 0, y: 0, w: 184, h: 26 })).toBe(1);
    expect(panelScale("row", { x: 0, y: 0, w: 259, h: 46 })).toBe(1);
    expect(panelScale("row", { x: 0, y: 0, w: 227.92, h: 40.48 })).toBeCloseTo(0.88, 9);
  });
});

describe("the card held up over a portrait in a Forehead round", () => {
  it("is 1.08 times the portrait's height on the plaque, in whole units, and centred on the portrait", () => {
    // The plaque's portrait is 100 high with its middle 52 across and 58 down.
    expect(foreheadFaceFor("KH", "plaque")).toEqual({ card: "KH", size: { w: 74, h: 108 }, across: 52, down: 58 });
  });

  it("is as much larger on the slim form, whose portrait is 68 high", () => {
    const face = foreheadFaceFor("KH", "slim")!;
    expect(face.size.h).toBe(73);
    expect(face.size.h / 68).toBeCloseTo(1.08, 1);
    expect([face.across, face.down]).toEqual([37.92, 42]);
  });

  it("is for the plaque and the slim form only: the plates show their own, and your panel has none", () => {
    for (const look of ["plate", "mine", "row"] as const) {
      expect(foreheadFaceFor("KH", look), look).toBeNull();
    }
  });
});
