import { describe, expect, it } from 'vitest';
import { getNetwork, fareBetweenStations, fareByLocalIndex, dayTypeForDate } from './network';
import { compileRouter, planAll, planJourney, OBJECTIVES } from './router';
import { formatDuration, formatRupees } from './format';
import type { DayType, Journey, Objective } from './types';

const net = getNetwork();
const router = compileRouter(net);

function plan(o: string, d: string, day: DayType = 'weekday', objective: Objective = 'cheapest'): Journey {
  const j = planJourney(router, o, d, day, objective);
  if (!j) throw new Error(`No journey ${o} -> ${d}`);
  return j;
}

function all(o: string, d: string, day: DayType = 'weekday') {
  const res = planAll(router, o, d, day);
  if (!res) throw new Error(`No journey ${o} -> ${d}`);
  return res;
}

function rideSteps(j: Journey) {
  return j.steps.filter((s): s is Extract<Journey['steps'][number], { type: 'ride' }> => s.type === 'ride');
}

function walkSteps(j: Journey) {
  return j.steps.filter((s): s is Extract<Journey['steps'][number], { type: 'walk' }> => s.type === 'walk');
}

/** Every objective must be at least as good as the other two by its own lexicographic key. */
function expectObjectiveOrder(journeys: Record<Objective, Journey>): void {
  const c = journeys.cheapest;
  const f = journeys.fastest;
  const w = journeys.fewest;
  // Cheapest: min fare, then time, then changes.
  expect(c.fare).toBeLessThanOrEqual(f.fare);
  expect(c.fare).toBeLessThanOrEqual(w.fare);
  if (c.fare === f.fare) expect(c.timeSec).toBeLessThanOrEqual(f.timeSec);
  if (c.fare === w.fare) expect(c.timeSec).toBeLessThanOrEqual(w.timeSec);
  if (c.fare === w.fare && c.timeSec === w.timeSec) expect(c.changes).toBeLessThanOrEqual(w.changes);
  // Fastest: min time, then fare, then changes.
  expect(f.timeSec).toBeLessThanOrEqual(c.timeSec);
  expect(f.timeSec).toBeLessThanOrEqual(w.timeSec);
  if (f.timeSec === c.timeSec) expect(f.fare).toBeLessThanOrEqual(c.fare);
  if (f.timeSec === w.timeSec) expect(f.fare).toBeLessThanOrEqual(w.fare);
  if (f.timeSec === w.timeSec && f.fare === w.fare) expect(f.changes).toBeLessThanOrEqual(w.changes);
  // Fewest changes: min changes, then fare, then time.
  expect(w.changes).toBeLessThanOrEqual(c.changes);
  expect(w.changes).toBeLessThanOrEqual(f.changes);
  if (w.changes === c.changes) expect(w.fare).toBeLessThanOrEqual(c.fare);
  if (w.changes === f.changes) expect(w.fare).toBeLessThanOrEqual(f.fare);
  if (w.changes === f.changes && w.fare === f.fare) expect(w.timeSec).toBeLessThanOrEqual(f.timeSec);
}

/** Structural invariants that every reconstructed journey must satisfy. */
function expectValidJourney(j: Journey, origin: string, destination: string): void {
  expect(j.origin).toBe(origin);
  expect(j.destination).toBe(destination);
  expect(j.fare).toBe(j.tickets.reduce((sum, t) => sum + t.fare, 0));
  expect(j.timeSec).toBe(j.rideSec + j.waitSec + j.walkSec);
  expect(j.changes).toBe(j.lineChanges + j.transfers);
  expect(j.transfers).toBe(j.tickets.length - 1);
  const starts = j.steps.filter((s) => s.type === 'ticket-start');
  const ends = j.steps.filter((s) => s.type === 'ticket-end');
  expect(starts).toHaveLength(j.tickets.length);
  expect(ends).toHaveLength(j.tickets.length);
  expect(j.tickets.length).toBeGreaterThanOrEqual(1);
  // Steps begin with an optional access walk and end with an optional final walk.
  const first = j.steps[0];
  const last = j.steps[j.steps.length - 1];
  expect(['walk', 'ticket-start']).toContain(first.type);
  expect(['walk', 'ticket-end']).toContain(last.type);
  if (first.type === 'walk') expect(first.from).toBe(origin);
  if (last.type === 'walk') {
    expect(last.to).toBe(destination);
  } else if (last.type === 'ticket-end') {
    expect(last.station).toBe(destination);
  } else {
    throw new Error(`Unexpected final step type: ${last.type}`);
  }
  // Ticket totals line up with ticket-end steps.
  j.tickets.forEach((ticket, i) => {
    const start = starts[i];
    const end = ends[i];
    if (start.type !== 'ticket-start' || end.type !== 'ticket-end') throw new Error('unreachable');
    expect(start.fareSystem).toBe(ticket.fareSystem);
    expect(ticket.fareSystem).toBe(end.fareSystem);
    expect(end.fare).toBe(ticket.fare);
    expect(end.station).toBe(ticket.to);
    expect(start.station).toBe(ticket.from);
    expect(end.final).toBe(i === j.tickets.length - 1);
  });
  // Ride legs are contiguous and their times add up.
  const rides = rideSteps(j);
  expect(rides.reduce((sum, r) => sum + r.seconds, 0)).toBe(j.rideSec);
  for (const r of rides) {
    expect(r.stations.length).toBe(r.stops + 1);
    expect(r.stations[0]).toBe(r.from);
    expect(r.stations[r.stations.length - 1]).toBe(r.to);
  }
  // Wait accounting: one boarding wait per ticket + one per DMRC-style line change.
  const boardWait = net.data.meta.boardWaitSec;
  const changeWait = j.steps
    .filter((s): s is Extract<Journey['steps'][number], { type: 'change' }> => s.type === 'change')
    .reduce((sum, s) => sum + s.waitSec, 0);
  expect(j.waitSec).toBe(j.tickets.length * boardWait + changeWait);

  // Recompute every ticket fare from the public fare tables.
  for (const t of j.tickets) {
    let expected = 0;
    if (t.from !== t.to) {
      const a = net.fsLocalIndex[t.fareSystem].get(t.from);
      const b = net.fsLocalIndex[t.fareSystem].get(t.to);
      if (a === undefined || b === undefined) throw new Error(`ticket station not on ${t.fareSystem}`);
      expected = fareByLocalIndex(net, j.dayType, t.fareSystem, a, b);
    }
    expect(t.fare).toBe(expected);
  }
}

describe('dataset and fare tables', () => {
  it('loads all expected stations and lines', () => {
    expect(net.stations.length).toBe(298);
    expect(net.lines.length).toBe(13);
    expect(net.fsStations.dmrc.length).toBe(239);
    expect(net.fsStations.airport.length).toBe(7);
    expect(net.fsStations.rapid.length).toBe(11);
    expect(net.fsStations.aqua.length).toBe(21);
    expect(net.fsStations.rrts.length).toBe(23);
  });

  it('matches official DMRC fare slabs and Sunday mapping', () => {
    // Rajiv Chowk -> New Delhi (adjacent): ₹11 all days.
    expect(fareBetweenStations(net, 'weekday', 'dmrc', 'RCK', 'NDI')).toBe(11);
    expect(fareBetweenStations(net, 'holiday', 'dmrc', 'RCK', 'NDI')).toBe(11);
    // Rajiv Chowk -> Millennium City Centre (Gurugram): weekday ₹54, Sunday ₹43.
    expect(fareBetweenStations(net, 'weekday', 'dmrc', 'RCK', 'HCC')).toBe(54);
    expect(fareBetweenStations(net, 'holiday', 'dmrc', 'RCK', 'HCC')).toBe(43);
    // Rajiv Chowk -> Dwarka Sector 21: weekday ₹54, Sunday ₹43.
    expect(fareBetweenStations(net, 'weekday', 'dmrc', 'RCK', 'DSTO')).toBe(54);
    expect(fareBetweenStations(net, 'holiday', 'dmrc', 'RCK', 'DSTO')).toBe(43);
  });

  it('fills the DMRC matrix with valid slabs only, symmetric, and mapped on holidays', () => {
    const size = net.fsStations.dmrc.length;
    const weekday = net.tables.weekday.dmrc;
    const holiday = net.tables.holiday.dmrc;
    const map: Record<number, number> = { 11: 11, 21: 11, 32: 21, 43: 32, 54: 43, 64: 54 };
    for (let i = 0; i < size; i++) {
      expect(weekday[i * size + i]).toBe(0);
      for (let j = i + 1; j < size; j++) {
        const wd = weekday[i * size + j];
        expect([11, 21, 32, 43, 54, 64]).toContain(wd);
        expect(weekday[j * size + i]).toBe(wd);
        expect(holiday[i * size + j]).toBe(map[wd]);
        expect(holiday[j * size + i]).toBe(map[wd]);
      }
    }
  });

  it('uses official Airport Express, Rapid, Aqua and RRTS fares', () => {
    expect(fareBetweenStations(net, 'weekday', 'airport', 'NDI', 'APOT')).toBe(64);
    expect(fareBetweenStations(net, 'holiday', 'airport', 'NDI', 'APOT')).toBe(64);
    expect(fareBetweenStations(net, 'weekday', 'airport', 'NDI', 'DSTO')).toBe(64);
    expect(fareBetweenStations(net, 'weekday', 'airport', 'APOT', 'DSTO')).toBe(21);
    expect(fareBetweenStations(net, 'weekday', 'rapid', 'SKRP', 'S55')).toBe(31);
    expect(fareBetweenStations(net, 'weekday', 'rapid', 'BEL', 'S55')).toBe(35);
    expect(fareBetweenStations(net, 'holiday', 'rapid', 'BEL', 'S55')).toBe(35);
    expect(fareBetweenStations(net, 'weekday', 'rrts', 'rrts-sarai-kale-khan', 'rrts-modipuram')).toBe(210);
    expect(fareBetweenStations(net, 'holiday', 'rrts', 'rrts-sarai-kale-khan', 'rrts-modipuram')).toBe(210);
    // Aqua Line slabs by stations travelled: 2 stations (1 stop) = ₹15 weekday / ₹10 holiday.
    expect(fareBetweenStations(net, 'weekday', 'aqua', 'AQ-S51', 'AQ-S50')).toBe(15);
    expect(fareBetweenStations(net, 'holiday', 'aqua', 'AQ-S51', 'AQ-S50')).toBe(10);
    // 4 stations (3 stops) → ₹20 / ₹15.
    expect(fareBetweenStations(net, 'weekday', 'aqua', 'AQ-S51', 'AQ-S101')).toBe(20);
    expect(fareBetweenStations(net, 'holiday', 'aqua', 'AQ-S51', 'AQ-S101')).toBe(15);
    // 9 stations travelled from Sector 51 to Sector 142 (8 stops) → ₹30 / ₹20.
    expect(fareBetweenStations(net, 'weekday', 'aqua', 'AQ-S51', 'AQ-S142')).toBe(30);
    expect(fareBetweenStations(net, 'holiday', 'aqua', 'AQ-S51', 'AQ-S142')).toBe(20);
    // 21 stations (20 stops) → ₹50 / ₹40.
    expect(fareBetweenStations(net, 'weekday', 'aqua', 'AQ-S51', 'AQ-DEPOT')).toBe(50);
    expect(fareBetweenStations(net, 'holiday', 'aqua', 'AQ-S51', 'AQ-DEPOT')).toBe(40);
  });

  it('only changes weekday fares for DMRC and Aqua on holidays', () => {
    for (const fs of ['airport', 'rapid', 'rrts'] as const) {
      const size = net.fsStations[fs].length;
      for (let i = 0; i < size; i++) {
        for (let j = 0; j < size; j++) {
          expect(fareByLocalIndex(net, 'weekday', fs, i, j)).toBe(fareByLocalIndex(net, 'holiday', fs, i, j));
        }
      }
    }
  });

  it('auto-selects holiday fares on Sunday only', () => {
    expect(dayTypeForDate(new Date(2026, 11, 27))).toBe('holiday'); // Sunday
    expect(dayTypeForDate(new Date(2026, 11, 28))).toBe('weekday'); // Monday
    expect(dayTypeForDate(new Date(2027, 0, 2))).toBe('weekday'); // Saturday
  });

  it('has a fully connected station graph through lines, shared stations and walkways', () => {
    const adj: number[][] = net.stations.map(() => []);
    for (const line of net.lines) {
      for (const [a, b] of line.edges) {
        const ia = net.stationIndexById.get(a) as number;
        const ib = net.stationIndexById.get(b) as number;
        adj[ia].push(ib);
        adj[ib].push(ia);
      }
    }
    for (const w of net.walks) {
      adj[w.a].push(w.b);
      adj[w.b].push(w.a);
    }
    // Shared stations are a single node here, so this also covers same-station transfers.
    const seen = new Set<number>([0]);
    const stack = [0];
    while (stack.length) {
      const u = stack.pop() as number;
      for (const v of adj[u]) {
        if (!seen.has(v)) {
          seen.add(v);
          stack.push(v);
        }
      }
    }
    expect(seen.size).toBe(net.stations.length);
  });
});

describe('journey planning basics', () => {
  it('plans a simple single-line DMRC trip', () => {
    const j = plan('RCK', 'HCC');
    expect(j.fare).toBe(54);
    expect(j.changes).toBe(0);
    expect(j.tickets).toHaveLength(1);
    expect(j.tickets[0]).toMatchObject({ fareSystem: 'dmrc', from: 'RCK', to: 'HCC', fare: 54 });
    const rides = rideSteps(j);
    expect(rides).toHaveLength(1);
    expect(rides[0].lineId).toBe('yellow');
    expect(rides[0].from).toBe('RCK');
    expect(rides[0].to).toBe('HCC');
    expect(rides[0].stops).toBe(21);
    expect(j.waitSec).toBe(300);
    expect(j.timeSec).toBe(j.rideSec + 300);
    expectValidJourney(j, 'RCK', 'HCC');
  });

  it('charges DMRC holiday fares when the holiday day type is selected', () => {
    const weekday = plan('RCK', 'HCC', 'weekday');
    const holiday = plan('RCK', 'HCC', 'holiday');
    expect(weekday.fare).toBe(54);
    expect(holiday.fare).toBe(43);
    expect(holiday.timeSec).toBe(weekday.timeSec);
    expectValidJourney(holiday, 'RCK', 'HCC');
  });

  it('returns a zero-cost journey when origin equals destination', () => {
    const j = all('RCK', 'RCK');
    for (const objective of OBJECTIVES) {
      expect(j[objective].fare).toBe(0);
      expect(j[objective].timeSec).toBe(0);
      expect(j[objective].changes).toBe(0);
      expect(j[objective].tickets).toHaveLength(0);
      expect(j[objective].steps).toHaveLength(0);
    }
  });

  it('returns null for unknown stations', () => {
    expect(planJourney(router, 'RCK', 'NOPE', 'weekday', 'cheapest')).toBeNull();
    expect(planAll(router, 'NOPE', 'RCK', 'weekday')).toBeNull();
  });

  it('adds a 5-minute wait and one change for intra-DMRC line changes (one ticket)', () => {
    // Kashmere Gate -> Terminal 1-IGI Airport: Yellow to Hauz Khas, change to Magenta.
    const j = plan('KG', 'IGDA');
    expect(j.tickets).toHaveLength(1);
    expect(j.tickets[0].fare).toBe(54);
    expect(j.changes).toBe(1);
    expect(j.lineChanges).toBe(1);
    expect(j.transfers).toBe(0);
    expect(j.waitSec).toBe(600);
    expect(j.timeSec).toBe(j.rideSec + 600);
    const changes = j.steps.filter((s) => s.type === 'change');
    expect(changes).toHaveLength(1);
    if (changes[0].type !== 'change') throw new Error('unreachable');
    expect(changes[0].station).toBe('HKS');
    expect(changes[0].fromLineId).toBe('yellow');
    expect(changes[0].toLineId).toBe('magenta');
    expect(rideSteps(j).map((r) => r.lineId)).toEqual(['yellow', 'magenta']);
    expectValidJourney(j, 'KG', 'IGDA');
  });

  it('models the Dhaula Kuan FOB as a 15-minute walk between DMRC and Airport Express tickets', () => {
    // Lajpat Nagar -> Delhi Aerocity: Pink to Durgabai Deshmukh South Campus, FOB to Dhaula Kuan, Airport Express.
    const j = plan('LJPN', 'DACY', 'weekday');
    expect(j.tickets.map((t) => [t.fareSystem, t.from, t.to, t.fare])).toEqual([
      ['dmrc', 'LJPN', 'DDSC', 32],
      ['airport', 'DKV', 'DACY', 21],
    ]);
    expect(j.fare).toBe(53);
    expect(j.changes).toBe(1);
    expect(j.transfers).toBe(1);
    const walks = walkSteps(j);
    expect(walks).toHaveLength(1);
    expect(walks[0]).toMatchObject({ from: 'DDSC', to: 'DKV', seconds: 900, kind: 'official' });
    expect(j.timeSec).toBe(j.rideSec + j.walkSec + 2 * 300);
    expectValidJourney(j, 'LJPN', 'DACY');
  });

  it('lets a trip start by walking over the FOB to the adjacent Airport Express station', () => {
    // Starting at Durgabai Deshmukh South Campus, walking to Dhaula Kuan needs only one Airport Express ticket.
    const j = plan('DDSC', 'DACY', 'weekday');
    expect(j.tickets.map((t) => [t.fareSystem, t.from, t.to, t.fare])).toEqual([['airport', 'DKV', 'DACY', 21]]);
    expect(j.fare).toBe(21);
    expect(j.changes).toBe(0);
    expect(j.transfers).toBe(0);
    const walks = walkSteps(j);
    expect(walks).toHaveLength(1);
    expect(walks[0]).toMatchObject({ from: 'DDSC', to: 'DKV', seconds: 900 });
    expect(j.steps[0].type).toBe('walk');
    expect(j.timeSec).toBe(j.rideSec + j.walkSec + 300);
    expectValidJourney(j, 'DDSC', 'DACY');
  });

  it('splits tickets at shared stations between DMRC and Airport Express', () => {
    // Rajiv Chowk -> Airport (T-3): Yellow to New Delhi (₹11) + Airport Express (₹64).
    const j = plan('RCK', 'APOT');
    expect(j.tickets.map((t) => [t.fareSystem, t.from, t.to, t.fare])).toEqual([
      ['dmrc', 'RCK', 'NDI', 11],
      ['airport', 'NDI', 'APOT', 64],
    ]);
    expect(j.fare).toBe(75);
    expect(j.changes).toBe(1);
    expect(j.lineChanges).toBe(0);
    expect(walkSteps(j)).toHaveLength(0);
    expect(j.timeSec).toBe(j.rideSec + 2 * 300);
    expectValidJourney(j, 'RCK', 'APOT');
  });

  it('transfers between DMRC and Rapid Metro at Sikanderpur with two tickets', () => {
    const j = plan('RCK', 'S55');
    expect(j.tickets.map((t) => [t.fareSystem, t.from, t.to, t.fare])).toEqual([
      ['dmrc', 'RCK', 'SKRP', 54],
      ['rapid', 'SKRP', 'S55', 31],
    ]);
    expect(j.fare).toBe(85);
    expect(j.changes).toBe(1);
    expect(walkSteps(j)).toHaveLength(0);
    expectValidJourney(j, 'RCK', 'S55');
  });
});

describe('separate-operator and walking transfers', () => {
  it('plans a DMRC -> Aqua Line trip via the Sector 52 walkway with two tickets', () => {
    const j = plan('RCK', 'AQ-S50', 'weekday');
    expect(j.tickets.map((t) => [t.fareSystem, t.from, t.to, t.fare])).toEqual([
      ['dmrc', 'RCK', 'SFTN', 43],
      ['aqua', 'AQ-S51', 'AQ-S50', 15],
    ]);
    expect(j.fare).toBe(58);
    expect(j.changes).toBe(1);
    const walks = walkSteps(j);
    expect(walks).toHaveLength(1);
    expect(walks[0]).toMatchObject({ from: 'SFTN', to: 'AQ-S51', seconds: 300, kind: 'estimated' });
    expect(rideSteps(j).map((r) => r.lineId)).toEqual(['blue', 'aqua']);
    expect(j.timeSec).toBe(j.rideSec + j.walkSec + 2 * 300);
    expectValidJourney(j, 'RCK', 'AQ-S50');
  });

  it('uses Aqua holiday fares correctly on Sundays', () => {
    const weekday = plan('AQ-S50', 'AQ-DEPOT', 'weekday');
    const holiday = plan('AQ-S50', 'AQ-DEPOT', 'holiday');
    // AQ-S50 -> AQ-DEPOT is 20 stations (19 stops) → ₹50 weekday, ₹40 holiday.
    expect(weekday.fare).toBe(50);
    expect(holiday.fare).toBe(40);
    expectValidJourney(holiday, 'AQ-S50', 'AQ-DEPOT');
    const fromDelhi = plan('RCK', 'AQ-DEPOT', 'holiday');
    expect(fromDelhi.tickets.map((t) => [t.fareSystem, t.fare])).toEqual([
      ['dmrc', 32],
      ['aqua', 40],
    ]);
  });

  it('lets the Sector 51 Aqua station be reached on foot from Sector 52 without an Aqua ticket', () => {
    const j = plan('RCK', 'AQ-S51', 'weekday');
    expect(j.tickets.map((t) => [t.fareSystem, t.from, t.to, t.fare])).toEqual([['dmrc', 'RCK', 'SFTN', 43]]);
    expect(j.fare).toBe(43);
    expect(j.changes).toBe(0);
    const walks = walkSteps(j);
    expect(walks).toHaveLength(1);
    expect(walks[0]).toMatchObject({ from: 'SFTN', to: 'AQ-S51', seconds: 300 });
    expect(j.steps[j.steps.length - 1].type).toBe('walk');
    expect(j.timeSec).toBe(j.rideSec + j.walkSec + 300);
    expectValidJourney(j, 'RCK', 'AQ-S51');
  });

  it('plans DMRC -> Namo Bharat RRTS trips across each interchange walkway', () => {
    // Starting at Anand Vihar ISBT: walk to the RRTS station and buy one RRTS ticket.
    const j = plan('AVIT', 'rrts-modipuram');
    expect(j.tickets).toHaveLength(1);
    expect(j.tickets[0]).toMatchObject({ fareSystem: 'rrts', from: 'rrts-anand-vihar', to: 'rrts-modipuram', fare: 180 });
    expect(j.changes).toBe(0);
    const walks = walkSteps(j);
    expect(walks).toHaveLength(1);
    expect(walks[0]).toMatchObject({ from: 'AVIT', to: 'rrts-anand-vihar', seconds: 300 });
    expect(j.steps[0].type).toBe('walk');
    expectValidJourney(j, 'AVIT', 'rrts-modipuram');

    // Rajiv Chowk -> Modipuram: Blue Line to Anand Vihar ISBT, walk, RRTS from Anand Vihar.
    const fromDelhi = plan('RCK', 'rrts-modipuram');
    expect(fromDelhi.tickets.map((t) => [t.fareSystem, t.from, t.to, t.fare])).toEqual([
      ['dmrc', 'RCK', 'AVIT', 32],
      ['rrts', 'rrts-anand-vihar', 'rrts-modipuram', 180],
    ]);
    expect(walkSteps(fromDelhi)[0]).toMatchObject({ from: 'AVIT', to: 'rrts-anand-vihar', seconds: 300 });
    expect(fromDelhi.changes).toBe(1);
    expect(fromDelhi.fare).toBe(212);
    expectValidJourney(fromDelhi, 'RCK', 'rrts-modipuram');
  });

  it('allows a DMRC station next to an RRTS station to finish with a short walk instead of an RRTS ticket', () => {
    // New Ashok Nagar (DMRC Blue Line) -> New Ashok Nagar RRTS station.
    const j = plan('RCK', 'rrts-new-ashok-nagar');
    expect(j.tickets).toHaveLength(1);
    expect(j.tickets[0].fareSystem).toBe('dmrc');
    expect(j.tickets[0].to).toBe('NAGR');
    expect(j.tickets[0].fare).toBe(32);
    expect(j.changes).toBe(0);
    const walks = walkSteps(j);
    expect(walks).toHaveLength(1);
    expect(walks[0]).toMatchObject({ from: 'NAGR', to: 'rrts-new-ashok-nagar', seconds: 300 });
    expect(j.steps[j.steps.length - 1].type).toBe('walk');
    expectValidJourney(j, 'RCK', 'rrts-new-ashok-nagar');
  });

  it('combines Aqua, DMRC and RRTS across the Sector 52 and New Ashok Nagar / Anand Vihar interchanges', () => {
    // Cheapest from Noida Sector 51: walk to Sector 52, Blue Line to Anand Vihar, RRTS to Ghaziabad.
    const cheapest = plan('AQ-S51', 'rrts-ghaziabad', 'weekday', 'cheapest');
    expect(cheapest.tickets.map((t) => [t.fareSystem, t.from, t.to, t.fare])).toEqual([
      ['dmrc', 'SFTN', 'AVIT', 43],
      ['rrts', 'rrts-anand-vihar', 'rrts-ghaziabad', 40],
    ]);
    expect(cheapest.fare).toBe(83);
    expect(cheapest.changes).toBe(1);
    expect(cheapest.steps[0].type).toBe('walk');
    expect(walkSteps(cheapest).map((w) => `${w.from}>${w.to}`)).toEqual(['AQ-S51>SFTN', 'AVIT>rrts-anand-vihar']);
    expectValidJourney(cheapest, 'AQ-S51', 'rrts-ghaziabad');

    // Fastest boards RRTS at New Ashok Nagar (after a shorter Blue Line ride), costing more.
    const fastest = plan('AQ-S51', 'rrts-ghaziabad', 'weekday', 'fastest');
    expect(fastest.tickets.map((t) => [t.fareSystem, t.from, t.to, t.fare])).toEqual([
      ['dmrc', 'SFTN', 'NAGR', 32],
      ['rrts', 'rrts-new-ashok-nagar', 'rrts-ghaziabad', 60],
    ]);
    expect(fastest.fare).toBe(92);
    expect(fastest.timeSec).toBeLessThan(cheapest.timeSec);
    expectValidJourney(fastest, 'AQ-S51', 'rrts-ghaziabad');
  });
});

describe('objectives and tie-breaking', () => {
  const pairs: Array<[string, string]> = [
    ['RCK', 'HCC'],
    ['LJPN', 'APOT'],
    ['RCK', 'APOT'],
    ['RCK', 'AQ-S50'],
    ['RCK', 'AQ-S51'],
    ['AQ-S51', 'rrts-modipuram'],
    ['HCC', 'rrts-modipuram'],
    ['NBAA', 'S55'],
    ['BCGN', 'SKRP'],
    ['KG', 'IGDA'],
    ['SPBI', 'AQ-DEPOT'],
    ['DW', 'rrts-ghaziabad'],
    ['AQ-DEPOT', 'S55'],
    ['RCK', 'DSTO'],
    ['RCK', 'rrts-new-ashok-nagar'],
  ];

  for (const [o, d] of pairs) {
    it(`returns consistent optima for ${o} -> ${d} (weekday and holiday)`, () => {
      for (const day of ['weekday', 'holiday'] as const) {
        const res = all(o, d, day);
        expectObjectiveOrder(res);
        for (const objective of OBJECTIVES) {
          const j = res[objective];
          expectValidJourney(j, o, d);
          // Planning the same objective again must give the same metrics and route.
          const again = plan(o, d, day, objective);
          expect(again.fare).toBe(j.fare);
          expect(again.timeSec).toBe(j.timeSec);
          expect(again.changes).toBe(j.changes);
          expect(again.steps).toEqual(j.steps);
        }
      }
    });
  }

  it('trades fare for time between Cheapest and Fastest (Rajiv Chowk -> Dwarka Sector 21)', () => {
    const res = all('RCK', 'DSTO', 'weekday');
    expect(res.cheapest.fare).toBe(54);
    expect(res.cheapest.changes).toBe(0);
    expect(res.cheapest.tickets.map((t) => t.fareSystem)).toEqual(['dmrc']);
    expect(res.fewest.changes).toBe(0);
    expect(res.fewest.fare).toBe(54);

    expect(res.fastest.fare).toBe(75);
    expect(res.fastest.changes).toBe(1);
    expect(res.fastest.tickets.map((t) => [t.fareSystem, t.from, t.to, t.fare])).toEqual([
      ['dmrc', 'RCK', 'NDI', 11],
      ['airport', 'NDI', 'DSTO', 64],
    ]);
    expect(res.fastest.timeSec).toBeLessThan(res.cheapest.timeSec);
    expect(res.cheapest.timeSec).toBe(3880); // 28 stops on Blue + 5 min wait
    expect(res.fastest.timeSec).toBe(1908);
  });

  it('accepts one more change to save time when Changes is not the priority (Aqua Depot -> Sector 55-56)', () => {
    const res = all('AQ-DEPOT', 'S55', 'weekday');
    // Every option costs the same ₹145 (Aqua ₹50 + DMRC ₹64 + Rapid ₹31).
    expect(res.cheapest.fare).toBe(145);
    expect(res.fastest.fare).toBe(145);
    expect(res.fewest.fare).toBe(145);
    expect(res.cheapest.changes).toBe(4); // 2 DMRC line changes + 2 ticket transfers
    expect(res.fastest.changes).toBe(4);
    expect(res.fastest.timeSec).toBe(9099);
    expect(res.fewest.changes).toBe(3); // 1 DMRC line change + 2 ticket transfers
    expect(res.fewest.timeSec).toBe(9608);
    expect(res.cheapest.timeSec).toBe(res.fastest.timeSec);
    // Fewest changes takes Blue + Yellow across DMRC (1 line change) before Rapid Metro.
    expect(rideSteps(res.fewest).map((r) => r.lineId)).toEqual(['aqua', 'blue', 'yellow', 'rapid']);
  });

  it('lets the day type change which ticket wins (New Delhi -> Dwarka Sector 21)', () => {
    const weekday = all('NDI', 'DSTO', 'weekday');
    // Weekday: the direct Airport Express ticket (₹64, 24 min, no changes) wins every objective.
    for (const objective of OBJECTIVES) {
      expect(weekday[objective].fare).toBe(64);
      expect(weekday[objective].tickets.map((t) => t.fareSystem)).toEqual(['airport']);
      expect(weekday[objective].changes).toBe(0);
      expect(weekday[objective].timeSec).toBe(1462);
    }

    const holiday = all('NDI', 'DSTO', 'holiday');
    // Holiday: DMRC's Sunday fare (₹54, one change at Rajiv Chowk) is cheaper but much slower.
    expect(holiday.cheapest.fare).toBe(54);
    expect(holiday.cheapest.tickets.map((t) => t.fareSystem)).toEqual(['dmrc']);
    expect(holiday.cheapest.changes).toBe(1);
    expect(holiday.cheapest.timeSec).toBe(4326);
    // Fastest and fewest changes still take the direct Airport Express.
    expect(holiday.fastest.fare).toBe(64);
    expect(holiday.fastest.timeSec).toBe(1462);
    expect(holiday.fewest.changes).toBe(0);
    expect(holiday.fewest.tickets.map((t) => t.fareSystem)).toEqual(['airport']);
    expect(holiday.fastest.changes).toBe(0);
    expectValidJourney(holiday.cheapest, 'NDI', 'DSTO');
  });
});

describe('formatting helpers', () => {
  it('formats fares and durations', () => {
    expect(formatRupees(54)).toBe('₹54');
    expect(formatRupees(1250)).toBe('₹1,250');
    expect(formatDuration(0)).toBe('0 min');
    expect(formatDuration(30)).toBe('1 min');
    expect(formatDuration(45 * 60)).toBe('45 min');
    expect(formatDuration(72.4 * 60)).toBe('1 h 12 min');
  });
});
