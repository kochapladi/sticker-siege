#!/usr/bin/env node
// Strategy search: finds strong strategies per page and difficulty, so the
// balance runs measure a good player and not only the fixed strategies.
//
//   node tests/search.js [--profile full] [--maps all] [--diffs normal] [--hero sparkle|none]
//                        [--pop 24] [--gens 4] [--keep 6] [--seeds 2] [--workers 4]
//                        [--ban magnet,inkpen] [--must magnet] [--out name]
//
// --ban leaves stickers out (to check that a page really needs them);
// --must puts stickers into every plan (to check a page can be won with them);
// --out writes to results/<name>.json instead of best-<profile>.json.
//
// Random strategies first, then the best ones are changed a little, again and again.
// The best 3 per page and difficulty go to tests/results/best-<profile>.json,
// which tests/balance.js uses with --strats best.
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const { runJobs } = require("./lib/pool");

const MAPS = ["notebook", "crossword", "chalkboard", "artpad", "picnic", "rainy", "comic", "board", "blueprint"];
const NIGHTMARE = ["toolbox", "inkflood", "detention"];
const ALL = ["star", "rainbow", "snow", "rocket", "zap", "sun", "heart", "jar", "cactus", "bubble", "duck", "boat", "hourglass", "magnet", "inkpen", "mirror", "patch", "clover"];
const START = ["star", "rainbow", "snow", "rocket"];
const ATTACK = ["star", "rocket", "zap", "sun", "cactus", "boat", "magnet", "rainbow"];
const PAIRS = [[0, 1], [0, 2], [1, 0], [1, 2], [2, 0], [2, 1]];
const BIAS = [2, 3, 4, 6, 1e9];
const CAPS = [8, 10, 12];

function args() {
  const a = { profile: "full", maps: "all", diffs: "normal", hero: "sparkle", pop: 24, gens: 4, keep: 6, seeds: 2, workers: 4, ban: "", must: "", out: "" };
  const v = process.argv.slice(2);
  for (let i = 0; i < v.length; i += 2) a[v[i].replace(/^--/, "")] = v[i + 1];
  a.maps = a.maps === "all" ? MAPS : a.maps === "nightmare" ? NIGHTMARE : a.maps.split(",");
  a.ban = a.ban ? a.ban.split(",") : [];
  a.must = a.must ? a.must.split(",") : [];
  a.diffs = a.diffs.split(",");
  for (const k of ["pop", "gens", "keep", "seeds", "workers"]) a[k] = +a[k];
  return a;
}

// Small seeded random source, so a search can be repeated.
let rs = 12345;
const rnd = () => { rs = (rs * 1103515245 + 12345) & 0x7fffffff; return rs / 0x80000000; };
const pick = (a) => a[Math.floor(rnd() * a.length)];

// Puts the must-have stickers into a plan: each one early, the first one twice.
function withMust(s, must) {
  must.forEach((t, i) => {
    if (s.plan.slice(0, 4).includes(t)) return;
    s.plan[1 + (i % 3)] = t;
    if (i === 0 && !s.plan.slice(4).includes(t)) s.plan[5] = t;
  });
  for (const t of s.plan) if (!s.paths[t]) s.paths[t] = pick(PAIRS);
  return s;
}

function randomStrat(pool, hero) {
  const atk = ATTACK.filter((t) => pool.includes(t));
  if (!atk.length) atk.push(...pool);
  const plan = [pick(atk), pick(atk)];
  while (plan.length < 8) plan.push(pick(pool));
  const paths = {};
  for (const t of new Set(plan)) paths[t] = pick(PAIRS);
  return { plan, paths, upgBias: pick(BIAS), cap: pick(CAPS), hero };
}

function mutate(s, pool) {
  const c = JSON.parse(JSON.stringify(s));
  const k = Math.floor(rnd() * 4);
  if (k === 0) { const i = Math.floor(rnd() * c.plan.length); c.plan[i] = pick(pool); }
  else if (k === 1) { const t = pick(c.plan); c.paths[t] = pick(PAIRS); }
  else if (k === 2) c.upgBias = pick(BIAS);
  else c.cap = pick(CAPS);
  for (const t of c.plan) if (!c.paths[t]) c.paths[t] = pick(PAIRS);
  return c;
}

// Score: a win counts most, then lives kept; a loss counts by the wave reached.
const score = (r) => (r.won ? 1000 + r.lives * 10 : r.wave * 50);

async function main() {
  const A = args();
  const pool = (A.profile === "fresh" ? START : ALL).filter((t) => !A.ban.includes(t));
  const hero = A.hero === "none" ? null : A.hero;
  const file = path.join(__dirname, "results", A.out ? `${A.out}.json` : `best-${A.profile}.json`);
  const best = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  const browser = await chromium.launch();
  const t0 = Date.now();

  for (const diff of A.diffs) for (const map of A.maps) {
    let cands = Array.from({ length: A.pop }, () => withMust(randomStrat(pool, hero), A.must));
    let ranked = [];
    for (let g = 0; g <= A.gens; g++) {
      const jobs = [];
      cands.forEach((strat, ci) => { for (let seed = 1; seed <= A.seeds; seed++) jobs.push({ map, diff, seed, strat, ci }); });
      const { results } = await runJobs(browser, A.profile, jobs, A.workers);
      const scored = cands.map((strat, ci) => {
        const rs2 = results.filter((r) => r.ci === ci && !r.error);
        return { strat, score: rs2.reduce((s, r) => s + score(r), 0) / Math.max(1, rs2.length), win: rs2.filter((r) => r.won).length / Math.max(1, rs2.length) };
      });
      ranked = ranked.concat(scored).sort((a, b) => b.score - a.score).slice(0, A.keep);
      cands = Array.from({ length: A.pop - A.keep }, (_, i) => withMust(mutate(ranked[i % ranked.length].strat, pool), A.must));
    }
    best[`${map}/${diff}`] = ranked.slice(0, 3).map((r) => r.strat);
    const b = ranked[0];
    console.log(`${map} ${diff}${A.ban.length ? ` without ${A.ban.join("+")}` : ""}: best win ${(b.win * 100).toFixed(0)} %, score ${b.score.toFixed(0)}, plan ${b.strat.plan.join(",")} bias ${b.strat.upgBias} cap ${b.strat.cap}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(best, null, 1));
  }
  await browser.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
