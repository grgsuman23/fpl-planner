import { run, metrics, last } from './exp.mjs';
const p = (n, w) => { const a = metrics(w.slice(3, 12)), b = metrics(w.slice(12, last + 1)); console.log(n.padEnd(44), a.corr, a.corrPlayed, a.rmse, a.top20, a.xi, a.cap3, '|', b.corr, b.corrPlayed, b.rmse, b.top20, b.xi, b.cap3); };
p('live now', run({}));
for (const c of [{ lastDecay: .7 }, { lastDecay: .5 }, { nowW: .15 }, { nowW: .3 }, { nowW: .45 }, { lastDecay: .7, nowW: .2 }, { lastDecay: .7, nowW: .3 }, { nowW: .3, startW: 0, shareRecent: .4 }, { nowW: .3, realisedW: .15 }, { nowW: .3, realisedW: .15, priceW: .15 }]) p(JSON.stringify(c) + '+tf1', run({ teamForm: 1, ...c }));
