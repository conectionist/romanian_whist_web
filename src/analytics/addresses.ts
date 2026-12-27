// Which addresses are counted, and what Rybbit is told of them.
import { tableCodeFrom } from "../lobby/address";

// Any other address may be a mistyped table link, which still holds the table's code.
export function isCounted(pathname: string): boolean {
  return pathname === "/" || pathname === "/index.html" || tableCodeFrom(pathname) !== null;
}

// Rybbit reports a path as the first mask that matches it. A table's code is an invitation, so every table is one
// address. Back or a typed fragment can reach a mistyped link once the script is in, and the last mask hides those.
export const MASKS = ["/", "/index.html", "/t/*", "/**"];
