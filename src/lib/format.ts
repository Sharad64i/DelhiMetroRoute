import type { DayType, FareSystemId, RawLine } from './types';
import { FARE_SYSTEM_NAMES, fareVariesByDay } from './network';

const LINE_DISPLAY_NAMES: Record<string, string> = {
  red: 'Red Line',
  yellow: 'Yellow Line',
  blue: 'Blue Line',
  green: 'Green Line',
  violet: 'Violet Line',
  pink: 'Pink Line',
  magenta: 'Magenta Line',
  'magenta-ext': 'Magenta Line (ext.)',
  grey: 'Grey Line',
  airport: 'Airport Express',
  rapid: 'Rapid Metro',
  aqua: 'Aqua Line',
  rrts: 'Namo Bharat',
};

export function lineDisplayName(line: Pick<RawLine, 'id' | 'name'>): string {
  return LINE_DISPLAY_NAMES[line.id] ?? line.name;
}

export function formatRupees(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

/** Human duration, e.g. "45 min" or "1 h 12 min". */
export function formatDuration(seconds: number): string {
  const totalMinutes = seconds <= 0 ? 0 : Math.max(1, Math.round(seconds / 60));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

/** Compact duration for tight spots and comparison cards, e.g. "45 min" or "1h 12m". */
export function formatDurationCompact(seconds: number): string {
  const totalMinutes = seconds <= 0 ? 0 : Math.max(1, Math.round(seconds / 60));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}

export function formatStops(stops: number): string {
  return stops === 1 ? '1 stop' : `${stops} stops`;
}

export function formatChanges(changes: number): string {
  return changes === 1 ? '1 change' : `${changes} changes`;
}

export function formatTickets(count: number): string {
  return count === 1 ? '1 ticket' : `${count} tickets`;
}

/** "Mon–Sat fare", "Sun / holiday fare" or "Same all days" for a fare system. */
export function fareDayLabel(fs: FareSystemId, dayType: DayType): string {
  if (!fareVariesByDay(fs)) return 'Same all days';
  return dayType === 'weekday' ? 'Mon–Sat fare' : 'Sun / holiday fare';
}

/** "DMRC ticket", "Airport Express ticket", ... */
export function ticketName(fs: FareSystemId): string {
  return `${FARE_SYSTEM_NAMES[fs]} ticket`;
}

export function formatEffectiveDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  if (!y || !m || !d) return isoDate;
  return `${d} ${months[m - 1]} ${y}`;
}

export function formatMinutesShort(seconds: number): string {
  return `${Math.max(0, Math.round(seconds / 60))} min`;
}
