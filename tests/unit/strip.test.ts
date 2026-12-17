import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { decode } from "../../src/net/decode";
import { modelOf, type TableModel } from "../../src/play/model";
import { Store } from "../../src/play/store";
import { cubicBezier, easeOut } from "../../src/play/bezier";
import { anchorOver, frameAt, keyframes, textFor } from "../../src/table/bidBubble";
import { STRIP_BELOW_GAP, STRIP_SPARE, fieldsFor, fingerPitchFor, offers, stripFormFor, stripTopFor, type StripFacts } from "../../src/table/bidStrip";
import { fitBox } from "../../src/table/space";

const LOOK = join(dirname(fileURLToPath(import.meta.url)), "../../libs/romanian_whist_server/protocol/look");

function modelFor(name: string, change: (state: any) => void = () => undefined): TableModel {
  const { state } = JSON.parse(readFileSync(join(LOOK, `${name}.json`), "utf8"));
  change(state);
  const store = new Store();
  store.apply(decode(JSON.stringify({ type: "sync", seq: 0, ...state })), 0);
  const model = modelOf(store.state);
  if (model === null) {
    throw new Error(`${name} has no game`);
  }
  return model;
}

describe("the bid strip", () => {
  it("asks the question and says how the bids stand", () => {
    const fields = fieldsFor(modelFor("bidding"));
    expect(fields).toEqual({
      question: "How many tricks will you take?",
      note: "0 bid so far, totalling 0 of 1 trick.",
      highest: 1,
      forbidden: null,
    });
  });

  it("says tricks in the plural, with the bids that are in", () => {
    const fields = fieldsFor(
      modelFor("bidding", (state) => {
        state.prompt.max = 5;
        state.snapshot.bets = { placed: 3, sum: 4 };
      }),
    );
    expect(fields?.note).toBe("3 bid so far, totalling 4 of 5 tricks.");
    expect(fields?.highest).toBe(5);
  });

  it("says which bid you may not make when you bid last, as a man or as a woman", () => {
    const last = (gender: string) =>
      fieldsFor(
        modelFor("bidding", (state) => {
          state.prompt.forbidden = 1;
          state.table.seats[0].gender = gender;
        }),
      );
    expect(last("male")?.note).toBe("You bid last. 1 would make the bids add up to 1, and somebody has to be wrong.");
    expect(last("female")?.note).toBe("You bid last. 1 would make the bids add up to 1, and somebody has to be wrong.");
    expect(last("male")?.forbidden).toBe(1);
  });

  it("has nothing to say when no bid is asked for", () => {
    expect(fieldsFor(modelFor("table-4-players"))).toBeNull();
    expect(
      fieldsFor(
        modelFor("bidding", (state) => {
          state.prompt = null;
        }),
      ),
    ).toBeNull();
  });

  it("offers every bid from 0 to the most the hand allows, and not the forbidden one", () => {
    const fields = { question: "", note: "", highest: 3, forbidden: 1 };
    expect([0, 1, 2, 3, 4].map((bet) => offers(fields, bet))).toEqual([true, false, true, true, false]);
  });

  it("still refuses a forbidden bid of zero, which is a legal bid", () => {
    const fields = { question: "", note: "", highest: 2, forbidden: 0 };
    expect([0, 1, 2].map((bet) => offers(fields, bet))).toEqual([false, true, true]);
    expect(offers({ ...fields, forbidden: null }, 0)).toBe(true);
  });
});

// The strip's height with its question and without, in table units, and the room four players leave it: from the
// tray's foot at 623.5 to the top of an unenlarged hand at 850.
const HEIGHTS = { question: 135, bids: 84 };
const facts = (strip: number, hand: number, seatCount = 4, heights = HEIGHTS, foot = 0): StripFacts => ({ seatCount, heights, strip, hand, foot });

describe("how far apart a finger's bids are drawn", () => {
  it("is 44 pixels wherever all of them fit", () => {
    expect(fingerPitchFor(9, 1280)).toBe(44);
    expect(fingerPitchFor(9, 430)).toBe(44);
    expect(fingerPitchFor(2, 320)).toBe(44);
  });

  it("is less on a phone, where nine bids leave air at both sides of them and of the strip", () => {
    for (const width of [390, 375, 360, 320]) {
      const pitch = fingerPitchFor(9, width);
      expect(pitch).toBeLessThan(44);
      // Nine bids of 44 units, eight gaps of 8 and 12 at each side, at pitch/52 pixels a unit, and 4 pixels a side.
      expect((484 * pitch) / 52 + 8).toBeCloseTo(width, 9);
    }
    expect(fingerPitchFor(9, 390)).toBeCloseTo(41, 1);
    expect(fingerPitchFor(9, 360)).toBeCloseTo(37.8, 1);
  });
});

describe("the form of the desktop's strip", () => {
  it("keeps its question under a mouse, where nothing is enlarged", () => {
    expect(stripFormFor(facts(1, 1))).toBe("question");
    expect(stripFormFor(facts(1, 1, 6))).toBe("question");
  });

  it("keeps its question where a finger's enlargement still leaves it room to spare", () => {
    // About what a tablet of 1280 by 800 gives.
    expect(stripFormFor(facts(1.43, 1))).toBe("question");
  });

  it("drops its question where the enlarged strip would be too tall for the room", () => {
    // About a tablet of 820 by 1180: the strip is 273 with its question and 170 without, in a room of 226.5.
    expect(stripFormFor(facts(2.02, 1))).toBe("bids");
  });

  it("asks for 12 table units to spare in all", () => {
    expect(STRIP_SPARE).toBe(12);
    const room = 850 - (512 + 223 / 2);
    expect(stripFormFor(facts((room - STRIP_SPARE) / HEIGHTS.question, 1))).toBe("question");
    expect(stripFormFor(facts((room - STRIP_SPARE + 0.1) / HEIGHTS.question, 1))).toBe("bids");
    expect(stripFormFor(facts((room - STRIP_SPARE) / HEIGHTS.bids, 1, 4, { question: 500, bids: 84 }))).toBe("bids");
    expect(stripFormFor(facts((room - STRIP_SPARE + 0.1) / HEIGHTS.bids, 1, 4, { question: 500, bids: 84 }))).toBe("below");
  });

  it("goes below the table where even the bids do not fit between the tray and the hand", () => {
    // A phone held upright: the strip is drawn 4.45 times larger and the hand 2.1 times, which leaves 35.
    expect(stripFormFor(facts(4.45, 2.1))).toBe("below");
  });

  it("has less room where a finger enlarges the hand, which grows up from the table's foot", () => {
    // 135 drawn 1.5 times is 202.5: it fits under the hand that is not enlarged and not under one that is.
    expect(stripFormFor(facts(1.5, 1))).toBe("question");
    expect(stripFormFor(facts(1.5, 1.2))).toBe("bids");
  });

  it("has more room with five and six players, whose tray is smaller", () => {
    // 223 tall at four players and 199 at six: the room is 226.5 and 238.5.
    const strip = (226.5 - STRIP_SPARE + 0.1) / HEIGHTS.question;
    expect(stripFormFor(facts(strip, 1, 4))).toBe("bids");
    expect(stripFormFor(facts(strip, 1, 6))).toBe("question");
  });

  it("depends on the strip's height as measured, as a question that wraps to two lines is taller", () => {
    expect(stripFormFor(facts(1.43, 1, 4, { question: 175, bids: 84 }))).toBe("bids");
  });
});

describe("where the desktop's strip stands", () => {
  it("is in the middle of the room between the tray and the hand, with or without its question", () => {
    expect(stripTopFor("question", facts(1, 1))).toBeCloseTo((623.5 + 850) / 2 - 135 / 2, 9);
    expect(stripTopFor("bids", facts(1, 1))).toBeCloseTo((623.5 + 850) / 2 - 84 / 2, 9);
  });

  it("is the same middle when the strip is enlarged, since it is enlarged about its middle", () => {
    const strip = facts(1.4, 1);
    expect(stripTopFor("question", strip) + 135 / 2).toBeCloseTo(stripTopFor("question", facts(1, 1)) + 135 / 2, 9);
  });

  it("follows the hand's top, which a finger moves up", () => {
    const hand = 1.2;
    expect(stripTopFor("bids", facts(1, hand)) + 84 / 2).toBeCloseTo((623.5 + 1024 - 174 * hand) / 2, 9);
  });

  it("is under your card, with the same gap, where your card is lower than the fit box", () => {
    const drawn = (foot: number) => stripTopFor("below", facts(4.45, 2.1, 4, HEIGHTS, foot)) + 84 / 2 - (84 * 4.45) / 2;
    expect(drawn(1400)).toBeCloseTo(1400 + STRIP_BELOW_GAP, 9);
    expect(drawn(1000)).toBeCloseTo(drawn(0), 9);
  });

  it("is under the fit box's foot, with a gap, when the strip stands below the table", () => {
    const strip = facts(4.45, 2.1);
    const top = stripTopFor("below", strip);
    // The strip drawn larger reaches up by as much as it reaches down, so its top edge is what stands the gap
    // under the foot.
    const drawnTop = top + 84 / 2 - (84 * 4.45) / 2;
    expect(drawnTop).toBeCloseTo(fitBox.y + fitBox.h + STRIP_BELOW_GAP, 9);
    expect(STRIP_BELOW_GAP).toBeGreaterThan(0);
  });
});

describe("the bid bubble", () => {
  it("says Bids for others and You bid for you", () => {
    expect(textFor(false, 2)).toBe("Bids 2");
    expect(textFor(true, 0)).toBe("You bid 0");
  });

  it("rises 6 and fades in over the first 12%", () => {
    expect(frameAt(0)).toEqual({ opacity: 0, rise: 6 });
    const half = frameAt(0.06);
    expect(half.opacity).toBeGreaterThan(0.5);
    expect(half.opacity).toBeLessThan(1);
    expect(half.rise).toBeCloseTo(6 * (1 - half.opacity), 12);
    expect(frameAt(0.12)).toEqual({ opacity: 1, rise: 0 });
  });

  it("holds to 80%, then fades out", () => {
    expect(frameAt(0.5)).toEqual({ opacity: 1, rise: 0 });
    expect(frameAt(0.8)).toEqual({ opacity: 1, rise: 0 });
    expect(frameAt(0.9).opacity).toBeGreaterThan(0);
    expect(frameAt(0.9).opacity).toBeLessThan(1);
    expect(frameAt(1).opacity).toBe(0);
  });

  it("gives the Web Animations API the same stretches, each easing out", () => {
    const frames = keyframes();
    expect(frames.map((frame) => frame.offset)).toEqual([0, 0.12, 0.8, 1]);
    expect(frames.map((frame) => frame.opacity)).toEqual([0, 1, 1, 0]);
    expect(frames[0].easing).toBe("ease-out");
    expect(frames[2].easing).toBe("ease-out");
  });

  it("floats 18 above the panel's padding box, centred on it", () => {
    expect(anchorOver({ x: 100, y: 200, w: 259, h: 118 })).toEqual({ x: 229.5, y: 183 });
  });

  it("floats the same distance in the panel's own units over a panel drawn smaller or larger", () => {
    expect(anchorOver({ x: 100, y: 200, w: 129.5, h: 59 }, 0.5)).toEqual({ x: 164.75, y: 191.5 });
    expect(anchorOver({ x: 100, y: 200, w: 518, h: 236 }, 2)).toEqual({ x: 359, y: 166 });
    expect(anchorOver({ x: 100, y: 200, w: 259, h: 118 }, 1)).toEqual(anchorOver({ x: 100, y: 200, w: 259, h: 118 }));
  });
});

describe("the cubic bezier", () => {
  it("runs from 0 to 1", () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
  });

  it("is the identity for a straight line", () => {
    const linear = cubicBezier(0.25, 0.25, 0.75, 0.75);
    for (const progress of [0.1, 0.3, 0.5, 0.9]) {
      expect(linear(progress)).toBeCloseTo(progress, 6);
    }
  });

  it("eases out: fast at the start", () => {
    expect(easeOut(0.25)).toBeGreaterThan(0.25);
    expect(easeOut(0.5)).toBeCloseTo(0.6846, 3);
  });

  it("eases in for the sweep's curve, slow at the start", () => {
    const sweep = cubicBezier(0.5, 0, 0.75, 0);
    expect(sweep(0.25)).toBeLessThan(0.25);
  });
});
