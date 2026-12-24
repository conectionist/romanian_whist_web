import type { Card } from "../net/protocol";
import type { TableModel } from "../play/model";
import { layOutHand } from "../table/cards";
import { LESSON, playsOf, type Lesson } from "./lesson";

// The cards each other seat still holds, face up beside its name, in the order a hand is laid out. They come from the
// lesson's own deal and what each seat has played so far, never from a snapshot, which says what a viewer may see.
export function openHandsOf(model: Pick<TableModel, "seats" | "humanSeat" | "trickCount" | "trump">, lesson: Lesson = LESSON): Card[][] {
  return model.seats.map((seat, index) => {
    if (index === model.humanSeat) {
      return [];
    }
    const played = playsOf(index, lesson).slice(0, Math.max(0, model.trickCount - seat.cardsLeft));
    const left = (lesson.hands[index] ?? []).filter((card) => !played.includes(card));
    return layOutHand(left, [], model.trump).entries.map((entry) => entry.card);
  });
}
