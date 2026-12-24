import { run, metrics, last } from './exp.mjs';
const base = { teamForm: 1 }; const grid = { W: [0, .75, 3], lsMin: [900, 3000], actualW: [0, .5], realisedW: [0, .15, .5], priceW: [0, .15, .5], shareRecent: [.4, .75, .9], startW: [.5, 1], teamK: [3, 12], penW: [.5], setW: [1] };
const p = (n, w) => { const a = metrics(w.slice(3, 12)), b = metrics(w.slice(12, last + 1)); console.log(n.padEnd(16), a.corr, a.corrPlayed, a.rmse, a.top20, a.xi, '|', b.corr, b.corrPlayed, b.rmse, b.top20, b.xi); };
p('base', run(base)); for (const [k, v] of Object.entries(grid)) for (const x of v) p(k + '=' + x, run({ ...base, [k]: x }));
