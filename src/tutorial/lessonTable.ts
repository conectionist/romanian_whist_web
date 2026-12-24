import type { Card, ClientMessage, PlayPrompt, ServerMessage } from "../net/protocol";
import type { Coach } from "./coach";
import { LESSON, humanBid, humanPlays, type Lesson } from "./lesson";
import { closedTable, lessonGroups, type Cast, type Group } from "./messages";

// The part of the server the lesson plays: it hands the table the lesson's messages one group at a time and takes the
// person's answers. A group is let through when the one before it has been drawn and the coach has let the game go, and
// when the answer it follows has been taken. Nothing is timed.
export class LessonTable {
  private readonly groups: Group[];
  private next = 0;
  // The group handed over and not yet drawn.
  private playing: Group | null = null;
  // The game is held at the group that was drawn, until the coach lets it go.
  private held = false;
  private answered: Group | null = null;
  private ended = false;
  private coach: Coach | null = null;
  // The card the person is asked for, and the trick it is played in.
  private asked: PlayPrompt | null = null;
  private askedTrick = 0;

  constructor(
    private readonly cast: Cast,
    private readonly deliver: (messages: ServerMessage[]) => void,
    private readonly lesson: Lesson = LESSON,
  ) {
    this.groups = lessonGroups(cast, lesson);
  }

  attach(coach: Coach): void {
    this.coach = coach;
  }

  // Hands over the first group.
  start(): void {
    this.pump();
  }

  get over(): boolean {
    return this.ended;
  }

  // The coach lets the held game go on.
  release(): void {
    this.held = false;
    this.pump();
  }

  // The table has drawn a message. The coach is told of the event that ends a group once the whole group is drawn.
  drawn(message: ServerMessage): void {
    const group = this.playing;
    if (group === null || this.ended || group.messages[group.messages.length - 1] !== message) {
      return;
    }
    this.playing = null;
    this.held = true;
    const prompt = group.messages.find((each) => each.type === "prompt");
    this.asked = prompt?.type === "prompt" && prompt.kind === "play" ? prompt : null;
    this.askedTrick = group.mark.trick;
    this.coach?.gameStep(group.mark);
    if (group.asks === "bet") {
      this.coach?.betPrompted();
    } else if (group.asks === "play" && this.asked?.hand !== undefined) {
      this.coach?.cardPrompted(this.asked.hand);
    }
  }

  // What the person sends. True when it is the answer the lesson asks for, the step on show takes it, and the game goes
  // on; false for anything else.
  send(message: ClientMessage): boolean {
    const group = this.groups[this.next];
    const need = group?.needs;
    switch (message.type) {
      case "pause":
      case "resume":
        // The lesson's game waits for the person anyway.
        return !this.ended;
      case "leaveTable":
        this.end();
        return true;
      default:
        break;
    }
    if (this.ended || this.playing !== null) {
      return false;
    }
    switch (message.type) {
      case "bet":
        if (need?.kind !== "bet" || message.prompt !== need.prompt || message.value !== humanBid(this.lesson) || this.coach?.takeBid(message.value) !== true) {
          return false;
        }
        break;
      case "play": {
        const card = this.cardAt(message.index);
        if (need?.kind !== "play" || message.prompt !== need.prompt || card === null || this.coach?.takeCard(card) !== true) {
          return false;
        }
        break;
      }
      case "continue":
        if (need?.kind !== "continue" || message.round !== need.prompt || this.coach?.take("continue") !== true) {
          return false;
        }
        break;
      default:
        return false;
    }
    this.answered = group;
    this.pump();
    return true;
  }

  // The card the person plays, when the answer is the one the lesson plays.
  private cardAt(index: number): Card | null {
    const card = this.asked?.hand?.[index];
    return card !== undefined && humanPlays(this.lesson)[this.askedTrick - 1] === card ? card : null;
  }

  // The lesson ends: the table is closed, as the server closes a table that is left.
  end(): void {
    if (this.ended) {
      return;
    }
    this.ended = true;
    this.playing = null;
    this.held = false;
    this.deliver([closedTable(this.cast)]);
  }

  private pump(): void {
    if (this.ended || this.playing !== null || this.held) {
      return;
    }
    const group = this.groups[this.next];
    if (group === undefined || (group.needs !== undefined && this.answered !== group)) {
      return;
    }
    this.next += 1;
    this.playing = group;
    this.deliver(group.messages);
  }
}
