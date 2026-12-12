# Balance tests

Tools to measure the game's balance. They never change `index.html`: each run
builds a test copy in `tests/.out/` (ignored by git) with a seeded random
source and a small test hook, and plays it in headless Chromium at full speed.

Needs Node and Playwright (`npm i -g playwright` or any Playwright install
with Chromium).

## Tools

| Command | What it does |
| --- | --- |
| `node tests/balance.js` | Bot plays every page x difficulty x strategy x seed, prints win rates, average wave, lives left and where most runs are lost |
| `node tests/search.js` | Searches strong strategies per page and difficulty (random start, then small changes to the best) and stores the top 3 in `results/best-<profile>.json` |
| `node tests/sticker-bench.js` | Damage per second and per 100 glitter for every sticker and upgrade mix, against a steady stream of crayons |

Common options: `--profile fresh|full|maxed`, `--maps all|comic,board`,
`--diffs easy,normal,hard,master`, `--seeds 10`, `--workers 4`, `--save name`
(writes `results/<name>.json` and `.md`). `balance.js --strats best` adds the
strategies found by `search.js`; `--hero none` plays without a hero.

## Profiles

| Profile | Stickers | Upgrade tiers | Research |
| --- | --- | --- | --- |
| fresh | start stickers only | up to 2 | none |
| full | all | all | none |
| maxed | all | all | all levels |

## The bot

`lib/bot.js` places stickers at the spots that see the most road, places the
hero first and uses hero powers when four or more doodles are on the page.
A strategy sets the build order, the upgrade paths per sticker, how eagerly it
upgrades instead of placing (`upgBias`) and the most stickers (`cap`).
It plays worse than a skilled person (no clever placement, no rerolls, no
item use), so its numbers show differences between pages and difficulties,
not exact win rates of people.
