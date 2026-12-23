# BedScore

Bedside clinical scores in a light web app. No login, no tracking, works offline.

**A personal tool, still in progress.** It is not a medical device and not for others' clinical use yet. A calculator that shows "Not approved yet" must not be used for patients.

## Run it

There is nothing to build. `npm start`, then open http://localhost:8080.

## How it fits together

- `calculators/*.json` holds each calculator as data: inputs, points, cut-offs, formulas, risk, actions and sources. Under "What to do", `action` and `also` always show, and `more` is folded. Anything unsafe to miss goes in the first two.
- `engine.js` does the maths. `app.js` draws the screens. `store.js` keeps notes and favourites on the device.
- `sw.js` makes it work offline. It opens from the saved copy at once and fetches a fresh one in the background, so a correction shows from the next opening.
- `CONTEXT.md` defines the words we use, and `docs/decisions.md` records why it works this way.

## Add or change a calculator

1. Write or edit its file in `calculators/`, with `"approved": null`. Add a new id to `calculators/index.json`.
2. Have someone who hasn't seen that file add the same calculator to `verify/rebuild.py` or `verify/rebuild_cardio.py` from the sources alone, then add its cases to `verify/dump.mjs` and `verify/compare.py`.
3. Run `npm test` and `python3 verify/compare.py`. Any difference blocks release.
4. Have a third person or agent, who built neither, audit every number and line of advice against the sources.
5. The owner checks it against the sources and sets `"approved"` and `"checked"` to that date.

Any later change to a published calculator goes through the same steps.
