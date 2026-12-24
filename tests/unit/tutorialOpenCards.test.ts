import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { decode } from "../../src/net/decode";
import { modelOf } from "../../src/play/model";
import { Store } from "../../src/play/store";
import { HUMAN_SEAT, LESSON, playsOf } from "../../src/tutorial/lesson";
import { openHandsOf } from "../../src/tutorial/openHands";
import { walkTheLesson } from "./support/lessonWalk";

const HERE = dirname(fileURLToPath(import.meta.url));
const FOLDERS = [join(HERE, "../../libs/romanian_whist_server/protocol/look"), join(HERE, "../look/fixtures")];

describe("open cards", () => {
  it("are on no game's table but the lesson's: a model made from any look fixture's state has none", () => {
    let checked = 0;
    for (const folder of FOLDERS) {
      for (const file of readdirSync(folder).filter((name) => name.endsWith(".json"))) {
        const { state } = JSON.parse(readFileSync(join(folder, file), "utf8"));
        if (state === null || state === undefined) {
          continue;
        }
        const store = new Store();
        store.apply(decode(JSON.stringify({ type: "sync", seq: 0, ...state })), 0);
        const model = modelOf(store.state);
        if (model !== null) {
          checked += 1;
          expect(model.open, file).toBeUndefined();
        }
      }
    }
    expect(checked).toBeGreaterThan(5);
  });

  it("are each other seat's own cards, less those it has played, and never the snapshot's hands", () => {
    const walk = walkTheLesson();
    let seen = 0;
    walk.states.forEach((state, at) => {
      const model = modelOf(state);
      if (model === null || state.snapshot === null) {
        return;
      }
      // What the snapshot shows of the others' hands is nothing: the lesson's rows are not read from it.
      state.snapshot.seats.forEach((seat, index) => {
        if (index !== HUMAN_SEAT) {
          expect(seat.hand, `step ${at + 1}`).toBeUndefined();
        }
      });
      const open = openHandsOf(model);
      expect(open).toHaveLength(model.seats.length);
      expect(open[HUMAN_SEAT]).toEqual([]);
      model.seats.forEach((seat, index) => {
        if (index === HUMAN_SEAT) {
          return;
        }
        const played = playsOf(index).slice(0, Math.max(0, model.trickCount - seat.cardsLeft));
        expect(open[index].length, `step ${at + 1} seat ${index}`).toBe(seat.cardsLeft);
        expect([...open[index]].sort(), `step ${at + 1} seat ${index}`).toEqual(LESSON.hands[index].filter((card) => !played.includes(card)).sort());
        seen += 1;
      });
    });
    expect(seen).toBeGreaterThan(100);
  });

  it("lose the card a seat plays, and the others stay where they are in the row", () => {
    const walk = walkTheLesson();
    // Step 16: John has led the Ace of clubs, so his row has the Ace of spades and the 7 of diamonds left.
    const afterLead = openHandsOf(modelOf(walk.states[15]) as NonNullable<ReturnType<typeof modelOf>>);
    expect(afterLead[0].sort()).toEqual(["7D", "AS"]);
    expect(afterLead[1]).toHaveLength(3);
    // Step 31: Bob has led the last trick with his last card, and John and Carol each hold one; yours is the hand.
    const lastTrick = openHandsOf(modelOf(walk.states[30]) as NonNullable<ReturnType<typeof modelOf>>);
    expect(lastTrick.map((row) => row.length)).toEqual([1, 1, 0, 0]);
  });

  it("are none after the round is scored", () => {
    const walk = walkTheLesson();
    const scored = openHandsOf(modelOf(walk.states[36]) as NonNullable<ReturnType<typeof modelOf>>);
    expect(scored.every((row) => row.length === 0)).toBe(true);
  });
});
