import { el } from "../dom/el";
import { undoOnScroll } from "../dom/range";

// The form controls of New Game and the lobby, in the sheets' own look: dark fields, gold rules, and
// boxes drawn as the settings sheet draws its check. Real inputs underneath, so the keyboard, a label's
// click and a screen reader all work as they do on any form.

export function textField(options: { name: string; max?: number; label: string; value?: string; placeholder?: string }): HTMLInputElement {
  const input = el("input", {
    class: "field",
    attrs: { type: "text", name: options.name, "aria-label": options.label, autocomplete: "off", spellcheck: "false" },
  });
  if (options.max !== undefined) {
    input.maxLength = options.max;
  }
  if (options.placeholder !== undefined) {
    input.placeholder = options.placeholder;
  }
  input.value = options.value ?? "";
  return input;
}

export function numberField(options: { name: string; min: number; max: number; label: string; value: number }): HTMLInputElement {
  const input = el("input", {
    class: "field number",
    attrs: { type: "number", name: options.name, min: String(options.min), max: String(options.max), step: "1", "aria-label": options.label },
  });
  input.value = String(options.value);
  return input;
}

// A count chosen on a slider, with each step's number under its tick and the chosen one bold: all the values are seen at
// once, and one that is not among them cannot be given.
export class NumberedSlider {
  readonly element: HTMLElement;
  readonly input: HTMLInputElement;
  private readonly ticks = el("div", { class: "ticks" });
  private readonly numbers = el("div", { class: "numbers" });

  constructor(options: { name: string; min: number; max: number; label: string; value: number }) {
    this.input = el("input", { attrs: { type: "range", name: options.name, step: "1", "aria-label": options.label } });
    this.element = el("div", { class: "slider numbered" }, this.input, el("div", { attrs: { "aria-hidden": "true" } }, this.ticks, this.numbers));
    this.input.addEventListener("input", () => this.paint());
    undoOnScroll(this.input);
    this.setRange(options.min, options.max);
    this.value = options.value;
  }

  get value(): number {
    return Number(this.input.value);
  }

  // Held to the range, as the input itself holds it.
  set value(next: number) {
    this.input.value = String(next);
    this.paint();
  }

  setRange(min: number, max: number): void {
    this.input.min = String(min);
    this.input.max = String(max);
    const steps = Array.from({ length: max - min + 1 }, (_, at) => ({ number: min + at, left: `calc(7px + (100% - 14px) * ${at / (max - min)})` }));
    this.ticks.replaceChildren(...steps.map(({ left }) => placed(el("span"), left)));
    this.numbers.replaceChildren(...steps.map(({ number, left }) => placed(el("span", { text: String(number) }), left)));
    this.paint();
  }

  onChange(handler: () => void): void {
    this.input.addEventListener("input", handler);
  }

  // How much of the groove is filled, up to the handle's middle, and which number is the chosen one.
  private paint(): void {
    const min = Number(this.input.min);
    this.input.style.setProperty("--v", String((this.value - min) / (Number(this.input.max) - min)));
    Array.from(this.numbers.children).forEach((number, at) => number.classList.toggle("chosen", min + at === this.value));
  }
}

function placed(node: HTMLElement, left: string): HTMLElement {
  node.style.left = left;
  return node;
}

// The heading of a folded part of a form, which opens and closes it. A button and not a <details>, at whose <summary> the
// sheets' Tab cycle does not stop.
export class Fold {
  readonly element: HTMLButtonElement;

  constructor(
    label: string,
    name: string,
    private readonly section: HTMLElement,
  ) {
    this.element = el("button", { class: "fold", data: { fold: name }, attrs: { type: "button", "aria-controls": section.id }, text: label });
    this.open = false;
  }

  get open(): boolean {
    return !this.section.hidden;
  }

  set open(open: boolean) {
    this.section.hidden = !open;
    this.element.setAttribute("aria-expanded", String(open));
  }

  // What to do after a press has opened the part or closed it.
  onToggle(handler: () => void): void {
    this.element.addEventListener("click", () => {
      this.open = !this.open;
      handler();
    });
  }
}

export interface Choice<V extends string> {
  value: V;
  label: string;
  title?: string;
}

// A drop-down: its options are the page's own words, and the one chosen reads back as its value.
export class Choose<V extends string> {
  readonly element: HTMLSelectElement;

  constructor(
    name: string,
    label: string,
    private readonly choices: readonly Choice<V>[],
    value: V,
  ) {
    this.element = el("select", { class: "field", attrs: { name, "aria-label": label } });
    for (const choice of choices) {
      const option = el("option", { text: choice.label, attrs: { value: choice.value } });
      if (choice.title !== undefined) {
        option.title = choice.title;
      }
      this.element.append(option);
    }
    this.value = value;
  }

  get value(): V {
    return (this.choices[this.element.selectedIndex] ?? this.choices[0]).value;
  }

  set value(next: V) {
    const at = this.choices.findIndex((choice) => choice.value === next);
    this.element.selectedIndex = Math.max(0, at);
    this.describe();
  }

  // The chosen option's note is the control's tooltip, so a level is explained where it is chosen.
  describe(): void {
    this.element.title = this.choices[this.element.selectedIndex]?.title ?? "";
  }

  onChange(handler: () => void): void {
    this.element.addEventListener("change", () => {
      this.describe();
      handler();
    });
  }
}

// A box and its words, which a click on either flips: kind "check" or "radio".
export class Box {
  readonly element: HTMLLabelElement;
  readonly input: HTMLInputElement;

  constructor(kind: "check" | "radio", label: string, name: string) {
    this.input = el("input", { attrs: { type: kind === "check" ? "checkbox" : "radio", name } });
    this.element = el("label", { class: `check sheet-body ${kind === "radio" ? "radio" : ""}`.trim() }, this.input, el("span", { class: "box" }), el("span", { text: label }));
  }

  get checked(): boolean {
    return this.input.checked;
  }

  set checked(value: boolean) {
    this.input.checked = value;
  }

  onChange(handler: () => void): void {
    this.input.addEventListener("change", handler);
  }
}

// A heading over a rule, which sets a group of controls apart.
export function groupHead(text: string): HTMLElement {
  return el("div", { class: "ng-head sheet-label", text });
}

// A row of a form: the words, and what they are for.
export function formRow(label: string, ...controls: (Node | string)[]): HTMLElement[] {
  return [el("span", { class: "ng-label", text: label }), el("div", { class: "ng-line" }, ...controls)];
}

export function hint(text: string): HTMLElement {
  return el("span", { class: "sheet-note", text });
}

// The server's word on the last try. It stands in the sheet's error line in place of the sheet's own
// until the person changes something, since it was said of what they had typed then.
export class Refusal {
  private text = "";

  constructor(sheet: HTMLElement, private readonly changed: () => void) {
    // Capturing, so the word is gone before the control's own listener draws the line again.
    sheet.addEventListener("input", () => this.clear(), true);
    sheet.addEventListener("change", () => this.clear(), true);
  }

  set(text: string): void {
    this.text = text;
    this.changed();
  }

  clear(): void {
    this.text = "";
  }

  or(own: string): string {
    return this.text === "" ? own : this.text;
  }
}
