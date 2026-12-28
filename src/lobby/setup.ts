import { currentLanguage, type Language } from "../i18n/language";
import { t } from "../i18n/t";
import type { Gender, Level, Settings, SettingsSeat, Structure } from "../net/protocol";
import { LEVELS } from "../net/protocol";
import { roundCount as roundsFor } from "../sheets/rulesSheet";
import { DEFAULT_BOT_SPEED, FASTEST_SPEED } from "../sheets/settingsSheet";
import { SETUP_KEY } from "../storage/keys";
import { assignFaces, avatarCatalogue, drawName, nameCatalogue, seededRandom, type Random } from "./catalogue";

// New Game's settings, src/ui/NewGameDialog.cpp: what a game is dealt from, and the rules about it.
// The functions here work without a DOM, as the dialog's do without a window.

export const MIN_SEATS = 2;
export const MAX_SEATS = 6;
// Long enough for any name a player would choose, and short enough that the panels, which are fixed
// widths, show it whole.
export const MAX_NAME_LENGTH = 20;
export const MAX_SEED = 999999;
export const DEFAULT_SEED = 42;

export interface Opponent {
  name: string;
  gender: Gender;
  level: Level;
}

export interface Setup {
  // Watching, with no seat of your own.
  spectator: boolean;
  // Kept while watching, so flipping to watching and back finds the name as it was left.
  human: { name: string; gender: Gender };
  bots: Opponent[];
  structure: Structure;
  foreheadAndHidden: boolean;
  allOneCardForehead: boolean;
  botSpeed: number;
  waitAfterRound: boolean;
  // A fixed deal's seed, or none.
  seed: number | null;
  // Whether New Game's two folded sections are open, each on its own. A setup stored without them is whole.
  moreOptions?: boolean;
  technicalOptions?: boolean;
}

// The order of the combo, which is the protocol's.
export const LEVEL_ORDER: readonly Level[] = LEVELS;

export function levelName(level: Level): string {
  switch (level) {
    case "random":
      return t("newgame", "Random");
    case "first-card":
      return t("newgame", "First card");
    case "low-risk":
      return t("newgame", "Low risk");
    case "ducking":
      return t("newgame", "Ducking");
    case "cyborg":
      return t("newgame", "Cyborg");
    case "reckoner-alpha":
      return t("newgame", "Reckoner (Alpha)");
    case "reckoner-beta":
      return t("newgame", "Reckoner (Beta)");
    case "reckoner-gamma":
      return t("newgame", "Reckoner (Gamma)");
    case "reckoner-delta":
      return t("newgame", "Reckoner (Delta)");
  }
}

// What each level does, as the engine's strategy notes say it: the numbers of the four Reckoner
// presets are theirs.
export function levelTooltip(level: Level): string {
  switch (level) {
    case "random":
      return t("newgame", "Bids a random legal number and plays a random legal card.");
    case "first-card":
      return t("newgame", "Bids 0, or 1 when 0 is barred, and plays the first legal card in its hand.");
    case "low-risk":
      return t("newgame", "Bids the tricks its hand will take anyway, then wins cheaply while it owes them.");
    case "ducking":
      return t("newgame", "Bids 0 come what may, and sheds its highest cards whenever they cannot win.");
    case "cyborg":
      return t(
        "newgame",
        "Bids the count with the best expected score, from exact odds on every card, and re-plans every trick which cards win and which go.",
      );
    case "reckoner-alpha":
      return t(
        "newgame",
        "Weighs %1 imagined deals before each card, ignores the other players' points, and often settles for a choice that is not the best, but never one it judges bad.",
        [60],
      );
    case "reckoner-beta":
      return t(
        "newgame",
        "Weighs %1 imagined deals before each card, counts %2% of every point an opponent scores against its own, and settles for a good choice rather than the best when there is one.",
        [60, 15],
      );
    case "reckoner-gamma":
      return t(
        "newgame",
        "Weighs %1 imagined deals before each card, counts %2% of every point an opponent scores against its own, %3% of the leader's, and plays the best choice at least %4% of the time, a good one otherwise.",
        [100, 25, 50, 60],
      );
    case "reckoner-delta":
      return t(
        "newgame",
        "Weighs %1 imagined deals before each card, counts %2% of every point an opponent scores against its own, %3% of the leader's, and always plays the best choice.",
        [200, 40, 60],
      );
  }
}

// The default level for the nth opponent: the terminal's quick game, a Reckoner (Beta), then the
// Cyborg, then Low risk, and a fourth Reckoner (Gamma); past four they go round again.
export function defaultLevel(index: number): Level {
  const levels: readonly Level[] = ["reckoner-beta", "cyborg", "low-risk", "reckoner-gamma"];
  return levels[index % levels.length];
}

export function seatCount(setup: Pick<Setup, "spectator" | "bots">): number {
  return setup.bots.length + (setup.spectator ? 0 : 1);
}

// The opponents you may have: a watched game has no seat of yours, so it needs two and may have six;
// a played one already has you, so one is enough and five the most. A control that cannot reach an
// illegal count beats a message that explains one.
export function opponentRange(playing: boolean): { min: number; max: number } {
  return { min: playing ? 1 : MIN_SEATS, max: MAX_SEATS - (playing ? 1 : 0) };
}

function randomGender(random: Random): Gender {
  return random() < 0.5 ? "female" : "male";
}

// A new setup: you, "Player", a man, three opponents each a man or a woman at random and named to
// match, on 1-8-1 with the two last rounds, waiting for you after each round.
export function defaults(random: Random, speaks: Language = currentLanguage()): Setup {
  const human = { name: t("newgame", "Player"), gender: "male" as Gender };
  const taken = [human.name];
  const bots: Opponent[] = [];
  for (let index = 0; index < 3; index++) {
    const gender = randomGender(random);
    const level = defaultLevel(index);
    const name = drawName({ gender, strategy: level }, speaks, nameCatalogue(), taken, index + 1, random);
    taken.push(name);
    bots.push({ name, gender, level });
  }
  return {
    spectator: false,
    human,
    bots,
    structure: "1-8-1",
    foreheadAndHidden: true,
    allOneCardForehead: false,
    botSpeed: DEFAULT_BOT_SPEED,
    waitAfterRound: true,
    seed: null,
  };
}

// How the game's pace is set: multiples of the default beats, so the middle stop is the one the game
// was tuned at. In milliseconds.
export interface Pacing {
  beat: number;
  spectatorBeat: number;
  trickDwell: number;
}

export function pacingFor(botSpeed: number): Pacing {
  const factors = [2.0, 1.5, 1.0, 0.5, 0.0];
  const factor = factors[Math.min(Math.max(Math.trunc(botSpeed), 0), FASTEST_SPEED)];
  return { beat: Math.trunc(700 * factor), spectatorBeat: Math.trunc(250 * factor), trickDwell: Math.trunc(1200 * factor) };
}

// Every trick the game deals, from the schedule: 2 to 7 and 7 to 2 are 54, the N rounds at each end and the
// N in the middle are of one card or of eight, and the appended Forehead and Hidden rounds are one each.
function trickCount(setup: Setup): number {
  const blocks = setup.structure === "1-8-1" ? 1 + 8 + 1 : 8 + 1 + 8;
  return blocks * seatCount(setup) + 54 + (setup.foreheadAndHidden ? 2 : 0);
}

// What the computer players' pace makes a game wait on them for: a beat after each bid and one as the
// bidding ends, a beat before each card, and the dwell after each trick and each round. Your own turns
// are not in it, nor the dwell after a round that waits for you.
function botWaiting(setup: Setup, pacing: Pacing): number {
  const bots = setup.bots.length;
  const rounds = roundsFor({ seats: seatCount(setup), foreheadAndHidden: setup.foreheadAndHidden });
  const tricks = trickCount(setup);
  const beats = rounds * (bots + 1) + tricks * bots;
  const dwells = tricks + (setup.waitAfterRound ? 0 : rounds);
  return (setup.spectator ? pacing.spectatorBeat : pacing.beat) * beats + pacing.trickDwell * dwells;
}

// A game's length in minutes, as a rule of thumb. Played, your own pace is most of it, about 30 for two
// and 5 for each player more; a watched game goes at the bots' pace.
export const PLAYING_MINUTES_FOR_TWO = 30;
export const PLAYING_MINUTES_PER_SEAT = 5;
// Added to a watched game for each round that waits for Continue, in milliseconds: a guess at how long the
// round sheet is looked at.
export const WATCHING_PAUSE_PER_ROUND = 5000;

export function estimatedMinutes(setup: Setup): number {
  const seats = seatCount(setup);
  let total = botWaiting(setup, pacingFor(setup.botSpeed));
  if (setup.spectator) {
    const rounds = roundsFor({ seats, foreheadAndHidden: setup.foreheadAndHidden });
    total += setup.waitAfterRound ? WATCHING_PAUSE_PER_ROUND * rounds : 0;
  } else {
    // The playing minutes are with the computer players at the default speed, so only the difference counts.
    total += (PLAYING_MINUTES_FOR_TWO + PLAYING_MINUTES_PER_SEAT * Math.max(seats - 2, 0)) * 60000;
    total -= botWaiting(setup, pacingFor(DEFAULT_BOT_SPEED));
  }
  return Math.round(total / 60000);
}

// "26 rounds - about 20 minutes": the count is exact arithmetic over the schedule and the time is a
// guess, which is the honest division. The count alone when the estimate rounds to nothing, which a
// watched game at the instant end of the slider does when no round waits.
export function summaryText(setup: Setup): string {
  const rounds = roundsFor({ seats: seatCount(setup), foreheadAndHidden: setup.foreheadAndHidden });
  const minutes = estimatedMinutes(setup);
  const count = t("newgame", "%n rounds", [], { n: rounds });
  if (minutes < 1) {
    return count;
  }
  if (minutes === 1) {
    return t("newgame", "%1 - about a minute", [count]);
  }
  return t("newgame", "%1 - about %n minutes", [count], { n: minutes });
}

// A count of computer players in words: two to six.
function botCountWord(count: number): string {
  switch (count) {
    case 2:
      return t("newgame", "two", [], { comment: "bots" });
    case 3:
      return t("newgame", "three", [], { comment: "bots" });
    case 4:
      return t("newgame", "four", [], { comment: "bots" });
    case 5:
      return t("newgame", "five", [], { comment: "bots" });
    case 6:
      return t("newgame", "six", [], { comment: "bots" });
    default:
      return String(count);
  }
}

function whoPlays(setup: Setup): string {
  const bots = setup.bots.length;
  if (setup.spectator) {
    return t("newgame", "You watch %1 bots play", [botCountWord(bots)]);
  }
  return bots === 1 ? t("newgame", "You and one bot") : t("newgame", "You and %1 bots", [botCountWord(bots)]);
}

// Who plays, over the rounds and the time. It does not say 1-8-1, a term a new player does not know and does not need to
// start.
export function lineupText(setup: Setup): string {
  return `${whoPlays(setup)}\n${summaryText(setup)}`;
}

function length(name: string): number {
  return [...name].length;
}

// Characters that can make one name display as another, which the server refuses in a name.
const DECEPTIVE = /[\p{Cc}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/u;

// The Reckoners take a seat so named for a low-risk or a ducking computer player, so only those two
// may be called it.
export function isReservedName(name: string): boolean {
  // Compared as the server compares names: case, width and invisible characters aside.
  const key = name.normalize("NFKC").toLocaleLowerCase().replace(/\p{Default_Ignorable_Code_Point}/gu, "");
  return key.includes("lowrisk") || key.includes("ducking");
}

export function reservedError(): string {
  return t("newgame", 'Only a low-risk or a ducking computer player may have "LowRisk" or "Ducking" in its name.');
}

// Two names that differ only in case are one name on a scoreboard, though the engine takes both.
export function sameName(one: string, other: string): boolean {
  return one.toLocaleLowerCase() === other.toLocaleLowerCase();
}

// What is wrong with these names, or nothing.
export function nameError(names: readonly string[]): string | null {
  for (const name of names) {
    if (DECEPTIVE.test(name)) {
      return t("newgame", "A name cannot hold control characters.");
    }
    // A name of spaces is empty to a reader, and the engine would put a blank on the panel.
    if (name.trim() === "") {
      return t("newgame", "Every player needs a name.");
    }
    if (length(name) > MAX_NAME_LENGTH) {
      return t("newgame", "Names are at most %1 characters.", [MAX_NAME_LENGTH]);
    }
  }
  for (let first = 0; first < names.length; first++) {
    for (let second = first + 1; second < names.length; second++) {
      if (sameName(names[first], names[second])) {
        return t("newgame", "Two players cannot both be called %1.", [names[second]]);
      }
    }
  }
  return null;
}

// What is wrong with this setup, or nothing. Deal is disabled on it.
export function firstError(setup: Setup): string | null {
  const seats = seatCount(setup);
  if (seats < MIN_SEATS || seats > MAX_SEATS) {
    return t("newgame", "A game needs between %1 and %2 players.", [MIN_SEATS, MAX_SEATS]);
  }
  const wrong = nameError([...(setup.spectator ? [] : [setup.human.name]), ...setup.bots.map((bot) => bot.name)]);
  if (wrong !== null) {
    return wrong;
  }
  const named = (!setup.spectator && isReservedName(setup.human.name)) || setup.bots.some(isReservedOpponent);
  return named ? reservedError() : null;
}

function isReservedOpponent(bot: Opponent): boolean {
  return bot.level !== "low-risk" && bot.level !== "ducking" && isReservedName(bot.name);
}

// The place of the first opponent whose name is wrong whatever yours is, or -1.
export function wrongOpponent(bots: readonly Opponent[]): number {
  return bots.findIndex((bot, at) => nameError([bot.name]) !== null || isReservedOpponent(bot) || bots.slice(0, at).some((other) => sameName(other.name, bot.name)));
}

// The people and computer players of a setup, in seat order, each with the level they play at.
export function wearersOf(setup: Setup): { gender: Gender; strategy: string }[] {
  return [
    ...(setup.spectator ? [] : [{ gender: setup.human.gender, strategy: "" }]),
    ...setup.bots.map((bot) => ({ gender: bot.gender, strategy: bot.level })),
  ];
}

// The settings createSolo takes. Every seat's face is chosen now, so each game, Play again included,
// gets new ones: a fixed deal's are drawn from its seed, so the same deal shows the same faces.
export function settingsFor(setup: Setup, random: Random = Math.random): Settings {
  const faces = assignFaces(wearersOf(setup), avatarCatalogue(), setup.seed === null ? random : seededRandom(setup.seed));
  let next = 0;
  const seats: SettingsSeat[] = [];
  if (!setup.spectator) {
    seats.push({ kind: "human", name: setup.human.name, gender: setup.human.gender, avatar: faces[next++] });
  }
  for (const bot of setup.bots) {
    seats.push({ kind: "computer", level: bot.level, name: bot.name, gender: bot.gender, avatar: faces[next++] });
  }
  const settings: Settings = {
    seats,
    structure: setup.structure,
    foreheadAndHidden: setup.foreheadAndHidden,
    allOneCardForehead: setup.allOneCardForehead,
    botSpeed: setup.botSpeed,
    waitAfterRound: setup.waitAfterRound,
  };
  if (setup.seed !== null) {
    settings.seed = setup.seed;
  }
  return settings;
}

function isFlagOrAbsent(value: unknown): boolean {
  return value === undefined || typeof value === "boolean";
}

function isSetup(value: unknown): value is Setup {
  const found = value as Partial<Setup> | null;
  return (
    typeof found === "object" &&
    found !== null &&
    typeof found.spectator === "boolean" &&
    typeof found.human?.name === "string" &&
    (found.human.gender === "male" || found.human.gender === "female") &&
    Array.isArray(found.bots) &&
    found.bots.every(
      (bot) => typeof bot?.name === "string" && (bot.gender === "male" || bot.gender === "female") && LEVEL_ORDER.includes(bot.level),
    ) &&
    (found.structure === "1-8-1" || found.structure === "8-1-8") &&
    typeof found.foreheadAndHidden === "boolean" &&
    typeof found.allOneCardForehead === "boolean" &&
    Number.isInteger(found.botSpeed) &&
    typeof found.waitAfterRound === "boolean" &&
    (found.seed === null || Number.isInteger(found.seed)) &&
    isFlagOrAbsent(found.moreOptions) &&
    isFlagOrAbsent(found.technicalOptions)
  );
}

// Where the last New Game is kept for a language: its names were drawn, or are the defaults, in that
// language, so each language has a setup of its own and one does not overwrite the other's.
function keyFor(language: Language): string {
  return `${SETUP_KEY}.${language}`;
}

// What was kept in one slot for every language, with the language beside it, is moved to its language's
// slot, unless that has one already. Anything else in the old slot, which names no language, is dropped.
function migrate(storage: Pick<Storage, "getItem" | "setItem" | "removeItem">): void {
  const text = storage.getItem(SETUP_KEY);
  if (text === null) {
    return;
  }
  try {
    const old = JSON.parse(text) as { language?: unknown; setup?: unknown } | null;
    const language = old?.language;
    if ((language === "en" || language === "ro") && isSetup(old?.setup) && storage.getItem(keyFor(language)) === null) {
      storage.setItem(keyFor(language), JSON.stringify(old?.setup));
    }
  } catch {
    // What cannot be read is not kept.
  }
  storage.removeItem(SETUP_KEY);
}

// The last New Game in the language the page speaks, which the next one opens on. Wrapped: storage can be
// refused or come back empty.
export function loadSetup(storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null = safe(), speaks: Language = currentLanguage()): Setup | null {
  try {
    if (storage === null) {
      return null;
    }
    migrate(storage);
    const text = storage.getItem(keyFor(speaks));
    const parsed: unknown = text === null ? null : JSON.parse(text);
    return isSetup(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSetup(setup: Setup, storage: Pick<Storage, "setItem"> | null = safe(), speaks: Language = currentLanguage()): void {
  try {
    storage?.setItem(keyFor(speaks), JSON.stringify(setup));
  } catch {
    // The setup lasts until the page is closed.
  }
}

function safe(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// What a game of this setup deals, for the rules sheet and the lobby's summary.
export function rulesOf(setup: Setup): { seats: number; structure: Structure; foreheadAndHidden: boolean; allOneCardForehead: boolean } {
  return {
    seats: seatCount(setup),
    structure: setup.structure,
    foreheadAndHidden: setup.foreheadAndHidden,
    allOneCardForehead: setup.allOneCardForehead,
  };
}
