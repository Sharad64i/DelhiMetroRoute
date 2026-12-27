import { describe, expect, it } from 'vitest';
import { getNetwork } from './network';
import { POPULAR_STATIONS, searchStations } from './search';

const net = getNetwork();

function ids(query: string, limit = 8): string[] {
  return searchStations(net, query, limit).map((h) => h.station.id);
}

describe('station search', () => {
  it('shows popular stations for an empty query', () => {
    const hits = searchStations(net, '   ');
    expect(hits.map((h) => h.station.id)).toEqual(POPULAR_STATIONS);
  });

  it('finds stations by exact or partial English name', () => {
    expect(ids('Rajiv Chowk')[0]).toBe('RCK');
    expect(ids('rajiv')[0]).toBe('RCK');
    expect(ids('dwarka sector 21')[0]).toBe('DSTO');
    expect(ids('Millennium City Centre')[0]).toBe('HCC');
    expect(ids('noida sector 51')[0]).toBe('AQ-S51');
    expect(ids('terminal 1')[0]).toBe('IGDA');
  });

  it('finds stations by older names and common aliases', () => {
    expect(ids('HUDA City Centre')[0]).toBe('HCC');
    expect(ids('Pitampura')[0]).toBe('PTP');
    expect(ids('Mayur Vihar Pocket 1')[0]).toBe('MVPO');
    expect(ids('Noida Sector 52')[0]).toBe('SFTN');
    expect(ids('Sector 52')[0]).toBe('SFTN');
    expect(ids('IGI Airport').slice(0, 2)).toContain('APOT');
  });

  it('finds stations by Hindi name', () => {
    expect(ids('राजीव चौक')[0]).toBe('RCK');
    expect(ids('नई दिल्ली')[0]).toBe('NDI');
    expect(ids('कश्मीरी गेट')[0]).toBe('KG');
    expect(ids('सराय काले खां').length).toBeGreaterThan(0);
  });

  it('finds stations by station code', () => {
    expect(ids('RCK')[0]).toBe('RCK');
    expect(ids('aq-s51')[0]).toBe('AQ-S51');
    expect(ids('rrts-modipuram')[0]).toBe('rrts-modipuram');
  });

  it('matches multi-word queries regardless of word order and punctuation', () => {
    const a = ids('sector 21 dwarka')[0];
    const b = ids('Dwarka, Sector-21')[0];
    expect(a).toBe('DSTO');
    expect(b).toBe('DSTO');
    expect(ids('airport t3')[0]).toBe('APOT');
  });

  it('returns both airport terminals for a broad "airport" search', () => {
    const top = ids('airport', 10);
    expect(top).toContain('APOT');
    expect(top).toContain('IGDA');
  });

  it('distinguishes similarly named stations', () => {
    expect(ids('Anand Vihar ISBT')[0]).toBe('AVIT');
    expect(ids('Anand Vihar RRTS')[0]).toBe('rrts-anand-vihar');
    expect(ids('New Delhi')[0]).toBe('NDI');
    expect(ids('New Ashok Nagar RRTS')[0]).toBe('rrts-new-ashok-nagar');
  });

  it('respects the limit and returns no hits for gibberish', () => {
    expect(searchStations(net, 'sector', 3)).toHaveLength(3);
    expect(ids('zzzzqqqq')).toEqual([]);
  });
});
