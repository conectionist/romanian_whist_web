import { t } from "../i18n/t";
import type { RoundResult, RoundSeatResult, Standing } from "../net/protocol";
import { animates, type Pace } from "../play/motion";
import { cardsText } from "../table/roundText";
import { winnerAnnouncement } from "./gameOverSheet";
import { signedScore } from "./roundSheet";
import type { Seating } from "./seating";

// The replay behind "Score race", src/ui/ScoreRace.cpp: the scores from zero to the final totals, a step per round,
// and what a bar chart race of them shows at any moment. Numbers and words only.

export interface Racer {
  name: string;
  // The portrait's id; empty draws the bare box.
  avatar: string;
  you: boolean;
}

// Everyone as one round left them, a number per player in seat order, except `order`.
export interface Step {
  // Zero before the first round.
  roundNumber: number;
  roundCount: number;
  tricks: number;
  scores: number[];
  // What the round was worth, and the streak's +10 or -10 that is inside it, or 0.
  deltas: number[];
  payouts: number[];
  // The players, best first. A tie keeps the order the step before had.
  order: number[];
  // 1 plus the number of players strictly ahead.
  places: number[];
}

// The scores' range, the same for the whole game so that a bar never changes scale.
export interface Axis {
  lo: number;
  hi: number;
}

export interface Series {
  players: Racer[];
  // The first is before any round: every score 0 and the players in seat order.
  steps: Step[];
  axis: Axis;
}

export function roundsOf(series: Series): number {
  return series.steps.length - 1;
}

// What a seat's score holds beyond the bid's own worth, 5 + bid for an exact one and the difference lost for a
// miss: a streak's +10 or -10, and 0 in most rounds. A seat that never bid scored nothing.
export function payoutOf(seat: RoundSeatResult): number {
  if (seat.bet === null) {
    return 0;
  }
  const base = seat.bet === seat.won ? 5 + seat.bet : -Math.abs(seat.bet - seat.won);
  return seat.roundScore - base;
}

// `previous` sorted by `scores`, highest first. The sort is stable, so players level on points stay as they were.
export function order(previous: readonly number[], scores: readonly number[]): number[] {
  return [...previous].sort((a, b) => scores[b] - scores[a]);
}

export function places(scores: readonly number[]): number[] {
  return scores.map((score) => 1 + scores.filter((other) => other > score).length);
}

// From 0 or the lowest score at any step, to the highest, and never of no width, which would have no scale.
export function axis(steps: readonly Pick<Step, "scores">[]): Axis {
  const scores = steps.flatMap((step) => step.scores);
  const lo = Math.min(0, ...scores);
  return { lo, hi: Math.max(lo + 1, ...scores) };
}

function stepAfter(result: RoundResult, before: Step): Step {
  const scores = before.scores.map((score, seat) => {
    const row = result.seats[seat];
    return row === undefined ? score : row.total + row.roundScore;
  });
  return {
    roundNumber: result.index + 1,
    roundCount: result.count,
    tricks: result.tricks,
    scores,
    deltas: before.scores.map((_, seat) => result.seats[seat]?.roundScore ?? 0),
    payouts: before.scores.map((_, seat) => (result.seats[seat] === undefined ? 0 : payoutOf(result.seats[seat]))),
    order: order(before.order, scores),
    places: places(scores),
  };
}

// The replay of the rounds played. A round carries seats and no names, which the seating has, and no portraits:
// "" is a player with none.
export function seriesFrom(history: readonly RoundResult[], seating: Seating, avatars: readonly string[]): Series {
  const players = seating.names.map((name, seat) => ({ name, avatar: avatars[seat] ?? "", you: seat === seating.you }));
  const zeros = players.map(() => 0);
  const steps: Step[] = [
    {
      roundNumber: 0,
      roundCount: history[0]?.count ?? 0,
      tricks: 0,
      scores: zeros,
      deltas: zeros,
      payouts: zeros,
      order: players.map((_, seat) => seat),
      places: places(zeros),
    },
  ];
  for (const result of history) {
    steps.push(stepAfter(result, steps[steps.length - 1]));
  }
  return { players, steps, axis: axis(steps) };
}

// Where the clock is: the move from step `from` to the next, `progress` of the way and 1 once it has ended, then
// `pause` of the way through the pause after a round that paid, then `finale` of the way through the finale.
export interface Moment {
  from: number;
  progress: number;
  pause: number;
  finale: number;
}

const BEFORE: Moment = { from: 0, progress: 0, pause: 0, finale: 0 };

// The round the moment shows: the one being moved to, from the first instant of the move.
export function stepOf(moment: Moment): number {
  return moment.progress > 0 ? moment.from + 1 : moment.from;
}

// Every player in first place after the last round; none for a game with no round.
export function winners(series: Series): Standing[] {
  if (roundsOf(series) === 0) {
    return [];
  }
  const last = series.steps[series.steps.length - 1];
  return series.players
    .map((player, seat) => ({ seat, name: player.name, score: last.scores[seat], place: last.places[seat] }))
    .filter((standing) => standing.place === 1);
}

function finaleBegun(series: Series, moment: Moment): boolean {
  const rounds = roundsOf(series);
  return rounds > 0 && Math.min(Math.max(moment.from, 0), rounds - 1) + 1 === rounds && moment.progress >= 1 && moment.finale > 0;
}

// The round a step is, or that none has been played yet.
export function roundLine(series: Series, step: number): string {
  const shown = Math.min(Math.max(step, 0), roundsOf(series));
  if (shown === 0) {
    return t("scorerace", "Before the first round");
  }
  const round = series.steps[shown];
  return t("scorerace", "Round %1 of %2 · %3", [round.roundNumber, round.roundCount, cardsText(round.tricks)]);
}

// The line over the chart: the round shown, and once the finale has begun who won.
export function metaFor(series: Series, moment: Moment): string {
  return finaleBegun(series, moment) ? winnerAnnouncement(winners(series)) : roundLine(series, stepOf(moment));
}

// What the streak payouts of a round say, a line a player, in seat order. None for most rounds.
export function streakLines(series: Series, step: number): string[] {
  if (step < 1 || step > roundsOf(series)) {
    return [];
  }
  const lines: string[] = [];
  series.steps[step].payouts.forEach((payout, seat) => {
    const name = series.players[seat].name;
    if (payout > 0) {
      lines.push(t("scorerace", "%1 hit five in a row: %2.", [name, signedScore(payout)]));
    } else if (payout < 0) {
      lines.push(t("scorerace", "%1 missed five in a row: %2.", [name, signedScore(payout)]));
    }
  });
  return lines;
}

// One player's bar at an instant.
export interface Bar {
  // The row, counting from the top: whole at rest and between two while the bar moves.
  slot: number;
  // The score the bar's length shows, and the whole number its label counts.
  value: number;
  shown: number;
  place: number;
  // What the round on show was worth. Nothing is shown before the first round.
  delta: number;
  showsDelta: boolean;
  payout: number;
  glow: number;
  // Less than 1 for a player behind the winners once the finale has dimmed them.
  opacity: number;
  // A winner, from the start of the finale.
  star: boolean;
}

export interface Frame {
  // In seat order, so bars[i] is player i.
  bars: Bar[];
  finished: boolean;
}

// The finale after the last round, how much of it the others are dimmed over, and how dim they end up.
const FINALE_MS = 1200;
const DIM_IN_MS = 400;
const DIMMED_OPACITY = 0.4;

function between(from: number, to: number, along: number): number {
  return from + (to - from) * along;
}

// Up from nothing and back to it across 0 to 1, so a bar that glows is not glowing at either end.
function swell(value: number): number {
  const along = Math.min(Math.max(value, 0), 1);
  return 4 * along * (1 - along);
}

// Halves away from zero, as the desktop's labels count: Math.round takes -2.5 to -2.
function nearest(value: number): number {
  return Math.sign(value) * Math.round(Math.abs(value));
}

export function frameAt(series: Series, moment: Moment): Frame {
  const rounds = roundsOf(series);
  const first = Math.min(Math.max(moment.from, 0), Math.max(0, rounds - 1));
  const before = series.steps[first];
  const after = series.steps[rounds > 0 ? first + 1 : 0];
  const along = rounds > 0 ? Math.min(Math.max(moment.progress, 0), 1) : 0;
  const onShow = along > 0 ? first + 1 : first;
  const round = series.steps[onShow];
  const finished = finaleBegun(series, moment);
  const dimmed = finished ? Math.min(Math.max((moment.finale * FINALE_MS) / DIM_IN_MS, 0), 1) : 0;

  const bars = series.players.map((_, seat) => {
    const value = between(before.scores[seat], after.scores[seat], along);
    const winner = finished && after.places[seat] === 1;
    const payout = round.payouts[seat];
    let glow = payout !== 0 && along >= 1 ? swell(moment.pause) : 0;
    if (winner) {
      glow = Math.max(glow, swell(moment.finale));
    }
    return {
      slot: between(before.order.indexOf(seat), after.order.indexOf(seat), along),
      value,
      shown: nearest(value),
      // The place of whichever step the bar is nearer.
      place: along >= 0.5 ? after.places[seat] : before.places[seat],
      delta: round.deltas[seat],
      showsDelta: onShow > 0,
      payout,
      glow,
      opacity: finished && !winner ? 1 - (1 - DIMMED_OPACITY) * dimmed : 1,
      star: winner,
    };
  });
  return { bars, finished };
}

// A lead-in before the first move, a move of even speed for each round, and a pause on one that paid a streak.
const LEAD_IN_MS = 500;
const MOVE_MS = 700;
const PAUSE_MS = 800;

// The race's clock, made from the series since rounds differ in length. At Off nothing slides: a round is on show
// settled for the time its move would take, and the finale takes none.
export interface Schedule {
  slides: boolean;
  // When each round's move starts, and one entry more for where the last round's time ends. Empty with no round.
  starts: number[];
  endMs: number;
}

// Only Off changes it: the other paces are not what sets the bars' speed.
export function scheduleFor(series: Series, pace: Pace): Schedule {
  const slides = animates(pace);
  if (roundsOf(series) === 0) {
    return { slides, starts: [], endMs: 0 };
  }
  let at = LEAD_IN_MS;
  const starts = series.steps.slice(1).map((step) => {
    const start = at;
    at += MOVE_MS + (step.payouts.some((payout) => payout !== 0) ? PAUSE_MS : 0);
    return start;
  });
  starts.push(at);
  return { slides, starts, endMs: at + (slides ? FINALE_MS : 0) };
}

function roundsIn(schedule: Schedule): number {
  return Math.max(0, schedule.starts.length - 1);
}

export function momentAt(ms: number, schedule: Schedule): Moment {
  const rounds = roundsIn(schedule);
  if (rounds === 0 || ms < schedule.starts[0]) {
    return BEFORE;
  }
  if (ms >= schedule.endMs) {
    return { from: rounds - 1, progress: 1, pause: 0, finale: 1 };
  }
  const last = schedule.starts[rounds];
  if (ms >= last) {
    return { from: rounds - 1, progress: 1, pause: 0, finale: (ms - last) / FINALE_MS };
  }
  const round = schedule.starts.findIndex((start) => start > ms) - 1;
  const within = ms - schedule.starts[round];
  if (!schedule.slides) {
    return { from: round, progress: 1, pause: 0, finale: 0 };
  }
  if (within < MOVE_MS) {
    return { from: round, progress: within / MOVE_MS, pause: 0, finale: 0 };
  }
  // Only a round that paid has time beyond its move.
  const length = schedule.starts[round + 1] - schedule.starts[round];
  return { from: round, progress: 1, pause: (within - MOVE_MS) / (length - MOVE_MS), finale: 0 };
}

// When a step is first shown settled: the end of its move, or its start at Off. The last step is the finished race,
// and 0 is before the first round.
export function msForStep(step: number, schedule: Schedule): number {
  if (step <= 0) {
    return 0;
  }
  if (step >= roundsIn(schedule)) {
    return schedule.endMs;
  }
  const start = schedule.starts[step - 1];
  return schedule.slides ? start + MOVE_MS : start;
}

// The most one frame adds, so that a race whose tab was hidden goes on from where it was.
const LONGEST_FRAME_MS = 100;

// How far into the race it is, and whether it is running. The sheet moves it on once a frame.
export class RaceClock {
  private at = 0;
  private running = false;

  constructor(readonly schedule: Schedule) {}

  get position(): number {
    return this.at;
  }

  get playing(): boolean {
    return this.running;
  }

  get ended(): boolean {
    return roundsIn(this.schedule) > 0 && this.at >= this.schedule.endMs;
  }

  // From the start, once it has ended.
  play(): void {
    if (roundsIn(this.schedule) === 0) {
      return;
    }
    if (this.ended) {
      this.at = 0;
    }
    this.running = true;
  }

  pause(): void {
    this.running = false;
  }

  // To a step, standing there.
  seek(step: number): void {
    this.running = false;
    this.at = msForStep(Math.min(Math.max(step, 0), roundsIn(this.schedule)), this.schedule);
  }

  // Back to where it was, and running if it was.
  restore(position: number, running: boolean): void {
    this.at = position;
    this.running = running;
  }

  advance(ms: number): void {
    if (!this.running) {
      return;
    }
    this.at = Math.min(this.at + Math.min(Math.max(ms, 0), LONGEST_FRAME_MS), this.schedule.endMs);
    this.running = this.at < this.schedule.endMs;
  }
}
