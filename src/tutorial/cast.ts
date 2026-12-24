import { avatarCatalogue, assignFaces, type Random } from "../lobby/catalogue";
import { currentLanguage } from "../i18n/language";
import { t } from "../i18n/t";
import type { Gender } from "../net/protocol";
import type { Cast } from "./messages";
import type { Words } from "./steps";

// The people at the lesson's table, by seat: three players with faces of their own, and you. The one on the right is a
// woman in English and a man in Romanian, as the name there is, and the texts are worded for it.
export function castOf(humanGender: Gender, random: Random): Cast {
  const romanian = currentLanguage() === "ro";
  const john = { name: t("tutorial", "John"), gender: "male" as const, avatar: "man-white-hair-hat" };
  const carol = romanian
    ? { name: t("tutorial", "Carol"), gender: "male" as const, avatar: "man-hat-mustache" }
    : { name: t("tutorial", "Carol"), gender: "female" as const, avatar: "woman-long-brown-hair" };
  const bob = { name: t("tutorial", "Bob"), gender: "male" as const, avatar: "man-black-hair-beard" };
  const worn = [john, carol, bob].map((person) => person.avatar);
  // Your face: a plain one, none of the three's.
  const free = avatarCatalogue().filter((avatar) => !worn.includes(avatar.id));
  const [face] = assignFaces([{ gender: humanGender, strategy: "" }], free, random);
  return [john, carol, { name: t("tutorial", "You"), gender: humanGender, avatar: face ?? "" }, bob];
}

// The names a step's text takes in, and the score table's headings.
export function wordsOf(cast: Cast, headings: { bid: string; taken: string; points: string; run: string }): Words {
  return { seat0: cast[0].name, seat1: cast[1].name, seat3: cast[3].name, ...headings };
}
