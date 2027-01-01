# Agent instructions

For AI coding assistants (Claude Code, GitHub Copilot, Codex, Cursor and others) working in this repository.
People should start with [CONTRIBUTING.md](CONTRIBUTING.md).

## What this is

A Home Assistant dashboard card (Lit and TypeScript, bundled by Rollup, distributed through HACS) that shows
the height of a manure pit, now and over time, from one distance sensor above it. It leaves out the sensor's
error values, in its current state, in the recorder's history and in the long-term statistics.

## Before you finish

```bash
corepack enable && yarn install   # once
yarn build                        # lint, translations, type check, tests, then dist/fosse-pit-card.js
```

`yarn build` must pass; CI runs the same, plus HACS validation. For a visible change, look at it with
`yarn start` (`http://localhost:5050/?dark&lang=fr&width=320`) in light and dark, and at 320 px.

## Conventions

* **English first.** Every document is bilingual, English section first; a change users see goes in both.
* `src/localize/languages/en.json` is the reference: `yarn lint` checks that `fr.json` has the same keys and
  `{placeholders}`, and the card falls back to English. Add every string to both files.
* `src/pit.ts`, `src/history.ts` and `src/ticks.ts` stay free of Lit and Home Assistant. The pit is in metres
  and cubic metres; the history stays in the sensor's unit until it is filtered, because the error values are
  in that unit. Test every change to them.
* A reading is valid or ignored (`accepts` in `src/history.ts`), never corrected. Current state, history and
  statistics all go through it. The graph shows the time-weighted mean of the valid readings in each slice.
* A manure height that isn't current must never look current: it is greyed, with the reason beside it.
* Nothing from Home Assistant is inserted as HTML: no `unsafeHTML` or `innerHTML`; let Lit escape the text.
* `dist/` is never committed; the release workflow builds `fosse-pit-card.js` from the tag and attaches it.
* A release bumps `package.json` and `CARD_VERSION` in `src/const.ts` in a commit titled
  `[Card] Version X.Y.Z`, then pushes a tag `vX.Y.Z`. The release workflow creates a draft release with
  `fosse-pit-card.js` attached; publish it once its notes (English, then French) are written. Don't create the
  release by hand: HACS could see it before the file is attached.

## Commits and publishing

* Commit titles read `[Topic] What changed`, one topic per commit. Topics in use: `[Card]`, `[Tests]`, `[Tooling]`, `[Docs]`.
* **Never commit, push, tag, publish a release, or open an issue or pull request unless asked.** Approval for
  one of these is not approval for the next.
* `main` is protected against force-pushes and deletion: never rewrite history that is already pushed.
* Never post comments on issues or pull requests on the user's behalf without their review.

## AI policy

This project follows its [AI policy](AI_POLICY.md): a person reviews and understands every change, no
autonomous contributions, and nothing is posted on someone's behalf without their review.
