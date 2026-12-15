// A finger moves a slider as soon as it touches it, before the browser knows whether it will scroll what the slider is in.
// When it does scroll, the browser cancels the pointer, and the slider goes back to where it was.
export function undoOnScroll(input: HTMLInputElement): void {
  let before = input.value;
  input.addEventListener("pointerdown", (event) => {
    if (event.isPrimary) {
      before = input.value;
    }
  });
  input.addEventListener("pointercancel", (event) => {
    if (event.isPrimary && input.value !== before) {
      input.value = before;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
}
