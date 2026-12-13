import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Preloader, Retries, retryWait, type Picture } from "../../src/dom/pictures";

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

  show(url: string): void {
    this.src = url;
  }
}

describe("the wait before a failed picture is asked for again", () => {
  it("doubles from a second, and stops at half a minute", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 20].map(retryWait)).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
  });
});

describe("a picture whose request failed", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("is asked for again, at the same address, after the wait", () => {
    const retries = new Retries();
    const picture = new FakePicture("/cards/QD.webp");
    retries.failed(picture);
    vi.advanceTimersByTime(999);
    expect(picture.sets).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(picture.sets).toEqual(["/cards/QD.webp"]);
  });

  it("waits longer each time it fails again, for as long as it fails", () => {
    const retries = new Retries();
    const picture = new FakePicture("/cards/QD.webp");
    for (const wait of [1000, 2000, 4000, 8000, 16000, 30000, 30000]) {
      retries.failed(picture);
      const before = picture.sets.length;
      vi.advanceTimersByTime(wait - 1);
      expect(picture.sets.length, `${wait} ms`).toBe(before);
      vi.advanceTimersByTime(1);
      expect(picture.sets.length, `${wait} ms`).toBe(before + 1);
    }
  });

  it("is left alone once it has loaded, and starts from a second if it ever fails again", () => {
    const retries = new Retries();
    const picture = new FakePicture("/cards/QD.webp");
    retries.failed(picture);
    vi.advanceTimersByTime(1000);
    retries.failed(picture);
    retries.loaded(picture);
    vi.advanceTimersByTime(60000);
    expect(picture.sets).toHaveLength(1);

    retries.failed(picture);
    vi.advanceTimersByTime(1000);
    expect(picture.sets).toHaveLength(2);
  });

  it("is not asked for when its element shows another picture by then", () => {
    const retries = new Retries();
    const picture = new FakePicture("/cards/QD.webp");
    retries.failed(picture);
    picture.show("/cards/back.svg");
    vi.advanceTimersByTime(60000);
    expect(picture.sets).toEqual([]);
  });

  it("starts from a second for another picture in the same element", () => {
    const retries = new Retries();
    const picture = new FakePicture("/cards/QD.webp");
    retries.failed(picture);
    vi.advanceTimersByTime(1000);
    retries.failed(picture);
    picture.show("/cards/KD.webp");
    retries.failed(picture);
    vi.advanceTimersByTime(1000);
    expect(picture.sets).toEqual(["/cards/QD.webp", "/cards/KD.webp"]);
  });

  it("is asked for at once when every failed picture is, and only once", () => {
    const retries = new Retries();
    const failed = new FakePicture("/cards/QD.webp");
    const fine = new FakePicture("/cards/KD.webp");
    retries.failed(failed);
    retries.failed(fine);
    retries.loaded(fine);
    retries.retryAll();
    expect(failed.sets).toEqual(["/cards/QD.webp"]);
    expect(fine.sets).toEqual([]);
    vi.advanceTimersByTime(60000);
    expect(failed.sets).toHaveLength(1);
  });

  it("is nothing to ask for with no address", () => {
    const retries = new Retries();
    const picture = new FakePicture(null);
    retries.failed(picture);
    vi.advanceTimersByTime(60000);
    expect(picture.sets).toEqual([]);
  });
});

describe("pictures fetched ahead", () => {
  function preloading(atOnce?: number) {
    const started: { url: string; settled: () => void }[] = [];
    const preloader = new Preloader((url, settled) => started.push({ url, settled }), atOnce);
    return { preloader, started, urls: () => started.map((one) => one.url) };
  }

  it("start three at a time, the next as each one settles, in the order given", () => {
    const { preloader, started, urls } = preloading();
    preloader.add(["a", "b", "c", "d", "e"]);
    expect(urls()).toEqual(["a", "b", "c"]);
    started[1].settled();
    expect(urls()).toEqual(["a", "b", "c", "d"]);
    started[0].settled();
    started[2].settled();
    started[3].settled();
    expect(urls()).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("are each asked for once, however often they are named", () => {
    const { preloader, started, urls } = preloading();
    preloader.add(["a", "b", "a"]);
    preloader.add(["b", "c"]);
    started.forEach((one) => one.settled());
    preloader.add(["a", "b", "c"]);
    expect(urls()).toEqual(["a", "b", "c"]);
  });

  it("count a picture that settles twice once: it fails, and loads when it is asked for again", () => {
    const { preloader, started, urls } = preloading(1);
    preloader.add(["a", "b", "c"]);
    started[0].settled();
    started[0].settled();
    expect(urls()).toEqual(["a", "b"]);
  });
});
