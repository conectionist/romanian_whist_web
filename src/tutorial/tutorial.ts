import type { Random } from "../lobby/catalogue";
import type { Card, ClientMessage, Gender, ServerMessage } from "../net/protocol";
import type { TableModel } from "../play/model";
import { headingBid, headingPoints, headingRun, headingTaken } from "../table/scoreboard";
import { touched } from "../table/pointer";
import type { TableScene } from "../table/renderer";
import { castOf, wordsOf } from "./cast";
import { Coach, type Step } from "./coach";
import { CoachLayer } from "./coachLayer";
import { Guard, type KeyContext } from "./guard";
import { LessonTable } from "./lessonTable";
import { openHandsOf } from "./openHands";
import type { Ending, How } from "./steps";
import { Targets } from "./targets";

// The lesson as a table, a teacher and a layer, joined to a window: the part of the server it plays, the coach that
// is told what the table has drawn, and what keeps the rest of the window from answering. The live web app and the
// drawing page both use it.

export interface TutorialHost {
  frame: HTMLElement;
  scene: TableScene;
  // The card a seat has on the felt now.
  cardOnTable(seat: number): Card | null;
  // Gives the table messages of the lesson, as the server's would arrive.
  deliver(messages: ServerMessage[]): void;
  // The way out, asked as a person asks for it: the table is left, which ends the lesson.
  leave(): void;
  // Says something to a screen reader.
  say(text: string): void;
  // What a screen reader keeps reaching while the lesson is on, besides the lesson's own layer.
  kept(): HTMLElement[];
  // Whether the web app is covered, by the notice for a window too small for it: the notice's keys and button are its own.
  covered(): boolean;
  // The table as the window has it now: whether it has the menu bar, and whether it is the phone's.
  table(): { bar: boolean; phone: boolean };
  // The lesson is over and its table closed: the host takes up what it set aside.
  ended(): void;
}

// A step as a screen reader hears it: the title, then the text, with a stop after each line that has none of its own.
export function announcementOf(step: Step): string {
  return [step.title, ...step.body.split(/\n+/)].map((line) => (/[.!?:]$/.test(line) ? line : `${line}.`)).join(" ");
}

export class Tutorial {
  private table: LessonTable | null = null;
  private coach: Coach | null = null;
  private readonly layer: CoachLayer;
  private readonly targets: Targets;
  private readonly guard: Guard;
  private running = false;
  // What was hidden from a screen reader, and what it said before.
  private readonly hidden = new Map<HTMLElement, string | null>();
  // What the texts were last worded for, and what notices the window and the table changing.
  private worded: How | null = null;
  private watcher: MutationObserver | null = null;
  private redrawing = false;

  constructor(private readonly host: TutorialHost) {
    this.targets = new Targets(host.frame, { cardOnTable: (seat) => host.cardOnTable(seat) });
    this.layer = new CoachLayer(host.frame, this.targets, { next: () => this.coach?.next(), leave: () => this.coach?.leave() });
    this.guard = new Guard({
      allows: (target) => this.allows(target),
      context: () => this.context(),
      next: () => this.coach?.next(),
      move: (step) => this.move(step),
      covered: () => host.covered(),
    });
  }

  // Whether a lesson is being played.
  get on(): boolean {
    return this.running;
  }

  // The step on show, for what looks at the lesson from outside.
  get step(): Step | null {
    return this.layer.shown;
  }

  get position(): number {
    return this.coach?.position ?? 0;
  }

  // Begins the lesson at its first message.
  start(gender: Gender, random: Random): void {
    if (this.running) {
      return;
    }
    const cast = castOf(gender, random);
    const words = wordsOf(cast, { bid: headingBid(), taken: headingTaken(), points: headingPoints(), run: headingRun() });
    const table = new LessonTable(cast, (messages) => this.deliver(messages));
    const coach = new Coach(
      { words, how: () => this.howNow() },
      {
        shown: (step) => this.shown(step),
        hidden: () => this.dropped(),
        release: () => table.release(),
        finished: () => undefined,
        left: () => this.host.leave(),
      },
    );
    table.attach(coach);
    this.table = table;
    this.coach = coach;
    this.running = true;
    this.host.frame.dataset.lesson = "";
    this.host.scene.holdPanelsOpen(true);
    this.guard.install();
    this.mark();
    this.watch();
    table.start();
  }

  // What the person sends. True when the lesson takes it.
  send(message: ClientMessage): boolean {
    return this.table?.send(message) ?? false;
  }

  // The table has drawn this message.
  drawn(message: ServerMessage): void {
    this.table?.drawn(message);
  }

  // The window was drawn again: the lit parts may have moved, and the table may be another one, which words its step and its
  // icon buttons another way.
  rendered(): void {
    if (!this.running) {
      return;
    }
    this.mark();
    const now = this.howNow(false);
    if (this.worded !== null && (now.touched !== this.worded.touched || now.bar !== this.worded.bar || now.phone !== this.worded.phone)) {
      const step = this.coach?.reword();
      if (step !== null && step !== undefined) {
        this.layer.show(step);
      }
    }
    this.layer.refresh();
  }

  // The table as the lesson shows it: each other seat's cards face up beside its name.
  openCards(model: TableModel): TableModel {
    return this.running ? { ...model, open: openHandsOf(model) } : model;
  }

  // The press on Next.
  next(): void {
    this.coach?.next();
  }

  // A press the lesson asks for that is no message to the server: the step takes it, and `run` does what it does.
  // Without a lesson `run` is done as it is.
  press(ending: Ending, run: () => void): void {
    if (!this.running) {
      run();
      return;
    }
    if (this.coach?.take(ending) === true) {
      run();
    }
  }

  // The Last trick sheet is up.
  sheetShown(): void {
    this.coach?.lastTrickShown();
  }

  private deliver(messages: ServerMessage[]): void {
    const closes = messages.some((message) => message.type === "tableState" && message.state === "closed");
    if (closes) {
      this.finish();
    }
    // The server answers after the press that asked, never in it.
    queueMicrotask(() => {
      this.host.deliver(messages);
      if (closes) {
        this.host.ended();
      }
    });
  }

  private finish(): void {
    this.running = false;
    this.watcher?.disconnect();
    this.watcher = null;
    this.guard.remove();
    this.layer.hide();
    this.unmark();
    delete this.host.frame.dataset.lesson;
    this.host.scene.holdAllColumns(false);
    this.host.scene.holdPanelsOpen(false);
    this.table = null;
    this.coach = null;
  }

  private shown(step: Step): void {
    this.host.scene.holdAllColumns(step.wholeScores);
    this.layer.show(step);
    this.mark();
    this.host.say(announcementOf(step));
    // The keyboard starts on Next where there is one, and else on the bubble, from which Tab reaches the asked control.
    const start = this.layer.next ?? this.layer.bubbleElement;
    start.focus({ preventScroll: true });
  }

  private dropped(): void {
    this.host.scene.holdAllColumns(false);
    this.layer.hide();
    this.mark();
  }

  // What the texts are worded for now. `keep` says the answer is what the step being built is worded for.
  private howNow(keep = true): How {
    const how = { touched: touched(), ...this.host.table() };
    if (keep) {
      this.worded = how;
    }
    return how;
  }

  // The table changes without a message of the lesson: a window turned or resized, Full screen entered, a hint or the Bigger
  // table panel put up or away. What the layer draws itself does not count, or it would never rest, and neither does a value
  // written again as it was, as the game's clock does to the name panels four times a second.
  private watch(): void {
    const changed = (record: MutationRecord): boolean => {
      if (record.type === "attributes") {
        return record.oldValue !== (record.target as Element).getAttribute(record.attributeName ?? "");
      }
      return record.type === "childList" || record.oldValue !== record.target.textContent;
    };
    this.watcher = new MutationObserver((records) => {
      if (this.redrawing || records.every((record) => this.layer.element.contains(record.target) || !changed(record))) {
        return;
      }
      this.redrawing = true;
      requestAnimationFrame(() => {
        this.redrawing = false;
        this.rendered();
      });
    });
    this.watcher.observe(this.host.frame, { subtree: true, childList: true, attributes: true, attributeOldValue: true, characterData: true, characterDataOldValue: true });
  }

  // The elements the step asks to be pressed.
  private asked(): HTMLElement[] {
    const step = this.layer.shown;
    return step === null ? [] : this.targets.askedOf(step);
  }

  private allows(target: EventTarget | null): boolean {
    if (!(target instanceof Node)) {
      return false;
    }
    return this.layer.holds(target) || this.asked().some((node) => node.contains(target)) || this.targets.kept().some((node) => node.contains(target));
  }

  private context(): KeyContext {
    const step = this.layer.shown;
    const asked = this.asked();
    const active = document.activeElement;
    let askedDigit: string | null = null;
    if (step !== null && step.ending === "bid") {
      askedDigit = String(step.click[0].index);
    } else if (step !== null && step.ending === "card" && asked[0] !== undefined) {
      askedDigit = String(Number(asked[0].dataset.slot) + 1);
    }
    return {
      nextShown: step !== null && step.ending === "next",
      askedDigit,
      onLeave: active === this.layer.leave,
      onAsked: active !== null && asked.some((node) => node.contains(active)),
      onFold: this.layer.isFold(active),
      onKept: active !== null && this.targets.kept().some((node) => node.contains(active)),
    };
  }

  // Tab and Shift+Tab stay among the asked control, the buttons the lesson keeps usable and the bubble's buttons.
  private move(step: 1 | -1): void {
    const stops = [...this.asked(), ...this.targets.keptButtons(), ...this.layer.buttons];
    const at = stops.findIndex((stop) => stop === document.activeElement || stop.contains(document.activeElement));
    const to = at < 0 ? (step === 1 ? 0 : stops.length - 1) : (at + step + stops.length) % stops.length;
    stops[to].focus({ preventScroll: true });
  }

  // Everything but the lesson's layer, the live region and the control asked for is out of a screen reader's reach.
  private mark(): void {
    const keep = [this.layer.element, ...this.host.kept(), ...this.asked(), ...this.targets.kept()];
    const wanted = new Set<HTMLElement>();
    const visit = (parent: HTMLElement): void => {
      for (const child of Array.from(parent.children)) {
        if (!(child instanceof HTMLElement) || keep.includes(child)) {
          continue;
        }
        if (keep.some((kept) => child.contains(kept))) {
          visit(child);
        } else {
          wanted.add(child);
        }
      }
    };
    visit(this.host.frame);
    for (const [node, before] of this.hidden) {
      if (!wanted.has(node)) {
        this.restore(node, before);
        this.hidden.delete(node);
      }
    }
    for (const node of wanted) {
      if (!this.hidden.has(node)) {
        this.hidden.set(node, node.getAttribute("aria-hidden"));
        node.setAttribute("aria-hidden", "true");
      }
    }
  }

  private unmark(): void {
    for (const [node, before] of this.hidden) {
      this.restore(node, before);
    }
    this.hidden.clear();
  }

  private restore(node: HTMLElement, before: string | null): void {
    if (before === null) {
      node.removeAttribute("aria-hidden");
    } else {
      node.setAttribute("aria-hidden", before);
    }
  }
}
