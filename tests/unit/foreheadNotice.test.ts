import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { decode } from "../../src/net/decode";
import type { ServerMessage } from "../../src/net/protocol";
import { ForeheadNotice, IGNORE_MS } from "../../src/play/foreheadNotice";
import { Store } from "../../src/play/store";
import { FIXTURES, betPlaced, betRequested, closed, game, normalRound, opening, prompt, roundStarted, sync, tableState, watching, type Json } from "./support/foreheadMessages";

// What the web app does with a message: tells the notice at the push, applies it, and tells it again.
class Run {
  readonly notice = new ForeheadNotice();
  readonly store = new Store();

  push(message: ServerMessage, now: number): boolean {
    return this.notice.arrived(message, now);
  }

  apply(message: ServerMessage, now: number): void {
    this.store.apply(message, now);
    this.notice.applied(message, this.store.state, now);
  }

  // Both at once, for a message that does not wait.
  deliver(message: ServerMessage, now: number): boolean {
    const ended = this.push(message, now);
    this.apply(message, now);
    return ended;
  }
}

// A run with the Forehead round begun at 1000 ms: the notice is up.
function begun(now = 1000): Run {
  const run = new Run();
  run.deliver(roundStarted(), now);
  return run;
}

describe("when the Forehead notice opens", () => {
  it("opens when a Forehead round begins and you have a seat", () => {
    const run = new Run();
    expect(run.notice.isUp).toBe(false);
    run.deliver(roundStarted(), 0);
    expect(run.notice.isUp).toBe(true);
  });

  it("does not open for a round with a card of your own, or for a game you only watch", () => {
    const run = new Run();
    run.deliver(normalRound(), 0);
    expect(run.notice.isUp).toBe(false);
    run.deliver(watching(), 0);
    expect(run.notice.isUp).toBe(false);
  });

  it("opens for the next Forehead round, and again in the next game", () => {
    const run = begun();
    run.deliver(roundStarted((snapshot) => (snapshot.round.index = 14)), 2000);
    expect(run.notice.isUp).toBe(true);
    expect(run.notice.press(3000)).not.toBeNull();
    expect(run.notice.isUp).toBe(false);
    run.deliver(roundStarted(undefined, 2), 4000);
    expect(run.notice.isUp).toBe(true);
  });

  it("opens at another table, whose game and round have the same numbers", () => {
    const run = new Run();
    run.deliver(tableState("playing", "AAAAAA"), 0);
    run.deliver(roundStarted(), 1000);
    expect(run.notice.press(2000)).not.toBeNull();
    run.deliver(tableState("closed", "AAAAAA"), 3000);
    run.deliver(tableState("playing", "BBBBBB"), 4000);
    run.deliver(roundStarted(), 5000);
    expect(run.notice.isUp).toBe(true);
  });
});

describe("what waits behind the Forehead notice", () => {
  it.each([
    ["the question for a bid", () => betRequested(1)],
    ["a bid of another seat", () => betPlaced(1)],
    ["the prompt for a bid", () => prompt(5, null)],
    ["a table that is still playing", () => tableState("playing")],
  ])("%s waits, and the notice stays up", (_name, message) => {
    const run = begun();
    expect(run.push(message(), 1500)).toBe(false);
    expect(run.notice.isUp).toBe(true);
  });

  it.each([
    ["your own bid", () => betPlaced(0)],
    ["a prompt closed", () => closed(5)],
    ["the end of the bids", () => game({ kind: "bettingComplete" })],
    ["a card asked for", () => game({ kind: "cardRequested", seat: 1 })],
    ["a card played", () => game({ kind: "cardPlayed", seat: 1, card: "9H" })],
    ["the next round", () => game({ kind: "roundStarted" }, opening((snapshot) => (snapshot.round.index = 14)))],
    ["the end of the game", () => game({ kind: "gameStopped" })],
    ["a table that is closed", () => tableState("closed")],
    ["a table that is over", () => tableState("finished")],
    ["a hold", () => decode(readFileSync(join(FIXTURES, "held.json"), "utf8"))],
    ["an error", () => decode(readFileSync(join(FIXTURES, "error.json"), "utf8"))],
    ["the server restarting", () => decode(readFileSync(join(FIXTURES, "restarting.json"), "utf8"))],
  ])("%s may not wait: it takes the notice down, and is urgent with no notice up too", (_name, message) => {
    const run = begun();
    expect(run.push(message(), 1500)).toBe(true);
    expect(run.notice.isUp).toBe(false);
    expect(run.push(message(), 1600)).toBe(true);
  });

  it("takes a bid of yours as your own by the seat in the message's snapshot", () => {
    const run = begun();
    const other = game({ kind: "betPlaced", seat: 2, bet: 0 }, opening((snapshot) => (snapshot.you = 3)));
    expect(run.push(other, 1500)).toBe(false);
    const own = game({ kind: "betPlaced", seat: 3, bet: 0 }, opening((snapshot) => (snapshot.you = 3)));
    expect(run.push(own, 1600)).toBe(true);
  });

  it("does not come back with a sync for the same round once a message took it down", () => {
    const run = begun();
    run.deliver(game({ kind: "gameStopped" }), 1500);
    expect(run.notice.isUp).toBe(false);
    run.deliver(sync((state) => ((state.snapshot = opening()), (state.table = null))), 2000);
    expect(run.notice.isUp).toBe(false);
  });
});

describe("the Forehead notice after a sync", () => {
  // A round begun at a table of this code, and a sync of the same round there.
  function begunAt(code: string): Run {
    const run = new Run();
    run.deliver(tableState("playing", code), 0);
    run.deliver(roundStarted(), 1000);
    return run;
  }
  const syncAt = (code: string, change: (snapshot: Json) => void = () => undefined) =>
    sync((state) => {
      state.table.code = code;
      state.snapshot = opening(change);
    });

  it("takes the notice down at once, since a sync says what is true now", () => {
    const run = begun();
    expect(run.push(sync(), 2000)).toBe(true);
    expect(run.notice.isUp).toBe(false);
  });

  const bids = (snapshot: Json) => (snapshot.bets = { placed: 2, sum: 1 });

  it("brings it back when you have not bid, if it was up", () => {
    const run = begunAt("AAAAAA");
    run.deliver(syncAt("AAAAAA", bids), 2000);
    expect(run.notice.isUp).toBe(true);
  });

  it("brings it back, when you have not bid, for a round that nobody has bid in", () => {
    const run = new Run();
    const message = sync((state) => {
      state.snapshot = opening();
    });
    run.deliver(message, 0);
    expect(run.notice.isUp).toBe(true);
  });

  it("does not open it for bids made while it was not up", () => {
    const run = new Run();
    const message = sync((state) => {
      state.snapshot = opening((snapshot) => (snapshot.bets = { placed: 2, sum: 1 }));
    });
    run.deliver(message, 0);
    expect(run.notice.isUp).toBe(false);
  });

  it("does not open it once you have bid", () => {
    const run = begun();
    const message = sync((state) => {
      state.snapshot = opening((snapshot) => {
        snapshot.seats[0].bet = 0;
        snapshot.bets = { placed: 1, sum: 0 };
      });
    });
    run.deliver(message, 2000);
    expect(run.notice.isUp).toBe(false);
  });

  it("does not open it for a round it was closed for", () => {
    const run = begunAt("AAAAAA");
    expect(run.notice.press(2000)).not.toBeNull();
    run.deliver(syncAt("AAAAAA"), 3000);
    expect(run.notice.isUp).toBe(false);
  });

  it("opens it at another table, whose game and round have the same numbers as the one it was closed for", () => {
    const run = begunAt("AAAAAA");
    expect(run.notice.press(2000)).not.toBeNull();
    run.deliver(syncAt("BBBBBB"), 3000);
    expect(run.notice.isUp).toBe(true);
  });

  it("does not bring it back for bids already made in another round than the one it was up for", () => {
    const other = begunAt("AAAAAA");
    other.deliver(syncAt("AAAAAA", (snapshot) => (bids(snapshot), (snapshot.round.index = 14))), 2000);
    expect(other.notice.isUp).toBe(false);
    const elsewhere = begunAt("AAAAAA");
    elsewhere.deliver(syncAt("BBBBBB", bids), 2000);
    expect(elsewhere.notice.isUp).toBe(false);
  });

  it("opens it for a round it was not closed for, after a sync into another round", () => {
    const run = begun();
    expect(run.notice.press(2000)).not.toBeNull();
    run.deliver(
      sync((state) => {
        state.snapshot = opening((snapshot) => (snapshot.round.index = 14));
      }),
      3000,
    );
    expect(run.notice.isUp).toBe(true);
  });

  it("does not open it for a game you watch, a round with a card of your own, or the play", () => {
    for (const change of [
      (snapshot: Json) => (snapshot.you = null),
      (snapshot: Json) => (snapshot.round.type = "normal"),
      (snapshot: Json) => (snapshot.phase = "playing"),
    ]) {
      const run = new Run();
      run.deliver(sync((state) => (state.snapshot = opening(change))), 0);
      expect(run.notice.isUp).toBe(false);
    }
  });

  it("does not open it with no snapshot or no game", () => {
    const run = new Run();
    run.deliver(
      sync((state) => {
        state.snapshot = null;
        state.prompt = null;
      }),
      0,
    );
    expect(run.notice.isUp).toBe(false);
    const none = new Run();
    none.deliver(sync((state) => ((state.snapshot = opening()), (state.game = null))), 0);
    expect(none.notice.isUp).toBe(false);
  });

  it("is up again with its ignore time counted from the sync", () => {
    const run = begun();
    const message = sync((state) => (state.snapshot = opening()));
    run.deliver(message, 5000);
    expect(run.notice.press(5000 + IGNORE_MS - 1)).toBeNull();
    expect(run.notice.press(5000 + IGNORE_MS)).not.toBeNull();
  });
});

describe("pressing OK", () => {
  it("does nothing when the notice is not up", () => {
    const run = new Run();
    expect(run.notice.press(10_000)).toBeNull();
  });

  it("does nothing in the first 0.4 seconds", () => {
    const run = begun(1000);
    expect(run.notice.press(1000)).toBeNull();
    expect(run.notice.press(1000 + IGNORE_MS - 1)).toBeNull();
    expect(run.notice.isUp).toBe(true);
  });

  it("closes the notice from 0.4 seconds on, once", () => {
    const run = begun(1000);
    expect(run.notice.press(1000 + IGNORE_MS)).toEqual({ by: null });
    expect(run.notice.isUp).toBe(false);
    expect(run.notice.press(9000)).toBeNull();
  });
});

describe("when half of the time to bid is gone", () => {
  // A prompt arriving at 1500 ms, while the notice is up.
  function asked(deadline: number | null): Run {
    const run = begun(1000);
    run.deliver(prompt(5, deadline), 1500);
    return run;
  }

  it.each([
    [10_000, 6500],
    [30_000, 16_500],
    [60_000, 31_500],
  ])("is half of %i ms after the prompt arrived", (deadline, at) => {
    const run = asked(deadline);
    expect(run.notice.closesAt()).toBe(at);
    expect(run.notice.expire(at - 1)).toBe(false);
    expect(run.notice.isUp).toBe(true);
    expect(run.notice.expire(at)).toBe(true);
    expect(run.notice.isUp).toBe(false);
  });

  it("never comes where the prompt has no time limit", () => {
    const run = asked(null);
    expect(run.notice.closesAt()).toBeNull();
    expect(run.notice.expire(1e9)).toBe(false);
    expect(run.notice.isUp).toBe(true);
  });

  it("is not there before the prompt has come", () => {
    const run = begun(1000);
    expect(run.notice.closesAt()).toBeNull();
    expect(run.notice.expire(1e9)).toBe(false);
  });

  it("counts from the prompt's arrival, not from when it was applied after OK", () => {
    const run = begun(1000);
    const message = prompt(5, 10_000);
    run.push(message, 2000);
    expect(run.notice.closesAt()).toBe(7000);
    run.apply(message, 9000);
    expect(run.notice.closesAt()).toBe(7000);
  });

  it("is what a press asks the replay to end by", () => {
    const run = asked(10_000);
    expect(run.notice.press(2000)).toEqual({ by: 6500 });
  });

  it("is asked of nothing once the prompt has closed", () => {
    const run = asked(10_000);
    run.deliver(closed(5), 2000);
    expect(run.notice.closesAt()).toBeNull();
  });

  it("only ends an open notice", () => {
    const run = asked(10_000);
    expect(run.notice.press(2000)).not.toBeNull();
    expect(run.notice.expire(1e9)).toBe(false);
  });

  it("is kept for a prompt that comes again with a sync, and is new for another prompt", () => {
    const run = asked(10_000);
    run.deliver(
      sync((state) => {
        state.snapshot = opening();
        state.prompt = { id: 5, kind: "bet", deadline: 10_000, max: 1, forbidden: null, first: false, roundType: "forehead", handSize: 1 };
      }),
      4000,
    );
    expect(run.notice.isUp).toBe(true);
    expect(run.notice.closesAt()).toBe(6500);
    run.deliver(
      sync((state) => {
        state.snapshot = opening();
        state.prompt = { id: 6, kind: "bet", deadline: 10_000, max: 1, forbidden: null, first: false, roundType: "forehead", handSize: 1 };
      }),
      5000,
    );
    expect(run.notice.closesAt()).toBe(10_000 / 2 + 5000);
  });

  it("is dropped with the round, so the next round's prompt gets its own", () => {
    const run = asked(10_000);
    run.deliver(roundStarted((snapshot) => (snapshot.round.index = 14)), 3000);
    expect(run.notice.closesAt()).toBeNull();
    run.deliver(prompt(6, 30_000), 3500);
    expect(run.notice.closesAt()).toBe(18_500);
  });
});
