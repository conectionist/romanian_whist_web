import { currentLanguage } from "../i18n/language";
import type { BannerRoom } from "./bannerRoom";
import { restartingText, type Notices } from "./notices";

// The notice's name in the strip, which the banner's room is measured from.
export const RESTART = "restart";

// Every connection is told the time left, so one restart has the same end for all of them, but for what a message takes on
// the way and what the clock rounds: ends this close are one restart.
export const SAME_RESTART_MS = 60_000;

// The restart the person put away, known by when it ends. Kept in memory: a reload is a new visit.
export class PutAwayRestart {
  private end: number | null = null;

  putAway(end: number): void {
    this.end = end;
  }

  covers(end: number): boolean {
    return this.end !== null && Math.abs(end - this.end) <= SAME_RESTART_MS;
  }
}

// The banner for a server that is restarting, with an X that puts it away, and the room it takes at the top of the window
// given back with it. `shown` is told whether it is up, each time it is put up or goes.
export class RestartNotice {
  private readonly away = new PutAwayRestart();

  constructor(
    private readonly notices: Pick<Notices, "set" | "clear">,
    private readonly room: Pick<BannerRoom, "update">,
    private readonly shown: (up: boolean) => void = () => undefined,
  ) {}

  // The server's word that it is restarting, with the milliseconds left, which `now` counts from. A restart that was put
  // away stays so when a connection that comes back is told again.
  told(deadlineMs: number, now: Date = new Date()): void {
    const end = now.getTime() + deadlineMs;
    if (this.away.covers(end)) {
      this.drop();
      return;
    }
    this.notices.set(RESTART, restartingText(deadlineMs, now, currentLanguage()), { kind: "restart", close: () => this.close(end) });
    this.room.update();
    this.shown(true);
  }

  // The notice goes and its room is given back: for a connection that goes, which is told again when it comes back, and
  // for the X.
  drop(): void {
    this.notices.clear(RESTART);
    this.room.update();
    this.shown(false);
  }

  private close(end: number): void {
    this.away.putAway(end);
    this.drop();
  }
}
