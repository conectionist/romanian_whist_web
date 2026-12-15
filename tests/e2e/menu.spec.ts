import { expect, test, type Locator, type Page } from "@playwright/test";
import { answer, keepSetup, unfold, waitForTurn } from "./support";

// Nothing flies, so what is on the table is what the server last said.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("whist.pace", "off"));
});

const sheet = (page: Page, name: string) => page.locator(`.sheet[data-sheet="${name}"]:not([hidden])`);

async function menu(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
  await expect(page.locator(".menu-page")).toBeVisible();
}

test("Tab in New Game reaches the opponents' level selects", async ({ page }) => {
  await menu(page);
  await page.locator('[data-menu-page="new-game"]').click();
  const game = sheet(page, "new-game");
  await unfold(game, "more");
  await expect(game.locator('select[name="botLevel0"]')).toBeVisible();
  await game.locator('input[name="opponents"]').focus();
  const reached = new Set<string>();
  for (let press = 0; press < 14; press++) {
    await page.keyboard.press("Tab");
    reached.add(await page.evaluate(() => (document.activeElement as HTMLSelectElement | null)?.name ?? ""));
  }
  expect(reached.has("botLevel0")).toBe(true);
});

test.describe("New Game", () => {
  test("is opened from the main menu on the desktop's defaults, and has its fields, bounds and validation", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await menu(page);
    await page.locator('[data-menu-page="new-game"]').click();
    const game = sheet(page, "new-game");
    await expect(game.locator(".sheet-title")).toHaveText("New Game");
    await unfold(game, "more");
    await expect(game.getByLabel("I'm playing")).toBeChecked();
    await expect(game.locator('input[name="humanName"]')).toHaveValue("Player");
    await expect(game.locator('input[name="opponents"]')).toHaveValue("3");
    await expect(game.locator(".ng-opponent")).toHaveCount(3);
    await expect(game.locator(".ng-summary")).toHaveText("26 rounds - about 40 minutes");
    await expect(game.getByLabel("Wait for me after each round")).toBeChecked();
    // The terminal's quick-game levels, and a man or a woman each, named to match.
    expect(await game.locator('select[name="botLevel0"]').inputValue()).toBe("reckoner-beta");
    expect(await game.locator('select[name="botLevel1"]').inputValue()).toBe("cyborg");
    expect(await game.locator('select[name="botLevel2"]').inputValue()).toBe("low-risk");
    const names = await game.locator('input[name^="botName"]').evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));
    expect(new Set(names.map((name) => name.toLowerCase())).size).toBe(3);

    // A count changes the rows, keeping the names already there, and the summary with it.
    await game.locator('input[name="opponents"]').fill("2");
    await expect(game.locator(".ng-opponent")).toHaveCount(2);
    await expect(game.locator(".ng-summary")).toContainText("23 rounds");
    expect(await game.locator('input[name="botName0"]').inputValue()).toBe(names[0]);
    await game.locator('input[name="opponents"]').fill("3");
    await expect(game.locator(".ng-opponent")).toHaveCount(3);

    // A name that clashes with another, in any case, is marked and Deal is disabled until it is fixed.
    await game.locator('input[name="botName0"]').fill("player");
    await expect(game.locator(".ng-error")).toHaveText("Two players cannot both be called player.");
    await expect(game.getByRole("button", { name: "Deal" })).toBeDisabled();
    await game.locator('input[name="botName0"]').fill("Ana");
    await game.locator('input[name="humanName"]').fill("");
    await expect(game.locator(".ng-error")).toHaveText("Every player needs a name.");
    await game.locator('input[name="humanName"]').fill("Hana Gheorghe");
    await expect(game.locator(".ng-error")).toHaveText("");
    await expect(game.getByRole("button", { name: "Deal" })).toBeEnabled();
    // Watching has no seat of yours, so its range is two to six and your name does not count.
    await game.getByLabel("I'm watching").check();
    await expect(game.locator('input[name="opponents"]')).toHaveAttribute("min", "2");
    await expect(game.locator('input[name="opponents"]')).toHaveAttribute("max", "6");
    await expect(game.locator('input[name="humanName"]')).toBeDisabled();
    await game.getByLabel("I'm playing").check();
    await expect(game.locator('input[name="opponents"]')).toHaveAttribute("max", "5");
    expect(problems).toEqual([]);
  });

  test("deals the game it shows, and the next New Game opens on that setup", async ({ page }) => {
    await menu(page);
    await page.locator('[data-menu-page="new-game"]').click();
    const game = sheet(page, "new-game");
    await unfold(game, "more", "technical");
    await game.locator('input[name="humanName"]').fill("Hana");
    await game.locator('input[name="opponents"]').fill("2");
    await game.locator('input[name="botName0"]').fill("Ana");
    await game.locator('input[name="botName1"]').fill("Bogdan");
    await game.locator('select[name="botLevel0"]').selectOption("ducking");
    await game.getByLabel("8-1-8 - the other way round").check();
    await game.locator('input[name="fixedDeal"]').check();
    await game.locator('input[name="seed"]').fill("7");
    await game.locator('.sliders input[type="range"]').first().focus();
    await page.keyboard.press("End");
    await game.getByRole("button", { name: "Deal" }).click();

    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await expect(page.locator(".menu-page")).toBeHidden();
    await expect(page.locator(".sheet:not([hidden])")).toHaveCount(0);
    await waitForTurn(page);
    // The rules said what was asked: three players, 23 rounds, and each player named as typed.
    await expect(page.locator(".score-round")).toHaveText("Round 1 of 23");
    const seats = await page.locator(".seat:not([hidden]) .name-text").allTextContents();
    expect([...seats].sort()).toEqual(["Ana", "Bogdan", "Hana"]);
    // Every seat has a portrait the server accepted, and yours is a person's.
    await expect(page.locator(".seat:not([hidden]) .portrait img[src]")).toHaveCount(3);

    // Leave, and New Game opens on the setup that was dealt.
    await page.keyboard.press("Escape");
    await sheet(page, "pause").getByRole("button", { name: "Main menu" }).click();
    await expect(page.locator(".menu-page")).toBeVisible();
    await page.locator('[data-menu-page="new-game"]').click();
    await expect(game.locator('input[name="humanName"]')).toHaveValue("Hana");
    await expect(game.locator('input[name="opponents"]')).toHaveValue("2");
    // The levels come back as they were, and so does each opponent's gender; the names are drawn afresh
    // each time the dialog opens, as the desktop's are, and can be typed over again.
    await expect(game.locator('select[name="botLevel0"]')).toHaveValue("ducking");
    expect(await game.locator('input[name="botName0"]').inputValue()).not.toBe("");
    await expect(game.getByLabel("8-1-8 - the other way round")).toBeChecked();
    await expect(game.locator('input[name="seed"]')).toHaveValue("7");
    // And a reload, with nothing but the browser's storage to remember it by.
    await page.reload();
    await page.locator('[data-menu="new-game"]').click();
    await expect(game.locator('input[name="humanName"]')).toHaveValue("Hana");
    await expect(game.locator('select[name="botLevel0"]')).toHaveValue("ducking");
  });

  test("makes a game to watch, which plays itself to its final results", async ({ page }) => {
    test.setTimeout(120_000);
    await menu(page);
    await page.locator('[data-menu-page="new-game"]').click();
    const game = sheet(page, "new-game");
    await unfold(game, "more");
    await game.getByLabel("I'm watching").check();
    // With the wait on, a watched game stops after each round until Continue is pressed.
    await game.getByLabel("Wait for me after each round").uncheck();
    await game.locator('input[name="opponents"]').fill("2");
    await game.locator('input[name="botName0"]').fill("Ana");
    await game.locator('input[name="botName1"]').fill("Bogdan");
    await game.locator('.sliders input[type="range"]').first().focus();
    await page.keyboard.press("End");
    await game.getByRole("button", { name: "Deal" }).click();

    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await expect(page.locator(".seat:not([hidden])")).toHaveCount(2);
    // Nobody to answer for: no hand, no strip, and the round count of two players.
    await expect(page.locator(".hand")).toBeHidden();
    await expect(page.locator(".bidstrip:not([hidden])")).toHaveCount(0);
    await expect(page.locator(".score-round")).toContainText("of 20");
    // The game goes on to the end with no one at the controls, and the results are offered.
    const over = sheet(page, "game-over");
    await expect(over).toBeVisible({ timeout: 90_000 });
    await expect(over.locator(".sheet-title")).toHaveText("Final results");
    await expect(over.locator(".sheet-meta")).toHaveText(/(Ana|Bogdan)( and (Ana|Bogdan))? (wins|tie)/);
    await expect(over.getByRole("button", { name: "Play again" })).toBeVisible();
    // A watcher has no You in the last trick, and the history has every round.
    await over.getByRole("button", { name: "Round history" }).click();
    await expect(sheet(page, "history").locator(".th")).toHaveText(["Round", "Cards", "Ana", "Bogdan"]);
  });

  test("over a game that is running holds it, can be cancelled, and replaces it when dealt", async ({ page }) => {
    await page.goto("/?solo=3&seed=7&speed=4");
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await waitForTurn(page);
    await page.locator('[data-menu="new-game"]').click();
    const game = sheet(page, "new-game");
    await expect(game).toBeVisible();
    // The game is held for it: a reload finds it paused.
    await game.getByRole("button", { name: "Cancel" }).click();
    await expect(page.locator(".sheet:not([hidden])")).toHaveCount(0);
    await answer(page);
    await waitForTurn(page);

    await page.locator('[data-menu="new-game"]').click();
    await game.getByRole("button", { name: "Deal" }).click();
    // Three computer players and you: a table of four, from the first round.
    await expect(page.locator(".seat:not([hidden])")).toHaveCount(4);
    await expect(page.locator(".score-round")).toHaveText("Round 1 of 26");
    await waitForTurn(page);
  });

  test("keeps its sheet up with the server's word when the server refuses the game", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await menu(page);
    await page.locator('[data-menu-page="new-game"]').click();
    const game = sheet(page, "new-game");
    await unfold(game, "more");
    // A full-width A is another letter to the page and the same name to the server.
    await game.locator('input[name="humanName"]').fill("\uFF21na");
    await game.locator('input[name="botName0"]').fill("Ana");
    await expect(game.getByRole("button", { name: "Deal" })).toBeEnabled();
    await game.getByRole("button", { name: "Deal" }).click();
    await expect(game.locator(".ng-error")).not.toHaveText("");
    await expect(game).toBeVisible();
    await expect(page.locator('.notice[data-notice="error"]')).toHaveCount(0);
    await expect(page.locator("body")).toHaveAttribute("data-status", "at no table");
    // What was typed is still there, and a change takes the server's word away and deals.
    await expect(game.locator('input[name="botName0"]')).toHaveValue("Ana");
    await game.locator('input[name="humanName"]').fill("Hana");
    await expect(game.locator(".ng-error")).toHaveText("");
    await game.getByRole("button", { name: "Deal" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-status", "at a table");
    await expect(game).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test("is asked by Rules and Settings at no table for the setup it keeps, and they change it", async ({ page }) => {
    await menu(page);
    await page.locator('[data-menu="rules"]').click();
    await expect(sheet(page, "rules").locator("li").first()).toHaveText("4 players use Ace down to 7: eight cards each, 32 in all.");
    await sheet(page, "rules").getByRole("button", { name: "Close" }).click();
    await page.locator('[data-menu="settings"]').click();
    const settings = sheet(page, "settings");
    await expect(settings.locator('input[type="range"]').first()).toHaveValue("2");
    await settings.locator('input[type="range"]').first().focus();
    await page.keyboard.press("End");
    await expect(settings.locator('input[type="checkbox"]')).toBeChecked();
    await settings.locator('input[type="checkbox"]').uncheck();
    await settings.getByRole("button", { name: "Done" }).click();
    await page.locator('[data-menu="new-game"]').click();
    const game = sheet(page, "new-game");
    await unfold(game, "more");
    await expect(game.locator('.sliders input[type="range"]').first()).toHaveValue("4");
    await expect(game.getByLabel("Wait for me after each round")).not.toBeChecked();
  });
});

// What New Game folds away, and what it does with what is in there.
test.describe("New Game's folded sections", () => {
  const open = async (page: Page) => {
    await page.locator('[data-menu="new-game"]').click();
    const game = sheet(page, "new-game");
    await expect(game).toBeVisible();
    return game;
  };
  const expanded = (game: Locator) => game.locator(".fold").evaluateAll((folds) => folds.map((fold) => fold.getAttribute("aria-expanded")));

  test("a new player sees a name, who plays and two buttons, and the keyboard reaches only them until a section is opened", async ({ page }) => {
    await menu(page);
    const game = await open(page);
    expect(await expanded(game)).toEqual(["false", "false"]);
    await expect(game.locator(".ng-lineup")).toHaveText("You and three bots\n26 rounds - about 40 minutes", { useInnerText: true });
    const seen = () => game.locator("input:visible, select:visible, button:visible").evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).name || (node.textContent ?? "")));
    expect(await seen()).toEqual(["humanName", "humanGender", "More options", "Cancel", "Deal"]);

    // Once round, from Deal and back to it.
    await expect(game.locator('[data-action="deal"]')).toBeFocused();
    const round: string[] = [];
    for (let press = 0; press < 5; press++) {
      await page.keyboard.press("Tab");
      round.push(await page.evaluate(() => (document.activeElement as HTMLInputElement).name || (document.activeElement?.textContent ?? "")));
    }
    expect(round).toEqual(["humanName", "humanGender", "More options", "Cancel", "Deal"]);

    // Either key opens a section, and the keyboard stays on its heading.
    const more = game.locator('[data-fold="more"]');
    await more.focus();
    await page.keyboard.press("Enter");
    expect(await expanded(game)).toEqual(["true", "false"]);
    await expect(more).toBeFocused();
    await expect(game.locator('input[name="opponents"]')).toBeVisible();
    await expect(game.locator('input[name="seed"]')).toBeHidden();
    // The shape of the game says the rounds and the time while it is in sight, and they are not said twice.
    await expect(game.locator(".ng-lineup")).toBeHidden();
    await game.locator('[data-fold="technical"]').focus();
    await page.keyboard.press("Space");
    expect(await expanded(game)).toEqual(["true", "true"]);
    await expect(game.locator('input[name="fixedDeal"]')).toBeVisible();
    await more.focus();
    await page.keyboard.press("Space");
    expect(await expanded(game)).toEqual(["false", "true"]);
    expect(await seen()).toEqual(["humanName", "humanGender", "More options", "Cancel", "Deal"]);
  });

  test("what is set in a section stays when it is closed, is said in who plays, and is dealt", async ({ page }) => {
    await menu(page);
    const game = await open(page);
    await unfold(game, "more");
    await game.locator('input[name="opponents"]').fill("1");
    await game.locator('input[name="botName0"]').fill("Ana");
    await game.getByLabel("End with a forehead round and a hidden round").uncheck();
    await game.locator('[data-fold="more"]').click();
    await expect(game.locator(".ng-lineup")).toHaveText("You and one bot\n18 rounds - about 30 minutes", { useInnerText: true });
    await unfold(game, "more");
    await expect(game.locator('input[name="botName0"]')).toHaveValue("Ana");
    await game.getByLabel("I'm watching").check();
    await game.locator('input[name="opponents"]').fill("6");
    await game.locator('[data-fold="more"]').click();
    await expect(game.locator(".ng-lineup")).toHaveText(/^You watch six bots play\n30 rounds - about /, { useInnerText: true });
    await unfold(game, "more");
    await game.getByLabel("I'm playing").check();
    await game.locator('input[name="opponents"]').fill("1");
    await game.locator('[data-fold="more"]').click();
    await game.getByRole("button", { name: "Deal" }).click();
    await waitForTurn(page);
    await expect(page.locator(".score-round")).toHaveText("Round 1 of 18");
    expect(await page.locator(".seat:not([hidden]) .name-text").allTextContents()).toEqual(expect.arrayContaining(["Player", "Ana"]));
  });

  test("opens as the last Deal left it, after a reload too, and a Cancel changes nothing of that", async ({ page }) => {
    await menu(page);
    let game = await open(page);
    await unfold(game, "more");
    await game.getByRole("button", { name: "Cancel" }).click();
    game = await open(page);
    expect(await expanded(game)).toEqual(["false", "false"]);

    await unfold(game, "more", "technical");
    await game.getByRole("button", { name: "Deal" }).click();
    await waitForTurn(page);
    await page.reload();
    await waitForTurn(page);
    game = await open(page);
    expect(await expanded(game)).toEqual(["true", "true"]);

    // Each section on its own: the inner one stays open inside the closed one.
    await game.locator('[data-fold="more"]').click();
    await game.getByRole("button", { name: "Deal" }).click();
    await waitForTurn(page);
    game = await open(page);
    expect(await expanded(game)).toEqual(["false", "true"]);
  });

  test("a setup kept without the sections opens folded, and one with a seed opens both", async ({ page }) => {
    await menu(page);
    await keepSetup(page, {});
    await page.reload();
    let game = await open(page);
    await expect(game.locator('input[name="humanName"]')).toHaveValue("Hana");
    await expect(game.locator(".ng-lineup")).toContainText("You and two bots");
    expect(await expanded(game)).toEqual(["false", "false"]);
    // Its own wait, and not a new player's.
    await unfold(game, "more");
    await expect(game.getByLabel("Wait for me after each round")).not.toBeChecked();

    await keepSetup(page, { seed: 7, moreOptions: false, technicalOptions: false });
    await page.reload();
    game = await open(page);
    expect(await expanded(game)).toEqual(["true", "true"]);
    await expect(game.locator('input[name="fixedDeal"]')).toBeChecked();
    await expect(game.locator('input[name="seed"]')).toHaveValue("7");
  });

  test("a drawn name that becomes yours is drawn again, and one that was typed stays and is reported", async ({ page }) => {
    await menu(page);
    const game = await open(page);
    const bot = game.locator('input[name="botName0"]');
    const drawn = await bot.inputValue();
    await game.locator('input[name="humanName"]').fill(drawn.toUpperCase());
    expect((await bot.inputValue()).toLowerCase()).not.toBe(drawn.toLowerCase());
    await expect(bot).not.toHaveValue("");
    await expect(game.locator(".ng-error")).toHaveText("");
    await expect(game.getByRole("button", { name: "Deal" })).toBeEnabled();

    await unfold(game, "more");
    await game.locator('input[name="humanName"]').fill("Player");
    await bot.fill("Ana");
    await game.locator('input[name="humanName"]').fill("ana");
    await expect(bot).toHaveValue("Ana");
    await expect(game.locator(".ng-error")).toHaveText("Two players cannot both be called Ana.");
    await expect(game.getByRole("button", { name: "Deal" })).toBeDisabled();
    // The line is read where the buttons are, with the section closed too.
    await game.locator('[data-fold="more"]').click();
    await expect(game.locator(".ng-error")).toBeInViewport();
  });

  test("an opponent's wrong name keeps its section open and has the keyboard, until it is put right", async ({ page }) => {
    await menu(page);
    const game = await open(page);
    await unfold(game, "more");
    const second = game.locator('input[name="botName1"]');
    for (const [name, wrong] of [
      ["", "Every player needs a name."],
      ["LowRisk", 'Only a low-risk or a ducking computer player may have "LowRisk" or "Ducking" in its name.'],
    ]) {
      await second.fill(name);
      await game.locator('[data-fold="more"]').click();
      expect(await expanded(game)).toEqual(["true", "false"]);
      await expect(second).toBeFocused();
      await expect(second).toBeInViewport();
      await expect(game.locator(".ng-error")).toHaveText(wrong);
    }
    await second.fill("Bogdan");
    await game.locator('[data-fold="more"]').click();
    expect(await expanded(game)).toEqual(["false", "false"]);
    await expect(game.locator(".ng-error")).toHaveText("");
  });

  test("the opponents' slider dragged down and back keeps what was set for each opponent", async ({ page }) => {
    await menu(page);
    const game = await open(page);
    await unfold(game, "more");
    await game.locator('input[name="botName1"]').fill("Uncle");
    await game.locator('input[name="botName2"]').fill("Grandma");
    await game.locator('select[name="botGender2"]').selectOption("female");
    await game.locator('select[name="botLevel2"]').selectOption("ducking");
    const slider = (await game.locator('input[name="opponents"]').boundingBox())!;
    const to = (number: number) => [slider.x + 7 + ((slider.width - 14) * (number - 1)) / 4, slider.y + 11] as const;
    await page.mouse.move(...to(3));
    await page.mouse.down();
    await page.mouse.move(...to(1), { steps: 6 });
    await expect(game.locator(".ng-opponent")).toHaveCount(1);
    await page.mouse.move(...to(3), { steps: 6 });
    await page.mouse.up();
    await expect(game.locator(".ng-opponent")).toHaveCount(3);
    await expect(game.locator('input[name="botName1"]')).toHaveValue("Uncle");
    await expect(game.locator('input[name="botName2"]')).toHaveValue("Grandma");
    await expect(game.locator('select[name="botGender2"]')).toHaveValue("female");
    await expect(game.locator('select[name="botLevel2"]')).toHaveValue("ducking");

    // A drawn name that became yours while its row was away is drawn again.
    const first = game.locator('input[name="opponents"]');
    await first.fill("4");
    const drawn = await game.locator('input[name="botName3"]').inputValue();
    await first.fill("3");
    await game.locator('input[name="humanName"]').fill(drawn);
    await first.fill("4");
    await expect(game.locator('input[name="botName3"]')).not.toHaveValue(drawn);
    await expect(game.locator(".ng-error")).toHaveText("");
  });

  test("the opponents' slider is set by a key and by a press on a number, and its number is the bold one", async ({ page }) => {
    await menu(page);
    const game = await open(page);
    await unfold(game, "more");
    const slider = game.locator('input[name="opponents"]');
    const bold = game.locator(".numbers .chosen");
    await expect(game.locator(".numbers span")).toHaveText(["1", "2", "3", "4", "5"]);
    await expect(bold).toHaveText("3");
    await slider.focus();
    await page.keyboard.press("ArrowRight");
    await expect(slider).toHaveValue("4");
    await expect(bold).toHaveText("4");
    await expect(game.locator(".ng-opponent")).toHaveCount(4);
    await page.keyboard.press("End");
    await page.keyboard.press("ArrowRight");
    await expect(slider).toHaveValue("5");
    await page.keyboard.press("Home");
    await expect(slider).toHaveValue("1");
    await expect(game.locator(".ng-opponent")).toHaveCount(1);

    const press = async (number: string) => {
      const box = (await game.locator(".numbers span", { hasText: number }).boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    };
    for (const number of ["4", "2", "5", "1"]) {
      await press(number);
      await expect(slider).toHaveValue(number);
      await expect(bold).toHaveText(number);
      await expect(game.locator(".ng-opponent")).toHaveCount(Number(number));
    }

    // Watching, it is two to six.
    await game.getByLabel("I'm watching").check();
    await expect(game.locator(".numbers span")).toHaveText(["2", "3", "4", "5", "6"]);
    await expect(slider).toHaveValue("2");
    await press("6");
    await expect(slider).toHaveValue("6");
    await game.getByLabel("I'm playing").check();
    await expect(slider).toHaveValue("5");
    await expect(bold).toHaveText("5");
  });
});
