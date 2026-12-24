// League standing + movement for one manager. Full tables only for small private leagues.
const SMALL = 50;

export async function leagueSummary({ api, entry, cache, previous, myIds }) {
  const last = entry.current_event, out = [];
  const raw = [...(entry.leagues?.classic || []).map(l => ({ ...l, kind: 'classic' })), ...(entry.leagues?.h2h || []).map(l => ({ ...l, kind: 'h2h' }))];
  for (const l of raw) {
    if (!l.entry_rank) continue;
    const id = `${l.kind === 'h2h' ? 'h' : ''}${l.id}`;
    const hist = { ...(previous?.find(p => p.id === id)?.history || {}) };
    if (l.entry_last_rank && last > 1 && hist[last - 1] == null) hist[last - 1] = l.entry_last_rank;
    hist[last] = l.entry_rank;
    const row = { id, name: l.name, kind: l.kind, type: l.league_type === 's' ? 'global' : 'private', rank: l.entry_rank, lastRank: l.entry_last_rank || null,
      move: l.entry_last_rank ? l.entry_last_rank - l.entry_rank : null, size: l.rank_count || null, history: hist };
    if (l.kind === 'classic' && row.type === 'private' && l.rank_count && l.rank_count <= SMALL) {
      if (!cache.has(id)) cache.set(id, api.leagueStandings ? api.leagueStandings(l.id).catch(() => null) : Promise.resolve(null));
      const res = (await cache.get(id))?.standings?.results;
      // team names only: the app is public, so rivals' real names stay out of it
      if (res?.length) row.table = res.map(r => ({ id: myIds.includes(r.entry) ? r.entry : undefined, name: r.entry_name, rank: r.rank, move: r.last_rank ? r.last_rank - r.rank : 0, gw: r.event_total, total: r.total }));
    }
    out.push(row);
  }
  const order = l => (l.table ? 0 : l.type === 'private' ? 1 : 2);
  return out.sort((a, b) => order(a) - order(b) || (a.rank / (a.size || 1e9)) - (b.rank / (b.size || 1e9)));
}
