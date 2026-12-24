import type { Card } from "../net/protocol";

// The tutorial's one round as plain data: what each seat is dealt, what each bids and every card
// played, in play order. Nothing here repeats a rule: the messages that play the round are built
// from it, and a test holds them to the rules.

export const SEAT_COUNT = 4;

// The seat you play.
export const HUMAN_SEAT = 2;

export interface ScriptedTrick {
  leader: number;
  // In play order: the leader's first, then the seats after it round the table.
  cards: Card[];
}

export interface Lesson {
  // By seat, in the order dealt.
  hands: Card[][];
  trump: Card;
  // By seat.
  bids: number[];
  tricks: ScriptedTrick[];
}

export const LESSON: Lesson = {
  hands: [
    ["AC", "AS", "7D"],
    ["KC", "9S", "9D"],
    ["QC", "JC", "TC"],
    ["9C", "JH", "8D"],
  ],
  trump: "TH",
  // The last bidder may not bid 1: 2 + 0 + 0 + 1 would be the round's three tricks.
  bids: [2, 0, 0, 2],
  tricks: [
    { leader: 0, cards: ["AC", "KC", "QC", "9C"] },
    { leader: 0, cards: ["AS", "9S", "JC", "JH"] },
    { leader: 3, cards: ["8D", "7D", "9D", "TC"] },
  ],
};

// The card `seat` plays in each trick, by trick.
export function playsOf(seat: number, lesson: Lesson = LESSON): Card[] {
  return lesson.tricks.map((trick) => {
    const turn = (seat + SEAT_COUNT - trick.leader) % SEAT_COUNT;
    const card = trick.cards[turn];
    if (card === undefined) {
      throw new Error(`The lesson has no card for seat ${seat} in a trick led by ${trick.leader}`);
    }
    return card;
  });
}

// What the person is expected to answer, from the same data.
export function humanBid(lesson: Lesson = LESSON): number {
  return lesson.bids[HUMAN_SEAT];
}

export function humanPlays(lesson: Lesson = LESSON): Card[] {
  return playsOf(HUMAN_SEAT, lesson);
}
