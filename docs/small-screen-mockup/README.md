# Small-screen mock-up

A mock-up of the table in windows smaller than the desktop client allows: narrow browser windows,
tablets, and phones held sideways. The design it shows, and what was decided about it, is in
[issue #49](https://github.com/conectionist/romanian_whist_web/issues/49).

Open `index.html` in a browser, from a checkout of this repository: it takes the cards, the
portraits and the fonts from the repository by relative paths, and needs no connection. To see it
on a phone or a tablet, serve the repository's root over the local network and open
`docs/small-screen-mockup/index.html?fit` there.

It is one page that draws the table for the size of its window, with made-up players and cards.
Nothing in it is the page's code, and nothing can be played.

## The controls

The bar at the top:

- **Window:** the size to draw. "This window" follows the browser window as it is resized; the
  others are fixed sizes, shrunk to fit if the window is smaller.
- **Players:** two to six.
- **Moment:** your bid, or your card to play.
- **Device:** whether the main pointer is a mouse or a finger. "This one" asks the browser.
- **Just under the line:** the two ways the table can go on below the desktop's least window. The
  decided one is "Text keeps its size".

To the right of them the bar says which step the window is in and which forms it takes.
Double-clicking the bar hides it and draws for the window's real size. The buttons at the bottom
right then switch the moment and bring the bar back.

The edge tabs can be pressed, and so can the phone's round chip: they open and close the trick
panel and the scores. The Full screen button works where the browser has full screen. An iPhone's
has none, and there the button is not shown; nor is it shown once the page is in full screen.

The same choices can be given in the address: `size` (`fit` or `1024x690`), `players`, `phase`
(`bid` or `play`), `device` (`auto`, `mouse` or `touch`), `under` (`text` or `scale`), `open` (both
edge panels open), `fit` (no bar) and `noui` (no bar and no buttons). `trump=chip` shows the
phone's trump in the round chip, which was decided against.

## The steps

The window's size is compared with the desktop's least window, 1366 × 686: its 1366 × 640
viewport and its menu bar.

| Step | When | What it is |
|---|---|---|
| Desktop | at least that size | The desktop's table. |
| Just under | down to 0.85 of it, under a mouse | The desktop's table with its text at its least sizes, and a Full screen button. |
| Compact | smaller, or under a finger, and at least 540 high | Slim cards for every player, icon buttons, the menu as a button, the round on one line. |
| Phone | under 540 high | Name plates, no racks, the bids in one row, the hand's tops. Drawn for a height of 360 and scaled whole. |

The numbers 0.85, 540 and 360 are the mock-up's, chosen by eye.

## What is not exact

- The desktop step is drawn from the desktop's layout constants and screenshots, not by its
  layout code. The players are at the desktop's seat spots.
- The lead mark is not drawn.
- An edge panel closes when it would cover a player's card or your hand. The desktop's layout has
  an order for that (both open, the scores only, the trick panel only, neither), which the mock-up
  does not follow.
- The players' cards are moved off each other, off the corner panels and off the bid strip by a
  simple rule of the mock-up's own, not by the desktop's layout.
- It was looked at in Chromium only.
- The sheets, the menu, New Game and the end of a round are not in it.

## The pictures

`shots/` holds pictures of it at a laptop's, a tablet's and a phone's sizes, for the issue.
