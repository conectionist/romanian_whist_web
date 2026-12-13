import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import manifest from "../../src/assets/manifest.json";
import { cardBackUrl, cardUrl, deckUrls, desktopCommit, portraitUrl } from "../../src/assets/assets";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const PUBLIC = join(ROOT, "public");
const ASSETS = join(ROOT, "src/assets");
const CATALOGUES = join(ROOT, "libs/romanian_whist_server/protocol/catalogues");

// The files the build names by their content, which the manifest lists by where they are under src/assets.
function builtFiles(): string[] {
  return [...Object.values(manifest.cards), manifest.back];
}

function publicUrls(): string[] {
  return [
    ...Object.values(manifest.portraits),
    ...Object.values(manifest.textures),
    ...Object.values(manifest.fonts).flatMap((faces) => Object.values(faces)),
  ];
}

describe("the asset manifest", () => {
  it("names the desktop commit it was imported from", () => {
    expect(desktopCommit).toMatch(/^[0-9a-f]{40}$/);
  });

  it("lists every card the protocol deals", () => {
    for (const rank of "3456789TJQKA") {
      for (const suit of "HDSC") {
        expect(cardUrl(`${rank}${suit}`)).toMatch(new RegExp(`/${rank}${suit}[^/]*\\.webp$`));
      }
    }
    // And the four twos, which no deck deals: the pictures of the sheets sit over a hand that holds one.
    for (const suit of "HDSC") {
      expect(cardUrl(`2${suit}`)).toMatch(new RegExp(`/2${suit}[^/]*\\.webp$`));
    }
    expect(Object.keys(manifest.cards)).toHaveLength(52);
    expect(cardBackUrl).toMatch(/\/back[^/]*\.svg$/);
  });

  it("gives every card an address of its own", () => {
    const urls = [...Object.keys(manifest.cards).map(cardUrl), cardBackUrl];
    expect(new Set(urls).size).toBe(53);
  });

  it("lists the cards a deck can hold, the highest first and no twos", () => {
    const urls = deckUrls();
    expect(new Set(urls).size).toBe(48);
    expect(urls.slice(0, 4).sort()).toEqual(["AC", "AD", "AH", "AS"].map(cardUrl));
    expect(urls.slice(-4).sort()).toEqual(["3C", "3D", "3H", "3S"].map(cardUrl));
    for (const suit of "HDSC") {
      expect(urls).not.toContain(cardUrl(`2${suit}`));
    }
  });

  it("has a file for every URL, and no data: URL", () => {
    for (const url of publicUrls()) {
      expect(url.startsWith("/")).toBe(true);
      expect(existsSync(join(PUBLIC, url)), url).toBe(true);
    }
    for (const file of builtFiles()) {
      expect(existsSync(join(ASSETS, file)), file).toBe(true);
    }
  });

  it("has a portrait for every avatar the server's catalogue lists", () => {
    const avatars: { id: string }[] = JSON.parse(readFileSync(join(CATALOGUES, "avatars.json"), "utf8"));
    expect(avatars.length).toBeGreaterThan(0);
    for (const { id } of avatars) {
      expect(portraitUrl(id), id).toBeDefined();
    }
    expect(portraitUrl("no-such-avatar")).toBeUndefined();
  });

  it("copies the server's catalogues", () => {
    for (const file of ["avatars.json", "player_names.json"]) {
      expect(readFileSync(join(PUBLIC, file), "utf8"), file).toBe(readFileSync(join(CATALOGUES, file), "utf8"));
    }
  });

  it("ships a licence with each font", () => {
    for (const faces of Object.values(manifest.fonts)) {
      const directory = dirname(Object.values(faces)[0]);
      expect(existsSync(join(PUBLIC, directory, "OFL.txt")), directory).toBe(true);
    }
  });

  it("keeps the first load under the budget", () => {
    const size = (name: string) => statSync(join(name.startsWith("/") ? PUBLIC : ASSETS, name)).size;
    const largest = (urls: string[], n: number) =>
      urls
        .map(size)
        .sort((a, b) => b - a)
        .slice(0, n)
        .reduce((sum, bytes) => sum + bytes, 0);
    const fonts = Object.values(manifest.fonts).flatMap((faces) => Object.values(faces));
    const total =
      fonts.map(size).reduce((sum, bytes) => sum + bytes, 0) +
      Object.values(manifest.textures).map(size).reduce((sum, bytes) => sum + bytes, 0) +
      size(manifest.back) +
      // The whole deck, which the page fetches when a table opens. The twos are in no deck.
      Object.entries(manifest.cards)
        .filter(([card]) => !card.startsWith("2"))
        .map(([, file]) => size(file))
        .reduce((sum, bytes) => sum + bytes, 0) +
      largest(Object.values(manifest.portraits), 6);
    expect(total).toBeLessThan(2 * 1024 * 1024);
  });
});
