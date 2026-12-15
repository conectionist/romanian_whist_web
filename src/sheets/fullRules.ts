import { el } from "../dom/el";
import { t } from "../i18n/t";
import { deckRanks } from "./deck";

// The full rules, src/ui/RulesSheet.cpp: a complete rulebook for someone who does not know the game. It describes the
// usual game, whatever the table's settings.

export type TextKind = "heading" | "subheading" | "paragraph" | "strong" | "bullet" | "numbered";

// A block of the full rules. A term leads its text in bold, as "Exception:" does, and the deck is the table of the
// cards used for each number of players.
export type Block = { kind: TextKind; text: string; term?: string } | { kind: "deck" };

// A function, since a string is translated only once the language is known. Each text is translated where it is written, by
// its literal, which is how a missing translation is found.
export function fullRules(): Block[] {
  return [
    { kind: "heading", text: t("rulessheet", "1. Overview") },
    { kind: "paragraph", text: t("rulessheet", "Whist is a card game for 2 to 6 players, played with an ordinary pack of cards.") },
    { kind: "paragraph", text: t("rulessheet", "Which cards of each suit are used depends on the number of players:") },
    { kind: "deck" },
    { kind: "paragraph", text: t("rulessheet", "So the pack holds eight cards for each player.") },

    { kind: "heading", text: t("rulessheet", "2. How the game goes") },
    { kind: "paragraph", text: t("rulessheet", "The game is played over several rounds. How many depends on the number of players.") },
    { kind: "paragraph", text: t("rulessheet", "The rounds come in this order:") },
    { kind: "numbered", term: t("rulessheet", "The 1-card rounds:"), text: t("rulessheet", "as many rounds as there are players.") },
    { kind: "numbered", term: t("rulessheet", "The rising rounds:"), text: t("rulessheet", "one round each of 2, 3, 4, 5, 6 and 7 cards.") },
    { kind: "numbered", term: t("rulessheet", "The 8-card rounds:"), text: t("rulessheet", "as many rounds as there are players.") },
    { kind: "numbered", term: t("rulessheet", "The falling rounds:"), text: t("rulessheet", "one round each of 7, 6, 5, 4, 3 and 2 cards.") },
    { kind: "numbered", term: t("rulessheet", "The last 1-card rounds:"), text: t("rulessheet", "again as many rounds as there are players.") },
    { kind: "numbered", term: t("rulessheet", "Forehead and Hidden (optional):"), text: t("rulessheet", "two more rounds, in which each player gets one card.") },
    { kind: "paragraph", text: t("rulessheet", "For example, with 4 players the rounds go:") },
    { kind: "strong", text: t("rulessheet", "1, 1, 1, 1 → 2, 3, 4, 5, 6, 7 → 8, 8, 8, 8 → 7, 6, 5, 4, 3, 2 → 1, 1, 1, 1 → Forehead → Hidden") },

    { kind: "subheading", text: t("rulessheet", "2.1. Seeing the cards") },
    { kind: "paragraph", text: t("rulessheet", "Normally each player sees only their own cards. Nobody can see anyone else's.") },
    { kind: "paragraph", text: t("rulessheet", "There are two exceptions:") },
    { kind: "bullet", term: t("rulessheet", "Forehead:"), text: t("rulessheet", "each player holds their card to their forehead, so that all the other players can see it, but not its owner. In other words, each player sees everyone else's card but not their own.") },
    { kind: "bullet", term: t("rulessheet", "Hidden:"), text: t("rulessheet", "nobody looks at any card. Everyone plays without knowing which card they hold.") },

    { kind: "heading", text: t("rulessheet", "3. Playing a round") },
    { kind: "subheading", text: t("rulessheet", "3.1. Dealing and trump") },
    { kind: "paragraph", text: t("rulessheet", "At the start of each round, every player is dealt cards at random. Each gets as many cards as the round's number: in the round of 3, for example, each player gets 3 cards.") },
    { kind: "paragraph", text: t("rulessheet", "After the deal, the top card of the pack is turned face up. Its suit is trump for that round.") },
    { kind: "paragraph", term: t("rulessheet", "Exception:"), text: t("rulessheet", "the 8-card rounds have no trump, because the whole pack is dealt.") },

    { kind: "subheading", text: t("rulessheet", "3.2. Bidding") },
    { kind: "paragraph", text: t("rulessheet", "Before play begins, each player estimates how many tricks they will win with the cards they were dealt.") },
    { kind: "paragraph", text: t("rulessheet", "This estimate is called a bid. It is written on the score sheet, which keeps track of the bids and the scores.") },
    { kind: "paragraph", text: t("rulessheet", "The players announce their bids one at a time, in the order set for the round.") },
    { kind: "paragraph", text: t("rulessheet", "The last player to bid may not make the bids add up to the number of tricks in the round, so at least one player will miss their bid.") },

    { kind: "subheading", text: t("rulessheet", "3.3. What does it mean to win a trick?") },
    { kind: "paragraph", text: t("rulessheet", "Each round is split into tricks, as many as the cards each player was dealt:") },
    { kind: "bullet", text: t("rulessheet", "The round of 1 has a single trick.") },
    { kind: "bullet", text: t("rulessheet", "The round of 2 has two tricks.") },
    { kind: "bullet", text: t("rulessheet", "The round of 3 has three tricks.") },
    { kind: "bullet", text: t("rulessheet", "…") },
    { kind: "bullet", text: t("rulessheet", "The round of 8 has eight tricks.") },
    { kind: "paragraph", text: t("rulessheet", "In each trick, one player starts by playing a card of their choice.") },
    { kind: "paragraph", text: t("rulessheet", "The others then play one card each, in turn, by these rules:") },
    { kind: "numbered", term: t("rulessheet", "Follow suit:"), text: t("rulessheet", "if you hold at least one card of the suit of the first card played, you must play a card of that suit.") },
    { kind: "numbered", term: t("rulessheet", "Play trump:"), text: t("rulessheet", "if you hold no card of the suit of the first card played but you hold a trump, you must play a trump.") },
    { kind: "numbered", term: t("rulessheet", "Free choice:"), text: t("rulessheet", "if you hold neither a card of that suit nor a trump, you may play any card you like.") },

    { kind: "subheading", text: t("rulessheet", "3.4. Who wins the trick?") },
    { kind: "paragraph", text: t("rulessheet", "When every player has played a card, the trick is won:") },
    { kind: "bullet", text: t("rulessheet", "if at least one player played a trump, by whoever played the highest trump;") },
    { kind: "bullet", text: t("rulessheet", "if nobody played a trump, by whoever played the highest card of the suit of the first card played.") },
    { kind: "paragraph", term: t("rulessheet", "Example:"), text: t("rulessheet", "if the first card played is the 10 of diamonds, the trick goes to whoever played the highest diamond, as long as nobody played a trump.") },

    { kind: "subheading", text: t("rulessheet", "3.5. The order of the cards") },
    { kind: "paragraph", text: t("rulessheet", "The cards rank in the usual order, from highest to lowest:") },
    { kind: "strong", text: t("rulessheet", "A > K > Q > J > 10 > 9 > 8 > 7 > 6 > 5 > 4 > 3") },

    { kind: "subheading", text: t("rulessheet", "3.6. Playing on") },
    { kind: "paragraph", text: t("rulessheet", "The player who wins the trick takes all the cards played and puts them in a pile in front of them.") },
    { kind: "paragraph", text: t("rulessheet", "They then start the next trick, with a card of their choice.") },
    { kind: "paragraph", text: t("rulessheet", "The round goes on like this until no player has a card left.") },

    { kind: "heading", text: t("rulessheet", "4. Scoring") },
    { kind: "paragraph", text: t("rulessheet", "At the end of each round, each player says how many tricks they won, and that number is compared with their bid.") },
    { kind: "paragraph", text: t("rulessheet", "The points are worked out like this:") },
    { kind: "bullet", term: t("rulessheet", "Exact bid:"), text: t("rulessheet", "the player scores 5 points, plus the number of tricks they bid.") },
    { kind: "bullet", term: t("rulessheet", "Missed bid:"), text: t("rulessheet", "the player loses the difference between the tricks they bid and the tricks they won.") },
    { kind: "paragraph", text: t("rulessheet", "Examples:") },
    { kind: "bullet", text: t("rulessheet", "You bid 2 and won 2 tricks: you score 5 + 2 = 7 points.") },
    { kind: "bullet", text: t("rulessheet", "You bid 3 and won 1 trick: you lose 2 points.") },
    { kind: "bullet", text: t("rulessheet", "You bid 1 and won 4 tricks: you lose 3 points.") },
    { kind: "paragraph", term: t("rulessheet", "Runs:"), text: t("rulessheet", "five exact bids in a row earn a bonus of 10 points, and five missed bids in a row cost 10 points. After a bonus or a penalty, the count starts again. The 1-card rounds neither add to a run nor break one.") },
    { kind: "paragraph", text: t("rulessheet", "The points are added to the player's total, or taken from it.") },

    { kind: "heading", text: t("rulessheet", "5. Who starts") },
    { kind: "paragraph", text: t("rulessheet", "One player starts the first round: they bid first and play the first card.") },
    { kind: "paragraph", text: t("rulessheet", "Each round after that is started by the next player round the table, so the start passes from player to player for the whole game.") },

    { kind: "heading", text: t("rulessheet", "6. The winner") },
    { kind: "paragraph", text: t("rulessheet", "When all the rounds have been played, the player with the most points wins.") },
  ];
}

const PLAYERS = [2, 3, 4, 5, 6];

function deckTable(): HTMLElement {
  const heading = (text: string) => el("th", { attrs: { scope: "col" }, text });
  return el(
    "table",
    { class: "rules-deck" },
    el("thead", {}, el("tr", {}, heading(t("rulessheet", "Players")), heading(t("rulessheet", "Cards used from each suit")))),
    el("tbody", {}, ...PLAYERS.map((seats) => el("tr", {}, el("td", { text: String(seats) }), el("td", { text: deckRanks(seats) })))),
  );
}

const TAGS = { heading: "h3", subheading: "h4", paragraph: "p", strong: "p", bullet: "li", numbered: "li" } as const;

function blockElement(block: Block): HTMLElement {
  if (block.kind === "deck") {
    return deckTable();
  }
  const lead = block.kind === "strong" ? block.text : block.term;
  const rest = block.kind === "strong" ? undefined : block.text;
  return el(TAGS[block.kind], {}, lead !== undefined && el("strong", { text: lead }), lead !== undefined && rest !== undefined && " ", rest);
}

// The rules as elements, with the items that follow one another in one list.
export function fullRulesElement(): HTMLElement {
  const root = el("div", { class: "sheet-body full-rules" });
  let list: HTMLElement | null = null;
  for (const block of fullRules()) {
    const tag = block.kind === "bullet" ? "ul" : block.kind === "numbered" ? "ol" : null;
    if (tag === null) {
      list = null;
      root.append(blockElement(block));
      continue;
    }
    if (list === null || list.localName !== tag) {
      list = el(tag);
      root.append(list);
    }
    list.append(blockElement(block));
  }
  return root;
}
