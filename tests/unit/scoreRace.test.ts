import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../../src/i18n/language";
import { t } from "../../src/i18n/t";
import type { RoundResult, RoundSeatResult, TableSeat } from "../../src/net/protocol";
import { PACES } from "../../src/play/motion";
import {
  RaceClock,
  axis,
  frameAt,
  metaFor,
  momentAt,
  msForStep,
  order,
  payoutOf,
  places,
  roundLine,
  roundsOf,
  scheduleFor,
  seriesFrom,
  stepOf,
  streakLines,
  winners,
  type Frame,
  type Moment,
  type Series,
} from "../../src/sheets/scoreRace";
import { avatarsOf, type Seating } from "../../src/sheets/seating";
import { storeFor } from "./support/sheetState";

afterEach(() => setLanguage("en"));

function seat(bet: number | null, won: number, roundScore: number, total: number): RoundSeatResult {
  return { bet, won, roundScore, total, wins: 0, losses: 0 };
}

function round(number: number, tricks: number, seats: RoundSeatResult[]): RoundResult {
  return { index: number - 1, count: 26, tricks, type: "normal", trump: null, nextCountsForStreaks: true, seats };
}

const seatingFor = (names: string[], you: number | null = 0): Seating => ({ names, genders: names.map(() => "male" as const), you });

const THREE = seatingFor(["Ana", "Bogdan", "Cristina"]);
const AVATARS = ["woman-long-brown-hair", "man-hat-mustache", "woman-long-red-hair"];

// Ana hits all three; Bogdan misses the second; Cristina misses the first and is paid a streak's ten in the third.
// The scores after each round are 5, 6, -1, then 11, 5, 4, then 16, 11, 20, so the lead changes hands twice.
const THREE_ROUNDS = [
  round(1, 1, [seat(0, 0, 5, 0), seat(1, 1, 6, 0), seat(1, 0, -1, 0)]),
  round(2, 1, [seat(1, 1, 6, 5), seat(0, 1, -1, 6), seat(0, 0, 5, -1)]),
  round(3, 2, [seat(0, 0, 5, 11), seat(1, 1, 6, 5), seat(1, 1, 16, 4)]),
];

// Ana and Bogdan are level after the second round, and Bogdan led after the first, so the tie keeps him ahead.
const TIED_ROUNDS = [
  round(1, 1, [seat(0, 0, 5, 0), seat(1, 1, 6, 0), seat(0, 0, 5, 0)]),
  round(2, 1, [seat(1, 1, 6, 5), seat(0, 0, 5, 6), seat(1, 0, -1, 5)]),
  round(3, 2, [seat(0, 0, 5, 11), seat(1, 0, -1, 11), seat(0, 0, 5, 4)]),
];

// Six seats of three rounds: a streak's ten is paid to Ana and taken from Bogdan in the last.
const SIX = seatingFor(["Ana", "Bogdan", "Cristina", "Dan", "Elena", "Florin"]);
const SIX_ROUNDS = [1, 2, 3].map((number) =>
  round(
    number,
    number,
    SIX.names.map((_, index) => {
      const score = number === 3 && index === 0 ? 15 : number === 3 && index === 1 ? -12 : 5;
      return seat(number === 3 && index === 1 ? 2 : 0, 0, score, (number - 1) * 5);
    }),
  ),
);

const threeSeries = () => seriesFrom(THREE_ROUNDS, THREE, AVATARS);
const quietSeries = () => seriesFrom(THREE_ROUNDS.slice(0, 2), THREE, AVATARS);
const moving = (from: number, progress: number): Moment => ({ from, progress, pause: 0, finale: 0 });
const shown = (frame: Frame) => frame.bars.map((bar) => bar.shown);
const at = (series: Series, ms: number, pace: "off" | "normal" = "normal") => frameAt(series, momentAt(ms, scheduleFor(series, pace)));

describe("the series of a race", () => {
  it("starts at nothing, in seat order, and each step is the score after its round", () => {
    const series = threeSeries();
    expect(roundsOf(series)).toBe(3);
    expect(series.steps[0]).toMatchObject({ roundNumber: 0, scores: [0, 0, 0], order: [0, 1, 2] });
    // The total before a round plus its worth, which carries a streak's ten.
    expect(series.steps.map((step) => step.scores)).toEqual([[0, 0, 0], [5, 6, -1], [11, 5, 4], [16, 11, 20]]);
    expect(series.steps[3]).toMatchObject({ deltas: [5, 6, 16], payouts: [0, 0, 10], roundNumber: 3, roundCount: 26, tricks: 2 });
  });

  it("names the players by their seats, with the table's portraits, and marks your seat", () => {
    expect(threeSeries().players).toEqual([
      { name: "Ana", avatar: "woman-long-brown-hair", you: true },
      { name: "Bogdan", avatar: "man-hat-mustache", you: false },
      { name: "Cristina", avatar: "woman-long-red-hair", you: false },
    ]);
    const watched = seriesFrom(THREE_ROUNDS, seatingFor(["Ana", "Bogdan", "Cristina"], null), ["man-hat-mustache"]);
    expect(watched.players.map((player) => player.you)).toEqual([false, false, false]);
    expect(watched.players.map((player) => player.avatar)).toEqual(["man-hat-mustache", "", ""]);
  });

  it("finds a portrait by the player's name, and none for a player who is not known", () => {
    const sits = (name: string, avatar: string): TableSeat => ({ kind: "human", presence: "here", you: false, name, gender: "male", avatar });
    const state = storeFor("sheet-game-over").state;
    const [ana, bogdan] = [state.snapshot!.seats[1].name, state.snapshot!.seats[2].name];
    // Bogdan has moved to Ana's seat, and a stranger is in his.
    const players: TableSeat[] = [{ kind: "open" }, sits(bogdan, "man-hat-mustache"), sits("Zoe", "woman-long-red-hair")];
    expect(avatarsOf({ snapshot: state.snapshot, players })).toEqual(["", "", "man-hat-mustache", "", "", ""]);
    // Two of one name each have their own.
    const twins = { ...state.snapshot!, seats: [ana, ana].map((name, at) => ({ ...state.snapshot!.seats[at], name })) };
    expect(avatarsOf({ snapshot: twins, players: [sits(ana, "one"), sits(ana, "two")] })).toEqual(["one", "two"]);
    expect(avatarsOf({ snapshot: null, players })).toEqual([]);
  });

  it("is the players at nothing before any round, and stands there", () => {
    const series = seriesFrom([], THREE, AVATARS);
    expect(roundsOf(series)).toBe(0);
    const frame = frameAt(series, moving(0, 0.7));
    expect(shown(frame)).toEqual([0, 0, 0]);
    expect(frame.bars[1].slot).toBe(1);
    expect(frame.bars[0].star).toBe(false);
    expect(frameAt(seriesFrom([], seatingFor([], null), []), moving(0, 0)).bars).toEqual([]);
  });

  it("keeps the score of a seat that a round does not name", () => {
    const rounds = [THREE_ROUNDS[0], { ...THREE_ROUNDS[1], seats: THREE_ROUNDS[1].seats.slice(0, 2) }];
    const series = seriesFrom(rounds, THREE, []);
    expect(series.steps[2].scores).toEqual([11, 5, -1]);
    expect(series.steps[2].deltas).toEqual([6, -1, 0]);
  });
});

describe("order, places and the axis", () => {
  it("keeps the order of the step before on a tie, and lets only a player strictly ahead pass", () => {
    expect(order([0, 1, 2], [5, 5, 0])).toEqual([0, 1, 2]);
    expect(order([1, 0, 2], [5, 5, 0])).toEqual([1, 0, 2]);
    expect(order([0, 1], [3, 4])).toEqual([1, 0]);
    expect(order([0, 1, 2], [5, 6, 6])).toEqual([1, 2, 0]);
    expect(seriesFrom(TIED_ROUNDS, THREE, []).steps.map((step) => step.order)).toEqual([[0, 1, 2], [1, 0, 2], [1, 0, 2], [0, 1, 2]]);
  });

  it("places one more than the players strictly ahead", () => {
    expect(places([50, 40, 40, 30])).toEqual([1, 2, 2, 4]);
    expect(places([40, 50, 30, 40])).toEqual([2, 1, 4, 2]);
    expect(places([0, 0, 0])).toEqual([1, 1, 1]);
    expect(places([-3, 2])).toEqual([2, 1]);
  });

  it("runs the axis from zero or the lowest score to the highest, and never of no width", () => {
    const low = { scores: [-3, 4, 0] };
    const high = { scores: [9, 2, 0] };
    expect(axis([high])).toEqual({ lo: 0, hi: 9 });
    expect(axis([low, high])).toEqual({ lo: -3, hi: 9 });
    expect(axis([high, low])).toEqual({ lo: -3, hi: 9 });
    expect(axis([{ scores: [0, 0] }])).toEqual({ lo: 0, hi: 1 });
    expect(axis([{ scores: [-3, -3] }])).toEqual({ lo: -3, hi: -2 });
    expect(threeSeries().axis).toEqual({ lo: -1, hi: 20 });
  });

  it("takes a streak's payout as what a score holds beyond the bid's own worth", () => {
    expect(payoutOf(seat(1, 1, 16, 4))).toBe(10);
    expect(payoutOf(seat(2, 0, -12, 4))).toBe(-10);
    expect(payoutOf(seat(0, 2, -12, 4))).toBe(-10);
    for (const paid of [seat(1, 1, 6, 4), seat(0, 1, -1, 4), seat(3, 3, 8, 4), seat(3, 5, -2, 4), seat(null, 0, 0, 4)]) {
      expect(payoutOf(paid)).toBe(0);
    }
  });
});

describe("the words of a race", () => {
  it("name the round being moved to from the first instant of its move, and through its pause", () => {
    const series = threeSeries();
    expect(metaFor(series, moving(0, 0))).toBe("Before the first round");
    expect(metaFor(series, moving(0, 0.001))).toBe("Round 1 of 26 · 1 card");
    expect(metaFor(series, moving(1, 0.5))).toBe("Round 2 of 26 · 1 card");
    expect(metaFor(series, { from: 2, progress: 1, pause: 0.5, finale: 0 })).toBe("Round 3 of 26 · 2 cards");
    expect(metaFor(series, moving(-1, 0))).toBe("Before the first round");
    expect(metaFor(series, moving(9, 0.5))).toBe(metaFor(series, moving(2, 0.5)));
    expect(roundLine(series, 9)).toBe("Round 3 of 26 · 2 cards");
  });

  it("announce the winners in the finale, as the results do", () => {
    const series = threeSeries();
    const schedule = scheduleFor(series, "normal");
    expect(winners(series)).toEqual([{ seat: 2, name: "Cristina", score: 20, place: 1 }]);
    const finale = schedule.starts[3];
    expect(metaFor(series, momentAt(finale, schedule))).toBe("Round 3 of 26 · 2 cards");
    expect(metaFor(series, momentAt(finale + 1, schedule))).toBe("Cristina wins with 20 points.");
    expect(metaFor(series, momentAt(schedule.endMs, schedule))).toBe("Cristina wins with 20 points.");

    const tied = seriesFrom(TIED_ROUNDS.slice(0, 2), THREE, []);
    const drawn = scheduleFor(tied, "normal");
    expect(metaFor(tied, momentAt(drawn.endMs, drawn))).toBe("Ana and Bogdan tie for first with 11 points.");
    expect(winners(seriesFrom([], THREE, []))).toEqual([]);
  });

  it("name whoever was paid or fined in a round, in seat order", () => {
    const series = threeSeries();
    expect(streakLines(series, 0)).toEqual([]);
    expect(streakLines(series, 2)).toEqual([]);
    expect(streakLines(series, 3)).toEqual(["Cristina hit five in a row: +10."]);
    const six = seriesFrom(SIX_ROUNDS, SIX, []);
    expect(streakLines(six, 3)).toEqual(["Ana hit five in a row: +10.", "Bogdan missed five in a row: −10."]);
    expect(streakLines(six, 9)).toEqual([]);
  });

  it("are said in Romanian", () => {
    setLanguage("ro");
    const series = threeSeries();
    const schedule = scheduleFor(series, "normal");
    expect(t("GameOverPanel", "Score race")).toBe("Cursa");
    expect(t("scorerace", "Score race")).toBe("Cursa scorurilor");
    expect(["Play", "Pause", "Replay", "Close"].map((word) => t("scorerace", word))).toEqual(["Redă", "Pauză", "Redă din nou", "Închide"]);
    expect(roundLine(series, 0)).toBe("Înainte de prima rundă");
    expect(roundLine(series, 2)).toBe("Runda 2 din 26 · 1 carte");
    expect(metaFor(series, momentAt(schedule.endMs, schedule))).toBe("Cristina câștigă cu 20 de puncte.");
    expect(streakLines(series, 3)).toEqual(["Cristina a nimerit de cinci ori la rând: +10."]);
    expect(streakLines(seriesFrom(SIX_ROUNDS, SIX, []), 3)[1]).toBe("Bogdan a greșit de cinci ori la rând: −10.");
  });
});

describe("a frame of a race", () => {
  it("moves values and rows between two steps in a straight line", () => {
    const series = threeSeries();
    const start = frameAt(series, moving(1, 0));
    expect(shown(start)).toEqual([5, 6, -1]);
    expect(start.bars.map((bar) => bar.slot)).toEqual([1, 0, 2]);
    const middle = frameAt(series, moving(1, 0.5));
    expect(middle.bars.map((bar) => bar.value)).toEqual([8, 5.5, 1.5]);
    expect(middle.bars.map((bar) => bar.slot)).toEqual([0.5, 0.5, 2]);
    const end = frameAt(series, moving(1, 1));
    expect(shown(end)).toEqual([11, 5, 4]);
    expect(end.bars.map((bar) => bar.slot)).toEqual([0, 1, 2]);
    expect(frameAt(series, moving(1, 0.25)).bars[0].value).toBe(6.5);
    expect(shown(frameAt(series, moving(1, 7)))).toEqual(shown(end));
    expect(shown(frameAt(series, moving(99, 1)))).toEqual([16, 11, 20]);
    expect(shown(frameAt(series, moving(-4, 0)))).toEqual([0, 0, 0]);
  });

  it("counts a half below zero away from zero", () => {
    // Cristina goes from nothing to -1.
    expect(frameAt(threeSeries(), moving(0, 0.5)).bars[2].shown).toBe(-1);
  });

  it("changes the place half way, and shows the round's worth from the first instant of its move", () => {
    const series = threeSeries();
    expect([0, 0.49, 0.5, 1].map((progress) => frameAt(series, moving(1, progress)).bars[0].place)).toEqual([2, 2, 1, 1]);
    for (const bar of frameAt(series, moving(0, 0)).bars) {
      expect(bar).toMatchObject({ showsDelta: false, delta: 0 });
    }
    for (const moment of [moving(1, 0.001), moving(1, 1), { from: 1, progress: 1, pause: 0.5, finale: 0 }]) {
      expect(frameAt(series, moment).bars.map((bar) => bar.delta)).toEqual([6, -1, 5]);
    }
    expect(frameAt(series, moving(1, 0)).bars.map((bar) => bar.delta)).toEqual([5, 6, -1]);
  });

  it("glows only in the pause after a payout and across the finale", () => {
    const series = threeSeries();
    const glow = (ms: number) => at(series, ms).bars[2].glow;
    expect([2600, 2800, 3000, 3400, 3700, 4000, 4600].map(glow)).toEqual([0, 0.75, 1, 0, 0.75, 1, 0]);
    expect(glow(3399)).toBeLessThan(0.01);
    for (let ms = 0; ms <= 4650; ms += 10) {
      const frame = at(series, ms);
      expect(frame.bars[0].glow + frame.bars[1].glow).toBe(0);
      if (ms <= 2600) {
        expect(frame.bars[2].glow).toBe(0);
      }
    }
  });

  it("stars the winners and dims the rest over the start of the finale", () => {
    const series = threeSeries();
    for (const ms of [0, 1000, 2600, 3000, 3400]) {
      const frame = at(series, ms);
      expect(frame.finished).toBe(false);
      expect(frame.bars.map((bar) => [bar.star, bar.opacity])).toEqual([[false, 1], [false, 1], [false, 1]]);
    }
    expect(at(series, 3401).bars.map((bar) => bar.star)).toEqual([false, false, true]);
    expect(at(series, 3600).bars[0].opacity).toBeCloseTo(0.7);
    expect(at(series, 3800).bars[0].opacity).toBeCloseTo(0.4);
    const over = at(series, 4600);
    expect(over.finished).toBe(true);
    expect(over.bars.map((bar) => bar.opacity)).toEqual([0.4, 0.4, 1]);
    expect(over.bars.map((bar) => bar.glow)).toEqual([0, 0, 0]);

    const tied = seriesFrom(TIED_ROUNDS.slice(0, 2), THREE, []);
    const drawn = scheduleFor(tied, "normal");
    const end = frameAt(tied, momentAt(drawn.endMs, drawn));
    expect(end.bars.map((bar) => [bar.star, bar.place])).toEqual([[true, 1], [true, 1], [false, 3]]);
    expect(end.bars[2].opacity).toBeCloseTo(0.4);
  });
});

describe("the schedule of a race", () => {
  it("is a lead-in, a move a round, a pause after a payout and a finale, the same at every pace but Off", () => {
    for (const pace of ["quick", "normal", "slow"] as const) {
      expect(scheduleFor(threeSeries(), pace)).toEqual({ slides: true, starts: [500, 1200, 1900, 3400], endMs: 4600 });
    }
    expect(scheduleFor(quietSeries(), "normal")).toMatchObject({ starts: [500, 1200, 1900], endMs: 3100 });
    const none = scheduleFor(seriesFrom([], THREE, []), "normal");
    expect(none).toMatchObject({ starts: [], endMs: 0 });
    expect(momentAt(1234, none)).toEqual(moving(0, 0));
    expect(msForStep(3, none)).toBe(0);
  });

  it("runs the moves back to back, then the pause and the finale", () => {
    const schedule = scheduleFor(threeSeries(), "normal");
    const moments = [-5, 0, 499, 500, 850, 1200, 1900, 2600, 3000, 3400, 4000, 4600, 99999].map((ms) => momentAt(ms, schedule));
    expect(moments).toEqual([
      moving(0, 0),
      moving(0, 0),
      moving(0, 0),
      moving(0, 0),
      moving(0, 0.5),
      moving(1, 0),
      moving(2, 0),
      { from: 2, progress: 1, pause: 0, finale: 0 },
      { from: 2, progress: 1, pause: 0.5, finale: 0 },
      { from: 2, progress: 1, pause: 0, finale: 0 },
      { from: 2, progress: 1, pause: 0, finale: 0.5 },
      { from: 2, progress: 1, pause: 0, finale: 1 },
      { from: 2, progress: 1, pause: 0, finale: 1 },
    ]);
  });

  it("shows each step settled at its time, at every pace, the last one finished", () => {
    for (const series of [threeSeries(), quietSeries(), seriesFrom(SIX_ROUNDS, SIX, [])]) {
      for (const pace of PACES) {
        const schedule = scheduleFor(series, pace);
        for (let step = 0; step <= roundsOf(series); step++) {
          const moment = momentAt(msForStep(step, schedule), schedule);
          const frame = frameAt(series, moment);
          expect(stepOf(moment)).toBe(step);
          expect(shown(frame)).toEqual(series.steps[step].scores);
          expect(frame.bars.every((bar) => bar.glow === 0)).toBe(true);
          expect(frame.finished).toBe(step === roundsOf(series));
        }
      }
    }
  });

  it("slides and glows nothing at Off, where the rounds follow one another and no finale runs", () => {
    const series = threeSeries();
    const still = scheduleFor(series, "off");
    expect(still).toEqual({ slides: false, starts: [500, 1200, 1900, 3400], endMs: 3400 });
    for (let ms = 0; ms <= 3450; ms += 7) {
      const moment = momentAt(ms, still);
      const frame = frameAt(series, moment);
      const step = series.steps[stepOf(moment)];
      expect([0, 1]).toContain(moment.progress);
      expect(shown(frame)).toEqual(step.scores);
      expect(frame.bars.map((bar) => bar.slot)).toEqual(step.scores.map((_, each) => step.order.indexOf(each)));
      expect(frame.bars.every((bar) => bar.glow === 0)).toBe(true);
    }
    expect(at(series, 3400, "off").bars.map((bar) => bar.opacity)).toEqual([0.4, 0.4, 1]);
  });
});

describe("the race's clock", () => {
  // A second of frames, each the length of one at 60 a second.
  const run = (clock: RaceClock, ms: number) => {
    for (let passed = 0; passed < ms; passed += 16) {
      clock.advance(Math.min(16, ms - passed));
    }
  };
  const clockFor = () => new RaceClock(scheduleFor(threeSeries(), "normal"));

  it("runs only while it plays, and stops at the end", () => {
    const clock = clockFor();
    run(clock, 1000);
    expect([clock.position, clock.playing, clock.ended]).toEqual([0, false, false]);
    clock.play();
    run(clock, 1000);
    expect([clock.position, clock.playing]).toEqual([1000, true]);
    clock.pause();
    run(clock, 1000);
    expect([clock.position, clock.playing]).toEqual([1000, false]);
    clock.play();
    run(clock, 5000);
    expect([clock.position, clock.playing, clock.ended]).toEqual([4600, false, true]);
  });

  it("starts again from the start once it has ended", () => {
    const clock = clockFor();
    clock.seek(3);
    expect([clock.position, clock.playing, clock.ended]).toEqual([4600, false, true]);
    clock.play();
    expect([clock.position, clock.playing, clock.ended]).toEqual([0, true, false]);
  });

  it("stands at a step it is moved to, and goes on from there", () => {
    const clock = clockFor();
    clock.play();
    clock.seek(1);
    expect([clock.position, clock.playing]).toEqual([1200, false]);
    clock.play();
    run(clock, 100);
    expect(clock.position).toBe(1300);
    clock.seek(-4);
    expect(clock.position).toBe(0);
    clock.seek(99);
    expect(clock.position).toBe(4600);
  });

  it("adds no more than a tenth of a second for one frame, so a race in a hidden tab goes on where it was", () => {
    const clock = clockFor();
    clock.play();
    clock.advance(60_000);
    expect([clock.position, clock.playing]).toEqual([100, true]);
    clock.advance(-50);
    expect(clock.position).toBe(100);
  });

  it("goes back to where it was, and runs on if it was running", () => {
    const clock = clockFor();
    clock.play();
    run(clock, 1000);
    const { position, playing } = clock;
    clock.seek(3);
    clock.restore(position, playing);
    expect([clock.position, clock.playing, clock.ended]).toEqual([1000, true, false]);
    clock.seek(2);
    clock.restore(700, false);
    run(clock, 1000);
    expect([clock.position, clock.playing]).toEqual([700, false]);
  });

  it("does nothing with no round", () => {
    const clock = new RaceClock(scheduleFor(seriesFrom([], THREE, []), "normal"));
    clock.play();
    expect([clock.position, clock.playing, clock.ended]).toEqual([0, false, false]);
  });
});
