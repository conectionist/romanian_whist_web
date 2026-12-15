import { el } from "../dom/el";
import { t } from "../i18n/t";
import type { Settings, Structure } from "../net/protocol";
import { lowestRank, rankName } from "./deck";
import { fullRulesElement } from "./fullRules";
import type { Sheet } from "./layer";
import { SheetButton, actions, focusWayOut } from "./parts";
import { SheetSwitch } from "./sheetSwitch";

// The rules, src/ui/RulesSheet.cpp, in two views: at a glance, the rules of the game on the table, fitted to what is
// dealt, and the full rules. The sentences at a glance are display text worked out from the table's settings, as the
// desktop works them out; the web app applies no rule.

// What the sentences depend on.
export interface RulesConfig {
  seats: number;
  structure: Structure;
  foreheadAndHidden: boolean;
  allOneCardForehead: boolean;
}

export function configOf(settings: Pick<Settings, "seats" | "structure" | "foreheadAndHidden" | "allOneCardForehead">): RulesConfig {
  return {
    seats: settings.seats.length,
    structure: settings.structure,
    foreheadAndHidden: settings.foreheadAndHidden,
    allOneCardForehead: settings.allOneCardForehead,
  };
}

// 3N + 12 rounds, and the two appended ones: N rounds of one card, 2 to 7, N of eight, 7 to 2 and N
// of one, whichever end the game starts from.
export function roundCount(config: Pick<RulesConfig, "seats" | "foreheadAndHidden">): number {
  return 3 * config.seats + 12 + (config.foreheadAndHidden ? 2 : 0);
}

// One sentence for each rule: the deck, the schedule, the special rounds (only when this game deals
// them), trump, bidding, play and scoring.
export function linesFor(config: RulesConfig): string[] {
  const { seats, foreheadAndHidden: appended } = config;
  const rounds = roundCount(config);
  const lines: string[] = [];

  lines.push(
    t("rulessheet", "%1 players use Ace down to %2: eight cards each, %3 in all.", [seats, rankName(lowestRank(seats)), 8 * seats]),
  );

  // Whole sentences, four of them, so a translator sees each as it reads and may put the appended
  // rounds where the language wants them.
  const options = { n: rounds };
  if (config.structure === "8-1-8") {
    lines.push(
      appended
        ? t(
            "rulessheet",
            "Rounds go 8 (×%1), 7 … 3, 2, 1 (×%1), 2, 3 … 7, 8 (×%1), then a Forehead and a Hidden round: %n rounds.",
            [seats],
            options,
          )
        : t("rulessheet", "Rounds go 8 (×%1), 7 … 3, 2, 1 (×%1), 2, 3 … 7, 8 (×%1): %n rounds.", [seats], options),
    );
  } else {
    lines.push(
      appended
        ? t(
            "rulessheet",
            "Rounds go 1 (×%1), 2, 3 … 7, 8 (×%1), 7 … 3, 2, 1 (×%1), then a Forehead and a Hidden round: %n rounds.",
            [seats],
            options,
          )
        : t("rulessheet", "Rounds go 1 (×%1), 2, 3 … 7, 8 (×%1), 7 … 3, 2, 1 (×%1): %n rounds.", [seats], options),
    );
  }

  // Said only for a game that deals them. With the appended pair, not quite every one: the Hidden
  // round at the end is a one-card round and keeps its own type.
  if (config.allOneCardForehead) {
    lines.push(
      appended
        ? t("rulessheet", "Every 1-card round is a Forehead round, except the Hidden round at the end.")
        : t("rulessheet", "Every 1-card round is a Forehead round."),
    );
  }
  if (config.allOneCardForehead || appended) {
    lines.push(t("rulessheet", "In a Forehead round you see everyone's card but your own."));
  }
  if (appended) {
    lines.push(t("rulessheet", "In a Hidden round nobody sees any card."));
  }

  lines.push(
    t("rulessheet", "Below 8 cards, the next card is turned as trump. The 8-card rounds have no trump."),
    t(
      "rulessheet",
      "Everyone bids how many tricks they will take. The last bidder may not make the bids add up to the number of tricks.",
    ),
    t("rulessheet", "Follow suit if you can, otherwise trump if you can."),
    t(
      "rulessheet",
      "An exact bid scores 5 + bid. A miss loses the difference. Five exact bids in a row earn +10, five misses cost 10, then the count starts over; 1-card rounds neither add to a run nor break one.",
    ),
  );
  return lines;
}

export interface RulesActions {
  close(): void;
}

export class RulesSheet implements Sheet {
  readonly element: HTMLElement;
  private readonly list = el("ul", { class: "sheet-body rules" });
  private readonly close = new SheetButton(t("rulessheet", "Close"), "primary", "close");
  private shown = "";

  // The views are made once and keep what is chosen and where each is scrolled to, so the sheet opens again where it
  // was left.
  constructor(handlers: RulesActions) {
    const title = "sheet-rules-title";
    const glance = el("div", { class: "rules-view", data: { view: "glance" } }, this.list);
    const full = el("div", { class: "rules-view", data: { view: "full" } }, fullRulesElement());
    const views = new SheetSwitch("rules", title, [
      { name: "glance", label: t("rulessheet", "At a glance"), panel: glance },
      { name: "full", label: t("rulessheet", "Full rules"), panel: full },
    ]);
    this.element = el(
      "section",
      { class: "sheet", data: { sheet: "rules" }, attrs: { role: "dialog", "aria-modal": "true", "aria-labelledby": title } },
      el("h2", { class: "sheet-title", attrs: { id: title }, text: t("rulessheet", "Rules") }),
      views.element,
      el("div", { class: "rules-views" }, glance, full),
      actions(this.close),
    );
    this.close.onClick(handlers.close);
  }

  update(lines: readonly string[]): void {
    const key = lines.join("\n");
    if (key === this.shown) {
      return;
    }
    this.shown = key;
    this.list.replaceChildren(...lines.map((line) => el("li", { text: line })));
  }

  focusDefault(): void {
    focusWayOut(this.element, this.close);
  }
}
