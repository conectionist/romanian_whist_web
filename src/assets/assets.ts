import manifest from "./manifest.json";

// The desktop client's commit that the pictures and fonts were imported from.
export const desktopCommit: string = manifest.desktopCommit;

const cards: Record<string, string> = manifest.cards;
const portraits: Record<string, string> = manifest.portraits;

// The cards are built into /assets, under names that hold their content's hash, where the server lets a
// browser keep a file for good. A card the browser has is then never asked about again, so no request
// stands between it and the table.
const built = import.meta.glob<string>("./cards/*", { eager: true, query: "?url", import: "default" });

function builtUrl(file: string): string {
  const url = built[`./${file}`];
  if (url === undefined) {
    throw new Error(`There is no picture at ${file}`);
  }
  return url;
}

export function cardUrl(card: string): string {
  const file = cards[card];
  if (file === undefined) {
    throw new Error(`There is no picture of the card ${card}`);
  }
  return builtUrl(file);
}

// The cards a deck can hold, the highest first: every deck holds the high cards, and only a table of
// six the threes. The twos are in no deck.
export function deckUrls(): string[] {
  const urls: string[] = [];
  for (const rank of "AKQJT9876543") {
    for (const suit of "SHDC") {
      urls.push(cardUrl(`${rank}${suit}`));
    }
  }
  return urls;
}

export const cardBackUrl: string = builtUrl(manifest.back);
export const woodUrl: string = manifest.textures.wood;
export const feltUrl: string = manifest.textures.felt;

// A portrait the catalogue does not list gets none, and the panel shows its frame empty.
export function portraitUrl(avatar: string): string | undefined {
  return portraits[avatar];
}
