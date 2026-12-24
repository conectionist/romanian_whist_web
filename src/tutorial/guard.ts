// What of the window answers a person while the lesson is on: the bubble, and the one control a step asks for.
// Everything else is stopped before it reaches the table, the sheets or the menu bar.

// What a key does, by the rule of the lesson.
export type KeyRule = "pass" | "swallow" | "next" | "forward" | "back";

export interface KeyPress {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  repeat: boolean;
}

// What the rule needs to know of the lesson and of where the keyboard is.
export interface KeyContext {
  // Whether the step on show ends with Next.
  nextShown: boolean;
  // The digit the step asks to be pressed, if it asks for a bid or a card.
  askedDigit: string | null;
  // The keyboard is on Leave tutorial, or on the control the step asks for.
  onLeave: boolean;
  onAsked: boolean;
  // The keyboard is on the button that folds the bubble away, or on the tab that opens it again.
  onFold: boolean;
  // The keyboard is on a control the lesson keeps usable at every step: Full screen, Bigger table, a hint's X.
  onKept: boolean;
}

// The keys of the browser are left alone: Ctrl and Meta with anything, and the function keys.
export function ruleForKey(press: KeyPress, context: KeyContext): KeyRule {
  if (press.ctrlKey || press.metaKey || /^F\d{1,2}$/.test(press.key) || ["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock", "NumLock", "ScrollLock", "OS"].includes(press.key)) {
    return "pass";
  }
  if (press.key === "Tab") {
    return press.altKey ? "swallow" : press.shiftKey ? "back" : "forward";
  }
  const plain = !press.altKey && !press.shiftKey;
  if (press.key === "Enter" || press.key === " ") {
    if (press.repeat || !plain) {
      return "swallow";
    }
    if (context.onLeave || context.onFold || context.onKept) {
      return "pass";
    }
    if (context.nextShown) {
      return "next";
    }
    return context.onAsked ? "pass" : "swallow";
  }
  if (/^[0-9]$/.test(press.key)) {
    return plain && !press.repeat && context.askedDigit === press.key ? "pass" : "swallow";
  }
  return "swallow";
}

// The pointer's events and a screen reader's click, which only the bubble and the asked control may take.
const PRESSES = ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "auxclick", "contextmenu", "touchstart", "touchend"] as const;

export interface GuardDeps {
  // Whether an event aimed at this node is the bubble's or the asked control's.
  allows(target: EventTarget | null): boolean;
  context(): KeyContext;
  next(): void;
  // Moves the keyboard one stop along the bubble's buttons and the asked control, or back.
  move(step: 1 | -1): void;
  // The web app is covered, and takes no press or key of its own: the guard stands aside for what covers it.
  covered(): boolean;
}

export class Guard {
  // The keys whose press was taken, which their release must not act on.
  private readonly taken = new Set<string>();
  private readonly onPress = (event: Event) => this.press(event);
  private readonly onKeyDown = (event: KeyboardEvent) => this.keydown(event);
  private readonly onKeyUp = (event: KeyboardEvent) => this.keyup(event);

  constructor(private readonly deps: GuardDeps) {}

  install(): void {
    for (const type of PRESSES) {
      window.addEventListener(type, this.onPress, true);
    }
    window.addEventListener("keydown", this.onKeyDown, true);
    window.addEventListener("keyup", this.onKeyUp, true);
  }

  remove(): void {
    for (const type of PRESSES) {
      window.removeEventListener(type, this.onPress, true);
    }
    window.removeEventListener("keydown", this.onKeyDown, true);
    window.removeEventListener("keyup", this.onKeyUp, true);
    this.taken.clear();
  }

  private press(event: Event): void {
    if (this.deps.covered() || this.deps.allows(event.target)) {
      return;
    }
    // A touch is let through to its click, which is stopped here, and a press that starts a drag is not a click.
    event.stopImmediatePropagation();
    if (event.cancelable && !event.type.startsWith("touch") && event.type !== "pointerup" && event.type !== "pointerdown") {
      event.preventDefault();
    }
  }

  private keydown(event: KeyboardEvent): void {
    if (this.deps.covered()) {
      return;
    }
    const rule = ruleForKey(event, this.deps.context());
    switch (rule) {
      case "pass":
        return;
      case "next":
        event.preventDefault();
        event.stopImmediatePropagation();
        this.taken.add(event.key);
        this.deps.next();
        return;
      case "forward":
      case "back":
        event.preventDefault();
        event.stopImmediatePropagation();
        this.deps.move(rule === "forward" ? 1 : -1);
        return;
      case "swallow":
        event.stopImmediatePropagation();
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          this.taken.add(event.key);
        }
        return;
    }
  }

  private keyup(event: KeyboardEvent): void {
    if (this.taken.delete(event.key)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }
}
