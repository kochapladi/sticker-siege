// Fixed strategies for the balance runs. Each one is a sensible way to play;
// the best of them per page stands in for a good player.
const START = ["star", "rainbow", "snow", "rocket"];

const STRATS = {
  classic: { plan: ["star", "rocket", "snow", "star", "rocket", "zap", "rainbow", "star"] },
  splash:  { plan: ["rocket", "star", "zap", "rocket", "sun", "snow", "rocket", "cactus"] },
  control: { plan: ["star", "snow", "bubble", "rocket", "hourglass", "zap", "star", "rocket"] },
  water:   { plan: ["star", "duck", "rocket", "boat", "snow", "star", "zap", "boat"] },
  legend:  { plan: ["star", "rocket", "magnet", "snow", "inkpen", "zap", "mirror", "rocket"] },
  support: { plan: ["star", "rocket", "patch", "zap", "clover", "rocket", "snow", "jar"] },
  starter: { plan: ["star", "rocket", "snow", "star", "rainbow", "rocket", "star", "snow"] },
};

// Strategies a profile can actually play (fresh players own only the start stickers).
function stratsFor(profile, names) {
  const pick = names && names.length ? names : Object.keys(STRATS);
  const out = {};
  for (const n of pick) {
    const s = STRATS[n];
    if (!s) throw new Error(`unknown strategy: ${n}`);
    const plan = profile === "fresh" ? s.plan.filter((t) => START.includes(t)) : s.plan;
    if (profile === "fresh" && plan.length < s.plan.length && n !== "starter") continue;
    out[n] = { cap: 10, upgBias: 4, ...s, plan };
  }
  return out;
}

module.exports = { STRATS, stratsFor };
