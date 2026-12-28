import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../../src/i18n/language";
import { nameCatalogue, seededRandom, suits } from "../../src/lobby/catalogue";
import {
  MAX_NAME_LENGTH,
  defaults,
  defaultLevel,
  estimatedMinutes,
  firstError,
  isReservedName,
  nameError,
  LEVEL_ORDER,
  levelName,
  levelTooltip,
  lineupText,
  loadSetup,
  opponentRange,
  pacingFor,
  saveSetup,
  seatCount,
  settingsFor,
  summaryText,
  wearersOf,
  wrongOpponent,
  type Setup,
} from "../../src/lobby/setup";

function setup(change: Partial<Setup> = {}): Setup {
  return {
    spectator: false,
    human: { name: "Player", gender: "male" },
    bots: [
      { name: "Ana", gender: "female", level: "low-risk" },
      { name: "Bogdan", gender: "male", level: "ducking" },
      { name: "Cristina", gender: "female", level: "low-risk" },
    ],
    structure: "1-8-1",
    foreheadAndHidden: true,
    allOneCardForehead: false,
    botSpeed: 2,
    waitAfterRound: false,
    seed: null,
    ...change,
  };
}

// A game of so many computer players, with no seat of yours.
function watched(bots: number, change: Partial<Setup> = {}): Setup {
  const bot = setup().bots[0];
  return setup({ spectator: true, bots: Array.from({ length: bots }, (_, index) => ({ ...bot, name: `Bot ${index}` })), ...change });
}

describe("the defaults", () => {
  const made = defaults(seededRandom(11));

  it("seat you and three opponents, on 1-8-1 with the two last rounds, and wait after each round", () => {
    expect(made.spectator).toBe(false);
    expect(made.human).toEqual({ name: "Player", gender: "male" });
    expect(made.bots).toHaveLength(3);
    expect(seatCount(made)).toBe(4);
    expect([made.structure, made.foreheadAndHidden, made.allOneCardForehead, made.botSpeed, made.waitAfterRound, made.seed]).toEqual(["1-8-1", true, false, 2, true, null]);
  });

  it("give the opponents the terminal's quick-game levels, and names that suit them and are not twins", () => {
    expect(made.bots.map((bot) => bot.level)).toEqual(["reckoner-beta", "cyborg", "low-risk"]);
    expect(new Set([made.human.name, ...made.bots.map((bot) => bot.name.toLowerCase())]).size).toBe(4);
    expect(firstError(made)).toBeNull();
  });

  it("go round the four levels, a fourth Reckoner after the three, and begin again", () => {
    expect([0, 1, 2, 3, 4, 5].map(defaultLevel)).toEqual(["reckoner-beta", "cyborg", "low-risk", "reckoner-gamma", "reckoner-beta", "cyborg"]);
  });
});

describe("the defaults in Romanian", () => {
  afterEach(() => setLanguage("en"));

  it("name you Jucător, and draw the opponents' names from the Romanian ones", () => {
    setLanguage("ro");
    const romanian = defaults(seededRandom(11));
    expect(romanian.human.name).toBe("Jucător");
    for (const bot of romanian.bots) {
      const entry = nameCatalogue().find((each) => each.name === bot.name && suits(each, bot.gender, "ro"));
      expect(entry, bot.name).toBeDefined();
    }
  });
});

describe("the levels", () => {
  afterEach(() => setLanguage("en"));

  it("are named as the desktop names them", () => {
    expect(levelName("reckoner-alpha")).toBe("Reckoner (Alpha)");
    expect(levelName("first-card")).toBe("First card");
  });

  it("are named as the desktop names them in Romanian", () => {
    setLanguage("ro");
    expect(levelName("reckoner-alpha")).toBe("Socotitor (Alfa)");
    expect(levelName("first-card")).toBe("Prima carte");
  });

  it("say what each Reckoner does, with the numbers of its preset", () => {
    expect(levelTooltip("reckoner-alpha")).toBe(
      "Weighs 60 imagined deals before each card, ignores the other players' points, and often settles for a choice that is not the best, but never one it judges bad.",
    );
    expect(levelTooltip("reckoner-beta")).toBe(
      "Weighs 60 imagined deals before each card, counts 15% of every point an opponent scores against its own, and settles for a good choice rather than the best when there is one.",
    );
    expect(levelTooltip("reckoner-gamma")).toBe(
      "Weighs 100 imagined deals before each card, counts 25% of every point an opponent scores against its own, 50% of the leader's, and plays the best choice at least 60% of the time, a good one otherwise.",
    );
    expect(levelTooltip("reckoner-delta")).toBe(
      "Weighs 200 imagined deals before each card, counts 40% of every point an opponent scores against its own, 60% of the leader's, and always plays the best choice.",
    );
  });

  it("say it in Romanian, with every number in its place", () => {
    setLanguage("ro");
    expect(levelTooltip("reckoner-gamma")).toBe(
      "Cântărește 100 de împărțiri imaginate înaintea fiecărei cărți, socotește 25% din fiecare punct al unui adversar împotriva propriului scor și 50% din ale liderului. Face cea mai bună alegere în cel puțin 60% din cazuri, iar în rest una bună.",
    );
  });

  // t() leaves a placeholder whose argument is missing as it is, so a number left out would show as %4.
  it("leave no placeholder unfilled, in either language", () => {
    for (const language of ["en", "ro"] as const) {
      setLanguage(language);
      for (const level of LEVEL_ORDER) {
        expect(levelTooltip(level), `${level} in ${language}`).not.toMatch(/%[1-9n]/);
      }
    }
  });
});

describe("how many opponents", () => {
  it("is one to five when you play and two to six when you watch", () => {
    expect(opponentRange(true)).toEqual({ min: 1, max: 5 });
    expect(opponentRange(false)).toEqual({ min: 2, max: 6 });
  });

  it("counts a seat for you only when you play", () => {
    expect(seatCount(setup())).toBe(4);
    expect(seatCount(setup({ spectator: true }))).toBe(3);
  });
});

describe("the summary line", () => {
  it("counts the rounds exactly: 3N + 12, and two more with the Forehead and the Hidden round", () => {
    expect(summaryText(setup({ foreheadAndHidden: false }))).toMatch(/^24 rounds/);
    expect(summaryText(setup())).toMatch(/^26 rounds/);
    expect(summaryText(setup({ spectator: true }))).toMatch(/^23 rounds/);
  });

  it("estimates a played game at about 30 minutes for two and 5 more for each player added, at the default speed", () => {
    const at = (bots: number) => setup({ bots: setup().bots.slice(0, 3).concat(setup().bots).slice(0, bots) });
    expect(estimatedMinutes(at(1))).toBe(30);
    expect(estimatedMinutes(at(3))).toBe(40);
    expect(estimatedMinutes(setup({ bots: [at(1).bots[0]], botSpeed: 2 }))).toBe(30);
  });

  it("takes off what the computer players wait at a faster speed, and adds it at a slower", () => {
    expect(estimatedMinutes(setup({ botSpeed: 4 }))).toBeLessThan(estimatedMinutes(setup()));
    expect(estimatedMinutes(setup({ botSpeed: 0 }))).toBeGreaterThan(estimatedMinutes(setup()));
  });

  it("counts a watched game by the computer players' pace, and has no time to give at the instant end", () => {
    expect(estimatedMinutes(setup({ spectator: true, botSpeed: 4 }))).toBe(0);
    expect(summaryText(setup({ spectator: true, botSpeed: 4 }))).toBe("23 rounds");
    expect(estimatedMinutes(setup({ spectator: true, botSpeed: 2 }))).toBeGreaterThan(0);
  });

  // The desktop timed whole games for these: at the slowest 5.6, 7.3, 9.2, 11.3 and 13.6 minutes for two to
  // six computer players, and 1.4, 1.8, 2.3, 2.8 and 3.4 one step short of Instant.
  it.each([
    [0, [6, 7, 9, 11, 14]],
    [1, [4, 5, 7, 8, 10]],
    [2, [3, 4, 5, 6, 7]],
    [3, [1, 2, 2, 3, 3]],
    [4, [0, 0, 0, 0, 0]],
  ])("estimates a watched game of two to six at speed %i at the time it takes", (botSpeed, minutes) => {
    expect([2, 3, 4, 5, 6].map((bots) => estimatedMinutes(watched(bots, { botSpeed })))).toEqual(minutes);
  });

  // 8-1-8 plays its rounds of eight twice, so it has more tricks in the same number of rounds.
  it.each([
    [0, [6, 9, 11, 14, 17]],
    [1, [5, 6, 8, 11, 13]],
    [2, [3, 4, 6, 7, 9]],
    [3, [2, 2, 3, 4, 4]],
    [4, [0, 0, 0, 0, 0]],
  ])("estimates a watched 8-1-8 game of two to six at speed %i by its own tricks", (botSpeed, minutes) => {
    expect([2, 3, 4, 5, 6].map((bots) => estimatedMinutes(watched(bots, { structure: "8-1-8", botSpeed })))).toEqual(minutes);
  });

  it("takes more off a played 8-1-8 game at a faster speed, and the same time at the default", () => {
    const five = { bots: watched(5).bots };
    expect(estimatedMinutes(setup({ ...five, botSpeed: 4 }))).toBe(38);
    expect(estimatedMinutes(setup({ ...five, structure: "8-1-8", botSpeed: 4 }))).toBe(35);
    expect(estimatedMinutes(setup({ ...five, structure: "8-1-8" }))).toBe(50);
  });

  // Four at the default speed: 514 beats of 250 ms, 96 dwells of 1.2 s and 26 waits of 5 s are 373.7 s. At Instant the
  // formula counts only the 130 s of waits.
  it("counts the waits of a watched game that waits after each round", () => {
    expect(estimatedMinutes(watched(4, { waitAfterRound: true }))).toBe(6);
    expect(estimatedMinutes(watched(4, { waitAfterRound: true, botSpeed: 4 }))).toBe(2);
    expect(summaryText(watched(4, { waitAfterRound: true }))).toBe("26 rounds - about 6 minutes");
  });

  it("says about a minute, and about so many minutes, in their own sentences", () => {
    expect(summaryText(setup({ spectator: true, botSpeed: 3 }))).toMatch(/^23 rounds - about (a minute|\d+ minutes)$/);
    expect(summaryText(setup())).toBe("26 rounds - about 40 minutes");
  });

  it("has the pace's multiples of the defaults, Slow to Instant", () => {
    expect([0, 1, 2, 3, 4].map((stop) => pacingFor(stop).beat)).toEqual([1400, 1050, 700, 350, 0]);
    expect(pacingFor(9)).toEqual({ beat: 0, spectatorBeat: 0, trickDwell: 0 });
    expect(pacingFor(-1).trickDwell).toBe(2400);
  });
});

describe("who plays, as New Game says it while it is folded", () => {
  const playing = (bots: number) => setup({ bots: watched(bots).bots });

  afterEach(() => setLanguage("en"));

  it("counts the computer players in words, over the rounds and the time", () => {
    expect(lineupText(setup())).toBe("You and three bots\n26 rounds - about 40 minutes");
    expect([1, 2, 4, 5].map((bots) => lineupText(playing(bots)).split("\n")[0])).toEqual(["You and one bot", "You and two bots", "You and four bots", "You and five bots"]);
  });

  it("says that you watch, and no time when the game takes none", () => {
    expect(lineupText(watched(4))).toBe("You watch four bots play\n26 rounds - about 5 minutes");
    expect(lineupText(watched(6, { botSpeed: 4 }))).toBe("You watch six bots play\n32 rounds");
  });

  it("is in Romanian in Romanian", () => {
    setLanguage("ro");
    expect(lineupText(setup())).toBe("Tu și trei roboți\n26 de runde - cam 40 de minute");
    expect(lineupText(playing(1)).split("\n")[0]).toBe("Tu și un robot");
    expect(lineupText(watched(2)).split("\n")[0]).toBe("Privești cum joacă doi roboți");
  });
});

describe("the validation", () => {
  it("passes a setup with every player named and no two alike", () => {
    expect(firstError(setup())).toBeNull();
  });

  it("refuses a table of the wrong size, naming the bounds", () => {
    expect(firstError(setup({ bots: [] }))).toBe("A game needs between 2 and 6 players.");
    expect(firstError(setup({ spectator: true, bots: [setup().bots[0]] }))).toBe("A game needs between 2 and 6 players.");
    const seven = Array.from({ length: 6 }, (_, index) => ({ name: `Bot ${index}`, gender: "male" as const, level: "random" as const }));
    expect(firstError(setup({ bots: seven }))).toBe("A game needs between 2 and 6 players.");
  });

  it("refuses a name of nothing, or of spaces, and one past twenty characters", () => {
    expect(firstError(setup({ human: { name: "", gender: "male" } }))).toBe("Every player needs a name.");
    expect(firstError(setup({ human: { name: "   ", gender: "male" } }))).toBe("Every player needs a name.");
    expect(firstError(setup({ human: { name: "x".repeat(MAX_NAME_LENGTH + 1), gender: "male" } }))).toBe("Names are at most 20 characters.");
    expect(firstError(setup({ human: { name: "x".repeat(MAX_NAME_LENGTH), gender: "male" } }))).toBeNull();
  });

  it("counts characters, not the code units of an emoji", () => {
    expect(firstError(setup({ human: { name: "🙂".repeat(MAX_NAME_LENGTH), gender: "male" } }))).toBeNull();
  });

  it("refuses two names that differ only in case, and names the second", () => {
    const twins = setup({ bots: [{ name: "ana", gender: "female", level: "random" }, { name: "Ana", gender: "female", level: "random" }] });
    expect(firstError(twins)).toBe("Two players cannot both be called Ana.");
    expect(firstError(setup({ human: { name: "ANA", gender: "male" } }))).toBe("Two players cannot both be called Ana.");
  });

  it("ignores your name while you watch, since you have no seat", () => {
    expect(firstError(setup({ spectator: true, human: { name: "", gender: "male" } }))).toBeNull();
    expect(firstError(setup({ spectator: true, human: { name: "Ana", gender: "male" } }))).toBeNull();
  });

  it("reads a name as typed, markup and all", () => {
    expect(firstError(setup({ bots: [{ name: "<b>Ana</b>", gender: "female", level: "random" }, { name: "<b>Ana</b>", gender: "female", level: "random" }] }))).toBe(
      "Two players cannot both be called <b>Ana</b>.",
    );
  });
});

describe("the first opponent whose name is wrong", () => {
  const named = (...names: string[]) => names.map((name) => ({ name, gender: "male" as const, level: "random" as const }));

  it("is none when every name is one a player may have", () => {
    expect(wrongOpponent(named("Ana", "Bogdan"))).toBe(-1);
  });

  it("is the one with no name, with another's name, or with a name its level may not have", () => {
    expect(wrongOpponent(named("Ana", " "))).toBe(1);
    expect(wrongOpponent(named("Ana", "Bogdan", "ana"))).toBe(2);
    expect(wrongOpponent(named("Ducking", "Bogdan"))).toBe(0);
    expect(wrongOpponent([{ name: "Ducking", gender: "male", level: "ducking" }])).toBe(-1);
  });
});

describe("the settings a game is dealt from", () => {
  it("put you first, then the opponents, each with a face that suits them", () => {
    const settings = settingsFor(setup({ seed: 5 }));
    expect(settings.seats.map((seat) => seat.kind)).toEqual(["human", "computer", "computer", "computer"]);
    const first = settings.seats[0];
    expect(first).toMatchObject({ kind: "human", name: "Player", gender: "male" });
    for (const seat of settings.seats) {
      expect((seat as { avatar: string }).avatar).not.toBe("");
    }
    expect(settings.seats[2]).toMatchObject({ kind: "computer", level: "ducking", name: "Bogdan" });
    expect([settings.structure, settings.foreheadAndHidden, settings.allOneCardForehead, settings.botSpeed, settings.waitAfterRound, settings.seed]).toEqual(["1-8-1", true, false, 2, false, 5]);
  });

  it("have no human seat when you watch, and no seed unless the deal is fixed", () => {
    const settings = settingsFor(setup({ spectator: true }));
    expect(settings.seats.map((seat) => seat.kind)).toEqual(["computer", "computer", "computer"]);
    expect("seed" in settings).toBe(false);
  });

  it("deal the same faces for the same fixed deal, and are seen to differ otherwise", () => {
    const faces = (settings: ReturnType<typeof settingsFor>) => settings.seats.map((seat) => (seat as { avatar: string }).avatar);
    expect(faces(settingsFor(setup({ seed: 8 })))).toEqual(faces(settingsFor(setup({ seed: 8 }), seededRandom(1))));
  });

  it("describe their wearers in seat order", () => {
    expect(wearersOf(setup()).map((wearer) => wearer.strategy)).toEqual(["", "low-risk", "ducking", "low-risk"]);
    expect(wearersOf(setup({ spectator: true }))).toHaveLength(3);
  });
});

describe("what is remembered between games", () => {
  function memory() {
    const kept = new Map<string, string>();
    return {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    };
  }

  it("is read back as it was kept", () => {
    const storage = memory();
    saveSetup(setup({ seed: 12, structure: "8-1-8" }), storage);
    expect(loadSetup(storage)).toEqual(setup({ seed: 12, structure: "8-1-8" }));
  });

  it("has New Game's open sections, each on its own", () => {
    const storage = memory();
    saveSetup(setup({ moreOptions: true, technicalOptions: false }), storage);
    expect(loadSetup(storage)).toEqual(setup({ moreOptions: true, technicalOptions: false }));
  });

  it("is whole without the open sections, and nothing when one of them is not a yes or a no", () => {
    const storage = memory();
    storage.setItem("whist.setup.en", JSON.stringify(setup({ seed: 12 })));
    expect(loadSetup(storage)).toEqual(setup({ seed: 12 }));
    storage.setItem("whist.setup.en", JSON.stringify({ ...setup(), moreOptions: "yes" }));
    expect(loadSetup(storage)).toBeNull();
    storage.setItem("whist.setup.en", JSON.stringify({ ...setup(), technicalOptions: 1 }));
    expect(loadSetup(storage)).toBeNull();
  });

  it("is nothing when nothing was kept, or what was kept cannot be read", () => {
    expect(loadSetup(memory())).toBeNull();
    const storage = memory();
    storage.setItem("whist.setup.en", "{not json");
    expect(loadSetup(storage)).toBeNull();
    storage.setItem("whist.setup.en", JSON.stringify({ ...setup(), bots: [{ name: "x", gender: "male", level: "nobody" }] }));
    expect(loadSetup(storage)).toBeNull();
    expect(loadSetup(null)).toBeNull();
  });

  it("is kept for each language, and read back only in its own, which the other's does not overwrite", () => {
    const storage = memory();
    saveSetup(setup({ seed: 12 }), storage, "en");
    expect(loadSetup(storage, "ro")).toBeNull();
    saveSetup(setup({ seed: 34 }), storage, "ro");
    expect(loadSetup(storage, "en")).toEqual(setup({ seed: 12 }));
    expect(loadSetup(storage, "ro")).toEqual(setup({ seed: 34 }));
  });

  it("is moved from the one slot every language used to share into the slot of the language it names", () => {
    const storage = memory();
    storage.setItem("whist.setup", JSON.stringify({ language: "en", setup: setup({ seed: 12 }) }));
    expect(loadSetup(storage, "ro")).toBeNull();
    expect(loadSetup(storage, "en")).toEqual(setup({ seed: 12 }));
    expect(storage.getItem("whist.setup")).toBeNull();
    expect(storage.getItem("whist.setup.en")).not.toBeNull();
    // A setup the new slot already has is not replaced by the old one.
    storage.setItem("whist.setup", JSON.stringify({ language: "en", setup: setup({ seed: 99 }) }));
    expect(loadSetup(storage, "en")).toEqual(setup({ seed: 12 }));
    expect(storage.getItem("whist.setup")).toBeNull();
  });

  it("is moved from the old slot with the open sections it has", () => {
    const storage = memory();
    storage.setItem("whist.setup", JSON.stringify({ language: "ro", setup: setup({ moreOptions: true, technicalOptions: true }) }));
    expect(loadSetup(storage, "ro")).toEqual(setup({ moreOptions: true, technicalOptions: true }));
  });

  it("drops what the old slot kept without saying a language, or cannot be read", () => {
    const storage = memory();
    storage.setItem("whist.setup", JSON.stringify(setup()));
    expect(loadSetup(storage, "en")).toBeNull();
    expect(storage.getItem("whist.setup")).toBeNull();
    storage.setItem("whist.setup", "{not json");
    expect(loadSetup(storage, "en")).toBeNull();
    expect(storage.getItem("whist.setup")).toBeNull();
  });

  it("is lost quietly when storage refuses", () => {
    const refusing = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(() => saveSetup(setup(), refusing)).not.toThrow();
    expect(loadSetup(refusing)).toBeNull();
  });
});

describe("names the server refuses", () => {
  it("are refused before a table is left for them: a control or bidirectional character", () => {
    expect(nameError(["Ana", "Bo\u202Egdan"])).toBe("A name cannot hold control characters.");
    expect(nameError(["Ana\u0007"])).toBe("A name cannot hold control characters.");
    expect(nameError(["Ana", "Ștefan"])).toBeNull();
  });

  it("are refused when they read as a low-risk or ducking player and the seat is not one", () => {
    expect(isReservedName("Ducking Dan")).toBe(true);
    expect(isReservedName("LOWRISK")).toBe(true);
    // Width and invisible characters are set aside, as the server sets them aside.
    expect(isReservedName("\uFF24ucking")).toBe(true);
    expect(isReservedName("Low\u200BRisk")).toBe(true);
    // Spaces and punctuation are not: the server takes these names.
    expect(isReservedName("Low Risk Larry")).toBe(false);
    expect(isReservedName("low-risk Lia")).toBe(false);
    expect(isReservedName("Duc King")).toBe(false);
    expect(isReservedName("Duck")).toBe(false);
    const made = defaults(seededRandom(1));
    const named = (level: typeof made.bots[0]["level"]) => ({ ...made, bots: [{ ...made.bots[0], name: "Ducking Dan", level }, ...made.bots.slice(1)] });
    expect(firstError(named("cyborg"))).toContain("Ducking");
    expect(firstError(named("ducking"))).toBeNull();
    expect(firstError({ ...made, human: { ...made.human, name: "LowRisk" } })).toContain("LowRisk");
  });
});
