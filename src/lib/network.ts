import raw from '../data/network.json';
import type {
  CompiledWalk,
  DayType,
  FareSystemId,
  Network,
  RawDataset,
  RawLine,
  RawStation,
} from './types';

export const FARE_SYSTEMS: FareSystemId[] = ['dmrc', 'airport', 'rapid', 'aqua', 'rrts'];

/** Human name for a fare system (used when talking about tickets). */
export const FARE_SYSTEM_NAMES: Record<FareSystemId, string> = {
  dmrc: 'Delhi Metro',
  airport: 'Airport Express',
  rapid: 'Rapid Metro',
  aqua: 'Noida Aqua Line',
  rrts: 'Namo Bharat RRTS',
};

/** Compact name for chips and badges. */
export const FARE_SYSTEM_SHORT: Record<FareSystemId, string> = {
  dmrc: 'DMRC',
  airport: 'Airport Express',
  rapid: 'Rapid Metro',
  aqua: 'Aqua Line',
  rrts: 'Namo Bharat',
};

export const FARE_SYSTEM_COLORS: Record<FareSystemId, string> = {
  dmrc: '#d21f3c',
  airport: '#f46808',
  rapid: '#015b97',
  aqua: '#008c95',
  rrts: '#0b3d91',
};

export const DMRC_WEEKDAY_FARES = [11, 21, 32, 43, 54, 64];

/** DMRC Sunday / holiday fare for a given weekday slab fare. */
export const DMRC_WEEKEND_BY_WEEKDAY: Record<number, number> = {
  11: 11,
  21: 11,
  32: 21,
  43: 32,
  54: 43,
  64: 54,
};

/** DMRC and Aqua Line have separate Sunday / holiday fares; the other systems do not. */
export function fareVariesByDay(fs: FareSystemId): boolean {
  return fs === 'dmrc' || fs === 'aqua';
}

/** Auto default for the fare-day toggle: Sundays use holiday fares. */
export function dayTypeForDate(date: Date): DayType {
  return date.getDay() === 0 ? 'holiday' : 'weekday';
}

function decodeBase64(input: string): Uint8Array {
  const binary = atob(input);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeDmrcTable(size: number, encoded: string, dayType: DayType): Uint16Array {
  const triangle = decodeBase64(encoded);
  const table = new Uint16Array(size * size);
  let offset = 0;
  for (let hi = 0; hi < size; hi++) {
    for (let lo = 0; lo < hi; lo++) {
      const wd = DMRC_WEEKDAY_FARES[triangle[offset++]];
      const fare = dayType === 'weekday' ? wd : DMRC_WEEKEND_BY_WEEKDAY[wd];
      table[hi * size + lo] = fare;
      table[lo * size + hi] = fare;
    }
    offset++; // diagonal byte (same station)
  }
  return table;
}

function matrixTable(matrix: number[][]): Uint16Array {
  const n = matrix.length;
  const table = new Uint16Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      table[i * n + j] = i === j ? 0 : matrix[i][j];
    }
  }
  return table;
}

function aquaTable(size: number, slabs: [number, number, number][], dayType: DayType): Uint16Array {
  const table = new Uint16Array(size * size);
  const column = dayType === 'weekday' ? 1 : 2;
  for (let i = 0; i < size; i++) {
    for (let j = 0; j < size; j++) {
      if (i === j) continue;
      const stops = Math.abs(i - j) + 1;
      const slab = slabs.find(([maxStops]) => stops <= maxStops) ?? slabs[slabs.length - 1];
      table[i * size + j] = slab[column];
    }
  }
  return table;
}

export function buildNetwork(dataset: RawDataset): Network {
  const stations = dataset.stations;
  const stationIndexById = new Map<string, number>();
  const stationById = new Map<string, RawStation>();
  stations.forEach((s, i) => {
    stationIndexById.set(s.id, i);
    stationById.set(s.id, s);
  });

  const lines = dataset.lines;
  const lineIndexById = new Map<string, number>();
  const lineById = new Map<string, RawLine>();
  lines.forEach((l, i) => {
    lineIndexById.set(l.id, i);
    lineById.set(l.id, l);
  });

  const fsStations = {} as Record<FareSystemId, RawStation[]>;
  const fsLocalIndex = {} as Record<FareSystemId, Map<string, number>>;
  for (const fs of FARE_SYSTEMS) {
    const list = stations
      .filter((s) => s.idx[fs] !== undefined)
      .sort((a, b) => (a.idx[fs] as number) - (b.idx[fs] as number));
    list.forEach((s, i) => {
      if (s.idx[fs] !== i) {
        throw new Error(`Fare index mismatch for ${fs}:${s.id} (${s.idx[fs]} vs ${i})`);
      }
    });
    fsStations[fs] = list;
    fsLocalIndex[fs] = new Map(list.map((s, i) => [s.id, i]));
  }

  const dmrcFares = dataset.fares.dmrc;
  const dmrcSize = fsStations.dmrc.length;
  if (dmrcFares.size !== dmrcSize) throw new Error('DMRC fare table size mismatch');
  const airportFares = dataset.fares.airport;
  const rapidFares = dataset.fares.rapid;
  const rrtsFares = dataset.fares.rrts;

  const tables = {
    weekday: {
      dmrc: decodeDmrcTable(dmrcSize, dmrcFares.data, 'weekday'),
      airport: matrixTable(airportFares.matrix),
      rapid: matrixTable(rapidFares.matrix),
      aqua: aquaTable(fsStations.aqua.length, dataset.fares.aqua.slabs, 'weekday'),
      rrts: matrixTable(rrtsFares.matrix),
    },
    holiday: {
      dmrc: decodeDmrcTable(dmrcSize, dmrcFares.data, 'holiday'),
      airport: matrixTable(airportFares.matrix),
      rapid: matrixTable(rapidFares.matrix),
      aqua: aquaTable(fsStations.aqua.length, dataset.fares.aqua.slabs, 'holiday'),
      rrts: matrixTable(rrtsFares.matrix),
    },
  } as Record<DayType, Record<FareSystemId, Uint16Array>>;

  const stationLines: number[][] = stations.map(() => []);
  lines.forEach((line, li) => {
    const seen = new Set<number>();
    for (const [a, b] of line.edges) {
      const ia = stationIndexById.get(a);
      const ib = stationIndexById.get(b);
      if (ia === undefined || ib === undefined) throw new Error(`Unknown station in line ${line.id}`);
      seen.add(ia);
      seen.add(ib);
    }
    for (const si of seen) stationLines[si].push(li);
  });

  const walks: CompiledWalk[] = dataset.walkEdges.map((w) => {
    const a = stationIndexById.get(w.from);
    const b = stationIndexById.get(w.to);
    if (a === undefined || b === undefined) throw new Error(`Unknown station in walk edge ${w.from}-${w.to}`);
    return { a, b, seconds: w.seconds, kind: w.kind, label: w.label };
  });

  return {
    data: dataset,
    stations,
    stationIndexById,
    stationById,
    lines,
    lineIndexById,
    lineById,
    fsStations,
    fsLocalIndex,
    tables,
    stationLines,
    walks,
  };
}

let cached: Network | null = null;

/** Shared, lazily built runtime network from the bundled dataset. */
export function getNetwork(): Network {
  if (!cached) cached = buildNetwork(raw as unknown as RawDataset);
  return cached;
}

/** Fare (₹) for one ticket on `fs` between two stations identified by their fare-system local indexes. */
export function fareByLocalIndex(
  net: Network,
  dayType: DayType,
  fs: FareSystemId,
  entryLocal: number,
  exitLocal: number,
): number {
  if (entryLocal === exitLocal) return 0;
  const size = net.fsStations[fs].length;
  return net.tables[dayType][fs][entryLocal * size + exitLocal];
}

/** Fare (₹) for one ticket on `fs` between two station ids. */
export function fareBetweenStations(
  net: Network,
  dayType: DayType,
  fs: FareSystemId,
  fromId: string,
  toId: string,
): number {
  const a = net.fsLocalIndex[fs].get(fromId);
  const b = net.fsLocalIndex[fs].get(toId);
  if (a === undefined || b === undefined) throw new Error(`Stations ${fromId}/${toId} are not on ${fs}`);
  return fareByLocalIndex(net, dayType, fs, a, b);
}

export const DATASET: RawDataset = raw as unknown as RawDataset;
