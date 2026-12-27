import type { Versions } from "../about/links";
import { el } from "../dom/el";
import { startIn } from "../i18n/document";
import { languageFromCode } from "../i18n/language";
import { decode } from "../net/decode";
import type { Card, ServerMessage } from "../net/protocol";
import { modelOf, type TableModel } from "../play/model";
import { PACES, storedPace, type Pace } from "../play/motion";
import { NOTHING_ASKED, sheetFor, type MenuSheet, type UiState } from "../play/sheets";
import { NO_CHANGE, Store } from "../play/store";
import { MenuBar, menuStateFor } from "../menu/menuBar";
import { NO_ACTIONS, Sheets } from "../sheets/host";
import { LanguageDialog } from "../lobby/languageDialog";
import { MenuPage } from "../lobby/menuPage";
import { BannerRoom } from "../lobby/bannerRoom";
import { Notices } from "../lobby/notices";
import { RestartNotice } from "../lobby/restartNotice";
import { defaults, type Setup } from "../lobby/setup";
import { seededRandom } from "../lobby/catalogue";
import { loadFonts } from "../table/fonts";
import { choiceFor, drawingFor, MENU_BAR } from "../table/drawing";
import { sameChoice, type LayoutChoice } from "../table/layoutChoice";
import { LayoutWatch, type WindowLayout } from "../table/layoutWatch";
import { TableScene } from "../table/renderer";
import { rotateHint } from "../table/rotateHint";
import { TABLE_PICTURES } from "../table/tableTop";
import { TableView } from "../table/view";
import { HUMAN_SEAT } from "../tutorial/lesson";
import type { Step } from "../tutorial/coach";
import { Tutorial } from "../tutorial/tutorial";
import "../table/styles/fonts.css";
import "../table/styles/theme.css";
import "../table/styles/table.css";
import "../table/styles/panel.css";
import "../table/styles/rack.css";
import "../table/styles/cards.css";
import "../table/styles/hud.css";
import "../table/styles/tray.css";
import "../table/styles/strip.css";
import "../table/styles/touch.css";
import "../table/styles/phone.css";
import "../table/styles/compact.css";
import "../table/styles/notice.css";
import "../sheets/styles/sheet.css";
import "../lobby/styles/lobby.css";
import "../sheets/styles/race.css";
import "../sheets/styles/phone.css";
import "../tutorial/styles/coach.css";

// A look fixture: the desktop picture it pairs with, and the sync's fields the picture shows. The
// page's own, in tests/look/fixtures, may also name a sheet that is open over the table, server
// messages to apply after the state, and the order the desktop's tool lays out the hand in.
interface Fixture {
  shot: { file: string; width: number; height: number; view: "window" | "table"; raised?: string; handOrder?: string[] };
  state: Record<string, unknown> | null;
  sheet?: "pause" | MenuSheet;
  // The view of the rules that is chosen on its switch, when it is not the one the sheet opens on.
  rulesView?: "full";
  // The round the score race stands at, 0 for before the first.
  raceStep?: number;
  // The folded sections that New Game opens with.
  open?: ("more" | "technical")[];
  // The page that is shown when there is no table: the main menu, or the language dialog, which has
  // nothing under it.
  page?: "menu" | "language";
  messages?: unknown[];
  // The banner for a server that is restarting, with this many milliseconds left.
  restarting?: number;
}

// The server's, which are real games, and the page's own, which are built by hand.
const fixtures = {
  ...import.meta.glob<Fixture>("../../libs/romanian_whist_server/protocol/look/*.json", { eager: true, import: "default" }),
  ...import.meta.glob<Fixture>("../../tests/look/fixtures/*.json", { eager: true, import: "default" }),
};

function fixtureNamed(name: string): Fixture {
  for (const [path, fixture] of Object.entries(fixtures)) {
    if (path.endsWith(`/${name}.json`)) {
      return fixture;
    }
  }
  throw new Error(`There is no look fixture named ${name}`);
}

// What About says, fixed, so that a picture does not change with the commit it was made from.
const VERSIONS: Versions = {
  page: { version: "1.0.0", commit: "0123456789abcdef0123456789abcdef01234567", dirty: false },
  server: { version: "1.0.0", commit: "89abcde" },
  protocol: 2,
};

// What a lesson is shown on: the window with its menu bar and no game yet.
const LESSON_FIXTURE: Fixture = { shot: { file: "", width: 0, height: 0, view: "window" }, state: null };

// The time the restart banner counts from, which the config's UTC makes the same on any machine.
const BANNER_NOW = new Date(Date.UTC(2026, 10, 17, 18, 30));

// A hand in the order the desktop's tool lays it out, which is not the order a game deals: the page
// sorts a hand by the trump and the suits.
function inGivenOrder(model: TableModel, order: readonly string[]): TableModel {
  const entries = order.flatMap((card) => model.hand.entries.filter((entry) => entry.card === card));
  return { ...model, hand: { ...model.hand, entries, positions: entries.map((_, slot) => slot) } };
}

async function decoded(url: string): Promise<void> {
  const image = new Image();
  image.src = url;
  await image.decode().catch(() => undefined);
}

async function main(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  // English unless the capture asks for Romanian, so the desktop's pictures are compared like for like.
  startIn(languageFromCode(params.get("lang")) ?? "en", document);
  // A lesson is played from its start to the step asked for, on a table of its own.
  const lessonAt = Number(params.get("lesson") ?? "0");
  const first = lessonAt > 0 ? LESSON_FIXTURE : fixtureNamed(params.get("shot") ?? "table-empty");
  const then = params.get("then");

  if (first.page === "language") {
    const dialog = new LanguageDialog({ choose: () => undefined });
    document.body.append(dialog.element);
    dialog.focus();
    await loadFonts();
    document.body.dataset.ready = "1";
    return;
  }

  const frame = el("div", { class: "window" });
  document.getElementById("app")?.append(frame);
  // The window has the menu bar over the table; the table alone has not.
  const bar = first.shot.view === "window" ? new MenuBar({ newGame: () => undefined, settings: () => undefined, rules: () => undefined, exit: () => undefined }) : null;
  if (bar !== null) {
    frame.append(bar.element);
    frame.style.setProperty("--band", `${MENU_BAR}px`);
  }
  const view = new TableView(frame);
  // Still by default, so a capture is of one moment; a test of motion asks for a pace.
  const asked = params.get("pace") ?? "off";
  const pace: Pace = (PACES as readonly string[]).includes(asked) ? (asked as Pace) : "off";
  const scene = new TableScene(view, { pace: () => pace });
  const store = new Store();

  // The sheets, as the live page has them, asking for nothing.
  let shown = first;
  const setup = (): Setup => ({ ...defaults(seededRandom(1)), moreOptions: shown.open?.includes("more"), technicalOptions: shown.open?.includes("technical") });
  const sheets = new Sheets(NO_ACTIONS, { setup, profile: () => null, pace: storedPace, motion: () => pace }, seededRandom(1));
  const menuPage = new MenuPage({ newGame: () => undefined, tutorial: () => undefined, playOnline: () => undefined, language: () => undefined, settings: () => undefined, rules: () => undefined, about: () => undefined });
  menuPage.setSource(VERSIONS);
  const notices = new Notices();
  const restartNotice = new RestartNotice(notices, new BannerRoom(frame, notices.element, () => scene.placeHint()));
  frame.append(menuPage.element, sheets.layer.element, notices.element, rotateHint());
  let ui: UiState = NOTHING_ASKED;
  let order: readonly string[] | undefined;
  let barlessNow = false;
  // What is open over the table, drawn again where the layout changes.
  const drawSheet = () => {
    sheets.render(sheetFor(store.state, ui), store.state, {
      continued: false,
      joinCode: null,
      address: "",
      waiting: "",
      asking: false,
      withoutBar: barlessNow,
      versions: VERSIONS,
      ...(tutorial.on ? { lesson: HUMAN_SEAT } : {}),
    });
    tutorial.rendered();
  };

  // The lesson, played here by what a test asks of it. What it delivers is applied and drawn one message after another.
  let delivery: Promise<void> = Promise.resolve();
  const tutorial: Tutorial = new Tutorial({
    frame,
    scene,
    cardOnTable: (seat) => store.state.snapshot?.table.cards.find((played) => played.seat === seat)?.card ?? null,
    deliver: (messages) => {
      delivery = delivery.then(async () => {
        for (const message of messages) {
          const change = store.apply(message, 0);
          await draw(change);
          menuPage.show(false);
          drawSheet();
          tutorial.drawn(message);
        }
      });
    },
    leave: () => void tutorial.send({ type: "leaveTable" }),
    say: () => undefined,
    kept: () => [],
    covered: () => false,
    table: () => ({ bar: !barlessNow, phone: chosenNow?.kind === "phone" }),
    ended: () => undefined,
  });

  // The Forehead notice, which a capture asks for with ?notice=1 and a test raises or takes down. While it is up the table is
  // drawn with no question, as the web app draws it.
  let noticeUp = params.get("notice") === "1";
  const shownModel = (): TableModel | null => {
    const model = modelOf(store.state);
    const ordered = model !== null && order !== undefined ? inGivenOrder(model, order) : model;
    const opened = ordered === null ? null : tutorial.openCards(ordered);
    return opened !== null && noticeUp ? { ...opened, prompt: null } : opened;
  };
  const draw = (change: Parameters<typeof scene.relayout>[1]) => {
    const model = shownModel();
    scene.setForeheadNotice(noticeUp && model !== null);
    return scene.relayout(model, change, false);
  };

  // The table the window gets, as the live web app chooses it: in a window smaller than the desktop's, the phone's table,
  // and in a window at least 950 by 600 the compact one, which have the whole window and no menu bar.
  let windowNow: WindowLayout | null = null;
  let chosenNow: LayoutChoice | null = null;
  const applyChoice = (choice: LayoutChoice, size: WindowLayout["size"]) => {
    const drawing = drawingFor(choice, size);
    chosenNow = choice;
    frame.dataset.layout = choice.kind;
    frame.style.setProperty("--scale", String(drawing.scale));
    frame.style.setProperty("--band", bar !== null ? `${drawing.band}px` : "0px");
    if (bar !== null) {
      bar.element.hidden = drawing.band === 0;
      bar.setUnder(drawing.under);
    }
    if (drawing.compact) {
      frame.dataset.compact = "";
    } else {
      delete frame.dataset.compact;
    }
    scene.setTurnHint(drawing.turnHint);
    scene.setLayout(drawing.view);
    barlessNow = drawing.barless;
    sheets.setPhonePlacement(drawing.phoneSheets);
  };
  scene.onFitChange(() => {
    const choice = windowNow === null ? null : choiceFor(windowNow, (size) => scene.compactFits(size));
    if (windowNow !== null && choice !== null && (chosenNow === null || !sameChoice(choice, chosenNow))) {
      applyChoice(choice, windowNow.size);
      drawSheet();
    }
  });
  new LayoutWatch(frame, (window) => {
    windowNow = window;
    applyChoice(choiceFor(window, (size) => scene.compactFits(size)), window.size);
    if (store.state.snapshot !== null) {
      void draw(NO_CHANGE);
    }
    drawSheet();
  });

  // Draws the state a fixture holds, as a sync would, at once, and what it says is open over it.
  const show = async (fixture: Fixture) => {
    shown = fixture;
    if (fixture.state !== null) {
      order = fixture.shot.handOrder;
      const message = decode(JSON.stringify({ type: "sync", seq: 0, ...fixture.state }));
      await draw(store.apply(message, 0));
      for (const [index, text] of (fixture.messages ?? []).entries()) {
        await draw(store.apply(decode(JSON.stringify({ seq: index + 1, ...(text as object) })), 0));
      }
    }
    const asked = fixture.sheet;
    ui = asked === undefined ? NOTHING_ASKED : { menu: asked === "pause" ? null : asked, pauseMenu: asked === "pause", joinCode: null, backAtTable: false, dismissedRound: null };
    drawSheet();
    if (fixture.rulesView !== undefined) {
      sheets.layer.element.querySelector<HTMLElement>(`.switch-tab[data-view="${fixture.rulesView}"]`)?.click();
    }
    // The slider stops the race at that round, as a person's hand on it does.
    const slider = sheets.layer.element.querySelector<HTMLInputElement>('.sheet[data-sheet="race"] input[type="range"]');
    if (fixture.raceStep !== undefined && slider !== null) {
      slider.value = String(fixture.raceStep);
      slider.dispatchEvent(new Event("input"));
    }
    // The capture may leave the banner out, to hold a closed one to.
    if (fixture.restarting === undefined || params.get("restarting") === "off") {
      restartNotice.drop();
    } else {
      restartNotice.told(fixture.restarting, BANNER_NOW);
    }
    menuPage.show(fixture.page === "menu");
    bar?.update(menuStateFor(store.state, true));
  };

  // Answers what the step on show asks, as a person would, and waits for the lesson to come to rest.
  const idle = async () => {
    await delivery;
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    await delivery;
  };
  const answer = (step: Step) => {
    const prompt = store.state.prompt?.body;
    switch (step.ending) {
      case "next":
        tutorial.next();
        break;
      case "bid":
        if (prompt?.kind === "bet") {
          tutorial.send({ type: "bet", prompt: prompt.id, value: step.click[0].index });
        }
        break;
      case "card":
        if (prompt?.kind === "play" && prompt.hand !== undefined) {
          tutorial.send({ type: "play", prompt: prompt.id, index: prompt.hand.indexOf(step.click[0].card as Card) });
        }
        break;
      case "lastTrick":
        tutorial.press("lastTrick", () => {
          ui = { ...ui, menu: "last-trick" };
          drawSheet();
          tutorial.sheetShown();
        });
        break;
      case "close":
        tutorial.press("close", () => {
          ui = { ...ui, menu: null };
          drawSheet();
        });
        break;
      case "continue":
        if (store.state.held !== null) {
          tutorial.send({ type: "continue", round: store.state.held.round });
        }
        break;
      case "finish":
        tutorial.press("finish", () => void tutorial.send({ type: "leaveTable" }));
        break;
    }
  };
  // Plays the lesson from where it is to this step, which is then on show. False if the lesson is over or never gets there.
  const playTo = async (target: number): Promise<boolean> => {
    if (!tutorial.on && tutorial.position === 0) {
      tutorial.start("male", seededRandom(1));
    }
    for (let spins = 0; spins < 4000; spins++) {
      await idle();
      const step = tutorial.step;
      if (step !== null && step.number >= target) {
        return step.number === target;
      }
      if (!tutorial.on) {
        return false;
      }
      if (step !== null) {
        answer(step);
      }
    }
    return false;
  };

  // For the tests of motion: applies a server message as the queue would, and resolves when the
  // motion it started has ended.
  (window as unknown as { look: unknown }).look = {
    apply: async (text: string, animate: boolean) => {
      const message: ServerMessage = decode(text);
      const change = store.apply(message, 0);
      scene.setForeheadNotice(noticeUp);
      await scene.relayout(shownModel(), change, animate);
    },
    // The Forehead notice up or down over the table, drawn again.
    notice: async (up: boolean) => {
      noticeUp = up;
      await draw(NO_CHANGE);
    },
    // The ring round your plate for a prompt's last seconds, at this moment of the page's clock.
    tick: (now: number) => scene.updateCountdown(now),
    // Your card goes to the felt before the server has said it was played.
    playOwn: (card: string) => scene.playOwn(card as Card, false),
    // Plays the lesson to this step, which is then on show; its answers, the step on show and whether it is over.
    lesson: {
      playTo,
      step: () => tutorial.step?.number ?? 0,
      shown: () => tutorial.step,
      on: () => tutorial.on,
      next: async () => {
        tutorial.next();
        await idle();
      },
      answer: async () => {
        const step = tutorial.step;
        if (step !== null) {
          answer(step);
        }
        await idle();
      },
    },
    // Another sheet from the menus over the table, or none.
    openMenu: (menu: MenuSheet | null) => {
      ui = { ...ui, menu };
      drawSheet();
    },
  };

  // So a test can tell the nodes a second state reuses from the ones it makes.
  const stamps = () => Array.from(document.querySelectorAll<HTMLElement>(".seat, .rack"), (node) => node.dataset.created).join(",");

  await scene.relayout(null, { kind: "sync", event: null, fresh: true }, false);
  await show(first);
  if (lessonAt > 0) {
    await playTo(lessonAt);
  }
  document.body.dataset.firstStamps = stamps();
  if (then !== null) {
    await show(fixtureNamed(then));
  }

  document.body.dataset.stamps = stamps();

  await loadFonts();
  scene.refit();
  await Promise.all([...TABLE_PICTURES, ...Array.from(document.images, (image) => image.src)].map(decoded));
  document.body.dataset.ready = "1";
}

main().catch((error: unknown) => {
  document.body.dataset.failed = String(error);
  throw error;
});
