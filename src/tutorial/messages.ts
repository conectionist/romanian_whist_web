import type {
  Card,
  GameEvent,
  Gender,
  Phase,
  PlayedCard,
  RoundResult,
  ServerMessage,
  Snapshot,
  SnapshotSeat,
  Standing,
  Suit,
  TableState,
} from "../net/protocol";
import { DEFAULT_BOT_SPEED } from "../sheets/settingsSheet";
import { HUMAN_SEAT, LESSON, SEAT_COUNT, playsOf, type Lesson } from "./lesson";

// The messages the server would send for the lesson's round, in the order it sends them, each with
// the snapshot that follows its event. The lesson plays them in groups: a group is what the table
// draws before the coach is told of the event that ends it.

export interface Person {
  name: string;
  gender: Gender;
  avatar: string;
}

// The four seats' people, by seat.
export type Cast = readonly Person[];

export type EventKind =
  | "gameStarted"
  | "roundStarted"
  | "betRequested"
  | "betPlaced"
  | "bettingComplete"
  | "trickStarted"
  | "cardRequested"
  | "cardPlayed"
  | "trickWon"
  | "roundScored"
  | "roundComplete"
  | "gameOver";

// The event a group ends with, as the coach hears it. `seat` is -1 and `trick` 0 where the event has none;
// a trick that starts is told by the seat that leads it.
export interface Mark {
  kind: EventKind;
  seat: number;
  trick: number;
}

// An answer of the person's that a group waits for before it is played.
export interface Need {
  kind: "bet" | "play" | "continue";
  // The prompt answered, or the round continued.
  prompt: number;
}

export interface Group {
  messages: ServerMessage[];
  mark: Mark;
  // The group ends with a question to the person.
  asks?: "bet" | "play";
  needs?: Need;
}

const RANKS = "23456789TJQKA";
export const TABLE_CODE = "LESSON";
export const BET_PROMPT = 1;

export function suitOf(card: Card): Suit {
  return card[1] as Suit;
}

function strength(card: Card): number {
  return RANKS.indexOf(card[0]);
}

// The card that is winning among those played so far: the highest trump, else the highest of the suit led.
function winner(table: readonly PlayedCard[], trump: Card): number {
  const led = suitOf(table[0].card);
  const trumps = table.filter((played) => suitOf(played.card) === suitOf(trump));
  const among = trumps.length > 0 ? trumps : table.filter((played) => suitOf(played.card) === led);
  return among.reduce((best, played) => (strength(played.card) > strength(best.card) ? played : best)).seat;
}

// The cards of the hand that may be played: those of the suit led, else the trumps, else any.
export function legalIndices(hand: readonly Card[], led: Suit | null, trump: Card): number[] {
  const all = hand.map((_, index) => index);
  const following = all.filter((index) => suitOf(hand[index]) === led);
  if (led === null || following.length > 0) {
    return led === null ? all : following;
  }
  const trumps = all.filter((index) => suitOf(hand[index]) === suitOf(trump));
  return trumps.length > 0 ? trumps : all;
}

// 5 and the bid for a bid made exactly, else the difference lost.
export function roundScoreOf(bid: number, won: number): number {
  return bid === won ? 5 + bid : -Math.abs(bid - won);
}

function tableOf(cast: Cast, state: "playing" | "finished" | "closed"): TableState {
  const seats = cast.map((person, seat) =>
    seat === HUMAN_SEAT
      ? { kind: "human" as const, name: person.name, gender: person.gender, avatar: person.avatar }
      : { kind: "computer" as const, level: "cyborg" as const, name: person.name, gender: person.gender, avatar: person.avatar },
  );
  return {
    code: TABLE_CODE,
    mode: "solo",
    state,
    host: HUMAN_SEAT,
    settings: {
      seats,
      structure: "1-8-1",
      foreheadAndHidden: false,
      allOneCardForehead: false,
      botSpeed: DEFAULT_BOT_SPEED,
      waitAfterRound: true,
    },
    seats: cast.map((person, seat) =>
      seat === HUMAN_SEAT
        ? { kind: "human" as const, presence: "here" as const, you: true, name: person.name, gender: person.gender, avatar: person.avatar }
        : { kind: "computer" as const, level: "cyborg" as const, name: person.name, gender: person.gender, avatar: person.avatar },
    ),
    paused: false,
  };
}

// The state of the table once the lesson is left, as the server says it: closed.
export function closedTable(cast: Cast): ServerMessage {
  return { type: "tableState", seq: 0, ...tableOf(cast, "closed") };
}

class Builder {
  readonly groups: Group[] = [];
  private seq = 0;
  private phase: Phase = "notStarted";
  private status: Snapshot["status"] = "inProgress";
  private active: number | null = null;
  private trick = 0;
  // Who opened the bidding, for the whole round: who leads a trick is `ledBy`.
  private readonly leader: number;
  private ledBy: number | null = 0;
  private leadSuit: Suit | null = null;
  private played: PlayedCard[] = [];
  private bets: (number | null)[] = [];
  private won: number[] = [];
  private left: number[] = [];
  private hand: Card[] = [];
  private roundScore: number[] = [];
  private total: number[] = [];
  private wins: number[] = [];
  private losses: number[] = [];
  private forbidden: number | null = null;
  private trump: Card | null = null;

  constructor(
    private readonly cast: Cast,
    private readonly lesson: Lesson,
  ) {
    const zeros = () => this.cast.map(() => 0);
    this.leader = this.lesson.tricks[0].leader;
    this.bets = this.cast.map(() => null);
    this.won = zeros();
    this.left = zeros();
    this.roundScore = zeros();
    this.total = zeros();
    this.wins = zeros();
    this.losses = zeros();
  }

  private get tricks(): number {
    return this.lesson.tricks.length;
  }

  private snapshot(): Snapshot {
    const placed = this.bets.filter((bet) => bet !== null);
    const seats: SnapshotSeat[] = this.cast.map((person, seat) => ({
      name: person.name,
      bidOrder: ((seat - this.leader + SEAT_COUNT) % SEAT_COUNT) + 1,
      bet: this.bets[seat],
      won: this.won[seat],
      cards: this.left[seat],
      roundScore: this.roundScore[seat],
      total: this.total[seat],
      wins: this.wins[seat],
      losses: this.losses[seat],
      ...(seat === HUMAN_SEAT ? { hand: [...this.hand] } : {}),
    }));
    return {
      you: HUMAN_SEAT,
      status: this.status,
      phase: this.phase,
      round: { index: 0, count: 1, type: "normal", tricks: this.tricks, trick: this.trick, trump: this.trump, leader: this.leader },
      active: this.active,
      forbiddenBet: this.forbidden,
      bets: { placed: placed.length, sum: placed.reduce((sum, bet) => sum + bet, 0) },
      table: { ledBy: this.ledBy, leadSuit: this.leadSuit, cards: this.played.map((played) => ({ ...played })) },
      seats,
    };
  }

  private game(event: GameEvent): ServerMessage {
    return { type: "game", seq: ++this.seq, game: 1, event, snapshot: this.snapshot() };
  }

  private add(mark: Mark, messages: ServerMessage[], more: Partial<Pick<Group, "asks" | "needs">> = {}): void {
    this.groups.push({ messages, mark, ...more });
  }

  private at(kind: EventKind, seat = -1, trick = 0): Mark {
    return { kind, seat, trick };
  }

  build(): Group[] {
    const { lesson } = this;
    const table: ServerMessage = { type: "tableState", seq: ++this.seq, ...tableOf(this.cast, "playing") };

    this.status = "inProgress";
    this.add(this.at("gameStarted"), [table, this.game({ kind: "gameStarted" })]);

    this.phase = "betting";
    this.trump = lesson.trump;
    this.hand = [...lesson.hands[HUMAN_SEAT]];
    this.left = lesson.hands.map((hand) => hand.length);
    this.add(this.at("roundStarted"), [this.game({ kind: "roundStarted" })]);

    this.bidding();
    this.playing();
    this.scoring();
    return this.groups;
  }

  // The bid the last bidder may not make is known once the three before have bid.
  private bar(): void {
    const placed = this.bets.filter((bet) => bet !== null);
    const open = this.tricks - placed.reduce((sum, bet) => sum + bet, 0);
    this.forbidden = placed.length === SEAT_COUNT - 1 && open >= 0 ? open : null;
  }

  private bidding(): void {
    const { lesson } = this;
    for (let turn = 0; turn < SEAT_COUNT; turn++) {
      const seat = (this.leader + turn) % SEAT_COUNT;
      this.active = seat;
      const requested = this.game({ kind: "betRequested", seat });
      const bet = lesson.bids[seat];
      if (seat === HUMAN_SEAT) {
        const prompt: ServerMessage = {
          type: "prompt",
          seq: ++this.seq,
          id: BET_PROMPT,
          kind: "bet",
          deadline: null,
          hand: [...this.hand],
          max: this.tricks,
          forbidden: this.forbidden,
          first: turn === 0,
          roundType: "normal",
        };
        this.add(this.at("betRequested", seat), [requested, prompt], { asks: "bet" });
        this.bets[seat] = bet;
        this.bar();
        const closed: ServerMessage = { type: "promptClosed", seq: ++this.seq, id: BET_PROMPT, by: "you" };
        this.add(this.at("betPlaced", seat), [closed, this.game({ kind: "betPlaced", seat, bet })], { needs: { kind: "bet", prompt: BET_PROMPT } });
      } else {
        this.add(this.at("betRequested", seat), [requested]);
        this.bets[seat] = bet;
        this.bar();
        this.add(this.at("betPlaced", seat), [this.game({ kind: "betPlaced", seat, bet })]);
      }
    }
    this.forbidden = null;
    this.active = null;
    this.phase = "playing";
    this.add(this.at("bettingComplete"), [this.game({ kind: "bettingComplete" })]);
  }

  private playing(): void {
    const { lesson } = this;
    let promptId = BET_PROMPT;
    lesson.tricks.forEach((scripted, index) => {
      const trick = index + 1;
      this.trick = trick;
      this.ledBy = scripted.leader;
      this.leadSuit = null;
      this.played = [];
      this.active = null;
      this.add(this.at("trickStarted", scripted.leader, trick), [this.game({ kind: "trickStarted", trick, leader: scripted.leader })]);

      scripted.cards.forEach((card, turn) => {
        const seat = (scripted.leader + turn) % SEAT_COUNT;
        this.active = seat;
        const requested = this.game({ kind: "cardRequested", seat });
        const mark = (kind: EventKind) => this.at(kind, seat, trick);
        let closed: ServerMessage | null = null;
        if (seat === HUMAN_SEAT) {
          promptId += 1;
          const prompt: ServerMessage = {
            type: "prompt",
            seq: ++this.seq,
            id: promptId,
            kind: "play",
            deadline: null,
            hand: [...this.hand],
            legal: legalIndices(this.hand, this.leadSuit, lesson.trump),
            blind: false,
          };
          this.add(mark("cardRequested"), [requested, prompt], { asks: "play" });
          closed = { type: "promptClosed", seq: ++this.seq, id: promptId, by: "you" };
          this.hand = this.hand.filter((held) => held !== card);
        } else {
          this.add(mark("cardRequested"), [requested]);
        }
        this.left[seat] -= 1;
        this.leadSuit = this.leadSuit ?? suitOf(card);
        this.played = [...this.played, { seat, card, winning: false }];
        const winning = winner(this.played, lesson.trump);
        this.played = this.played.map((played) => ({ ...played, winning: played.seat === winning }));
        const placed = this.game({ kind: "cardPlayed", seat, card });
        this.add(mark("cardPlayed"), closed === null ? [placed] : [closed, placed], closed === null ? {} : { needs: { kind: "play", prompt: promptId } });
      });

      const victor = winner(this.played, lesson.trump);
      this.won[victor] += 1;
      this.active = null;
      this.add(this.at("trickWon", victor, trick), [this.game({ kind: "trickWon", seat: victor, trick })]);
    });
  }

  private scoring(): void {
    const exact = (seat: number) => this.bets[seat] === this.won[seat];
    this.roundScore = this.cast.map((_, seat) => roundScoreOf(this.bets[seat] ?? 0, this.won[seat]));
    this.wins = this.cast.map((_, seat) => (exact(seat) ? 1 : 0));
    this.losses = this.cast.map((_, seat) => (exact(seat) ? 0 : 1));
    this.phase = "roundScored";
    const result: RoundResult = {
      index: 0,
      count: 1,
      tricks: this.tricks,
      type: "normal",
      trump: this.lesson.trump,
      nextCountsForStreaks: false,
      seats: this.cast.map((_, seat) => ({
        bet: this.bets[seat],
        won: this.won[seat],
        roundScore: this.roundScore[seat],
        total: this.total[seat],
        wins: this.wins[seat],
        losses: this.losses[seat],
      })),
    };
    const scored = this.game({ kind: "roundScored", result });
    const held: ServerMessage = { type: "held", seq: ++this.seq, round: 0, waitingFor: [HUMAN_SEAT], deadline: null };
    this.add(this.at("roundScored"), [scored, held]);

    // What the round scored joins the totals; the last round's bids, tricks and cards stay on show.
    this.total = this.total.map((total, seat) => total + this.roundScore[seat]);
    this.add(this.at("roundComplete"), [this.game({ kind: "roundComplete" })], { needs: { kind: "continue", prompt: 0 } });

    this.phase = "gameOver";
    this.status = "finished";
    const ranked = this.cast
      .map((person, seat) => ({ seat, name: person.name, score: this.total[seat] }))
      .sort((a, b) => b.score - a.score || a.seat - b.seat);
    const standings: Standing[] = ranked.map((entry) => ({
      ...entry,
      place: 1 + ranked.filter((other) => other.score > entry.score).length,
    }));
    const over = this.game({ kind: "gameOver", standings, winners: standings.filter((standing) => standing.place === 1) });
    const finished: ServerMessage = { type: "tableState", seq: ++this.seq, ...tableOf(this.cast, "finished") };
    this.add(this.at("gameOver"), [over, finished]);
  }
}

export function lessonGroups(cast: Cast, lesson: Lesson = LESSON): Group[] {
  return new Builder(cast, lesson).build();
}

// What every seat plays in each trick, by seat: for the open cards.
export function playsBySeat(lesson: Lesson = LESSON): Card[][] {
  return lesson.hands.map((_, seat) => playsOf(seat, lesson));
}
