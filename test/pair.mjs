import { runBacktest } from '../engine/backtest.mjs'; import { data, lastSeason } from './tune.mjs'; import fs from 'node:fs';
const [,, name, params, policy = '{}', N = 30] = process.argv; const out = [];
for (let seed = 1; seed <= +N; seed++) { const r = await runBacktest({ data, params: JSON.parse(params), policy: { noise: .1, seed, ...JSON.parse(policy) }, lastSeason }); out.push(r.weeks.map(w => w.sim.points)); }
fs.writeFileSync(`/tmp/pair-${name}.json`, JSON.stringify(out));
