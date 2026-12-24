import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { decode } from "../../../src/net/decode";
import type { ServerMessage } from "../../../src/net/protocol";

const HERE = dirname(fileURLToPath(import.meta.url));
export const FIXTURES = join(HERE, "../../../libs/romanian_whist_server/protocol/fixtures");
// Four players, you at seat 0, in the Forehead round 13, three bids in and yours to make.
const FOREHEAD = JSON.parse(readFileSync(join(HERE, "../../look/fixtures/table-forehead.json"), "utf8")).state;
const TABLE = JSON.parse(readFileSync(join(FIXTURES, "tableState.json"), "utf8"));

export type Json = any;

// The fixture's snapshot, as a round begins: nobody has bid, and you have a seat unless said otherwise.
export function opening(change: (snapshot: Json) => void = () => undefined): Json {
  const snapshot = JSON.parse(JSON.stringify(FOREHEAD.snapshot));
  snapshot.bets = { placed: 0, sum: 0 };
  snapshot.seats.forEach((seat: Json) => (seat.bet = null));
  snapshot.active = null;
  change(snapshot);
  return snapshot;
}

export function game(event: Json, snapshot: Json = opening(), number = 1): ServerMessage {
  return decode(JSON.stringify({ type: "game", seq: 1, game: number, event, snapshot }));
}

export const roundStarted = (change?: (snapshot: Json) => void, number = 1) => game({ kind: "roundStarted" }, opening(change), number);
export const normalRound = () => roundStarted((snapshot) => (snapshot.round.type = "normal"));
export const watching = () => roundStarted((snapshot) => (snapshot.you = null));

export const betRequested = (seat: number) => game({ kind: "betRequested", seat });
export const betPlaced = (seat: number) => game({ kind: "betPlaced", seat, bet: 0 });

export function prompt(id: number, deadline: number | null): ServerMessage {
  return decode(JSON.stringify({ type: "prompt", seq: 1, id, kind: "bet", deadline, max: 1, forbidden: null, first: false, roundType: "forehead", handSize: 1 }));
}

export const closed = (id: number): ServerMessage => ({ type: "promptClosed", seq: 1, id, by: "you" });
export const tableState = (state: string, code: string = TABLE.code): ServerMessage => decode(JSON.stringify({ ...TABLE, state, code }));

// A sync of the fixture's table, changed as the case needs.
export function sync(change: (state: Json) => void = () => undefined): ServerMessage {
  const state = JSON.parse(JSON.stringify(FOREHEAD));
  state.prompt = null;
  change(state);
  return decode(JSON.stringify({ type: "sync", seq: 0, ...state }));
}
