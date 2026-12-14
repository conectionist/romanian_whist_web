# CLAUDE.md

## Call it the web app

This repository is the web app, or web application. Call it that in everything you write: replies,
comments, commits, PRs, issues and docs. Never "the page" or "the browser page", although older text
here and in the server does. Names that already use it, such as `docs/page-plan.md`, keep their
spelling when you cite them. "Page" still means a browser's document, as in "reload the page".

## Never freeze the owner's computer

The owner uses this machine while you work. A command that takes every core makes it unusable,
and that is worse than any wait. **Slower is always acceptable; a frozen desktop never is.**

- **The web app's tests:** `nice -n 19 npx vitest run --maxWorkers=2` and
  `nice -n 19 npm run e2e -- --workers=1`. The end-to-end tests start
  `libs/romanian_whist_server/build/server/app/whist_server`, or the server `WHIST_SERVER` names,
  so build the submodule's `default` preset first.
- **The server's build** follows the server's own `CLAUDE.md`, in `libs/romanian_whist_server`:
  never a bare `-j`, always `nice -n 19 cmake --build --preset <p> -j 2`. Its first build compiles
  Drogon too and takes several minutes: run it in the background.
- **One heavy command at a time.** Never a server build and the web app's tests at once.
- **Docker builds:** `docker build --build-arg JOBS=2 …`, or `docker compose build server`, then
  `docker compose build web`, then `docker compose up`. Never a bare `docker compose build` or
  `up --build`, which build both images at once. One image build at a time, in the background.
- **Sanitizer builds of the server, its chaos test and its load test** only when the owner asks,
  one run per command. Don't loop them.
- **Long jobs go in the background** (`run_in_background`), still under `nice`, so the owner can
  keep working and can stop them.

## Comments

- A comment says why the code is the way it is, when the code cannot say it. One to three lines.
- Never mention phases, plan sections, PR numbers, review findings, dates or who decided something.
  That is history, and history goes in the commit message.
- Never describe code that was removed or what the code used to do.
- No capitals for emphasis. Keep the warnings that prevent a crash, a deadlock or a hang, and make
  them short.
- Say a reason once, next to the code it explains. Don't send the reader to another function.

This applies to every comment you write or change. Existing comments that break it are cleaned up
in PRs of their own, one area at a time, not mixed into unrelated changes.

## Branch workflow

Work goes on a branch off `master` and is PR'd against `master`, as in the server. When running
`/code-review` on a branch, diff against `master`, or pass the PR number so GitHub's base branch
is used. This repository's phases are in `docs/page-plan.md`. The review procedure is in section
13 of the server's `docs/server-plan.md`. The submodule holds the copy this web app is built
against, `libs/romanian_whist_server/docs/server-plan.md`.

## Changing a PR: never `gh pr edit`

`gh pr edit` fails on the owner's repositories, with "GraphQL: Projects (classic) is being
deprecated …", and changes nothing. Don't try it first. Change a PR's description or title through
the REST API from the start, with the body written to a file:

```
gh api -X PATCH repos/conectionist/romanian_whist_web/pulls/<N> -F body=@<file>
gh api -X PATCH repos/conectionist/romanian_whist_web/pulls/<N> -f title='<title>'
```

`gh pr view` and `gh pr create` work as usual.
