import { decode } from "../../../src/net/decode";
import type { ClientMessage, PlayPrompt, ServerMessage } from "../../../src/net/protocol";
import { Store, type StoreState } from "../../../src/play/store";
import { Coach, type Step } from "../../../src/tutorial/coach";
import { HUMAN_SEAT, humanBid, humanPlays } from "../../../src/tutorial/lesson";
import { LessonTable } from "../../../src/tutorial/lessonTable";
import type { Cast } from "../../../src/tutorial/messages";
import type { How, Words } from "../../../src/tutorial/steps";

export const CAST: Cast = [
  { name: "John", gender: "male", avatar: "man-white-hair-hat" },
  { name: "Carol", gender: "female", avatar: "woman-long-brown-hair" },
  { name: "You", gender: "female", avatar: "woman-long-red-hair" },
  { name: "Bob", gender: "male", avatar: "man-black-hair-beard" },
];

export const WORDS: Words = { seat0: "John", seat1: "Carol", seat3: "Bob", bid: "B", taken: "T", points: "Pts", run: "Run" };

// What the lesson did while it was walked to its end, each press being the right one.
export interface Walk {
  steps: Step[];
  // The store as each step was shown.
  states: StoreState[];
  messages: ServerMessage[];
  // How many messages had been drawn when each step was shown.
  drawnAt: number[];
  finished: boolean;
  released: number;
  store: Store;
}

export interface Rig {
  store: Store;
  coach: Coach;
  table: LessonTable;
  messages: ServerMessage[];
  shown: Step[];
  // The store, and how many messages had been drawn, as each step was shown.
  states: StoreState[];
  drawnAt: number[];
  events: { released: number; hidden: number; finished: number; left: number };
  // Draws what the lesson handed over, as the queue would: each message is decoded, applied, and told to the table.
  settle(): void;
}

export function rig(touched = false, how: () => How = () => ({ touched, bar: true, phone: false })): Rig {
  const store = new Store();
  const messages: ServerMessage[] = [];
  const shown: Step[] = [];
  const states: StoreState[] = [];
  const drawnAt: number[] = [];
  const events = { released: 0, hidden: 0, finished: 0, left: 0 };
  const waiting: ServerMessage[] = [];
  const table = new LessonTable(CAST, (group) => waiting.push(...group));
  const coach = new Coach(
    { words: WORDS, how },
    {
      shown: (step) => {
        shown.push(step);
        states.push(store.state);
        drawnAt.push(messages.length);
      },
      hidden: () => (events.hidden += 1),
      release: () => {
        events.released += 1;
        table.release();
      },
      finished: () => (events.finished += 1),
      left: () => {
        events.left += 1;
        table.end();
      },
    },
  );
  table.attach(coach);
  const settle = () => {
    while (waiting.length > 0) {
      const message = waiting.shift() as ServerMessage;
      // The server's messages are read by the web app's own decoder: the lesson's must be readable by it.
      expectSame(decode(JSON.stringify(message)), message);
      store.apply(message, 0);
      messages.push(message);
      table.drawn(message);
    }
  };
  return { store, coach, table, messages, shown, states, drawnAt, events, settle };
}

// The same text for the same fields, in whatever order they were written.
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, each: unknown) =>
    each !== null && typeof each === "object" && !Array.isArray(each)
      ? Object.fromEntries(Object.entries(each as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
      : each,
  );
}

function expectSame(decoded: ServerMessage, message: ServerMessage): void {
  if (canonical(decoded) !== canonical(message)) {
    throw new Error(`The decoder changed a message: ${canonical(message)} became ${canonical(decoded)}`);
  }
}

// The answer for the step that asks for one, from what the store holds.
export function answerFor(step: Step, store: Store): ClientMessage | null {
  const prompt = store.state.prompt?.body;
  switch (step.ending) {
    case "bid":
      return prompt?.kind === "bet" ? { type: "bet", prompt: prompt.id, value: humanBid() } : null;
    case "card": {
      const wanted = humanPlays()[(store.state.snapshot?.round.trick ?? 1) - 1];
      const hand = (prompt as PlayPrompt | undefined)?.hand ?? [];
      return prompt?.kind === "play" ? { type: "play", prompt: prompt.id, index: hand.indexOf(wanted) } : null;
    }
    case "continue":
      return { type: "continue", round: 0 };
    default:
      return null;
  }
}

// Plays the lesson to its end with the right press at each step. `before` is told of each step before it is pressed.
export function walkTheLesson(before: (step: Step, rigged: Rig) => void = () => undefined): Walk {
  const rigged = rig();
  const { coach, table, store, shown } = rigged;
  table.start();
  rigged.settle();

  for (let guard = 0; guard < 200 && !coach.isOver; guard++) {
    const step = coach.current;
    if (step === null) {
      throw new Error(`The lesson stopped after step ${shown.length} with nothing to show`);
    }
    before(step, rigged);
    press(rigged, step);
    rigged.settle();
  }
  return { steps: shown, states: rigged.states, messages: rigged.messages, drawnAt: rigged.drawnAt, finished: rigged.events.finished > 0, released: rigged.events.released, store };
}

// The right press for the step on show.
export function press(rigged: Rig, step: Step): void {
  const { coach, table, store } = rigged;
  switch (step.ending) {
    case "next":
      coach.next();
      break;
    case "bid":
    case "card":
    case "continue": {
      const answer = answerFor(step, store);
      if (answer === null || !table.send(answer)) {
        throw new Error(`Step ${step.number} refused its own answer`);
      }
      break;
    }
    case "lastTrick":
      if (!coach.take("lastTrick")) {
        throw new Error("Step 23 refused Last trick");
      }
      // The sheet opens with the press.
      coach.lastTrickShown();
      break;
    case "close":
    case "finish":
      if (!coach.take(step.ending)) {
        throw new Error(`Step ${step.number} refused its press`);
      }
      break;
  }
}

export { HUMAN_SEAT };
