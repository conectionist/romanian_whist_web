import { describe, expect, it } from "vitest";
import type { RoundSeatResult } from "../../src/net/protocol";
import { fieldsFor, marksFor, scoreAfter } from "../../src/sheets/historySheet";
import { isNote, type Cell } from "../../src/sheets/parts";
import { seatingOf } from "../../src/sheets/seating";
import { storeFor } from "./support/sheetState";

const store = storeFor("sheet-history");
const rounds = store.state.history;
const seating = seatingOf(store.state);

function seat(bet: number | null, won: number, total = 0, roundScore = 0): RoundSeatResult {
  return { bet, won, roundScore, total, wins: 0, losses: 0 };
}

describe("a history cell's marks", () => {
  it("are both green for an exact bid", () => {
    expect(marksFor(seat(2, 2))).toEqual([
      { text: "2", tone: "good" },
      { text: "2", tone: "good" },
    ]);
    expect(marksFor(seat(0, 0))).toEqual([
      { text: "0", tone: "good" },
      { text: "0", tone: "good" },
    ]);
  });

  it("are plain for a miss, the bid struck through and then the tricks taken", () => {
    expect(marksFor(seat(2, 1))).toEqual([{ text: "2", struck: true }, { text: "1" }]);
    expect(marksFor(seat(0, 1))).toEqual([{ text: "0", struck: true }, { text: "1" }]);
  });

  it("are a dash and the tricks taken, plain, for a bid never made", () => {
    expect(marksFor(seat(null, 1))).toEqual([{ text: "–" }, { text: "1" }]);
    expect(marksFor(seat(null, 0))).toEqual([{ text: "–" }, { text: "0" }]);
  });
});

describe("the score after a round", () => {
  it("is the total before it plus what it was worth", () => {
    expect(scoreAfter(seat(2, 2, 34, 7))).toBe("41");
    expect(scoreAfter(seat(1, 0, 0, 0))).toBe("0");
  });

  it("writes a negative total with the minus sign that is as wide as a digit", () => {
    expect(scoreAfter(seat(1, 0, 0, -1))).toBe("−1");
    expect(scoreAfter(seat(2, 0, 3, -12))).toBe("−9");
  });
});

describe("the history's fields", () => {
  const fields = fieldsFor(rounds, seating);
  const body = fields.table.rows.filter((row): row is Cell[] => !isNote(row));

  it("heads a column for the round, the cards and every player, each centred", () => {
    expect(fields.table.columns.map((column) => column.heading)).toEqual(["Round", "Cards", "Player", "Ana", "Bogdan", "Cristina", "Dan", "Elena"]);
    expect(fields.table.columns.map((column) => column.align)).toEqual(Array(8).fill("center"));
    expect(fields.table.columns.map((column) => column.elide === true)).toEqual([false, false, true, true, true, true, true, true]);
    expect(fields.title).toBe("Round history");
    expect(fields.meta).toBe("Bid, taken, and the score after each round");
  });

  it("has a row for each round and no row for the totals", () => {
    expect(body).toHaveLength(12);
    expect(fields.table.rows).toHaveLength(12);
    expect(body[0].slice(0, 2).map((cell) => cell.text)).toEqual(["1", "1"]);
    expect(body[11].slice(0, 2).map((cell) => cell.text)).toEqual(["12", "7"]);
    expect(body.every((row) => row.length === 8)).toBe(true);
  });

  it("writes each seat's cell as its marks and then its score after the round", () => {
    // Round 1: Player bid 0 and took 0, Ana bid 1 and took 1, and Dan bid 1 and took 0.
    expect(body[0][2]).toEqual({
      text: "5",
      marks: [
        { text: "0", tone: "good" },
        { text: "0", tone: "good" },
      ],
    });
    expect(body[0][3]).toEqual({
      text: "6",
      marks: [
        { text: "1", tone: "good" },
        { text: "1", tone: "good" },
      ],
    });
    expect(body[0][6]).toEqual({ text: "−1", marks: [{ text: "1", struck: true }, { text: "0" }] });
  });

  it("ends on the totals: the last round's cells read what the sheet's total row used to", () => {
    // The screenshot tool's twelve rounds: the last row of its picture reads 72, 81, 56, 51, 19 and 57.
    expect(body[11].slice(2).map((cell) => cell.text)).toEqual(["72", "81", "56", "51", "19", "57"]);
  });

  it("pays the ten for five exact bids in a row in the round of six cards", () => {
    // You, Ana and Bogdan hit all five rounds of two to six cards: +16 or +17 lands in round 11, and the score after it shows.
    expect(body[10].slice(2, 5).map((cell) => cell.text)).toEqual(["65", "75", "57"]);
    expect(body[9].slice(2, 5).map((cell) => cell.text)).toEqual(["48", "58", "41"]);
  });

  it("has a dash alone for a seat the round has no result for", () => {
    const short = structuredClone(rounds.slice(0, 1));
    short[0].seats = short[0].seats.slice(0, 4);
    const cells = (fieldsFor(short, seating).table.rows[0] as Cell[]).slice(2);
    expect(cells.map((cell) => cell.text)).toEqual(["5", "6", "5", "5", "–", "–"]);
    expect(cells.map((cell) => cell.marks === undefined)).toEqual([false, false, false, false, true, true]);
  });

  it("says there is nothing yet in a single note across the headings", () => {
    const empty = fieldsFor([], seating);
    expect(empty.table.rows).toEqual([{ note: "No rounds finished yet." }]);
    expect(empty.table.columns).toHaveLength(8);
  });
});
