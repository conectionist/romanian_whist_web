import { afterEach, describe, expect, it, vi } from "vitest";
import type { ClientMessage } from "../../src/net/protocol";
import { setLanguage } from "../../src/i18n/language";
import { Coach, type Step } from "../../src/tutorial/coach";
import { STEPS, type Ending, type Part } from "../../src/tutorial/steps";
import { announcementOf } from "../../src/tutorial/tutorial";
import { CAST, WORDS, rig, walkTheLesson, type Rig } from "./support/lessonWalk";

afterEach(() => {
  setLanguage("en");
  vi.useRealTimers();
});

// A press that is wrong at the step on show, none of which may do anything.
function wrongPresses(step: Step, rigged: Rig): void {
  const { coach, table, store } = rigged;
  const before = { number: coach.current?.number, messages: rigged.messages.length, released: rigged.events.released, shown: rigged.shown.length };
  if (step.ending !== "next") {
    coach.next();
  }
  for (const press of ["lastTrick", "close", "continue", "finish"] as Ending[]) {
    if (press !== step.ending) {
      expect(coach.take(press)).toBe(false);
    }
  }
  for (const bet of [0, 1, 2, 3]) {
    if (step.ending !== "bid" || step.click[0].index !== bet) {
      expect(coach.takeBid(bet)).toBe(false);
    }
  }
  for (const card of ["QC", "JC", "TC", "AC", "7S"]) {
    if (step.ending !== "card" || step.click[0].card !== card) {
      expect(coach.takeCard(card)).toBe(false);
    }
  }
  // What the table is sent: the prompt that is open, or none.
  const prompt = store.state.prompt?.body;
  const sent: ClientMessage[] = [];
  for (const id of [1, 2, 3, 4, 5]) {
    for (const value of [0, 1, 2, 3]) {
      sent.push({ type: "bet", prompt: id, value });
    }
    for (const index of [0, 1, 2]) {
      sent.push({ type: "play", prompt: id, index });
    }
  }
  sent.push({ type: "continue", round: 0 }, { type: "continue", round: 1 }, { type: "startGame" }, { type: "back" });
  for (const message of sent) {
    const right =
      (step.ending === "bid" && message.type === "bet" && prompt?.kind === "bet" && message.prompt === prompt.id && message.value === 0) ||
      (step.ending === "card" && message.type === "play" && prompt?.kind === "play" && message.prompt === prompt.id && prompt.hand?.[message.index] === step.click[0].card) ||
      (step.ending === "continue" && message.type === "continue" && message.round === 0);
    if (!right) {
      expect(table.send(message), `${step.number}: ${JSON.stringify(message)}`).toBe(false);
    }
  }
  expect(coach.current?.number).toBe(before.number);
  expect(rigged.messages.length).toBe(before.messages);
  expect(rigged.events.released).toBe(before.released);
  expect(rigged.shown.length).toBe(before.shown);
}

describe("the steps", () => {
  it("are 45, and each ends as the storyboard says", () => {
    expect(STEPS).toHaveLength(45);
    const asks: Record<number, Ending> = { 12: "bid", 19: "card", 23: "lastTrick", 24: "close", 27: "card", 34: "card", 40: "continue", 45: "finish" };
    STEPS.forEach((step, index) => {
      expect(step.ending, `step ${index + 1}`).toBe(asks[index + 1] ?? "next");
      expect(step.title(WORDS), `step ${index + 1}`).not.toBe("");
      expect(step.body(WORDS, false), `step ${index + 1}`).not.toBe("");
    });
  });

  it("call the game Romanian Whist, and never the bare Whist", () => {
    for (const step of STEPS) {
      for (const text of [step.title(WORDS), step.body(WORDS, false), step.body(WORDS, true)]) {
        expect(text.match(/Whist/g)?.length ?? 0).toBe(text.match(/Romanian Whist/g)?.length ?? 0);
      }
    }
  });

  it("leave no placeholder in a text, in either language and for either way of pressing", () => {
    for (const language of ["en", "ro"] as const) {
      setLanguage(language);
      for (const step of STEPS) {
        for (const text of [step.title(WORDS), step.body(WORDS, false), step.body(WORDS, true)]) {
          expect(text, `${language}: ${text}`).not.toMatch(/%[1-9n]/);
        }
      }
    }
  });

  it("break a body into paragraphs where a press is asked for, and in the step on Forehead and Hidden", () => {
    const breaks: Record<number, number> = { 4: 3, 12: 1, 19: 2, 20: 1, 23: 1, 24: 1, 27: 1, 34: 1, 40: 1, 45: 1 };
    STEPS.forEach((step, index) => {
      expect(step.body(WORDS, false).split("\n\n").length - 1, `step ${index + 1}`).toBe(breaks[index + 1] ?? 0);
    });
    const forehead = STEPS[3].body(WORDS, false);
    expect(forehead.split("\n").length - 1).toBe(8);
    expect(forehead).toContain("\n\nForehead\nNormally, ");
    expect(forehead).toContain("\n\nHidden\nIn a Hidden round ");
  });

  it("say tap where a touch screen says it, and leave the keys out of the three steps that name them", () => {
    const tapped = [1, 12, 19, 23, 24, 27, 40];
    STEPS.forEach((step, index) => {
      const click = step.body(WORDS, false);
      const tap = step.body(WORDS, true);
      if (tapped.includes(index + 1)) {
        expect(tap, `step ${index + 1}`).not.toBe(click);
        expect(tap).not.toMatch(/[Cc]lick/);
        expect(tap).toMatch(/[Tt]ap/);
      } else {
        expect(tap, `step ${index + 1}`).toBe(click);
      }
    });
    for (const number of [12, 19, 27]) {
      expect(STEPS[number - 1].body(WORDS, true)).not.toMatch(/\bpress\b|\bkeys?\b/);
      expect(STEPS[number - 1].body(WORDS, false)).toMatch(/\bpress\b/);
    }
    expect(STEPS[11].body(WORDS, true)).toMatch(/\n\nTap the 0\.$/);
    expect(STEPS[18].body(WORDS, true)).toContain("Play the Queen: tap it, then tap it again.\n\nIn a real game, a card you may not play is dimmed, and the panel on the left says why.");
    expect(STEPS[26].body(WORDS, true)).toMatch(/\n\nPlay the Jack of clubs: tap it, then tap it again\.$/);
    // In Romanian a touch screen says "apasă" as a mouse does, with no key.
    setLanguage("ro");
    expect(STEPS[11].body(WORDS, true)).toMatch(/\n\nApasă pe 0\.$/);
    expect(STEPS[18].body(WORDS, true)).toContain("Pune dama: apasă pe ea, apoi încă o dată.\n\nÎntr-un joc adevărat");
    expect(STEPS[26].body(WORDS, true)).toMatch(/\n\nPune valetul de treflă: apasă pe el, apoi încă o dată\.$/);
  });

  it("word the menu step for the menu bar", () => {
    expect(STEPS[43].body(WORDS, false)).toMatch(/^In the bar at the top you can open Settings/);
    expect(STEPS[43].body(WORDS, false)).toMatch(/Exit \(or the Esc key\) pauses the game\.$/);
    setLanguage("ro");
    expect(STEPS[43].body(WORDS, false)).toMatch(/^În bara de sus poți deschide „Setări”/);
  });

  it("ring all a step lights, unless the step names a ring or asks for a press", () => {
    STEPS.forEach((step, index) => {
      if (step.ending !== "next") {
        return;
      }
      const names = [5, 18, 26, 28, 41].includes(index + 1);
      const named: Part[] = ["openCard", "cardsDealt", "runColumn"];
      for (const lit of step.lit) {
        expect(lit.ring, `step ${index + 1}: ${lit.part}`).toBe(!names || named.includes(lit.part));
      }
    });
    expect(STEPS[19].lit.map((lit) => lit.part)).toEqual(["playerCard", "openCard", "openCard", "tableCard"]);
  });
});

describe("the coach", () => {
  it("walks the whole lesson, one press at a time, and every wrong press on the way does nothing", () => {
    const walk = walkTheLesson(wrongPresses);
    expect(walk.steps.map((step) => step.number)).toEqual(Array.from({ length: 45 }, (_, index) => index + 1));
    expect(walk.finished).toBe(true);
    // Every message of the lesson was drawn, and the last one is the finished table.
    expect(walk.messages.at(-1)?.type).toBe("tableState");
  });

  it("starts each step on the event the storyboard says, and with the table in the state the step talks about", () => {
    const walk = walkTheLesson();
    const at = (number: number) => walk.states[number - 1];
    const event = (number: number) => {
      const last = walk.messages[walk.drawnAt[number - 1] - 1];
      return last.type === "game" ? last.event : last.type;
    };
    expect(event(1)).toMatchObject({ kind: "gameStarted" });
    expect(event(6)).toMatchObject({ kind: "roundStarted" });
    expect(event(10)).toMatchObject({ kind: "betPlaced", seat: 0, bet: 2 });
    expect(event(11)).toMatchObject({ kind: "betPlaced", seat: 1, bet: 0 });
    expect(at(12).prompt?.body.kind).toBe("bet");
    expect(event(13)).toMatchObject({ kind: "betRequested", seat: 3 });
    expect(event(14)).toMatchObject({ kind: "betPlaced", seat: 3, bet: 2 });
    expect(event(15)).toMatchObject({ kind: "trickStarted", leader: 0, trick: 1 });
    expect(event(16)).toMatchObject({ kind: "cardPlayed", seat: 0, card: "AC" });
    expect(event(18)).toMatchObject({ kind: "cardRequested", seat: 1 });
    expect(at(19).prompt?.body.kind).toBe("play");
    expect(at(19).snapshot?.round.trick).toBe(1);
    expect(event(20)).toMatchObject({ kind: "cardRequested", seat: 3 });
    expect(event(21)).toMatchObject({ kind: "trickWon", seat: 0, trick: 1 });
    expect(event(23)).toMatchObject({ kind: "trickStarted", leader: 0, trick: 2 });
    expect(at(24).lastTrick?.cards).toHaveLength(4);
    expect(event(25)).toMatchObject({ kind: "cardPlayed", seat: 0, card: "AS" });
    expect(at(27).snapshot?.round.trick).toBe(2);
    expect(event(29)).toMatchObject({ kind: "trickWon", seat: 3, trick: 2 });
    expect(event(30)).toMatchObject({ kind: "trickStarted", leader: 3, trick: 3 });
    expect(event(31)).toMatchObject({ kind: "cardPlayed", seat: 3, card: "8D" });
    expect(at(34).snapshot?.round.trick).toBe(3);
    expect(event(35)).toMatchObject({ kind: "trickWon", seat: 1, trick: 3 });
    // The round's results are held, on show, when step 36 speaks of them: the hold follows the scoring at once.
    expect(event(36)).toBe("held");
    const scored = walk.messages[walk.drawnAt[35] - 2];
    expect(scored.type === "game" && scored.event.kind).toBe("roundScored");
    expect(at(36).held?.round).toBe(0);
    expect(at(40).held).not.toBeNull();
    expect(event(41)).toMatchObject({ kind: "roundComplete" });
    expect(at(41).held).toBeNull();
    expect(at(41).snapshot?.seats.map((seat) => seat.total)).toEqual([-1, -1, 5, -1]);
    expect(event(42)).toBe("tableState");
    const over = walk.messages[walk.drawnAt[41] - 2];
    expect(over.type === "game" && over.event.kind).toBe("gameOver");
    expect(at(42).result?.winners.map((winner) => winner.seat)).toEqual([2]);
  });

  it("fills in the names of the players, and the headings of the score table, where a text says", () => {
    const walk = walkTheLesson();
    expect(walk.steps[1].body).toContain("John at the top, Carol on the right, Bob on the left, and you at the bottom");
    expect(walk.steps[9].title).toBe("John bids 2");
    expect(walk.steps[21].body).toContain("(B), tricks won (T), points (Pts) and run (Run)");
    expect(walk.steps[12].body).toContain("Here Bob bids last. John bid 2. Carol bid 0, and you bid 0.");
    expect(walk.steps[30].title).toBe("Bob leads the 8 of diamonds");
    expect(walk.steps[30].body).toBe("The suit of this trick is diamonds. John is next.");
  });

  it("names the card each step asks for, and rings the opponents' cards the steps talk about", () => {
    const walk = walkTheLesson();
    expect(walk.steps[11].click[0]).toMatchObject({ part: "bidButton", index: 0 });
    expect(walk.steps[18].click[0]).toMatchObject({ part: "handCard", card: "QC" });
    expect(walk.steps[26].click[0]).toMatchObject({ part: "handCard", card: "JC" });
    expect(walk.steps[33].click[0]).toMatchObject({ part: "handCard", card: "TC" });
    expect(walk.steps[22].click[0].part).toBe("lastTrickButton");
    expect(walk.steps[23].click[0].part).toBe("lastTrickClose");
    expect(walk.steps[39].click[0].part).toBe("roundContinue");
    expect(walk.steps[44].click.map((spot) => spot.part)).toEqual(["finalNewGame", "finalMainMenu"]);
    const ringedOpen = (number: number, seat: number, card: string) =>
      walk.steps[number - 1].lit.some((lit) => lit.part === "openCard" && lit.seat === seat && lit.card === card && lit.ring);
    expect(ringedOpen(18, 1, "KC")).toBe(true);
    expect(ringedOpen(26, 1, "9S")).toBe(true);
    expect(ringedOpen(28, 3, "JH")).toBe(true);
    // Step 20 lights the two cards Bob holds and names no ring, so everything it lights is ringed.
    expect(walk.steps[19].lit.filter((lit) => lit.part === "openCard").map((lit) => [lit.card, lit.ring])).toEqual([
      ["9C", true],
      ["JH", true],
    ]);
  });

  it("holds the game at each event until the step that talks about it has ended, and does nothing by itself", () => {
    vi.useFakeTimers();
    const rigged = rig();
    rigged.table.start();
    rigged.settle();
    expect(rigged.coach.current?.number).toBe(1);
    expect(rigged.events.released).toBe(0);
    const drawn = rigged.messages.length;
    vi.advanceTimersByTime(10 * 60 * 1000);
    rigged.settle();
    expect(rigged.messages.length).toBe(drawn);
    expect(rigged.coach.current?.number).toBe(1);
    expect(rigged.events.released).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    // Next ends step 1, and the steps that follow it by themselves wait for a press each.
    for (let number = 2; number <= 5; number++) {
      rigged.coach.next();
      expect(rigged.coach.current?.number).toBe(number);
      expect(rigged.messages.length).toBe(drawn);
    }
    // Step 6 waits for the deal: the game goes on when step 5 ends.
    rigged.coach.next();
    rigged.settle();
    expect(rigged.coach.current?.number).toBe(6);
    expect(rigged.store.state.snapshot?.phase).toBe("betting");
  });

  it("does nothing after it was left, and says so once", () => {
    const rigged = rig();
    rigged.table.start();
    rigged.settle();
    rigged.coach.leave();
    expect(rigged.events.left).toBe(1);
    expect(rigged.coach.isOver).toBe(true);
    expect(rigged.coach.current).toBeNull();
    rigged.coach.next();
    rigged.coach.leave();
    expect(rigged.events.left).toBe(1);
    expect(rigged.coach.current).toBeNull();
    // The table is closed, as the server closes one that is left, and plays no more.
    rigged.settle();
    expect(rigged.store.state.table).toBeNull();
    expect(rigged.store.state.snapshot).toBeNull();
  });

  it("is built from any list of steps, so a short one can be walked", () => {
    const shown: number[] = [];
    const coach = new Coach(
      { words: WORDS, touched: () => false },
      { shown: (step) => shown.push(step.number), hidden: () => undefined, release: () => undefined, finished: () => undefined, left: () => undefined },
      STEPS.slice(0, 2),
    );
    coach.gameStep({ kind: "gameStarted", seat: -1, trick: 0 });
    coach.next();
    coach.next();
    expect(shown).toEqual([1, 2]);
    expect(coach.isOver).toBe(true);
    expect(CAST).toHaveLength(4);
  });
});

describe("what a screen reader hears of a step", () => {
  const step = (title: string, body: string): Step => ({ number: 1, count: 1, title, body, lit: [], click: [], ending: "next" });

  it("is the title and the text, each line a sentence of its own", () => {
    expect(announcementOf(step("Welcome!", "One.\n\nTwo."))).toBe("Welcome! One. Two.");
    expect(announcementOf(step("The deal", "First.\n\nForehead\nYou see every other card."))).toBe("The deal. First. Forehead. You see every other card.");
  });
});
