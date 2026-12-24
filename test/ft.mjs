import { freeTransfers } from '../engine/planner.mjs';
import fs from 'node:fs'; import zlib from 'node:zlib';
const d = JSON.parse(zlib.gunzipSync(fs.readFileSync('cache/season.json.gz')));
for (const m of Object.values(d.managers)) {
  // replay: with zero hits ever paid, transfers made may never exceed the computed allowance
  const h = m.history.current, chips = m.history.chips; let ok = true;
  for (const r of h) { if (r.event < 2 || chips.some(c => c.event === r.event && /wildcard|freehit/.test(c.name))) continue;
    const ft = freeTransfers(h, chips, m.entry.started_event, r.event - 1); const cost = 4 * Math.max(0, r.event_transfers - ft); if (cost !== r.event_transfers_cost) { ok = false; console.log('mismatch', r.event, ft, r); } }
  console.log(m.entry.name, 'free transfers for GW17:', freeTransfers(h, chips, m.entry.started_event, 16), 'history consistent:', ok);
}
const c = freeTransfers([2,3,4,5].map(e => ({ event: e, event_transfers: e === 5 ? 9 : 0 })), [{ event: 5, name: 'freehit' }], 1, 5);
console.log('official example 4 saved -> free hit ->', c);
