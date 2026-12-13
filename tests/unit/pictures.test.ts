import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Preloader, Retries, deadlineFor, retryWait, type Picture } from "../../src/dom/pictures";

// A picture's element, as far as a retry reads it: its address, and how often it was set.
class FakePicture implements Picture {
  sets: string[] = [];

  constructor(private src: string | null) {}

  getAttribute(): string | null {
    return this.src;
  }

  setAttribute(_name: string, value: string): void {
    this.src = value;
    this.sets.push(value);
  }

  removeAttribute(): void {
    this.src = null;
  }

  show(url: string): void {
    this.src = url;
  }
}

// The moment between letting go of a stalled request and asking again.
const LET_GO = 250;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("the wait before a failed picture is asked for again", () => {
  it("doubles from a second, and stops at half a minute", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 20].map(retryWait)).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
  });
});

describe("the time a request is given before it counts as stalled", () => {
  it("doubles from twenty seconds, so a slow connection gets enough in the end, and stops there", () => {
    expect([0, 1, 2, 3, 4, 20].map(deadlineFor)).toEqual([20000, 40000, 80000, 160000, 160000, 160000]);
  });
});

describe("a picture whose request failed", () => {
  it("is asked for again, at the same address, after the wait", () => {
    const retries = new Retries();
    const picture = new FakePicture("/cards/QD.webp");
    retries.started(picture);
    retries.failed(picture);
    vi.advanceTimersByTime(999);
    expect(picture.sets).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(picture.sets).toEqual(["/cards/QD.webp"]);
  });

  it("waits longer each time it fails again, for as long as it fails", () => {
    const retries = new Retries();
    const picture = new FakePicture("/cards/QD.webp");
    retries.started(picture);
    for (const wait of [1000, 2000, 4000, 8000, 16000, 30000, 30000]) {
      retries.failed(picture);
      const before = picture.sets.length;
      vi.advanceTimersByTime(wait - 1);
      expect(picture.sets.length, `${wait} ms`).toBe(before);
      vi.advanceTimersByTime(1);
      expect(picture.sets.length, `${wait} ms`).toBe(before + 1);
    }
  });

  it("is left alone once it has loaded", () => {
    const retries = new Retries();
    const picture = new FakePicture("/cards/QD.webp");
    retries.started(picture);
    retries.failed(picture);
    vi.advanceTimersByTime(1000);
    retries.stopped(picture);
    vi.advanceTimersByTime(600_000);
    expect(picture.sets).toHaveLength(1);
  });

  it("is not asked for when its element shows another picture by then", () => {
    const retries = new Retries();
    const picture = new FakePicture("/cards/QD.webp");
    retries.started(picture);
    retries.failed(picture);
    picture.show("/cards/back.svg");
    vi.advanceTimersByTime(600_000);
    expect(picture.sets).toEqual([]);
  });

  it("starts from a second for another picture in the same element", () => {
    const retries = new Retries();
    const picture = new FakePicture("/cards/QD.webp");
    retries.started(picture);
    retries.failed(picture);
    vi.advanceTimersByTime(1000);
    retries.failed(picture);
    picture.show("/cards/KD.webp");
    retries.started(picture);
    retries.failed(picture);
    vi.advanceTimersByTime(1000);
    expect(picture.sets).toEqual(["/cards/QD.webp", "/cards/KD.webp"]);
  });

  it("is asked for at once when every waiting picture is, and only once", () => {
    const retries = new Retries();
    const failed = new FakePicture("/cards/QD.webp");
    const loaded = new FakePicture("/cards/KD.webp");
    const loading = new FakePicture("/cards/AD.webp");
    for (const picture of [failed, loaded, loading]) {
      retries.started(picture);
    }
    retries.failed(failed);
    retries.failed(loaded);
    retries.stopped(loaded);
    retries.retryAll();
    expect(failed.sets).toEqual(["/cards/QD.webp"]);
    expect(loaded.sets).toEqual([]);
    // A request that is on its way is not started over.
    expect(loading.sets).toEqual([]);
    vi.advanceTimersByTime(1000);
    expect(failed.sets).toHaveLength(1);
  });

  it("is nothing to ask for with no address", () => {
    const retries = new Retries();
    const picture = new FakePicture(null);
    retries.started(picture);
    retries.failed(picture);
    vi.advanceTimersByTime(600_000);
    expect(picture.sets).toEqual([]);
  });
});

describe("a picture whose request stalls", () => {
  it("lets go of it when its time is up, asks again a moment later, and is given twice as long each time", () => {
    const retries = new Retries();
    const picture = new FakePicture("/cards/QD.webp");
    retries.started(picture);
    for (const deadline of [20000, 40000, 80000, 160000, 160000]) {
      const before = picture.sets.length;
      vi.advanceTimersByTime(deadline - 1);
      expect(picture.getAttribute(), `${deadline} ms`).toBe("/cards/QD.webp");
      vi.advanceTimersByTime(1);
      expect(picture.getAttribute(), `${deadline} ms`).toBeNull();
      vi.advanceTimersByTime(LET_GO - 1);
      expect(picture.sets.length, `${deadline} ms`).toBe(before);
      vi.advanceTimersByTime(1);
      expect(picture.sets.length, `${deadline} ms`).toBe(before + 1);
      expect(picture.getAttribute(), `${deadline} ms`).toBe("/cards/QD.webp");
    }
  });

  it("has every element that shows its address let go together, since they share the one request", () => {
    const told: string[] = [];
    const retries = new Retries((url) => told.push(url));
    const hand = new FakePicture("/cards/QD.webp");
    const felt = new FakePicture("/cards/QD.webp");
    const other = new FakePicture("/cards/KD.webp");
    retries.started(hand);
    vi.advanceTimersByTime(5000);
    retries.started(felt);
    retries.started(other);
    vi.advanceTimersByTime(15_000);
    expect([hand.getAttribute(), felt.getAttribute(), other.getAttribute()]).toEqual([null, null, "/cards/KD.webp"]);
    expect(told).toEqual(["/cards/QD.webp"]);
    vi.advanceTimersByTime(LET_GO);
    expect([hand.sets, felt.sets, other.sets]).toEqual([["/cards/QD.webp"], ["/cards/QD.webp"], []]);
  });

  it("lets go when something else says the address has stalled, and tells nothing back", () => {
    const told: string[] = [];
    const retries = new Retries((url) => told.push(url));
    const loading = new FakePicture("/cards/QD.webp");
    const waiting = new FakePicture("/cards/QD.webp");
    retries.started(loading);
    retries.started(waiting);
    retries.failed(waiting);
    retries.stalled("/cards/QD.webp");
    // One that is waiting out a failure holds no request to let go of.
    expect([loading.getAttribute(), waiting.getAttribute()]).toEqual([null, "/cards/QD.webp"]);
    vi.advanceTimersByTime(LET_GO);
    expect(loading.sets).toEqual(["/cards/QD.webp"]);
    expect(told).toEqual([]);
  });

  it("is not asked for before the moment is over, even when every waiting picture is", () => {
    const retries = new Retries();
    const picture = new FakePicture("/cards/QD.webp");
    retries.started(picture);
    vi.advanceTimersByTime(20_000);
    retries.retryAll();
    expect(picture.sets).toEqual([]);
    vi.advanceTimersByTime(LET_GO);
    expect(picture.sets).toEqual(["/cards/QD.webp"]);
  });

  it("is not given its address back when its element is to show none by then", () => {
    const retries = new Retries();
    const picture = new FakePicture("/cards/QD.webp");
    retries.started(picture);
    vi.advanceTimersByTime(20_000);
    retries.stopped(picture);
    vi.advanceTimersByTime(600_000);
    expect(picture.sets).toEqual([]);
    expect(picture.getAttribute()).toBeNull();
  });

  it("is given no deadline once it has loaded, or once its element shows none", () => {
    const retries = new Retries();
    const picture = new FakePicture("/cards/QD.webp");
    retries.started(picture);
    vi.advanceTimersByTime(19_999);
    retries.stopped(picture);
    vi.advanceTimersByTime(600_000);
    expect(picture.sets).toEqual([]);
  });

  it("has its deadline start over with another picture in the same element", () => {
    const retries = new Retries();
    const picture = new FakePicture("/cards/QD.webp");
    retries.started(picture);
    vi.advanceTimersByTime(15_000);
    picture.show("/cards/KD.webp");
    retries.started(picture);
    vi.advanceTimersByTime(19_999 + LET_GO);
    expect(picture.sets).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(picture.sets).toEqual(["/cards/KD.webp"]);
  });

  it("counts with the failures: a retry that stalls is given the longer time, and one that then fails the longer wait", () => {
    const retries = new Retries();
    const picture = new FakePicture("/cards/QD.webp");
    retries.started(picture);
    retries.failed(picture);
    vi.advanceTimersByTime(1000);
    expect(picture.sets).toHaveLength(1);
    // One failure so far: the retry has forty seconds.
    vi.advanceTimersByTime(39_999 + LET_GO);
    expect(picture.sets).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(picture.sets).toHaveLength(2);
    // Two so far: a failure now waits four seconds.
    retries.failed(picture);
    vi.advanceTimersByTime(3999);
    expect(picture.sets).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(picture.sets).toHaveLength(3);
  });
});

describe("pictures fetched ahead", () => {
  interface Started {
    url: string;
    settled: (loaded: boolean) => void;
    dropped: boolean;
  }

  function preloading(atOnce?: number) {
    const told: string[] = [];
    const started: Started[] = [];
    let most = 0;
    const flying = () => started.filter((one) => !one.dropped && !done.has(one)).length;
    const done = new Set<Started>();
    const preloader = new Preloader((url, settled) => {
      const one: Started = {
        url,
        settled: (loaded) => {
          done.add(one);
          settled(loaded);
        },
        dropped: false,
      };
      started.push(one);
      most = Math.max(most, flying());
      return () => {
        one.dropped = true;
      };
    }, atOnce, (url) => told.push(url));
    return { preloader, started, told, urls: () => started.map((one) => one.url), most: () => most };
  }

  it("start three at a time, the next as each one loads, in the order given", () => {
    const { preloader, started, urls } = preloading();
    preloader.add(["a", "b", "c", "d", "e"]);
    expect(urls()).toEqual(["a", "b", "c"]);
    started[1].settled(true);
    expect(urls()).toEqual(["a", "b", "c", "d"]);
    started[0].settled(true);
    started[2].settled(true);
    started[3].settled(true);
    expect(urls()).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("are each asked for once when they load, however often they are named", () => {
    const { preloader, started, urls } = preloading();
    preloader.add(["a", "b", "a"]);
    preloader.add(["b", "c"]);
    started.forEach((one) => one.settled(true));
    preloader.add(["a", "b", "c"]);
    vi.advanceTimersByTime(600_000);
    expect(urls()).toEqual(["a", "b", "c"]);
  });

  it("go to the back of the line after a failure, once its wait is over", () => {
    const { preloader, started, urls } = preloading(1);
    preloader.add(["a", "b", "c"]);
    started[0].settled(false);
    expect(urls()).toEqual(["a", "b"]);
    vi.advanceTimersByTime(1000);
    started[1].settled(true);
    expect(urls()).toEqual(["a", "b", "c"]);
    started[2].settled(true);
    expect(urls()).toEqual(["a", "b", "c", "a"]);
    // The second failure waits two seconds.
    started[3].settled(false);
    vi.advanceTimersByTime(1999);
    expect(urls()).toHaveLength(4);
    vi.advanceTimersByTime(1);
    expect(urls()).toEqual(["a", "b", "c", "a", "a"]);
  });

  it("are never more than three at once, with every request failing and the connection then back", () => {
    const { preloader, started, urls, most } = preloading();
    const all = ["a", "b", "c", "d", "e", "f", "g", "h"];
    preloader.add(all);
    for (let round = 0; round < 4; round++) {
      // Every request so far fails, and the ones that follow them too.
      for (let index = 0; index < started.length; index++) {
        started[index].settled(false);
      }
      vi.advanceTimersByTime(30_000);
    }
    preloader.retryNow();
    for (let index = 0; index < started.length; index++) {
      started[index].settled(true);
    }
    vi.advanceTimersByTime(600_000);
    for (let index = 0; index < started.length; index++) {
      started[index].settled(true);
    }
    expect(most()).toBe(3);
    expect(new Set(urls())).toEqual(new Set(all));
  });

  it("are put back in line at once when asked, without waiting out a failure", () => {
    const { preloader, started, urls } = preloading(1);
    preloader.add(["a", "b"]);
    started[0].settled(false);
    started[1].settled(false);
    expect(urls()).toEqual(["a", "b"]);
    preloader.retryNow();
    expect(urls()).toEqual(["a", "b", "a"]);
    started[2].settled(true);
    expect(urls()).toEqual(["a", "b", "a", "b"]);
    // The waits that were cut short start nothing more.
    started[3].settled(true);
    vi.advanceTimersByTime(600_000);
    expect(urls()).toHaveLength(4);
  });

  it("have a stalled request dropped when its time is up, which gives its place to the next", () => {
    const { preloader, started, told, urls } = preloading(1);
    preloader.add(["a", "b"]);
    vi.advanceTimersByTime(19_999);
    expect(started[0].dropped).toBe(false);
    expect(urls()).toEqual(["a"]);
    vi.advanceTimersByTime(1);
    expect(started[0].dropped).toBe(true);
    expect(told).toEqual(["a"]);
    expect(urls()).toEqual(["a", "b"]);
    started[1].settled(true);
    // After its wait the stalled one is asked for again, with forty seconds this time.
    vi.advanceTimersByTime(1000);
    expect(urls()).toEqual(["a", "b", "a"]);
    vi.advanceTimersByTime(39_999);
    expect(started[2].dropped).toBe(false);
    vi.advanceTimersByTime(1);
    expect(started[2].dropped).toBe(true);
  });

  it("drop a request when something else says its address has stalled, and tell nothing back", () => {
    const { preloader, started, told, urls } = preloading(1);
    preloader.add(["a", "b"]);
    preloader.stalled("b");
    expect(started[0].dropped).toBe(false);
    preloader.stalled("a");
    expect(started[0].dropped).toBe(true);
    expect(urls()).toEqual(["a", "b"]);
    expect(told).toEqual([]);
    // It counts as a failure: asked for again after a second, behind the others.
    started[1].settled(true);
    vi.advanceTimersByTime(1000);
    expect(urls()).toEqual(["a", "b", "a"]);
  });

  it("have no deadline once they have loaded", () => {
    const { preloader, started } = preloading(1);
    preloader.add(["a"]);
    started[0].settled(true);
    vi.advanceTimersByTime(600_000);
    expect(started[0].dropped).toBe(false);
    expect(started).toHaveLength(1);
  });

  it("count a picture that settles twice once", () => {
    const { preloader, started, urls } = preloading(1);
    preloader.add(["a", "b", "c"]);
    started[0].settled(true);
    started[0].settled(true);
    expect(urls()).toEqual(["a", "b"]);
  });
});
