import { useRef } from 'react';
import type { KeyboardEvent } from 'react';
import type { Objective } from '../lib/types';
import { OBJECTIVES, type JourneySet } from '../lib/router';
import { OBJECTIVE_META, journeySignature } from '../lib/presentation';
import { formatDurationCompact, formatRupees } from '../lib/format';
import { BoltIcon, ChangesIcon, CheckIcon, RupeeIcon } from './icons';

interface ResultCardsProps {
  journeys: JourneySet;
  active: Objective;
  onSelect: (objective: Objective) => void;
}

const OBJECTIVE_ICONS = {
  cheapest: RupeeIcon,
  fastest: BoltIcon,
  fewest: ChangesIcon,
} as const;

export function ResultCards({ journeys, active, onSelect }: ResultCardsProps) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // A route that wins two or three categories is still shown in each tab; say so
  // rather than letting people wonder why the numbers match.
  const sameAs: Partial<Record<Objective, Objective>> = {};
  OBJECTIVES.forEach((objective, index) => {
    const signature = journeySignature(journeys[objective]);
    for (let earlier = 0; earlier < index; earlier++) {
      const other = OBJECTIVES[earlier];
      if (journeySignature(journeys[other]) === signature) {
        sameAs[objective] = other;
        break;
      }
    }
  });

  const focusTab = (index: number) => {
    const next = OBJECTIVES[index];
    onSelect(next);
    tabRefs.current[index]?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      focusTab((index + 1) % OBJECTIVES.length);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      focusTab((index - 1 + OBJECTIVES.length) % OBJECTIVES.length);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusTab(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusTab(OBJECTIVES.length - 1);
    }
  };

  return (
    <div className="result-cards" role="tablist" aria-label="Compare routes by priority">
      {OBJECTIVES.map((objective, index) => {
        const journey = journeys[objective];
        const meta = OBJECTIVE_META[objective];
        const Icon = OBJECTIVE_ICONS[objective];
        const selected = objective === active;
        const duplicate = sameAs[objective];
        const keyMetric = objective === 'cheapest' ? 'fare' : objective === 'fastest' ? 'time' : 'changes';
        return (
          <button
            key={objective}
            ref={(element) => {
              tabRefs.current[index] = element;
            }}
            id={`result-tab-${objective}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls="journey-panel"
            tabIndex={selected ? 0 : -1}
            className={`result-card result-card--${objective}${selected ? ' is-selected' : ''}`}
            onClick={() => onSelect(objective)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            <span className="result-card-head">
              <span className="result-card-icon" aria-hidden="true">
                <Icon size={19} />
              </span>
              <span className="result-card-titles">
                <span className="result-card-name">{meta.label}</span>
                <span className="result-card-tagline">{meta.tagline}</span>
              </span>
              <span className="result-card-check" aria-hidden="true">
                {selected && <CheckIcon size={15} strokeWidth={2.6} />}
              </span>
            </span>

            <span className="result-card-stats">
              <span className={`result-stat${keyMetric === 'fare' ? ' is-key' : ''}`}>
                <span className="result-stat-label">Fare</span>
                <strong className="result-stat-value">{formatRupees(journey.fare)}</strong>
              </span>
              <span className={`result-stat${keyMetric === 'time' ? ' is-key' : ''}`}>
                <span className="result-stat-label">Est. time</span>
                <strong className="result-stat-value">{formatDurationCompact(journey.timeSec)}</strong>
              </span>
              <span className={`result-stat${keyMetric === 'changes' ? ' is-key' : ''}`}>
                <span className="result-stat-label">Changes</span>
                <strong className="result-stat-value">{journey.changes}</strong>
              </span>
            </span>

            <span className="result-card-foot">
              {duplicate ? (
                <span className="result-card-same">Same route as {OBJECTIVE_META[duplicate].label}</span>
              ) : (
                <span className="result-card-tickets">
                  {journey.tickets.length === 1 ? '1 ticket' : `${journey.tickets.length} separate tickets`}
                </span>
              )}
              <span className="result-card-cta" aria-hidden="true">
                {selected ? 'Showing details' : 'View details'}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
