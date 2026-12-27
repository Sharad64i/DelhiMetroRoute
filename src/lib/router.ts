import type {
  DayType,
  FareSystemId,
  Journey,
  Network,
  Objective,
  RideStep,
  Step,
  Ticket,
} from './types';
import { FARE_SYSTEMS } from './network';

/**
 * Routing model
 * -------------
 * A search state is (active line, current station, entry station of the current ticket).
 * Every edge is one of:
 *   - ride one stop on the active line                     (time += run time)
 *   - change line inside the same fare system at a station (time += wait, changes += 1)
 *   - exit the current ticket at a station and walk/step
 *     to another fare system's station, then board there   (fare += ticket fare, time += walk + wait, changes += 1)
 * The destination is reached by exiting the active ticket there.
 *
 * Costs are packed into one integer so a normal numeric comparison is lexicographic:
 *   key = wFare * fare + wTime * timeSec + wChanges * changes
 * Component limits (< 100,000) are enforced while relaxing, which keeps the packing exact.
 */

const FS_INDEX: Record<FareSystemId, number> = { dmrc: 0, airport: 1, rapid: 2, aqua: 3, rrts: 4 };
const FS_COUNT = FARE_SYSTEMS.length;

/** Packed-key positional weights: first component × 1e10, second × 1e5, third × 1. */
const POS_FIRST = 1e10;
const POS_SECOND = 1e5;
const POS_THIRD = 1;

const MAX_TIME_SEC = 90_000; // 25 h safety bound; real optimal journeys are < 4 h
const MAX_FARE = 100_000;
const MAX_CHANGES = 1_000;

interface Weights {
  fare: number;
  time: number;
  changes: number;
}

const WEIGHTS: Record<Objective, Weights> = {
  // fare → time → changes
  cheapest: { fare: POS_FIRST, time: POS_SECOND, changes: POS_THIRD },
  // time → fare → changes
  fastest: { fare: POS_SECOND, time: POS_FIRST, changes: POS_THIRD },
  // changes → fare → time
  fewest: { fare: POS_SECOND, time: POS_THIRD, changes: POS_FIRST },
};

export const OBJECTIVES: Objective[] = ['cheapest', 'fastest', 'fewest'];

export interface WalkNeighbor {
  to: number;
  seconds: number;
  label: string;
  kind: string;
}

export interface CompiledRouter {
  net: Network;
  totalStates: number;
  lineFs: Uint8Array;
  stateBase: Int32Array[];
  stateLine: Uint8Array;
  stateStation: Uint16Array;
  stateEntry: Uint8Array;
  rideAdj: Array<Array<Array<[number, number]> | null>>;
  linesByStationFs: number[][][];
  walkAdj: WalkNeighbor[][];
  fsSize: number[];
  stationFsLocal: Int16Array[];
  boardWait: number;
  lineChangeWait: number;
}

export function compileRouter(net: Network): CompiledRouter {
  const stationCount = net.stations.length;
  const lineCount = net.lines.length;
  const fsSize = FARE_SYSTEMS.map((fs) => net.fsStations[fs].length);
  for (const size of fsSize) {
    if (size > 255) throw new Error('Fare-system station count must fit in a byte');
  }

  const stationFsLocal = FARE_SYSTEMS.map((fs) => {
    const arr = new Int16Array(stationCount).fill(-1);
    net.fsStations[fs].forEach((s, local) => {
      arr[net.stationIndexById.get(s.id) as number] = local;
    });
    return arr;
  });

  const lineFs = new Uint8Array(lineCount);
  const stateBase: Int32Array[] = [];
  const lineStations: number[][] = [];
  const rideAdj: Array<Array<Array<[number, number]> | null>> = [];

  let totalStates = 0;
  net.lines.forEach((line, li) => {
    const fsIdx = FS_INDEX[line.fareSystem];
    lineFs[li] = fsIdx;
    const adj: Array<Array<[number, number]> | null> = new Array(stationCount).fill(null);
    const onLine = new Set<number>();
    for (const [a, b, secs] of line.edges) {
      const ia = net.stationIndexById.get(a);
      const ib = net.stationIndexById.get(b);
      if (ia === undefined || ib === undefined) throw new Error(`Unknown station in line ${line.id}`);
      onLine.add(ia);
      onLine.add(ib);
      (adj[ia] ??= []).push([ib, secs]);
      (adj[ib] ??= []).push([ia, secs]);
    }
    rideAdj.push(adj);
    const stations = [...onLine].sort((x, y) => x - y);
    lineStations.push(stations);
    const base = new Int32Array(stationCount).fill(-1);
    for (const si of stations) {
      base[si] = totalStates;
      totalStates += fsSize[fsIdx];
    }
    stateBase.push(base);
  });

  const stateLine = new Uint8Array(totalStates);
  const stateStation = new Uint16Array(totalStates);
  const stateEntry = new Uint8Array(totalStates);
  net.lines.forEach((_line, li) => {
    const fsIdx = lineFs[li];
    const entries = fsSize[fsIdx];
    for (const si of lineStations[li]) {
      const start = stateBase[li][si];
      for (let e = 0; e < entries; e++) {
        stateLine[start + e] = li;
        stateStation[start + e] = si;
        stateEntry[start + e] = e;
      }
    }
  });

  const linesByStationFs: number[][][] = Array.from({ length: stationCount }, () =>
    Array.from({ length: FS_COUNT }, () => []),
  );
  net.lines.forEach((_line, li) => {
    const fsIdx = lineFs[li];
    for (const si of lineStations[li]) linesByStationFs[si][fsIdx].push(li);
  });

  const walkAdj: WalkNeighbor[][] = Array.from({ length: stationCount }, () => []);
  for (const w of net.walks) {
    walkAdj[w.a].push({ to: w.b, seconds: w.seconds, label: w.label, kind: w.kind });
    walkAdj[w.b].push({ to: w.a, seconds: w.seconds, label: w.label, kind: w.kind });
  }

  return {
    net,
    totalStates,
    lineFs,
    stateBase,
    stateLine,
    stateStation,
    stateEntry,
    rideAdj,
    linesByStationFs,
    walkAdj,
    fsSize,
    stationFsLocal,
    boardWait: net.data.meta.boardWaitSec,
    lineChangeWait: net.data.meta.lineChangeWaitSec,
  };
}

// ---------------------------------------------------------------------------------------
// Binary min-heap
// ---------------------------------------------------------------------------------------
class MinHeap {
  private keys: number[] = [];
  private values: number[] = [];

  get size(): number {
    return this.values.length;
  }

  push(key: number, value: number): void {
    const keys = this.keys;
    const values = this.values;
    let i = values.length;
    keys.push(key);
    values.push(value);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (keys[parent] <= key) break;
      keys[i] = keys[parent];
      values[i] = values[parent];
      i = parent;
    }
    keys[i] = key;
    values[i] = value;
  }

  pop(): [number, number] {
    const keys = this.keys;
    const values = this.values;
    const topKey = keys[0];
    const topValue = values[0];
    const lastKey = keys.pop() as number;
    const lastValue = values.pop() as number;
    const n = values.length;
    if (n > 0) {
      let i = 0;
      // Sift the last element down from the root.
      for (;;) {
        const left = i * 2 + 1;
        if (left >= n) break;
        const right = left + 1;
        let child = left;
        if (right < n && keys[right] < keys[left]) child = right;
        if (keys[child] >= lastKey) break;
        keys[i] = keys[child];
        values[i] = values[child];
        i = child;
      }
      keys[i] = lastKey;
      values[i] = lastValue;
    }
    return [topKey, topValue];
  }
}

interface FinishWalk {
  from: number;
  to: number;
  seconds: number;
  label: string;
  kind: string;
}

interface RawSolution {
  objective: Objective;
  bestState: number;
  bestExitFare: number;
  /** Set when the journey finishes by walking from the last ticket's exit station to the destination. */
  finishWalk: FinishWalk | null;
  prev: Int32Array;
  fare: number;
  timeSec: number;
  changes: number;
}

function solve(router: CompiledRouter, originIdx: number, destIdx: number, dayType: DayType, objective: Objective): RawSolution | null {
  const {
    net, totalStates, lineFs, stateBase, stateLine, stateStation, stateEntry,
    rideAdj, linesByStationFs, walkAdj, fsSize, stationFsLocal, boardWait, lineChangeWait,
  } = router;
  const w = WEIGHTS[objective];
  const dayTables = net.tables[dayType];
  // Re-index fare tables by fare-system integer index for the inner loop.
  const fareTables: Uint16Array[] = FARE_SYSTEMS.map((fs) => dayTables[fs]);

  const dist = new Float64Array(totalStates).fill(Infinity);
  const prev = new Int32Array(totalStates).fill(-1);
  const fares = new Int32Array(totalStates);
  const times = new Int32Array(totalStates);
  const changesArr = new Int32Array(totalStates);
  const heap = new MinHeap();

  const relax = (ns: number, nd: number, nf: number, nt: number, nc: number, from: number): void => {
    if (nt > MAX_TIME_SEC || nf > MAX_FARE || nc > MAX_CHANGES) return;
    if (nd < dist[ns]) {
      dist[ns] = nd;
      prev[ns] = from;
      fares[ns] = nf;
      times[ns] = nt;
      changesArr[ns] = nc;
      heap.push(nd, ns);
    }
  };

  const seed = (ns: number, nt: number): void => {
    const nd = w.time * nt;
    if (nd < dist[ns]) {
      dist[ns] = nd;
      prev[ns] = -2;
      fares[ns] = 0;
      times[ns] = nt;
      changesArr[ns] = 0;
      heap.push(nd, ns);
    }
  };

  // Board any line serving the origin (5 min average wait, no fare charged yet).
  for (const li of net.stationLines[originIdx]) {
    const fsIdx = lineFs[li];
    const entry = stationFsLocal[fsIdx][originIdx];
    seed(stateBase[li][originIdx] + entry, boardWait);
  }
  // Or walk from the origin to a nearby station of another fare system and board there.
  // This is an access walk, not an interchange, so it does not count as a change.
  for (const walk of walkAdj[originIdx]) {
    for (const li of net.stationLines[walk.to]) {
      const fsIdx = lineFs[li];
      const entry = stationFsLocal[fsIdx][walk.to];
      seed(stateBase[li][walk.to] + entry, walk.seconds + boardWait);
    }
  }

  let best = Infinity;
  let bestState = -1;
  let bestExitFare = 0;
  let bestFinishWalk: FinishWalk | null = null;

  while (heap.size > 0) {
    const [d, s] = heap.pop();
    if (d !== dist[s]) continue;
    if (d >= best) break;

    const li = stateLine[s];
    const fsIdx = lineFs[li];
    const u = stateStation[s];
    const e = stateEntry[s];

    if (u === destIdx) {
      const exitFare = fareTables[fsIdx][e * fsSize[fsIdx] + stationFsLocal[fsIdx][u]];
      const total = d + w.fare * exitFare;
      if (total < best) {
        best = total;
        bestState = s;
        bestExitFare = exitFare;
        bestFinishWalk = null;
      }
      continue;
    }

    const f = fares[s];
    const t = times[s];
    const c = changesArr[s];

    // 0. Leave the network at this station and walk to the destination, when the
    // destination is the neighbouring station across a walkway (e.g. an RRTS station
    // next to a DMRC station). No new ticket is needed for this last walk.
    for (const walk of walkAdj[u]) {
      if (walk.to !== destIdx) continue;
      const exitFareHere = fareTables[fsIdx][e * fsSize[fsIdx] + stationFsLocal[fsIdx][u]];
      const total = d + w.fare * exitFareHere + w.time * walk.seconds;
      if (total < best) {
        best = total;
        bestState = s;
        bestExitFare = exitFareHere;
        bestFinishWalk = { from: u, to: destIdx, seconds: walk.seconds, label: walk.label, kind: walk.kind };
      }
    }

    // 1. Ride one stop on the active line.
    const rideList = rideAdj[li][u];
    if (rideList) {
      const base = stateBase[li];
      for (const [v, secs] of rideList) {
        const ns = base[v] + e;
        relax(ns, d + w.time * secs, f, t + secs, c, s);
      }
    }

    // 2. Change to another line of the same fare system at this station.
    const sameFsLines = linesByStationFs[u][fsIdx];
    if (sameFsLines.length > 1) {
      for (const l2 of sameFsLines) {
        if (l2 === li) continue;
        const ns = stateBase[l2][u] + e;
        relax(ns, d + w.time * lineChangeWait + w.changes, f, t + lineChangeWait, c + 1, s);
      }
    }

    // 3. Exit this ticket and transfer to another fare system.
    const exitLocal = stationFsLocal[fsIdx][u];
    const exitFare = fareTables[fsIdx][e * fsSize[fsIdx] + exitLocal];
    const fareDelta = w.fare * exitFare;
    const nf = f + exitFare;

    for (let fs2 = 0; fs2 < FS_COUNT; fs2++) {
      if (fs2 === fsIdx) continue;

      // 3a. Same-station interchange (shared station complex).
      const sameStationLines = linesByStationFs[u][fs2];
      if (sameStationLines.length > 0) {
        const entry2 = stationFsLocal[fs2][u];
        for (const l2 of sameStationLines) {
          const ns = stateBase[l2][u] + entry2;
          relax(ns, d + fareDelta + w.time * boardWait + w.changes, nf, t + boardWait, c + 1, s);
        }
      }

      // 3b. Walk to a nearby station of the other fare system, then board there.
      for (const walk of walkAdj[u]) {
        const v = walk.to;
        const targetLines = linesByStationFs[v][fs2];
        if (targetLines.length === 0) continue;
        const entry2 = stationFsLocal[fs2][v];
        const dt = walk.seconds + boardWait;
        for (const l2 of targetLines) {
          const ns = stateBase[l2][v] + entry2;
          relax(ns, d + fareDelta + w.time * dt + w.changes, nf, t + dt, c + 1, s);
        }
      }
    }
  }

  if (bestState < 0) return null;
  return {
    objective,
    bestState,
    bestExitFare,
    finishWalk: bestFinishWalk,
    prev,
    fare: fares[bestState] + bestExitFare,
    timeSec: times[bestState] + (bestFinishWalk?.seconds ?? 0),
    changes: changesArr[bestState],
  };
}

// ---------------------------------------------------------------------------------------
// Reconstruction
// ---------------------------------------------------------------------------------------
type RawAction =
  | { kind: 'ride'; line: number; from: number; to: number; secs: number }
  | { kind: 'change'; station: number; fromLine: number; toLine: number; wait: number }
  | { kind: 'exit'; station: number; fs: number; entry: number; fare: number; final: boolean }
  | { kind: 'walk'; from: number; to: number; seconds: number; label: string; walkKind: string }
  | { kind: 'board'; station: number; line: number; wait: number };

function reconstruct(router: CompiledRouter, originIdx: number, destIdx: number, dayType: DayType, sol: RawSolution): Journey {
  const {
    net, lineFs, stateLine, stateStation, stateEntry, rideAdj, walkAdj, fsSize, stationFsLocal,
    boardWait, lineChangeWait,
  } = router;
  const dayTables = net.tables[dayType];

  // Follow predecessors back to the initial boarding state (-2).
  const chain: number[] = [];
  let cursor = sol.bestState;
  while (cursor !== -2) {
    chain.push(cursor);
    cursor = sol.prev[cursor];
    if (cursor === -1) throw new Error('Broken predecessor chain');
  }
  chain.reverse();

  const raw: RawAction[] = [];
  const first = chain[0];
  const firstStation = stateStation[first];
  if (firstStation !== originIdx) {
    // The journey started with an access walk from the origin to a nearby station.
    const accessWalk = walkAdj[originIdx].find((w) => w.to === firstStation);
    if (!accessWalk) throw new Error('Access walk edge not found');
    raw.push({
      kind: 'walk',
      from: originIdx,
      to: firstStation,
      seconds: accessWalk.seconds,
      label: accessWalk.label,
      walkKind: accessWalk.kind,
    });
  }
  raw.push({ kind: 'board', station: firstStation, line: stateLine[first], wait: boardWait });

  for (let i = 1; i < chain.length; i++) {
    const a = chain[i - 1];
    const b = chain[i];
    const la = stateLine[a];
    const lb = stateLine[b];
    const ua = stateStation[a];
    const ub = stateStation[b];
    const fa = lineFs[la];
    const fb = lineFs[lb];

    if (la === lb) {
      const adj = rideAdj[la][ua];
      const edge = adj?.find(([v]) => v === ub);
      if (!edge) throw new Error('Ride step is not an edge of the active line');
      raw.push({ kind: 'ride', line: la, from: ua, to: ub, secs: edge[1] });
    } else if (fa === fb) {
      if (ua !== ub) throw new Error('Line change must happen at one station');
      raw.push({ kind: 'change', station: ua, fromLine: la, toLine: lb, wait: lineChangeWait });
    } else {
      const entryA = stateEntry[a];
      const exitFare = dayTables[FARE_SYSTEMS[fa]][entryA * fsSize[fa] + stationFsLocal[fa][ua]];
      raw.push({ kind: 'exit', station: ua, fs: fa, entry: entryA, fare: exitFare, final: false });
      if (ua !== ub) {
        const walk = walkAdj[ua].find((w) => w.to === ub);
        if (!walk) throw new Error('Transfer walk edge not found');
        raw.push({ kind: 'walk', from: ua, to: ub, seconds: walk.seconds, label: walk.label, walkKind: walk.kind });
      }
      raw.push({ kind: 'board', station: ub, line: lb, wait: boardWait });
    }
  }

  const last = chain[chain.length - 1];
  const lastFs = lineFs[stateLine[last]];
  raw.push({
    kind: 'exit',
    station: stateStation[last],
    fs: lastFs,
    entry: stateEntry[last],
    fare: sol.bestExitFare,
    final: true,
  });
  if (sol.finishWalk) {
    const fw = sol.finishWalk;
    raw.push({ kind: 'walk', from: fw.from, to: fw.to, seconds: fw.seconds, label: fw.label, walkKind: fw.kind });
  }

  // Convert raw actions into display steps, tickets and metrics.
  const steps: Step[] = [];
  const tickets: Ticket[] = [];
  const stationId = (idx: number): string => net.stations[idx].id;
  let currentTicket: Ticket | null = null;
  let fare = 0;
  let rideSec = 0;
  let waitSec = 0;
  let walkSec = 0;
  let boardings = 0;
  let lineChanges = 0;
  let transfers = 0;

  for (const action of raw) {
    switch (action.kind) {
      case 'board': {
        const fs = FARE_SYSTEMS[lineFs[action.line]] as FareSystemId;
        const ticket: Ticket = {
          index: tickets.length,
          fareSystem: fs,
          from: stationId(action.station),
          to: '',
          fare: 0,
        };
        tickets.push(ticket);
        currentTicket = ticket;
        boardings++;
        waitSec += action.wait;
        steps.push({
          type: 'ticket-start',
          station: stationId(action.station),
          lineId: net.lines[action.line].id,
          fareSystem: fs,
          waitSec: action.wait,
        });
        break;
      }
      case 'ride': {
        rideSec += action.secs;
        const prevStep = steps[steps.length - 1];
        const from = stationId(action.from);
        const to = stationId(action.to);
        if (
          prevStep &&
          prevStep.type === 'ride' &&
          prevStep.lineId === net.lines[action.line].id &&
          prevStep.to === from
        ) {
          const merged = prevStep as RideStep;
          merged.to = to;
          merged.stations = [...merged.stations, to];
          merged.stops += 1;
          merged.seconds += action.secs;
        } else {
          steps.push({
            type: 'ride',
            lineId: net.lines[action.line].id,
            from,
            to,
            stations: [from, to],
            stops: 1,
            seconds: action.secs,
          });
        }
        break;
      }
      case 'change': {
        lineChanges++;
        waitSec += action.wait;
        steps.push({
          type: 'change',
          station: stationId(action.station),
          fromLineId: net.lines[action.fromLine].id,
          toLineId: net.lines[action.toLine].id,
          waitSec: action.wait,
        });
        break;
      }
      case 'walk': {
        walkSec += action.seconds;
        steps.push({
          type: 'walk',
          from: stationId(action.from),
          to: stationId(action.to),
          seconds: action.seconds,
          label: action.label,
          kind: action.walkKind,
        });
        break;
      }
      case 'exit': {
        const fs = FARE_SYSTEMS[action.fs] as FareSystemId;
        if (!currentTicket) throw new Error('Ticket exit without an open ticket');
        currentTicket.to = stationId(action.station);
        currentTicket.fare = action.fare;
        currentTicket = null;
        fare += action.fare;
        if (!action.final) transfers++;
        steps.push({
          type: 'ticket-end',
          station: stationId(action.station),
          fareSystem: fs,
          fare: action.fare,
          final: action.final,
        });
        break;
      }
    }
  }

  const timeSec = rideSec + waitSec + walkSec;
  return {
    objective: sol.objective,
    dayType,
    origin: stationId(originIdx),
    destination: stationId(destIdx),
    fare,
    timeSec,
    rideSec,
    waitSec,
    walkSec,
    changes: lineChanges + transfers,
    lineChanges,
    transfers,
    tickets,
    steps,
  };
}

function emptyJourney(objective: Objective, dayType: DayType, stationId: string): Journey {
  return {
    objective,
    dayType,
    origin: stationId,
    destination: stationId,
    fare: 0,
    timeSec: 0,
    rideSec: 0,
    waitSec: 0,
    walkSec: 0,
    changes: 0,
    lineChanges: 0,
    transfers: 0,
    tickets: [],
    steps: [],
  };
}

/** Plan one journey for one objective. Returns null if origin/destination are unknown or disconnected. */
export function planJourney(
  router: CompiledRouter,
  originId: string,
  destinationId: string,
  dayType: DayType,
  objective: Objective,
): Journey | null {
  const oi = router.net.stationIndexById.get(originId);
  const di = router.net.stationIndexById.get(destinationId);
  if (oi === undefined || di === undefined) return null;
  if (oi === di) return emptyJourney(objective, dayType, originId);
  const sol = solve(router, oi, di, dayType, objective);
  if (!sol) return null;
  const journey = reconstruct(router, oi, di, dayType, sol);
  if (journey.fare !== sol.fare || journey.timeSec !== sol.timeSec || journey.changes !== sol.changes) {
    throw new Error(
      `Reconstruction mismatch: fare ${journey.fare}/${sol.fare}, time ${journey.timeSec}/${sol.timeSec}, changes ${journey.changes}/${sol.changes}`,
    );
  }
  return journey;
}

export type JourneySet = Record<Objective, Journey>;

/** Plan the same trip for all three objectives. Returns null if the trip is impossible. */
export function planAll(
  router: CompiledRouter,
  originId: string,
  destinationId: string,
  dayType: DayType,
): JourneySet | null {
  const oi = router.net.stationIndexById.get(originId);
  const di = router.net.stationIndexById.get(destinationId);
  if (oi === undefined || di === undefined) return null;
  const result = {} as JourneySet;
  for (const objective of OBJECTIVES) {
    if (oi === di) {
      result[objective] = emptyJourney(objective, dayType, originId);
      continue;
    }
    const sol = solve(router, oi, di, dayType, objective);
    if (!sol) return null;
    const journey = reconstruct(router, oi, di, dayType, sol);
    if (journey.fare !== sol.fare || journey.timeSec !== sol.timeSec || journey.changes !== sol.changes) {
      throw new Error(
        `Reconstruction mismatch for ${objective}: fare ${journey.fare}/${sol.fare}, time ${journey.timeSec}/${sol.timeSec}, changes ${journey.changes}/${sol.changes}`,
      );
    }
    result[objective] = journey;
  }
  return result;
}
