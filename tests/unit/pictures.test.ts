import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Preloader, Requests, Retries, deadlineFor, retryWait, type Picture } from "../../src/dom/pictures";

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
const QD = "/cards/QD.webp";
const KD = "/cards/KD.webp";

interface Started {
  url: string;
  settled: (loaded: boolean) => void;
  dropped: boolean;
}

// The retries and a preloader on the same requests, as the page wires them, with what the requests told.
function wired(atOnce?: number) {
  const stalled: string[] = [];
  const arrived: string[] = [];
  const started: Started[] = [];
  const done = new Set<Started>();
  let most = 0;
  const requests: Requests = new Requests({
    stalled: (url) => {
      stalled.push(url);
      retries.stalled(url);
      preloader.stalled(url);
    },
    arrived: (url) => {
      arrived.push(url);
      retries.arrived(url);
    },
  });
  const retries: Retries = new Retries(requests);
  const preloader: Preloader = new Preloader(
    (url, settled) => {
      const one: Started = {
        url,
        settled: (loaded) => {
          done.add(one);
          settled(loaded);
        },
        dropped: false,
      };
      started.push(one);
      most = Math.max(most, started.filter((each) => !each.dropped && !done.has(each)).length);
      return () => {
        one.dropped = true;
      };
    },
    requests,
    atOnce,
  );
  return { requests, retries, preloader, stalled, arrived, started, urls: () => started.map((one) => one.url), most: () => most };
}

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

describe("the request for an address", () => {
  it("has one deadline, from its first holder, which one that joins late neither restarts nor shortens", () => {
    const { requests, stalled } = wired();
    requests.begin(QD, "first");
    vi.advanceTimersByTime(15_000);
    requests.begin(QD, "second");
    vi.advanceTimersByTime(4999);
    expect(stalled).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(stalled).toEqual([QD]);
    vi.advanceTimersByTime(600_000);
    expect(stalled).toEqual([QD]);
  });

  it("is given twice as long each time it stalls, whoever asks next", () => {
    const { requests, stalled } = wired();
    let count = 0;
    for (const deadline of [20000, 40000, 80000, 160000, 160000]) {
      requests.begin(QD, `holder ${count}`);
      vi.advanceTimersByTime(deadline - 1);
      expect(stalled.length, `${deadline} ms`).toBe(count);
      vi.advanceTimersByTime(1);
      count += 1;
      expect(stalled.length, `${deadline} ms`).toBe(count);
    }
  });

  it("keeps the longer time when a new holder joins a request that has stalled before", () => {
    const { requests, stalled } = wired();
    for (const deadline of [20000, 40000]) {
      requests.begin(QD, "preload");
      vi.advanceTimersByTime(deadline);
    }
    expect(stalled).toHaveLength(2);
    // The third request has eighty seconds; thirty in, a deal shows the card.
    requests.begin(QD, "preload");
    vi.advanceTimersByTime(30_000);
    requests.begin(QD, "hand");
    vi.advanceTimersByTime(49_999);
    expect(stalled).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(stalled).toHaveLength(3);
  });

  it("starts from twenty seconds again once the address has loaded", () => {
    const { requests, stalled, arrived } = wired();
    requests.begin(QD, "holder");
    vi.advanceTimersByTime(20_000);
    requests.begin(QD, "holder");
    requests.end(QD, "holder");
    requests.arrived(QD);
    expect(arrived).toEqual([QD]);
    requests.begin(QD, "holder");
    vi.advanceTimersByTime(20_000);
    expect(stalled).toHaveLength(2);
  });

  it("has no deadline once its last holder has gone, and keeps it while one is left", () => {
    const { requests, stalled } = wired();
    requests.begin(QD, "first");
    requests.begin(QD, "second");
    requests.end(QD, "first");
    requests.end(QD, "nobody");
    requests.begin(KD, "first");
    requests.end(KD, "first");
    vi.advanceTimersByTime(600_000);
    expect(stalled).toEqual([QD]);
  });
});

describe("a picture whose request failed", () => {
  it("is asked for again, at the same address, after the wait", () => {
    const { retries } = wired();
    const picture = new FakePicture(QD);
    retries.started(picture);
    retries.failed(picture);
    vi.advanceTimersByTime(999);
    expect(picture.sets).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(picture.sets).toEqual([QD]);
  });

  it("waits longer each time it fails again, for as long as it fails", () => {
    const { retries } = wired();
    const picture = new FakePicture(QD);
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

  it("holds no request while it waits, so nothing stalls", () => {
    const { retries, stalled } = wired();
    const picture = new FakePicture(QD);
    retries.started(picture);
    vi.advanceTimersByTime(19_500);
    retries.failed(picture);
    vi.advanceTimersByTime(999);
    expect(stalled).toEqual([]);
  });

  it("is left alone once it has loaded", () => {
    const { retries, stalled } = wired();
    const picture = new FakePicture(QD);
    retries.started(picture);
    retries.failed(picture);
    vi.advanceTimersByTime(1000);
    retries.loaded(picture);
    vi.advanceTimersByTime(600_000);
    expect(picture.sets).toHaveLength(1);
    expect(stalled).toEqual([]);
  });

  it("is not asked for when its element shows another picture by then", () => {
    const { retries } = wired();
    const picture = new FakePicture(QD);
    retries.started(picture);
    retries.failed(picture);
    picture.show("/cards/back.svg");
    vi.advanceTimersByTime(600_000);
    expect(picture.sets).toEqual([]);
  });

  it("starts from a second for another picture in the same element", () => {
    const { retries } = wired();
    const picture = new FakePicture(QD);
    retries.started(picture);
    retries.failed(picture);
    vi.advanceTimersByTime(1000);
    retries.failed(picture);
    picture.show(KD);
    retries.started(picture);
    retries.failed(picture);
    vi.advanceTimersByTime(1000);
    expect(picture.sets).toEqual([QD, KD]);
  });

  it("is asked for at once when the address loads for another element, and not when another address does", () => {
    const { retries } = wired();
    const hand = new FakePicture(QD);
    const felt = new FakePicture(QD);
    const other = new FakePicture(KD);
    for (const picture of [hand, felt, other]) {
      retries.started(picture);
      retries.failed(picture);
    }
    vi.advanceTimersByTime(1000);
    for (const picture of [hand, felt, other]) {
      retries.failed(picture);
    }
    // The second failure's two seconds have only begun. The felt's request is made again, and loads.
    retries.started(felt);
    retries.loaded(felt);
    expect(hand.sets).toEqual([QD, QD]);
    expect(other.sets).toEqual([KD]);
  });

  it("is asked for at once when the address loads for the preloader", () => {
    const { retries, preloader, started } = wired();
    const hand = new FakePicture(QD);
    retries.started(hand);
    retries.failed(hand);
    preloader.add([QD]);
    started[0].settled(true);
    expect(hand.sets).toEqual([QD]);
  });

  it("is asked for at once when every waiting picture is, and only once", () => {
    const { retries } = wired();
    const failed = new FakePicture(QD);
    const loaded = new FakePicture(KD);
    const loading = new FakePicture("/cards/AD.webp");
    for (const picture of [failed, loaded, loading]) {
      retries.started(picture);
    }
    retries.failed(failed);
    retries.failed(loaded);
    retries.started(loaded);
    retries.loaded(loaded);
    retries.retryAll();
    expect(failed.sets).toEqual([QD]);
    expect(loaded.sets).toEqual([]);
    // A request that is on its way is not started over.
    expect(loading.sets).toEqual([]);
    vi.advanceTimersByTime(1000);
    expect(failed.sets).toHaveLength(1);
  });

  it("is nothing to ask for with no address", () => {
    const { retries } = wired();
    const picture = new FakePicture(null);
    retries.started(picture);
    retries.failed(picture);
    vi.advanceTimersByTime(600_000);
    expect(picture.sets).toEqual([]);
  });
});

describe("a picture whose request stalls", () => {
  it("lets go of it when its time is up, asks again a moment later, and is given twice as long each time", () => {
    const { retries } = wired();
    const picture = new FakePicture(QD);
    retries.started(picture);
    for (const deadline of [20000, 40000, 80000, 160000, 160000]) {
      const before = picture.sets.length;
      vi.advanceTimersByTime(deadline - 1);
      expect(picture.getAttribute(), `${deadline} ms`).toBe(QD);
      vi.advanceTimersByTime(1);
      expect(picture.getAttribute(), `${deadline} ms`).toBeNull();
      vi.advanceTimersByTime(LET_GO - 1);
      expect(picture.sets.length, `${deadline} ms`).toBe(before);
      vi.advanceTimersByTime(1);
      expect(picture.sets.length, `${deadline} ms`).toBe(before + 1);
      expect(picture.getAttribute(), `${deadline} ms`).toBe(QD);
    }
  });

  it("has every element that shows its address let go together, with the preloader, since they share the one request", () => {
    const { retries, preloader, started, stalled } = wired();
    const hand = new FakePicture(QD);
    const felt = new FakePicture(QD);
    const other = new FakePicture(KD);
    preloader.add([QD]);
    vi.advanceTimersByTime(3000);
    retries.started(hand);
    vi.advanceTimersByTime(5000);
    retries.started(felt);
    retries.started(other);
    // The deadline is the request's, which the preloader started.
    vi.advanceTimersByTime(12_000);
    expect([hand.getAttribute(), felt.getAttribute(), other.getAttribute()]).toEqual([null, null, KD]);
    expect(started[0].dropped).toBe(true);
    expect(stalled).toEqual([QD]);
    vi.advanceTimersByTime(LET_GO);
    expect([hand.sets, felt.sets, other.sets]).toEqual([[QD], [QD], []]);
  });

  it("is not cut short by an element that shows its address later", () => {
    const { retries } = wired();
    const hand = new FakePicture(QD);
    retries.started(hand);
    vi.advanceTimersByTime(20_000 + LET_GO);
    // Forty seconds now; thirty in, the card is played to the felt.
    vi.advanceTimersByTime(30_000);
    const felt = new FakePicture(QD);
    retries.started(felt);
    vi.advanceTimersByTime(9999);
    expect([hand.getAttribute(), felt.getAttribute()]).toEqual([QD, QD]);
    vi.advanceTimersByTime(1);
    expect([hand.getAttribute(), felt.getAttribute()]).toEqual([null, null]);
  });

  it("has its address back after the moment even when a load is heard in it, which is of the request let go of", () => {
    const { retries } = wired();
    const picture = new FakePicture(QD);
    retries.started(picture);
    vi.advanceTimersByTime(20_000);
    retries.loaded(picture);
    vi.advanceTimersByTime(LET_GO);
    expect(picture.sets).toEqual([QD]);
    retries.loaded(picture);
    vi.advanceTimersByTime(600_000);
    expect(picture.sets).toEqual([QD]);
  });

  it("says which address it is to be given back, for the moment only", () => {
    const { retries } = wired();
    const picture = new FakePicture(QD);
    retries.started(picture);
    expect(retries.awaited(picture)).toBeNull();
    vi.advanceTimersByTime(20_000);
    expect(retries.awaited(picture)).toBe(QD);
    vi.advanceTimersByTime(LET_GO);
    expect(retries.awaited(picture)).toBeNull();
    retries.failed(picture);
    expect(retries.awaited(picture)).toBeNull();
  });

  it("is not asked for before the moment is over, even when every waiting picture is", () => {
    const { retries } = wired();
    const picture = new FakePicture(QD);
    retries.started(picture);
    vi.advanceTimersByTime(20_000);
    retries.retryAll();
    retries.arrived(QD);
    expect(picture.sets).toEqual([]);
    vi.advanceTimersByTime(LET_GO);
    expect(picture.sets).toEqual([QD]);
  });

  it("is not given its address back when its element is to show none by then", () => {
    const { retries } = wired();
    const picture = new FakePicture(QD);
    retries.started(picture);
    vi.advanceTimersByTime(20_000);
    retries.stopped(picture);
    vi.advanceTimersByTime(600_000);
    expect(picture.sets).toEqual([]);
    expect(picture.getAttribute()).toBeNull();
  });

  it("has a deadline of its own with another picture in the same element", () => {
    const { retries, stalled } = wired();
    const picture = new FakePicture(QD);
    retries.started(picture);
    vi.advanceTimersByTime(15_000);
    picture.show(KD);
    retries.started(picture);
    vi.advanceTimersByTime(19_999);
    expect(stalled).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(stalled).toEqual([KD]);
  });
});

describe("pictures fetched ahead", () => {
  it("start three at a time, the next as each one loads, in the order given", () => {
    const { preloader, started, urls } = wired();
    preloader.add(["a", "b", "c", "d", "e"]);
    expect(urls()).toEqual(["a", "b", "c"]);
    started[1].settled(true);
    expect(urls()).toEqual(["a", "b", "c", "d"]);
    started[0].settled(true);
    started[2].settled(true);
    started[3].settled(true);
    expect(urls()).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("are each asked for once when they load, however often they are named, and say that they have", () => {
    const { preloader, started, urls, arrived, stalled } = wired();
    preloader.add(["a", "b", "a"]);
    preloader.add(["b", "c"]);
    started.forEach((one) => one.settled(true));
    preloader.add(["a", "b", "c"]);
    vi.advanceTimersByTime(600_000);
    expect(urls()).toEqual(["a", "b", "c"]);
    expect(arrived).toEqual(["a", "b", "c"]);
    expect(stalled).toEqual([]);
  });

  it("go to the back of the line after a failure, once its wait is over", () => {
    const { preloader, started, urls } = wired(1);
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
    const { preloader, started, urls, most } = wired();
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
    const { preloader, started, urls } = wired(1);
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
    const { preloader, started, stalled, urls } = wired(1);
    preloader.add(["a", "b"]);
    vi.advanceTimersByTime(19_999);
    expect(started[0].dropped).toBe(false);
    expect(urls()).toEqual(["a"]);
    vi.advanceTimersByTime(1);
    expect(started[0].dropped).toBe(true);
    expect(stalled).toEqual(["a"]);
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

  it("drop a request when an element's deadline for the address is up first", () => {
    const { retries, preloader, started, urls } = wired(1);
    const hand = new FakePicture("a");
    retries.started(hand);
    vi.advanceTimersByTime(12_000);
    preloader.add(["a", "b"]);
    vi.advanceTimersByTime(8000);
    expect(started[0].dropped).toBe(true);
    expect(hand.getAttribute()).toBeNull();
    expect(urls()).toEqual(["a", "b"]);
  });

  it("have no deadline once they have loaded, or failed", () => {
    const { preloader, started, stalled, urls } = wired();
    preloader.add(["a", "b"]);
    started[0].settled(true);
    started[1].settled(false);
    // The failed one is asked for again after a second, and its twenty seconds count from then.
    vi.advanceTimersByTime(1000);
    expect(urls()).toEqual(["a", "b", "b"]);
    vi.advanceTimersByTime(19_999);
    expect(stalled).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(stalled).toEqual(["b"]);
  });

  it("count a picture that settles twice once", () => {
    const { preloader, started, urls } = wired(1);
    preloader.add(["a", "b", "c"]);
    started[0].settled(true);
    started[0].settled(true);
    expect(urls()).toEqual(["a", "b"]);
  });
});
