import { expect, type Locator } from "@playwright/test";

interface Measured {
  what: string;
  // In the pixels the page shows, so a panel the table has scaled is read as it is seen.
  offset: number;
}

interface Measures {
  rows: number;
  numbers: Measured[];
  starts: Measured[];
}

async function measure(grid: Locator): Promise<Measures> {
  return grid.evaluate((grid) => {
    const gridBox = grid.getBoundingClientRect();
    // The grid has no padding or border, so its width before any transform is its computed width.
    const scale = gridBox.width / parseFloat(getComputedStyle(grid).width);
    const cells = Array.from(grid.children);
    const columns = grid.querySelectorAll(".th").length;
    // A heading is named by its column, a cell by its column and the name at the start of its row.
    const label = (cell: Element) => {
      const at = cells.indexOf(cell);
      const heading = cells[at % columns].textContent;
      return at < columns ? `${heading} heading` : `${heading} of ${cells[at - (at % columns)].querySelector(".name-text")!.textContent}`;
    };

    const numbers: Measured[] = [];
    for (const cell of grid.querySelectorAll<HTMLElement>(".th:not(.player), .cell.number:not(.sizer):not([hidden])")) {
      if (cell.textContent!.trim() === "") {
        continue;
      }
      const box = cell.getBoundingClientRect();
      const style = getComputedStyle(cell);
      const middle = (box.left + parseFloat(style.paddingLeft) * scale + box.right - parseFloat(style.paddingRight) * scale) / 2;
      const range = document.createRange();
      range.selectNodeContents(cell);
      const text = range.getBoundingClientRect();
      numbers.push({ what: label(cell), offset: (text.left + text.right) / 2 - middle });
    }

    // Where the words of a cell start: the turn marker on the row to move, and the name on the others.
    // A marker that is not shown has no boxes; the ghost after the name has them, and is hidden.
    const startOf = (cell: Element) => {
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(node);
        if (node.textContent!.trim() !== "" && range.getClientRects().length > 0 && getComputedStyle(node.parentElement!).visibility !== "hidden") {
          return range.getBoundingClientRect().left;
        }
      }
      throw new Error("a cell with no words showing");
    };

    const starts: Measured[] = [];
    for (const cell of grid.querySelectorAll(".th.player, .cell.player:not(.sizer):not([hidden])")) {
      const what = cell.classList.contains("th") ? "Player heading" : `name ${cell.querySelector(".name-text")!.textContent}`;
      starts.push({ what, offset: startOf(cell) - gridBox.left });
    }
    return { rows: starts.length - 1, numbers, starts };
  });
}

// The scoreboard grid has its number columns centred, headings and cells alike, and its
// heading Player and its names at the grid's left edge. Every one off by more than half a pixel is named.
export async function expectScoreboardAligned(grid: Locator): Promise<void> {
  const { rows, numbers, starts } = await measure(grid);

  // The bid, the tricks taken and the points are never empty; only the run can be.
  expect(rows).toBeGreaterThan(0);
  expect(numbers.length).toBeGreaterThanOrEqual(4 + 3 * rows);

  // Half a pixel, because the B and T columns are hardly wider than a digit: right-aligned, they are
  // less than a pixel from the middle.
  const off = [...numbers, ...starts].filter(({ offset }) => Math.abs(offset) > 0.5).map(({ what, offset }) => `${what}: ${offset.toFixed(1)}px`);
  expect(off).toEqual([]);
}
