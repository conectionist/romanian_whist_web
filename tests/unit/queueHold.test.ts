import { describe, expect, it } from "vitest";
import type { ServerMessage } from "../../src/net/protocol";
import { ForeheadNotice } from "../../src/play/foreheadNotice";
import type { Pace } from "../../src/play/motion";
import { LONGEST_GAP_MS, PlaybackQueue, type Stage } from "../../src/play/queue";
import { Store } from "../../src/play/store";
import { betPlaced, betRequested, closed, normalRound, opening, prompt, roundStarted, sync, tableState } from "./support/foreheadMessages";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

// A stage that draws at once, and writes down whether each message was animated and whether the notice was up over it.
class Drawn implements Stage {
  animated: boolean[] = [];
  withNotice: boolean[] = [];

  constructor(private readonly notice: ForeheadNotice) {}

  relayout(_change: unknown, animate: boolean): Promise<void> {
    this.animated.push(animate);
    this.withNotice.push(this.notice.isUp);
    return Promise.resolve();
  }

  finishMotion(): void {}
}

interface Sleep {
  ms: number;
  end(): void;
}

// The queue as the web app builds it round the Forehead notice, with a clock and a sleep a test moves by hand.
function setup(options: { pace?: Pace; hidden?: boolean } = {}) {
  const store = new Store();
  const notice = new ForeheadNotice();
  const stage = new Drawn(notice);
  const clock = { now: 0 };
  const sleeps: Sleep[] = [];
  const applied: string[] = [];
  const name = (message: ServerMessage): string => {
    if (message.type === "game") {
      return message.event.kind === "betPlaced" || message.event.kind === "betRequested" ? `${message.event.kind}${message.event.seat}` : message.event.kind;
    }
    return message.type === "prompt" || message.type === "promptClosed" ? `${message.type}${message.id}` : message.type;
  };
  const queue = new PlaybackQueue(store, stage, {
    pace: () => options.pace ?? "normal",
    hidden: () => options.hidden ?? false,
    now: () => clock.now,
    held: () => notice.isUp,
    arrived: (message, at) => notice.arrived(message, at),
    replayBy: () => notice.closesAt(),
    onApply: (message) => {
      applied.push(name(message));
      notice.applied(message, store.state, clock.now);
    },
    sleep: (ms) => new Promise<void>((resolve) => sleeps.push({ ms, end: resolve })),
  });
  // Lets the queue run on, then ends the sleep it is in, as the clock reaches its end.
  const wait = async (): Promise<number | null> => {
    await tick();
    const next = sleeps.shift();
    if (next === undefined) {
      return null;
    }
    clock.now += next.ms;
    next.end();
    await tick();
    return next.ms;
  };
  return { store, stage, notice, clock, sleeps, applied, queue, wait };
}

// A Forehead round that has begun at 1000 ms, with the notice up, and what the table says while it is read: a computer's
// bid at 2000 ms, the next question 300 ms later and the prompt 2700 ms after that.
function reading(options?: Parameters<typeof setup>[0]) {
  const run = setup(options);
  run.clock.now = 1000;
  run.queue.push(roundStarted());
  return run;
}

async function send(run: ReturnType<typeof setup>, at: number, message: ServerMessage): Promise<void> {
  run.clock.now = at;
  run.queue.push(message);
  await tick();
}

// The player closes the notice at this time, and the queue replays what waited, or lets it all go at once.
function close(run: ReturnType<typeof setup>, at: number, replay = true): void {
  run.clock.now = at;
  expect(run.notice.press(at)).toBe(true);
  run.queue.resume(replay);
}

describe("the playback queue behind the Forehead notice", () => {
  it("applies a round's messages at once, with no notice and no pause, when the round is not a Forehead round", async () => {
    const run = setup();
    run.queue.push(normalRound());
    run.queue.push(betRequested(1));
    run.queue.push(betPlaced(1));
    run.queue.push(betRequested(0));
    await tick();
    expect(run.applied).toEqual(["roundStarted", "betRequested1", "betPlaced1", "betRequested0"]);
    expect(run.sleeps).toEqual([]);
    expect(run.notice.isUp).toBe(false);
  });

  it("holds what arrives while the notice is up", async () => {
    const run = reading();
    expect(run.notice.isUp).toBe(true);
    await send(run, 2000, betRequested(1));
    await send(run, 2000, betPlaced(1));
    await send(run, 2300, betRequested(2));
    await send(run, 5000, prompt(5, null));
    expect(run.applied).toEqual(["roundStarted"]);
    expect(run.queue.waiting).toBe(4);
    expect(run.notice.isUp).toBe(true);
  });

  it("lets it go in order when the notice is closed, a gap after a gap, none longer than a second", async () => {
    const run = reading();
    await send(run, 2000, betRequested(1));
    await send(run, 2400, betPlaced(1));
    await send(run, 5400, prompt(5, null));
    expect(run.queue.waiting).toBe(3);

    close(run, 10_000);
    await tick();
    // The first goes at once, the second 400 ms later as it came, and the third a second later, not 3 seconds.
    expect(run.applied).toEqual(["roundStarted", "betRequested1"]);
    expect(await run.wait()).toBe(400);
    expect(run.applied).toEqual(["roundStarted", "betRequested1", "betPlaced1"]);
    expect(await run.wait()).toBe(LONGEST_GAP_MS);
    expect(run.applied).toEqual(["roundStarted", "betRequested1", "betPlaced1", "prompt5"]);
    expect(await run.wait()).toBeNull();
  });

  it("squeezes the gaps so that the last message is drawn by the time asked for", async () => {
    const run = reading();
    await send(run, 2000, betRequested(1));
    await send(run, 3000, betPlaced(1));
    await send(run, 4000, prompt(5, 14_000));
    // The gaps are 1000 and 1000, and half of the time to bid is gone in 1000 ms: each shrinks to half.
    close(run, 10_000);
    await tick();
    expect(await run.wait()).toBe(500);
    expect(await run.wait()).toBe(500);
    expect(run.applied).toEqual(["roundStarted", "betRequested1", "betPlaced1", "prompt5"]);
    expect(run.clock.now).toBe(11_000);
  });

  it("does not stretch gaps that already fit", async () => {
    const run = reading();
    await send(run, 2000, betRequested(1));
    await send(run, 2200, betPlaced(1));
    await send(run, 2600, prompt(5, 60_000));
    close(run, 10_000);
    await tick();
    expect(await run.wait()).toBe(200);
    expect(await run.wait()).toBe(400);
  });

  it("draws everything at once when no time is left", async () => {
    const run = reading();
    await send(run, 2000, betRequested(1));
    await send(run, 3000, betPlaced(1));
    await send(run, 4000, prompt(5, 10_000));
    // Half of the time was gone at 9000.
    close(run, 10_000);
    await tick();
    expect(run.sleeps).toEqual([]);
    expect(run.applied).toEqual(["roundStarted", "betRequested1", "betPlaced1", "prompt5"]);
  });

  it("draws everything at once when the time to read ran out, with no replay", async () => {
    const run = reading();
    await send(run, 2000, betRequested(1));
    await send(run, 3000, betPlaced(1));
    close(run, 10_000, false);
    await tick();
    expect(run.sleeps).toEqual([]);
    expect(run.applied).toEqual(["roundStarted", "betRequested1", "betPlaced1"]);
  });

  it("replays with no pauses in a tab in the background", async () => {
    const run = reading({ hidden: true });
    await send(run, 2000, betRequested(1));
    await send(run, 3000, betPlaced(1));
    close(run, 10_000);
    await tick();
    expect(run.sleeps).toEqual([]);
    expect(run.applied).toEqual(["roundStarted", "betRequested1", "betPlaced1"]);
  });

  it("keeps the pauses at Off, which turns the motion off and not the order the bids are read in", async () => {
    const run = reading({ pace: "off" });
    await send(run, 2000, betRequested(1));
    await send(run, 3000, betPlaced(1));
    close(run, 10_000);
    await tick();
    expect(await run.wait()).toBe(1000);
    expect(run.applied).toEqual(["roundStarted", "betRequested1", "betPlaced1"]);
    expect(run.stage.animated).toEqual([false, false, false]);
  });

  it("does not count what waited as a backlog to catch up on", async () => {
    const run = reading();
    await send(run, 2000, betRequested(1));
    await send(run, 2000, betPlaced(1));
    await send(run, 2000, betRequested(2));
    await send(run, 2000, betPlaced(2));
    await send(run, 2000, betRequested(3));
    await send(run, 2000, prompt(5, null));
    close(run, 10_000);
    await tick();
    while ((await run.wait()) !== null) {
      // Each bid is drawn, with its pause, after the one before.
    }
    expect(run.applied).toHaveLength(7);
    // Six waiting messages are above the 4 that start catching up, yet all of them are animated.
    expect(run.stage.animated).toEqual([true, true, true, true, true, true, true]);
  });

  it("does not count what waited as a backlog either when a message that cannot wait lets it go", async () => {
    const run = reading();
    for (const message of [betRequested(1), betPlaced(1), betRequested(2), betPlaced(2), betRequested(3)]) {
      await send(run, 2000, message);
    }
    await send(run, 3000, closed(9));
    expect(run.applied).toHaveLength(7);
    expect(run.stage.animated).toEqual([true, true, true, true, true, true, true]);
  });

  it("draws a message that arrives during the replay after the ones waiting", async () => {
    const run = reading();
    await send(run, 2000, betRequested(1));
    await send(run, 2500, betPlaced(1));
    close(run, 10_000);
    await tick();
    expect(run.applied).toEqual(["roundStarted", "betRequested1"]);
    await send(run, 10_100, betRequested(2));
    expect(run.applied).toEqual(["roundStarted", "betRequested1"]);
    expect(await run.wait()).toBe(500);
    expect(run.applied).toEqual(["roundStarted", "betRequested1", "betPlaced1", "betRequested2"]);
  });

  it("drops the pauses that are left when a message that cannot wait arrives during the replay", async () => {
    const run = reading();
    await send(run, 2000, betRequested(1));
    await send(run, 3000, betPlaced(1));
    await send(run, 4000, betRequested(2));
    close(run, 10_000);
    await tick();
    expect(run.applied).toEqual(["roundStarted", "betRequested1"]);
    expect(run.sleeps).toHaveLength(1);
    // The table is closed, as Exit closes it: it is drawn now, after the bids it followed.
    await send(run, 10_100, tableState("closed"));
    expect(run.applied).toEqual(["roundStarted", "betRequested1", "betPlaced1", "betRequested2", "tableState"]);
    expect(run.sleeps).toHaveLength(1);
  });

  it("replays with its pauses after a backlog that was being caught up on", async () => {
    const run = setup();
    run.clock.now = 1000;
    // They all come at once, the round's beginning among them, so the queue is catching up as the notice opens.
    for (const message of [normalRound(), betRequested(1), betPlaced(1), betRequested(2), betPlaced(2), betRequested(3), roundStarted(), betRequested(1)]) {
      run.queue.push(message);
    }
    await tick();
    expect(run.notice.isUp).toBe(true);
    expect(run.stage.animated.at(-1)).toBe(false);
    await send(run, 2000, betPlaced(1));
    close(run, 10_000);
    await tick();
    expect(await run.wait()).toBe(1000);
    expect(run.stage.animated.slice(-2)).toEqual([true, true]);
  });
});

describe("a question that arrives during the replay", () => {
  it("is drawn before half of its time is gone: the pauses that are left shrink to it", async () => {
    const run = reading();
    for (const [at, message] of [[2000, betPlaced(1)], [3000, betPlaced(2)], [4000, betPlaced(3)]] as const) {
      await send(run, at, message);
    }
    close(run, 4500);
    await tick();
    expect(run.applied).toEqual(["roundStarted", "betPlaced1"]);
    // The pauses end at 5500 and 6500. The question comes at 5000 with 2 seconds to answer it, so half is gone at 6000.
    await send(run, 5000, prompt(5, 2000));
    run.sleeps.shift();
    expect(await run.wait()).toBeCloseTo(1000 / 3, 6);
    expect(run.applied).toEqual(["roundStarted", "betPlaced1", "betPlaced2"]);
    expect(await run.wait()).toBeCloseTo(2000 / 3, 6);
    expect(run.clock.now).toBeCloseTo(6000, 6);
    expect(run.applied).toEqual(["roundStarted", "betPlaced1", "betPlaced2", "betPlaced3", "prompt5"]);
  });

  it("leaves the pauses as they are with no time limit, or where they end in time", async () => {
    for (const deadline of [null, 60_000]) {
      const run = reading();
      await send(run, 2000, betPlaced(1));
      await send(run, 3000, betPlaced(2));
      close(run, 3500);
      await tick();
      // It comes 500 ms into the pause of a second, which goes on.
      await send(run, 4000, prompt(5, deadline));
      expect(run.applied).toEqual(["roundStarted", "betPlaced1"]);
      expect(run.sleeps).toHaveLength(1);
      expect(await run.wait()).toBe(1000);
      expect(run.applied).toEqual(["roundStarted", "betPlaced1", "betPlaced2", "prompt5"]);
    }
  });
});

describe("what goes ahead of the bids that wait", () => {
  it("a table that is still playing, behind the notice: what is set and who is there is known at once", async () => {
    const run = reading();
    await send(run, 2000, betPlaced(1));
    await send(run, 2500, tableState("playing", "AAAAAA"));
    expect(run.applied).toEqual(["roundStarted", "tableState"]);
    expect(run.store.state.table?.code).toBe("AAAAAA");
    expect(run.notice.isUp).toBe(true);
    expect(run.queue.waiting).toBe(1);
    await send(run, 2600, tableState("playing", "BBBBBB"));
    expect(run.store.state.table?.code).toBe("BBBBBB");
    expect(run.queue.waiting).toBe(1);
  });

  it("one that was waiting already when the notice opened", async () => {
    const run = setup();
    run.queue.push(normalRound());
    run.queue.push(roundStarted());
    run.queue.push(betRequested(1));
    run.queue.push(tableState("playing"));
    run.queue.push(betPlaced(1));
    await tick();
    expect(run.applied).toEqual(["roundStarted", "roundStarted", "tableState"]);
    expect(run.notice.isUp).toBe(true);
    expect(run.queue.waiting).toBe(2);
  });

  it("one that arrives during the replay, which goes on with the pause it was in", async () => {
    const run = reading();
    await send(run, 2000, betPlaced(1));
    await send(run, 3000, betPlaced(2));
    close(run, 10_000);
    await tick();
    await send(run, 10_400, tableState("playing"));
    expect(run.applied).toEqual(["roundStarted", "betPlaced1", "tableState"]);
    run.sleeps.shift();
    expect(await run.wait()).toBe(600);
    expect(run.applied).toEqual(["roundStarted", "betPlaced1", "tableState", "betPlaced2"]);
  });

  it("none in a round with no notice, where everything keeps its order", async () => {
    const run = setup();
    for (const message of [normalRound(), betRequested(1), tableState("playing"), betPlaced(1)]) {
      run.queue.push(message);
    }
    await tick();
    expect(run.applied).toEqual(["roundStarted", "betRequested1", "tableState", "betPlaced1"]);
  });
});

describe("what ends the hold on the queue", () => {
  it("a message that cannot wait and was already waiting when the notice would have opened", async () => {
    const run = setup();
    // The table is closed while the round before it is still being drawn.
    run.queue.push(normalRound());
    run.queue.push(roundStarted());
    run.queue.push(betRequested(1));
    run.queue.push(tableState("closed"));
    await tick();
    expect(run.applied).toEqual(["roundStarted", "roundStarted", "betRequested1", "tableState"]);
    expect(run.notice.isUp).toBe(false);
    expect(run.stage.withNotice).toEqual([false, false, false, false]);
  });

  it("not a bid that was already waiting when the notice opened, which waits on", async () => {
    const run = setup();
    run.queue.push(normalRound());
    run.queue.push(roundStarted());
    run.queue.push(betRequested(1));
    run.queue.push(prompt(5, 10_000));
    await tick();
    expect(run.applied).toEqual(["roundStarted", "roundStarted"]);
    expect(run.notice.isUp).toBe(true);
    expect(run.notice.closesAt()).toBe(5000);
  });

  it("a message that cannot wait plays the waiting ones and itself, at once and in order", async () => {
    const run = reading();
    await send(run, 2000, betRequested(1));
    await send(run, 3000, betPlaced(1));
    await send(run, 8000, closed(5));
    expect(run.notice.isUp).toBe(false);
    expect(run.applied).toEqual(["roundStarted", "betRequested1", "betPlaced1", "promptClosed5"]);
    expect(run.sleeps).toEqual([]);
  });

  it("your own bid, which another window made, is one of them", async () => {
    const run = reading();
    await send(run, 2000, betRequested(1));
    await send(run, 3000, betPlaced(0));
    expect(run.applied).toEqual(["roundStarted", "betRequested1", "betPlaced0"]);
    expect(run.notice.isUp).toBe(false);
  });

  it("a sync plays on its own, and drops what waited", async () => {
    const run = reading();
    await send(run, 2000, betRequested(1));
    await send(run, 3000, betPlaced(1));
    const message = sync((state) => {
      state.snapshot = opening((snapshot) => {
        snapshot.seats[0].bet = 0;
        snapshot.bets = { placed: 4, sum: 1 };
      });
    });
    await send(run, 4000, message);
    expect(run.applied).toEqual(["roundStarted", "sync"]);
    expect(run.queue.waiting).toBe(0);
    expect(run.notice.isUp).toBe(false);
  });

  it("a sync that brings the notice back holds what comes after it", async () => {
    const run = reading();
    await send(run, 2000, betRequested(1));
    await send(run, 4000, sync((state) => (state.snapshot = opening())));
    expect(run.applied).toEqual(["roundStarted", "sync"]);
    expect(run.notice.isUp).toBe(true);
    await send(run, 4500, betPlaced(1));
    expect(run.applied).toEqual(["roundStarted", "sync"]);
    expect(run.queue.waiting).toBe(1);
  });

  it("a sync in the middle of the replay wakes the pause and drops what is left", async () => {
    const run = reading();
    await send(run, 2000, betRequested(1));
    await send(run, 3000, betPlaced(1));
    await send(run, 4000, betRequested(2));
    close(run, 10_000);
    await tick();
    expect(run.applied).toEqual(["roundStarted", "betRequested1"]);
    // The queue sleeps for the second message, and a sync comes in.
    expect(run.sleeps).toHaveLength(1);
    await send(run, 10_200, sync((state) => (state.snapshot = opening((snapshot) => (snapshot.seats[0].bet = 0)))));
    await tick();
    expect(run.applied).toEqual(["roundStarted", "betRequested1", "sync"]);
    expect(run.queue.waiting).toBe(0);
  });
});
