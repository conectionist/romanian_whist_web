import { describe, expect, it } from "vitest";
import type { ServerMessage } from "../../src/net/protocol";
import { Aside } from "../../src/tutorial/aside";

// Messages are told apart by their type and a mark; only the type matters to what is kept.
const message = (type: string, mark: number): ServerMessage => ({ type, mark }) as unknown as ServerMessage;
const marks = (messages: ServerMessage[]) => messages.map((each) => (each as unknown as { mark: number }).mark);

describe("what the connection says while a lesson is on", () => {
  it("is kept aside and given back once, in order, when nothing in it says how things stand", () => {
    const aside = new Aside();
    aside.keep(message("game", 1));
    aside.keep(message("prompt", 2));
    expect(marks(aside.release())).toEqual([1, 2]);
    expect(aside.release()).toEqual([]);
  });

  it("gives back only the last sync and what came after it", () => {
    const aside = new Aside();
    aside.keep(message("game", 1));
    aside.keep(message("sync", 2));
    aside.keep(message("game", 3));
    aside.keep(message("sync", 4));
    aside.keep(message("game", 5));
    aside.keep(message("tableState", 6));
    expect(marks(aside.release())).toEqual([4, 5, 6]);
  });

  it("gives back nothing when nothing was said", () => {
    expect(new Aside().release()).toEqual([]);
  });

  it("starts again after it was given back", () => {
    const aside = new Aside();
    aside.keep(message("sync", 1));
    aside.release();
    aside.keep(message("game", 2));
    expect(marks(aside.release())).toEqual([2]);
  });
});
