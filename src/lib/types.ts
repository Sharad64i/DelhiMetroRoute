export type FareSystemId = 'dmrc' | 'airport' | 'rapid' | 'aqua' | 'rrts';

export type Objective = 'cheapest' | 'fastest' | 'fewest';

export type DayType = 'weekday' | 'holiday';

export interface RawStation {
  id: string;
  name: string;
  hi: string;
  aliases: string[];
  lines: string[];
  idx: Partial<Record<FareSystemId, number>>;
}

export interface RawLine {
  id: string;
  name: string;
  shortName: string;
  operator: string;
  fareSystem: FareSystemId;
  color: string;
  textColor: string;
  edges: [string, string, number][];
}

export interface RawWalkEdge {
  from: string;
  to: string;
  seconds: number;
  kind: string;
  label: string;
}

export interface ImputationAuditEntry {
  exactFromInterval: number;
  estimatedAtBoundary: number;
  estimatedPairs: Array<{
    station: string;
    km: number;
    kmUpper: number | null;
    candidates: number[];
    chosen: number;
    coordKm: number;
  }>;
}

export interface RawDataset {
  meta: {
    name: string;
    effectiveDate: string;
    currency: string;
    boardWaitSec: number;
    lineChangeWaitSec: number;
    dmrcWeekdayFares: number[];
    dmrcWeekendFares: number[];
    sources: Array<{ name: string; url: string; note: string }>;
    notes: string[];
    imputationAudit: Record<string, ImputationAuditEntry>;
  };
  lines: RawLine[];
  walkEdges: RawWalkEdge[];
  stations: RawStation[];
  fares: {
    dmrc: { size: number; encoding: string; data: string };
    airport: { size: number; matrix: number[][] };
    rapid: { size: number; matrix: number[][] };
    rrts: { size: number; matrix: number[][] };
    aqua: { slabs: [number, number, number][] };
  };
}

export interface RideStep {
  type: 'ride';
  lineId: string;
  from: string;
  to: string;
  /** Stations in travel order, from boarding to alighting (inclusive). */
  stations: string[];
  stops: number;
  seconds: number;
}

export interface ChangeStep {
  type: 'change';
  station: string;
  fromLineId: string;
  toLineId: string;
  waitSec: number;
}

export interface WalkStep {
  type: 'walk';
  from: string;
  to: string;
  seconds: number;
  label: string;
  kind: string;
}

export interface TicketStartStep {
  type: 'ticket-start';
  station: string;
  lineId: string;
  fareSystem: FareSystemId;
  waitSec: number;
}

export interface TicketEndStep {
  type: 'ticket-end';
  station: string;
  fareSystem: FareSystemId;
  fare: number;
  final: boolean;
}

export type Step = RideStep | ChangeStep | WalkStep | TicketStartStep | TicketEndStep;

export interface Ticket {
  index: number;
  fareSystem: FareSystemId;
  from: string;
  to: string;
  fare: number;
}

export interface Journey {
  objective: Objective;
  dayType: DayType;
  origin: string;
  destination: string;
  /** Total standard adult fare in ₹, summed across every ticket. */
  fare: number;
  /** Estimated door-to-platform-to-door time in seconds (see rideSec/waitSec/walkSec). */
  timeSec: number;
  rideSec: number;
  waitSec: number;
  walkSec: number;
  /** Line changes + separate-ticket transfers. */
  changes: number;
  lineChanges: number;
  transfers: number;
  tickets: Ticket[];
  steps: Step[];
}

export interface CompiledWalk {
  a: number;
  b: number;
  seconds: number;
  kind: string;
  label: string;
}

export interface Network {
  data: RawDataset;
  stations: RawStation[];
  stationIndexById: Map<string, number>;
  stationById: Map<string, RawStation>;
  lines: RawLine[];
  lineIndexById: Map<string, number>;
  lineById: Map<string, RawLine>;
  /** Stations that belong to each fare system, ordered by the fare system's local index. */
  fsStations: Record<FareSystemId, RawStation[]>;
  /** station id -> local index inside the fare system's station list. */
  fsLocalIndex: Record<FareSystemId, Map<string, number>>;
  /** Flattened square fare tables (local index × local index) for each day type. */
  tables: Record<DayType, Record<FareSystemId, Uint16Array>>;
  /** station index -> line indexes serving it. */
  stationLines: number[][];
  walks: CompiledWalk[];
}
