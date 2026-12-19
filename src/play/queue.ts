import type { ServerMessage } from "../net/protocol";
import type { Replay } from "./foreheadNotice";
import { animates, type Pace } from "./motion";
import type { Change, Store } from "./store";

// What the queue draws with. The table implements it.
export interface Stage {
  // Draws the store's model at once, and resolves when the flights and sweeps it started end.
  relayout(change: Change, animate: boolean): Promise<void>;
  // Every flight and sweep lands where it was going.
  finishMotion(): void;
}

export interface QueueOptions {
  pace(): Pace;
  // Whether the page is in a background tab, where nothing is animated.
  hidden(): boolean;
  now(): number;
  // More than this many waiting messages are applied without animation until the queue has caught up.
  catchUpAt?: number;
  // Told of each message as it is applied, before it is drawn.
  onApply?(message: ServerMessage, change: Change): void;
  // Told of a message the table could not draw. By default the error is thrown where the page sees it.
  onError?(error: unknown): void;
  // While this is true nothing is applied and what arrives waits: a notice is up.
  held?(): boolean;
  // Told of each message as it arrives, before it waits, and again of what is waiting when a hold begins. Says whether
  // the message is urgent: an urgent one ends the hold, and everything then goes on at once, in order.
  arrived?(message: ServerMessage, receivedAt: number): boolean;
  // A pause of this many milliseconds, which an urgent message cuts short.
  sleep?(ms: number): Promise<void>;
}

interface Waiting {
  message: ServerMessage;
  receivedAt: number;
  // Set on what waited behind a hold: it is not counted as a backlog to catch up on.
  waited?: boolean;
  // When a message that waited is drawn at the earliest, so that the bids made while the notice was read come one
  // after another.
  due?: number;
}

// The longest gap a message that waited keeps from the one before it.
export const LONGEST_GAP_MS = 1000;

const realSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

// Every server message goes into one queue and is handled in order: a prompt goes live when the queue
// reaches it, and a sync empties it. The snapshot is drawn first and the motion starts from where the
// card came from, as the desktop shows it, and the queue waits for the motion before the next one.
export class PlaybackQueue {
  private readonly pending: Waiting[] = [];
  private draining = false;
  private catchingUp = false;
  private readonly catchUpAt: number;
  // Ends the pause the queue is in, if it is in one.
  private wake: (() => void) | null = null;

  constructor(
    private readonly store: Store,
    private readonly stage: Stage,
    private readonly options: QueueOptions,
  ) {
    this.catchUpAt = options.catchUpAt ?? 4;
  }

  // How many messages are waiting.
  get waiting(): number {
    return this.pending.length;
  }

  push(message: ServerMessage): void {
    // A prompt's countdown starts from when the page received it, not from when it is reached.
    const waiting: Waiting = { message, receivedAt: this.options.now() };
    const held = this.options.held?.() === true;
    const urgent = this.options.arrived?.(message, waiting.receivedAt) === true || message.type === "sync";
    if (message.type === "sync") {
      this.pending.length = 0;
      this.catchingUp = false;
      this.stage.finishMotion();
    } else if (urgent && held) {
      this.letGo(null);
    } else if (urgent) {
      this.pending.forEach((other) => (other.due = undefined));
    }
    if (urgent) {
      this.wake?.();
    }
    this.pending.push(waiting);
    void this.drain();
  }

  // The hold is over, by the player's word: what waited goes on, in order. With a replay, each message waits as long as it
  // arrived after the one before it, and no longer than a second, and all of them are drawn by the time asked, so that the
  // bids appear one after another as they were made.
  resume(replay: Replay | null): void {
    this.letGo(replay);
    void this.drain();
  }

  private letGo(replay: Replay | null): void {
    this.catchingUp = false;
    const now = this.options.now();
    const gaps = this.pending.map((waiting, index) => (index === 0 ? 0 : Math.min(LONGEST_GAP_MS, Math.max(0, waiting.receivedAt - this.pending[index - 1].receivedAt))));
    const total = gaps.reduce((sum, gap) => sum + gap, 0);
    const room = replay === null || replay.by === null ? Infinity : Math.max(0, replay.by - now);
    const squeeze = total > room ? room / total : 1;
    let at = now;
    this.pending.forEach((waiting, index) => {
      at += gaps[index] * squeeze;
      waiting.waited = true;
      waiting.due = replay === null ? undefined : at;
    });
  }

  private async pause(ms: number): Promise<void> {
    const sleep = this.options.sleep ?? realSleep;
    await Promise.race([sleep(ms), new Promise<void>((resolve) => (this.wake = resolve))]);
    this.wake = null;
  }

  private async drain(): Promise<void> {
    if (this.draining) {
      return;
    }
    this.draining = true;
    try {
      while (this.pending.length > 0 && this.options.held?.() !== true) {
        if (this.pending.filter((waiting) => waiting.waited !== true).length > this.catchUpAt) {
          this.catchingUp = true;
        }
        const head = this.pending[0];
        const wait = head.due === undefined ? 0 : head.due - this.options.now();
        if (wait > 0 && !this.options.hidden() && !this.catchingUp) {
          await this.pause(wait);
          // A sync that came in the pause emptied the queue.
          if (this.pending[0] !== head) {
            continue;
          }
        }
        const next = this.pending.shift() as Waiting;
        if (this.pending.length === 0) {
          this.catchingUp = false;
        }
        const animate = animates(this.options.pace()) && !this.options.hidden() && !this.catchingUp;
        const change = this.store.apply(next.message, next.receivedAt);
        this.options.onApply?.(next.message, change);
        if (this.options.held?.() === true) {
          // What already waited when the hold began may hold something urgent, which ends it again before it is drawn.
          this.pending.forEach((waiting) => this.options.arrived?.(waiting.message, waiting.receivedAt));
        }
        try {
          await this.stage.relayout(change, animate);
        } catch (error) {
          // A message the table cannot draw does not stop the ones behind it. It is still reported.
          if (this.options.onError !== undefined) {
            this.options.onError(error);
          } else {
            queueMicrotask(() => {
              throw error;
            });
          }
        }
      }
    } finally {
      this.draining = false;
    }
  }
}
