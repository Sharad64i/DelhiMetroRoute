import type { Journey, Objective } from './types';

export interface ObjectiveMeta {
  label: string;
  title: string;
  tagline: string;
  ranking: string;
  description: string;
}

export const OBJECTIVE_META: Record<Objective, ObjectiveMeta> = {
  cheapest: {
    label: 'Cheapest',
    title: 'Cheapest route',
    tagline: 'Lowest total fare',
    ranking: 'Fare → time → changes',
    description:
      'Ranks by lowest total fare first. If two options cost the same, it picks the faster one, then the one with fewer changes.',
  },
  fastest: {
    label: 'Fastest',
    title: 'Fastest route',
    tagline: 'Shortest estimated time',
    ranking: 'Time → fare → changes',
    description:
      'Ranks by shortest estimated journey time first. If two options take the same time, it picks the cheaper one, then the one with fewer changes.',
  },
  fewest: {
    label: 'Fewest changes',
    title: 'Fewest-changes route',
    tagline: 'Least switching',
    ranking: 'Changes → fare → time',
    description:
      'Ranks by fewest line changes and separate-ticket transfers first. If two options need the same number of changes, it picks the cheaper one, then the faster one.',
  },
};

export function journeySignature(journey: Journey): string {
  return JSON.stringify([
    journey.fare,
    journey.timeSec,
    journey.changes,
    journey.tickets.map((ticket) => [ticket.fareSystem, ticket.from, ticket.to, ticket.fare]),
    journey.steps,
  ]);
}
