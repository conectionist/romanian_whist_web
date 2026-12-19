import type { ServerMessage } from "../net/protocol";
import type { StoreState } from "./store";

// A press this soon after the notice opens does nothing, so that a double press on Continue cannot close it unread.
export const IGNORE_MS = 400;

// How the notice's close is replayed: the time by which the waiting messages should all be drawn, or none.
export interface Replay {
  by: number | null;
}

// A round, by its table, its game and its place there: the server numbers the games of each table from one.
interface Round {
  table: string | null;
  game: number;
  round: number;
}

// The bet prompt that is open, and when it arrived: its time to answer runs on the server while the notice is up.
interface Asked {
  id: number;
  receivedAt: number;
  deadline: number | null;
}

const sameRound = (a: Round | null, b: Round): boolean => a !== null && a.table === b.table && a.game === b.game && a.round === b.round;

// The notice that opens a Forehead round the player is in: when it is up, and which messages may wait behind it. It
// holds no DOM and no timer: the queue holds what it says to, and a clock that is asked decides when half of the time
// to bid is gone.
export class ForeheadNotice {
  private open = false;
  private openedAt = 0;
  // The round the notice is, or last was, up for, and the round it was closed for by a press, the time or any other
  // message: a sync does not bring it back to that one.
  private current: Round | null = null;
  private closedFor: Round | null = null;
  private you = -1;
  // Whether a sync took the notice down: whether the sync's own state brings it back is decided with its bids.
  private upBeforeSync = false;
  private asked: Asked | null = null;

  get isUp(): boolean {
    return this.open;
  }

  // Told of each message as it arrives, before it waits or is applied, and says whether it is urgent: whether it may
  // not wait behind the notice, nor for the bids that are replayed after it. An urgent message takes the notice down.
  // The queue tells it again of what already waited when the notice opened.
  arrived(message: ServerMessage, now: number): boolean {
    if (message.type === "prompt" && message.kind === "bet") {
      this.asked = { id: message.id, receivedAt: now, deadline: message.deadline };
    } else if (message.type === "promptClosed" && this.asked?.id === message.id) {
      this.asked = null;
    } else if (message.type === "game" && message.event.kind === "roundStarted") {
      this.asked = null;
    }
    if (this.mayWait(message)) {
      return false;
    }
    if (this.open && message.type === "sync") {
      this.upBeforeSync = true;
      this.open = false;
    } else if (this.open) {
      this.close();
    }
    return true;
  }

  // What may wait while the notice is up: the bids before yours and the question that comes after them, and a table
  // that is still playing. Anything else is the game moving on, or a way out of it.
  private mayWait(message: ServerMessage): boolean {
    switch (message.type) {
      case "game": {
        const { event } = message;
        if (event.kind === "betRequested") {
          return true;
        }
        return event.kind === "betPlaced" && event.seat !== (message.snapshot?.you ?? this.you);
      }
      case "prompt":
        return message.kind === "bet";
      case "tableState":
        return message.state === "playing";
      default:
        return false;
    }
  }

  // Told of each message as it is applied, with the state it left: a round that begins opens the notice, and so may a
  // sync, which says what the round is now.
  applied(message: ServerMessage, state: StoreState, now: number): void {
    if (message.type === "game" && message.event.kind === "roundStarted" && message.snapshot !== null) {
      const { round, you } = message.snapshot;
      if (round.type === "forehead" && you !== null) {
        this.current = { table: state.table?.code ?? null, game: message.game, round: round.index };
        this.you = you;
        this.show(now);
      }
    } else if (message.type === "sync") {
      this.settle(state, now);
    }
  }

  private show(now: number): void {
    this.open = true;
    this.openedAt = now;
  }

  // After a sync: the notice is up if you have a seat in a Forehead round's bidding and have not bid, unless it was
  // closed for this round. Bids already in are about to be shown, so it comes back for them only if it was up before.
  private settle(state: StoreState, now: number): void {
    const wasUp = this.upBeforeSync;
    this.upBeforeSync = false;
    this.open = false;
    const { snapshot } = state;
    const prompt = state.prompt?.body;
    if (prompt?.kind === "bet" && state.prompt !== null) {
      // The same prompt after a sync keeps the time it had.
      if (this.asked?.id !== prompt.id) {
        this.asked = { id: prompt.id, receivedAt: state.prompt.receivedAt, deadline: prompt.deadline };
      }
    } else {
      this.asked = null;
    }
    if (snapshot === null || state.game === null || snapshot.you === null || snapshot.round.type !== "forehead" || snapshot.phase !== "betting") {
      return;
    }
    const round = { table: state.table?.code ?? null, game: state.game, round: snapshot.round.index };
    const sameAsBefore = sameRound(this.current, round);
    this.current = round;
    this.you = snapshot.you;
    if (snapshot.seats[snapshot.you]?.bet !== null || sameRound(this.closedFor, round)) {
      return;
    }
    if (snapshot.bets.placed === 0 || (wasUp && sameAsBefore)) {
      this.show(now);
    }
  }

  private close(): void {
    this.open = false;
    this.closedFor = this.current;
  }

  // When half of the time to answer the open prompt is gone, or none where it has no limit.
  closesAt(): number | null {
    return this.asked === null || this.asked.deadline === null ? null : this.asked.receivedAt + this.asked.deadline / 2;
  }

  // OK, Enter or Space. Null while the notice is not up or has only just opened; else the notice is down and the
  // queue is to replay what waited, in the time that is left before half of the time to bid is gone.
  press(now: number): Replay | null {
    if (!this.open || now - this.openedAt < IGNORE_MS) {
      return null;
    }
    const by = this.closesAt();
    this.close();
    return { by };
  }

  // Whether the time to read is over: half of the time to bid is gone. Takes the notice down when it is.
  expire(now: number): boolean {
    const at = this.closesAt();
    if (!this.open || at === null || now < at) {
      return false;
    }
    this.close();
    return true;
  }
}
