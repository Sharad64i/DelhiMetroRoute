import type { RawLine } from './types';

export interface Point { x: number; y: number; }
export interface MapStation { id: string; x: number; y: number; }

/**
 * Schematic (not geographic) polylines for each line. Stations are placed in
 * line order along these paths. Shared stations keep the first position assigned.
 * Coordinates are in a 1200x1500 SVG viewBox.
 */
export const LINE_PATHS: Record<string, Point[]> = {
  red: [
    { x: 235, y: 145 }, { x: 330, y: 145 }, { x: 430, y: 145 }, { x: 520, y: 145 },
    { x: 620, y: 165 }, { x: 700, y: 210 }, { x: 760, y: 250 }, { x: 830, y: 280 },
    { x: 900, y: 300 }, { x: 970, y: 315 }, { x: 1040, y: 325 }, { x: 1110, y: 335 },
  ],
  yellow: [
    { x: 300, y: 70 }, { x: 360, y: 95 }, { x: 430, y: 120 }, { x: 500, y: 145 },
    { x: 560, y: 170 }, { x: 610, y: 200 }, { x: 640, y: 240 }, { x: 640, y: 290 },
    { x: 640, y: 340 }, { x: 620, y: 390 }, { x: 600, y: 430 }, { x: 585, y: 470 },
    { x: 575, y: 520 }, { x: 565, y: 575 }, { x: 555, y: 635 }, { x: 545, y: 700 },
    { x: 535, y: 760 }, { x: 525, y: 825 }, { x: 515, y: 890 }, { x: 505, y: 955 },
    { x: 495, y: 1015 }, { x: 485, y: 1075 }, { x: 475, y: 1135 },
  ],
  blue: [
    { x: 70, y: 520 }, { x: 120, y: 500 }, { x: 170, y: 480 }, { x: 220, y: 470 },
    { x: 280, y: 465 }, { x: 340, y: 460 }, { x: 400, y: 455 }, { x: 460, y: 445 },
    { x: 520, y: 440 }, { x: 585, y: 430 }, { x: 640, y: 420 }, { x: 700, y: 405 },
    { x: 760, y: 390 }, { x: 800, y: 365 }, { x: 835, y: 330 }, { x: 860, y: 355 },
    { x: 890, y: 390 }, { x: 920, y: 425 }, { x: 950, y: 455 }, { x: 980, y: 455 },
    { x: 1010, y: 455 }, { x: 1040, y: 455 }, { x: 1070, y: 455 }, { x: 1100, y: 455 },
    { x: 1130, y: 455 }, { x: 1160, y: 455 },
  ],
  // Branch from Yamuna Bank to Vaishali (handled as separate path segment in layout builder)
  blue_vaishali: [
    { x: 800, y: 365 }, { x: 845, y: 340 }, { x: 890, y: 315 }, { x: 940, y: 290 },
    { x: 990, y: 270 }, { x: 1040, y: 255 }, { x: 1090, y: 245 }, { x: 1140, y: 235 },
  ],
  green: [
    { x: 165, y: 260 }, { x: 200, y: 285 }, { x: 235, y: 310 }, { x: 270, y: 340 },
    { x: 305, y: 370 }, { x: 340, y: 400 }, { x: 375, y: 430 }, { x: 410, y: 445 },
    { x: 445, y: 455 }, { x: 480, y: 455 }, { x: 520, y: 455 }, { x: 560, y: 440 },
    { x: 585, y: 430 },
  ],
  green_branch: [
    { x: 340, y: 400 }, { x: 320, y: 430 }, { x: 300, y: 460 }, { x: 280, y: 490 },
  ],
  violet: [
    { x: 700, y: 210 }, { x: 705, y: 250 }, { x: 710, y: 290 }, { x: 715, y: 330 },
    { x: 730, y: 365 }, { x: 745, y: 400 }, { x: 745, y: 445 }, { x: 745, y: 490 },
    { x: 740, y: 535 }, { x: 730, y: 575 }, { x: 720, y: 620 }, { x: 710, y: 665 },
    { x: 700, y: 710 }, { x: 700, y: 755 }, { x: 710, y: 800 }, { x: 725, y: 845 },
    { x: 740, y: 890 }, { x: 755, y: 935 }, { x: 770, y: 980 }, { x: 785, y: 1025 },
    { x: 800, y: 1070 }, { x: 815, y: 1115 }, { x: 830, y: 1160 },
  ],
  pink: [
    { x: 300, y: 210 }, { x: 360, y: 210 }, { x: 420, y: 210 }, { x: 480, y: 210 },
    { x: 540, y: 210 }, { x: 600, y: 225 }, { x: 640, y: 255 }, { x: 660, y: 290 },
    { x: 700, y: 330 }, { x: 760, y: 365 }, { x: 820, y: 365 }, { x: 860, y: 355 },
    { x: 890, y: 390 }, { x: 900, y: 430 }, { x: 890, y: 470 }, { x: 860, y: 500 },
    { x: 820, y: 525 }, { x: 780, y: 545 }, { x: 740, y: 555 }, { x: 700, y: 560 },
    { x: 650, y: 555 }, { x: 600, y: 545 }, { x: 555, y: 530 }, { x: 510, y: 510 },
    { x: 470, y: 490 }, { x: 430, y: 470 }, { x: 390, y: 450 }, { x: 350, y: 430 },
    { x: 320, y: 400 }, { x: 300, y: 360 }, { x: 285, y: 320 }, { x: 280, y: 280 },
    { x: 285, y: 240 }, { x: 300, y: 210 },
  ],
  magenta: [
    { x: 160, y: 640 }, { x: 220, y: 640 }, { x: 280, y: 640 }, { x: 340, y: 640 },
    { x: 400, y: 640 }, { x: 460, y: 640 }, { x: 510, y: 630 }, { x: 555, y: 635 },
    { x: 600, y: 640 }, { x: 650, y: 640 }, { x: 700, y: 645 }, { x: 745, y: 650 },
    { x: 790, y: 640 }, { x: 835, y: 620 }, { x: 875, y: 595 }, { x: 910, y: 565 },
    { x: 940, y: 530 }, { x: 960, y: 495 }, { x: 975, y: 470 }, { x: 980, y: 455 },
  ],
  'magenta-ext': [
    { x: 980, y: 455 }, { x: 990, y: 420 }, { x: 1005, y: 385 }, { x: 1025, y: 350 },
  ],
  grey: [
    { x: 70, y: 520 }, { x: 90, y: 560 }, { x: 110, y: 600 }, { x: 130, y: 640 },
  ],
  airport: [
    { x: 640, y: 340 }, { x: 560, y: 390 }, { x: 470, y: 455 }, { x: 380, y: 510 },
    { x: 280, y: 560 }, { x: 180, y: 560 }, { x: 70, y: 520 },
  ],
  rapid: [
    { x: 535, y: 760 }, { x: 500, y: 785 }, { x: 470, y: 810 }, { x: 445, y: 835 },
    { x: 425, y: 860 }, { x: 410, y: 885 },
  ],
  aqua: [
    { x: 1095, y: 495 }, { x: 1085, y: 535 }, { x: 1075, y: 575 }, { x: 1065, y: 615 },
    { x: 1055, y: 655 }, { x: 1045, y: 695 }, { x: 1035, y: 735 }, { x: 1025, y: 775 },
    { x: 1015, y: 815 }, { x: 1005, y: 855 }, { x: 995, y: 895 }, { x: 985, y: 935 },
    { x: 975, y: 975 }, { x: 965, y: 1015 }, { x: 955, y: 1055 },
  ],
  rrts: [
    { x: 840, y: 500 }, { x: 900, y: 470 }, { x: 960, y: 430 }, { x: 1005, y: 390 },
    { x: 1040, y: 340 }, { x: 1070, y: 295 }, { x: 1095, y: 255 }, { x: 1115, y: 220 },
    { x: 1130, y: 185 }, { x: 1135, y: 150 }, { x: 1125, y: 115 }, { x: 1100, y: 85 },
  ],
};

// RRTS stations in order (for placing along rrts path)
export const RRTS_ORDER = [
  'rrts-sarai-kale-khan', 'rrts-new-ashok-nagar', 'rrts-anand-vihar',
  'rrts-sahibabad', 'rrts-ghaziabad', 'rrts-guldhar', 'rrts-duhai', 'rrts-duhai-depot',
  'rrts-murad-nagar', 'rrts-modi-nagar-south', 'rrts-modi-nagar-north', 'rrts-meerut-south',
  'rrts-partapur', 'rrts-rithani', 'rrts-shatabdi-nagar', 'rrts-brahampuri', 'rrts-meerut-central',
  'rrts-bhaisali', 'rrts-begumpul', 'rrts-mes-colony', 'rrts-daurli', 'rrts-meerut-north', 'rrts-modipuram',
];

export const AQUA_ORDER = [
  'AQ-S51','AQ-S50','AQ-S76','AQ-S101','AQ-S81','AQ-NSEZ','AQ-S83','AQ-S137','AQ-S142','AQ-S143','AQ-S144','AQ-S145','AQ-S146','AQ-S147','AQ-S148','AQ-KP2','AQ-PARI','AQ-ALPHA1','AQ-DELTA1','AQ-GNIDA','AQ-DEPOT'
];

export const RAPID_ORDER = ['SKRP','PH1','SUL','S53','AIT','S55','DL2','DL3','MAL','GAT','BEL'];

function pathOrderFrom(line: RawLine, start: string, end: string): string[] {
  const adj = new Map<string, string[]>();
  for (const [a, b] of line.edges) {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a)!.push(b);
    adj.get(b)!.push(a);
  }
  // BFS shortest path in station-graph (line is mostly linear)
  const q = [start];
  const prev = new Map<string, string | null>([[start, null]]);
  for (let qi = 0; qi < q.length; qi++) {
    const cur = q[qi];
    if (cur === end) break;
    for (const n of adj.get(cur) ?? []) {
      if (!prev.has(n)) { prev.set(n, cur); q.push(n); }
    }
  }
  if (!prev.has(end)) return [start];
  const out: string[] = [];
  let cur: string | null = end;
  while (cur) { out.push(cur); cur = prev.get(cur) ?? null; }
  out.reverse();
  return out;
}

function componentNodes(line: RawLine): string[] {
  const s = new Set<string>();
  for (const [a, b] of line.edges) { s.add(a); s.add(b); }
  return [...s];
}

function lerp(a: number, b: number, t: number) { return a + (b - a) * t; }

function pointAlongPath(path: Point[], t: number): Point {
  if (path.length === 0) return { x: 0, y: 0 };
  if (path.length === 1) return path[0];
  // compute total length
  const segLens: number[] = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const len = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    segLens.push(len);
    total += len;
  }
  if (total === 0) return path[0];
  let dist = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i < segLens.length; i++) {
    if (dist <= segLens[i] || i === segLens.length - 1) {
      const local = segLens[i] === 0 ? 0 : dist / segLens[i];
      return { x: lerp(path[i].x, path[i + 1].x, local), y: lerp(path[i].y, path[i + 1].y, local) };
    }
    dist -= segLens[i];
  }
  return path[path.length - 1];
}

function getLineStationOrder(line: RawLine): string[] {
  const adj = new Map<string, string[]>();
  for (const [a, b] of line.edges) {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a)!.push(b);
    adj.get(b)!.push(a);
  }
  const nodes = [...adj.keys()];
  if (nodes.length === 0) return [];
  // pick an endpoint (degree 1) if possible, else arbitrary start
  let start = nodes.find((n) => (adj.get(n) ?? []).length === 1) ?? nodes[0];
  // for loop (pink) prefer a stable start
  if (line.id === 'pink') start = 'MJPR'; // Majlis Park
  if (line.id === 'magenta') start = 'JPW';
  if (line.id === 'magenta-ext') start = 'RKMP';
  if (line.id === 'grey') start = 'DW';
  if (line.id === 'blue') start = 'DW';
  if (line.id === 'green') start = 'KNR';
  if (line.id === 'violet') start = 'KG';
  if (line.id === 'yellow') start = 'SPBI';
  if (line.id === 'red') start = 'RI';
  if (line.id === 'airport') start = 'NDI';
  if (line.id === 'rapid') start = 'SPRP';
  const order: string[] = [];
  const seen = new Set<string>();
  let prev = '';
  let cur = start;
  while (cur && !seen.has(cur)) {
    order.push(cur);
    seen.add(cur);
    const nexts = (adj.get(cur) ?? []).filter((n) => n !== prev);
    if (nexts.length === 0) break;
    // prefer not-yet-seen
    const next = nexts.find((n) => !seen.has(n)) ?? nexts[0];
    prev = cur;
    cur = next;
  }
  // if ring not closed in order, it's fine
  return order;
}

export function buildMapPositions(lines: RawLine[]): Map<string, Point> {
  const pos = new Map<string, Point>();

  const placeLine = (_lineId: string, order: string[], path: Point[]) => {
    if (order.length === 0) return;
    order.forEach((id, i) => {
      if (pos.has(id)) return;
      const t = order.length === 1 ? 0.5 : i / (order.length - 1);
      pos.set(id, pointAlongPath(path, t));
    });
  };

  // Place major structural lines first.
  for (const line of lines) {
    const order = getLineStationOrder(line);
    if (line.id === 'blue') {
      const main = pathOrderFrom(line, 'DSTO', 'NECC');
      const vaishali = pathOrderFrom(line, 'YB', 'VASI');
      placeLine('blue', main.length > 1 ? main : order, LINE_PATHS.blue);
      placeLine('blue_vaishali', vaishali.length > 1 ? vaishali : [], LINE_PATHS.blue_vaishali);
      for (const id of componentNodes(line)) {
        if (pos.has(id)) continue;
        const idx = order.indexOf(id);
        const t = order.length <= 1 ? 0.5 : Math.max(0, idx) / (order.length - 1);
        pos.set(id, pointAlongPath(LINE_PATHS.blue, t));
      }
      continue;
    }
    if (line.id === 'green') {
      const main = pathOrderFrom(line, 'KNR', 'ILOK');
      const branch = pathOrderFrom(line, 'APMN', 'BGSE');
      placeLine('green', main.length > 1 ? main : order, LINE_PATHS.green);
      placeLine('green_branch', branch.length > 1 ? branch : [], LINE_PATHS.green_branch);
      for (const id of componentNodes(line)) {
        if (pos.has(id)) continue;
        const idx = order.indexOf(id);
        const t = order.length <= 1 ? 0.5 : Math.max(0, idx) / (order.length - 1);
        pos.set(id, pointAlongPath(LINE_PATHS.green, t));
      }
      continue;
    }
    if (line.id === 'rapid') { placeLine('rapid', RAPID_ORDER, LINE_PATHS.rapid); for (const id of componentNodes(line)) { if (!pos.has(id)) pos.set(id, pointAlongPath(LINE_PATHS.rapid, 0.5)); } continue; }
    if (line.id === 'aqua') { placeLine('aqua', AQUA_ORDER, LINE_PATHS.aqua); for (const id of componentNodes(line)) { if (!pos.has(id)) pos.set(id, pointAlongPath(LINE_PATHS.aqua, 0.5)); } continue; }
    if (line.id === 'rrts') { placeLine('rrts', RRTS_ORDER.filter((id) => componentNodes(line).includes(id)), LINE_PATHS.rrts); for (const id of componentNodes(line)) { if (!pos.has(id)) pos.set(id, pointAlongPath(LINE_PATHS.rrts, 0.5)); } continue; }
    const path = LINE_PATHS[line.id];
    if (path) placeLine(line.id, order, path);
  }

  // Ensure all stations have a position (fallback).
  for (const line of lines) {
    for (const id of componentNodes(line)) {
      if (!pos.has(id)) pos.set(id, { x: 600, y: 700 });
    }
  }
  return pos;
}
