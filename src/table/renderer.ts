import type { Card } from "../net/protocol";
import type { Change } from "../play/store";
import type { TableModel } from "../play/model";
import { animates, type Pace } from "../play/motion";
import { currentLanguage } from "../i18n/language";
import { t } from "../i18n/t";
import { BidBubble, textFor, type Hang } from "./bidBubble";
import { BidStrip, shortNoteFor } from "./bidStrip";
import { CornerButtons } from "./buttons";
import { EdgePanel } from "./edgePanel";
import { dismissSmallNotice, fullscreenFacts, smallNoticeDismissed, smallNoticeFor } from "./fullscreen";
import { PAGE_CHIP_HEIGHT, noteBeside, pageLayout, stripBeside, type PageLayout } from "./geometry/page";
import { edgeMiddles, seatRects } from "./geometry/edges";
import { FREE, WIDEST_FAN, layOut, layOutCompact, roundLinesFor, tabReach, wantedFor, type Layout, type Sizes } from "./geometry/layout";
import { stripArea, type ScaledLayout } from "./geometry/scaled";
import { humanSeated } from "./geometry/seats";
import { desktopArrangement, laidArrangement, scaledArrangement, scaledFan, yourCardTop, type Arrangement, type Spot } from "./geometry/spots";
import { leadSeat } from "./geometry/trick";
import { HandView } from "./hand";
import { LeadMark } from "./leadMark";
import { touched } from "./pointer";
import { RackView, shownFor } from "./rack";
import { TabletHint } from "./rotateHint";
import { RoundPanel, type RoundForm } from "./roundPanel";
import { ScaledChrome } from "./scaledChrome";
import { Scoreboard } from "./scoreboard";
import { SeatPanel, countdownFor, panelScale } from "./seatPanel";
import { centre, fitBox, type Size } from "./space";
import { TableTop } from "./tableTop";
import { TrickView } from "./trick";
import { TrickPanel } from "./trickPanel";
import { TrumpTray } from "./trumpTray";
import { laidFit, type Fit, type TableView, type ViewLayout } from "./view";

export interface SceneOptions {
  // How much the table moves now: the viewer's setting.
  pace(): Pace;
  // Whether the table is an online one, which the scaled table's corner button says.
  online?(): boolean;
}

// Whether two layouts draw the same table: the same kind, the same fit of the desktop's, and for the scaled one
// the same window and scale.
export function sameLayout(a: ViewLayout, b: ViewLayout): boolean {
  if (a.kind === "desktop") {
    return b.kind === "desktop" && a.fit === b.fit;
  }
  return b.kind === "scaled" && a.scale === b.scale && a.size.w === b.size.w && a.size.h === b.size.h;
}

// How far inside the window's top a bubble stays on the scaled table, in its units. Under the menu bar a bubble may
// touch the top: any lower, it would cover more of the name on a slim panel.
const BUBBLE_INSET = 2;

// How long the window must be still, after it was resized, before the table's panels may open again.
export const DRAG_MS = 150;

// What the layout's sizes are measured for: the desktop's round panel, or the compact form's on one line or two.
type SizeForm = "desktop" | RoundForm;

// How many pixels a laid-out table keeps clear for the notices at each side of the top: the corner's buttons or the
// round panel, whichever is wider, and the room round them.
const CORNER_AIR = 8;

// How far the tablet hint keeps from what is above and below it.
const HINT_AIR = 8;

// The compact form's round panel on one line where the window is wide enough, and on two otherwise.
function roundFormFor(view: Size): RoundForm {
  return roundLinesFor(view) === 1 ? "line" : "lines";
}

// The largest of two sizes, each way.
function atLeast(a: Size, b: Size): Size {
  return { w: Math.max(a.w, b.w), h: Math.max(a.h, b.h) };
}

// Each of the panels' sizes at its largest of the two: one that grew in a game does not shrink again.
export function grownSizes(kept: Sizes, next: Sizes): Sizes {
  return {
    scores: atLeast(kept.scores, next.scores),
    scoresFolded: atLeast(kept.scoresFolded, next.scoresFolded),
    trick: atLeast(kept.trick, next.trick),
    round: atLeast(kept.round, next.round),
    history: atLeast(kept.history, next.history),
    lastTrick: atLeast(kept.lastTrick, next.lastTrick),
    strip: atLeast(kept.strip, next.strip),
    stripBare: atLeast(kept.stripBare, next.stripBare),
  };
}

// Which seats bid in this frame and not the last: the bubbles' business. The last frame must be of
// the same round, at the same table, to compare with; a new round's first frame has no bids in yet.
export function newBids(
  last: Pick<TableModel, "roundNumber" | "seats"> | null,
  next: Pick<TableModel, "roundNumber" | "seats">,
): number[] | null {
  if (last === null || last.seats.length !== next.seats.length) {
    return null;
  }
  if (next.roundNumber !== last.roundNumber) {
    return [];
  }
  return next.seats.flatMap((seat, index) => (!last.seats[index].hasBet && seat.hasBet ? [index] : []));
}

// The table's scene: it owns every element, creates each once and updates it in place from the
// model, keyed by seat and by card (TableScene.cpp's relayout()). When the seat count falls,
// elements are hidden, never deleted.
export class TableScene {
  readonly top = new TableTop();
  readonly hand = new HandView();
  readonly bidStrip = new BidStrip();
  private readonly tray = new TrumpTray();
  private readonly panels: SeatPanel[] = [];
  private readonly racks: RackView[] = [];
  private readonly bubbles: BidBubble[] = [];
  private readonly trick = new TrickView();
  private readonly leadMark = new LeadMark();
  private readonly roundPanel = new RoundPanel();
  private readonly scoreboard = new Scoreboard();
  private readonly trickPanel = new TrickPanel();
  private readonly buttons = new CornerButtons();
  private readonly hint = new TabletHint();
  // The trick panel hides at the left edge and the scores fold at the right. Each choice is kept for the web app's
  // life, across games and layouts; with none, a laid-out table opens each where it has room.
  private readonly trickEdge = new EdgePanel({
    edge: "left",
    panel: this.trickPanel.element,
    id: "edge-trick",
    name: t("trickpanel", "Trick details"),
    show: (open) => {
      this.trickPanel.element.hidden = !open;
    },
  });
  private readonly scoreEdge = new EdgePanel({
    edge: "right",
    panel: this.scoreboard.element,
    id: "edge-scores",
    name: t("scoreboard", "Scores"),
    show: (open, hides) => {
      this.scoreboard.element.hidden = hides && !open;
      this.scoreboard.setFolded(!open && !hides);
    },
  });
  private readonly chrome: ScaledChrome;
  private readonly handlers: Record<"history" | "lastTrick" | "menu" | "scores", () => void> = {
    history: () => undefined,
    lastTrick: () => undefined,
    menu: () => undefined,
    scores: () => undefined,
  };
  private layout: ViewLayout = { kind: "desktop", fit: "whole" };
  private scaledLayouts = new Map<number, PageLayout>();
  private last: TableModel | null = null;
  private arrangement: Arrangement | null = null;
  // The desktop's layout the table is drawn in: none while it is drawn whole.
  private laid: Layout | null = null;
  // What the layout is for: the seats, whether nobody sits at the bottom one, the panels' sizes and the view. The sizes are measured
  // again when the seats, their names or the language change, or the fonts load, and only ever grow in between.
  private seatCount = 0;
  private watched = false;
  private readonly sizes = new Map<SizeForm, { sizes: Sizes; generation: number; names: string }>();
  private sizesNow = "";
  // Counts the times the sizes have to be measured again, each form once for each.
  private generation = 1;
  private laidView: Size | null = null;
  private fitChanged: () => void = () => undefined;
  // A drag of the window opens no panel, until it has been still for DRAG_MS.
  private dragging = false;
  private settling: number | null = null;
  // Whether the table's elements carry what a laid-out table sets on them.
  private drawnLaid = false;
  // Whether the window is one the hint to turn the tablet is for: upright, wider than a phone, and the compact table does
  // not fit it.
  private turnHint = false;

  constructor(
    readonly view: TableView,
    private readonly options: SceneOptions = { pace: () => "off" },
  ) {
    view.space.append(this.top.element, this.tray.element, this.trick.element, this.leadMark.element, this.hand.element);
    // Tab goes through the hud in this order.
    view.hud.append(this.buttons.element, this.roundPanel.element, this.trickEdge.element, this.scoreEdge.element, this.hint.element);
    view.top.append(this.bidStrip.element);
    // The scene starts as the desktop's table, and mount() only runs for a change of layout: the logo is the
    // scaled table's, and the strip is already the desktop's.
    this.top.setLogoShown(false);
    // A resize that keeps the desktop's table places the seats, the strip and the panels again, and is told by the
    // view alone.
    view.setFitter((size) => this.fitLaid(size));
    view.onRefit(() => this.refitted());
    this.trickEdge.setChooseHandler(() => this.view.refit());
    this.scoreEdge.setChooseHandler(() => this.view.refit());
    this.buttons.onHistory(() => this.handlers.history());
    this.buttons.onLastTrick(() => this.handlers.lastTrick());
    this.buttons.onMenu(() => this.handlers.menu());
    this.chrome = new ScaledChrome({
      menu: () => this.handlers.menu(),
      history: () => this.handlers.history(),
      lastTrick: () => this.handlers.lastTrick(),
      scores: () => this.handlers.scores(),
      dismissNotice: () => {
        dismissSmallNotice();
        this.refreshNotice();
      },
    });
    view.stage.append(...this.chrome.elements);
  }

  // Draws the table in this layout. Between the desktop's table and the scaled one, whatever is in the air lands
  // first and a bid said out loud is let go: both were placed for the layout that is going. The next relayout
  // draws the whole table again.
  setLayout(layout: ViewLayout): void {
    if (sameLayout(layout, this.layout)) {
      return;
    }
    const kind = this.layout.kind;
    // The desktop's table, laid out or whole, is drawn in the same units, so what is in the air stays so.
    if (layout.kind !== kind) {
      this.trick.finishAll();
      for (const bubble of this.bubbles) {
        bubble.dismiss();
      }
    }
    this.layout = layout;
    this.scaledLayouts.clear();
    const compact = layout.kind === "desktop" && layout.fit === "compact";
    this.trickEdge.setCompact(compact);
    this.scoreEdge.setCompact(compact);
    // The view asks for a layout only where the table is laid out, so the last one must not outlive that.
    this.laid = null;
    this.laidView = null;
    if (layout.kind !== "desktop") {
      this.leaveLaid();
    }
    this.view.setLayout(layout);
    if (layout.kind !== kind) {
      this.mount();
    }
  }

  // Puts each element in the layer its layout draws it in. The desktop's are all in the table's space, in the
  // order they were made; the scaled table's panels, hand and bid strip are in the stage, which is the
  // window's own units.
  private mount(): void {
    const { space, stage, top } = this.view;
    if (this.layout.kind === "desktop") {
      this.trick.element.style.transform = "";
      this.top.setLogoShown(false);
      this.top.setLogoScale(1);
      space.append(this.top.element, this.tray.element, this.trick.element, this.leadMark.element, this.hand.element);
      this.racks.forEach((rack, seat) => space.append(rack.element, this.panels[seat].element, this.bubbles[seat].element));
      top.append(this.bidStrip.element);
      this.hand.setFan(null);
      this.bidStrip.place(null);
      return;
    }
    this.top.setLogoShown(true);
    this.tray.hide();
    this.trick.element.append(this.leadMark.element);
    stage.append(this.trick.element, this.hand.element, ...this.panels.map((panel) => panel.element), ...this.bubbles.map((bubble) => bubble.element), this.bidStrip.element);
    stage.append(...this.chrome.elements);
  }

  // The scaled table's layout for this many seats, in the window's own units.
  private scaledFor(seatCount: number): PageLayout | null {
    if (this.layout.kind !== "scaled") {
      return null;
    }
    let layout = this.scaledLayouts.get(seatCount);
    if (layout === undefined) {
      const { size, scale } = this.layout;
      layout = pageLayout({ w: size.w / scale, h: size.h / scale, top: 0, bottom: 0 }, seatCount);
      this.scaledLayouts.set(seatCount, layout);
    }
    return layout;
  }

  // The scaled table's wood where the layout has it, with the logo and the played cards drawn to suit.
  private placeScaled(layout: ScaledLayout): void {
    const into = this.view.placeWood(layout.table);
    this.trick.element.style.transform = into;
    this.top.setLogoScale(layout.logoK);
    this.view.stage.style.setProperty("--lift-legal", `${layout.hand.liftLegal}px`);
    this.view.stage.style.setProperty("--lift-sel", `${layout.hand.liftSel}px`);
  }

  // Draws the ring on your name panel for the last seconds of the prompt that is open, and takes it
  // away when there is none. Asked as time passes, since nothing else about the table moves.
  updateCountdown(now: number): void {
    const model = this.last;
    this.panels.forEach((panel, seat) => {
      const mine = model !== null && seat === model.humanSeat;
      panel.countdown(mine ? countdownFor(model.prompt?.deadlineAt ?? null, now) : null);
    });
  }

  // Told when a corner button is clicked.
  onHistory(handler: () => void): void {
    this.handlers.history = handler;
  }

  onLastTrick(handler: () => void): void {
    this.handlers.lastTrick = handler;
  }

  // Told when the menu or pause button of the scaled table or of the compact one, or the scaled table's round chip or side
  // panels, are tapped.
  onMenu(handler: () => void): void {
    this.handlers.menu = handler;
  }

  onScores(handler: () => void): void {
    this.handlers.scores = handler;
  }

  private ensureSeats(count: number): void {
    // The scaled table keeps the racks in the table's space and the panels and bubbles in the stage.
    const into = this.layout.kind === "scaled" ? this.view.stage : this.view.space;
    while (this.panels.length < count) {
      const rack = new RackView();
      this.view.space.append(rack.element);
      this.racks.push(rack);
      const panel = new SeatPanel();
      into.append(panel.element);
      this.panels.push(panel);
      const bubble = new BidBubble();
      into.append(bubble.element);
      this.bubbles.push(bubble);
    }
    for (let seat = count; seat < this.panels.length; seat++) {
      this.panels[seat].hide();
      this.racks[seat].hide();
      this.bubbles[seat].dismiss();
    }
  }

  private motion(model: TableModel, animate: boolean, fresh: boolean) {
    return {
      animate,
      pace: this.options.pace(),
      fresh,
      fromHand: (card: Card) => (model.humanSeat >= 0 ? this.hand.restingPlacement(card) : null),
      handHeight: () => this.hand.handHeight(),
    };
  }

  // Draws the model at once and resolves when the motion it started has ended. No model draws the
  // table alone, with no seats and no corner panels.
  async relayout(model: TableModel | null, change: Change, animate: boolean): Promise<void> {
    const scaledTable = this.scaledFor(model === null ? 4 : model.seats.length);
    this.view.hud.hidden = model === null || scaledTable !== null;
    if (scaledTable !== null) {
      this.placeScaled(scaledTable);
    }
    this.seatCount = model === null ? 0 : model.seats.length;
    this.watched = model !== null && !humanSeated(model.seats.length, model.humanSeat);
    if (model === null) {
      this.ensureSeats(0);
      this.tray.hide();
      this.trick.clear();
      this.leadMark.set(null);
      this.hand.element.hidden = true;
      this.bidStrip.update(null);
      this.chrome.hide();
      this.last = null;
      this.arrangement = null;
      this.laidView = null;
      this.fitTable(null);
      return;
    }

    const seatCount = model.seats.length;
    this.ensureSeats(seatCount);
    if (scaledTable === null) {
      this.tray.update(seatCount, model.trump);
    } else {
      this.tray.hide();
    }

    // The corner panels, shown from the first game state on, and the strip while you are asked for a bid. They
    // come first: a laid-out table is solved for their sizes.
    const headingChanged = this.roundPanel.update(model);
    this.scoreboard.update(model);
    this.trickPanel.update(model);
    this.bidStrip.update(model);
    this.noteSizes(model, headingChanged);
    // The window's table may change with what the sizes now are, before anything is drawn for it.
    this.fitChanged();
    this.view.refit(false);

    const arrangement = this.arrangementFor(model, scaledTable);
    this.arrangement = arrangement;

    // A new game starts with nothing of the last one on the table.
    if (change.event?.kind === "gameStarted") {
      this.trick.clear();
      this.last = null;
    }
    const last = change.fresh ? null : this.last;

    // Whether anyone has still to bid, which is all the pills need to know of the phase.
    const biddingOpen = model.betsPlaced < seatCount;

    model.seats.forEach((seat, index) => {
      const spot = arrangement.spots[index];
      // A player count the layout has no row for: the seat is not drawn rather than drawn
      // somewhere invented.
      if (spot === null) {
        this.panels[index].hide();
        this.racks[index].hide();
        return;
      }
      this.panels[index].update(seat, spot.panel, {
        // activeSeat is -1 between turns: no ring anywhere is what the table shows then.
        active: model.activeSeat === index,
        biddingOpen,
        human: index === model.humanSeat,
        look: spot.look,
      });
      this.followPanel(index, spot);

      // Every rack but yours: your hand is the fan at the bottom. A watcher's seat 0 has one on the
      // rim, in line with its panel.
      if (spot.rack === null) {
        this.racks[index].hide();
      } else {
        this.racks[index].update(shownFor(seat), spot.rack);
      }
    });

    // The trick, each card in front of its owner's rack, before the fan is drawn again: a card of
    // yours that is new on the felt flies from where it stood in the fan, which still holds it.
    const motion = this.motion(model, animate, change.fresh);
    const flights = this.trick.update(model, arrangement, motion);

    const lead = leadSeat(model.phase, seatCount, model.table, model.leadSeat);
    const leadSpot = lead === null ? null : (arrangement.spots[lead] ?? null);
    this.leadMark.set(leadSpot === null ? null : leadSpot.leadMark);

    // Nobody seated, no hand: a watcher's table has none at the bottom.
    this.hand.setFan(scaledTable === null ? null : scaledFan(scaledTable));
    this.hand.update(model.hand, humanSeated(seatCount, model.humanSeat));

    this.fitChrome(model, scaledTable);
    this.placeTable(model);

    // Bids said out loud, never waited for.
    this.announceBids(last, model, arrangement, animate && animates(this.options.pace()));
    this.last = model;

    await flights;
  }

  // The desktop's table in the form the window gives it: where each seat stands, laid out or whole.
  private arrangementFor(model: TableModel, scaledTable: PageLayout | null): Arrangement {
    const seatCount = model.seats.length;
    if (scaledTable !== null) {
      return scaledArrangement(scaledTable, seatCount, model.humanSeat);
    }
    if (this.laid !== null) {
      return laidArrangement(this.laid, seatCount, model.humanSeat);
    }
    // Your card stands by your hand as the stylesheet scales it, not as a laid-out table did.
    this.leaveLaid();
    const placement = this.view.placement;
    return desktopArrangement(seatCount, model.humanSeat, placement === null ? undefined : yourCardTop(placement.fit, placement.height, this.hand.drawnScale().scale));
  }

  // Keeps a bubble that is showing over its seat as the seat is drawn.
  private followPanel(seat: number, spot: Spot): void {
    this.bubbles[seat].follow(this.hangOver(spot));
  }

  // How a bubble hangs over this seat: as large as the panel is drawn, and inside the view. The scaled table draws
  // every bubble at one size, in the window's own units.
  private hangOver(spot: Spot): Hang {
    if (this.layout.kind === "scaled") {
      return { panel: spot.panel, scale: 1, leastTop: BUBBLE_INSET };
    }
    const placement = this.view.placement;
    let leastTop = placement === null ? -Infinity : fitBox.y - placement.fit.y / placement.fit.scale;
    // Over your card, which lies on your hand's ranks in the last form, the bubble hangs from its top edge, not above.
    // Over the row, which is about as high as the pill, it stands on the row's foot and grows upward.
    const over = spot.human && this.laid?.low === true;
    if (over && spot.look !== "row") {
      leastTop = Math.max(leastTop, spot.panel.y);
    }
    return { panel: spot.panel, scale: panelScale(spot.look, spot.panel), leastTop, upward: over && spot.look === "row" };
  }

  // The desktop's table, fitted to the view again: the scene says where each piece of it stands in the new fit.
  private refitted(): void {
    const model = this.last;
    if (model !== null) {
      const arrangement = this.arrangementFor(model, null);
      this.arrangement = arrangement;
      model.seats.forEach((_, seat) => {
        const spot = arrangement.spots[seat];
        if (spot !== null) {
          this.panels[seat].place(spot.panel, spot.look, seat === model.humanSeat);
          this.followPanel(seat, spot);
        }
      });
    }
    this.placeTable(model);
  }

  // Fits the table to the view and places what goes with the fit.
  private fitTable(model: TableModel | null): void {
    this.view.refit(false);
    this.placeTable(model);
  }

  // What the table keeps of the model that decides the panels' sizes: the seats, their names and the language,
  // and the round panel's heading. They are measured again when it changes.
  private noteSizes(model: TableModel, headingChanged: boolean): void {
    const now = [currentLanguage(), ...model.seats.map((seat) => seat.name)].join("\u0000");
    if (now !== this.sizesNow) {
      this.sizesNow = now;
      this.generation++;
    }
    if (headingChanged) {
      this.generation++;
    }
  }

  // The panels' sizes in their own units, each at its largest in this game, or none while they have no size yet:
  // a table is not laid out then. A size that grew keeps its growth while the seats, names and language stay. The round
  // panel's size is of the form asked for, each kept on its own.
  private layoutSizes(form: SizeForm): Sizes | null {
    const held = this.sizes.get(form);
    if (held !== undefined && held.generation === this.generation) {
      return held.sizes;
    }
    const next = this.measure(form);
    if (next === null) {
      return null;
    }
    const sizes = held !== undefined && held.names === this.sizesNow ? grownSizes(held.sizes, next) : next;
    this.sizes.set(form, { sizes, generation: this.generation, names: this.sizesNow });
    return sizes;
  }

  private measure(form: SizeForm): Sizes | null {
    const { hud, top } = this.view;
    if (hud.hidden) {
      return null;
    }
    const buttons = this.buttons.fullSizes();
    const strip = BidStrip.largest(top);
    const sizes: Sizes = {
      scores: this.scoreboard.sizeWhen(false),
      scoresFolded: this.scoreboard.sizeWhen(true),
      trick: TrickPanel.largest(hud),
      round: this.roundPanel.sizeIn(form === "desktop" ? null : form),
      history: buttons.history,
      lastTrick: buttons.lastTrick,
      strip: strip.question,
      stripBare: strip.bids,
    };
    // Measuring folds the scores, which fixes their names' column: the panel drawn whole is not to keep it.
    if (this.layout.kind !== "desktop" || this.layout.fit === "whole") {
      this.scoreboard.forgetNames();
    }
    return Object.values(sizes).some((size) => size.w <= 0 || size.h <= 0) ? null : sizes;
  }

  // Whether the compact table fits a window this size with the table now on it, with the strip's question where the
  // window is upright; none while no table is on screen. The table's panels are measured in the compact form, whatever
  // form the table is drawn in.
  compactFits(window: Size): boolean | null {
    if (this.seatCount < 2) {
      return null;
    }
    const sizes = this.layoutSizes(roundFormFor(window));
    if (sizes === null) {
      return null;
    }
    return layOutCompact(this.seatCount, window, sizes, FREE, this.watched, window.h > window.w) !== null;
  }

  // Told when what the table says of whether the compact table fits may have changed: with the seats, the names and
  // the language, and with the faces.
  onFitChange(handler: () => void): void {
    this.fitChanged = handler;
  }

  // Where the table stands in a view the desktop's layout is solved for: the first fit of a table, or a view that
  // is not the one before it, which is a drag. None where nothing is laid out or nothing fits.
  private fitLaid(view: Size): Fit | null {
    const before = this.laid;
    this.laid = null;
    const compact = this.layout.kind === "desktop" && this.layout.fit === "compact";
    const sizes = this.seatCount >= 2 ? this.layoutSizes(compact ? roundFormFor(view) : "desktop") : null;
    if (sizes === null) {
      return null;
    }
    if (this.laidView !== null && (this.laidView.w !== view.w || this.laidView.h !== view.h)) {
      this.drag();
    }
    this.laidView = { w: view.w, h: view.h };
    const choices = { scores: this.scoreEdge.choice, trick: this.trickEdge.choice };
    const wanted = wantedFor(choices, before, this.dragging);
    const finger = touched();
    // A view taller than wide is a window upright, which keeps the strip's question.
    this.laid = compact ? layOutCompact(this.seatCount, view, sizes, wanted, this.watched, view.h > view.w) : layOut(this.seatCount, view, sizes, wanted, finger, this.watched, !finger);
    return this.laid === null ? null : laidFit(this.laid.board, this.laid.centre);
  }

  // The window is being dragged: a panel may close for want of room but not open, until it has been still.
  private drag(): void {
    this.dragging = true;
    if (this.settling !== null) {
      window.clearTimeout(this.settling);
    }
    this.settling = window.setTimeout(() => {
      this.settling = null;
      this.dragging = false;
      this.view.refit();
    }, DRAG_MS);
  }

  // Everything the fit decides beyond the one scale of the table: the panels' scales and places, your hand, the
  // bid strip and which edge panels are open. Whole, they are the stylesheet's.
  private placeTable(model: TableModel | null): void {
    if (this.layout.kind !== "desktop") {
      return;
    }
    const laid = this.laid;
    const hud = this.view.hud.style;
    if (laid === null) {
      this.leaveLaid();
      this.scoreEdge.setOpen(this.scoreEdge.choice ?? true);
      this.trickEdge.setOpen(this.trickEdge.choice ?? true);
      this.fitStrip(model);
      this.placeEdges(model);
      this.placeHint(model);
      return;
    }
    this.hint.hide();
    this.drawnLaid = true;
    hud.setProperty("--round-k", String(laid.scales.round));
    hud.setProperty("--button-k", String(laid.scales.button));
    hud.setProperty("--edge-k", String(laid.scales.trick));
    hud.setProperty("--edge-left", `${laid.trickTab.y + laid.trickTab.h / 2}px`);
    hud.setProperty("--edge-right", `${laid.scoreTab.y + laid.scoreTab.h / 2}px`);
    this.buttons.setIconsOnly(laid.forms.icons);
    this.placeCompact(laid);
    // Your card in the last form lies over your cards, which a click on it must reach.
    this.panels.forEach((panel, seat) => panel.setThrough(laid.low && model !== null && seat === model.humanSeat));
    this.scoreEdge.setOpen(laid.scoresOpen);
    this.trickEdge.setOpen(laid.trickShown);
    this.hand.setScale({ scale: laid.scales.hand / laid.board, origin: { x: centre.x, y: WIDEST_FAN.y } });
    const middle = { x: laid.strip.x + laid.strip.w / 2, y: laid.strip.y + laid.strip.h / 2 };
    this.bidStrip.stand({
      middle: { x: (middle.x - laid.centre.x) / laid.board + centre.x, y: (middle.y - laid.centre.y) / laid.board + centre.y },
      scale: laid.scales.strip / laid.board,
      question: laid.question,
    });
  }

  // What only the compact form has: the menu button, the round panel in its form, how far a finger's touch on each tab
  // reaches, and how much of the window's top the notices leave to the corner.
  private placeCompact(laid: Layout | null): void {
    const { hud } = this.view;
    const frame = this.view.frame.style;
    if (laid === null || !laid.compact || this.laidView === null) {
      this.buttons.setMenu(false, false);
      this.roundPanel.setForm(null);
      for (const name of ["--reach-left", "--reach-right"]) {
        hud.style.removeProperty(name);
      }
      frame.removeProperty("--corner-room");
      return;
    }
    this.buttons.setMenu(true, this.options.online?.() ?? false);
    this.roundPanel.setForm(roundFormFor(this.laidView));
    hud.style.setProperty("--reach-left", `${tabReach(laid, laid.trickTab, "left")}px`);
    hud.style.setProperty("--reach-right", `${tabReach(laid, laid.scoreTab, "right")}px`);
    const buttons = laid.lastTrick.x + laid.lastTrick.w;
    frame.setProperty("--corner-room", `${Math.max(buttons, this.laidView.w - laid.round.x) + CORNER_AIR}px`);
  }

  // Gives what a laid-out table set back to the stylesheet.
  private leaveLaid(): void {
    if (!this.drawnLaid) {
      return;
    }
    this.drawnLaid = false;
    const hud = this.view.hud.style;
    for (const name of ["--round-k", "--button-k", "--edge-k", "--edge-left", "--edge-right"]) {
      hud.removeProperty(name);
    }
    this.buttons.setIconsOnly(false);
    this.placeCompact(null);
    this.panels.forEach((panel) => panel.setThrough(false));
    this.hand.setScale(null);
    this.bidStrip.stand(null);
  }

  // The desktop's bid strip, in the form its room allows. The room is what the tray, your hand and the
  // window's size leave, and the stylesheet decides how much the strip and the hand are enlarged. Under the table it is
  // under your card too.
  private fitStrip(model: TableModel | null): void {
    if (model !== null && this.layout.kind === "desktop") {
      const yours = this.arrangement?.spots[model.humanSeat]?.panel;
      const foot = yours === undefined ? 0 : yours.y + yours.h;
      this.bidStrip.fit(model.seats.length, this.hand.drawnScale().scale, foot);
    }
  }

  // The edge panels stand at the middle of the view's height that the table's seats leave them. The seat
  // count and the table's fit are what it depends on.
  private placeEdges(model: TableModel | null): void {
    const placement = this.view.placement;
    if (model === null || placement === null || this.layout.kind !== "desktop") {
      return;
    }
    const seatCount = model.seats.length;
    const middles = edgeMiddles(seatCount, seatRects(seatCount, placement.fit), placement.height);
    this.view.hud.style.setProperty("--edge-left", `${middles.left}px`);
    this.view.hud.style.setProperty("--edge-right", `${middles.right}px`);
  }

  // The scaled table's controls and bid strip, placed for the table as it stands. The strip drops its note
  // when it and the note are taller than the band; the line above your hand gives the short reason then.
  private fitChrome(model: TableModel, layout: PageLayout | null): void {
    if (layout === null) {
      this.chrome.hide();
      return;
    }
    const area = stripArea(layout, this.layout.kind === "scaled" ? this.layout.size.w / this.layout.scale : 0, PAGE_CHIP_HEIGHT);
    this.bidStrip.place({ x: area.x, y: area.mid, w: area.w });
    this.bidStrip.showNote(true);
    // Where it would stand over the trump, it is narrower.
    const beside = stripBeside(layout, area, this.bidStrip.height());
    if (beside.w !== area.w) {
      this.bidStrip.place({ x: beside.x, y: area.mid, w: beside.w });
    }
    const reason = shortNoteFor(model);
    let short: string | null = null;
    let under = null;
    if (reason !== null && this.bidStrip.crowded(area.bottom - area.top)) {
      this.bidStrip.showNote(false);
      short = this.bidStrip.leadsNote ? `${t("bidstrip", "Your bid")}. ${reason}` : reason;
      // Directly under the strip, where there is room for it.
      const box = this.bidStrip.box();
      under = box === null ? null : noteBeside(layout, box);
    }
    const shrunk = this.layout.kind === "scaled" && this.layout.scale < 1;
    const notice = smallNoticeFor(fullscreenFacts(), shrunk, smallNoticeDismissed());
    this.chrome.update(model, layout, { online: this.options.online?.() ?? false, short, under, notice });
  }

  // Says whether the window is one the hint to turn the tablet sideways is for.
  setTurnHint(wanted: boolean): void {
    this.turnHint = wanted;
    this.placeHint();
  }

  // The hint stands in the empty band of the whole table's view, between what is above it, the corner panels and any
  // notice, and the table's top seat; where there is no room for it, it is not drawn. `model` is the game being drawn,
  // which is the last one drawn only once its drawing is done.
  placeHint(model: TableModel | null = this.last): void {
    const placement = this.view.placement;
    const { hud, frame } = this.view;
    if (!this.turnHint || !touched() || this.layout.kind !== "desktop" || this.layout.fit !== "whole" || hud.hidden || model === null || placement === null) {
      this.hint.hide();
      return;
    }
    const origin = hud.getBoundingClientRect();
    const bottoms = [this.buttons.element, this.roundPanel.element, ...frame.querySelectorAll<HTMLElement>(".notices .notice")].map((node) => node.getBoundingClientRect().bottom - origin.top);
    const seats = seatRects(model.seats.length, placement.fit);
    this.hint.place({ top: Math.max(...bottoms) + HINT_AIR, bottom: Math.min(...seats.map((seat) => seat.y)) - HINT_AIR, width: origin.width });
  }

  // The notice about a small table is drawn again: the page entered or left full screen, or it was put away.
  refreshNotice(): void {
    this.placeHint();
    if (this.last !== null) {
      this.fitChrome(this.last, this.scaledFor(this.last.seats.length));
    }
  }

  // The bubbles over the seats that bid in this frame.
  private announceBids(last: TableModel | null, next: TableModel, arrangement: Arrangement, animate: boolean): void {
    const bids = newBids(last, next);
    if (bids === null) {
      for (const bubble of this.bubbles) {
        bubble.dismiss();
      }
      return;
    }
    for (const index of bids) {
      const spot = arrangement.spots[index];
      if (spot === null || spot === undefined) {
        continue;
      }
      this.bubbles[index].say(textFor(index === next.humanSeat, next.seats[index].bet), this.hangOver(spot), animate);
    }
  }

  // Your card goes to the felt the moment you click, and leaves the fan. The server's word that it
  // was played confirms it without flying it again; an error calls it back.
  playOwn(card: Card, animate: boolean): Promise<unknown> {
    const model = this.last;
    if (model === null || this.arrangement === null) {
      return Promise.resolve();
    }
    const flight = this.trick.flyOwn(card, model, this.arrangement, this.motion(model, animate, false));
    this.hand.hideCard(card);
    return flight;
  }

  // A card of yours that went early and was not taken: the next relayout puts it back in the fan.
  recallOwn(card: Card): void {
    this.trick.recall(card);
  }

  // Everything in the air lands where it was going.
  finishMotion(): void {
    this.trick.finishAll();
  }

  // The table's own measurements again, once its faces have loaded.
  refit(): void {
    this.top.fit();
    this.roundPanel.measure();
    this.scoreboard.measure();
    // Sizes taken with the fonts that stood in for the real ones must not be kept as the largest.
    this.sizes.clear();
    this.fitChanged();
    this.view.refit();
    // The scaled table's strip and line fit what their faces measure.
    if (this.last !== null) {
      this.fitChrome(this.last, this.scaledFor(this.last.seats.length));
    }
  }
}
