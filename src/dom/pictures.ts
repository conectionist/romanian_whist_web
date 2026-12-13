// As much of a picture's element as asking for it again needs.
export interface Picture {
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
}

const FIRST_WAIT = 1000;
const LONGEST_WAIT = 30_000;

// How long to wait before asking again, after so many requests in a row have failed.
export function retryWait(failures: number): number {
  return Math.min(FIRST_WAIT * 2 ** (failures - 1), LONGEST_WAIT);
}

interface Failure {
  url: string;
  count: number;
  timer: ReturnType<typeof setTimeout>;
}

// Asks again for a picture whose request failed, which a browser never does by itself. The table keeps
// a card's element for as long as the page lives, so one lost request would leave that card without
// its face until a reload. It goes on asking for as long as the element is to show that picture.
export class Retries {
  private readonly failures = new Map<Picture, Failure>();

  failed(picture: Picture): void {
    const url = picture.getAttribute("src");
    if (url === null || url === "") {
      return;
    }
    const before = this.failures.get(picture);
    if (before !== undefined) {
      clearTimeout(before.timer);
    }
    const count = before !== undefined && before.url === url ? before.count + 1 : 1;
    const timer = setTimeout(() => this.again(picture), retryWait(count));
    this.failures.set(picture, { url, count, timer });
  }

  loaded(picture: Picture): void {
    const failure = this.failures.get(picture);
    if (failure !== undefined) {
      clearTimeout(failure.timer);
      this.failures.delete(picture);
    }
  }

  // Asks for every failed picture now, without waiting out its turn.
  retryAll(): void {
    for (const picture of [...this.failures.keys()]) {
      this.again(picture);
    }
  }

  private again(picture: Picture): void {
    const failure = this.failures.get(picture);
    if (failure === undefined) {
      return;
    }
    clearTimeout(failure.timer);
    if (picture.getAttribute("src") !== failure.url) {
      // The element shows another picture now, which loads or fails by itself.
      this.failures.delete(picture);
      return;
    }
    // Setting the address it already has starts the load again.
    picture.setAttribute("src", failure.url);
  }
}

// Starts pictures a few at a time, each address once. A slow connection is left room for a picture that
// is needed now, which all of them at once would crowd out.
export class Preloader {
  private readonly asked = new Set<string>();
  private readonly waiting: string[] = [];
  private loading = 0;

  // start begins one picture's load, and calls settled when it has loaded or failed.
  constructor(
    private readonly start: (url: string, settled: () => void) => void,
    private readonly atOnce = 3,
  ) {}

  add(urls: readonly string[]): void {
    for (const url of urls) {
      if (!this.asked.has(url)) {
        this.asked.add(url);
        this.waiting.push(url);
      }
    }
    this.pump();
  }

  private pump(): void {
    while (this.loading < this.atOnce) {
      const url = this.waiting.shift();
      if (url === undefined) {
        return;
      }
      this.loading += 1;
      let settled = false;
      this.start(url, () => {
        if (!settled) {
          settled = true;
          this.loading -= 1;
          this.pump();
        }
      });
    }
  }
}

const retries = new Retries();

// Retries every picture of the page. A picture's load and error do not bubble, so they are heard on
// the way down from the document.
export function watchPictures(): void {
  document.addEventListener(
    "error",
    (event) => {
      if (event.target instanceof HTMLImageElement) {
        retries.failed(event.target);
      }
    },
    true,
  );
  document.addEventListener(
    "load",
    (event) => {
      if (event.target instanceof HTMLImageElement) {
        retries.loaded(event.target);
      }
    },
    true,
  );
  window.addEventListener("online", () => retries.retryAll());
}

// The elements are kept, so the browser holds what they loaded and hands it to the table's own.
const preloaded: HTMLImageElement[] = [];

const preloader = new Preloader((url, settled) => {
  const image = new Image();
  preloaded.push(image);
  // After everything the page is showing.
  image.fetchPriority = "low";
  image.addEventListener("load", () => {
    retries.loaded(image);
    settled();
  });
  // A failed one gives its place to the next, and is asked for again in its own time.
  image.addEventListener("error", () => {
    retries.failed(image);
    settled();
  });
  image.src = url;
});

// Fetches pictures before the table needs them, so that none waits on the connection, or is lost to
// it, at the moment it is to be shown.
export function preload(urls: readonly string[]): void {
  preloader.add(urls);
}
