// As much of a picture's element as asking for it again needs.
export interface Picture {
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
}

type Timer = ReturnType<typeof setTimeout>;

const FIRST_WAIT = 1000;
const LONGEST_WAIT = 30_000;
const FIRST_DEADLINE = 20_000;
const LONGEST_DEADLINE = 160_000;
// A browser drops a request a moment after the last element has let go of it, not at once.
const LET_GO = 250;

// How long to wait before asking again, after so many requests in a row have failed.
export function retryWait(failures: number): number {
  return Math.min(FIRST_WAIT * 2 ** (failures - 1), LONGEST_WAIT);
}

// How long a request may take before it is given up as stalled, after so many for its address in a row
// have been. A picture's element does not say how far its load has got, so a slow one cannot be told
// from a stalled one: the time doubles, and a connection that is only slow is given enough in the end.
export function deadlineFor(stalls: number): number {
  return Math.min(FIRST_DEADLINE * 2 ** stalls, LONGEST_DEADLINE);
}

// What tells the page that an address's request has stalled, or that the address has loaded.
export interface RequestEvents {
  stalled(url: string): void;
  arrived(url: string): void;
}

// The request for each address that is being loaded, whoever loads it. A browser shares one request
// among every element that shows an address, so the address has one deadline, which starts with its
// first holder: an element that joins late must not cut short a request that was given longer.
export class Requests {
  private readonly stalls = new Map<string, number>();
  private readonly loading = new Map<string, { holders: Set<unknown>; timer: Timer }>();

  constructor(private readonly events: Partial<RequestEvents> = {}) {}

  begin(url: string, holder: unknown): void {
    let entry = this.loading.get(url);
    if (entry === undefined) {
      entry = { holders: new Set(), timer: setTimeout(() => this.expire(url), deadlineFor(this.stalls.get(url) ?? 0)) };
      this.loading.set(url, entry);
    }
    entry.holders.add(holder);
  }

  // The holder waits on the address no longer: its request failed, or it shows something else.
  end(url: string, holder: unknown): void {
    const entry = this.loading.get(url);
    if (entry !== undefined && entry.holders.delete(holder) && entry.holders.size === 0) {
      clearTimeout(entry.timer);
      this.loading.delete(url);
    }
  }

  // The address has loaded for someone, so the browser has it for everyone.
  arrived(url: string): void {
    this.stalls.delete(url);
    this.events.arrived?.(url);
  }

  private expire(url: string): void {
    this.loading.delete(url);
    this.stalls.set(url, (this.stalls.get(url) ?? 0) + 1);
    this.events.stalled?.(url);
  }
}

interface Pending {
  url: string;
  failures: number;
  // loading: its request is on its way. waiting: between requests, after a failure. dropped: its address
  // was taken off the element here, to let go of a stalled request.
  state: "loading" | "waiting" | "dropped";
  timer?: Timer;
}

// Asks again for a picture whose request failed or stalled, which a browser never does by itself. The
// table keeps a card's element for as long as the page lives, so one lost request would leave that card
// without its face until a reload. It goes on asking for as long as the element is to show that picture.
export class Retries {
  private readonly pending = new Map<Picture, Pending>();

  constructor(private readonly requests: Requests = new Requests()) {}

  // The element has just been given an address, and its request is on its way.
  started(picture: Picture): void {
    this.stopped(picture);
    const url = picture.getAttribute("src");
    if (url !== null && url !== "") {
      this.pending.set(picture, { url, failures: 0, state: "loading" });
      this.requests.begin(url, picture);
    }
  }

  // The element is to show no picture, or another.
  stopped(picture: Picture): void {
    const pending = this.pending.get(picture);
    if (pending !== undefined) {
      clearTimeout(pending.timer);
      this.requests.end(pending.url, picture);
      this.pending.delete(picture);
    }
  }

  loaded(picture: Picture): void {
    const pending = this.pending.get(picture);
    // A load heard after the address was taken off is of the request let go of: the address is put
    // back when the moment is over, and loads then.
    if (pending === undefined || pending.state === "dropped") {
      return;
    }
    this.stopped(picture);
    this.requests.arrived(pending.url);
  }

  failed(picture: Picture): void {
    const url = picture.getAttribute("src");
    if (url === null || url === "") {
      return;
    }
    const before = this.pending.get(picture);
    if (before !== undefined) {
      clearTimeout(before.timer);
      this.requests.end(before.url, picture);
    }
    const failures = (before !== undefined && before.url === url ? before.failures : 0) + 1;
    const timer = setTimeout(() => this.ask(picture), retryWait(failures));
    this.pending.set(picture, { url, failures, state: "waiting", timer });
  }

  // Lets go of the request for an address that has stalled, and asks again a moment later. The browser
  // drops the request only when every element that shows the address has let go: one that set its
  // address again would wait on the same stalled request.
  stalled(url: string): void {
    for (const [picture, pending] of this.pending) {
      if (pending.url === url && pending.state === "loading") {
        pending.state = "dropped";
        picture.removeAttribute("src");
        pending.timer = setTimeout(() => this.ask(picture), LET_GO);
      }
    }
  }

  // Asks now for every picture that is waiting out a failure of this address, which the browser now has.
  arrived(url: string): void {
    for (const [picture, pending] of [...this.pending]) {
      if (pending.url === url && pending.state === "waiting") {
        this.ask(picture);
      }
    }
  }

  // Asks now for every picture that is waiting out a failure.
  retryAll(): void {
    for (const [picture, pending] of [...this.pending]) {
      if (pending.state === "waiting") {
        this.ask(picture);
      }
    }
  }

  // The address that was taken off the element to let go of a stalled request, and is to be put back.
  awaited(picture: Picture): string | null {
    const pending = this.pending.get(picture);
    return pending !== undefined && pending.state === "dropped" ? pending.url : null;
  }

  private ask(picture: Picture): void {
    const pending = this.pending.get(picture);
    if (pending === undefined) {
      return;
    }
    clearTimeout(pending.timer);
    const shown = picture.getAttribute("src");
    if (shown !== pending.url && !(pending.state === "dropped" && shown === null)) {
      // The element shows another picture now, which has a request of its own.
      this.pending.delete(picture);
      return;
    }
    // After a failure, setting the address the element already has starts the load again.
    picture.setAttribute("src", pending.url);
    pending.state = "loading";
    this.requests.begin(pending.url, picture);
  }
}

// Loads pictures a few at a time, each address once, until each has loaded. A slow connection is left
// room for a picture that is needed now, which all of them at once would crowd out, so one that failed
// or stalled goes to the back of the line and not round it.
export class Preloader {
  private readonly asked = new Set<string>();
  private readonly ready: string[] = [];
  private readonly failures = new Map<string, number>();
  private readonly resting = new Map<string, Timer>();
  // What gives up each request that is on its way.
  private readonly loading = new Map<string, () => void>();

  // start begins one picture's load, calls settled when it has loaded or failed, and returns what
  // drops the request.
  constructor(
    private readonly start: (url: string, settled: (loaded: boolean) => void) => () => void,
    private readonly requests: Requests = new Requests(),
    private readonly atOnce = 3,
  ) {}

  add(urls: readonly string[]): void {
    for (const url of urls) {
      if (!this.asked.has(url)) {
        this.asked.add(url);
        this.ready.push(url);
      }
    }
    this.pump();
  }

  // Puts every picture that is waiting out a failure back in line now.
  retryNow(): void {
    for (const [url, timer] of this.resting) {
      clearTimeout(timer);
      this.ready.push(url);
    }
    this.resting.clear();
    this.pump();
  }

  // Lets go of the request for an address that has stalled, if one is on its way here.
  stalled(url: string): void {
    this.loading.get(url)?.();
  }

  private pump(): void {
    while (this.loading.size < this.atOnce) {
      const url = this.ready.shift();
      if (url === undefined) {
        return;
      }
      this.load(url);
    }
  }

  private load(url: string): void {
    const failures = this.failures.get(url) ?? 0;
    let settled = false;
    const settle = (loaded: boolean): void => {
      if (settled) {
        return;
      }
      settled = true;
      this.loading.delete(url);
      this.requests.end(url, this);
      if (loaded) {
        this.failures.delete(url);
        this.requests.arrived(url);
      } else {
        this.failures.set(url, failures + 1);
        this.resting.set(
          url,
          setTimeout(() => {
            this.resting.delete(url);
            this.ready.push(url);
            this.pump();
          }, retryWait(failures + 1)),
        );
      }
      this.pump();
    };
    // Taken before the load starts, which may settle at once.
    let drop = (): void => undefined;
    this.loading.set(url, () => {
      drop();
      settle(false);
    });
    this.requests.begin(url, this);
    drop = this.start(url, settle);
  }
}

const requests = new Requests({
  stalled: (url) => {
    retries.stalled(url);
    preloader.stalled(url);
  },
  arrived: (url) => retries.arrived(url),
});
const retries: Retries = new Retries(requests);
const watched = new WeakSet<HTMLImageElement>();

// Follows the request an element has just been given an address for. The element is listened to
// itself: a picture's load and error do not bubble, and one that is out of the document when its
// request ends would be heard nowhere else.
export function followPicture(image: HTMLImageElement): void {
  if (!watched.has(image)) {
    watched.add(image);
    image.addEventListener("load", () => retries.loaded(image));
    image.addEventListener("error", () => retries.failed(image));
  }
  retries.started(image);
}

// The element shows no picture now.
export function forgetPicture(image: HTMLImageElement): void {
  retries.stopped(image);
}

// Whether the element is to be given this address back, a moment after letting go of a stalled request
// for it. Setting it sooner could find the browser still holding that request.
export function awaitsPicture(image: HTMLImageElement, url: string): boolean {
  return retries.awaited(image) === url;
}

// The elements are kept, so the browser holds what they loaded and hands it to the table's own.
const preloaded = new Map<string, HTMLImageElement>();

const preloader: Preloader = new Preloader(startPreload, requests);

function startPreload(url: string, settled: (loaded: boolean) => void): () => void {
  let image = preloaded.get(url);
  if (image === undefined) {
    image = new Image();
    // After everything the page is showing.
    image.fetchPriority = "low";
    preloaded.set(url, image);
  }
  const picture = image;
  const onLoad = (): void => finish(true);
  const onError = (): void => finish(false);
  const unhook = (): void => {
    picture.removeEventListener("load", onLoad);
    picture.removeEventListener("error", onError);
  };
  const finish = (loaded: boolean): void => {
    unhook();
    settled(loaded);
  };
  picture.addEventListener("load", onLoad);
  picture.addEventListener("error", onError);
  picture.src = url;
  return () => {
    unhook();
    picture.removeAttribute("src");
  };
}

// Fetches pictures before the table needs them, so that none waits on the connection, or is lost to
// it, at the moment it is to be shown.
export function preload(urls: readonly string[]): void {
  preloader.add(urls);
}

// When the browser says the connection is back, what failed is asked for without waiting out its turn.
export function retryWhenOnline(): void {
  window.addEventListener("online", () => {
    retries.retryAll();
    preloader.retryNow();
  });
}
