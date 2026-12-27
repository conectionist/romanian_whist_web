import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { decode } from "../../src/net/decode";
import type { ServerMessage, TableSeat } from "../../src/net/protocol";
import { Store, apply, applyPromptClosed, emptyStore } from "../../src/play/store";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "../../libs/romanian_whist_server/protocol/fixtures");

function fixture(name: string): ServerMessage {
  return decode(readFileSync(join(FIXTURES, `${name}.json`), "utf8"));
}

function of<T extends ServerMessage["type"]>(name: string, type: T): Extract<ServerMessage, { type: T }> {
  const message = fixture(name);
  if (message.type !== type) {
    throw new Error(`${name} is a ${message.type}`);
  }
  return message as Extract<ServerMessage, { type: T }>;
}

describe("the store", () => {
  it("starts empty", () => {
    const state = emptyStore();
    expect(state.table).toBeNull();
    expect(state.snapshot).toBeNull();
    expect(state.history).toEqual([]);
  });

  it("takes a sync whole, and counts the prompt's deadline from when it was received", () => {
    const sync = of("sync", "sync");
    const message = { ...sync, prompt: sync.prompt === null ? null : { ...sync.prompt, deadline: 60000 } };
    const { state, change } = apply(emptyStore(), message, 1000);
    expect(change).toEqual({ kind: "sync", event: null, fresh: true });
    expect(state.table?.code).toBe("6BR92T");
    expect(state.game).toBe(1);
    expect(state.history).toHaveLength(7);
    expect(state.lastTrick?.round).toBe(7);
    expect(state.prompt?.body.id).toBe(30);
    expect(state.prompt?.receivedAt).toBe(1000);
    expect(state.prompt?.deadlineAt).toBe(61000);
  });

  it("has no deadline for a prompt with no timer", () => {
    const { state } = apply(emptyStore(), of("prompt.play", "prompt"), 5);
    expect(state.prompt?.deadlineAt).toBeNull();
  });

  it("replaces everything on a sync, so what was held before it is gone", () => {
    const store = new Store();
    store.apply(of("sync", "sync"), 0);
    store.apply(of("held", "held"), 10);
    expect(store.state.held?.waitingFor).toEqual([0]);
    const empty = { ...of("sync", "sync"), table: null, game: null, snapshot: null, history: [], lastTrick: null, prompt: null, held: null };
    store.apply(empty, 20);
    expect(store.state.table).toBeNull();
    expect(store.state.snapshot).toBeNull();
    expect(store.state.held).toBeNull();
    expect(store.state.history).toEqual([]);
  });

  it("pushes the round's result to the history on roundScored", () => {
    const store = new Store();
    store.apply(of("sync", "sync"), 0);
    const before = store.state.history.length;
    const change = store.apply(of("game.roundScored", "game"), 1);
    expect(change.kind).toBe("game");
    expect(change.event?.kind).toBe("roundScored");
    expect(store.state.history).toHaveLength(before + 1);
    expect(store.state.history[before].index).toBe(0);
    expect(store.state.snapshot?.phase).toBe("roundScored");
  });

  it("keeps the trick that was won as the last trick", () => {
    const store = new Store();
    store.apply(of("game.trickWon", "game"), 1);
    expect(store.state.lastTrick).toEqual({
      round: 0,
      ledBy: 0,
      cards: [
        { card: "JS", seat: 0, winning: true },
        { card: "TS", seat: 1, winning: false },
        { card: "KC", seat: 2, winning: false },
      ],
    });
  });

  it("starts a game with nothing of the last one", () => {
    const store = new Store();
    store.apply(of("sync", "sync"), 0);
    store.apply(of("game.gameStarted", "game"), 1);
    expect(store.state.history).toEqual([]);
    expect(store.state.lastTrick).toBeNull();
    expect(store.state.prompt).toBeNull();
  });

  it("ends a hold with the round's completion", () => {
    const store = new Store();
    store.apply(of("held", "held"), 0);
    expect(store.state.held).not.toBeNull();
    store.apply(of("game.roundComplete", "game"), 1);
    expect(store.state.held).toBeNull();
  });

  it("keeps the last snapshot when a stopped game has none, and drops the prompt", () => {
    const store = new Store();
    store.apply(of("sync", "sync"), 0);
    const stopped = { ...of("game.gameStopped", "game"), snapshot: null };
    store.apply(stopped, 1);
    expect(store.state.snapshot?.round.index).toBe(7);
    expect(store.state.prompt).toBeNull();
  });

  it("takes the same prompt again, with the time left now", () => {
    const store = new Store();
    const first = of("prompt.play", "prompt");
    store.apply({ ...first, deadline: 60000 }, 1000);
    store.apply({ ...first, deadline: 45000 }, 16000);
    expect(store.state.prompt?.body.id).toBe(first.id);
    expect(store.state.prompt?.deadlineAt).toBe(61000);
    expect(store.state.prompt?.receivedAt).toBe(16000);
  });

  it("ignores a close for a prompt it does not hold", () => {
    const store = new Store();
    store.apply(of("prompt.play", "prompt"), 0);
    const before = store.state;
    expect(applyPromptClosed(before, 999)).toBe(before);
    expect(applyPromptClosed(emptyStore(), 1)).toEqual(emptyStore());
  });

  it("closes a prompt it holds, and keeps a closed id closed", () => {
    const store = new Store();
    const prompt = of("prompt.play", "prompt");
    store.apply(prompt, 0);
    store.apply(of("promptClosed.you", "promptClosed"), 1);
    expect(store.state.prompt?.body.id).toBe(prompt.id);
    store.apply({ type: "promptClosed", seq: 9, id: prompt.id, by: "you" }, 2);
    expect(store.state.prompt).toBeNull();
    store.apply(prompt, 3);
    expect(store.state.prompt).toBeNull();
  });

  it("takes the table state, without the envelope", () => {
    const store = new Store();
    store.apply(of("tableState", "tableState"), 0);
    expect(store.state.table?.code).toBe("6BR92T");
    expect(store.state.table).not.toHaveProperty("type");
    expect(store.state.table).not.toHaveProperty("seq");
  });

  it("notes an error", () => {
    const store = new Store();
    const change = store.apply(of("error", "error"), 0);
    expect(change.kind).toBe("error");
    expect(store.state.lastError).toEqual({ code: "illegal" });
  });
});

describe("how a game ends", () => {
  it("keeps the standings and the winners from gameOver, and forgets them when a game starts", () => {
    const store = new Store();
    store.apply(of("sync", "sync"), 0);
    expect(store.state.result).toBeNull();
    store.apply(of("game.gameOver", "game"), 1);
    expect(store.state.result?.standings.map((row) => [row.place, row.name, row.score])).toEqual([
      [1, "Bogdan", 40],
      [2, "Cora", 18],
      [3, "Ana", -4],
    ]);
    expect(store.state.result?.winners.map((row) => row.name)).toEqual(["Bogdan"]);
    expect(store.state.stopped).toBe(false);
    store.apply(of("game.gameStarted", "game"), 2);
    expect(store.state.result).toBeNull();
  });

  it("forgets them on a sync, which does not carry them", () => {
    const store = new Store();
    store.apply(of("game.gameOver", "game"), 1);
    store.apply(of("sync", "sync"), 2);
    expect(store.state.result).toBeNull();
  });

  it("notes that a game stopped, and clears it when the next one starts or on a sync", () => {
    const store = new Store();
    store.apply(of("sync", "sync"), 0);
    store.apply({ ...of("game.gameStopped", "game"), snapshot: null }, 1);
    expect(store.state.stopped).toBe(true);
    expect(store.state.result).toBeNull();
    store.apply(of("game.gameStarted", "game"), 2);
    expect(store.state.stopped).toBe(false);
    store.apply({ ...of("game.gameStopped", "game"), snapshot: null }, 3);
    store.apply(of("sync", "sync"), 4);
    expect(store.state.stopped).toBe(false);
  });

  it("drops the whole game when the table closes, and keeps the last error", () => {
    const store = new Store();
    store.apply(of("sync", "sync"), 0);
    store.apply(of("error", "error"), 1);
    store.apply({ ...of("tableState", "tableState"), state: "closed" }, 2);
    expect(store.state.table).toBeNull();
    expect(store.state.snapshot).toBeNull();
    expect(store.state.history).toEqual([]);
    expect(store.state.lastError).toEqual({ code: "illegal" });
  });
});

describe("who played a game", () => {
  const seats = (state: { players: TableSeat[] }) => state.players.map((seat) => (seat.kind === "open" ? null : seat.name));
  // The table once its game is over: the first player is out of their seat, and the second has moved to it.
  const after = () => {
    const table = of("tableState", "tableState");
    return { ...table, state: "finished" as const, seats: [table.seats[1], { kind: "open" as const }, ...table.seats.slice(2)] };
  };
  const played = () => {
    const store = new Store();
    store.apply({ ...of("tableState", "tableState"), state: "playing" }, 0);
    store.apply({ ...of("game.gameOver", "game"), game: 1 }, 1);
    return store;
  };

  it("is who sat at the table while it was played, whoever sits there after it", () => {
    const store = played();
    const names = seats(store.state);
    expect(names).not.toContain(null);
    store.apply(after(), 2);
    expect(store.state.table?.seats[1].kind).toBe("open");
    expect(seats(store.state)).toEqual(names);
  });

  it("stands through a sync of the same game, and is the table's for another game or another table", () => {
    const { type: _type, seq: _seq, ...table } = after();
    const sync = { ...of("sync", "sync"), table };
    for (const [game, code, stands] of [[1, table.code, true], [2, table.code, false], [1, "AAAAAA", false]] as const) {
      const store = played();
      const names = seats(store.state);
      store.apply({ ...sync, game, table: { ...table, code } }, 2);
      expect(seats(store.state)).toEqual(stands ? names : [names[1], null, ...names.slice(2)]);
    }
  });

  it("is the next game's players once that has started", () => {
    const store = played();
    store.apply(after(), 2);
    store.apply({ ...after(), state: "playing" }, 3);
    expect(seats(store.state)[1]).toBeNull();
  });
});
