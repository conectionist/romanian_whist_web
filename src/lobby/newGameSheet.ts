import { el, setText } from "../dom/el";
import { currentLanguage } from "../i18n/language";
import { t } from "../i18n/t";
import type { Gender } from "../net/protocol";
import type { Sheet } from "../sheets/layer";
import { SheetButton, actions } from "../sheets/parts";
import { drawName, nameCatalogue, type Random } from "./catalogue";
import { Box, Choose, Fold, NumberedSlider, Refusal, formRow, hint, numberField, textField, type Choice } from "./controls";
import { OptionsBlock } from "./options";
import {
  LEVEL_ORDER,
  MAX_NAME_LENGTH,
  MAX_SEATS,
  MAX_SEED,
  DEFAULT_SEED,
  MIN_SEATS,
  defaultLevel,
  firstError,
  levelName,
  levelTooltip,
  lineupText,
  opponentRange,
  sameName,
  summaryText,
  wrongOpponent,
  type Opponent,
  type Setup,
} from "./setup";

// New Game, src/ui/NewGameDialog.cpp: one screen rather than a wizard. It opens small, on your name and who plays, so that
// a new player can start at once; everything else is in two folded sections, one inside the other. Its fields, their order,
// their words and their bounds are the dialog's.

export function genderChoices(): Choice<Gender>[] {
  return [
    { value: "male", label: t("NewGameDialog", "Male") },
    { value: "female", label: t("NewGameDialog", "Female") },
  ];
}

export function levelChoices(): Choice<(typeof LEVEL_ORDER)[number]>[] {
  return LEVEL_ORDER.map((level) => ({ value: level, label: levelName(level), title: levelTooltip(level) }));
}

interface Row {
  element: HTMLElement;
  name: HTMLInputElement;
  gender: Choose<Gender>;
  level: Choose<(typeof LEVEL_ORDER)[number]>;
  // The name last drawn for this row. While the row still shows it, a new gender or level draws
  // another; once it is typed over, it is kept.
  drawn: string;
}

export interface NewGameActions {
  deal(setup: Setup): void;
  cancel(): void;
}

export class NewGameSheet implements Sheet {
  readonly element: HTMLElement;
  private readonly playing = new Box("radio", t("NewGameDialog", "I'm playing"), "who");
  private readonly watching = new Box("radio", t("NewGameDialog", "I'm watching"), "who");
  private readonly humanName = textField({ name: "humanName", max: MAX_NAME_LENGTH, label: t("NewGameDialog", "Your name") });
  private readonly humanGender = new Choose<Gender>("humanGender", t("NewGameDialog", "Gender"), genderChoices(), "male");
  private readonly humanLabel = el("span", { class: "ng-label", text: t("NewGameDialog", "Your name") });
  private readonly opponents = new NumberedSlider({ name: "opponents", min: 1, max: 5, label: t("NewGameDialog", "Opponents"), value: 3 });
  private readonly rows: Row[] = [];
  // The rows over the count, the last one first: a higher count brings them back as they were.
  private readonly spare: Row[] = [];
  private readonly rowsBox = el("div", { class: "ng-rows" });
  private readonly options = new OptionsBlock("new-game");
  private readonly fixed = new Box("check", t("NewGameDialog", "Fixed deal, seed"), "fixedDeal");
  private readonly seed = numberField({ name: "seed", min: 0, max: MAX_SEED, label: t("NewGameDialog", "Fixed deal, seed"), value: DEFAULT_SEED });
  private readonly lineup = el("div", { class: "ng-lineup sheet-body" });
  // What scrolls in the dialog, between the title and the buttons.
  private readonly body: HTMLElement;
  private readonly more: Fold;
  private readonly technical: Fold;
  private readonly error = el("div", { class: "ng-error", attrs: { role: "alert" } });
  private readonly cancel = new SheetButton(t("NewGameDialog", "Cancel"), "quiet", "cancel");
  private readonly deal = new SheetButton(t("NewGameDialog", "Deal"), "primary", "deal");
  // What the dialog was opened on, which a row added later takes its opponent from.
  private initial: Setup | null = null;
  private readonly refusal: Refusal;
  private waiting = false;

  constructor(
    actions_: NewGameActions,
    private readonly random: Random = Math.random,
  ) {
    const you = el("div", { class: "ng-grid ng-you" }, this.humanLabel, el("div", { class: "ng-line" }, this.humanName, this.humanGender.element));

    const seedNote = t("NewGameDialog", "The same seed deals the same cards every time: to test something, or to play a game again.");
    const note = el("div", { class: "sheet-note ng-seed-note", attrs: { id: "new-game-seed-note" }, text: seedNote });
    this.fixed.element.title = seedNote;
    this.seed.title = seedNote;
    for (const input of [this.fixed.input, this.seed]) {
      input.setAttribute("aria-describedby", note.id);
    }
    const technicalSection = el("div", { class: "ng-seed", attrs: { id: "new-game-technical" } }, el("div", { class: "ng-line" }, this.fixed.element, this.seed), note);
    this.technical = new Fold(t("NewGameDialog", "Technical options"), "technical", technicalSection);
    const technicalRow = el("div", { class: "ng-technical" }, this.technical.element, technicalSection);

    const moreSection = el(
      "div",
      { class: "ng-section", attrs: { id: "new-game-more" } },
      el("div", { class: "ng-who" }, this.playing.element, this.watching.element),
      el(
        "div",
        { class: "ng-grid ng-count" },
        ...formRow(t("NewGameDialog", "Opponents"), this.opponents.element, hint(t("NewGameDialog", "(%1-%2 at the table)", [MIN_SEATS, MAX_SEATS]))),
      ),
      this.rowsBox,
      ...this.options.elements,
      technicalRow,
    );
    this.more = new Fold(t("NewGameDialog", "More options"), "more", moreSection);

    this.body = el("div", { class: "ng-body" }, you, this.lineup, this.more.element, moreSection);
    this.element = el(
      "section",
      { class: "sheet newgame", data: { sheet: "new-game" }, attrs: { role: "dialog", "aria-modal": "true", "aria-labelledby": "sheet-new-game-title" } },
      el("h2", { class: "sheet-title", attrs: { id: "sheet-new-game-title" }, text: t("NewGameDialog", "New Game") }),
      this.body,
      this.error,
      actions(this.cancel, this.deal),
    );
    this.refusal = new Refusal(this.element, () => this.refresh());
    this.cancel.onClick(() => actions_.cancel());
    this.deal.onClick(() => {
      const setup = this.read();
      if (firstError(setup) === null) {
        actions_.deal(setup);
      }
    });

    this.playing.onChange(() => this.playingChanged());
    this.watching.onChange(() => this.playingChanged());
    this.humanName.addEventListener("input", () => {
      this.redrawYourName();
      this.refresh();
    });
    this.humanGender.onChange(() => this.refresh());
    this.opponents.onChange(() => {
      this.buildRows();
      this.refresh();
    });
    this.options.onChange(() => this.refresh());
    this.fixed.onChange(() => {
      this.seed.disabled = !this.fixed.checked;
      this.refresh();
    });
    this.seed.addEventListener("input", () => this.refresh());
    this.more.onToggle(() => {
      this.keepWrongNameInSight();
      this.refresh();
    });
    // What opened may be under the foot of a small window.
    this.technical.onToggle(() => technicalRow.scrollIntoView({ block: "nearest" }));
  }

  // Opens on a setup: the last game's, so that Play again and New Game find the settings they dealt.
  open(initial: Setup): void {
    this.initial = initial;
    this.playing.checked = !initial.spectator;
    this.watching.checked = initial.spectator;
    this.humanName.value = initial.human.name;
    this.humanGender.value = initial.human.gender;
    this.options.write(initial);
    this.fixed.checked = initial.seed !== null;
    this.seed.value = String(initial.seed === null ? DEFAULT_SEED : initial.seed % (MAX_SEED + 1));
    this.seed.disabled = initial.seed === null;
    // From the setup, not from the playing bounds regardless: a watched game of six is legal and the
    // largest table there is.
    this.applyRange(!initial.spectator);
    this.opponents.value = initial.bots.length;
    for (const row of this.rows.splice(0)) {
      row.element.remove();
    }
    this.spare.length = 0;
    this.buildRows();
    // A seed in use opens both, so that a fixed deal is never out of sight.
    this.more.open = initial.moreOptions === true || initial.seed !== null;
    this.technical.open = initial.technicalOptions === true || initial.seed !== null;
    this.refusal.clear();
    this.refresh();
    this.body.scrollTop = 0;
  }

  refuse(text: string): void {
    this.refusal.set(text);
  }

  // The server is asked and has not answered: the button waits with it, so one click is one table.
  busy(waiting: boolean): void {
    if (waiting !== this.waiting) {
      this.waiting = waiting;
      this.refresh();
    }
  }

  // The setup as the controls show it.
  read(): Setup {
    const options = this.options.read();
    return {
      spectator: this.watching.checked,
      human: { name: this.humanName.value, gender: this.humanGender.value },
      bots: this.rows.map((row) => ({ name: row.name.value, gender: row.gender.value, level: row.level.value })),
      ...options,
      seed: this.fixed.checked ? this.seedValue() : null,
      moreOptions: this.more.open,
      technicalOptions: this.technical.open,
    };
  }

  private seedValue(): number {
    const value = Math.trunc(Number(this.seed.value));
    return Number.isFinite(value) ? Math.min(Math.max(value, 0), MAX_SEED) : DEFAULT_SEED;
  }

  // The slider holds its value to the range it is given.
  private applyRange(playing: boolean): void {
    const range = opponentRange(playing);
    this.opponents.setRange(range.min, range.max);
  }

  private playingChanged(): void {
    this.applyRange(this.playing.checked);
    this.buildRows();
    this.redrawYourName();
    this.refresh();
  }

  // Adds and removes opponent rows to match the count. A removed row is set aside with what was set in it, since a slider
  // passes through every count on its way to another.
  private buildRows(): void {
    const wanted = this.opponents.value;
    while (this.rows.length > wanted) {
      const row = this.rows.pop()!;
      row.element.remove();
      this.spare.push(row);
    }
    while (this.rows.length < wanted) {
      const row = this.spare.pop();
      if (row === undefined) {
        this.addRow(this.rows.length);
      } else {
        this.bringBack(row);
      }
    }
  }

  // Another player may have taken its drawn name meanwhile.
  private bringBack(row: Row): void {
    const seat = this.rows.push(row) - 1;
    this.rowsBox.append(row.element);
    if (this.namesBeside(seat).some((name) => sameName(name, row.name.value))) {
      this.redrawUntouched(seat);
    }
  }

  private addRow(index: number): void {
    const before: Opponent | undefined = this.initial?.bots[index];
    const gender = new Choose<Gender>(`botGender${index}`, t("NewGameDialog", "Male"), genderChoices(), before?.gender ?? (this.random() < 0.5 ? "female" : "male"));
    const level = new Choose(`botLevel${index}`, t("NewGameDialog", "plays"), levelChoices(), before?.level ?? defaultLevel(index));
    const name = textField({ name: `botName${index}`, max: MAX_NAME_LENGTH, label: t("NewGameDialog", "Opponents") });
    const element = el(
      "div",
      { class: "ng-opponent" },
      el("span", { class: "ng-label", text: t("NewGameDialog", "%1.", [index + 1]) }),
      name,
      gender.element,
      el("span", { class: "sheet-note", text: t("NewGameDialog", "plays") }),
      level.element,
    );
    const row: Row = { element, name, gender, level, drawn: "" };
    // The name is drawn once the gender and the level it is drawn for are known.
    row.drawn = this.draw(row, index);
    name.value = row.drawn;
    name.addEventListener("input", () => this.refresh());
    gender.onChange(() => {
      this.redrawUntouched(index);
      this.refresh();
    });
    level.onChange(() => {
      this.redrawUntouched(index);
      this.refresh();
    });
    this.rows.push(row);
    this.rowsBox.append(element);
  }

  // Every name at the table but this row's: yours while you play, and the other rows as they now read.
  private namesBeside(seat: number): string[] {
    const others = this.rows.filter((_, index) => index !== seat).map((row) => row.name.value);
    return this.playing.checked ? [this.humanName.value, ...others] : others;
  }

  private draw(row: Row, seat: number): string {
    return drawName({ gender: row.gender.value, strategy: row.level.value }, currentLanguage(), nameCatalogue(), this.namesBeside(seat), seat + 1, this.random);
  }

  // A new gender or level draws a new name to match, unless the row's name is no longer the one drawn
  // for it: a name typed in is the player's to keep.
  private redrawUntouched(seat: number): void {
    const row = this.rows[seat];
    if (row.name.value !== row.drawn) {
      return;
    }
    row.drawn = this.draw(row, seat);
    row.name.value = row.drawn;
  }

  // A drawn name that is now yours is drawn again: in a closed section it would keep Deal disabled for a name that is not
  // in sight. One typed in stays, and the clash is reported.
  private redrawYourName(): void {
    if (!this.playing.checked) {
      return;
    }
    this.rows.forEach((row, seat) => {
      if (sameName(row.name.value, this.humanName.value)) {
        this.redrawUntouched(seat);
      }
    });
  }

  // The section stays open on an opponent whose name is wrong, which would keep Deal disabled from out of sight.
  private keepWrongNameInSight(): void {
    const wrong = this.more.open ? -1 : wrongOpponent(this.read().bots);
    if (wrong !== -1) {
      this.more.open = true;
      this.rows[wrong].name.focus();
    }
  }

  private refresh(): void {
    const setup = this.read();
    setText(this.options.summary, summaryText(setup));
    setText(this.lineup, lineupText(setup));
    // The shape of the game, in the open section, has the same summary.
    this.lineup.hidden = this.more.open;
    const wrong = firstError(setup);
    setText(this.error, this.refusal.or(wrong ?? ""));
    this.deal.disabled = wrong !== null || this.waiting;
    this.humanName.disabled = setup.spectator;
    this.humanGender.element.disabled = setup.spectator;
    this.humanLabel.classList.toggle("off", setup.spectator);
  }

  focusDefault(): void {
    if (this.deal.element.disabled) {
      this.humanName.focus({ preventScroll: true });
    } else {
      this.deal.focus();
    }
  }
}
