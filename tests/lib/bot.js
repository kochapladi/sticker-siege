// The simulation bot. playRun() is sent into the page and plays one whole run
// at full speed through the same functions a player uses.
//
// A strategy says what to build and how to upgrade:
//   plan:    sticker types, placed in this order (repeats when it runs out)
//   cap:     most stickers on the page (the space limit can stop it earlier)
//   paths:   per type [main path, second path]; default [0, 1]
//   upgBias: place a new sticker while its price <= upgBias x cheapest upgrade
//            (Infinity = fill the page first, 0 = upgrade first)
//   hero:    hero to place first and use powers with (null = no hero), default sparkle

function playRun(args) {
  const { map, diff, seed, strat } = args;
  const T = window.__t;
  window.__reseed(seed);
  const hero = strat.hero === undefined ? "sparkle" : strat.hero;
  if (hero) T.setHero(hero);
  T.startGame(map, diff, false);
  window.__reseed(seed * 7919 + 13);

  // Candidate spots, best first: how much visible road lies within 110 px.
  const spots = [];
  for (let x = 30; x < 880; x += 15) for (let y = 30; y < 540; y += 15) {
    let sc = 0;
    T.paths.forEach((P, pi) => {
      for (let d = 0; d < P.total; d += 10) { const q = T.posAt(d, pi); if (!q.tun && Math.hypot(q.x - x, q.y - y) < 110) sc++; }
    });
    if (sc > 0) spots.push({ x, y, sc });
  }
  spots.sort((a, b) => b.sc - a.sc);

  const plan = strat.plan, cap = strat.cap || 10, bias = strat.upgBias == null ? 4 : strat.upgBias;
  const steps = (type) => {
    const [m, s] = (strat.paths && strat.paths[type]) || [0, 1];
    return [[m, 1], [m, 2], [s, 1], [s, 2], [m, 3], [m, 4], [m, 5]];
  };
  let full = false;
  const noSpot = new Set();
  const dbg = !!strat.debug, log = [];
  const land = () => T.towers.filter((t) => t.type !== "hero");
  const nextUpg = () => {
    let best = null;
    for (const t of land()) {
      for (const [pi, tier] of steps(t.type)) {
        if (t.paths[pi] >= tier) continue;
        const st = T.pathState(t, pi);
        if (st.kind === "buy" && (!best || st.cost < best.cost)) best = { t, pi, cost: st.cost };
        break;
      }
    }
    return best;
  };
  const spend = () => {
    if (hero && !T.heroTower() && T.coins >= T.placeCost("hero")) {
      const sp = spots.find((s) => !T.canPlace(s.x, s.y, "hero"));
      if (sp) T.tryPlace("hero", sp.x, sp.y);
    }
    for (let guard = 0; guard < 60; guard++) {
      const L = land();
      let ty = null;
      for (let k = 0; k < plan.length && !ty; k++) { const c = plan[(L.length + k) % plan.length]; if (!noSpot.has(c)) ty = c; }
      const canAdd = !!ty && !full && L.length < cap;
      const pc = canAdd ? T.placeCost(ty) : Infinity;
      const up = nextUpg();
      const wantPlace = canAdd && (!up || L.length < 2 || pc <= up.cost * bias);
      if (wantPlace) {
        if (T.coins < pc) return;
        const sp = spots.find((s) => !T.canPlace(s.x, s.y, ty));
        if (!sp) { noSpot.add(ty); if (dbg) log.push(`w${T.wave} no spot for ${ty}`); continue; }
        if (T.tryPlace(ty, sp.x, sp.y)) { if (dbg) log.push(`w${T.wave} place ${ty} ${sp.x},${sp.y}`); continue; }
        if (dbg) log.push(`w${T.wave} place failed ${ty} at ${sp.x},${sp.y} coins ${T.coins} space ${T.spaceUsed()}/${T.spaceMax()}`);
        full = true; continue;
      }
      if (up && T.coins >= up.cost) { T.buyUpgrade(up.t, up.pi); if (dbg) log.push(`w${T.wave} upgrade ${up.t.type} p${up.pi} ${up.cost}`); continue; }
      return;
    }
  };

  const powers = () => {
    const h = T.heroTower();
    if (!h) return;
    T.HEROES[h.hero].abilities.forEach((ab, i) => { if (h.hlvl >= ab.lvl && !(h.abCd[i] > 0)) T.useAbility(i); });
  };
  let n = 0, simT = 0;
  const livesByWave = [];
  const LIMIT = 300000;
  while (!T.over && n < LIMIT) {
    spend();
    T.startWave();
    do {
      T.update(0.05); n++; simT += 0.05;
      if (n % 10 === 0) for (const d of T.drops.slice()) T.collectAt(d.x, d.y, 40);
      if (hero && n % 20 === 0 && T.enemies.length >= 4) powers();
    } while (T.waveActive && !T.over && n < LIMIT);
    livesByWave.push(T.lives);
  }
  const won = !!T.won;
  return {
    won, wave: T.wave, lives: T.lives,
    lossWave: won ? null : T.wave,
    stickers: land().length, simMin: +(simT / 60).toFixed(1),
    livesByWave,
    ...(dbg ? { log } : {}),
  };
}

module.exports = { playRun };
