import type { Card } from "../net/protocol";
import { NO_CHANGE, type Change } from "../play/store";
import type { TableModel } from "../play/model";
import { animates, type Pace } from "../play/motion";
import { el } from "../dom/el";
import { currentLanguage } from "../i18n/language";
import { t } from "../i18n/t";
import { BidBubble, textFor, type Hang } from "./bidBubble";
import { BidStrip } from "./bidStrip";
import { CornerButtons } from "./buttons";
import { EdgePanel } from "./edgePanel";
import { edgeMiddles, seatRects } from "./geometry/edges";
import { FREE, QUESTION_TEXT, TRICK_TEXT, WIDEST_FAN, layOut, layOutCompact, roundLinesFor, tabReach, wantedFor, type Layout, type Sizes } from "./geometry/layout";
import { CORNER_AIR as CORNER_PHONE_AIR, EDGE, FOREHEAD_NOTICE_WIDTH, PORTRAIT_MIDDLE, layoutPhone, noticeBox, type PhoneLayout, type PhoneMeasures } from "./geometry/phone";
import { humanSeated, isTop, stepsFromBottom } from "./geometry/seats";
import { desktopArrangement, laidArrangement, phoneArrangement, phoneFan, yourCardTop, type Arrangement, type Spot } from "./geometry/spots";
import { leadSeat } from "./geometry/trick";
import { ForeheadNoticeView, NOTICE_BODY_LEAST, NOTICE_TITLE_LEAST } from "./foreheadNotice";
import { HandView } from "./hand";
import { OpenCardsView, placeCompactRows, placePhoneRows, placeRow, placeWholeRows, toTable, type RowPlace } from "./openCards";
import { LeadMark } from "./leadMark";
import { ColumnsTab, PhoneChip, PromptLine } from "./phoneChrome";
import { PhoneControl } from "./phoneControl";
import { touched } from "./pointer";
import { RackView, shownFor } from "./rack";
import { TabletHint } from "./rotateHint";
import { RoundPanel, type RoundForm } from "./roundPanel";
import { Scoreboard } from "./scoreboard";
import { SeatPanel, countdownFor, foreheadFaceFor, panelScale, type HeldFace } from "./seatPanel";
import { bidStripWidth, centre, feltRadius, fitBox, hudScale, type Rect, type Size } from "./space";
import { TableTop } from "./tableTop";
import { TrickView } from "./trick";
import { TrickPanel } from "./trickPanel";
import { TrumpTray } from "./trumpTray";
import { laidFit, type Fit, type TableView, type ViewLayout } from "./view";

export interface SceneOptions {
  // How much the table moves now: the viewer's setting.
  pace(): Pace;
  // Whether the table is an online one, which the phone's corner button says.
  online?(): boolean;
}

// Whether two layouts draw the same table: the same kind, the same fit of the desktop's, and for the phone's
// the same window and scale.
export function sameLayout(a: ViewLayout, b: ViewLayout): boolean {
  if (a.kind === "desktop") {
    return b.kind === "desktop" && a.fit === b.fit;
  }
  return b.kind === "phone" && a.scale === b.scale && a.size.w === b.size.w && a.size.h === b.size.h;
}

// What the whole table's view draws over the table that an open row keeps clear of: the panels, the buttons, the hint and the
// tabs of the edge panels.
const HUD_PARTS = ".panel, .edge-tab";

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
  private readonly opens: OpenCardsView[] = [];
  private readonly bubbles: BidBubble[] = [];
  private readonly trick = new TrickView();
  private readonly leadMark = new LeadMark();
  private readonly roundPanel = new RoundPanel();
  private readonly scoreboard = new Scoreboard();
  private readonly trickPanel = new TrickPanel();
  private readonly buttons = new CornerButtons();
  private readonly hint = new TabletHint();
  private readonly notice = new ForeheadNoticeView();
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
    show: (open, form) => {
      this.scoreboard.element.hidden = form !== "desktop" && !open;
      // The phone's layout says which columns show there.
      if (form !== "phone") {
        this.scoreboard.setFolded(form === "desktop" && !open);
      }
    },
  });
  // The round chip, which opens the scores, the tab of the scores' columns, the line above your hand, the control beside the
  // buttons, and the layer the racks are in, which is drawn in the table's units: the phone's.
  private readonly chip = new PhoneChip(() => this.scoreEdge.toggle());
  private readonly columns = new ColumnsTab(() => this.placePhoneEdges());
  private readonly rackLayer = el("div", { class: "rack-layer" });
  private readonly prompt = new PromptLine();
  private readonly control = new PhoneControl();
  private readonly handlers: Record<"history" | "lastTrick" | "menu", () => void> = {
    history: () => undefined,
    lastTrick: () => undefined,
    menu: () => undefined,
  };
  private layout: ViewLayout = { kind: "desktop", fit: "whole" };
  private phoneLayouts = new Map<string, PhoneLayout>();
  // What the phone's layout is told that only the live panels know, measured once for the players, the language and the
  // faces, whichever moment of the game it is.
  private phoneSizes: { generation: number; measures: PhoneMeasures } | null = null;
  private phonePlaced: PhoneLayout | null = null;
  // Where the Forehead notice stands on the phone's table, for the layout and the size it was found for.
  private noticeAt: { layout: PhoneLayout; size: Size; box: Rect } | null = null;
  // Whether every column of the phone's scores is shown whatever the player asked, which a lesson holds for a step.
  private columnsHeld = false;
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
    // Tab goes through the hud in this order. The notice is the last, over the panels it stands among.
    view.hud.append(this.buttons.element, this.roundPanel.element, this.trickEdge.element, this.scoreEdge.element, this.hint.element, this.notice.element);
    view.top.append(this.bidStrip.element);
    // A resize that keeps the desktop's table places the seats, the strip and the panels again, and is told by the
    // view alone.
    view.setFitter((size) => this.fitLaid(size));
    view.onRefit(() => this.refitted());
    this.trickEdge.setChooseHandler(() => this.chosen());
    this.scoreEdge.setChooseHandler(() => this.chosen());
    this.buttons.onHistory(() => this.handlers.history());
    this.buttons.onLastTrick(() => this.handlers.lastTrick());
    this.buttons.onMenu(() => this.handlers.menu());
  }

  // Draws the table in this layout. Between the desktop's table and the phone's, whatever is in the air lands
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
    // Also in the middle of a draw, whose sizes may be what changed the layout.
    this.showHud();
    this.phoneLayouts.clear();
    if (kind === "phone" && layout.kind !== "phone") {
      this.scoreboard.setColumns("full");
      this.trickPanel.setBrief(false);
    }
    const form = layout.kind === "phone" ? "phone" : layout.kind === "desktop" && layout.fit === "compact" ? "compact" : "desktop";
    this.trickEdge.setForm(form);
    this.scoreEdge.setForm(form);
    // The view asks for a layout only where the table is laid out, so the last one must not outlive that.
    this.laid = null;
    this.laidView = null;
    if (layout.kind !== "desktop") {
      this.leaveLaid();
    }
    this.view.setLayout(layout);
    this.control.setShrunk(layout.kind === "phone" && layout.scale < 1);
    if (layout.kind !== kind) {
      this.mount();
      // The names' column is as wide as the names are in the table it is drawn in.
      this.scoreboard.measure();
    }
  }

  // Puts each element in the layer its layout draws it in. The desktop's are all in the table's space, in the
  // order they were made; the phone's panels, hand, bid strip, buttons and trump are in the stage, which is the
  // window's own units.
  private mount(): void {
    const { space, stage, top, hud } = this.view;
    if (this.layout.kind === "desktop") {
      this.trick.element.style.transform = "";
      this.tray.leaveSmall();
      this.phonePlaced = null;
      this.columns.element.remove();
      hud.append(this.buttons.element, this.roundPanel.element, this.trickEdge.element, this.scoreEdge.element, this.hint.element, this.notice.element);
      space.append(this.top.element, this.tray.element, this.trick.element, this.leadMark.element, this.hand.element);
      this.racks.forEach((rack, seat) => space.append(rack.element, this.panels[seat].element, this.bubbles[seat].element, this.opens[seat].element));
      top.append(this.bidStrip.element);
      this.hand.setFan(null);
      this.bidStrip.place(null);
      this.buttons.setIconsOnly(false);
      this.buttons.setMenu(false, false);
      return;
    }
    this.trick.element.append(this.leadMark.element);
    this.rackLayer.append(...this.racks.map((rack) => rack.element));
    this.scoreEdge.element.append(this.columns.element);
    stage.append(
      this.rackLayer,
      this.buttons.element,
      this.chip.element,
      this.trickEdge.element,
      this.scoreEdge.element,
      this.tray.element,
      this.trick.element,
      this.hand.element,
      ...this.panels.map((panel) => panel.element),
      ...this.bubbles.map((bubble) => bubble.element),
      ...this.opens.map((open) => open.element),
      this.bidStrip.element,
      this.prompt.element,
      ...this.control.elements,
      this.notice.element,
    );
    this.buttons.setIconsOnly(true);
    this.buttons.setMenu(true, this.options.online?.() ?? false);
  }

  // The phone's layout for this many seats, in the window's own units, with the panels measured as they are now.
  private phoneFor(seatCount: number, watched: boolean, model: TableModel | null): PhoneLayout | null {
    if (this.layout.kind !== "phone") {
      return null;
    }
    const { size, scale } = this.layout;
    const measures = this.phoneMeasures(model);
    const key = JSON.stringify([seatCount, watched, measures]);
    let layout = this.phoneLayouts.get(key);
    if (layout === undefined) {
      layout = layoutPhone({ w: size.w / scale, h: size.h / scale }, seatCount, watched, measures);
      this.phoneLayouts.clear();
      this.phoneLayouts.set(key, layout);
    }
    return layout;
  }

  // How large the phone's panels are, at their widest for these players in this language, and how wide the control is with
  // its words. Kept until the players, the language or the faces change; nothing is kept while the stage is not drawn.
  private phoneMeasures(model: TableModel | null): PhoneMeasures {
    if (this.phoneSizes !== null && this.phoneSizes.generation === this.generation && this.phoneSizes.measures.control === this.control.wideWidth()) {
      return this.phoneSizes.measures;
    }
    const chip = this.chip.size();
    const scores = { full: this.scoreboard.sizeWith("full"), points: this.scoreboard.sizeWith("points"), names: this.scoreboard.sizeWith("names") };
    const seats = model === null ? [] : model.seats.map((seat) => ({ name: seat.name, gender: seat.gender }));
    const named = seats.length === 0 ? [{ name: "X", gender: "male" as const }] : seats;
    const trick = { full: TrickPanel.widest(this.view.stage, named), brief: TrickPanel.widest(this.view.stage, named, true) };
    const measures: PhoneMeasures = {
      chip: chip ?? { w: 150, h: 44 },
      scores: scores.full.w > 0 ? scores : { full: { w: 190, h: 100 }, points: { w: 150, h: 100 }, names: { w: 112, h: 100 } },
      trick: trick.full.w > 0 ? trick : { full: { w: 196, h: 92 }, brief: { w: 160, h: 62 } },
      control: this.control.wideWidth(),
    };
    if (chip !== null && scores.full.w > 0 && trick.full.w > 0 && model !== null) {
      this.phoneSizes = { generation: this.generation, measures };
    }
    return measures;
  }

  // The phone's wood where the layout has it, with the played cards drawn to suit.
  private placePhone(layout: PhoneLayout, model: TableModel | null): void {
    const into = this.view.placeWood(layout.table);
    this.trick.element.style.transform = into;
    this.rackLayer.style.transform = into;
    // Whether the table is online is known only once its first state arrives, after the table is mounted.
    this.buttons.setMenu(true, this.options.online?.() ?? false);
    const stage = this.view.stage.style;
    stage.setProperty("--lift-legal", `${layout.hand?.liftLegal ?? 0}px`);
    stage.setProperty("--lift-sel", `${layout.hand?.liftSel ?? 0}px`);
    this.bidStrip.place(layout.row);
    this.prompt.update(model, layout.prompt);
    this.control.place(layout.control);
    // The notices are outside the stage, and stand between the corners.
    const corner = layout.control ?? layout.buttons[layout.buttons.length - 1];
    this.view.root.closest<HTMLElement>(".window")?.style.setProperty("--corner", `${Math.max(layout.chip.w + EDGE, corner.x + corner.w) + CORNER_PHONE_AIR}px`);

    this.phonePlaced = layout;
    this.placePhoneEdges();
    if (model !== null) {
      this.chip.update(model, this.scoreEdge.isOpen);
    }
    this.placeNotice();
  }

  // Puts the phone's panels and their tabs where the layout has them, open where they cover nothing until the player chooses.
  // The scores lie over what is beside them while the player has asked for every column.
  private placePhoneEdges(): void {
    const layout = this.phonePlaced;
    if (layout === null) {
      return;
    }
    const { trick, scores } = layout.panels;
    this.trickPanel.setBrief(trick.form === "brief");
    const whole = scores.columns !== null && (this.columns.showsAll || this.columnsHeld);
    this.scoreboard.setColumns(whole ? "full" : scores.form);
    const edges = [
      { edge: this.trickEdge, place: trick, box: trick.box },
      { edge: this.scoreEdge, place: scores, box: whole ? scores.whole : scores.box },
    ];
    for (const { edge, place, box } of edges) {
      edge.setOpen(edge.choice ?? place.fits);
      const style = edge.element.style;
      style.setProperty("--panel-x", `${box.x}px`);
      style.setProperty("--panel-y", `${box.y}px`);
      style.setProperty("--panel-w", `${box.w}px`);
      style.setProperty("--tab-x", `${place.tab.x}px`);
      style.setProperty("--tab-y", `${place.tab.y}px`);
    }
    this.columns.place(this.scoreEdge.isOpen ? scores.columns : null, whole);
    this.chip.element.setAttribute("aria-expanded", String(this.scoreEdge.isOpen));
  }

  // Every column of the phone's scores is held shown, or let go to the player's own choice with the tab, which is left as it was.
  holdAllColumns(held: boolean): void {
    if (held !== this.columnsHeld) {
      this.columnsHeld = held;
      this.placePhoneEdges();
    }
  }

  // Both edge panels are held open, or let go to the player's own choice, and the table is fitted again.
  holdPanelsOpen(held: boolean): void {
    this.trickEdge.hold(held);
    this.scoreEdge.hold(held);
    this.chosen();
  }

  // The player chose a panel open or shut with its tab or the chip: the desktop's table is fitted again, and the phone's
  // panels are placed.
  private chosen(): void {
    if (this.layout.kind === "phone") {
      this.placePhoneEdges();
      return;
    }
    this.view.refit();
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

  // Told when the menu or pause button of the phone's table or of the compact one is tapped.
  onMenu(handler: () => void): void {
    this.handlers.menu = handler;
  }

  private ensureSeats(count: number): void {
    // The phone's table has the racks in a layer of their own, and the panels and bubbles in the stage.
    const phone = this.layout.kind === "phone";
    const into = phone ? this.view.stage : this.view.space;
    while (this.panels.length < count) {
      const rack = new RackView();
      (phone ? this.rackLayer : this.view.space).append(rack.element);
      this.racks.push(rack);
      const panel = new SeatPanel();
      into.append(panel.element);
      this.panels.push(panel);
      const bubble = new BidBubble();
      into.append(bubble.element);
      this.bubbles.push(bubble);
      const open = new OpenCardsView();
      into.append(open.element);
      this.opens.push(open);
    }
    for (let seat = count; seat < this.panels.length; seat++) {
      this.panels[seat].hide();
      this.racks[seat].hide();
      this.bubbles[seat].dismiss();
      this.opens[seat].hide();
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

  // The corner panels and buttons are drawn with a game only. The desktop's are in a layer of their own, which the phone's
  // table has no use for.
  private showHud(): void {
    const none = this.seatCount === 0;
    this.view.hud.hidden = none || this.layout.kind === "phone";
    for (const node of [this.buttons.element, this.chip.element, this.trickEdge.element, this.scoreEdge.element]) {
      node.hidden = none;
    }
  }

  // Draws the model at once and resolves when the motion it started has ended. No model draws the
  // table alone, with no seats and no corner panels.
  async relayout(model: TableModel | null, change: Change, animate: boolean): Promise<void> {
    this.seatCount = model === null ? 0 : model.seats.length;
    this.showHud();
    this.watched = model !== null && !humanSeated(model.seats.length, model.humanSeat);
    if (model === null) {
      const empty = this.phoneFor(4, false, null);
      if (empty !== null) {
        this.placePhone(empty, null);
      }
      this.ensureSeats(0);
      this.tray.hide();
      this.trick.clear();
      this.leadMark.set(null);
      this.hand.element.hidden = true;
      this.bidStrip.update(null);
      this.prompt.update(null, null);
      this.last = null;
      this.arrangement = null;
      this.laidView = null;
      this.fitTable(null);
      return;
    }

    const seatCount = model.seats.length;
    this.ensureSeats(seatCount);

    // The corner panels, shown from the first game state on, and the strip while you are asked for a bid. They
    // come first: a laid-out table and the phone's are solved for their sizes.
    const headingChanged = this.roundPanel.update(model);
    this.scoreboard.update(model);
    this.trickPanel.update(model);
    this.chip.update(model, this.scoreEdge.isOpen);
    this.bidStrip.update(model);
    this.noteSizes(model, headingChanged);
    // The window's table may change with what the sizes now are, before anything is drawn for it.
    this.fitChanged();
    this.view.refit(false);

    const phone = this.phoneFor(seatCount, this.watched, model);
    if (phone === null) {
      this.tray.update(seatCount, model.trump);
    } else {
      this.placePhone(phone, model);
      this.tray.updateSmall(phone.trump, model.trump);
    }
    const arrangement = this.arrangementFor(model, phone);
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
        this.opens[index].hide();
        return;
      }
      this.panels[index].update(seat, spot.panel, {
        // activeSeat is -1 between turns: no ring anywhere is what the table shows then.
        active: model.activeSeat === index,
        biddingOpen,
        human: index === model.humanSeat,
        look: spot.look,
        face: this.faceFor(model, index, spot),
      });
      this.followPanel(index, spot);
      this.opens[index].update(model.open?.[index] ?? [], seat.name, index);

      // Every rack but yours: your hand is the fan at the bottom. A watcher's seat 0 has one on the
      // rim, in line with its panel. A card the phone's plate holds up is not in the rack too.
      const shown = shownFor(seat);
      if (spot.rack === null || (spot.face !== undefined && shown.faces.length > 0)) {
        this.racks[index].hide();
      } else {
        this.racks[index].update(shown, spot.rack);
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
    this.hand.setFan(phone === null ? null : phone.hand === null ? null : phoneFan({ ...phone, hand: phone.hand }));
    this.hand.update(model.hand, humanSeated(seatCount, model.humanSeat));

    this.placeTable(model);

    // Bids said out loud, never waited for.
    this.announceBids(last, model, arrangement, animate && animates(this.options.pace()));
    this.last = model;

    await flights;
  }

  // The card a seat holds face up over its portrait. The phone's plates show it as large as a card on the felt, where the
  // desktop's racks show it small. The other panels draw it larger when it is pointed at, in a Forehead round only, and never
  // yours: in any other round the one hand that is seen is your own, which lies in front of you.
  private faceFor(model: TableModel, seat: number, spot: Spot): HeldFace | null {
    const card = shownFor(model.seats[seat]).faces[0];
    if (card === undefined) {
      return null;
    }
    if (spot.look === "plate") {
      return spot.face === undefined ? null : { card, size: spot.face, across: PORTRAIT_MIDDLE, down: spot.face.down };
    }
    return model.roundType === "forehead" && seat !== model.humanSeat ? foreheadFaceFor(card, spot.look) : null;
  }

  // The table in the form the window gives it: where each seat stands, on the phone's table, laid out or whole.
  private arrangementFor(model: TableModel, phone: PhoneLayout | null): Arrangement {
    const seatCount = model.seats.length;
    if (phone !== null) {
      return phoneArrangement(phone, seatCount, model.humanSeat);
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

  // How a bubble hangs over this seat: as large as the panel is drawn, and inside the view. The phone's table draws
  // every bubble at one size, in the window's own units, where the layout found it room.
  private hangOver(spot: Spot): Hang {
    if (this.layout.kind === "phone" && spot.bubble !== undefined) {
      return { panel: spot.panel, scale: 1, leastTop: -Infinity, at: spot.bubble };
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
          this.panels[seat].hold(model.seats[seat], this.faceFor(model, seat, spot));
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

  // The desktop's form measured while the phone is drawn: a window the compact form may or may not fit is asked, and the
  // answer needs its panels as the compact form draws them. They stand in the hud, under its styles, for the moment.
  private asCompact<T>(measure: () => T): T {
    if (this.layout.kind !== "phone") {
      return measure();
    }
    const { hud, frame, root } = this.view;
    const wasHidden = hud.hidden;
    const hadCompact = frame.dataset.compact !== undefined;
    hud.hidden = false;
    frame.dataset.compact = "";
    root.classList.remove("phone");
    hud.append(this.buttons.element, this.roundPanel.element, this.trickEdge.element, this.scoreEdge.element, this.hint.element);
    this.buttons.setIconsOnly(false);
    try {
      return measure();
    } finally {
      hud.hidden = wasHidden;
      if (!hadCompact) {
        delete frame.dataset.compact;
      }
      root.classList.add("phone");
      this.view.stage.prepend(this.buttons.element);
      this.chip.element.after(this.trickEdge.element, this.scoreEdge.element);
      this.buttons.setIconsOnly(true);
    }
  }

  private measure(form: SizeForm): Sizes | null {
    return this.asCompact(() => this.measureHere(form));
  }

  private measureHere(form: SizeForm): Sizes | null {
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
      this.placePhoneOpen(model);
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
      this.placeNotice();
      this.placeOpen(laid, model);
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
    this.placeNotice();
    this.placeOpen(laid, model);
  }

  // The open cards of each seat, beside its panel in the table's units: where the table is laid out, where it is compact and
  // where it is drawn whole.
  private placeOpen(laid: Layout | null, model: TableModel | null): void {
    const seatCount = model === null ? 0 : model.seats.length;
    const view = this.laidView;
    const placement = this.view.placement;
    let rows: (RowPlace | null)[] | null = null;
    if (model !== null && laid !== null && laid.compact && view !== null) {
      rows = placeCompactRows(laid, seatCount, view, model.trickCount);
    } else if (model !== null && laid === null && placement !== null) {
      rows = this.wholeRows(model, placement.fit, placement.height);
    }
    this.opens.forEach((open, seat) => {
      const cards = model === null ? [] : (model.open?.[seat] ?? []);
      if (model === null || cards.length === 0 || seat >= seatCount) {
        open.hide();
        return;
      }
      const position = stepsFromBottom(seatCount, model.humanSeat, seat);
      if (laid === null) {
        const row = rows?.[position] ?? null;
        if (row === null) {
          open.hide();
        } else {
          open.stand({ x: row.x, y: row.y }, row.scale, row.room);
        }
        return;
      }
      if (view === null) {
        open.hide();
        return;
      }
      const row = rows === null ? placeRow(laid, position, position === 0 || isTop(seatCount, position), view.w) : rows[position];
      if (row === null) {
        open.hide();
        return;
      }
      open.stand(toTable(laid, row), row.scale / laid.board, row.room);
    });
  }

  // The whole table's rows, in the table's units: clear of the other seats and of whatever the view draws over the table, which
  // is read from the view in pixels and put into the table's units.
  private wholeRows(model: TableModel, fit: Fit, height: number): (RowPlace | null)[] {
    const seatCount = model.seats.length;
    const spots = this.arrangement?.spots ?? [];
    const bottom = humanSeated(seatCount, model.humanSeat) ? model.humanSeat : 0;
    const panels = Array.from({ length: seatCount }, (_, step) => spots[(step + bottom) % seatCount]?.panel ?? null);
    const { hud } = this.view;
    const origin = hud.getBoundingClientRect();
    const inTable = (box: DOMRect): Rect => ({ x: (box.x - origin.x - fit.x) / fit.scale + fitBox.x, y: (box.y - origin.y - fit.y) / fit.scale + fitBox.y, w: box.width / fit.scale, h: box.height / fit.scale });
    const blocked = Array.from(hud.querySelectorAll<HTMLElement>(HUD_PARTS))
      .filter((node) => node.getClientRects().length > 0 && node.getBoundingClientRect().width > 0)
      .map((node) => inTable(node.getBoundingClientRect()));
    const bounds = { x: (0 - fit.x) / fit.scale + fitBox.x, y: (0 - fit.y) / fit.scale + fitBox.y, w: origin.width / fit.scale, h: height / fit.scale };
    return placeWholeRows(panels, blocked, bounds, model.trickCount, 1 / fit.scale);
  }

  // The phone's rows, in the window's units, over the plates.
  private placePhoneOpen(model: TableModel | null): void {
    const layout = this.phonePlaced;
    const seatCount = model === null ? 0 : model.seats.length;
    const rows = model === null || layout === null || this.layout.kind !== "phone" ? [] : placePhoneRows(layout, seatCount, model.trickCount);
    this.opens.forEach((open, seat) => {
      const cards = model === null ? [] : (model.open?.[seat] ?? []);
      const row = model === null || seat >= seatCount ? null : (rows[stepsFromBottom(seatCount, model.humanSeat, seat)] ?? null);
      if (row === null || cards.length === 0) {
        open.hide();
        return;
      }
      open.stand({ x: row.x, y: row.y }, row.scale, row.room);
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

  // The Forehead notice is up or down, as the game says: nobody bids until it is read.
  setForeheadNotice(up: boolean): void {
    if (up === this.notice.isUp) {
      return;
    }
    this.notice.setUp(up);
    this.placeNotice();
  }

  // Told when the notice's OK is pressed.
  onForeheadOk(handler: () => void): void {
    this.notice.onOk(handler);
  }

  // Stands the notice where the table has room for it: over the middle of the felt, as wide as the bid strip and narrower
  // where its corners would leave the felt, or on the phone's table where the layout finds it room. The words are the
  // shorter where nothing can be hovered over, on a touch screen and on the phone's table.
  private placeNotice(): void {
    if (!this.notice.isUp) {
      return;
    }
    if (this.layout.kind === "phone") {
      if (this.phonePlaced !== null) {
        this.placePhoneNotice(this.phonePlaced);
      }
      return;
    }
    this.notice.setShort(touched());
    const placement = this.view.placement;
    const laid = this.laid;
    if (laid !== null) {
      this.notice.fit({
        centre: laid.centre,
        title: Math.max(NOTICE_TITLE_LEAST, QUESTION_TEXT * laid.scales.strip),
        body: Math.max(NOTICE_BODY_LEAST, TRICK_TEXT * laid.scales.trick),
        widest: laid.strip.w,
        reach: feltRadius * laid.board,
      });
    } else if (placement !== null) {
      const { fit } = placement;
      // The whole table's text is the stylesheet's: the strip is enlarged under a finger, and the panels' text is never under
      // half its size there.
      const strip = fit.scale * this.bidStrip.enlargement();
      const hud = touched() ? Math.max(hudScale * fit.scale, 0.55) : hudScale * fit.scale;
      this.notice.fit({
        centre: { x: fit.x + (centre.x - fitBox.x) * fit.scale, y: fit.y + (centre.y - fitBox.y) * fit.scale },
        title: Math.max(NOTICE_TITLE_LEAST, QUESTION_TEXT * strip),
        body: Math.max(NOTICE_BODY_LEAST, TRICK_TEXT * hud),
        widest: bidStripWidth * strip,
        reach: feltRadius * fit.scale,
      });
    }
  }

  private placePhoneNotice(layout: PhoneLayout): void {
    this.notice.setShort(true);
    const size = this.notice.measure(FOREHEAD_NOTICE_WIDTH);
    const kept = this.noticeAt;
    const box = kept !== null && kept.layout === layout && kept.size.w === size.w && kept.size.h === size.h ? kept.box : noticeBox(layout, size);
    this.noticeAt = { layout, size, box };
    this.notice.stand({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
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

  // The browser's full screen changed, or the pointer did: the control beside the buttons is drawn again, and the table with
  // it where the control takes room from the hand.
  refreshControl(): void {
    this.placeHint();
    this.placeNotice();
    if (this.control.refresh() && this.last !== null) {
      this.phoneSizes = null;
      void this.relayout(this.last, NO_CHANGE, false);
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

  // Ends when nothing is in the air, the card you played included, which no drawing waits for.
  async landed(): Promise<void> {
    await this.trick.landed();
  }

  // The table's own measurements again, once its faces have loaded.
  refit(): void {
    const layout = this.layout;
    this.notice.forget();
    this.roundPanel.measure();
    this.scoreboard.measure();
    // Also while another table is drawn: the window may become a phone's later.
    this.chip.measure();
    // Sizes taken with the fonts that stood in for the real ones must not be kept as the largest.
    this.sizes.clear();
    this.phoneSizes = null;
    this.fitChanged();
    this.view.refit();
    // The phone's table is solved for what its panels measure, which follows the faces, and these may have changed the table.
    if ((this.layout.kind === "phone" || this.layout !== layout) && this.last !== null) {
      void this.relayout(this.last, NO_CHANGE, false);
    }
  }
}
