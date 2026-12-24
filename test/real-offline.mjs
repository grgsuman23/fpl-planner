// Runs the full engine on the cached real season snapshot (squads are not in the snapshot, so a synthetic squad is used)
import fs from 'node:fs'; import zlib from 'node:zlib'; import { run } from '../engine/run.mjs';
const d = JSON.parse(zlib.gunzipSync(fs.readFileSync('cache/season.json.gz'))); const E = d.bootstrap.elements;
const S = {}; for (const id of Object.keys(d.managers)) { try { S[id] = JSON.parse(fs.readFileSync(`docs/data/team-${id}.json`)); } catch {} }
const api = { bootstrap: async () => d.bootstrap, fixtures: async () => d.fixtures,
  live: async g => ({ elements: E.map(e => { const rs = d.summaries[e.id].history.filter(r => r.round === g); const st = {}; for (const r of rs) for (const k in r) if (!isNaN(+r[k]) && k !== 'round') st[k] = (st[k] || 0) + +r[k]; return { id: e.id, stats: st }; }) }),
  entry: async id => d.managers[id].entry, history: async id => d.managers[id].history, transfers: async () => [], elementSummary: async id => d.summaries[id],
  picks: async id => ({ active_chip: null, entry_history: { bank: S[id].bank * 10 }, picks: S[id].squad.map(s => ({ element: s.id })) }),
  leagueStandings: async id => ({ standings: { results: Array.from({ length: 13 }, (_, i) => ({ entry: i === 1 ? 3502247 : i + 1, entry_name: i === 1 ? 'Nevermore FC' : 'Sample rival ' + (i + 1), rank: i + 1, last_rank: i + 1 + (i % 3) - 1, event_total: 90 - i, total: 1010 - i * 12 })) } }) };
fs.mkdirSync('/tmp/site2/data', { recursive: true });
await run({ api, outDir: '/tmp/site2/data', config: { teamIds: Object.keys(d.managers).map(Number), horizon: 8 }, now: new Date(d.savedAt) });
