#!/usr/bin/env node
// Balance runs: every page x difficulty x strategy x seed, played by the bot.
//
//   node tests/balance.js [--profile full] [--maps all|comic,board] [--diffs normal]
//                         [--strats all|best|classic,splash] [--hero sparkle|none]
//                         [--seeds 10] [--workers 4] [--save name]
//
// --strats best uses the strategies tests/search.js found (results/best-<profile>.json)
// together with the fixed ones.
//
// Prints a table and, with --save, writes tests/results/<name>.json and .md.
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const { runJobs } = require("./lib/pool");
const { stratsFor } = require("./strategies");

const MAPS = ["notebook", "crossword", "chalkboard", "artpad", "picnic", "rainy", "comic", "board", "blueprint"];
const NIGHTMARE = ["toolbox", "inkflood", "detention"];
const DIFFS = ["easy", "normal", "hard", "master"];

function args() {
  const a = { profile: "full", maps: "all", diffs: "normal", strats: "all", hero: "sparkle", seeds: 10, workers: 4, save: "" };
  const v = process.argv.slice(2);
  for (let i = 0; i < v.length; i += 2) a[v[i].replace(/^--/, "")] = v[i + 1];
  a.maps = a.maps === "all" ? MAPS : a.maps === "nightmare" ? NIGHTMARE : a.maps.split(",");
  a.diffs = a.diffs === "all" ? DIFFS : a.diffs.split(",");
  a.best = a.strats === "best";
  a.strats = a.strats === "all" || a.best ? [] : a.strats.split(",");
  a.seeds = +a.seeds; a.workers = +a.workers;
  return a;
}

async function main() {
  const A = args();
  const fixed = stratsFor(A.profile, A.strats);
  const bestFile = path.join(__dirname, "results", `best-${A.profile}.json`);
  const best = A.best && fs.existsSync(bestFile) ? JSON.parse(fs.readFileSync(bestFile, "utf8")) : {};
  const hero = A.hero === "none" ? null : A.hero;
  const jobs = [];
  for (const map of A.maps) for (const diff of A.diffs) {
    const strats = { ...fixed };
    const found = best[`${map}/${diff}`] || best[`${map}/normal`] || [];
    found.forEach((s, i) => { strats[`found${i + 1}`] = s; });
    for (const sn of Object.keys(strats))
      for (let seed = 1; seed <= A.seeds; seed++) jobs.push({ map, diff, sn, seed, strat: { ...strats[sn], hero } });
  }

  const t0 = Date.now();
  const browser = await chromium.launch();
  const { results, pageErrors } = await runJobs(browser, A.profile, jobs, A.workers, (d, n) => {
    if (d % 20 === 0 || d === n) process.stderr.write(`\r${d}/${n} runs`);
  });
  await browser.close();
  process.stderr.write(`\n${((Date.now() - t0) / 1000).toFixed(0)} s\n`);
  for (const r of results) delete r.strat;

  const summary = summarize(results, A);
  const md = toMarkdown(summary, A);
  console.log(md);
  const errs = results.filter((r) => r.error);
  if (errs.length) console.log("RUN ERRORS:", JSON.stringify(errs.slice(0, 5)));
  if (pageErrors.length) console.log("PAGE ERRORS:", pageErrors.slice(0, 5).join(" | "));
  if (A.save) {
    const dir = path.join(__dirname, "results");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, A.save + ".json"), JSON.stringify({ args: A, summary, results }, null, 1));
    fs.writeFileSync(path.join(dir, A.save + ".md"), md + "\n");
  }
}

function summarize(results, A) {
  const out = [];
  for (const map of A.maps) for (const diff of A.diffs) {
    const rs = results.filter((r) => r.map === map && r.diff === diff && !r.error);
    if (!rs.length) continue;
    const byStrat = {};
    for (const r of rs) (byStrat[r.sn] = byStrat[r.sn] || []).push(r);
    const rate = (a) => a.filter((r) => r.won).length / a.length;
    const strat = Object.entries(byStrat).map(([sn, a]) => ({ sn, win: rate(a), wave: avg(a.map((r) => r.wave)) }));
    strat.sort((a, b) => b.win - a.win || b.wave - a.wave);
    const losses = rs.filter((r) => !r.won).map((r) => r.lossWave);
    const hist = {};
    for (const w of losses) hist[w] = (hist[w] || 0) + 1;
    const top = Object.entries(hist).sort((a, b) => b[1] - a[1])[0];
    const wins = rs.filter((r) => r.won);
    out.push({
      map, diff, runs: rs.length,
      best: strat[0].sn, bestWin: strat[0].win, avgWin: rate(rs),
      avgWave: avg(rs.map((r) => r.wave)),
      livesLeft: wins.length ? avg(wins.map((r) => r.lives)) : null,
      lossPeak: top ? { wave: +top[0], share: top[1] / losses.length } : null,
      strat,
    });
  }
  return out;
}

const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const pct = (v) => (v * 100).toFixed(0) + " %";

function toMarkdown(S, A) {
  const head = `Profile ${A.profile}, hero ${A.hero}, ${A.seeds} seeds per strategy\n\n` +
    "| Page | Difficulty | Best strategy | Best win | All strategies win | Avg wave | Lives left (wins) | Most losses at |\n" +
    "| --- | --- | --- | --- | --- | --- | --- | --- |\n";
  return head + S.map((s) => `| ${s.map} | ${s.diff} | ${s.best} | ${pct(s.bestWin)} | ${pct(s.avgWin)} | ${s.avgWave.toFixed(1)} | ${s.livesLeft == null ? "-" : s.livesLeft.toFixed(1)} | ${s.lossPeak ? `wave ${s.lossPeak.wave} (${pct(s.lossPeak.share)})` : "-"} |`).join("\n");
}

main().catch((e) => { console.error(e); process.exit(1); });
