import type { ServerMessage } from "../net/protocol";
import type { Handling } from "./foreheadNotice";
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
  // While this is true what arrives waits: a notice is up.
  held?(): boolean;
  // Told of each message as it arrives, before it waits, and again of what is waiting when a hold begins. Says what becomes of
  // it behind a hold, and behind the pauses of the replay after one.
  arrived?(message: ServerMessage, receivedAt: number): Handling;
  // The time by which a replay should have drawn everything, or none.
  replayBy?(): number | null;
  // A pause of this many milliseconds, which a message that does not wait cuts short.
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
  // Set on what goes ahead of the rest, also through a hold.
  passes?: boolean;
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
    const handling = this.options.arrived?.(message, waiting.receivedAt) ?? "waits";
    if (message.type === "sync") {
      this.pending.length = 0;
      this.catchingUp = false;
      this.stage.finishMotion();
    } else if (handling === "ends" && held) {
      this.letGo(false);
    } else if (handling === "ends") {
      this.pending.forEach((other) => (other.due = undefined));
    }
    if (handling === "passes" && (held || this.replaying)) {
      this.letPass([waiting]);
    } else {
      this.pending.push(waiting);
    }
    this.squeeze();
    if (message.type === "sync" || handling !== "waits") {
      this.wake?.();
    }
    void this.drain();
  }

  // The hold is over: what waited goes on, in order. In a replay each message waits as long as it arrived after the one before
  // it, and no longer than a second, so that the bids appear one after another as they were made.
  resume(replay: boolean): void {
    this.letGo(replay);
    this.squeeze();
    void this.drain();
  }

  private get replaying(): boolean {
    return this.pending.some((waiting) => waiting.due !== undefined);
  }

  // Puts messages ahead of what waits, behind the ones already there.
  private letPass(messages: Waiting[]): void {
    messages.forEach((waiting) => (waiting.passes = true));
    const behind = this.pending.findIndex((waiting) => waiting.passes !== true);
    this.pending.splice(behind < 0 ? this.pending.length : behind, 0, ...messages);
  }

  private letGo(replay: boolean): void {
    this.catchingUp = false;
    let due = this.options.now();
    this.pending.forEach((waiting, index) => {
      due += index === 0 ? 0 : Math.min(LONGEST_GAP_MS, Math.max(0, waiting.receivedAt - this.pending[index - 1].receivedAt));
      waiting.waited = true;
      waiting.due = replay ? due : undefined;
    });
  }

  // Shortens the pauses that are left, all alike, where the last would end after the time a replay has. The time can become
  // known only during it, when the question arrives.
  private squeeze(): void {
    const by = this.options.replayBy?.() ?? null;
    const now = this.options.now();
    const last = Math.max(now, ...this.pending.map((waiting) => waiting.due ?? now));
    if (by === null || last <= by || last === now) {
      return;
    }
    const part = Math.max(0, by - now) / (last - now);
    for (const waiting of this.pending) {
      if (waiting.due !== undefined) {
        waiting.due = now + Math.max(0, waiting.due - now) * part;
      }
    }
    this.wake?.();
  }

  // What already waited when the hold began is asked about too: it may hold something that ends it again, before it is drawn.
  private holdBegan(): void {
    const passing = this.pending.filter((waiting) => this.options.arrived?.(waiting.message, waiting.receivedAt) === "passes");
    if (this.options.held?.() === true && passing.length > 0) {
      const rest = this.pending.filter((waiting) => !passing.includes(waiting));
      this.pending.splice(0, this.pending.length, ...rest);
      this.letPass(passing);
    }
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
      while (this.pending.length > 0 && (this.options.held?.() !== true || this.pending[0].passes === true)) {
        if (this.pending.filter((waiting) => waiting.waited !== true).length > this.catchUpAt) {
          this.catchingUp = true;
        }
        const head = this.pending[0];
        const wait = head.due === undefined ? 0 : head.due - this.options.now();
        if (wait >= 1 && !this.options.hidden() && !this.catchingUp) {
          // What arrives in the pause may empty the queue, go ahead in it or shorten the pause, so the head is looked at again.
          await this.pause(wait);
          continue;
        }
        const next = this.pending.shift() as Waiting;
        if (this.pending.length === 0) {
          this.catchingUp = false;
        }
        const animate = animates(this.options.pace()) && !this.options.hidden() && !this.catchingUp;
        const held = this.options.held?.() === true;
        const change = this.store.apply(next.message, next.receivedAt);
        this.options.onApply?.(next.message, change);
        if (!held && this.options.held?.() === true) {
          this.holdBegan();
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
