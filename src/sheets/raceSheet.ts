import { portraitUrl } from "../assets/assets";
import { el, setSrc, setText } from "../dom/el";
import { undoOnScroll } from "../dom/range";
import { t } from "../i18n/t";
import type { Pace } from "../play/motion";
import type { Sheet } from "./layer";
import { SheetButton, actions, focusWayOut, sheetNumber } from "./parts";
import { signedScore } from "./roundSheet";
import { RaceClock, frameAt, metaFor, momentAt, msForStep, roundLine, roundsOf, scheduleFor, stepOf, streakLines, winners, type Series } from "./scoreRace";

// The score race, src/ui/ScoreRaceSheet.cpp: the game's scores again as a bar chart race, a row a player.

// Words in a place that keeps the room of the longest they will be: each is drawn there unseen, so that what
// stands beside or below does not move when they change.
class Steady {
  private readonly said = el("span", { class: "race-said" });
  private shown = "";

  constructor(readonly element: HTMLElement) {
    element.classList.add("race-steady");
    element.replaceChildren(this.said);
  }

  reserve(all: readonly (readonly string[])[]): void {
    const distinct = new Map(all.map((lines) => [lines.join("\n"), lines]));
    const unseen = [...distinct.values()].map((lines) => el("span", { class: "race-unseen", attrs: { "aria-hidden": "true" } }, ...spans(lines)));
    this.element.replaceChildren(this.said, ...unseen);
  }

  say(lines: readonly string[]): void {
    const key = lines.join("\n");
    if (key !== this.shown) {
      this.shown = key;
      this.said.replaceChildren(...spans(lines));
    }
  }
}

// A space between the spans, for where they run on in one line.
function spans(lines: readonly string[]): (Node | string)[] {
  return lines.flatMap((line, at) => [at > 0 ? " " : "", el("span", { class: "race-line", text: line })]);
}

// What follows a bar's end: the portrait, the score and what the round was worth.
function tipFor(series: Series) {
  const picture = el("img", { attrs: { alt: "" } });
  const score = new Steady(el("span", { class: "race-score" }));
  score.reserve([["000"], [sheetNumber(series.axis.lo)], [sheetNumber(series.axis.hi)]]);
  const delta = new Steady(el("span", { class: "race-delta" }));
  delta.reserve([[signedScore(10)], [signedScore(-10)]]);
  const face = el("span", { class: "race-face" }, picture);
  const element = el("span", { class: "race-tip" }, face, score.element, delta.element);
  return { element, face, picture, score, delta };
}

// The part of a row the scale runs across, and beside it the room for what follows the end of the longest bar.
function plotFor(series: Series, ...scale: Node[]): HTMLElement {
  const room = tipFor(series).element;
  room.classList.add("race-room");
  room.setAttribute("aria-hidden", "true");
  return el("span", { class: "race-plot" }, el("span", { class: "race-scale" }, ...scale), room);
}

interface Row {
  element: HTMLElement;
  picture: HTMLImageElement;
  place: Steady;
  score: Steady;
  delta: Steady;
  deltaElement: HTMLElement;
}

function rowFor(series: Series, seat: number): Row {
  const player = series.players[seat];
  const tip = tipFor(series);
  const portrait = player.avatar === "" ? null : (portraitUrl(player.avatar) ?? null);
  setSrc(tip.picture, portrait);
  tip.face.hidden = portrait === null;
  const place = new Steady(el("span", { class: "race-place" }));
  place.reserve([["00."]]);
  const name = new Steady(el("span", { class: "race-name" }));
  name.reserve([[player.name]]);
  name.say([player.name]);
  const element = el(
    "div",
    { class: player.you ? "race-row you" : "race-row", attrs: { role: "listitem" }, data: { seat: String(seat) } },
    place.element,
    name.element,
    el("span", { class: "race-star", text: "★" }),
    plotFor(series, el("span", { class: "race-bar" }), tip.element),
  );
  return { element, picture: tip.picture, place, score: tip.score, delta: tip.delta, deltaElement: tip.delta.element };
}

export class RaceSheet implements Sheet {
  readonly element: HTMLElement;
  private readonly meta = new Steady(el("div", { class: "sheet-meta race-meta" }));
  private readonly chart = el("div", { class: "race-chart sheet-after-head", attrs: { role: "list" } });
  private readonly playButton = new SheetButton("", "quiet", "race-play");
  private readonly playWord = new Steady(this.playButton.element);
  private readonly slider = el("input", { attrs: { type: "range", min: "0", max: "0", step: "1", "aria-labelledby": "sheet-race-title" } });
  private readonly streak = new Steady(el("div", { class: "sheet-note race-streak" }));
  // The winner, said once to a screen reader: the rounds going by are not announced.
  private readonly status = el("p", { class: "sr-only", attrs: { role: "status" } });
  private readonly closeButton = new SheetButton(t("scorerace", "Close"), "primary", "close");
  private rows: Row[] = [];
  private series: Series | null = null;
  private clock: RaceClock | null = null;
  private frame: number | null = null;
  // The time of the last frame drawn, while frames are coming.
  private last: number | null = null;
  private shownStep = -1;
  private shownFinished = false;
  // Whether the slider was moved since a finger last landed on it.
  private dragged = false;

  constructor(handlers: { close(): void }) {
    this.playWord.reserve([[t("scorerace", "Play")], [t("scorerace", "Pause")], [t("scorerace", "Replay")]]);
    this.element = el(
      "section",
      { class: "sheet", data: { sheet: "race" }, attrs: { role: "dialog", "aria-modal": "true", "aria-labelledby": "sheet-race-title" } },
      el("h2", { class: "sheet-title", attrs: { id: "sheet-race-title" }, text: t("scorerace", "Score race") }),
      this.meta.element,
      this.chart,
      el("div", { class: "race-controls" }, this.playButton.element, el("div", { class: "slider" }, this.slider)),
      this.streak.element,
      this.status,
      actions(this.closeButton),
    );
    this.closeButton.onClick(handlers.close);
    this.playButton.onClick(() => this.toggle());
    this.playButton.element.addEventListener("keydown", (event) => {
      const by = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      if (by !== 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        event.preventDefault();
        this.seek(Number(this.slider.value) + by);
      }
    });
    this.slider.addEventListener("input", () => {
      this.dragged = true;
      this.seek(Number(this.slider.value));
    });
    undoOnScroll(this.slider, () => this.remember());
  }

  // What takes the race back to where it was before a finger moved it. The race moves the slider too, and what it
  // went on to by itself under the finger stands.
  private remember(): () => void {
    const { clock } = this;
    const position = clock?.position ?? 0;
    const playing = clock?.playing === true;
    this.dragged = false;
    return () => {
      if (this.dragged && clock !== null && clock === this.clock) {
        this.stop();
        clock.restore(position, playing);
        this.draw();
        this.run();
      }
    };
  }

  // Fills the sheet with a game and starts the race. What it shows stays that game's until it is started again.
  start(series: Series, pace: Pace): void {
    this.stop();
    this.series = series;
    this.clock = new RaceClock(scheduleFor(series, pace));
    this.shownStep = -1;
    const { schedule } = this.clock;
    const rounds = roundsOf(series);
    const steps = series.steps.map((_, step) => step);

    // A picture that has not come yet is asked for again until it is let go of, also when it is no longer shown.
    this.rows.forEach((row) => setSrc(row.picture, null));
    this.rows = series.players.map((_, seat) => rowFor(series, seat));
    this.chart.style.setProperty("--players", String(Math.max(1, series.players.length)));
    const guide: HTMLElement[] = [];
    if (series.axis.lo < 0) {
      const zero = el("span", { class: "race-zero" });
      zero.style.left = `${(100 * -series.axis.lo) / (series.axis.hi - series.axis.lo)}%`;
      guide.push(el("div", { class: "race-guide", attrs: { "aria-hidden": "true" } }, plotFor(series, zero)));
    }
    this.chart.replaceChildren(...guide, ...this.rows.map((row) => row.element));

    this.meta.reserve([
      ...steps.map((step) => [roundLine(series, step)]),
      ...(winners(series).length > 0 ? [[metaFor(series, momentAt(msForStep(rounds, schedule), schedule))]] : []),
    ]);
    const paid = steps.map((step) => streakLines(series, step)).filter((lines) => lines.length > 0);
    this.streak.reserve(paid);
    this.streak.element.hidden = paid.length === 0;

    this.slider.max = String(rounds);
    this.slider.disabled = rounds === 0;
    this.playButton.disabled = rounds === 0;

    this.clock.play();
    this.draw();
    this.run();
  }

  // Nothing moves while the sheet is not shown.
  stop(): void {
    if (this.frame !== null) {
      cancelAnimationFrame(this.frame);
      this.frame = null;
    }
    this.clock?.pause();
  }

  private toggle(): void {
    if (this.clock === null) {
      return;
    }
    if (this.clock.playing) {
      this.stop();
      this.draw();
    } else {
      this.clock.play();
      this.draw();
      this.run();
    }
  }

  private seek(step: number): void {
    if (this.clock === null) {
      return;
    }
    this.stop();
    this.clock.seek(step);
    this.draw();
  }

  // A frame at a time while it plays, and none otherwise.
  private run(): void {
    if (this.frame !== null || this.clock?.playing !== true) {
      return;
    }
    this.last = null;
    const next = (now: number) => {
      this.frame = null;
      if (this.last !== null) {
        this.clock?.advance(now - this.last);
      }
      this.last = now;
      this.draw();
      if (this.clock?.playing === true) {
        this.frame = requestAnimationFrame(next);
      }
    };
    this.frame = requestAnimationFrame(next);
  }

  private draw(): void {
    const { series, clock } = this;
    if (series === null || clock === null) {
      return;
    }
    const moment = momentAt(clock.position, clock.schedule);
    const { bars, finished } = frameAt(series, moment);
    const { lo, hi } = series.axis;
    const zero = -lo / (hi - lo);

    bars.forEach((bar, seat) => {
      const row = this.rows[seat];
      const tip = (bar.value - lo) / (hi - lo);
      const { style, classList } = row.element;
      style.transform = `translateY(${bar.slot * 100}%)`;
      style.opacity = String(bar.opacity);
      style.setProperty("--from", String(Math.min(tip, zero)));
      style.setProperty("--to", String(Math.max(tip, zero)));
      style.setProperty("--glow", String(bar.glow));
      classList.toggle("winner", bar.star);
      row.place.say([t("scorerace", "%1.", [bar.place])]);
      row.score.say([sheetNumber(bar.shown)]);
      row.delta.say(bar.showsDelta ? [signedScore(bar.delta)] : []);
      row.deltaElement.classList.toggle("good", bar.delta > 0);
      row.deltaElement.classList.toggle("bad", bar.delta < 0);
    });

    const step = stepOf(moment);
    if (step !== this.shownStep || finished !== this.shownFinished) {
      this.shownStep = step;
      this.shownFinished = finished;
      const line = metaFor(series, moment);
      this.meta.say([line]);
      this.streak.say(streakLines(series, step));
      setText(this.status, finished ? line : "");
      const rounds = roundsOf(series);
      this.slider.value = String(step);
      this.slider.style.setProperty("--v", String(rounds === 0 ? 0 : step / rounds));
      this.slider.setAttribute("aria-valuetext", roundLine(series, step));
    }
    this.playWord.say([clock.playing ? t("scorerace", "Pause") : clock.ended ? t("scorerace", "Replay") : t("scorerace", "Play")]);
  }

  focusDefault(): void {
    if (this.playButton.element.disabled) {
      focusWayOut(this.element, this.closeButton);
    } else {
      this.playButton.focus();
    }
  }
}
