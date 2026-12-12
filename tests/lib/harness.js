// Builds a test copy of the game and opens it in a headless browser.
// The real index.html is never changed: the copy lives in tests/.out/.
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT = path.join(__dirname, "..", ".out");

// Seeded Math.random so every run can be repeated exactly.
const SEED_JS = `<script>(() => {
  let s = 1;
  const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  Math.random = rnd;
  window.__reseed = (v) => { s = v >>> 0; };
})();</script>`;

// Test hook: read access to game state plus the functions a player uses.
const HOOK = `  window.__t = {
    get towers() { return towers; }, get enemies() { return enemies; }, get drops() { return drops; },
    get coins() { return coins; }, set coins(v) { coins = v; }, set lives(v) { lives = v; },
    get wave() { return wave; }, get lives() { return lives; }, get over() { return over; }, get won() { return won; },
    get waveActive() { return waveActive; }, set waveActive(v) { waveActive = v; }, get paths() { return paths; }, get prog() { return prog; },
    settings, TYPES, ORDER, MAPS, DIFFS, MAX_WAVE,
    posAt, canPlace, tryPlace, startGame, startWave, update, buyUpgrade, pathState, collectAt,
    placeCost, spaceUsed, spaceMax, getStats, calcRB, spawn, tierCost, RESEARCH,
    HEROES, useAbility, heroTower, setHero: (h) => { heroId = h; setHeroType(h); },
  };
`;

const DMG_ANCHOR = "    e.hp -= dmg; e.lastHit = 0;";
const DMG_HOOK = "    if (window.__dmg) window.__dmg.v += Math.max(0, Math.min(dmg, e.hp));\n";

function buildTestCopy() {
  let s = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const hookAnchor = "  function sell(t) {";
  if (!s.includes(hookAnchor)) throw new Error("hook anchor not found in index.html");
  if (!s.includes(DMG_ANCHOR)) throw new Error("damage anchor not found in index.html");
  s = s.replace("<head>", "<head>\n" + `<base href="${pathToUrl(ROOT)}/">` + SEED_JS);
  s = s.replace(hookAnchor, HOOK + hookAnchor);
  s = s.replace(DMG_ANCHOR, DMG_HOOK + DMG_ANCHOR);
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, "game.html");
  fs.writeFileSync(file, s);
  return file;
}

function pathToUrl(p) { return "file://" + p.split(path.sep).join("/"); }

// Player profiles: what the player has unlocked before the run starts.
//   fresh: starting stickers only, upgrade tiers up to 2, no research
//   full:  every sticker and every upgrade tier, no research
//   maxed: like full, plus every research level
const PROFILE_JS = (profile) => `(() => {
  const T = __t, p = T.prog;
  T.settings.vfx = false; T.settings.auto = false; T.settings.endless = false;
  if (${JSON.stringify(profile)} !== "fresh") {
    for (const ty of T.ORDER) { p.stk[ty] = 1; p.unl[ty] = [5, 5, 5]; }
  }
  if (${JSON.stringify(profile)} === "maxed") {
    for (const r of T.RESEARCH) p.res[r.id] = r.max;
  }
  T.calcRB();
})()`;

async function openGame(browser, profile = "full") {
  const file = buildTestCopy.cached || (buildTestCopy.cached = buildTestCopy());
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(pathToUrl(file));
  await page.waitForFunction(() => !!window.__t);
  await page.evaluate(PROFILE_JS(profile));
  page.__errors = errors;
  return page;
}

module.exports = { buildTestCopy, openGame, ROOT };
