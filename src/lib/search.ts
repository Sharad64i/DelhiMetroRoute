import type { Network, RawStation } from './types';

export interface StationHit {
  station: RawStation;
  score: number;
}

/** Station ids shown when the search box is focused with an empty query. */
export const POPULAR_STATIONS = [
  'RCK',
  'NDI',
  'KG',
  'HCC',
  'APOT',
  'AQ-S51',
  'SKRP',
  'NIZM',
  'rrts-anand-vihar',
  'rrts-modipuram',
];

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/[^a-z0-9\u0900-\u097f]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

interface IndexedStation {
  station: RawStation;
  name: string;
  aliases: string[];
  hi: string;
  id: string;
  haystack: string;
  words: string[];
}

const indexCache = new WeakMap<Network, IndexedStation[]>();

function stationIndex(net: Network): IndexedStation[] {
  let idx = indexCache.get(net);
  if (idx) return idx;
  idx = net.stations.map((station) => {
    const name = normalizeText(station.name);
    const aliases = station.aliases.map(normalizeText);
    const hi = normalizeText(station.hi);
    const id = normalizeText(station.id);
    const haystack = [name, ...aliases, hi, id].join(' ');
    return { station, name, aliases, hi, id, haystack, words: haystack.split(' ') };
  });
  indexCache.set(net, idx);
  return idx;
}

function scoreStation(entry: IndexedStation, q: string, tokens: string[]): number | null {
  const primary = [entry.name, ...entry.aliases, entry.hi, entry.id];
  if (primary.includes(q)) return 0;
  const starts = primary.some((p) => p.startsWith(q));
  const wordStart = entry.words.some((w) => w.startsWith(q));
  const substring = entry.haystack.includes(q);
  const allTokens = tokens.every((t) => entry.haystack.includes(t));
  const allTokensAtWordStart = tokens.every((t) => entry.words.some((w) => w.startsWith(t)));
  if (starts) return 1;
  if (wordStart) return 2;
  if (substring && allTokens) return 3;
  if (allTokensAtWordStart) return 4;
  if (allTokens) return 5;
  return null;
}

/**
 * Search stations by English name, Hindi name, older/alternative names, or station code.
 * Multi-word queries match when every token appears somewhere in the station's searchable text.
 */
export function searchStations(net: Network, query: string, limit = 8): StationHit[] {
  const q = normalizeText(query);
  if (q === '') {
    return POPULAR_STATIONS.map((id) => net.stationById.get(id))
      .filter((s): s is RawStation => Boolean(s))
      .map((station) => ({ station, score: 0 }));
  }
  const tokens = q.split(' ');
  const hits: Array<StationHit & { nameLength: number }> = [];
  for (const entry of stationIndex(net)) {
    const score = scoreStation(entry, q, tokens);
    if (score === null) continue;
    hits.push({ station: entry.station, score, nameLength: entry.name.length });
  }
  hits.sort(
    (a, b) =>
      a.score - b.score ||
      a.nameLength - b.nameLength ||
      a.station.name.localeCompare(b.station.name),
  );
  return hits.slice(0, limit).map(({ station, score }) => ({ station, score }));
}
