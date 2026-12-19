import { portraitUrl } from "../assets/assets";
import { el, setAttr, setSrc, setText, stamp, svg } from "../dom/el";
import type { Card } from "../net/protocol";
import { CardView } from "./card";
import { cardNameFor } from "./cardNames";
import { icon } from "../dom/icons";
import { t } from "../i18n/t";
import { presenceText } from "../lobby/lobby";
import { seatLabelFor } from "./names";
import type { SeatView } from "../play/model";
import { sizeForHeight } from "./cardSize";
import type { Rect, Size } from "./space";
import { z } from "./space";

// How a seat's pill reads: nothing judged while bids are still coming in, then on target, owing
// tricks or over.
export type PillState = "neutral" | "good" | "warn" | "bad";

export interface Pill {
  text: string;
  state: PillState;
}

// What a seat's pill says: "1/2", taken over bid, in every language, or "?/?" before a bid. While anyone has
// still to bid, a bid is shown and not judged: nobody has taken a trick, so "on target" would be a claim about
// nothing.
export function pillFor(seat: SeatView, active: boolean, biddingOpen: boolean): Pill {
  if (!seat.hasBet) {
    return { text: active && biddingOpen ? t("SeatItem", "Bidding…") : "?/?", state: "neutral" };
  }
  // Tricks taken first, then the bid.
  const text = `${seat.tricksWon}/${seat.bet}`;
  if (biddingOpen) {
    return { text, state: "neutral" };
  }
  if (seat.tricksWon === seat.bet) {
    return { text, state: "good" };
  }
  return { text, state: seat.tricksWon < seat.bet ? "warn" : "bad" };
}

// The pill in words, which a screen reader is given in its place: "1/2" alone says nothing aloud.
export function pillWordsFor(seat: SeatView, active: boolean, biddingOpen: boolean): string {
  if (!seat.hasBet) {
    return active && biddingOpen ? t("SeatItem", "Bidding…") : t("SeatItem", "No bid yet");
  }
  return t("SeatItem", "Taken/Bid: %1/%2", [seat.tricksWon, seat.bet]);
}

// What the phone's plates say in place of the pill: a sign for no bid and for being asked for one, since a word there would
// cut even a short name. The seat's label, which a screen reader is given, keeps the whole pill.
export function signPillFor(seat: SeatView, active: boolean, biddingOpen: boolean): string {
  if (seat.hasBet) {
    return `${seat.tricksWon}/${seat.bet}`;
  }
  return active && biddingOpen ? "\u2026" : "\u2013";
}

// What your card as one row says in place of the pill: the taken and the bid with no words, and a word for no bid or
// for being asked for one, each short enough for the room it has. The seat's label, which a screen
// reader is given, keeps the whole pill.
export function shortPillFor(seat: SeatView, active: boolean, biddingOpen: boolean): string {
  if (seat.hasBet) {
    return `${seat.tricksWon}/${seat.bet}`;
  }
  return active && biddingOpen
    ? t("SeatItem", "Bidding…", [], { comment: "on a flat plate, which has room for a few letters" })
    : t("SeatItem", "No bid", [], { comment: "on a flat plate, which has room for a few letters" });
}

// A prompt's last seconds, as a ring round your name panel: it is full when 15 seconds are left and
// empties as they go, in the warning colour and then the bad one, and the seconds are written too, so
// the colour is never the only cue.
export const COUNTDOWN_MS = 15000;
const URGENT_MS = 5000;

export interface Countdown {
  seconds: number;
  // How much of the ring is left, 1 to 0.
  fraction: number;
  urgent: boolean;
}

export function countdownFor(deadlineAt: number | null, now: number): Countdown | null {
  if (deadlineAt === null) {
    return null;
  }
  const left = deadlineAt - now;
  if (left > COUNTDOWN_MS || left < 0) {
    return null;
  }
  return { seconds: Math.ceil(left / 1000), fraction: left / COUNTDOWN_MS, urgent: left <= URGENT_MS };
}

export interface NameLine {
  // "▸" in front of the name of the seat to move, a shape cue beside the ring.
  marker: string;
  name: string;
}

export function nameLineFor(seat: SeatView, active: boolean): NameLine {
  return { marker: active ? "▸" : "", name: seat.name };
}

// How a panel is drawn: the desktop's plaque, its slim form where the table is laid out in a small window, your own card
// as one row there where the slim one would hide too much of your hand, an opponent's flat plate on the phone's table, or
// your own one-line plate there.
export type Look = "plaque" | "slim" | "row" | "plate" | "mine";

// The ring round a panel, in the panel's own units: the panel's size and a rounding 1.5 past its corner.
const RING: Record<Look, { w: number; h: number }> = {
  plaque: { w: 259, h: 118 },
  slim: { w: 227, h: 86 },
  row: { w: 259, h: 46 },
  plate: { w: 132, h: 36 },
  mine: { w: 184, h: 26 },
};

// How much a panel of this look is scaled to be drawn in `panel`, in its own units' worth of the table's.
export function panelScale(look: Look, panel: Rect): number {
  return panel.w / RING[look].w;
}

// A plate and the row have room for one short line of text, which the plaque and its slim form have no need to cut.
function compactLook(look: Look): boolean {
  return look === "plate" || look === "mine" || look === "row";
}

// A card held face up over a panel's portrait: how large it is, and how far across and down the panel its middle.
export interface HeldFace {
  card: Card;
  size: Size;
  across: number;
  down: number;
}

// A card pointed at in a Forehead round is this much taller than the portrait it lies over, as the desktop draws it.
const FOREHEAD_OVER = 1.08;

// The portrait of the plaque and of its slim form: its middle in the panel's own units, and its height.
const PORTRAITS = { plaque: { across: 52, down: 58, height: 100 }, slim: { across: 37.92, down: 42, height: 68 } } as const;

// The card a plaque or its slim form shows larger over its portrait when it is pointed at, centred on the portrait. The other
// looks have no such card: the plate's is the phone's, which the layout sizes, and your own panel holds none.
export function foreheadFaceFor(card: Card, look: Look): HeldFace | null {
  if (look !== "plaque" && look !== "slim") {
    return null;
  }
  const portrait = PORTRAITS[look];
  return { card, size: sizeForHeight(portrait.height * FOREHEAD_OVER), across: portrait.across, down: portrait.down };
}

// A seat's name panel: its portrait, its name and its Taken/Bid pill.
export class SeatPanel {
  readonly element: HTMLElement;
  private readonly picture: HTMLImageElement;
  private readonly marker: HTMLElement;
  private readonly name: HTMLElement;
  private readonly who: HTMLElement;
  private readonly pill: HTMLElement;
  private readonly chip: HTMLElement;
  private readonly ring: SVGRectElement;
  private readonly ringBox: SVGSVGElement;
  private readonly badge: HTMLElement;
  // A card held face up over the portrait, in a Forehead round: always on the phone's plates, and elsewhere when the stylesheet
  // shows it.
  private readonly held = new CardView("played");
  private look: Look = "plaque";
  // What was last drawn, to draw again when a new look changes what the panel says.
  private drawn: { seat: SeatView; active: boolean; biddingOpen: boolean; human: boolean } | null = null;
  private presence: SeatView["presence"] = null;
  private gender: SeatView["gender"] = "male";
  private counting = false;

  constructor() {
    this.picture = el("img", { attrs: { alt: "", draggable: "false" } });
    this.marker = el("span", { class: "marker", attrs: { "aria-hidden": "true" } });
    this.name = el("span", { class: "name-text" });
    this.pill = el("div", { class: "pill" });
    this.chip = el("span", { class: "presence" });
    this.chip.hidden = true;
    this.who = el("div", { class: "who" }, el("div", { class: "name" }, this.marker, this.name), this.pill);
    this.ring = svg("rect", { attrs: { x: "-1.5", y: "-1.5", width: "262", height: "121", rx: "10.5", pathLength: "100", "stroke-dasharray": "100" } });
    const ring = svg("svg", { class: "ring", attrs: { viewBox: "0 0 259 118", "aria-hidden": "true" } }, this.ring);
    ring.style.display = "none";
    this.ringBox = ring;
    // A flat plate and the row are too small for the presence chip: a computer player that holds the seat is a badge on
    // the portrait.
    this.badge = el("span", { class: "badge", attrs: { "aria-hidden": "true" } }, icon("chip"));
    this.badge.hidden = true;
    this.element = el(
      "div",
      { class: "panel seat", attrs: { role: "group" } },
      el("div", { class: "portrait" }, this.picture),
      this.who,
      this.badge,
      this.held.element,
      this.chip,
      ring,
    );
    this.held.element.classList.add("held-face");
    this.held.hide();
    stamp(this.element);
  }

  // Puts the panel where it goes, in the look it has there. Where a panel is drawn smaller than its own units,
  // as in a laid-out table, its corner stays where it is.
  place(panel: Rect, look: Look, human: boolean): void {
    const style = this.element.style;
    style.left = `${panel.x}px`;
    style.top = `${panel.y}px`;
    style.zIndex = String(human ? z.humanPanel : z.panels);
    this.setLook(look);
    const scale = panelScale(this.look, panel);
    style.transform = scale === 1 ? "" : `scale(${scale})`;
  }

  // Draws the seat at its panel. Yours is under the others, and over your hand.
  update(seat: SeatView, panel: Rect, state: { active: boolean; biddingOpen: boolean; human: boolean; look?: Look; face?: HeldFace | null }): void {
    this.place(panel, state.look ?? "plaque", state.human);
    this.fill(seat, state);
    this.hold(seat, state.face ?? null);
  }

  // Shows a card face up over the portrait, or puts the portrait back. The card is named with whose it is, as the rack names
  // it, and a screen reader hears it once: where the rack stands beside the panel it is the rack's. A panel placed in another
  // look without being drawn again must be told its card again, as the card's size and place follow the look.
  hold(seat: SeatView, face: HeldFace | null): void {
    if (face === null) {
      this.held.hide();
      this.element.classList.remove("holding");
      return;
    }
    this.held.setCard(face.card);
    this.held.setBox(face.size);
    this.held.element.querySelector("img")?.setAttribute("alt", t("cardname", "%1: %2", [seat.name, cardNameFor(face.card)]));
    setAttr(this.held.element, "aria-hidden", this.look === "plate" ? null : "true");
    this.held.placeAt({ x: face.across, y: face.down, rotation: 0 });
    this.held.show();
    this.element.style.setProperty("--held-w", `${face.size.w}px`);
    this.element.classList.add("holding");
  }

  // What the panel says, in the words its look has room for.
  private fill(seat: SeatView, state: { active: boolean; biddingOpen: boolean; human: boolean }): void {
    this.drawn = { seat, active: state.active, biddingOpen: state.biddingOpen, human: state.human };
    const compact = compactLook(this.look);

    const line = nameLineFor(seat, state.active);
    setText(this.marker, line.marker);
    this.marker.hidden = line.marker === "";
    setText(this.name, line.name);

    const url = portraitUrl(seat.avatar) ?? null;
    setSrc(this.picture, url);

    const pill = pillFor(seat, state.active, state.biddingOpen);
    this.presence = seat.presence;
    this.gender = seat.gender;
    // A plate and the row have room for one short line: a person who is away takes the pill's place, as a sign.
    const away = compact && seat.presence === "away";
    if (away) {
      if (this.pill.querySelector("svg") === null) {
        this.pill.replaceChildren(icon("away"));
      }
      setAttr(this.pill, "title", presenceText(seat.presence, seat.gender));
    } else {
      const short = this.look === "row" ? shortPillFor : signPillFor;
      setText(this.pill, compact ? short(seat, state.active, state.biddingOpen) : pill.text);
      setAttr(this.pill, "title", null);
    }
    setAttr(this.pill, "data-state", away ? "away" : pill.state);
    this.badge.hidden = !(compact && seat.presence === "replaced");
    this.badge.title = this.badge.hidden ? "" : presenceText(seat.presence, seat.gender);
    this.paintPresence();

    setAttr(this.element, "aria-label", seatLabelFor(seat, { active: state.active, human: state.human, pill: pillWordsFor(seat, state.active, state.biddingOpen) }));
    this.element.classList.toggle("active", state.active);
    this.element.dataset.seat = String(seat.seat);
    this.element.hidden = false;
  }

  // Draws the panel as a plaque, a slim plaque, the row, a plate or your own plate: the look decides its size, and the
  // ring round it follows.
  private setLook(look: Look): void {
    if (look === this.look) {
      return;
    }
    this.look = look;
    // On your one-line forms the seconds of a countdown stand in the line, between the name and the pill: a chip over an
    // edge would cover a card of your hand or the words.
    if (look === "row" || look === "mine") {
      this.who.insertBefore(this.chip, this.pill);
    } else if (this.chip.parentElement === this.who) {
      this.element.insertBefore(this.chip, this.ringBox);
    }
    this.element.classList.toggle("slim", look === "slim");
    this.element.classList.toggle("row", look === "row");
    this.element.classList.toggle("plate", look === "plate");
    this.element.classList.toggle("mine", look === "mine");
    const box = RING[look];
    this.ringBox.setAttribute("viewBox", `0 0 ${box.w} ${box.h}`);
    // The row is so flat that its ring, kept in proportion, would stand in from the sides of the card.
    setAttr(this.ringBox, "preserveAspectRatio", look === "row" ? "none" : null);
    this.ring.setAttribute("width", String(box.w + 3));
    this.ring.setAttribute("height", String(box.h + 3));
    if (this.drawn !== null) {
      this.fill(this.drawn.seat, this.drawn);
    }
  }

  // Lets a click or the pointer through to what lies under the panel: nothing on it needs either.
  setThrough(through: boolean): void {
    this.element.classList.toggle("through", through);
  }

  // Who is here, at an online table: a person who has gone away, or whose seat a computer player holds.
  private paintPresence(): void {
    // While your turn is counted down the chip holds the seconds, and a new snapshot leaves it so.
    if (this.counting) {
      return;
    }
    const presence = presenceText(this.presence, this.gender);
    this.chip.hidden = presence === "";
    setText(this.chip, presence);
    setAttr(this.chip, "data-state", this.presence);
  }

  // Draws the ring for your turn's last seconds, or takes it away. The seconds go in the chip's place.
  countdown(count: Countdown | null): void {
    const ring = this.ring.parentElement as unknown as HTMLElement;
    ring.style.display = count === null ? "none" : "block";
    this.counting = count !== null;
    this.element.classList.toggle("counting", count !== null);
    if (count === null) {
      this.paintPresence();
      return;
    }
    this.ring.style.strokeDashoffset = String(100 - count.fraction * 100);
    setAttr(this.ring, "data-urgent", count.urgent ? "true" : null);
    this.chip.hidden = false;
    setText(this.chip, t("online", "%1 s", [count.seconds]));
    setAttr(this.chip, "data-state", "timer");
  }

  hide(): void {
    this.element.hidden = true;
  }
}
