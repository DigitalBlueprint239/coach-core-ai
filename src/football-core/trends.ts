export type Situation = { season: string; down: string; distance: string; zone: string };
export type Counts = {
  pass: number; rush: number; passSuccess: number; rushSuccess: number;
  passConversions: number; rushConversions: number; passYards: number; rushYards: number; sacks: number;
};
type Cell = Counts & Omit<Situation, 'season' | 'down'> & { season: number; down: number };

// Sum counts before forming any rate. Unpopulated cells carry no observations.
export function aggregate(rows: readonly Cell[], filter: Situation, latest: number) {
  const total: Counts = {
    pass: 0, rush: 0, passSuccess: 0, rushSuccess: 0,
    passConversions: 0, rushConversions: 0, passYards: 0, rushYards: 0, sacks: 0,
  };
  const keys = Object.keys(total) as (keyof Counts)[];
  for (const row of rows) {
    if (filter.season === 'recent' ? row.season < latest - 4 || row.season > latest
      : filter.season && row.season !== Number(filter.season)) continue;
    if (filter.down && row.down !== Number(filter.down)) continue;
    if (filter.distance && row.distance !== filter.distance) continue;
    if (filter.zone && row.zone !== filter.zone) continue;
    for (const key of keys) total[key] += row[key];
  }
  return total;
}

export function formatRate(count: number, n: number) {
  return n ? (100 * count / n).toFixed(1) + '%' : '—';
}
