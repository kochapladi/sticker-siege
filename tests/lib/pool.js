// Runs bot jobs on several browser pages at once (one page per CPU core).
const { openGame } = require("./harness");
const { playRun } = require("./bot");

// jobs: [{ map, diff, seed, strat, ...anything }] -> same objects plus the run result
async function runJobs(browser, profile, jobs, workers = 4, onProgress) {
  const results = new Array(jobs.length);
  let next = 0, done = 0;
  const errors = [];
  const worker = async () => {
    const page = await openGame(browser, profile);
    while (next < jobs.length) {
      const i = next++, j = jobs[i];
      const fn = `(${playRun.toString()})(${JSON.stringify({ map: j.map, diff: j.diff, seed: j.seed, strat: j.strat })})`;
      let r;
      try { r = await page.evaluate(fn); } catch (e) { r = { error: e.message.split("\n")[0] }; }
      results[i] = { ...j, ...r };
      done++;
      if (onProgress) onProgress(done, jobs.length);
    }
    errors.push(...page.__errors);
    await page.close();
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(workers, jobs.length)) }, worker));
  return { results, pageErrors: [...new Set(errors)] };
}

module.exports = { runJobs };
