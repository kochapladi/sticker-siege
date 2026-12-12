#!/usr/bin/env node
// Sticker bench: how much damage each sticker does per glitter spent.
//
//   node tests/sticker-bench.js [--secs 60] [--save name]
//
// One sticker stands alone at the best spot of the notebook page. A steady
// stream of crayons (300 health each, one every 0.4 s) walks past for --secs
// seconds. Damage only counts up to the health a doodle still has, so overkill
// does not count. Every upgrade tier is counted at its normal price.
// Stickers that only slow, block, earn or support show 0 here; the balance
// runs measure them by how much they raise the win rate.
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const { openGame } = require("./lib/harness");

function args() {
  const a = { secs: 60, save: "" };
  const v = process.argv.slice(2);
  for (let i = 0; i < v.length; i += 2) a[v[i].replace(/^--/, "")] = v[i + 1];
  a.secs = +a.secs;
  return a;
}

// Configurations per sticker: base, tier 3 on each path, tier 5 + 2 on each path.
const CONFIGS = [[0, 0, 0], [3, 0, 0], [0, 3, 0], [0, 0, 3], [5, 2, 0], [2, 5, 0], [0, 2, 5]];

function bench({ type, cfg, secs }) {
  const T = window.__t;
  window.__reseed(7);
  T.setHero("sparkle");
  T.startGame("notebook", "normal", false);
  T.coins = 1e6; T.lives = 1e6;
  let bestSp = null, bestSc = -1;
  for (let x = 30; x < 880; x += 15) for (let y = 30; y < 540; y += 15) {
    if (T.canPlace(x, y, type)) continue;
    let sc = 0;
    T.paths.forEach((P, pi) => { for (let d = 0; d < P.total; d += 10) { const q = T.posAt(d, pi); if (!q.tun && Math.hypot(q.x - x, q.y - y) < 110) sc++; } });
    if (sc > bestSc) { bestSc = sc; bestSp = { x, y }; }
  }
  if (!bestSp || !T.tryPlace(type, bestSp.x, bestSp.y)) return { type, cfg, error: "no spot" };
  const t = T.towers.find((o) => o.type === type);
  let spent = T.TYPES[type].cost;
  for (let pi = 0; pi < 3; pi++) for (let k = 1; k <= cfg[pi]; k++) spent += T.tierCost(type, k);
  t.paths = cfg.slice();
  window.__dmg = { v: 0 };
  let n = 0;
  for (let s = 0; s < secs; s += 0.05) {
    if (n % 8 === 0) T.spawn("crayon", { hp: 300 });
    T.waveActive = true; // some stickers (cactus) only work during a wave
    T.update(0.05); n++;
  }
  const dmg = window.__dmg.v;
  window.__dmg = null;
  return { type, cfg, spent, dps: dmg / secs, per100: (dmg / secs) / spent * 100 };
}

async function main() {
  const A = args();
  const browser = await chromium.launch();
  const page = await openGame(browser, "full");
  const types = await page.evaluate(() => __t.ORDER.slice());
  const rows = [];
  for (const type of types) for (const cfg of CONFIGS) {
    const r = await page.evaluate(`(${bench})(${JSON.stringify({ type, cfg, secs: A.secs })})`);
    rows.push(r);
  }
  await browser.close();
  const md = ["| Sticker | Upgrades | Glitter spent | Damage/s | Damage/s per 100 glitter |", "| --- | --- | --- | --- | --- |"];
  for (const r of rows) md.push(r.error ? `| ${r.type} | ${r.cfg.join("-")} | - | ${r.error} | - |` : `| ${r.type} | ${r.cfg.join("-")} | ${r.spent} | ${r.dps.toFixed(1)} | ${r.per100.toFixed(1)} |`);
  console.log(md.join("\n"));
  if (page.__errors.length) console.log("PAGE ERRORS:", [...new Set(page.__errors)].slice(0, 5).join(" | "));
  if (A.save) {
    const dir = path.join(__dirname, "results");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, A.save + ".json"), JSON.stringify(rows, null, 1));
    fs.writeFileSync(path.join(dir, A.save + ".md"), md.join("\n") + "\n");
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
