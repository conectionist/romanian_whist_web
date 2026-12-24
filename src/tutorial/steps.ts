import { t } from "../i18n/t";
import type { Card } from "../net/protocol";
import type { EventKind } from "./messages";

// The coach's 45 steps as data: what starts each, what it lights and rings, what ends it, and its words.

// Something on the screen a step can light, by name; the layer turns each into a rectangle.
export type Part =
  | "hand"
  | "handCard"
  | "bidStrip"
  | "bidButton"
  | "trump"
  | "playerCard"
  | "openCards"
  | "openCard"
  | "tableCard"
  | "tableCards"
  | "leadMark"
  | "roundPanel"
  | "cardsDealt"
  | "scoreboard"
  | "runColumn"
  | "trickPanel"
  | "lastTrickButton"
  | "lastTrickSheet"
  | "lastTrickClose"
  | "roundResults"
  | "roundRow"
  | "roundContinue"
  | "standings"
  | "finalHistory"
  | "finalNewGame"
  | "finalMainMenu"
  | "menuBar";

export interface Spot {
  part: Part;
  // A seat's panel, open cards, card on the felt or row of results; the seat that plays a card of a trick.
  seat: number;
  // For an open card and a card of your hand: the trick the card is played in, which the lesson turns into the card.
  trick: number;
  // For a bid: the number. Set when the step is shown.
  index: number;
  // For an open card and a card of your hand: the card, which the lesson says. Set when the step is shown.
  card: Card | null;
  // A gold ring round it, over the light.
  ring: boolean;
}

// How a step ends. Everything but "next" is a press the step asks for.
export type Ending = "next" | "bid" | "card" | "lastTrick" | "close" | "continue" | "finish";

export type Trigger =
  // The step before it ended.
  | { kind: "after" }
  // The game is held at this event; a seat of -1 and a trick of 0 match any.
  | { kind: "game"; event: EventKind; seat: number; trick: number }
  | { kind: "betPrompt" }
  | { kind: "cardPrompt"; trick: number }
  | { kind: "lastTrickSheet" };

// The words a step's text takes in: the names of the seats the text mentions, and the score table's headings.
export interface Words {
  seat0: string;
  seat1: string;
  seat3: string;
  bid: string;
  taken: string;
  points: string;
  run: string;
}

// What the text is worded for: a touch screen, a table with the menu bar and not the small icon buttons in its place, and the
// phone's table, whose score panel has arrows of its own.
export interface How {
  touched: boolean;
  bar: boolean;
  phone: boolean;
}

export interface StepDef {
  when: Trigger;
  ending: Ending;
  lit: Spot[];
  // The phone's table shows every score column while the step is on, which its panel leaves some out of.
  wholeScores?: boolean;
  title(words: Words): string;
  body(words: Words, how: How): string;
}

const after = (): Trigger => ({ kind: "after" });
const game = (event: EventKind, seat = -1, trick = 0): Trigger => ({ kind: "game", event, seat, trick });
const betPrompt = (): Trigger => ({ kind: "betPrompt" });
const cardPrompt = (trick: number): Trigger => ({ kind: "cardPrompt", trick });
const lastTrickSheet = (): Trigger => ({ kind: "lastTrickSheet" });

const spot = (part: Part, seat = -1, ring = false, trick = 0): Spot => ({ part, seat, trick, index: -1, card: null, ring });

const hand = () => spot("hand");
// Your card in a trick, ringed: the card is the lesson's, and its slot is found when the step is shown.
const handCard = (trick: number) => spot("handCard", 2, true, trick);
const bidStrip = () => spot("bidStrip");
const bidButton = () => spot("bidButton", -1, true);
const trump = () => spot("trump");
const player = (seat: number) => spot("playerCard", seat);
const open = (seat: number) => spot("openCards", seat);
// The card a seat plays in a trick, among its open cards.
const openCard = (seat: number, trick: number, ring = true) => spot("openCard", seat, ring, trick);
const table = (seat: number) => spot("tableCard", seat);
const tableCards = () => spot("tableCards");
const leadMark = () => spot("leadMark");
const roundPanel = () => spot("roundPanel");
// The words that say how many cards are dealt, ringed: the one thing the step is about.
const cardsDealt = () => spot("cardsDealt", -1, true);
const scoreboard = () => spot("scoreboard");
// The score table's run column, ringed: the one thing the step is about.
const runColumn = () => spot("runColumn", -1, true);
const trickPanel = () => spot("trickPanel");
const lastTrickButton = () => spot("lastTrickButton");
const lastTrickClose = () => spot("lastTrickClose", -1, true);
const roundResults = () => spot("roundResults");
const roundRow = (seat: number) => spot("roundRow", seat);
const continueButton = () => spot("roundContinue");
const standings = () => spot("standings");
const finalHistory = () => spot("finalHistory");
const finalNewGame = () => spot("finalNewGame");
const finalMainMenu = () => spot("finalMainMenu");
const menuBar = () => spot("menuBar");
const lastTrickSheetSpot = () => spot("lastTrickSheet");

// A step that ends with Next and names no ring rings everything it lights; one that names a ring, and a step that
// asks for a press, rings only that.
function ringed(steps: StepDef[]): StepDef[] {
  for (const step of steps) {
    if (step.ending === "next" && !step.lit.some((lit) => lit.ring)) {
      step.lit.forEach((lit) => (lit.ring = true));
    }
  }
  return steps;
}

export const STEPS: StepDef[] = ringed([
  // 1
  {
    when: game("gameStarted"),
    ending: "next",
    lit: [],
    title: () => t("tutorial", "Welcome!"),
    body: (_w, how) => (how.touched ? t("tutorial", "In this tutorial you will learn, step by step, how to play Romanian Whist. The tutorial tells you what to tap and goes at your pace. You can end it whenever you like with Leave tutorial.") : t("tutorial", "In this tutorial you will learn, step by step, how to play Romanian Whist. The tutorial tells you what to click and goes at your pace. You can end it whenever you like with Leave tutorial.")),
  },
  // 2
  {
    when: after(),
    ending: "next",
    lit: [player(0), player(1), player(2), player(3)],
    title: () => t("tutorial", "The players"),
    body: (w) => t("tutorial", "Romanian Whist is played by 2 to 6 players. In this tutorial there are four: %1 at the top, %2 on the right, %3 on the left, and you at the bottom. Play goes round the table clockwise: %1, %2, you, %3.", [w.seat0, w.seat1, w.seat3]),
  },
  // 3
  {
    when: after(),
    ending: "next",
    lit: [roundPanel()],
    title: () => t("tutorial", "The rounds"),
    body: () => t("tutorial", "A game has several rounds, and the number of cards each player gets is not the same in every round. With four players there are four rounds of 1 card, then one round each of 2, 3, 4, 5, 6 and 7 cards, four rounds of 8 cards, back down from 7 to 2, and four rounds of 1 again. As a rule, two special rounds follow: Forehead and Hidden. This panel shows where you are. This tutorial plays a single (demonstration) round, of 3 cards."),
  },
  // 4
  {
    when: after(),
    ending: "next",
    lit: [],
    title: () => t("tutorial", "Forehead and Hidden"),
    body: () => t("tutorial", "When a Forehead or a Hidden round is played, each player gets one card. The difference from an ordinary round is in what each player sees.\n\nForehead\nNormally, in a round of one card, you see your own card and not the other players'. In a Forehead round it is exactly the other way round: you see every other player's card, but not your own.\n\nHidden\nIn a Hidden round nobody sees any card. In effect, you play that round completely at random.\n\nThe game tells you when a Forehead or a Hidden round is played."),
  },
  // 5
  {
    when: after(),
    ending: "next",
    lit: [roundPanel(), cardsDealt()],
    title: () => t("tutorial", "The deal"),
    body: () => t("tutorial", "Each player is dealt, at random, a number of cards that depends on the round. This tutorial plays a round of 3, so each player will get 3 cards."),
  },
  // 6
  {
    when: game("roundStarted"),
    ending: "next",
    lit: [open(0), open(1), open(3)],
    title: () => t("tutorial", "Open cards, only here"),
    body: () => t("tutorial", "In a real game you see only your own cards. But in this tutorial the other players' cards are shown face up beside their names, so that you can follow what each of them does, and why."),
  },
  // 7
  {
    when: after(),
    ending: "next",
    lit: [hand()],
    title: () => t("tutorial", "Your cards"),
    body: () => t("tutorial", "These are yours: the Queen, the Jack and the 10 of clubs."),
  },
  // 8
  {
    when: after(),
    ending: "next",
    lit: [trump()],
    title: () => t("tutorial", "The trump"),
    body: () => t("tutorial", "After the cards are dealt, the top card of the pack is turned face up: in this tutorial it is the 10 of hearts. The card's suit becomes the trump for this round. So hearts are trump. A trump beats any card of another suit. The rounds of 8 have no trump, because the whole pack is dealt."),
  },
  // 9
  {
    when: after(),
    ending: "next",
    lit: [trickPanel()],
    title: () => t("tutorial", "The bids"),
    body: (w) => t("tutorial", "Once the cards are dealt and the trump is set, each player says, in turn, how many tricks they expect to win. That is their bid. Our round of 3 has three tricks, so a bid is 0, 1, 2 or 3. The aim is to win exactly as many tricks as you bid. %1 bids first.", [w.seat0]),
  },
  // 10
  {
    when: game("betPlaced", 0),
    ending: "next",
    lit: [player(0), open(0)],
    title: (w) => t("tutorial", "%1 bids 2", [w.seat0]),
    body: (w) => t("tutorial", "%1 holds two Aces and he plays first, so he feels confident: he bids 2. His bid shows under his name as 0/2: so far he has won 0 of the 2 tricks he bid.", [w.seat0]),
  },
  // 11
  {
    when: game("betPlaced", 1),
    ending: "next",
    lit: [player(1), open(1)],
    title: (w) => t("tutorial", "%1 bids 0", [w.seat1]),
    body: (w) => t("tutorial", "%1 holds a King, but %2's bid of 2 has frightened her. So she bids 0 and hopes to win no trick at all.", [w.seat1, w.seat0]),
  },
  // 12
  {
    when: betPrompt(),
    ending: "bid",
    lit: [bidStrip(), hand(), trump(), bidButton()],
    title: () => t("tutorial", "Your bid"),
    body: (_w, how) => (how.touched ? t("tutorial", "Now it is your turn. Your hand is a difficult one: three clubs, and hearts are trump. But you feel lucky, so you bid 0.\n\nTap the 0.") : t("tutorial", "Now it is your turn. Your hand is a difficult one: three clubs, and hearts are trump. But you feel lucky, so you bid 0.\n\nClick the 0, or press the 0 key.")),
  },
  // 13
  {
    when: game("betRequested", 3),
    ending: "next",
    lit: [player(3), open(3), roundPanel()],
    title: () => t("tutorial", "The bids' total and the last bidder"),
    body: (w) => t("tutorial", "The rules say that the bids may not add up to the number of tricks in the round. Because of this, the last bidder of a round usually has a restriction: they may not be allowed to bid what they want. Here %3 bids last. %1 bid 2. %2 bid 0, and you bid 0. So the bids add up to 2 + 0 + 0 = 2. The round has 3 tricks, so %3 may not bid 1. One consequence of this rule is that in every round at least one player misses their bid (they are said to have got burnt).", [w.seat0, w.seat1, w.seat3]),
  },
  // 14
  {
    when: game("betPlaced", 3),
    ending: "next",
    lit: [player(3), open(3)],
    title: (w) => t("tutorial", "%1 bids 2", [w.seat3]),
    body: (w) => t("tutorial", "%1 holds the Jack of hearts (a high trump!) and wanted to bid 1. But he may not say 1. So he takes a risk and bids 2. When you are the last to bid, the bid you may not make will be struck out.", [w.seat3]),
  },
  // 15
  {
    when: game("trickStarted", 0, 1),
    ending: "next",
    lit: [trickPanel()],
    title: () => t("tutorial", "The tricks"),
    body: (w) => t("tutorial", "Now the play. The round has three tricks. In each trick every player plays one card, in turn. The player who bid first (that is %1) leads the first trick, with any card they like. This panel follows the trick: who led, which suit, and who is winning.", [w.seat0]),
  },
  // 16
  {
    when: game("cardPlayed", 0, 1),
    ending: "next",
    lit: [table(0)],
    title: () => t("tutorial", "The first trick"),
    body: (w) => t("tutorial", "%1 leads the Ace of clubs. The first card sets the suit of the trick (here, clubs).", [w.seat0]),
  },
  // 17
  {
    when: after(),
    ending: "next",
    lit: [leadMark()],
    title: () => t("tutorial", "The gold rhombus"),
    body: () => t("tutorial", "The small gold rhombus on the table marks the player who led."),
  },
  // 18
  {
    when: game("cardRequested", 1, 1),
    ending: "next",
    lit: [open(1), openCard(1, 1), table(0)],
    title: () => t("tutorial", "Rule 1: follow suit"),
    body: (w) => t("tutorial", "If you hold a card of the suit that was led, you must play a card of that suit. %1 holds one club, the King, so she must play it.", [w.seat1]),
  },
  // 19
  {
    when: cardPrompt(1),
    ending: "card",
    lit: [hand(), handCard(1), tableCards()],
    title: () => t("tutorial", "Your turn"),
    body: (_w, how) => (how.touched ? t("tutorial", "All three of your cards are clubs, so you may play any of them.\n\nPlay the Queen: tap it, then tap it again.\n\nIn a real game, a card you may not play is dimmed, and the panel on the left says why.") : t("tutorial", "All three of your cards are clubs, so you may play any of them.\n\nPlay the Queen: click it, or press 1.\n\nThe keys 1 to 8 play your cards, counted from the left. In a real game, a card you may not play is dimmed, and the panel on the left says why.")),
  },
  // 20
  {
    when: game("cardRequested", 3, 1),
    ending: "next",
    lit: [player(3), openCard(3, 1, false), openCard(3, 2, false), table(0)],
    title: () => t("tutorial", "Suit before trump"),
    body: (w) => t("tutorial", "The rules say that when you hold both the suit that was led and a trump, you must play the suit that was led. You have no choice.\n\n%1 holds a club and a trump. He must play the 9 of clubs.", [w.seat3]),
  },
  // 21
  {
    when: game("trickWon", 0, 1),
    ending: "next",
    lit: [tableCards(), player(0)],
    title: (w) => t("tutorial", "%1 wins the trick", [w.seat0]),
    body: (w) => t("tutorial", "All four cards are clubs and nobody played a trump, so the highest club wins: %1's Ace. The cards rank Ace, King, Queen, Jack, 10, 9, 8, 7. %1 now shows 1/2: one trick won of the two he bid.", [w.seat0]),
  },
  // 22
  {
    when: after(),
    ending: "next",
    lit: [scoreboard()],
    wholeScores: true,
    title: () => t("tutorial", "The score table"),
    body: (w, how) =>
      how.phone
        ? t("tutorial", "This table shows every player's bid (%1), tricks won (%2), points (%3) and run (%4). The double arrow above it folds it away and opens it again. The single arrow shows the columns that do not fit.", [w.bid, w.taken, w.points, w.run])
        : t("tutorial", "This table shows every player's bid (%1), tricks won (%2), points (%3) and run (%4). The small tab on its edge folds it away and opens it again.", [w.bid, w.taken, w.points, w.run]),
  },
  // 23
  {
    when: game("trickStarted", 0, 2),
    ending: "lastTrick",
    lit: [lastTrickButton()],
    title: () => t("tutorial", "Last trick"),
    body: (_w, how) => (how.touched ? t("tutorial", "The cards of a finished trick are cleared away. If you missed what was played, Last trick shows it again.\n\nTap it.") : t("tutorial", "The cards of a finished trick are cleared away. If you missed what was played, Last trick shows it again.\n\nClick it.")),
  },
  // 24
  {
    when: lastTrickSheet(),
    ending: "close",
    lit: [lastTrickSheetSpot(), lastTrickClose()],
    title: () => t("tutorial", "The last trick, again"),
    body: (_w, how) => (how.touched ? t("tutorial", "Here you see who played each card and who won the trick.\n\nTap Close to go on.") : t("tutorial", "Here you see who played each card and who won the trick.\n\nClick Close to go on.")),
  },
  // 25
  {
    when: game("cardPlayed", 0, 2),
    ending: "next",
    lit: [table(0)],
    title: () => t("tutorial", "The winner leads"),
    body: (w) => t("tutorial", "The player who wins a trick leads the next one. %1 leads again, this time with the Ace of spades. So the suit is now spades.", [w.seat0]),
  },
  // 26
  {
    when: game("cardRequested", 1, 2),
    ending: "next",
    lit: [open(1), openCard(1, 2)],
    title: (w) => t("tutorial", "%1 follows suit", [w.seat1]),
    body: (w) => t("tutorial", "%1 holds one spade, the 9. She must play it.", [w.seat1]),
  },
  // 27
  {
    when: cardPrompt(2),
    ending: "card",
    lit: [hand(), handCard(2), trump(), tableCards()],
    title: () => t("tutorial", "Rules 2 and 3"),
    body: (_w, how) => (how.touched ? t("tutorial", "You have no spade. Rule 2: with no card of the suit that was led, you must play a trump. With no trump either (that is, no heart), rule 3 applies: you may play any card you like.\n\nPlay the Jack of clubs: tap it, then tap it again.") : t("tutorial", "You have no spade. Rule 2: with no card of the suit that was led, you must play a trump. With no trump either (that is, no heart), rule 3 applies: you may play any card you like.\n\nPlay the Jack of clubs: click it, or press 1.")),
  },
  // 28
  {
    when: game("cardRequested", 3, 2),
    ending: "next",
    lit: [open(3), openCard(3, 2)],
    title: (w) => t("tutorial", "%1 must play his trump", [w.seat3]),
    body: (w) => t("tutorial", "%1 has no spade either, but he does hold a trump. Rule 2 leaves him no choice: he must play the Jack of hearts.", [w.seat3]),
  },
  // 29
  {
    when: game("trickWon", 3, 2),
    ending: "next",
    lit: [tableCards(), player(3)],
    title: (w) => t("tutorial", "%1 wins with a trump", [w.seat3]),
    body: (w) => t("tutorial", "A trump beats every card of another suit, even an Ace. %1 played the only trump, so the trick is his. When several trumps are played, the highest one wins.", [w.seat3]),
  },
  // 30
  {
    when: game("trickStarted", 3, 3),
    ending: "next",
    lit: [open(0), open(1), open(3), hand()],
    title: () => t("tutorial", "The last trick of the round"),
    body: (w) => t("tutorial", "%1 won, so %1 leads. Everyone has a single card left, so nobody has a choice.", [w.seat3]),
  },
  // 31
  {
    when: game("cardPlayed", 3, 3),
    ending: "next",
    lit: [table(3)],
    title: (w) => t("tutorial", "%1 leads the 8 of diamonds", [w.seat3]),
    body: (w) => t("tutorial", "The suit of this trick is diamonds. %2 is next.", [w.seat0]),
  },
  // 32
  {
    when: game("cardPlayed", 0, 3),
    ending: "next",
    lit: [tableCards(), player(0)],
    title: (w) => t("tutorial", "%1 plays the 7 of diamonds", [w.seat0]),
    body: (w) => t("tutorial", "It is a diamond, so he follows suit, but it is lower than %2's 8. %1 needed two tricks and has only one: he will miss his bid.", [w.seat0, w.seat3]),
  },
  // 33
  {
    when: game("cardPlayed", 1, 3),
    ending: "next",
    lit: [tableCards(), player(1)],
    title: (w) => t("tutorial", "%1 plays the 9 of diamonds", [w.seat1]),
    body: () => t("tutorial", "Her 9 is the highest diamond so far. She bid 0, so this is a trick she does not want."),
  },
  // 34
  {
    when: cardPrompt(3),
    ending: "card",
    lit: [hand(), handCard(3), tableCards()],
    title: () => t("tutorial", "Your last card"),
    body: () => t("tutorial", "Diamonds were led. You have no diamond and no trump, so you may play any card. Here it makes no difference, because you have only one card left. But it is good to know for later.\n\nPlay the 10 of clubs."),
  },
  // 35
  {
    when: game("trickWon", 1, 3),
    ending: "next",
    lit: [tableCards(), player(1)],
    title: (w) => t("tutorial", "%1 wins with the 9 of diamonds", [w.seat1]),
    body: (w) => t("tutorial", "Your 10 is higher than %1's 9, but it does not win: it is a club, and diamonds were led. Only a card of the led suit, or a trump, can win a trick. The 9 is the highest diamond on the table.", [w.seat1]),
  },
  // 36
  {
    when: game("roundScored"),
    ending: "next",
    lit: [roundResults()],
    title: () => t("tutorial", "The round's results"),
    body: () => t("tutorial", "The round is over. Each player's tricks are now compared with their bid."),
  },
  // 37
  {
    when: after(),
    ending: "next",
    lit: [roundRow(2)],
    title: () => t("tutorial", "An exact bid"),
    body: () => t("tutorial", "You bid 0 and won 0 tricks: you made exactly what you said. An exact bid scores 5 points, plus the bid: 5 + 0 = 5."),
  },
  // 38
  {
    when: after(),
    ending: "next",
    lit: [roundRow(0), roundRow(3)],
    title: () => t("tutorial", "A missed bid"),
    body: (w) => t("tutorial", "%1 and %2 each bid 2 and won 1. A missed bid loses the difference between the bid and the tricks won: each loses 1 point.", [w.seat0, w.seat3]),
  },
  // 39
  {
    when: after(),
    ending: "next",
    lit: [roundRow(1)],
    title: () => t("tutorial", "Too many is a miss too"),
    body: (w) => t("tutorial", "%1 bid 0 but won a trick. Winning more than you bid is a miss just like winning fewer: she loses 1 point as well.", [w.seat1]),
  },
  // 40
  {
    when: after(),
    ending: "continue",
    lit: [continueButton()],
    title: () => t("tutorial", "Continue"),
    body: (_w, how) => (how.touched ? t("tutorial", "In a game, the results stay up until you tap Continue.\n\nTap it now.") : t("tutorial", "In a game, the results stay up until you click Continue.\n\nClick it now.")),
  },
  // 41
  {
    when: game("roundComplete"),
    ending: "next",
    lit: [scoreboard(), runColumn()],
    wholeScores: true,
    title: () => t("tutorial", "Runs"),
    body: () => t("tutorial", "The points add up from round to round. Five exact bids in a row earn 10 points (this is called a bonus), and five misses in a row cost 10 (this is called a penalty); the 1-card rounds do not count for this. Each new round is started by the next player round the table."),
  },
  // 42
  {
    when: game("gameOver"),
    ending: "next",
    lit: [standings()],
    title: () => t("tutorial", "The winner"),
    body: () => t("tutorial", "When every round has been played, the player with the most points wins. With 5 points against −1, that is you. Lady Luck was on your side."),
  },
  // 43
  {
    when: after(),
    ending: "next",
    lit: [finalHistory()],
    title: () => t("tutorial", "Round history"),
    body: (_w, how) =>
      how.bar
        ? t("tutorial", "Round history lists every round of the game: each player's bid, tricks and score. It opens from here, and during a game from the button at the top left of the table.")
        : t("tutorial", "Round history lists every round of the game: each player's bid, tricks and score. It opens from here, and during a game from the second button at the top left."),
  },
  // 44
  {
    when: after(),
    ending: "next",
    lit: [menuBar()],
    title: () => t("tutorial", "The menus"),
    body: (_w, how) =>
      how.bar
        ? t("tutorial", "In the bar at the top you can open Settings, where you choose how fast the others play, and the Rules, where everything you have learned here is written in full. Exit (or the Esc key) pauses the game.")
        : t("tutorial", "The first button at the top left pauses the game. From there you can open Settings, where you choose how fast the others play, and the Rules, where everything you have learned here is written in full."),
  },
  // 45
  {
    when: after(),
    ending: "finish",
    lit: [finalNewGame(), finalMainMenu()],
    title: () => t("tutorial", "You are ready"),
    body: () => t("tutorial", "That is the whole game.\n\nNew Game sets up a real one; Main menu takes you back."),
  },

]);
