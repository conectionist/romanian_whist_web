import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { seededRandom } from "../../src/lobby/catalogue";
import { defaults } from "../../src/lobby/setup";
import { modelOf } from "../../src/play/model";
import { Flow } from "../../src/play/flow";
import type { SheetName } from "../../src/play/sheets";
import { fieldsFor as menuFields, listFor } from "../../src/sheets/menuListSheet";
import { PAGE_ACTION, SIDE_MOST, placementFor, sideWidthFor, type SheetKey } from "../../src/sheets/placement";
import { tabAfter } from "../../src/sheets/parts";
import { TABS, fieldsFor as scoresFields, tabLabel } from "../../src/sheets/scoresSheet";
import { seatingOf } from "../../src/sheets/seating";
import { fullscreenActionFor, fullscreenOffered, smallNoticeFor, type FullscreenFacts } from "../../src/table/fullscreen";
import { storeFor, sender } from "./support/sheetState";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

function memoryOf() {
  const setup = defaults(seededRandom(3));
  return { setup: () => setup, keepSetup: () => undefined, profile: () => null, keepProfile: () => undefined };
}

function flowFor(name: string, change?: (sync: any) => void) {
  const store = storeFor(name, change);
  const sent = sender();
  const flow = new Flow({ send: sent.send, store, changed: () => undefined, keepPace: () => undefined, memory: memoryOf() });
  return { flow, sent };
}

const press = (key: string, held?: string) => ({ key, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...(held === undefined ? {} : { [held]: true }) });

describe("where a sheet is placed", () => {
  const sides: SheetKey[] = ["last-trick", "scores"];
  const bottoms: SheetKey[] = ["round", "settings", "pause", "leave", "game-over", "menu"];
  const pages: SheetKey[] = ["history", "rules", "new-game", "online", "create-table", "lobby", "about"];

  it("is the centred dialog for every sheet on the desktop's table", () => {
    for (const name of [...sides, ...bottoms, ...pages]) {
      expect(placementFor(name, false), name).toBe("dialog");
    }
  });

  it("is a side sheet for the last trick and the scoreboard, a bottom sheet for what ends or pauses the game, and a page for what is filled in before a table and for the history and the rules, which need the whole window", () => {
    for (const name of sides) {
      expect(placementFor(name, true), name).toBe("side");
    }
    for (const name of bottoms) {
      expect(placementFor(name, true), name).toBe("bottom");
    }
    for (const name of pages) {
      expect(placementFor(name, true), name).toBe("page");
    }
  });

  it("is decided for every sheet the flow can name", () => {
    const names: Record<SheetName, true> = {
      history: true,
      "last-trick": true,
      scores: true,
      rules: true,
      settings: true,
      "new-game": true,
      online: true,
      "create-table": true,
      round: true,
      "game-over": true,
      pause: true,
      leave: true,
      lobby: true,
      about: true,
    };
    for (const name of Object.keys(names) as SheetName[]) {
      expect(["side", "bottom", "page"]).toContain(placementFor(name, true));
    }
  });

  it("gives a page the action that does what it is for", () => {
    // The history, the rules and About have Back and no action.
    expect(Object.keys(PAGE_ACTION).sort()).toEqual(pages.filter((each) => !["history", "rules", "about"].includes(each)).sort());
    expect(PAGE_ACTION).toMatchObject({ "new-game": "deal", online: "join", "create-table": "create", lobby: "start" });
  });

  it("makes a side sheet 0.46 of the window wide, and no wider than 420, so the table stays in view", () => {
    expect(sideWidthFor(780)).toBe(359);
    expect(sideWidthFor(640)).toBe(294);
    expect(sideWidthFor(1099)).toBe(SIDE_MOST);
    expect(sideWidthFor(2000)).toBe(SIDE_MOST);
  });
});

describe("full screen", () => {
  const facts = (changes: Partial<FullscreenFacts> = {}): FullscreenFacts => ({ coarse: true, enabled: true, active: false, installed: false, ...changes });

  it("is offered only on a touch screen whose browser has it, that is not in it, and that did not start from the home screen", () => {
    expect(fullscreenOffered(facts())).toBe(true);
    expect(fullscreenOffered(facts({ coarse: false }))).toBe(false);
    expect(fullscreenOffered(facts({ enabled: false }))).toBe(false);
    expect(fullscreenOffered(facts({ active: true }))).toBe(false);
    expect(fullscreenOffered(facts({ installed: true }))).toBe(false);
  });

  it("is, to a button that may leave it, to enter it, or while the page is in it to leave it, and to one that may not, nothing then", () => {
    expect(fullscreenActionFor(facts(), true)).toBe("enter");
    expect(fullscreenActionFor(facts(), false)).toBe("enter");
    expect(fullscreenActionFor(facts({ active: true }), true)).toBe("exit");
    expect(fullscreenActionFor(facts({ active: true }), false)).toBeNull();
    // Where there is nothing to do, there is no button, in or out of it.
    for (const none of [{ coarse: false }, { enabled: false }]) {
      expect(fullscreenActionFor(facts(none), true), JSON.stringify(none)).toBeNull();
      expect(fullscreenActionFor(facts({ ...none, active: true }), true), JSON.stringify(none)).toBeNull();
    }
    // A page from the home screen has none to enter, but a page in full screen through the browser is in it, whatever
    // display-mode the browser reports for that, and can leave it.
    expect(fullscreenActionFor(facts({ installed: true }), true)).toBeNull();
    expect(fullscreenActionFor(facts({ installed: true, active: true }), true)).toBe("exit");
    expect(fullscreenActionFor(facts({ installed: true, active: true }), false)).toBeNull();
  });

  it("is, to a mouse's button, the same where the pointer is a mouse and nothing under a finger", () => {
    const mouse = (changes: Partial<FullscreenFacts> = {}) => facts({ coarse: false, ...changes });
    expect(fullscreenActionFor(mouse(), true, "mouse")).toBe("enter");
    expect(fullscreenActionFor(mouse(), false, "mouse")).toBe("enter");
    expect(fullscreenActionFor(mouse({ active: true }), true, "mouse")).toBe("exit");
    expect(fullscreenActionFor(mouse({ active: true }), false, "mouse")).toBeNull();
    // A finger has the other buttons, and a mouse does not have a finger's.
    expect(fullscreenActionFor(facts(), true, "mouse")).toBeNull();
    expect(fullscreenActionFor(facts({ active: true }), true, "mouse")).toBeNull();
    expect(fullscreenActionFor(mouse(), true)).toBeNull();
    for (const none of [{ enabled: false }, { installed: true }]) {
      expect(fullscreenActionFor(mouse(none), false, "mouse"), JSON.stringify(none)).toBeNull();
    }
    // F11 makes display-mode fullscreen match while the document has no full-screen element, so it reads as installed.
    expect(fullscreenActionFor(mouse({ installed: true, active: false }), true, "mouse")).toBeNull();
    expect(fullscreenActionFor(mouse({ installed: true, active: true }), false, "mouse")).toBeNull();
  });

  it("is what a table drawn small offers, or where the browser has none the home screen", () => {
    expect(smallNoticeFor(facts(), true, false)).toBe("fullscreen");
    expect(smallNoticeFor(facts({ enabled: false }), true, false)).toBe("home-screen");
  });

  it("says nothing of a table drawn full size, one put away, a mouse, full screen already, or the home screen", () => {
    expect(smallNoticeFor(facts(), false, false)).toBeNull();
    expect(smallNoticeFor(facts(), true, true)).toBeNull();
    expect(smallNoticeFor(facts({ coarse: false }), true, false)).toBeNull();
    expect(smallNoticeFor(facts({ active: true }), true, false)).toBeNull();
    expect(smallNoticeFor(facts({ installed: true }), true, false)).toBeNull();
    expect(smallNoticeFor(facts({ enabled: false, installed: true }), true, false)).toBeNull();
  });
});

describe("the scoreboard's sheet", () => {
  const state = storeFor("sheet-last-trick").state;
  const model = modelOf(state)!;
  const fields = scoresFields(model, state.lastTrick, seatingOf(state));

  it("is the round and what was dealt for its title, and the trick's details and its tabs under it", () => {
    expect(fields.title).toBe("Round 10 of 32");
    expect(fields.meta).toBe("8 cards dealt · Normal");
    // Two tabs, and the history is a button between them.
    expect(TABS).toEqual(["scores", "last-trick"]);
    expect(TABS.map(tabLabel)).toEqual(["Scores", "Last trick"]);
    expect(tabLabel("history")).toBe("History");
  });

  it("takes the last trick tab from the fields of the sheet of that name, and opens the history as a page of its own", () => {
    expect(fields.lastTrick.cards).toHaveLength(6);
    expect(fields.lastTrick.cards.filter((card) => card.winning)).toHaveLength(1);
    expect(fields.lastTrick.meta).toMatch(/won it/);
    expect(Object.keys(fields).sort()).toEqual(["lastTrick", "meta", "title"]);
  });

  it("moves between its tabs with the arrows, stops at the ends, and goes to the first and last with Home and End", () => {
    expect(tabAfter(0, 2, press("ArrowRight"))).toBe(1);
    expect(tabAfter(1, 2, press("ArrowRight"))).toBe(1);
    expect(tabAfter(1, 2, press("ArrowLeft"))).toBe(0);
    expect(tabAfter(0, 2, press("ArrowLeft"))).toBe(0);
    expect(tabAfter(1, 2, press("Home"))).toBe(0);
    expect(tabAfter(0, 2, press("End"))).toBe(1);
    expect(tabAfter(1, 2, press("a"))).toBeNull();
    expect(tabAfter(1, 2, press("Enter"))).toBeNull();
  });

  it("leaves a key with a modifier to the browser, whose Back is Alt and Left", () => {
    for (const held of ["altKey", "ctrlKey", "metaKey", "shiftKey"]) {
      expect(tabAfter(1, 2, press("ArrowLeft", held)), held).toBeNull();
    }
  });
});

describe("the menu as a list", () => {
  it("is Paused with the round for a solo game, which waits, and Main menu and Resume to leave and go on", () => {
    expect(menuFields("solo", { index: 11, count: 29 })).toEqual({
      title: "Paused",
      meta: "Round 11 of 29. The game waits until you come back.",
      leave: "Main menu",
      back: "Resume",
    });
    expect(menuFields("solo", null).meta).toBe("");
  });

  it("is Menu for an online table, which does not pause, and Leave table and Back to the table", () => {
    expect(menuFields("online", { index: 11, count: 29 })).toEqual({
      title: "Menu",
      meta: "Online games do not pause: the table plays on while this is open.",
      leave: "Leave table",
      back: "Back to the table",
    });
  });
});

// A sheet opened from another returns to it when it closes, in both layouts: the flow holds what was asked for,
// and what is on the table shows under it.
describe("a sheet opened from another returns to it", () => {
  it("goes back to the end of a round from the round history", () => {
    const { flow } = flowFor("sheet-round");
    expect(flow.shown()).toBe("round");
    flow.openMenu("history");
    expect(flow.shown()).toBe("history");
    flow.closeMenu();
    expect(flow.shown()).toBe("round");
  });

  it("goes back to the scoreboard from the history opened from its tab, and then to the table", () => {
    const { flow } = flowFor("sheet-pause");
    flow.escape();
    flow.openMenu("scores");
    flow.openMenu("history");
    expect(flow.shown()).toBe("history");
    flow.closeMenu();
    expect(flow.shown()).toBe("scores");
    flow.openMenu("history");
    flow.escape();
    expect(flow.shown()).toBe("scores");
    flow.escape();
    expect(flow.shown()).toBe("pause");
    // The history opened from anywhere else goes back to what is under it, and not to a scoreboard long closed.
    flow.openMenu("history");
    flow.closeMenu();
    expect(flow.shown()).toBe("pause");
  });

  it("goes back to the results from the round history", () => {
    const { flow } = flowFor("sheet-game-over");
    expect(flow.shown()).toBe("game-over");
    flow.openMenu("history");
    expect(flow.shown()).toBe("history");
    flow.closeMenu();
    expect(flow.shown()).toBe("game-over");
  });

  it("goes back to a solo game's pause menu from each sheet its list opens, and Esc closes only the top one", () => {
    const { flow, sent } = flowFor("sheet-pause");
    flow.escape();
    expect(flow.shown()).toBe("pause");
    for (const sheet of ["history", "last-trick", "settings", "rules", "scores"] as const) {
      flow.openMenu(sheet);
      expect(flow.shown(), sheet).toBe(sheet);
      flow.escape();
      expect(flow.shown(), `back from ${sheet}`).toBe("pause");
    }
    // The game was held once, and is let go when the last sheet is.
    expect(sent.messages.map((each: { type: string }) => each.type)).toEqual(["pause"]);
    flow.escape();
    expect(flow.shown()).toBeNull();
    expect(sent.messages.map((each: { type: string }) => each.type)).toEqual(["pause", "resume"]);
  });

  it("goes back to an online table's offer to leave, which does not hold the game", () => {
    const { flow, sent } = flowFor("sheet-pause", (sync) => {
      sync.table.mode = "online";
    });
    flow.escape();
    expect(flow.shown()).toBe("leave");
    flow.openMenu("settings");
    expect(flow.shown()).toBe("settings");
    flow.closeMenu();
    expect(flow.shown()).toBe("leave");
    expect(sent.messages).toEqual([]);
  });
});

describe("the web app manifest", () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, "public/manifest.json"), "utf8"));
  const page = readFileSync(join(ROOT, "index.html"), "utf8");
  const theme = readFileSync(join(ROOT, "src/table/styles/theme.css"), "utf8");

  const pngSize = (path: string) => {
    const bytes = readFileSync(join(ROOT, "public", path.replace(/^\//, "")));
    expect(bytes.subarray(1, 4).toString()).toBe("PNG");
    return `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;
  };
  const colour = (name: string) => new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(theme)?.[1];

  it("names the game neutrally, in English, and opens it full screen and sideways from the root", () => {
    expect(manifest).toMatchObject({ name: "Romanian Whist", short_name: "Whist", start_url: "/", scope: "/", display: "fullscreen", orientation: "landscape" });
    expect(manifest.display_override).toEqual(["fullscreen", "standalone"]);
    expect(manifest.short_name.length).toBeLessThanOrEqual(12);
  });

  it("takes its colours from the theme", () => {
    expect(manifest.theme_color).toBe(colour("menu-top"));
    expect(manifest.background_color).toBe(colour("room-edge"));
    expect(page).toContain(`<meta name="theme-color" content="${manifest.theme_color}">`);
  });

  it("has icons of 192 and 512 and a maskable 512, files that are the size they say", () => {
    const icons = manifest.icons as { src: string; sizes: string; type: string; purpose: string }[];
    expect(icons.map((icon) => `${icon.sizes} ${icon.purpose}`).sort()).toEqual(["192x192 any", "512x512 any", "512x512 maskable"]);
    for (const icon of icons) {
      expect(icon.type).toBe("image/png");
      expect(pngSize(icon.src), icon.src).toBe(icon.sizes);
    }
  });

  it("is linked from the page, with the touch icon and the home-screen tags of an iPhone", () => {
    expect(page).toContain('<link rel="manifest" href="/manifest.json">');
    expect(page).toContain('<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">');
    expect(pngSize("/icons/apple-touch-icon.png")).toBe("180x180");
    expect(page).toContain('<meta name="apple-mobile-web-app-capable" content="yes">');
    expect(page).toContain('<meta name="mobile-web-app-capable" content="yes">');
  });

  it("is a file the game server serves: its static files are a fixed list of extensions, and a manifest's own is not one", () => {
    const server = readFileSync(join(ROOT, "libs/romanian_whist_server/server/app/Server.cpp"), "utf8");
    const types = /fileTypes\{([^}]*)\}/.exec(server)?.[1] ?? "";
    expect(types).toContain('"json"');
    expect(types).toContain('"png"');
    expect(types).not.toContain("webmanifest");
    expect(page).not.toContain("webmanifest");
  });
});

describe("the Romanian of the strings for full screen, the small table, the online menu and a refused bid", () => {
  const entries = (JSON.parse(readFileSync(join(ROOT, "src/i18n/ro.page.json"), "utf8")) as { entries: { context: string; source: string; translation?: string }[] }).entries;
  const said = (context: string, source: string) => entries.find((each) => each.context === context && each.source === source)?.translation;

  it("is in the page's catalogue, word for word", () => {
    expect(said("fullscreen", "Full screen")).toBe("Pe tot ecranul");
    expect(said("fullscreen", "The table is small here.")).toBe("Masa e cam mică așa.");
    expect(said("fullscreen", "Add the page to the home screen for a bigger table.")).toBe("Pentru o masă mai mare, adaugă pagina pe ecranul principal.");
    expect(said("menulist", "Online games do not pause: the table plays on while this is open.")).toBe(
      "Un joc online nu poate fi pus pe pauză: ceilalți joacă mai departe cât timp meniul este deschis.",
    );
    expect(said("bidstrip", "Not %1: the bids would add up to %2.")).toBe("N-ai voie să zici %1.");
    expect(said("fullscreen", "Exit full screen")).toBe("Ieși de pe tot ecranul");
  });
});

describe("the menu list's Leave table", () => {
  const facts = { withoutBar: true, gameOn: true, leaving: false };

  it("is the list for a solo game's pause and an online game's offer to leave, until the offer is asked for itself", () => {
    expect(listFor("pause", facts)).toBe("solo");
    expect(listFor("leave", facts)).toBe("online");
    expect(listFor("leave", { ...facts, leaving: true })).toBeNull();
    // The desktop's table has no list, and a lobby's offer to leave is no game's.
    expect(listFor("pause", { ...facts, withoutBar: false })).toBeNull();
    expect(listFor("leave", { ...facts, withoutBar: false })).toBeNull();
    expect(listFor("leave", { ...facts, gameOn: false })).toBeNull();
    expect(listFor("rules", facts)).toBeNull();
  });

  function online() {
    return flowFor("sheet-pause", (sync) => {
      sync.table.mode = "online";
    });
  }

  it("asks first at an online table: the row raises the offer to leave, Stay goes back to the list, and only Leave table leaves", () => {
    const { flow, sent } = online();
    flow.escape();
    expect(flow.shown()).toBe("leave");
    expect(flow.leaveAsked()).toBe(false);
    flow.askLeave();
    expect(flow.shown()).toBe("leave");
    expect(flow.leaveAsked()).toBe(true);
    // Stay, and Esc, which is Stay, go back to the list, and the table is still joined.
    flow.resume();
    expect(flow.leaveAsked()).toBe(false);
    expect(flow.shown()).toBe("leave");
    flow.askLeave();
    flow.escape();
    expect(flow.leaveAsked()).toBe(false);
    expect(flow.shown()).toBe("leave");
    expect(sent.messages.map((each: { type: string }) => each.type)).not.toContain("leaveTable");
    flow.askLeave();
    flow.mainMenu();
    expect(sent.messages.map((each: { type: string }) => each.type)).toContain("leaveTable");
  });

  it("is asked for itself by a sheet that must leave the table first, whose Stay goes back to that sheet", () => {
    const { flow, sent } = online();
    flow.escape();
    flow.escape();
    expect(flow.shown()).toBeNull();
    flow.deal(defaults(seededRandom(1)));
    expect(flow.shown()).toBe("leave");
    expect(flow.leaveAsked()).toBe(true);
    flow.resume();
    expect(flow.shown()).toBe("new-game");
    expect(flow.leaveAsked()).toBe(false);
    expect(sent.messages.map((each: { type: string }) => each.type)).not.toContain("leaveTable");
  });

  it("is not asked for by a solo game's Main menu, which leaves at once", () => {
    const { flow, sent } = flowFor("sheet-pause");
    flow.escape();
    expect(flow.shown()).toBe("pause");
    flow.mainMenu();
    expect(sent.messages.map((each: { type: string }) => each.type)).toContain("leaveTable");
  });
});
