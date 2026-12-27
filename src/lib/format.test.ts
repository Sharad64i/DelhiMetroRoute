import { describe, expect, it } from 'vitest';
import { formatDuration, formatDurationCompact, formatMinutesShort, formatRupees, formatStops, formatChanges, formatTickets, formatEffectiveDate, lineDisplayName } from './format';

describe('format helpers', () => {
  it('formats rupees with Indian grouping', () => {
    expect(formatRupees(0)).toBe('₹0');
    expect(formatRupees(54)).toBe('₹54');
    expect(formatRupees(1250)).toBe('₹1,250');
  });

  it('formats durations', () => {
    expect(formatDuration(0)).toBe('0 min');
    expect(formatDuration(30)).toBe('1 min');
    expect(formatDuration(300)).toBe('5 min');
    expect(formatDuration(45 * 60)).toBe('45 min');
    expect(formatDuration(72 * 60 + 20)).toBe('1 h 12 min');
    expect(formatDuration(3600)).toBe('1 h');
    expect(formatDurationCompact(72 * 60 + 20)).toBe('1h 12m');
    expect(formatMinutesShort(300)).toBe('5 min');
  });

  it('formats counts', () => {
    expect(formatStops(1)).toBe('1 stop');
    expect(formatStops(7)).toBe('7 stops');
    expect(formatChanges(1)).toBe('1 change');
    expect(formatChanges(2)).toBe('2 changes');
    expect(formatTickets(1)).toBe('1 ticket');
    expect(formatTickets(3)).toBe('3 tickets');
  });

  it('formats the effective date and line names', () => {
    expect(formatEffectiveDate('2026-12-28')).toBe('28 Dec 2026');
    expect(lineDisplayName({ id: 'rrts', name: 'Namo Bharat (RRTS)' })).toBe('Namo Bharat');
    expect(lineDisplayName({ id: 'magenta-ext', name: 'Magenta Line (extension)' })).toBe('Magenta Line (ext.)');
  });
});
