import type { ServerMessage } from "../net/protocol";

// What the connection says while a lesson is on is kept here, and taken in when the lesson ends. A sync says how things
// stand whatever came before it, so only the last one, and what came after it, is worth taking in.
export class Aside {
  private kept: ServerMessage[] = [];

  keep(message: ServerMessage): void {
    this.kept.push(message);
  }

  // The messages to take in now, in order. They are given once.
  release(): ServerMessage[] {
    const messages = this.kept;
    this.kept = [];
    const from = messages.map((message) => message.type).lastIndexOf("sync");
    return messages.slice(Math.max(0, from));
  }
}
