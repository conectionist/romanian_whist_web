import { startAnalytics } from "./analytics/analytics";
import { soloRequestFrom, createSolo } from "./dev/solo";
import { DecodeError } from "./net/decode";
import { Connection, type Status } from "./net/connection";
import type { ClientMessage, Profile, ServerMessage, TableState } from "./net/protocol";
import { StillHere } from "./net/stillHere";
import { socketUrl } from "./net/socket";
import { Controller } from "./play/controller";
import { modelOf, type TableModel } from "./play/model";
import { currentPace, storePace, storedPace } from "./play/motion";
import { Flow, type Memory } from "./play/flow";
import { announcementFor, noticeAnnouncement, promptAnnouncement } from "./play/announce";
import { ForeheadNotice } from "./play/foreheadNotice";
import { Keyboard } from "./play/keyboard";
import { atTable, gameOn, type SheetName } from "./play/sheets";
import { PlaybackQueue } from "./play/queue";
import { NO_CHANGE, Store, type Change } from "./play/store";
import { Announcer } from "./dom/announcer";
import { el } from "./dom/el";
import { preload, retryWhenOnline } from "./dom/pictures";
import { cardBackUrl, deckUrls } from "./assets/assets";
import { holdNote } from "./sheets/roundSheet";
import { rotateHint } from "./table/rotateHint";
import { seatingOf } from "./sheets/seating";
import { MenuBar, menuStateFor } from "./menu/menuBar";
import { MenuPage } from "./lobby/menuPage";
import { addressMove, pathFor, linkFor, tableCodeFrom, type Entered } from "./lobby/address";
import { BannerRoom } from "./lobby/bannerRoom";
import { Notices, connectionText, errorText, presenceNews, stillHereText, waitingText, type Shown } from "./lobby/notices";
import { RESTART, RestartNotice } from "./lobby/restartNotice";
import { defaults, loadSetup, saveSetup, type Setup } from "./lobby/setup";
import { LanguageDialog, askLanguage } from "./lobby/languageDialog";
import { loadProfile, saveProfile } from "./lobby/profile";
import { versionsOf } from "./about/links";
import { startIn } from "./i18n/document";
import { LANGUAGES, addressForLanguage, currentLanguage, keepLanguage, languageFromSearch, storeLanguage, storedLanguage } from "./i18n/language";
import { forgetHeard } from "./net/forgotten";
import { forgetBrowser } from "./storage/stored";
import { t } from "./i18n/t";
import { Sheets } from "./sheets/host";
import { loadFonts } from "./table/fonts";
import { watchFullscreen } from "./table/fullscreen";
import { keepFieldInView } from "./dom/editing";
import { choiceFor, drawingFor } from "./table/drawing";
import { sameChoice, type LayoutChoice } from "./table/layoutChoice";
import { LayoutWatch, type WindowLayout } from "./table/layoutWatch";
import { TableScene } from "./table/renderer";
import { TooSmall } from "./table/tooSmall";
import { TableView } from "./table/view";
import { Aside } from "./tutorial/aside";
import { HUMAN_SEAT } from "./tutorial/lesson";
import { Tutorial } from "./tutorial/tutorial";
import "./table/styles/fonts.css";
import "./table/styles/theme.css";
import "./table/styles/table.css";
import "./table/styles/panel.css";
import "./table/styles/rack.css";
import "./table/styles/cards.css";
import "./table/styles/hud.css";
import "./table/styles/tray.css";
import "./table/styles/strip.css";
import "./table/styles/touch.css";
import "./table/styles/phone.css";
import "./table/styles/compact.css";
import "./table/styles/notice.css";
import "./sheets/styles/sheet.css";
import "./lobby/styles/lobby.css";
import "./sheets/styles/race.css";
import "./sheets/styles/phone.css";
import "./tutorial/styles/coach.css";

// The live page: the connection feeds the queue, which draws the table, and a click goes back
// through the controller. A page is told what the connection is doing, and whether it is at a table,
// in the body's data-status, which the browser tests read.
const body = document.body;

// Before the language is asked for, so that someone who leaves at that question is counted too. Nothing waits for it.
const counted = startAnalytics();

// The language is fixed before anything below makes a string: what the address asks for, else what
// the browser kept from the last visit, else what the person says, the first time.
startIn(languageFromSearch(window.location.search) ?? storedLanguage() ?? (await askLanguage()), document);

function status(value: string): void {
  body.dataset.status = value;
  if (value === "at a table") {
    // The whole deck, ahead of the deals that show it.
    preload([cardBackUrl, ...deckUrls()]);
  }
}

retryWhenOnline();

const frame = el("div", { class: "window" });
document.getElementById("app")?.append(frame);
// The menu bar is 46 pixels of the window where there is one, and the table takes the rest.
frame.style.setProperty("--band", "46px");

const view = new TableView(frame);
const scene = new TableScene(view, { pace: currentPace, online: () => store.state.table?.mode === "online" });
const store = new Store();

// Whether the table moves for what is drawn now: the viewer's pace, and not in a background tab.
const animates = () => currentPace() !== "off" && document.visibilityState !== "hidden";

const foreheadNotice = new ForeheadNotice();

// The table as it is drawn and as the keys read it: an answer that waits to be taken counted, and no question while the
// Forehead notice is up, so that nothing to answer shows, or can be answered, before the notice is read.
function shownModel(): TableModel | null {
  const adjusted = controller.adjust(modelOf(store.state));
  const model = adjusted === null ? null : tutorial.openCards(adjusted);
  return model !== null && foreheadNotice.isUp ? { ...model, prompt: null } : model;
}

function draw(change: Change, animate: boolean): Promise<void> {
  scene.setForeheadNotice(foreheadNotice.isUp);
  return scene.relayout(shownModel(), change, animate);
}

// Draws the table as it stands, for a click. With the table's pace, so the flight your card has just
// started is not cut short.
const redraw = (): Promise<void> => draw(NO_CHANGE, animates());

const connection: Connection = new Connection({
  url: socketUrl(window.location),
  language: currentLanguage(),
  onStatus: (value: Status) => {
    status(value === "open" ? "connected" : value);
    lastStatus = value;
    wasConnected = wasConnected || value === "open";
    if (value !== "open") {
      // A restart is told again, right after the welcome, to a page that comes back during it.
      restartNotice.drop();
    }
    // The server counts a new connection as the person here, whatever it asked the last one.
    stillHere.answered();
    syncedHere = false;
    render();
  },
  onUnreadable: (error: DecodeError) => console.error(`The server sent what the page cannot read: ${error.message}`),
  onMessage: (message) => handle(message),
});

const stillHere = new StillHere();

// Anything the page sends answers the server's question whether the person is still there.
function send(message: ClientMessage): boolean {
  // A lesson plays the server's part for its own table, and the person's question whether they are here still goes to
  // the real one.
  if (tutorial.on && message.type !== "back") {
    return tutorial.send(message);
  }
  const sent = connection.send(message);
  if (sent) {
    stillHere.sent(performance.now());
  }
  return sent;
}

const controller: Controller = new Controller({
  send,
  store,
  table: {
    playOwn: (card) => void scene.playOwn(card, animates()),
    recallOwn: (card) => scene.recallOwn(card),
  },
  redraw: () => void redraw(),
});

scene.bidStrip.setHandler((bet) => controller.onBid(bet));

// What the page keeps in the browser between visits: the last New Game and who you are online.
let remembered: Setup = loadSetup() ?? defaults(Math.random);
let profile: Profile | null = loadProfile();

const memory: Memory = {
  setup: () => remembered,
  keepSetup: (setup) => {
    remembered = setup;
    saveSetup(setup);
  },
  profile: () => profile,
  keepProfile: (kept) => {
    profile = kept;
    saveProfile(kept);
  },
};

const notices = new Notices(() => sheets.layer.takeKeyboardBack());
const restartNotice = new RestartNotice(
  notices,
  new BannerRoom(frame, notices.element, () => scene.placeHint()),
  (up) => sheets.layer.setBesideAsks(RESTART, up),
);
// Whether the page has been told yet that it is at a table or at none: until then it shows neither.
let synced = false;
let wasConnected = false;
let lastStatus: Status = "connecting";
// Whether this connection's sync has been taken in: until then the store holds what the last one was told.
let syncedHere = false;

// The sheets and the menu bar. What the sheets show is drawn after the table has, so a round sheet
// does not cover the last trick's sweep, and again whenever the player asks for another.
const flow: Flow = new Flow({
  send,
  store,
  changed: () => render(),
  keepPace: storePace,
  memory,
});

const sheets = new Sheets(
  {
    closeMenu: () => tutorial.press("close", () => flow.closeMenu()),
    openMenu: (sheet) => unlessLesson(() => flow.openMenu(sheet)),
    continueRound: () => flow.continueRound(),
    // The lesson's last step is the way out, and a way on from it: New Game opens on what was set up before.
    playAgain: () =>
      tutorial.on
        ? tutorial.press("finish", () => {
            flow.mainMenu();
            flow.openMenu("new-game");
          })
        : flow.playAgain(),
    mainMenu: () => tutorial.press("finish", () => flow.mainMenu()),
    resume: () => flow.resume(),
    askLeave: () => flow.askLeave(),
    settingsChanged: (values) => flow.changeSettings(values),
    deal: (setup) => flow.deal(setup),
    chooseCreate: (kept) => flow.chooseCreate(kept),
    createTable: (setup) => flow.createTable(setup),
    join: (code, kept) => flow.join(code, kept),
    cancelJoin: () => flow.cancelJoin(),
    back: () => flow.escape(),
    forgetBrowser: () => forgetEverything(),
    takeSeat: (seat) => flow.takeSeat(seat),
    seat: (seat, choice) => flow.chooseSeat(seat, choice),
    seatCount: (count) => flow.changeSeatCount(count),
    options: (options) => flow.changeOptions(options),
    replacement: (level) => flow.changeReplacement(level),
    turnTimer: (ms) => flow.changeTurnTimer(ms),
    fill: (level) => flow.fillSeats(level),
    start: () => flow.startGame(),
    leave: () => flow.mainMenu(),
  },
  { setup: () => remembered, profile: () => profile, pace: storedPace, motion: currentPace },
);

// What the server said of itself in its welcome, which About and the link to its source read.
let serverInfo: { version: string; commit: string } | null = null;

// The host that counts visits, for About to name.
let countedAt: string | null = null;

// The page forgets what it keeps in this browser and loads anew. The connection is closed first, so that no welcome
// writes the token again before the page has gone.
function forgetEverything(): void {
  connection.close();
  const storages = { local: null as Storage | null, session: null as Storage | null };
  try {
    storages.local = window.localStorage;
    storages.session = window.sessionStorage;
  } catch {
    // What the browser will not show cannot be cleared.
  }
  forgetBrowser(storages, LANGUAGES);
  window.location.reload();
}

// Another tab forgot this browser: this one lets go of its connection and loads anew, so that it does not write what
// was forgotten back. A token dropped on its own, because the server refused it, is no reason to.
window.addEventListener("storage", (event) => {
  let local: Storage | null = null;
  try {
    local = window.localStorage;
  } catch {
    // Without storage there is nothing another tab could have forgotten.
  }
  if (forgetHeard(event, local)) {
    connection.close();
    window.location.reload();
  }
});

// A press on the web app's own controls does nothing while a lesson is on: the lesson asks for its own.
function unlessLesson(run: () => void): void {
  if (!tutorial.on) {
    run();
  }
}

const menuBar = new MenuBar({
  newGame: () => unlessLesson(() => flow.openMenu("new-game")),
  settings: () => unlessLesson(() => flow.openMenu("settings")),
  rules: () => unlessLesson(() => flow.openMenu("rules")),
  exit: () => unlessLesson(() => flow.exit()),
});

// The language dialog again, from the main menu page. A new choice is kept and the page loaded anew in
// it, since every string was made in the old one; the same choice only closes it.
function changeLanguage(): void {
  const leave = () => {
    dialog.close();
    covered.dialog = false;
    coverPage();
    menuPage.language.focus();
  };
  const dialog = new LanguageDialog(
    {
      choose: (chosen) => {
        storeLanguage(chosen);
        if (chosen === currentLanguage()) {
          leave();
          return;
        }
        window.location.replace(addressForLanguage(window.location.href, chosen, storedLanguage() === chosen));
      },
      cancel: leave,
    },
    currentLanguage(),
  );
  covered.dialog = true;
  coverPage();
  document.body.append(dialog.element);
  dialog.focus();
}

// The sheet that is up, which the keyboard reads. The table takes the keys unless a sheet holds it or
// the language dialog is over the page.
let shownSheet: SheetName | null = null;
const appElement = document.getElementById("app") as HTMLElement;

// What covers the page: the language dialog, and the page for a window too small for the table. The page takes no touch
// and no key while either is there, and is given back when both have gone.
const covered = { dialog: false, tooSmall: false };

function coverPage(): void {
  appElement.inert = covered.dialog || covered.tooSmall;
}

const keyboard = new Keyboard({
  model: shownModel,
  live: () => !view.root.inert && !appElement.inert,
  menuLive: () => !appElement.inert,
  sheet: () => shownSheet,
  play: (slot) => controller.onPlay(slot),
  rest: () => scene.hand.rest(),
  bid: (bet) => controller.onBid(bet),
  continueRound: () => flow.continueRound(),
  pressNotice: () => pressNotice(),
  shortcut: (which) => menuBar.press(which),
  draw: (selected, focus) => {
    scene.hand.select(selected?.kind === "card" ? selected.value : null, focus && selected?.kind === "card");
    scene.bidStrip.select(selected?.kind === "bid" ? selected.value : null, focus && selected?.kind === "bid");
  },
  focusedChoice: () => {
    const node = document.activeElement;
    if (node instanceof HTMLElement && node.matches(".hand .hcard")) {
      return { kind: "card", value: Number(node.dataset.slot) };
    }
    if (node instanceof HTMLElement && node.matches(".bidstrip .opt")) {
      return { kind: "bid", value: Number(node.dataset.bid) };
    }
    return null;
  },
  release: () => {
    const node = document.activeElement;
    if (node instanceof HTMLElement && node.matches(".hand .hcard, .bidstrip .opt")) {
      node.blur();
    }
  },
});
scene.onForeheadOk(() => void pressNotice());
scene.hand.setHandler((slot, pointer) => keyboard.press(slot, pointer));
scene.hand.setFocusHandler((slot) => keyboard.focused("card", slot));
scene.bidStrip.setFocusHandler((bet) => keyboard.focused("bid", bet));
keyboard.install();

const announcer = new Announcer();

// What the connection says while a lesson is on waits here, and is taken in when the lesson ends: only the last sync and
// what came after it say how things stand.
const aside = new Aside();

const tutorial = new Tutorial({
  frame,
  scene,
  cardOnTable: (seat) => store.state.snapshot?.table.cards.find((played) => played.seat === seat)?.card ?? null,
  deliver: (messages) => messages.forEach((message) => take(message)),
  leave: () => flow.mainMenu(),
  say: (text) => announcer.say(text),
  kept: () => [announcer.element],
  covered: () => appElement.inert,
  table: () => ({ bar: !barlessNow, phone: chosenNow?.kind === "phone" }),
  ended: () => aside.release().forEach((message) => handle(message)),
});

const menuPage = new MenuPage({ newGame: () => flow.openMenu("new-game"), tutorial: () => tutorial.start(remembered.human.gender, Math.random), playOnline: () => flow.openMenu("online"), language: changeLanguage, settings: () => flow.openMenu("settings"), rules: () => flow.openMenu("rules"), about: () => flow.openMenu("about") });
frame.append(menuPage.element, menuBar.element, notices.element, sheets.layer.element, announcer.element, rotateHint());
// The notices ask what no sheet asks, and are answered only by their own buttons, so Tab reaches them from an
// open sheet.
sheets.layer.keepBeside(notices.element);

scene.onHistory(() => unlessLesson(() => flow.openMenu("history")));
scene.onLastTrick(() =>
  tutorial.press("lastTrick", () => {
    flow.openMenu("last-trick");
    tutorial.sheetShown();
  }),
);
scene.onMenu(() => unlessLesson(() => flow.escape()));

// Which table the window gets: the desktop's with its menu bar, the compact table of a tablet or a narrow window, or in a
// small window the phone's. The last two have the whole window and controls of their own, with no menu bar. Or a window
// too small for any of them.
const tooSmall = new TooSmall();
document.body.append(tooSmall.element);
// Whether the table has no menu bar, which makes the pause menu and the offer to leave a list.
let barlessNow = false;
// The window as the layout watch last saw it, and the choice it was drawn as: the compact table is asked about, and the
// table answers, so the choice is settled again when the table changes.
let windowNow: WindowLayout | null = null;
let chosenNow: LayoutChoice | null = null;

// Draws what the choice says: the menu bar and the table together.
function applyChoice(choice: LayoutChoice, size: WindowLayout["size"]): void {
  const drawing = drawingFor(choice, size);
  chosenNow = choice;
  frame.style.setProperty("--band", `${drawing.band}px`);
  frame.dataset.layout = choice.kind;
  frame.style.setProperty("--scale", String(drawing.scale));
  menuBar.element.hidden = drawing.band === 0;
  menuBar.setUnder(drawing.under);
  // The page under the notice takes no touch and no key, and is given back as it was.
  covered.tooSmall = choice.kind === "tooSmall";
  coverPage();
  tooSmall.show(choice.kind === "tooSmall", size);
  barlessNow = drawing.barless;
  if (drawing.compact) {
    frame.dataset.compact = "";
  } else {
    delete frame.dataset.compact;
  }
  sheets.setPhonePlacement(drawing.phoneSheets);
  scene.setTurnHint(drawing.turnHint);
  scene.setLayout(drawing.view);
}

function drawLayout(window: WindowLayout): void {
  windowNow = window;
  applyChoice(choiceFor(window, (size) => scene.compactFits(size)), window.size);
  void redraw();
  render();
}

// What the table says of the compact table has changed, with its players, their names, the language or its faces: the
// choice is settled again, and drawn if it is another. The table is being drawn, and goes on with what is chosen.
scene.onFitChange(() => {
  if (windowNow === null) {
    return;
  }
  const choice = choiceFor(windowNow, (size) => scene.compactFits(size));
  if (chosenNow === null || !sameChoice(choice, chosenNow)) {
    applyChoice(choice, windowNow.size);
    render();
  }
});

// The address follows the table: an online table's is /t/<code>, and the page at no table is at the
// root, unless it was asked to join the table the address names.
let entered: Entered | null = null;
// Set while the browser goes back from a table that was left, which it does in its own time.
let goingBack = false;

function followAddress(): void {
  const table = store.state.table;
  if (!synced || goingBack) {
    return;
  }
  const code = table !== null && table.mode === "online" ? table.code : null;
  const move = addressMove(window.location.pathname, code, entered, flow.ui.joinCode !== null);
  switch (move.kind) {
    case "push":
      window.history.pushState(null, "", move.path + keepLanguage(window.location.search));
      entered = move.entered;
      break;
    case "mark":
      entered = move.entered;
      break;
    case "back":
      entered = null;
      goingBack = true;
      window.history.back();
      break;
    case "replace":
      entered = null;
      window.history.replaceState(null, "", move.path + window.location.search);
      break;
    case "none":
      break;
  }
}

// Back and Forward. Back from a table asks before leaving it, with the address put back for Stay;
// at no table, a table's address asks to join it and any other drops that question.
window.addEventListener("popstate", () => {
  goingBack = false;
  const table = store.state.table;
  if (table !== null && table.mode === "online") {
    if (window.location.pathname !== pathFor(table.code)) {
      window.history.pushState(null, "", pathFor(table.code) + keepLanguage(window.location.search));
      entered = { code: table.code, pushed: true };
      flow.exit();
    }
    return;
  }
  const code = tableCodeFrom(window.location.pathname);
  if (table === null && code !== null) {
    flow.askToJoin(code);
  } else if (flow.ui.joinCode !== null) {
    flow.cancelJoin();
  }
});

function secondsLeft(): number | null {
  const held = store.state.held;
  return held === null || held.deadlineAt === null ? null : (held.deadlineAt - performance.now()) / 1000;
}

function render(): void {
  const state = store.state;
  const shown = flow.shown();
  const noTable = synced && !atTable(state);
  // In the lesson the bubble says what the sheet waits for.
  const waiting = state.held === null || tutorial.on ? "" : holdNote(state.held.waitingFor, seatingOf(state), secondsLeft());
  const link = state.table === null ? "" : linkFor(state.table.code, window.location.origin);
  const versions = versionsOf(serverInfo);
  menuPage.setSource(versions);
  sheets.render(shown, state, {
    versions,
    continued: flow.continuedHold(),
    joinCode: flow.ui.joinCode,
    address: link,
    waiting,
    asking: flow.asking(),
    withoutBar: barlessNow,
    leaving: flow.leaveAsked(),
    countedAt,
    ...(tutorial.on ? { lesson: HUMAN_SEAT } : {}),
  });
  // The lesson's bubble, and its Leave tutorial, stand beside an open sheet, so the sheet is no modal dialog then.
  sheets.layer.setBesideAsks("lesson", tutorial.on);
  menuBar.update(menuStateFor(state, true));
  menuPage.show(noTable);
  // The table under a sheet or the menu page takes neither clicks nor the keyboard, but for a round
  // sheet the game only rests on.
  const resting = shown === "round" && state.held === null;
  view.root.inert = (shown !== null && !resting) || noTable;
  shownSheet = shown;
  keyboard.refresh();
  followAddress();
  showWaiting();
  showStillHere();
  notices.set("connection", connectionText(lastStatus, wasConnected), {
    kind: "warn",
    ...(lastStatus === "elsewhere" ? { action: { label: t("errors", "Play here"), run: () => window.location.reload() } } : {}),
  });
  tutorial.rendered();
}

function showStillHere(): void {
  const playing = gameOn(store.state);
  // The server asks about the game being played, and drops the question once it is over.
  if (!playing) {
    stillHere.answered();
  }
  const now = performance.now();
  const shown = stillHereText({
    question: stillHere.state(now),
    table: store.state.table,
    tableAt: store.state.tableAt,
    now,
    playing,
    connected: lastStatus === "open" && syncedHere,
  });
  const answer = () => {
    send({ type: "back" });
    render();
  };
  const asking = shown?.id === "asking" ? shown : null;
  const gone = shown?.id === "gone" ? shown : null;
  notices.set("gone", gone?.text ?? null, { kind: "warn", action: { label: t("online", "I'm back"), run: answer }, ...partsOf(gone) });
  // The keyboard on I'm here goes to I'm back when one takes over from the other, so that an Enter meant for the
  // question never lands on the sheet's own button.
  notices.set("still-here", asking?.text ?? null, { kind: "warn", action: { label: t("online", "I'm here"), run: answer }, ...partsOf(asking), handTo: "gone" });
  sheets.layer.setBesideAsks("still-here", shown !== null);
}

function showWaiting(): void {
  const waiting = waitingText(store.state.table, store.state.tableAt, performance.now());
  notices.set("waiting", waiting?.text ?? null, { kind: "wait", ...partsOf(waiting) });
}

function partsOf(shown: Shown | null): { count?: string; said?: string } {
  return { ...(shown?.count === undefined ? {} : { count: shown.count }), ...(shown?.said === undefined ? {} : { said: shown.said }) };
}

// Esc closes the sheet the menu bar or a corner button opened, and otherwise raises the pause menu,
// or drops it again. A key held down acts once, and none acts on a page that is covered.
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !event.repeat && !appElement.inert && !tutorial.on) {
    flow.escape();
  }
});

// Time passes: the ring round your name panel counts down a prompt's last 15 seconds, and a game that
// waits for a person or a round hold that has a deadline says how long is left.
window.setInterval(() => {
  const now = performance.now();
  scene.updateCountdown(now);
  if (foreheadNotice.expire(now)) {
    noticeDown(false);
  }
  const state = store.state;
  showWaiting();
  showStillHere();
  if (state.held !== null && state.held.deadlineAt !== null) {
    render();
  }
}, 250);

// The table as it was, so that a change of who is here can be told as news.
let previousTable: TableState | null = null;

// The message the queue is drawing now, which the lesson is told of once it is drawn.
let appliedNow: ServerMessage | null = null;

const queue = new PlaybackQueue(
  store,
  {
    relayout: async (change, animate) => {
      const applied = appliedNow;
      await draw(change, animate);
      render();
      if (tutorial.on && applied !== null) {
        // A step lights things where they are, so it starts when nothing moves any more.
        await scene.landed();
        tutorial.drawn(applied);
      }
    },
    finishMotion: () => scene.finishMotion(),
  },
  {
    pace: currentPace,
    hidden: () => document.visibilityState === "hidden",
    now: () => performance.now(),
    held: () => foreheadNotice.isUp,
    arrived: (message, at) => foreheadNotice.arrived(message, at),
    replayBy: () => foreheadNotice.closesAt(),
    onApply: (message, change) => {
      appliedNow = message;
      // Whether a sheet waits for this answer, asked before the flow takes the answer in.
      const answers = flow.asking();
      if (message.type === "sync") {
        syncedHere = true;
      }
      controller.onApply(message, change);
      foreheadNotice.applied(message, store.state, performance.now());
      flow.onApply(message);
      // A round that begins says the notice's words with its own. A sync brings the notice back with no other word.
      const said = message.type === "sync" && foreheadNotice.isUp ? noticeAnnouncement() : announcementFor(message, modelOf(store.state), tutorial.on ? HUMAN_SEAT : null);
      if (said !== null) {
        announcer.say(said);
      }
      if (message.type === "error") {
        // A refusal is said once, in words: in the sheet that asked, and else in the strip under the
        // bar. A late answer to a prompt is not worth saying.
        const lost = flow.lostTable() ? ` ${t("errors", "The table you left for it is gone.")}` : "";
        const text = errorText(message.code, message.detail) + lost;
        // The connection's own notice says when another window took the game over.
        const quiet = message.code === "stalePrompt" || message.code === "notYourTurn" || message.code === "openElsewhere";
        if (!quiet && !(answers && sheets.refuse(text))) {
          notices.set("error", text, { kind: "error", liveMs: 6000 });
        }
      }
      for (const news of presenceNews(previousTable, store.state.table)) {
        notices.set(`news:${news}`, news, { kind: "news", liveMs: 8000 });
      }
      previousTable = store.state.table;
    },
  },
);

// OK, Enter or Space on the notice: it comes down, and the messages that waited behind it go on. A question that a
// sync brought, which the notice kept from being asked, is said now; a question that waited in the queue is said when
// it is reached.
function noticeDown(replay: boolean): void {
  const asking = store.state.prompt?.body.kind === "bet";
  void redraw();
  queue.resume(replay);
  render();
  if (asking) {
    const said = promptAnnouncement(shownModel());
    if (said !== null) {
      announcer.say(said);
    }
  }
}

// Whether the notice is up, which takes the press even where it is too soon to count.
function pressNotice(): boolean {
  if (!foreheadNotice.isUp) {
    return false;
  }
  if (foreheadNotice.press(performance.now())) {
    noticeDown(true);
  }
  return true;
}

// A game asked for in the address is made once, when the server says the member is at no table.
const solo = soloRequestFrom(window.location.search);
let soloAsked = false;
let joinAsked = false;

function handle(message: ServerMessage): void {
  if (message.type === "welcome") {
    serverInfo = message.server;
    render();
  }
  if (message.type === "stillHere") {
    // About the person, not the table, so it skips the playback queue, which a sync would empty.
    if (!stillHere.asked(message.deadline, performance.now())) {
      send({ type: "back" });
    }
    showStillHere();
    return;
  }
  if (message.type === "restarting") {
    // Not the table's news, so it goes round the queue, which a sync would empty.
    restartNotice.told(message.deadline);
    return;
  }
  if (tutorial.on && message.type !== "welcome") {
    aside.keep(message);
    return;
  }
  take(message);
}

// Takes a message of the table in: what the connection says, and what a lesson plays.
function take(message: ServerMessage): void {
  // Making a solo table is answered with its state, and a closed table is the last word from it.
  if (message.type === "tableState") {
    status(message.state === "closed" ? "at no table" : "at a table");
  }
  if (message.type === "sync") {
    status(message.table === null ? "at no table" : "at a table");
    synced = true;
    if (message.table === null && solo !== null && !soloAsked) {
      soloAsked = true;
      send(createSolo(solo));
    } else if (message.table === null && !soloAsked) {
      // The address is a table's link: ask who the person is, and let them sit down.
      const code = tableCodeFrom(window.location.pathname);
      if (code !== null && flow.ui.joinCode === null && !joinAsked) {
        joinAsked = true;
        flow.askToJoin(code);
      }
    }
  }
  if (message.type !== "welcome") {
    queue.push(message);
  }
}

status("connecting");
render();
new LayoutWatch(frame, drawLayout);
keepFieldInView();
// Entering or leaving full screen changes the window, which the layout watch sees; what the page offers depends
// on it too.
watchFullscreen(() => scene.refreshControl());
void scene.relayout(null, { kind: "sync", event: null, fresh: true }, false);
void loadFonts().then(() => scene.refit());
connection.start();
// An About that is up when the answer arrives is filled again.
void counted.then((host) => {
  countedAt = host;
  if (shownSheet === "about") {
    render();
  }
});
