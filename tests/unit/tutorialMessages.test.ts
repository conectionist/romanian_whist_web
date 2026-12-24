import { describe, expect, it } from "vitest";
import { decode } from "../../src/net/decode";
import type { Card, GameEvent, ServerMessage, Snapshot } from "../../src/net/protocol";
import { HUMAN_SEAT, LESSON, humanBid, humanPlays, playsOf } from "../../src/tutorial/lesson";
import { lessonGroups } from "../../src/tutorial/messages";
import { CAST } from "./support/lessonWalk";

// What the desktop's Lesson.cpp holds, written out again here: the web app's copy of the script has to be the same lesson.
const DESKTOP = {
  hands: [
    ["AC", "AS", "7D"],
    ["KC", "9S", "9D"],
    ["QC", "JC", "TC"],
    ["9C", "JH", "8D"],
  ],
  trump: "TH",
  bids: [2, 0, 0, 2],
  tricks: [
    { leader: 0, cards: ["AC", "KC", "QC", "9C"], winner: 0 },
    { leader: 0, cards: ["AS", "9S", "JC", "JH"], winner: 3 },
    { leader: 3, cards: ["8D", "7D", "9D", "TC"], winner: 1 },
  ],
  scores: [-1, -1, 5, -1],
  won: [1, 1, 0, 1],
};

const groups = lessonGroups(CAST);
const all = groups.flatMap((group) => group.messages);
const games = all.filter((message): message is Extract<ServerMessage, { type: "game" }> => message.type === "game");

function snapshotAfter(kind: GameEvent["kind"], match: (event: GameEvent) => boolean = () => true): Snapshot {
  const found = games.find((game) => game.event.kind === kind && match(game.event));
  if (found?.snapshot == null) {
    throw new Error(`no ${kind}`);
  }
  return found.snapshot;
}

// The rules of the game, written here on their own: a card must follow the suit led, else be a trump, else anything.
function mayPlay(hand: readonly Card[], card: Card, led: string | null, trump: string): boolean {
  if (led === null || !hand.includes(card)) {
    return hand.includes(card);
  }
  if (hand.some((each) => each[1] === led)) {
    return card[1] === led;
  }
  if (hand.some((each) => each[1] === trump)) {
    return card[1] === trump;
  }
  return true;
}

const RANK = "23456789TJQKA";

function winnerOf(cards: readonly Card[], leader: number, trump: string): number {
  const led = cards[0][1];
  const trumps = cards.filter((card) => card[1] === trump);
  const pool = trumps.length > 0 ? trumps : cards.filter((card) => card[1] === led);
  const best = pool.reduce((high, card) => (RANK.indexOf(card[0]) > RANK.indexOf(high[0]) ? card : high));
  return (leader + cards.indexOf(best)) % 4;
}

describe("the lesson's script", () => {
  it("is the desktop's: the same hands, trump, bids and tricks", () => {
    expect(LESSON.hands).toEqual(DESKTOP.hands);
    expect(LESSON.trump).toBe(DESKTOP.trump);
    expect(LESSON.bids).toEqual(DESKTOP.bids);
    expect(LESSON.tricks).toEqual(DESKTOP.tricks.map(({ leader, cards }) => ({ leader, cards })));
    expect(HUMAN_SEAT).toBe(2);
  });

  it("says what each seat plays in each trick, and what you answer", () => {
    expect(playsOf(0)).toEqual(["AC", "AS", "7D"]);
    expect(playsOf(1)).toEqual(["KC", "9S", "9D"]);
    expect(playsOf(3)).toEqual(["9C", "JH", "8D"]);
    expect(humanPlays()).toEqual(["QC", "JC", "TC"]);
    expect(humanBid()).toBe(0);
  });

  it("is a game that follows the rules: every card is legal, every winner is the highest, and the last bid is allowed", () => {
    const left = DESKTOP.hands.map((hand) => [...hand]);
    DESKTOP.tricks.forEach((trick) => {
      let led: string | null = null;
      trick.cards.forEach((card, turn) => {
        const seat = (trick.leader + turn) % 4;
        expect(mayPlay(left[seat], card, led, "H")).toBe(true);
        led = led ?? card[1];
        left[seat].splice(left[seat].indexOf(card), 1);
      });
      expect(winnerOf(trick.cards, trick.leader, "H")).toBe(trick.winner);
    });
    // The last bidder is seat 3, and the bids may not add up to the round's three tricks.
    expect(DESKTOP.bids.reduce((sum, bid) => sum + bid, 0)).not.toBe(3);
    expect(DESKTOP.bids.slice(0, 3).reduce((sum, bid) => sum + bid, 0) + 1).toBe(3);
    // Nothing is left in any hand.
    expect(left.flat()).toEqual([]);
  });
});

describe("the messages that play the lesson", () => {
  it("are every one readable by the web app's own decoder, and come out the same", () => {
    for (const message of all) {
      const read = decode(JSON.stringify(message));
      expect(read).toEqual(message);
    }
  });

  it("run in the server's order: the table, the game, bids, tricks, the round's results held, then the end", () => {
    const kinds = all.map((message) => (message.type === "game" ? message.event.kind : message.type));
    const bid = (seat: number) => ["betRequested", ...(seat === HUMAN_SEAT ? ["prompt", "promptClosed"] : []), "betPlaced"];
    const trick = (leader: number) =>
      [0, 1, 2, 3].flatMap((turn) => {
        const seat = (leader + turn) % 4;
        return ["cardRequested", ...(seat === HUMAN_SEAT ? ["prompt", "promptClosed"] : []), "cardPlayed"];
      });
    expect(kinds).toEqual([
      "tableState",
      "gameStarted",
      "roundStarted",
      ...[0, 1, 2, 3].flatMap(bid),
      "bettingComplete",
      "trickStarted",
      ...trick(0),
      "trickWon",
      "trickStarted",
      ...trick(0),
      "trickWon",
      "trickStarted",
      ...trick(3),
      "trickWon",
      "roundScored",
      "held",
      "roundComplete",
      "gameOver",
      "tableState",
    ]);
  });

  it("start with a solo table that waits after each round, as a game against the computer does", () => {
    const [first] = all;
    expect(first.type).toBe("tableState");
    if (first.type !== "tableState") {
      return;
    }
    expect(first.mode).toBe("solo");
    expect(first.state).toBe("playing");
    expect(first.settings.waitAfterRound).toBe(true);
    expect(first.seats.map((seat) => (seat.kind === "open" ? "" : seat.name))).toEqual(["John", "Carol", "You", "Bob"]);
    expect(first.seats[HUMAN_SEAT]).toMatchObject({ kind: "human", you: true });
  });

  it("show you only your own cards, in every snapshot", () => {
    for (const game of games) {
      const seats = game.snapshot?.seats ?? [];
      expect(game.snapshot?.you).toBe(HUMAN_SEAT);
      seats.forEach((seat, index) => {
        if (index !== HUMAN_SEAT) {
          expect(seat.hand).toBeUndefined();
        }
      });
    }
  });

  it("deal the three cards at the round's start, and take each played card out of the hand", () => {
    expect(snapshotAfter("gameStarted").seats[HUMAN_SEAT].hand).toEqual([]);
    const dealt = snapshotAfter("roundStarted");
    expect(dealt.round.trump).toBe("TH");
    expect(dealt.seats[HUMAN_SEAT].hand).toEqual(["QC", "JC", "TC"]);
    expect(dealt.seats.map((seat) => seat.cards)).toEqual([3, 3, 3, 3]);
    const mine = snapshotAfter("cardPlayed", (event) => event.kind === "cardPlayed" && event.seat === HUMAN_SEAT);
    expect(mine.seats[HUMAN_SEAT].hand).toEqual(["JC", "TC"]);
  });

  it("say who opened the bidding all round long, whoever leads a trick, and so list the players in one order", () => {
    for (const game of games) {
      expect(game.snapshot?.round.leader).toBe(0);
      expect(game.snapshot?.seats.map((seat) => seat.bidOrder)).toEqual([1, 2, 3, 4]);
    }
    const leaders = games.flatMap((game) => (game.event.kind === "trickStarted" ? [game.snapshot?.table.ledBy] : []));
    expect(leaders).toEqual(DESKTOP.tricks.map((trick) => trick.leader));
  });

  it("ask you for your bid and your three cards, and every card asked for is legal", () => {
    const prompts = all.flatMap((message) => (message.type === "prompt" ? [message] : []));
    expect(prompts.map((prompt) => prompt.kind)).toEqual(["bet", "play", "play", "play"]);
    const hands = [["QC", "JC", "TC"], ["QC", "JC", "TC"], ["JC", "TC"], ["TC"]];
    const leds = [null, "C", "S", "D"];
    prompts.forEach((prompt, index) => {
      expect(prompt.hand).toEqual(hands[index]);
      if (prompt.kind === "play") {
        const legal = (prompt.hand ?? []).filter((card) => mayPlay(prompt.hand ?? [], card, leds[index], "H"));
        expect(prompt.legal.map((at) => (prompt.hand ?? [])[at])).toEqual(legal);
      }
    });
    const ids = prompts.map((prompt) => prompt.id);
    expect(new Set(ids).size).toBe(4);
    // The prompt is answered before the bid or the card is shown placed.
    all.forEach((message, index) => {
      if (message.type === "prompt") {
        expect(all[index - 1].type).toBe("game");
        expect(all[index + 1].type).toBe("promptClosed");
        const closed = all[index + 1];
        expect(closed.type === "promptClosed" && closed.id === message.id && closed.by === "you").toBe(true);
      }
    });
  });

  it("bar the last bidder's 1 once three have bid, and say so at no other time", () => {
    const placed = (seat: number) => snapshotAfter("betPlaced", (event) => event.kind === "betPlaced" && event.seat === seat);
    expect(placed(0).forbiddenBet).toBeNull();
    expect(placed(1).forbiddenBet).toBeNull();
    expect(placed(2).forbiddenBet).toBe(1);
    expect(snapshotAfter("betRequested", (event) => event.kind === "betRequested" && event.seat === 3).forbiddenBet).toBe(1);
    expect(placed(3).forbiddenBet).toBeNull();
    expect(placed(3).bets).toEqual({ placed: 4, sum: 4 });
    expect(snapshotAfter("bettingComplete").phase).toBe("playing");
  });

  it("name the winner of each trick, with the winning card marked on the felt", () => {
    const won = games.flatMap((game) => (game.event.kind === "trickWon" ? [game] : []));
    expect(won.map((game) => (game.event.kind === "trickWon" ? [game.event.seat, game.event.trick] : []))).toEqual([
      [0, 1],
      [3, 2],
      [1, 3],
    ]);
    won.forEach((game, index) => {
      const winning = game.snapshot?.table.cards.filter((played) => played.winning) ?? [];
      expect(winning).toHaveLength(1);
      expect(winning[0].card).toBe(DESKTOP.tricks[index].cards[(DESKTOP.tricks[index].winner - DESKTOP.tricks[index].leader + 4) % 4]);
      expect(game.snapshot?.table.cards).toHaveLength(4);
    });
  });

  it("score the round as the desktop does: -1, -1, 5, -1", () => {
    const scored = games.find((game) => game.event.kind === "roundScored");
    expect(scored?.event.kind === "roundScored" && scored.event.result.seats.map((seat) => seat.roundScore)).toEqual(DESKTOP.scores);
    expect(scored?.event.kind === "roundScored" && scored.event.result.seats.map((seat) => seat.won)).toEqual(DESKTOP.won);
    expect(scored?.event.kind === "roundScored" && scored.event.result.seats.map((seat) => seat.bet)).toEqual(DESKTOP.bids);
    expect(scored?.event.kind === "roundScored" && scored.event.result.count).toBe(1);
    // The totals do not yet hold the round, and the results are held for Continue.
    expect(scored?.snapshot?.seats.map((seat) => seat.total)).toEqual([0, 0, 0, 0]);
    const held = all.find((message) => message.type === "held");
    expect(held).toMatchObject({ round: 0, waitingFor: [HUMAN_SEAT], deadline: null });
    const complete = snapshotAfter("roundComplete");
    expect(complete.seats.map((seat) => seat.total)).toEqual(DESKTOP.scores);
  });

  it("end with you the only winner, on 5 points against -1", () => {
    const over = games.find((game) => game.event.kind === "gameOver");
    expect(over?.event.kind === "gameOver" && over.event.winners).toEqual([{ seat: HUMAN_SEAT, name: "You", score: 5, place: 1 }]);
    expect(over?.event.kind === "gameOver" && over.event.standings.map((standing) => [standing.seat, standing.score, standing.place])).toEqual([
      [2, 5, 1],
      [0, -1, 2],
      [1, -1, 2],
      [3, -1, 2],
    ]);
    expect(over?.snapshot?.status).toBe("finished");
    const last = all[all.length - 1];
    expect(last.type === "tableState" && last.state).toBe("finished");
  });

  it("group each event with what the server sends along with it, and end every group on the event the coach hears", () => {
    for (const group of groups) {
      const events = group.messages.filter((message) => message.type === "game");
      expect(events).toHaveLength(1);
      const last = group.messages[group.messages.length - 1];
      // A group ends on its event, or on the prompt that follows it, or on what the server adds to it.
      expect(["game", "prompt", "held", "tableState"]).toContain(last.type);
      const event = events[0].type === "game" ? events[0].event.kind : "";
      expect(group.mark.kind).toBe(event);
    }
    // The answers wait: the group that places your bid, each of your cards, and Continue.
    expect(groups.filter((group) => group.needs !== undefined).map((group) => group.needs?.kind)).toEqual(["bet", "play", "play", "play", "continue"]);
    expect(groups.filter((group) => group.asks !== undefined).map((group) => group.asks)).toEqual(["bet", "play", "play", "play"]);
  });
});
