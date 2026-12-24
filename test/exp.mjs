import { snapshot, recentFrom } from '../engine/backtest.mjs';
import { buildProjections } from '../engine/model.mjs';
import { data, lastSeason } from './tune.mjs';
const num = v => Number(v) || 0, { bootstrap, fixtures, hist } = data;
const last = Math.max(...bootstrap.events.filter(e => e.finished).map(e => e.id));
const cache = [];
for (let t = 1; t <= last; t++) { const s = snapshot(bootstrap, fixtures, hist, t); cache[t] = { s, ...recentFrom(hist, s.fixtures, t) }; }
export { last };
export function rowsFor(params, t) {
  const { s, recent, teamGames } = cache[t];
  const { players } = buildProjections({ bootstrap: s.bootstrap, fixtures: s.fixtures, recent, teamGames, gws: [t], params, lastSeason, now: new Date(new Date(bootstrap.events[t - 1].deadline_time) - 36e5) });
  return players.filter(p => (recent.get(p.id)?.minutes || 0) > 0 || (lastSeason.get(p.id)?.minutes || 0) >= 900 || p.price >= 5).map(p => {
    const rs = (hist.get(p.id) || []).filter(r => r.round === t);
    return { id: p.id, name: p.name, pos: p.pos, price: p.price, share: p.share, pred: p.pts[t], act: rs.reduce((a, r) => a + num(r.total_points), 0), min: rs.reduce((a, r) => a + num(r.minutes), 0),
      sel: num(rs[0]?.selected), tin: num(rs[0]?.transfers_in), tout: num(rs[0]?.transfers_out), lastMin: num((hist.get(p.id) || []).filter(r => r.round < t).at(-1)?.minutes) };
  });
}
export const corr = (x, y) => { const n = x.length, mx = x.reduce((a, b) => a + b) / n, my = y.reduce((a, b) => a + b) / n; let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) { a += (x[i] - mx) * (y[i] - my); b += (x[i] - mx) ** 2; c += (y[i] - my) ** 2; } return a / Math.sqrt(b * c); };
export function metrics(weeks) { // weeks: arrays of rows with .p
  const m = { corr: 0, corrPlayed: 0, rmse: 0, top20: 0, xi: 0, cap3: 0 };
  for (const w of weeks) {
    const pl = w.filter(r => r.min > 0), so = [...w].sort((a, b) => b.p - a.p);
    m.corr += corr(w.map(r => r.p), w.map(r => r.act)); m.corrPlayed += corr(pl.map(r => r.p), pl.map(r => r.act));
    m.rmse += Math.sqrt(w.reduce((a, r) => a + (r.p - r.act) ** 2, 0) / w.length);
    m.top20 += so.slice(0, 20).reduce((a, r) => a + r.act, 0) / 20; m.xi += so.slice(0, 50).reduce((a, r) => a + r.act, 0) / 50; m.cap3 += so.slice(0, 3).reduce((a, r) => a + r.act, 0) / 3;
  }
  for (const k in m) m[k] = +(m[k] / weeks.length).toFixed(3); return m;
}
export function run(params) { const w = []; for (let t = 1; t <= last; t++) w[t] = rowsFor(params, t).map(r => ({ ...r, p: r.pred })); return w; }
if (import.meta.url === `file://${process.argv[1]}`) {
  const show = (n, p) => { const w = run(p); console.log(n.padEnd(26), 'tune3-11', JSON.stringify(metrics(w.slice(3, 12))), '\n'.padEnd(28), 'HOLD12-16', JSON.stringify(metrics(w.slice(12, last + 1)))); };
  show('current', {});
  for (const f of [0.5, 1, 2]) show('teamForm ' + f, { teamForm: f });
  // calibration by predicted bucket
  const all = run({}).slice(3).flat(); for (const [a, b] of [[0, .5], [.5, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 9]]) { const r = all.filter(x => x.p >= a && x.p < b); console.log(`pred ${a}-${b}: n${r.length} pred ${(r.reduce((s, x) => s + x.p, 0) / r.length).toFixed(2)} actual ${(r.reduce((s, x) => s + x.act, 0) / r.length).toFixed(2)} played ${(r.filter(x => x.min > 0).length / r.length).toFixed(2)}`); }
}
