import { el } from "../dom/el";
import { t } from "../i18n/t";
import { touched } from "./pointer";

// Full screen, which takes the browser's bars away: on a touch screen, which it holds sideways where the browser
// allows, and for a mouse in a window just under the table's least, which then has more room. A button is offered
// only where it can do something.

export interface FullscreenFacts {
  // The pointer is coarse: a touch screen.
  coarse: boolean;
  // The browser has full screen at all. An iPhone's has none.
  enabled: boolean;
  // The page is in full screen now.
  active: boolean;
  // The page was opened from the home screen, which has no bars to take away.
  installed: boolean;
}

export function fullscreenOffered(facts: FullscreenFacts): boolean {
  return fullscreenActionFor(facts, false) === "enter";
}

// What a full-screen button does now: asks for full screen, or, where it can, leaves it while the web app is in it.
// Nothing where there is nothing to do: not the pointer the button is for, no full screen in the browser, or the web
// app opened from the home screen.
export type FullscreenAction = "enter" | "exit" | null;

// Whose a button is: a finger's, which stands where the table is drawn small, or a mouse's, in the menu bar.
export type FullscreenFor = "finger" | "mouse";

export function fullscreenActionFor(facts: FullscreenFacts, canExit: boolean, whose: FullscreenFor = "finger"): FullscreenAction {
  if (facts.coarse !== (whose === "finger") || !facts.enabled) {
    return null;
  }
  // A page in full screen is in it, whatever display-mode a browser reports then; installed counts only for a page that is not.
  if (facts.active) {
    return canExit ? "exit" : null;
  }
  return facts.installed ? null : "enter";
}

// What the browser tells now.
export function fullscreenFacts(): FullscreenFacts {
  const mode = (name: string) => typeof window.matchMedia === "function" && window.matchMedia(`(display-mode: ${name})`).matches;
  return {
    coarse: touched(),
    enabled: document.fullscreenEnabled === true,
    active: document.fullscreenElement !== null,
    installed: mode("fullscreen") || mode("standalone") || (navigator as unknown as { standalone?: boolean }).standalone === true,
  };
}

// What the control at the phone table's bottom left offers when the table is drawn smaller than designed: full screen where
// the browser has it, or, on a touch screen whose browser has none, how to get a bigger table by adding the web app to the
// home screen. Nothing once the web app has the whole screen or was opened from the home screen.
export type PhoneControlKind = "fullscreen" | "bigger" | null;

export function controlFor(facts: FullscreenFacts, shrunk: boolean): PhoneControlKind {
  if (!shrunk || facts.active || facts.installed) {
    return null;
  }
  if (facts.enabled) {
    return "fullscreen";
  }
  return facts.coarse ? "bigger" : null;
}

// Asks for the whole screen and then, where `turn`, for the phone to be held sideways. Either may be refused, which
// is the browser's to do and nothing to report.
export async function enterFullscreen(turn = true): Promise<void> {
  try {
    await document.documentElement.requestFullscreen();
  } catch {
    // The browser said no.
  }
  if (!turn) {
    return;
  }
  try {
    await (screen.orientation as unknown as { lock(orientation: string): Promise<void> }).lock("landscape");
  } catch {
    // The browser, or the phone, holds its own turn.
  }
}

// Leaves full screen, and lets the phone turn as it likes again. Either may be refused.
export async function exitFullscreen(): Promise<void> {
  try {
    await document.exitFullscreen();
  } catch {
    // The page was not in it, or the browser said no.
  }
  try {
    (screen.orientation as unknown as { unlock(): void }).unlock();
  } catch {
    // Nothing was locked.
  }
}

// The full-screen buttons there are: whether each may also leave full screen, whose it is, and whether it stands
// where it is wanted at all.
const buttons = new Map<HTMLButtonElement, { label: HTMLElement; canExit: boolean; whose: FullscreenFor; wanted: () => boolean }>();

// Every full-screen button shows, says what it does and hides itself by what the browser says now.
export function refreshFullscreenButtons(): void {
  const facts = fullscreenFacts();
  for (const [button, { label, canExit, whose, wanted }] of buttons) {
    const action = fullscreenActionFor(facts, canExit, whose);
    button.hidden = action === null || !wanted();
    if (action !== null) {
      button.dataset.fullscreen = action;
      label.textContent = action === "exit" ? t("fullscreen", "Exit full screen") : t("fullscreen", "Full screen");
    }
  }
}

function makeButton(className: string, canExit: boolean, whose: FullscreenFor, wanted: () => boolean): HTMLButtonElement {
  const label = el("span", { class: "fullscreen-label" });
  const button = el("button", { class: className, attrs: { type: "button" }, data: { action: "fullscreen" } }, label);
  button.addEventListener("click", () => void (button.dataset.fullscreen === "exit" ? exitFullscreen() : enterFullscreen(whose === "finger")));
  buttons.set(button, { label, canExit, whose, wanted });
  refreshFullscreenButtons();
  return button;
}

// A button that asks for full screen, hidden where it cannot be had, and, where `canExit`, that leaves it while the web
// app is in it. `className` styles it where it stands.
export function fullscreenButton(className: string, canExit = false): HTMLButtonElement {
  return makeButton(className, canExit, "finger", () => true);
}

// A mouse's button, which is shown only while `wanted` says so: its caller calls refreshFullscreenButtons() when that
// changes. It cannot leave full screen, which the browser's own keys do.
export function mouseFullscreenButton(className: string, wanted: () => boolean): HTMLButtonElement {
  return makeButton(className, false, "mouse", wanted);
}

// Told when the page enters or leaves full screen, or the pointer changes, so that what depends on it is drawn
// again.
export function watchFullscreen(changed: () => void): void {
  const again = () => {
    refreshFullscreenButtons();
    changed();
  };
  document.addEventListener("fullscreenchange", again);
  if (typeof window.matchMedia === "function") {
    for (const query of ["(display-mode: fullscreen)", "(display-mode: standalone)", "(pointer: coarse)"]) {
      window.matchMedia(query).addEventListener("change", again);
    }
  }
}
