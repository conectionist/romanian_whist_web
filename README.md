# Romanian Whist in the browser

The browser page for Romanian Whist: solo games against computer players, and online tables. Every
game is played on [the Romanian Whist server](https://github.com/conectionist/romanian_whist_server),
which is a submodule here, in `libs/romanian_whist_server`.

It is played at [online.ewhist.ro](https://online.ewhist.ro). The game's website, with the desktop
and terminal versions, is [ewhist.ro](https://ewhist.ro).

**Status:** the table, the sheets, the menus and the online lobby. It draws the table from what the
server sends, in the desktop client's look. The main menu opens on New Game, with the desktop's
fields, bounds and defaults, and on Play online, which makes a table or joins one by its code or its
link (`/t/` and the code), waits in a lobby, and plays it. The round, history, last trick, game over,
score race, rules, settings and pause sheets are the desktop's. The web app is in Romanian and English: it asks which
the first time, with the desktop's language dialog, and keeps the answer in the browser; the flag at
the top right of the main menu opens the dialog again. The foot of the main menu links to the source
of the server and of the page, and opens About. [`docs/page-plan.md`](docs/page-plan.md) is the plan
for it.

For a game the tests and a look at the page can start without the menu, `/?solo=4` starts a solo game
against the computer players. `&seed=42` fixes the deal, `&speed=0` to `4` sets how fast they move (2 is
the desktop's default, 4 is instant, and then their cards do not fly), `&forehead=all` makes every
one-card round a Forehead round, which the first deal then is, and `&wait=1` holds the table after
each round until you continue. `&lang=ro` or `&lang=en` runs the page in that language for the visit,
without asking and without keeping it.

## Deploy with Docker (recommended)

The page is an image for linux/amd64, `ghcr.io/conectionist/romanian_whist_web`: Caddy serving the
built page with automatic HTTPS, passing `/ws`, `/version` and `/health` on to a game server, and answering
a table's link, `/t/` and six capital letters or digits, with the page. Its tags are `latest` (the newest
`master`), a release such as `1.0.0` or `1.0`, and `sha-<commit>`.

**On the public internet.** The server limits what one address can do: connections, tables made in an
hour, failed joins, games at Instant speed and messages a second. It sends the page's security headers and caching rules itself.
When it is asked to stop, it stops giving out new games and lets the games someone is at end, for as long as
its `drain_ms` says (15 minutes by default); a person at one sees a banner that says until when, and can
close it with its X. The server's README has the settings and the restart, and what to monitor: `/health`
answers 200, and 503 while it drains.

- **With its server, in one stack:** the server's repository has the compose file that runs both
  images, with this image's Caddy getting the certificate. See "Deploy with Docker" in
  [its README](https://github.com/conectionist/romanian_whist_server/blob/master/README.md#deploy-with-docker-recommended).
- **Behind your own Caddy or nginx:** the server serves the page itself, from a volume that this
  image fills. See "Behind your own reverse proxy" in the same README.
- **Pointed at any server,** below.
- **Without Docker:** the server serves the built `dist/` as its document root, behind a proxy that
  holds TLS. See "Deploying without Docker" in
  [the server's README](https://github.com/conectionist/romanian_whist_server/blob/master/README.md#deploying-without-docker)
  and [§12.2 of its plan](https://github.com/conectionist/romanian_whist_server/blob/master/docs/server-plan.md#122-by-hand).

### The page alone, pointed at a server

[`deploy/docker-compose.yml`](deploy/docker-compose.yml) runs this image only. You need Docker with
Compose, a domain name that points at the machine with ports 80 and 443 open, and a game server the
container can reach:

```
mkdir whist-page && cd whist-page
curl -fsSLO https://raw.githubusercontent.com/conectionist/romanian_whist_web/master/deploy/docker-compose.yml
curl -fsSL -o .env https://raw.githubusercontent.com/conectionist/romanian_whist_web/master/deploy/.env.example
```

Edit `.env`: `WHIST_DOMAIN` is the domain name (`:80` serves plain HTTP at http://localhost, for a
trial), and `WHIST_SERVER_ADDRESS` is the server, as one of

- `host.docker.internal:8080`, for a server on this machine. On Linux the container reaches it
  over the Docker bridge, so the server must listen on the bridge's address, not on `127.0.0.1`
  alone: with a page that loads but a `502` on `/ws`, that is the cause. Get the address with
  `docker network inspect bridge --format '{{ (index .IPAM.Config 0).Gateway }}'`, usually
  `172.17.0.1`, and use it as `WHIST_LISTEN` in the server's own-proxy compose file
  (`172.17.0.1:8080`), in `-p 172.17.0.1:8080:8080` of `docker run`, or as the `"address"` of a
  server you built. Only this machine and its containers can reach that address. A server you
  built also needs the host's firewall to let Docker's networks reach port 8080, and to start
  after Docker, which creates the address. On Docker Desktop none of this applies: the host's
  `127.0.0.1` is reachable as it is;
- `server:8080`, or another `host:port`, for a server container on a Docker network. This file
  declares no network, so join the page to that one with a `docker-compose.override.yml` beside it
  (`docker network ls` lists them; the server's own-proxy compose file makes `whist_default`).
  Stop the page before you bring that server's compose project down, or the network stays:

  ```yaml
  services:
    web:
      networks: [whist]
  networks:
    whist:
      name: whist_default
      external: true
  ```

- `https://whist.example.org`, for a remote server behind its own TLS.

**The server must trust the page.** The page's Caddy tells the server the visitor's address in
`X-Forwarded-For`, and the server believes that only from the addresses in its `trusted_proxies`. From any
other it counts the address the request came from, so every visitor would count as one address for the limits
per address, and the first few would use them up. The server in the image trusts the private ranges, which is
enough for the stack. Elsewhere:

- A server built by hand, reached through `host.docker.internal`, sees the page at the bridge's address:
  add its range to the server's `trusted_proxies`, such as `"172.16.0.0/12"`.
- A remote server behind its own proxy: that proxy appends the page host's address to `X-Forwarded-For`, after
  the visitor's, as Caddy and nginx's `$proxy_add_x_forwarded_for` do. The server must trust the page host's
  address as well as its own proxy: with only the proxy trusted, the rightmost entry it does not trust is the
  page host, and every visitor counts as that one address. Caddy as the remote proxy must also trust the page
  host, so that it keeps the visitor's entry and does not replace the header (`trusted_proxies static <the page
  host's address>` under `servers` in its global options). nginx keeps it with no step of its own.

Then `docker compose pull && docker compose up -d`. Updating is the same two commands, and the
certificates stay in the `caddy_data` volume. The container has a read-only root and only the right
to bind ports 80 and 443. At `localhost`, which gets a certificate of Caddy's own, it logs that it
could not install Caddy's root certificate. That is harmless: the container's trust store is not
your browser's, which warns about this certificate either way.

The image reads two environment variables: `SITE_ADDRESS` (the default, `:80`, serves plain HTTP) and
`WHIST_SERVER_ADDRESS` (the default, `server:8080`, is the server service of the server's compose
file). Two more are optional, for analytics, below.

**Pairing.** The page and the server speak the same protocol only when their versions match. Each
image carries the version as the label `io.github.conectionist.whist.protocol`, and this one also
carries the server it was tested with, in `io.github.conectionist.whist.server-revision`:

```
docker image inspect --format '{{ index .Config.Labels "io.github.conectionist.whist.protocol" }}' IMAGE
```

Pin both tags in production, and pick two whose labels are equal. The label says nothing of the
computer players, which New Game describes: from 2.3.0 on, the web app describes the Reckoners of the
server from 1.3.0 on, which play differently from an older server's.

### Analytics (optional)

The web app can send its visits to a Rybbit of your own, which shows what your players use: systems,
screen sizes, where they came from. It is off unless you set both of these in `.env`, then run
`docker compose up -d`:

```
RYBBIT_SITE_ID=<the site's id in Rybbit>
RYBBIT_SCRIPT_URL=https://rybbit.example.org/api/script.js
```

Analytics needs the web app from 2.2.0 on, and behind your own proxy the server from 1.2.0 on. If
you already run the web app, setting them is not enough. Download `docker-compose.yml` again, which
passes them to the container. A pinned `WHIST_WEB_TAG` (behind your own proxy, `WHIST_SERVER_TAG`
too) has to be raised to such a version first. Then run
`docker compose pull && docker compose up -d`. The same holds for the server's stack.

- **Who answers.** The browser reads the two from `/analytics.json`, and the content-security-policy
  then allows Rybbit's origin, for the script and for what it sends. Where this image's Caddy is in
  front, with the compose file here or the server's stack, the Caddy answers, and the variables go to
  its container. Behind your own proxy, and without Docker, the server answers: see "Analytics" in
  [the server's README](https://github.com/conectionist/romanian_whist_server/blob/master/README.md#analytics-optional).
  A server that knows nothing of analytics serves the build's own file, which says off.
- **What is counted.** Page views, and the links followed to other sites. A table's address is counted
  as `/t/*`, since its code is an invitation, and no session is recorded. In Rybbit's dashboard, leave
  the site's other options off: session replay, feature flags, error, button, copy and form tracking,
  web vitals, "Track IP Address" and URL fragment tracking. About speaks of none of them, and feature
  flags would also keep an id in the browser and send a table's full address. Turn "User ID Salting"
  on: without it Rybbit gives a visitor the same ID on every visit, made from the IP address and
  browser, which About doesn't say. The cost is that people who come back on another day count as new.
- **A wrong value,** such as one without the other, an id with anything but letters, digits, `_` and
  `-`, or an address that is not an `https://…/script.js` with no query, leaves analytics off:
  `/analytics.json` is `"invalid"`, the policy is as it is without analytics, and the web app runs.
  `curl https://whist.example.org/analytics.json` shows which of the three it is.
- **A Rybbit that is down, slow, blocked or broken** costs the visitor nothing: nothing of it starts
  before the web app has loaded, and nothing waits for it. Most failures leave a warning in the
  browser's console; a host that hangs gives none until the browser gives up. The next load tries
  again. Once Rybbit's script runs, what it reports of its own is its own.

### Checking a deployment

`tools/smoke.mjs` checks a running page and plays the first moments of a solo game through it. It
needs Node 22 or later and no packages, but also the server's submodule, whose smoke test it uses.
It exits 0 on a pass and 1 otherwise:

```
node tools/smoke.mjs --url http://127.0.0.1:8000 --profile web --server-commit <commit>
```

`--profile` says what the address in front of the page is:

- `web`: this image's Caddy, which compresses, so it requires gzip.
- `proxy`: your own proxy with the server's examples, which forward everything and add nothing: gzip is
  only reported.
- `server`: the server serving the page itself, with no proxy. Gzip is only reported there too.

The server sends the content-security-policy, `nosniff`, the referrer policy and the caching rules
itself, so every profile checks them, on the page, the assets, the status pages, errors and `/ws`, with the
handshake and without, and that an error is not given a rule that keeps it. It reads `/analytics.json` and
expects the policy that goes with it, with Rybbit's origin while visits are counted. A wrong setting passes,
with `off: a setting is wrong` beside that check, so read it after you set one. The `web` and `server` profiles also
check that no answer sends a `Server` header, which the server and our Caddy leave out; a proxy of your own adds
one, so `proxy` does not. Every profile also checks the page, a table's link, the file
types, that `/health` says the server is up, that `/version` and `/health` are `no-store`, and the game
through `/ws`. `--server-commit` is the commit the server was built from, which `/version` and its welcome
report; `--web-commit` is the commit the page was built from, which must be in the page's script. Leave
either out to skip that check: an empty one is refused, since it would match any page. `--timeout` is the seconds to wait for the page, and again for the game
(10 by default). `node tools/smoke.mjs --copies` checks, with no server, that this image's Caddyfile and
the server's own header file send the same content-security-policy, apart from the Caddyfile's place for
Rybbit's origin; the unit tests check that too.

### The footer and About

The foot of the main menu reads "Source: server · page · About". The two links go to the server's
repository at the commit the server reports, in its welcome and at `/version`, and to this repository at the
commit the page was built from. The AGPL asks that everyone who uses a program over a network can get its
source, and this is how they do. Before the server has answered, and for a server that gives no commit, the
link is to the repository itself.

The page's commit is written into the built page. `npm run build` takes it from `WHIST_WEB_COMMIT`, else from
`git rev-parse HEAD` run in this folder, when the repository is this folder and not one that holds it, else
it has none. A tree with changes is marked, and About says the build has local changes. The image's build has no git history, so the commit is a build
argument: CI gives it the commit, and a local image build is given it as
`WHIST_WEB_COMMIT=$(node tools/buildCommit.mjs) docker compose build web`, which works the commit out by
the same rule, so a tree with changes is marked. A page built with none, or of a tree with changes,
links to the repository, and About says that its commit is unknown or that it has local changes.

About lists the licence (AGPL-3.0-or-later), both links, the versions and commits of the page and the
server, the protocol, and everything the page keeps in the browser, by name: your player token, your name
and portrait for online tables, the last New Game, the pace, the language, and two notes that last until
the tab is closed. There are no accounts and no cookies. While analytics is off, which is how it comes,
About says that no other site is asked for anything; while it is on, it says instead that visits are counted
with Rybbit, at which address, and what is counted.
"Forget this browser" asks first, then removes exactly those names from the browser's storage and loads the
page again; a game you are at can then no longer be returned to. "Report a problem" opens this repository's
issues.

## Getting the code

```
git clone --recurse-submodules https://github.com/conectionist/romanian_whist_web.git
```

The submodule is needed to run the page against a server, and by the unit tests, which read the
server's protocol fixtures. Cloned without `--recurse-submodules`? The unit tests need
`git submodule update --init libs/romanian_whist_server`; running the page against a server needs
`git submodule update --init --recursive`.

## Building the page

Node 22.12 or later:

```
npm ci
npm run build
```

## Running it

Build the server in the submodule first, as its README says. Its first build compiles Drogon too
and takes several minutes:

```
cd libs/romanian_whist_server
cmake --preset default
nice -n 19 cmake --build --preset default -j 2
```

Then, from this repository's root, after `npm run build`:

```
libs/romanian_whist_server/build/server/app/whist_server --config server.json
```

and open http://127.0.0.1:8080/, which shows the main menu, or http://127.0.0.1:8080/?solo=4 for a game
at once. `server.json` points the server at `dist/`, and lifts the limits per address on connections, tables,
failed joins and Instant games, since your tabs and tests are all one address.

**An online table on one machine.** Choose Play online, give a name, and Create a table: its lobby shows
the link, `/t/` and the table's code. Open that link in a private window, or another browser: a page
is one member by its token, kept in the browser, so a second tab of the same browser takes the table
from the first (the first is told so). Say who you are there and Join, fill any other seat with a
computer player from the host's lobby, and Start game.

While working on the page, `npm run dev` serves it on port 5173 and passes `/ws` through to the
server on port 8080, so an edit shows without a build.

## Running it with Docker

From a checkout with its submodules (`git submodule update --init --recursive`), the page's image and
the server's, built from this checkout:

```
docker compose build server
docker compose build web
docker compose up
```

Then open http://127.0.0.1:8000/?solo=4. Build one image at a time, the server's first: a bare
`docker compose build`, or `up --build`, builds both at once. The server's compiles Drogon too and
takes several minutes, and `JOBS`, the number of compile jobs, is 2 unless
`WHIST_JOBS` says otherwise, so that the machine stays usable. The server reports as its commit what
`WHIST_SERVER_COMMIT` holds, for example
`WHIST_SERVER_COMMIT=$(git -C libs/romanian_whist_server rev-parse --short HEAD)`, and the page names what
`WHIST_WEB_COMMIT` holds, for example `WHIST_WEB_COMMIT=$(node tools/buildCommit.mjs)`, which marks a tree
with changes as `-dirty` where `git rev-parse HEAD` would call it clean. The page's image alone is
`docker build --build-arg WHIST_WEB_COMMIT=$(node tools/buildCommit.mjs) -t romanian_whist_web .`.

## Tests

```
nice -n 19 npx vitest run --maxWorkers=2    # the unit tests
nice -n 19 npm run e2e -- --workers=1       # the page against the server, in Chromium
nice -n 19 npm run look -- --workers=1      # the look captures, below
```

The unit tests read the server's protocol fixtures, so they need the submodule. They test the pages'
decisions as pure functions: what a sheet shows, what a click sends, a lobby's seats, a New Game's
names and validation. One reads the source for every string the page translates, and fails on one with
no Romanian, a translation that loses a placeholder, or a count without its three forms. The
end-to-end tests start the server built in the submodule, or the one `WHIST_SERVER` names, and play
through the page: solo games, the sheets, New Game, the language dialog, a game in Romanian, the footer and
About, and online tables played by three browsers at once, each in a context of its own. They start with English chosen,
as a browser that has been through the dialog; the tests of the dialog start with nothing. One test starts a
server of its own on port 8091 with a drain of five seconds, stops it with a game in progress, and checks
the banner, the refusal of a new game, the game cut at the deadline and the exit with no failure. Three
more start one on port 8092 that asks whether you are still there after two seconds, and check the
question answered by its button and by a move, and left unanswered. Two more start one on port 8094, and kill
it or have it restart in the middle of the tutorial. The
server's limits per address are lifted in `tests/e2e/server.json`, since every test is one address. The tests of
analytics answer `/analytics.json` and the Rybbit at `rybbit.example.org` themselves, and no test reaches a real
one. The tests need Playwright's Chromium once: `npx playwright install chromium`.

With the stack above running, one more test loads the page under the image's content-security-policy
and starts a solo game, and fails on a violation, a script error, a failed request or an error answer:

```
WHIST_URL=http://127.0.0.1:8000 npx playwright test --config playwright.docker.config.ts
```

## Comparing the look with the desktop client's

The page must look like the desktop client, which decides every difference. Two things make that
checkable without a server:

- `npm run look` builds `look.html` into `dist-look/` (never shipped) and renders each look fixture
  at the desktop picture's own size, into `build/shots/web/<name>.png`. The server's, in
  `libs/romanian_whist_server/protocol/look/*.json`, are nine captures: `table-3-players` to
  `table-6-players`, `bidding`, `table-empty` and `hand-1-card`, `hand-4-cards` and `hand-8-cards`.
  The web app's own, in `tests/look/fixtures/*.json`, are its sheets over a table (the score race
  before its first round, near its end, over, and in its hardest case), the main menu and the
  language dialog. The desktop's tool builds those by hand, so `tools/sheet_fixtures.py` does too,
  from its numbers; run it again after changing one, and commit what it writes.
- `npm run compare` pairs each capture with the desktop's picture of the same name, which its
  screenshot tool writes (`WHIST_SHOTS_DIR=build/shots/web-reference ./build/tests/desktop_tests
  "[.screenshot]"` in the desktop's checkout). Put those pictures in `build/shots/desktop/`;
  without them it says so and writes nothing. It writes, into `build/shots/compare/`,
  `compare-<name>.png` (the page on the left, the desktop on the right), `diff-<name>.png`, a
  `compare-hand-*-closeup.png` for each hand, and prints each pair's mean absolute difference.
- The same captures are also taken in Romanian, into `build/shots/web-ro/`, for reading the
  translation. The desktop has no pictures of them, so `npm run compare` leaves them alone. The
  language dialog has no words, so it is taken once, and paired with the desktop's `language.png`.
- `python3 tools/measure_shots.py` says, for each sheet, how many pixels each of its parts sits from
  the desktop's. The spacings in `src/sheets/styles/sheet.css` are numbers taken that way, and the
  tool takes them again after a change of a face, a size or a sheet.

Everything under `build/`, `dist-look/` and `test-results/` is git-ignored.

## The pictures and the fonts

They are the desktop client's, imported once by `tools/import_assets.py` into `public/`, and the cards
into `src/assets/cards/`, with the desktop's commit written into `src/assets/manifest.json`:

```
pip install -r tools/requirements.txt
python3 tools/import_assets.py --desktop ../romanian_whist_desktop
```

The cards, the portraits and the table's textures become WebP, the fonts WOFF2 (each with its OFL
licence), and the catalogues are copied. The card back is `src/assets/cards/back.svg`, drawn by hand. The
tool prints the size of a first load against its budget of 2 MiB.

The cards are built into `/assets`, each under a name that holds its content's hash, so a browser keeps
them for good and never asks the server about one it has. The page fetches the whole deck as soon as
you are at a table, ahead of the deals. A card or a portrait whose request fails is asked for again, and
one whose request stalls is given up after twenty seconds and asked for again. The table's textures and
the fonts are not asked for again.

## Keyboard, screen readers and touch

- **Keys.** At the table, `0` to `8` bid while the strip asks (the struck-out bid's digit is ignored),
  and `1` to `8` play that card of the hand, counted from the left, if a click on it would. Only bare
  digits, the keypad's too, and never a held key. Left and Right pick a card that can be played, or a
  bid, and Enter takes the pick; it is raised as the cursor raises a card. Space lets a held round
  go, and with Enter presses OK on the Forehead notice while the keyboard is on nothing, Esc raises
  the pause menu or closes a sheet, and Alt+N, Alt+S, Alt+R and Alt+X are New Game, Settings, Rules
  and Exit. No key acts while a sheet holds the table, nor while the language dialog is
  over the page, nor in a text field. Tab reaches every control, the hand being one stop, and the
  focus is always drawn. The tabs at the table's edges fold the scores and hide the trick panel, by a click,
  Enter or Space; a mouse press on one leaves the keyboard where it was, on the table. Once used, a tab's
  choice stands through every change of window and every game, for as long as the web app stays open. Until
  then, on a laid out table (below), its panel is open where it has room and closed where it has not, and while
  the window is dragged it may close but not open.
- **Screen readers.** Every picture of a card has a name ("Queen of spades", "Ana: Queen of hearts" for
  a face in a rack), and a card of the hand says on your turn whether it is playable, and is a pressed
  button while it is the pick, as a bid is; each name panel has a name too ("Ana, Taken/Bid: 1/2, to
  move"). A polite live region says each round begun, with its trump (and, in a Forehead round you play in, that you
  see everyone's card but your own, and that OK must be pressed to bid), the question put to you, and each
  bid, card ("Ana played the queen of hearts"), trick taken, round scored and the game's end, in the
  page's language, and nothing else. In Romanian a card is a rank in a word, "de" and its suit:
  "Ana a pus damă de inimă roșie", "Atu: Zece de inimă neagră".
- **Touch.** A tap on a card plays it, as a click does, and a tap on a bid bids; a touch away from the
  cards puts down what the keys picked. For 0.4 seconds after you play a card or press a button, the hand
  takes no tap or click, so that the second tap of a quick pair plays nothing. A touch screen gets no
  double-tap zoom, no callout and no selection. Where the pointer is coarse the bid strip and
  the hand are drawn larger on a small window, so that a bid is 44 pixels from the next and a card of the
  fan 32, and the panels are drawn no smaller than half, with a tab or a corner button made up to 44 pixels
  by invisible padding; the look is the mouse's everywhere else. A laid out table (below) has the same 44
  pixels between bids, and sizes everything else for itself.
  Where the strip, so enlarged, does not fit between the trump's tray and your hand, it drops its question
  and keeps its bids, and the question is still its name for a screen reader; where the bids do not fit
  either, as on a phone held upright, they stand below the table. Nine bids take
  nearly a phone's whole width, so there they are drawn a little smaller and closer together than 44.
- **Small windows.** A window that is not upright and is less than 950 wide or less than 600 high gets the
  phone's table, by a finger or a mouse, unless a mouse has it laid out (see "Laid out tables", below).
  It is drawn for 640 by 360 or more and scaled whole, down to 0.6 of that,
  with a flat name plate and a rack for each other player, the trump's tray in the middle, the bids in one row
  over your hand, three icon buttons at the top left in place of the menu bar and a round chip at the top right
  that opens the scores. The trick's details and the scores are in panels at the foot, at each side of your hand,
  as much of them as covers nothing. The scores give up the run first, then the points, and then the whole panel,
  and the trick's details their last line and then the whole panel. A tab with a double arrow over each panel
  shows and hides it, and the choice is kept. A second tab, with a single arrow, is over the scores where a column
  is left out: it shows them all, over whatever is beside them, until it is pressed again. Where the table is
  drawn smaller than designed, a control beside the three buttons offers Full screen, or, on a touch screen whose
  browser has none, "Bigger table", which says how to add the web app to the home screen. A window of 950 by 600 or
  more that is not upright has the compact table where it fits, and the phone's where it does not. Below
  0.6 of 640 by 360 the web app asks for more room. A phone held upright is told to turn it by a hint over
  the table, which stays while its bids are up. The menu bar's shortcuts, Alt and N, S, R and X, and Esc
  work as on the desktop.
- **Laid out tables.** In a window of 1366 by 686 or more, the menu bar included, the table is laid out as the
  desktop lays it out, by a port of its solver (`src/table/geometry/layout.ts`). Each piece has a size of its
  own between a least and a most: the panels' text 15 to 24 pixels, the names beside the table 22 to 34, the
  bid question 22 to 36, your cards 115 to 300 tall. As room runs out the table gives way first; then your
  panel and the top player's turn slim, the corner buttons become icons with a tooltip, and an edge panel
  with no room closes to its tab. No panel covers another, unless you open such a one with its tab.
  Under a mouse the table is laid out in a window just under that size too, down to 0.85 of it both ways, 1162 by
  584. Where the desktop's rules fit nothing there, the solver takes a last form: every text at its least size,
  your cards 115 tall and allowed to run past the window's foot, and your panel lying over them, under their ranks
  and suits, so that a click on it plays the card under it. At least half of each of your cards stays in view: your slim
  panel is lowered where there is room for that, and where there is not it becomes one row, the portrait, the name and the
  taken and bid on a line at the window's foot, 259 by 46 units drawn at the least size of a name. The seconds of your turn's
  end stand in that row, between the name and the pill, and a bid said out loud stands on its foot. A watched game has
  no hand and never has the row. If the bid strip then has no room for its question it
  drops it. Such a window offers Full screen in the menu bar, left of Exit, while the browser has it and the web
  app is not in it. A smaller window has the compact table, below, or the phone's, above, and an upright one may have
  the table drawn whole at one scale.
  The unit tests compare the port with the desktop's own answers, in `tests/unit/fixtures/desktopLayouts.json`,
  which `tools/desktop_layouts.cpp` makes: its first lines say how to build and run it. The last form is compared
  with the same rules written apart in `tools/last_form.py`, whose answers are in `tests/unit/fixtures/lastForm.json`,
  with a column for whether your card is the row.
- **Compact table.** Tablets and narrow windows: a window of at least 950 by 600 that is not upright and is too small
  for the table above, under a mouse or a finger. The same solver lays it out, with every player's card slim, the text
  at its least sizes and no menu bar. In the room that is left, and at no cost to the table, the side players' cards
  grow, up to names of 28 pixels, and your card moves down, until it is clear of your hand, or becomes the last form's row
  where it would still hide more than half of any of your cards. Three 48 pixel buttons at
  the top left, for pause or the menu, Round history and Last trick, stand in for the bar, and the main menu has
  Settings and Rules at its foot, with Full screen under a finger. The round panel is on one line from 1150 wide, and
  on two below. A closed edge panel is only its tab at the window's edge. A panel opens by itself where it covers
  nothing and leaves the table at least 0.8 of its width; opened from its tab it may lie over the table, and a tap on
  the tab or the panel closes it. An upright window more than 700 wide has the compact table only where it fits with
  the bid strip's question, which depends on the number of players. Where it does not, the table is drawn whole, with
  your card under your hand where there is the room, and a tablet is told to turn sideways, in a hint that can be put
  away until the tab is closed. `tools/last_form.py` has these rules too, with their answers in
  `tests/unit/fixtures/compactForm.json`.
- **Forehead rounds.** A Forehead round you play in opens with a notice on the felt, as on the desktop: a title,
  a sentence and OK. Nothing is asked and no bid is shown until OK, Enter or Space is pressed (a press in the first
  0.4 seconds does nothing); the bids made meanwhile then appear one after another, at the pace they were made and at
  most a second apart. With a turn timer the notice closes by itself when half of the time to bid is gone. After a
  lost connection it comes back only while nobody has bid or if it was up, and never for a round it was closed for.
  A reload forgets that it was closed, so it comes back then if nobody has bid. A watched game has none. With a mouse, pointing at a player, or at their card on the table,
  shows that card larger over their picture. A finger always sees it larger, and the phone's table holds the cards up
  already. Under a finger and on the phone's table the notice says only "You see everyone's card but your own.", and
  its OK is 44 pixels each way. On the phone's table it stands where it covers no plate, card or button.

## The tutorial

A Tutorial button on the main menu, between New Game and Play online, starts a lesson: one round of
the table's own game, with a coach that dims all but what a step is about, rings the one thing it asks for in gold
and says it in a bubble. Its 45 steps end with Next or with the one press they ask for, and nothing is timed. It is
offered on every main menu and played on whatever table the window draws: the laid table, the compact one, the phone's,
and the whole table in a window held upright, where the hint to turn the device sideways stays lit and usable. The
words follow the table: a touch screen says tap, and where there is no menu bar the steps name the buttons at the top
left.
A bubble that covers more than a twentieth of any one place its step lights, as it does on the smaller phones, has a
button in its corner that folds it to a small tab, which stands where nothing lit is and opens it again; what the step
asks for can be pressed while it is folded, and each new step starts open.

The server has no part in it. `src/tutorial/` plays the server's part from the script that the desktop's lesson
has: the cards, the computer players' answers and the messages, which pass the same decoder as the server's.
What is pressed is checked twice, by a guard over the window and by the lesson's own table: a wrong card, a bid
that is not asked for, the menus, Esc and the shortcuts do nothing, and Leave tutorial, in the bubble, is always
there. The other players' cards lie face up beside their names, which no other game shows. The words are the
desktop's, in the `tutorial` context. A screen reader is told each step, and what is dimmed is out of its reach.

`look.html` plays it for pictures: `look.html?lesson=12&lang=ro` shows step 12. `tests/look/tutorial.spec.ts` plays
it through at 1920 by 1080, 1366 by 686 and 1162 by 584, in both languages, and checks each step;
`tests/look/tutorialTables.spec.ts` does the same on the compact, the phone's and the upright tables, and checks the main
menu in each window; `tests/e2e/tutorial.spec.ts` plays it by the mouse and by the keyboard alone, and
`tests/e2e/tutorialTables.spec.ts` plays it by taps on the phone's and the compact table, turns the window and presses Full
screen and Bigger table in the middle of it, folds the bubble by taps and by the keyboard, and checks the phone's scores.

## The Romanian

The desktop's translation is imported by `tools/import_ts.py` into `src/i18n/ro.desktop.json`, with
the desktop's commit written into it. It needs only Python:

```
python3 tools/import_ts.py --desktop ../romanian_whist_desktop
```

The strings the desktop has no entry for are in `src/i18n/ro.page.json`, written by hand, so that
importing again never overwrites them. English has no catalogue: the source text is English, as in Qt,
and `t()` shows it where a catalogue has no entry. A count is chosen among a translation's three forms
by Qt's rule for Romanian. The language is fixed once, before the page makes any text.

## Licence

AGPL-3.0-or-later, as the server and the engine are.
