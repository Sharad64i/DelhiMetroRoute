import { useRef } from 'react';
import type { KeyboardEvent } from 'react';
import type { Objective } from '../lib/types';
import { OBJECTIVES, type JourneySet } from '../lib/router';

interface ResultCardsProps {
  journeys: JourneySet;
  active: Objective;
  onSelect: (objective: Objective) => void;
}

const LABELS: Record<Objective, string> = {
  cheapest: 'Cheapest',
  fastest: 'Fastest',
  fewest: 'Fewest Changes',
};

export function ResultCards({ journeys, active, onSelect }: ResultCardsProps) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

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
    <div className="route-options" role="tablist" aria-label="Route options">
      {OBJECTIVES.map((objective, index) => {
        const selected = objective === active;
        return (
          <button
            key={objective}
            ref={(element) => {
              tabRefs.current[index] = element;
            }}
            id={`route-tab-${objective}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls="journey-panel"
            tabIndex={selected ? 0 : -1}
            className={`route-option${selected ? ' is-selected' : ''}`}
            onClick={() => onSelect(objective)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            <span className="route-option-label">{LABELS[objective]}</span>
            <span className="route-option-meta">
              {objective === 'cheapest' && `₹${journeys[objective].fare}`}
              {objective === 'fastest' && formatCompact(journeys[objective].timeSec)}
              {objective === 'fewest' && `${journeys[objective].changes} change${journeys[objective].changes === 1 ? '' : 's'}`}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function formatCompact(seconds: number): string {
  const totalMinutes = seconds <= 0 ? 0 : Math.max(1, Math.round(seconds / 60));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours} hr` : `${hours} hr ${minutes} min`;
}
