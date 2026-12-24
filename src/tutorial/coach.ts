import type { Card } from "../net/protocol";
import { humanBid, playsOf } from "./lesson";
import type { Mark } from "./messages";
import { STEPS, type Ending, type How, type Spot, type StepDef, type Words } from "./steps";

// The tutorial's teacher: 45 steps, each started by something in the game and ended by one press. It owns
// no element and reads no table: the lesson feeds it what happens and shows what it says. The game is held
// at each event until the coach lets it go, and nothing is timed.

// One step as the lesson shows it, in the words of the language running.
export interface Step {
  number: number;
  count: number;
  title: string;
  body: string;
  lit: Spot[];
  // What a press goes through to, for a step that asks for one. Empty for "next".
  click: Spot[];
  ending: Ending;
  // The phone's table shows every score column while the step is on.
  wholeScores: boolean;
}

export interface CoachEvents {
  // A step starts, or replaces the one on show.
  shown(step: Step): void;
  // The step on show ended and nothing replaces it yet.
  hidden(): void;
  // Let the held game step go.
  release(): void;
  // The last step ended.
  finished(): void;
  // Leave tutorial was pressed.
  left(): void;
}

export interface CoachOptions {
  words: Words;
  // What the texts are worded for, asked each time a step is built.
  how(): How;
}

export class Coach {
  // The step being waited for, or on show.
  private at = 0;
  private onShow: Step | null = null;
  // A game step is held, and the coach owes it a release.
  private holding = false;
  private lastMark: Mark = { kind: "gameStarted", seat: -1, trick: 0 };
  private betAsked = false;
  private hand: Card[] | null = null;
  private handTrick = 0;
  private sheetShown = false;
  private over = false;

  constructor(
    private readonly options: CoachOptions,
    private readonly events: CoachEvents,
    private readonly steps: readonly StepDef[] = STEPS,
  ) {}

  get current(): Step | null {
    return this.onShow;
  }

  // Whether the last step has ended, or Leave was pressed.
  get isOver(): boolean {
    return this.over;
  }

  // The step number of the one on show or waited for, from 1.
  get position(): number {
    return this.at + 1;
  }

  // What happens in the game. A step reached is held until the coach lets it go, and each is let go once: at once when
  // it is not what the next step waits for, otherwise when the step it starts has ended.
  gameStep(mark: Mark): void {
    this.lastMark = mark;
    this.holding = true;
    if (!this.over && this.onShow === null && this.at < this.steps.length && this.steps[this.at].when.kind === "game" && this.triggered(this.steps[this.at])) {
      this.present();
      return;
    }
    this.release();
  }

  betPrompted(): void {
    this.betAsked = true;
    if (!this.over && this.onShow === null && this.at < this.steps.length && this.triggered(this.steps[this.at])) {
      this.present();
    }
  }

  // `hand` is what the prompt holds, in the order it is sent.
  cardPrompted(hand: readonly Card[]): void {
    this.hand = [...hand];
    this.handTrick = this.lastMark.kind === "cardRequested" ? this.lastMark.trick : 0;
    if (!this.over && this.onShow === null && this.at < this.steps.length && this.triggered(this.steps[this.at])) {
      this.present();
    }
  }

  // The Last trick sheet is open.
  lastTrickShown(): void {
    this.sheetShown = true;
    if (!this.over && this.onShow === null && this.at < this.steps.length && this.triggered(this.steps[this.at])) {
      this.present();
    }
  }

  // What the person presses. Next ends a step that ends with Next and does nothing otherwise.
  next(): void {
    if (this.onShow !== null && this.onShow.ending === "next") {
      this.advance();
    }
  }

  // The step on show, worded again for a table that has changed under it: null when none is on show.
  reword(): Step | null {
    if (this.onShow === null) {
      return null;
    }
    this.onShow = this.build(this.at);
    return this.onShow;
  }

  leave(): void {
    if (this.over) {
      return;
    }
    this.over = true;
    this.onShow = null;
    this.events.left();
  }

  // A press that would answer the step on show: true, and the step ended, when it is the one the step asks for; false
  // and nothing done for any other.
  takeBid(bet: number): boolean {
    const asked = this.onShow;
    if (asked === null || asked.ending !== "bid" || asked.click.length === 0 || asked.click[0].index !== bet) {
      return false;
    }
    this.advance();
    return true;
  }

  takeCard(card: Card): boolean {
    const asked = this.onShow;
    if (asked === null || asked.ending !== "card" || asked.click.length === 0 || asked.click[0].card !== card) {
      return false;
    }
    this.advance();
    return true;
  }

  take(press: Ending): boolean {
    if (this.onShow === null || press === "next" || press === "bid" || press === "card" || this.onShow.ending !== press) {
      return false;
    }
    this.advance();
    return true;
  }

  private triggered(step: StepDef): boolean {
    const { when } = step;
    switch (when.kind) {
      case "after":
        return true;
      case "betPrompt":
        return this.betAsked;
      case "cardPrompt":
        return this.hand !== null && this.handTrick === when.trick;
      case "lastTrickSheet":
        return this.sheetShown;
      case "game":
        return (
          this.holding &&
          this.lastMark.kind === when.event &&
          (when.seat < 0 || this.lastMark.seat === when.seat) &&
          (when.trick === 0 || this.lastMark.trick === when.trick)
        );
    }
  }

  private release(): void {
    if (this.holding) {
      this.holding = false;
      this.events.release();
    }
  }

  private present(): void {
    // Each prompt and sheet starts one step and is spent by it.
    this.betAsked = false;
    this.sheetShown = false;
    this.onShow = this.build(this.at);
    this.events.shown(this.onShow);
  }

  private advance(): void {
    this.onShow = null;
    this.hand = null;
    this.handTrick = 0;
    this.at += 1;

    if (this.at >= this.steps.length) {
      this.over = true;
      this.release();
      this.events.hidden();
      this.events.finished();
      return;
    }

    const { kind } = this.steps[this.at].when;
    // The game goes on from the step it was held at, to the one the next step waits for. The last trick sheet is opened by
    // a press and needs the game to stay where it is.
    if (kind === "game" || kind === "betPrompt" || kind === "cardPrompt") {
      this.release();
    }
    if (kind === "after") {
      this.present();
      return;
    }
    this.events.hidden();
    if (this.triggered(this.steps[this.at])) {
      this.present();
    }
  }

  private resolved(source: Spot): Spot {
    const spot = { ...source };
    switch (spot.part) {
      case "openCard":
      case "handCard":
        spot.card = playsOf(spot.seat)[spot.trick - 1] ?? null;
        break;
      case "bidButton":
        spot.index = humanBid();
        break;
      default:
        break;
    }
    return spot;
  }

  private build(index: number): Step {
    const def = this.steps[index];
    const lit = def.lit.map((spot) => this.resolved(spot));
    // The press is among what is lit, and the one thing a click goes through to.
    const litSpot = (part: Spot["part"]): Spot => lit.find((spot) => spot.part === part) ?? this.resolved({ part, seat: -1, trick: 0, index: -1, card: null, ring: false });
    let click: Spot[] = [];
    switch (def.ending) {
      case "next":
        break;
      case "bid":
        click = [litSpot("bidButton")];
        break;
      case "card":
        click = [litSpot("handCard")];
        break;
      case "lastTrick":
        click = [litSpot("lastTrickButton")];
        break;
      case "close":
        click = [litSpot("lastTrickClose")];
        break;
      case "continue":
        click = [litSpot("roundContinue")];
        break;
      case "finish":
        click = [litSpot("finalNewGame"), litSpot("finalMainMenu")];
        break;
    }
    return {
      number: index + 1,
      count: this.steps.length,
      title: def.title(this.options.words),
      body: def.body(this.options.words, this.options.how()),
      lit,
      click,
      ending: def.ending,
      wholeScores: def.wholeScores === true,
    };
  }
}
