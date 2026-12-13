import manifest from "./manifest.json";

// The desktop client's commit that the pictures and fonts were imported from.
export const desktopCommit: string = manifest.desktopCommit;

const cards: Record<string, string> = manifest.cards;
const portraits: Record<string, string> = manifest.portraits;

export function cardUrl(card: string): string {
  const url = cards[card];
  if (url === undefined) {
    throw new Error(`There is no picture of the card ${card}`);
  }
  return url;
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

export const cardBackUrl: string = manifest.back;
export const woodUrl: string = manifest.textures.wood;
export const feltUrl: string = manifest.textures.felt;

// A portrait the catalogue does not list gets none, and the panel shows its frame empty.
export function portraitUrl(avatar: string): string | undefined {
  return portraits[avatar];
}
