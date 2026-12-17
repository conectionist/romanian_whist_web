import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../../src/i18n/language";
import type { Notices } from "../../src/lobby/notices";
import { PutAwayRestart, RestartNotice, SAME_RESTART_MS } from "../../src/lobby/restartNotice";

afterEach(() => setLanguage("en"));

const MINUTE = 60_000;

describe("which restart was put away", () => {
  it("covers nothing until one is put away", () => {
    expect(new PutAwayRestart().covers(1_000_000)).toBe(false);
  });

  it("covers a restart that ends when it did, and one a minute or less off, either way, but not one further off", () => {
    const away = new PutAwayRestart();
    away.putAway(10_000_000);
    expect(away.covers(10_000_000)).toBe(true);
    expect(away.covers(10_000_000 + SAME_RESTART_MS)).toBe(true);
    expect(away.covers(10_000_000 - SAME_RESTART_MS)).toBe(true);
    expect(away.covers(10_000_000 + SAME_RESTART_MS + 1)).toBe(false);
    expect(away.covers(10_000_000 - SAME_RESTART_MS - 1)).toBe(false);
  });

  it("keeps the last one put away", () => {
    const away = new PutAwayRestart();
    away.putAway(10_000_000);
    away.putAway(50_000_000);
    expect(away.covers(10_000_000)).toBe(false);
    expect(away.covers(50_000_000)).toBe(true);
  });
});

// The strip and the room, as far as the notice uses them, with nothing drawn.
function fakes() {
  const strip = {
    text: null as string | null,
    kind: undefined as string | undefined,
    close: undefined as (() => void) | undefined,
    set(id: string, text: string | null, options: Parameters<Notices["set"]>[2] = {}): void {
      expect(id).toBe("restart");
      strip.text = text;
      strip.kind = options.kind;
      strip.close = options.close;
    },
    clear(id: string): void {
      expect(id).toBe("restart");
      strip.text = null;
      strip.close = undefined;
    },
  };
  const room = {
    updates: 0,
    update(): void {
      room.updates += 1;
    },
  };
  const told: boolean[] = [];
  return { strip, room, told, notice: new RestartNotice(strip, room, (up) => void told.push(up)) };
}

describe("the restart notice", () => {
  // 10:00 UTC, which the notice counts from as the web app's own clock.
  const at = (seconds: number) => new Date(Date.UTC(2026, 10, 17, 10, 0, seconds));

  it("is told with the words of the restart, and an X that puts it away", () => {
    const { strip, room, notice } = fakes();
    notice.told(15 * MINUTE, at(0));
    expect(strip.text).toContain("The server is restarting.");
    expect(strip.kind).toBe("restart");
    expect(strip.close).toBeTypeOf("function");
    expect(room.updates).toBe(1);
  });

  it("goes with the X, and gives its room back", () => {
    const { strip, room, notice } = fakes();
    notice.told(15 * MINUTE, at(0));
    strip.close!();
    expect(strip.text).toBeNull();
    expect(room.updates).toBe(2);
  });

  it("says whether it is up, each time it is put up, put away, told again or dropped with the connection", () => {
    const { strip, told, notice } = fakes();
    notice.told(15 * MINUTE, at(0));
    notice.drop();
    notice.told(15 * MINUTE, at(0));
    expect(told).toEqual([true, false, true]);
    strip.close!();
    expect(told.at(-1)).toBe(false);
    notice.told(15 * MINUTE, at(0));
    expect(told.at(-1)).toBe(false);
    notice.told(45 * MINUTE, at(0));
    expect(told.at(-1)).toBe(true);
  });

  it("stays away when the same restart is told again, also some seconds off, which is a connection that came back", () => {
    const { strip, room, notice } = fakes();
    notice.told(15 * MINUTE, at(0));
    strip.close!();
    notice.drop();
    // Thirty seconds on, with thirty seconds less left: the same end.
    notice.told(15 * MINUTE - 30_000, at(30));
    expect(strip.text).toBeNull();
    // Told a few seconds late or early by the way, and a minute off.
    notice.told(15 * MINUTE + 5_000, at(0));
    expect(strip.text).toBeNull();
    notice.told(15 * MINUTE - MINUTE, at(0));
    expect(strip.text).toBeNull();
    expect(room.updates).toBeGreaterThan(2);
  });

  it("comes back for another restart, which ends more than a minute from the one put away", () => {
    const { strip, notice } = fakes();
    notice.told(15 * MINUTE, at(0));
    strip.close!();
    notice.told(15 * MINUTE - MINUTE - 1, at(0));
    expect(strip.text).toContain("The server is restarting.");
    notice.drop();
    notice.told(2 * 60 * MINUTE, at(0));
    expect(strip.text).not.toBeNull();
  });

  it("comes back with a connection that comes back when it was not put away", () => {
    const { strip, notice } = fakes();
    notice.told(15 * MINUTE, at(0));
    notice.drop();
    expect(strip.text).toBeNull();
    notice.told(15 * MINUTE - 20_000, at(20));
    expect(strip.text).toContain("The server is restarting.");
  });

  it("is shown again by a visit that has put nothing away", () => {
    const first = fakes();
    first.notice.told(15 * MINUTE, at(0));
    first.strip.close!();
    const reloaded = fakes();
    reloaded.notice.told(15 * MINUTE, at(0));
    expect(reloaded.strip.text).toContain("The server is restarting.");
  });

  it("puts away the end it was told last, when it is told again while it is up", () => {
    const { strip, notice } = fakes();
    notice.told(15 * MINUTE, at(0));
    notice.told(45 * MINUTE, at(0));
    strip.close!();
    notice.told(45 * MINUTE - 10_000, at(10));
    expect(strip.text).toBeNull();
    notice.told(15 * MINUTE, at(0));
    expect(strip.text).not.toBeNull();
  });

  it("says its time in Romanian when the language is", () => {
    setLanguage("ro");
    const { strip, notice } = fakes();
    notice.told(15 * MINUTE, at(0));
    expect(strip.text).toContain("Serverul repornește.");
  });
});
