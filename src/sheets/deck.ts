import { t } from "../i18n/t";

// The deck a table of so many players uses, as both views of the rules name it: ranks are indexes into
// 2 3 4 5 6 7 8 9 10 J Q K A.

const ACE = 12;

// The lowest rank in an N-player deck: two ranks per player down from the Ace, so Jack, 9, 7, 5 and 3 for two to six
// players.
export function lowestRank(seats: number): number {
  return Math.min(Math.max(ACE - (2 * seats - 1), 0), ACE);
}

// "Jack", "9": a rank as the deck line reads it.
export function rankName(rank: number): string {
  switch (rank) {
    case 9:
      return t("rulessheet", "Jack");
    case 10:
      return t("rulessheet", "Queen");
    case 11:
      return t("rulessheet", "King");
    case ACE:
      return t("rulessheet", "Ace");
    default:
      return String(rank + 2);
  }
}

// "A, K, Q, J, 10, 9": every rank in the deck, the highest first, by the letters on the cards.
export function deckRanks(seats: number): string {
  const ranks: string[] = [];
  for (let rank = ACE; rank >= lowestRank(seats); rank--) {
    ranks.push(rank < 9 ? String(rank + 2) : "JQKA"[rank - 9]);
  }
  return ranks.join(", ");
}
