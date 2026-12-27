// A finger moves a slider as soon as it touches it, before the browser knows whether it will scroll what the slider is in.
// When it does scroll, the browser cancels the pointer, and the slider goes back to where it was. `remember` is called as
// the finger lands and gives what takes it back: the slider's value, unless more than that has to be.
export function undoOnScroll(input: HTMLInputElement, remember: () => () => void = () => backToValue(input)): void {
  let undo: (() => void) | null = null;
  input.addEventListener("pointerdown", (event) => {
    if (event.isPrimary) {
      undo = remember();
    }
  });
  input.addEventListener("pointercancel", (event) => {
    if (event.isPrimary) {
      undo?.();
      undo = null;
    }
  });
}

function backToValue(input: HTMLInputElement): () => void {
  const before = input.value;
  return () => {
    if (input.value !== before) {
      input.value = before;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
  };
}
