import { el, stamp, setText } from "../dom/el";
import { emphasised, renderRuns, textOf, type Line, type Run } from "../dom/runs";
import { t } from "../i18n/t";
import { translateGendered, translateSentence, type Gendered, type Sentence } from "../i18n/person";
import type { Gender, Suit } from "../net/protocol";
import type { PlayedCardView, TableModel } from "../play/model";
import { cardLabel, suitOf, suitSymbol, type HandEntry } from "./cards";
import { leadSeat } from "./geometry/trick";
import { DASH } from "./hudText";
import type { Size } from "./space";

// The trick panel, src/table/TrickPanelItem.cpp: what the trick is, who leads it and who is
// winning, and the one sentence that says what is being asked of you now.

// The two lines that name a seat and agree with it in Romanian: "Ana e prima", "Bogdan e primul",
// "Tu ești primul". One English sentence each, filed four times for the translator.
const LEADER: Sentence = {
  context: "trickpanel",
  others: {
    male: { source: "Leader: %1", comment: "about a man" },
    female: { source: "Leader: %1", comment: "about a woman" },
  },
  yours: {
    male: { source: "Leader: %1", comment: "about you, a man" },
    female: { source: "Leader: %1", comment: "about you, a woman" },
  },
};

const FIRST_TO_BID: Sentence = {
  context: "trickpanel",
  others: {
    male: { source: "First to bid: %1", comment: "about a man" },
    female: { source: "First to bid: %1", comment: "about a woman" },
  },
  yours: {
    male: { source: "First to bid: %1", comment: "about you, a man" },
    female: { source: "First to bid: %1", comment: "about you, a woman" },
  },
};

export interface Fields {
  title: string;
  rows: Line[];
  prompt: Line;
}

// What the trick panel tells you when it is your turn to play. The suit is its symbol where it is shown,
// and its name where it is said.
export function yourTurn(blind: boolean, entries: readonly HandEntry[], leadSuit: Suit | null, suitWord: (suit: Suit) => string = suitSymbol): string {
  // A blind round has nothing to explain: there is one card, it is face down, and it is forced.
  if (blind) {
    return t("trickpanel", "Your turn.");
  }
  // Nothing played yet, so there is no suit to follow and every card is legal.
  if (leadSuit === null) {
    return t("trickpanel", "Your turn. You lead.");
  }
  // Restricted means an illegal card in the hand, asked of the entries rather than inferred from
  // the lead suit: a player void in it with no trump may play anything.
  if (!entries.some((entry) => !entry.legal)) {
    return t("trickpanel", "Your turn. Any card.");
  }
  const lead = suitWord(leadSuit);
  // Restricted to the lead suit, or, void in it, to the trumps. The legal cards say which.
  if (entries.some((entry) => entry.legal && suitOf(entry.card) === leadSuit)) {
    return t("trickpanel", "Your turn. You must follow %1.", [lead]);
  }
  return t("trickpanel", "Your turn. No %1, you must trump.", [lead]);
}

// The panel's text for the table as it stands. A line with a name in it is kept to one line, the
// name giving way.
export function fieldsFor(model: TableModel): Fields {
  const seatName = (seat: number): string => {
    if (seat === model.humanSeat) {
      return t("trickpanel", "You");
    }
    return model.seats[seat]?.name ?? "";
  };
  const name = (seat: number): Run => ({ text: seatName(seat), elide: true });

  const yoursActive = model.humanSeat >= 0 && model.activeSeat === model.humanSeat;
  const anotherActive = model.activeSeat >= 0 && !yoursActive;
  // A seat a computer player holds for someone who went away is played by it, not by them.
  const thinking = (): Line =>
    model.seats[model.activeSeat]?.presence === "replaced"
      ? emphasised(t("trickpanel", "Computer playing for %1"), [{ text: seatName(model.activeSeat), elide: true }], false)
      : emphasised(t("trickpanel", "%1 is thinking…"), [{ text: seatName(model.activeSeat), elide: true }], false);

  if (model.phase === "roundScored") {
    return { title: t("trickpanel", "Round over"), rows: [], prompt: [{ text: t("trickpanel", "Scores are in.") }] };
  }
  if (model.phase === "gameOver") {
    return { title: t("trickpanel", "Game over"), rows: [], prompt: [{ text: t("trickpanel", "Final scores are in.") }] };
  }

  if (model.phase !== "playing") {
    const fields: Fields = { title: t("trickpanel", "Bidding"), rows: [], prompt: [] };
    const first = model.seats.findIndex((seat) => seat.bidOrder === 1);
    if (first >= 0) {
      fields.rows.push(emphasised(translateSentence(FIRST_TO_BID, model, first), [name(first)]));
    }
    if (yoursActive) {
      fields.prompt = [{ text: t("trickpanel", "Your bid. How many tricks?") }];
    } else if (anotherActive) {
      fields.prompt = thinking();
    }
    return fields;
  }

  // The play. Trick 0 is "dealt and bid, nothing played yet", which the server reports between the
  // last bid and the first trick: that trick is the first.
  const trick = Math.min(Math.max(model.trickNumber, 1), Math.max(model.trickCount, 1));
  const fields: Fields = {
    title: t("trickpanel", "Trick %1 of %2", [trick, model.trickCount]),
    rows: [],
    prompt: [],
  };

  // Who leads, by the lead mark's own rule.
  const leader = leadSeat(model.phase, model.seats.length, model.table, model.leadSeat);
  if (leader !== null) {
    const row = emphasised(translateSentence(LEADER, model, leader), [name(leader)]);
    if (model.leadSuit !== null) {
      row.push({ text: ` · ${t("trickpanel", "Led %1", [suitSymbol(model.leadSuit)])}` });
    }
    fields.rows.push(row);
  }

  // Who is winning: the server's ranking, from the first card on, though the felt rings the winner
  // only from the second.
  const winning: PlayedCardView | undefined = model.table.find((played) => played.winning);
  if (winning === undefined) {
    fields.rows.push(emphasised(t("trickpanel", "Winning: %1"), [{ text: DASH }]));
  } else {
    fields.rows.push(
      emphasised(t("trickpanel", "Winning: %1"), [name(winning.seat), { text: `, ${cardLabel(winning.card)}` }]),
    );
  }

  const trickFull = model.seats.length > 0 && model.table.length >= model.seats.length;
  const yourPrompt = model.prompt?.kind === "play" ? model.prompt : null;

  if (trickFull && winning !== undefined) {
    if (winning.seat === model.humanSeat) {
      fields.prompt = [{ text: t("trickpanel", "You win the trick.") }];
    } else {
      fields.prompt = emphasised(t("trickpanel", "%1 wins the trick."), [name(winning.seat)], false);
    }
  } else if (yourPrompt !== null) {
    fields.prompt = [{ text: yourTurn(yourPrompt.blind, model.hand.entries, model.leadSuit) }];
  } else if (yoursActive) {
    // Asked, and the prompt not here yet: it arrives a moment after the message that names your seat.
    fields.prompt = [{ text: t("trickpanel", "Your turn.") }];
  } else if (anotherActive) {
    fields.prompt = thinking();
  }
  return fields;
}

// Everything the panel can say of these players, as the widest it gets: each sentence about a seat with that seat's name in
// it, in each gender it agrees with, and a title, two rows and a prompt each time.
function widestFields(seats: readonly { name: string; gender: Gender }[]): Fields[] {
  const card = ", 10\u2666";
  const suit = suitSymbol("H");
  const title = t("trickpanel", "Trick %1 of %2", [10, 10]);
  const fixed: Line[] = [
    [{ text: t("trickpanel", "You win the trick.") }],
    [{ text: t("trickpanel", "Your turn. You must follow %1.", [suit]) }],
    [{ text: t("trickpanel", "Your turn. No %1, you must trump.", [suit]) }],
    [{ text: t("trickpanel", "Your turn. You lead.") }],
    [{ text: t("trickpanel", "Your turn. Any card.") }],
    [{ text: t("trickpanel", "Your bid. How many tricks?") }],
    [{ text: t("trickpanel", "Final scores are in.") }],
  ];
  const fields: Fields[] = fixed.map((prompt) => ({ title, rows: [[{ text: t("trickpanel", "Winning: %1", [DASH]) }], [{ text: DASH }]], prompt }));
  for (const { name, gender } of seats) {
    const run: Run = { text: name, elide: true };
    const leader = (variants: Gendered): Line => [
      ...emphasised(translateGendered("trickpanel", variants, gender), [run]),
      { text: ` \u00b7 ${t("trickpanel", "Led %1", [suit])}` },
    ];
    const bidFirst = (variants: Gendered): Line => emphasised(translateGendered("trickpanel", variants, gender), [run]);
    const winning = emphasised(t("trickpanel", "Winning: %1"), [run, { text: card }]);
    const prompts: Line[] = [
      emphasised(t("trickpanel", "%1 wins the trick."), [run], false),
      emphasised(t("trickpanel", "%1 is thinking\u2026"), [run], false),
      emphasised(t("trickpanel", "Computer playing for %1"), [run], false),
    ];
    for (const prompt of prompts) {
      fields.push({ title, rows: [leader(LEADER.others), winning], prompt });
      fields.push({ title, rows: [leader(LEADER.yours), winning], prompt });
      fields.push({ title: t("trickpanel", "Bidding"), rows: [bidFirst(FIRST_TO_BID.others), bidFirst(FIRST_TO_BID.yours)], prompt });
    }
  }
  return fields;
}

export class TrickPanel {
  readonly element: HTMLElement;
  private readonly title = el("div", { class: "tp-title" });
  private readonly rows = el("div", { class: "tp-rows" });
  private readonly prompt = el("div", { class: "tp-prompt" });
  private last = "";

  constructor() {
    this.element = el("div", { class: "panel trickpanel" }, this.title, this.rows, this.prompt);
    stamp(this.element);
  }

  update(model: TableModel): void {
    this.show(fieldsFor(model));
  }

  // Leaves out the last line, which says whose turn it is or what to do.
  setBrief(brief: boolean): void {
    this.element.classList.toggle("brief", brief);
  }

  // The panel as large as it gets in a game, in its own units: a title, two rows and a prompt. It is drawn in
  // `parent` unseen and taken away again.
  static largest(parent: HTMLElement): Size {
    const probe = new TrickPanel();
    const line: Line = [{ text: "X" }];
    probe.show({ title: "X", rows: [line, line], prompt: line });
    probe.element.style.visibility = "hidden";
    parent.append(probe.element);
    const size = { w: probe.element.offsetWidth, h: probe.element.offsetHeight };
    probe.element.remove();
    return size;
  }

  // The panel as large as it gets in a game with these players, in its own units: the widest of everything it can say of
  // each of them, in the language it is in, and the tallest of its lines. It is drawn in `parent` unseen and taken away.
  static widest(parent: HTMLElement, seats: readonly { name: string; gender: Gender }[], brief = false): Size {
    const probe = new TrickPanel();
    probe.setBrief(brief);
    probe.element.style.visibility = "hidden";
    parent.append(probe.element);
    const size = { w: 0, h: 0 };
    for (const fields of widestFields(seats)) {
      probe.show(fields);
      // The width is told in whole pixels, and a fraction too few would cut a name.
      size.w = Math.max(size.w, probe.element.offsetWidth + 1);
      size.h = Math.max(size.h, probe.element.offsetHeight);
    }
    probe.element.remove();
    return size;
  }

  private show(fields: Fields): void {
    setText(this.title, fields.title);
    const now = JSON.stringify(fields.rows) + JSON.stringify(fields.prompt);
    if (now === this.last) {
      return;
    }
    this.last = now;
    this.rows.replaceChildren(
      ...fields.rows.map((row) => {
        const line = el("div", { class: "tp-row" });
        renderRuns(line, row);
        return line;
      }),
    );
    renderRuns(this.prompt, fields.prompt);
  }
}

// What the panel says, as the plain text of each line: for tests.
export function plainFields(fields: Fields): { title: string; rows: string[]; prompt: string } {
  return { title: fields.title, rows: fields.rows.map(textOf), prompt: textOf(fields.prompt) };
}
