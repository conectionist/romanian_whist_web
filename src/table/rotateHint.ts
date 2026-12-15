import { el } from "../dom/el";
import { t } from "../i18n/t";
import { fullscreenButton } from "./fullscreen";

// What a phone held upright is told: the table is fitted to the window's width, which makes it small
// there. The stylesheet shows it, only to a narrow upright touch screen: over the table, under the corner panels,
// and at the foot of the main menu. Where the browser has full screen the hint offers it, which holds the phone
// sideways too.
export function rotateHint(): HTMLElement {
  return el("div", { class: "panel rotate-hint", attrs: { role: "note" } }, el("span", { text: t("hint", "Turn your phone sideways: the table needs the room.") }), fullscreenButton("notice-btn hint-btn"));
}
