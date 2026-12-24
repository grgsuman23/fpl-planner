// Buy / sell targets: for each manager, which owned player to move on and which player to bring in.
// Every number is the change in expected points of the best XI (captain included) over the next 6 GWs
// from ONE like-for-like swap that fits the bank, the 3-per-club limit and the squad rules.
import { evalSquad } from './optimize.mjs';

const r1 = v => +v.toFixed(1);
const HOLD_RANK = { 1: 6, 2: 15, 3: 15, 4: 8 }; // still among the best in position over 6 GWs

export function positionRanks(players, gws, weights) {
  const six = p => gws.reduce((a, g, i) => a + (p.pts[g] || 0) * weights[i], 0);
  const rank = new Map();
  for (const pos of [1, 2, 3, 4]) players.filter(p => p.pos === pos).sort((a, b) => six(b) - six(a)).forEach((p, i) => rank.set(p.id, i + 1));
  return rank;
}

function reasons(p, gws, side, rank) {
  const out = [], next = gws[0];
  if (side === 'sell') {
    if (p.status !== 'a') out.push(p.news || 'Not available');
    if (!(p.fixtures[next] || []).length) out.push(`No game in GW${next}`);
    const last = p.mins?.at(-1);
    if (p.status === 'a' && last != null && last < 30) out.push(last === 0 ? 'Did not play in the last match' : `Only ${last} min in the last match`);
    if (p.dCost < 0) out.push('Price has dropped this week');
    if (out.length < 2) out.push(`Ranked ${rank} in his position for the next 6 GWs`);
  } else {
    out.push(`Ranked ${rank} in his position for the next 6 GWs`);
    if ((p.fixtures[next] || []).length > 1) out.push(`Two games in GW${next}`);
    if (p.dCost > 0) out.push('Price has risen this week');
    if (p.own < 5) out.push(`Only ${p.own}% own him`);
  }
  return out;
}

export function teamTargets({ players, byId, squad, bank, gws, weights, exclude = [] }) {
  const ids = squad.map(s => s.id), sq = ids.map(i => byId.get(i)).filter(Boolean);
  if (sq.length !== 15) return { sell: [], buy: [] };
  const rank = positionRanks(players, gws, weights), base = evalSquad(sq, gws, weights);
  const clubs = {}; sq.forEach(p => { clubs[p.team] = (clubs[p.team] || 0) + 1; });
  const bestSell = new Map(), bestBuy = new Map();
  for (const s of squad) {
    const out = byId.get(s.id), rest = sq.filter(p => p !== out);
    for (const p of players) {
      if (p.pos !== out.pos || ids.includes(p.id) || p.status !== 'a' || exclude.includes(p.id)) continue;
      if (p.price > s.sell + bank + 1e-6) continue;
      if ((clubs[p.team] || 0) - (p.team === out.team ? 1 : 0) >= 3) continue;
      const gain = evalSquad([...rest, p], gws, weights) - base;
      if (!bestSell.has(s.id) || gain > bestSell.get(s.id).gain) bestSell.set(s.id, { gain, swap: p.id });
      if (!bestBuy.has(p.id) || gain > bestBuy.get(p.id).gain) bestBuy.set(p.id, { gain, swap: s.id });
    }
  }
  const sell = [...bestSell].map(([id, v]) => {
    const p = byId.get(id), out = p.status !== 'a' && !(p.pts[gws[0]] > 1);
    return { id, swap: v.swap, gain: r1(v.gain), level: v.gain >= 4 || (out && v.gain >= 1) ? 'sell' : v.gain >= 2 ? 'consider' : 'keep', why: reasons(p, gws, 'sell', rank.get(id)) };
  }).sort((a, b) => b.gain - a.gain);
  const perPos = {}, buy = [];
  for (const [id, v] of [...bestBuy].sort((a, b) => b[1].gain - a[1].gain)) {
    const p = byId.get(id); if (v.gain < 1 || buy.length >= 6) break;
    if ((perPos[p.pos] = (perPos[p.pos] || 0) + 1) > 3) continue;
    buy.push({ id, swap: v.swap, gain: r1(v.gain), level: v.gain >= 4 ? 'buy' : 'consider', why: reasons(p, gws, 'buy', rank.get(id)) });
  }
  return { sell: sell.filter(s => s.level !== 'keep').slice(0, 6), keep: sell.filter(s => s.level === 'keep').map(s => s.id), buy };
}

// What the whole game is doing this week, with the model's view on each
export function marketMovers(players, gws, weights, n = 8) {
  const rank = positionRanks(players, gws, weights), good = p => rank.get(p.id) <= HOLD_RANK[p.pos] && p.status === 'a';
  const row = side => p => ({ id: p.id, count: side === 'in' ? p.tin : p.tout, dCost: p.dCost, rank: rank.get(p.id),
    view: side === 'in' ? (good(p) ? 'Good buy' : 'Avoid') : (good(p) ? 'Hold' : 'Sell') });
  return {
    in: [...players].sort((a, b) => b.tin - a.tin).slice(0, n).filter(p => p.tin > 0).map(row('in')),
    out: [...players].sort((a, b) => b.tout - a.tout).slice(0, n).filter(p => p.tout > 0).map(row('out')),
  };
}
