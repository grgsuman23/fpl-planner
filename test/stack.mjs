import { run, metrics, last } from './exp.mjs';
export function ridge(X, y, lam) { const n = X[0].length, A = Array.from({ length: n }, () => new Float64Array(n + 1));
  for (let i = 0; i < X.length; i++) for (let a = 0; a < n; a++) { const xa = X[i][a]; for (let b = 0; b < n; b++) A[a][b] += xa * X[i][b]; A[a][n] += xa * y[i]; }
  for (let a = 1; a < n; a++) A[a][a] += lam;
  for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]]; for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; } }
  return A.map((r, i) => r[n] / r[i]); }
const sets = {
  calib: r => [r.pred, r.share, r.price - 5],
  'calib+pos': r => [r.pred, r.share, r.price - 5, +(r.pos === 1), +(r.pos === 2), +(r.pos === 4)],
  'crowd sel': r => [r.pred, r.share, r.price - 5, Math.log10(r.sel + 1e4) - 5],
  'crowd sel+net': r => [r.pred, r.share, r.price - 5, Math.log10(r.sel + 1e4) - 5, Math.max(-1, Math.min(1, (r.tin - r.tout) / (r.sel + 5e4)))],
  'lastMin': r => [r.pred, r.share, r.price - 5, r.lastMin / 90],
  'all': r => [r.pred, r.share, r.price - 5, r.lastMin / 90, Math.log10(r.sel + 1e4) - 5, Math.max(-1, Math.min(1, (r.tin - r.tout) / (r.sel + 5e4)))],
};
for (const tf of [0, 1]) { const W = run({ teamForm: tf });
  const show = (n, w) => console.log(`tf${tf} ${n}`.padEnd(24), 'TUNE6-11', JSON.stringify(metrics(w.slice(6, 12))), '\n'.padEnd(25), 'HOLD', JSON.stringify(metrics(w.slice(12, last + 1))));
  show('base', W);
  for (const [n, f] of Object.entries(sets)) for (const lam of [100]) { let c;
    const out = W.map((w, t) => { if (t < 5) return w; const tr = W.slice(2, t).flat(); c = ridge(tr.map(r => [1, ...f(r)]), tr.map(r => r.act), lam); return w.map(r => ({ ...r, p: [1, ...f(r)].reduce((a, x, i) => a + x * c[i], 0) })); });
    show(n, out); console.log('   coef', c.map(x => x.toFixed(2)).join(' ')); } }
