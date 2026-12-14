import { describe, expect, it } from "vitest";
import type { RoundResult, RoundSeatResult } from "../../src/net/protocol";
import { fieldsFor, resultFor, roundScoreFor, streakWarnings, titleFor } from "../../src/sheets/roundSheet";
import { seatingOf } from "../../src/sheets/seating";
import { sheetNumber, type Cell } from "../../src/sheets/parts";
import { roundOf, storeFor } from "./support/sheetState";

const seating = seatingOf(storeFor("sheet-round").state);

function seatResult(roundScore: number, total: number, extra: Partial<RoundSeatResult> = {}): RoundSeatResult {
  return { bet: 1, won: 1, roundScore, total, wins: 0, losses: 0, ...extra };
}

function with_(change: (result: RoundResult) => void): RoundResult {
  const result = structuredClone(roundOf());
  change(result);
  return result;
}

describe("the round sheet's title", () => {
  it("names the round, the cards dealt and the round type, from the screenshot tool's round", () => {
    expect(titleFor(roundOf())).toBe("Round 10 · 5 cards · Normal");
  });

  it("says one card in the singular and names the other round types", () => {
    expect(titleFor(with_((result) => { result.index = 6; result.tricks = 1; }))).toBe("Round 7 · 1 card · Normal");
    expect(titleFor(with_((result) => { result.type = "forehead"; }))).toContain("Forehead");
    expect(titleFor(with_((result) => { result.type = "hidden"; }))).toContain("Hidden");
  });
});

describe("a seat's result", () => {
  it("is the total before the round, what the round scored and the total after it", () => {
    expect(resultFor(seatResult(7, 34))).toEqual({ before: "34", score: "+7", after: "41" });
    expect(resultFor(seatResult(-1, 34))).toEqual({ before: "34", score: "−1", after: "33" });
  });

  it("writes a negative number with the minus sign of the table, which is as wide as a digit", () => {
    expect(resultFor(seatResult(5, -3))).toEqual({ before: "−3", score: "+5", after: "2" });
    expect(resultFor(seatResult(-4, 1))).toEqual({ before: "1", score: "−4", after: "−3" });
    expect(sheetNumber(-12)).toBe("−12");
    expect(sheetNumber(0)).toBe("0");
  });

  it("is a plain zero for a round that scored nothing", () => {
    expect(resultFor(seatResult(0, -2))).toEqual({ before: "−2", score: "0", after: "−2" });
  });
});

describe("the round score", () => {
  it("carries its own sign, which colour only reinforces", () => {
    expect(roundScoreFor(seatResult(7, 0))).toBe("+7");
    expect(roundScoreFor(seatResult(-1, 0))).toBe("−1");
    expect(roundScoreFor(seatResult(0, 0))).toBe("0");
  });
});

describe("the streak warning", () => {
  const warnings = (change: (result: RoundResult) => void) => streakWarnings(with_(change), seating);

  it("is Bogdan's, from the screenshot tool's round", () => {
    expect(streakWarnings(roundOf(), seating)).toEqual(["Bogdan has hit four in a row - a fifth is worth 10."]);
  });

  it("fires on four, and only on four", () => {
    const at = (losses: number) => warnings((result) => { result.seats[1].wins = 0; result.seats[2].wins = 0; result.seats[1].losses = losses; });
    expect(at(0)).toEqual([]);
    expect(at(3)).toEqual([]);
    expect(at(4)).toEqual(["Ana has missed four in a row - a fifth costs 10."]);
    expect(at(5)).toEqual([]);
  });

  it("warns every seat on four, in table order, not only the first", () => {
    const lines = warnings((result) => {
      result.seats[1].losses = 4;
      result.seats[3].wins = 4;
    });
    expect(lines).toEqual([
      "Ana has missed four in a row - a fifth costs 10.",
      "Bogdan has hit four in a row - a fifth is worth 10.",
      "Cristina has hit four in a row - a fifth is worth 10.",
    ]);
  });

  it("is silent when the next round deals one card, which neither adds to a run nor breaks one", () => {
    expect(warnings((result) => { result.nextCountsForStreaks = false; })).toEqual([]);
  });
});

describe("the round sheet's fields", () => {
  const fields = fieldsFor(roundOf(), seating);
  const rows = fields.table.rows as Cell[][];

  it("has the four columns of the desktop's table", () => {
    expect(fields.table.columns.map((column) => column.heading)).toEqual(["Player", "Bid", "Taken", "Result"]);
    expect(fields.table.columns.map((column) => column.align)).toEqual(["left", "center", "center", "center"]);
  });

  it("caps the names' column at 150, and no other", () => {
    expect(fields.table.columns.map((column) => column.widest)).toEqual([150, undefined, undefined, undefined]);
  });

  it("has the title, the table and the warnings, and no line of its own under the title", () => {
    expect(Object.keys(fields).sort()).toEqual(["table", "title", "warnings"]);
  });

  it("has a row for every seat, in table order, with your own name in bold", () => {
    expect(rows.map((row) => row[0].text)).toEqual(["Player", "Ana", "Bogdan", "Cristina", "Dan", "Elena"]);
    expect(rows.map((row) => row[0].strong === true)).toEqual([true, false, false, false, false, false]);
    expect(rows[0].map((cell) => cell.text)).toEqual(["Player", "1", "1", "+6"]);
    expect(rows[1].map((cell) => cell.text)).toEqual(["Ana", "2", "1", "−1"]);
  });

  it("writes the result as the total before, the round's score and the total after, with a plain arrow between", () => {
    expect(rows[0][3]).toEqual({ lead: "34 ", text: "+6", tail: " → 40", tone: "good" });
    expect(rows[1][3]).toEqual({ lead: "41 ", text: "−1", tail: " → 40", tone: "bad" });
  });

  it("colours a gain green and a loss red, and a zero neither", () => {
    expect(rows[0][3].tone).toBe("good");
    expect(rows[1][3].tone).toBe("bad");
    const zero = fieldsFor(with_((result) => { result.seats[0].roundScore = 0; }), seating).table.rows as Cell[][];
    expect(zero[0][3]).toEqual({ lead: "34 ", text: "0", tail: " → 34", tone: "plain" });
  });

  it("colours only the round's score: the bid and the taken have no tone", () => {
    expect(rows.flatMap((row) => row.slice(0, 3)).every((cell) => cell.tone === undefined)).toBe(true);
  });

  it("writes a dash for a seat that never bid", () => {
    const none = fieldsFor(with_((result) => { result.seats[2].bet = null; }), seating).table.rows as Cell[][];
    expect(none[2][1].text).toBe("–");
  });

  it("is built again from the next round, whatever the seat count", () => {
    const fewer = fieldsFor(with_((result) => { result.seats.length = 3; }), seating);
    expect(fewer.table.rows).toHaveLength(3);
  });
});
