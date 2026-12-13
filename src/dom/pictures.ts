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

// How long a request may take before it is given up as stalled, after so many in a row have failed. A
// picture's element does not say how far its load has got, so a slow one cannot be told from a stalled
// one: the time doubles, and a connection that is only slow is given enough of it in the end.
export function deadlineFor(failures: number): number {
  return Math.min(FIRST_DEADLINE * 2 ** failures, LONGEST_DEADLINE);
}

interface Pending {
  url: string;
  failures: number;
  // Between requests, and not in one.
  resting: boolean;
  // Its address was taken off the element here, to let go of a stalled request.
  dropped: boolean;
  timer: Timer;
}

// Asks again for a picture whose request failed or stalled, which a browser never does by itself. The
// table keeps a card's element for as long as the page lives, so one lost request would leave that card
// without its face until a reload. It goes on asking for as long as the element is to show that picture.
export class Retries {
  private readonly pending = new Map<Picture, Pending>();

  // onStall is told the address of a request given up here, for whatever else waits on it.
  constructor(private readonly onStall: (url: string) => void = () => undefined) {}

  // The element has just been given an address, and its request is on its way.
  started(picture: Picture): void {
    this.stopped(picture);
    const url = picture.getAttribute("src");
    if (url !== null && url !== "") {
      this.pending.set(picture, { url, failures: 0, resting: false, dropped: false, timer: this.deadline(picture, 0) });
    }
  }

  // The picture has loaded, or the element is to show none.
  stopped(picture: Picture): void {
    const pending = this.pending.get(picture);
    if (pending !== undefined) {
      clearTimeout(pending.timer);
      this.pending.delete(picture);
    }
  }

  failed(picture: Picture): void {
    const url = picture.getAttribute("src");
    if (url === null || url === "") {
      return;
    }
    const before = this.pending.get(picture);
    if (before !== undefined) {
      clearTimeout(before.timer);
    }
    const failures = (before !== undefined && before.url === url ? before.failures : 0) + 1;
    const timer = setTimeout(() => this.ask(picture), retryWait(failures));
    this.pending.set(picture, { url, failures, resting: true, dropped: false, timer });
  }

  // Gives up the request for an address as stalled, and asks again. A browser shares one request among
  // every element that shows the address, and drops it only when all of them have let go: an element
  // that set its address again would wait on the same stalled request.
  stalled(url: string): void {
    for (const [picture, pending] of this.pending) {
      if (pending.url === url && !pending.resting) {
        clearTimeout(pending.timer);
        pending.failures += 1;
        pending.resting = true;
        pending.dropped = true;
        picture.removeAttribute("src");
        pending.timer = setTimeout(() => this.ask(picture), LET_GO);
      }
    }
  }

  // Asks now for every picture that is waiting out a failure. Not one that has just let go of a stalled
  // request, which the browser has yet to drop.
  retryAll(): void {
    for (const [picture, pending] of [...this.pending]) {
      if (pending.resting && !pending.dropped) {
        this.ask(picture);
      }
    }
  }

  private deadline(picture: Picture, failures: number): Timer {
    return setTimeout(() => {
      const pending = this.pending.get(picture);
      if (pending !== undefined) {
        this.stalled(pending.url);
        this.onStall(pending.url);
      }
    }, deadlineFor(failures));
  }

  private ask(picture: Picture): void {
    const pending = this.pending.get(picture);
    if (pending === undefined) {
      return;
    }
    clearTimeout(pending.timer);
    const shown = picture.getAttribute("src");
    if (shown !== pending.url && !(pending.dropped && shown === null)) {
      // The element shows another picture now, which has a request of its own.
      this.pending.delete(picture);
      return;
    }
    // After a failure, setting the address the element already has starts the load again.
    picture.setAttribute("src", pending.url);
    pending.resting = false;
    pending.dropped = false;
    pending.timer = this.deadline(picture, pending.failures);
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
  // drops the request. onStall is told the address of a request given up here, for whatever else
  // waits on it.
  constructor(
    private readonly start: (url: string, settled: (loaded: boolean) => void) => () => void,
    private readonly atOnce = 3,
    private readonly onStall: (url: string) => void = () => undefined,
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

  // Gives up the request for an address as stalled, if one is on its way here.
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
    let deadline: Timer | undefined;
    const settle = (loaded: boolean): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(deadline);
      this.loading.delete(url);
      if (loaded) {
        this.failures.delete(url);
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
    drop = this.start(url, settle);
    if (!settled) {
      deadline = setTimeout(() => {
        this.stalled(url);
        this.onStall(url);
      }, deadlineFor(failures));
    }
  }
}

const retries: Retries = new Retries((url) => preloader.stalled(url));
const watched = new WeakSet<HTMLImageElement>();

// Follows the request an element has just been given an address for. The element is listened to
// itself: a picture's load and error do not bubble, and one that is out of the document when its
// request ends would be heard nowhere else.
export function followPicture(image: HTMLImageElement): void {
  if (!watched.has(image)) {
    watched.add(image);
    image.addEventListener("load", () => retries.stopped(image));
    image.addEventListener("error", () => retries.failed(image));
  }
  retries.started(image);
}

// The element shows no picture now.
export function forgetPicture(image: HTMLImageElement): void {
  retries.stopped(image);
}

// The elements are kept, so the browser holds what they loaded and hands it to the table's own.
const preloaded = new Map<string, HTMLImageElement>();

const preloader: Preloader = new Preloader(startPreload, 3, (url) => retries.stalled(url));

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
