import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { Network, RawStation } from '../lib/types';
import { searchStations } from '../lib/search';
import { lineDisplayName } from '../lib/format';
import { RouteEndIcon, RouteStartIcon, SearchIcon } from './icons';

interface StationPickerProps {
  net: Network;
  station: RawStation;
  label: string;
  variant: 'origin' | 'destination';
  onSelect: (station: RawStation) => void;
}

export function StationPicker({ net, station, label, variant, onSelect }: StationPickerProps) {
  const inputId = useId();
  const listboxId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(station.name);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);

  const hits = useMemo(() => searchStations(net, query, 8), [net, query]);
  const activeIndex = hits.length === 0 ? -1 : Math.min(highlight, hits.length - 1);

  // Keep the visible text in sync when the parent changes the station (swap, example).
  useEffect(() => {
    setQuery(station.name);
    setOpen(false);
  }, [station.id, station.name]);

  const choose = (next: RawStation) => {
    setOpen(false);
    setQuery(next.name);
    setHighlight(0);
    onSelect(next);
    // Dismiss the software keyboard on phones after a choice.
    inputRef.current?.blur();
  };

  const handleFocus = () => {
    setOpen(true);
    setQuery(station.name);
    const existing = searchStations(net, station.name, 8).findIndex((hit) => hit.station.id === station.id);
    setHighlight(existing >= 0 ? existing : 0);
    // Select the current name so typing immediately replaces it.
    window.requestAnimationFrame(() => inputRef.current?.select());
  };

  const handleBlur = () => {
    setOpen(false);
    setQuery(station.name);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setHighlight(0);
      } else if (hits.length > 0) {
        setHighlight((activeIndex + 1) % hits.length);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (open && hits.length > 0) {
        setHighlight((activeIndex - 1 + hits.length) % hits.length);
      }
    } else if (event.key === 'Enter') {
      if (open && activeIndex >= 0) {
        event.preventDefault();
        choose(hits[activeIndex].station);
      }
    } else if (event.key === 'Escape') {
      if (open) {
        event.preventDefault();
        setOpen(false);
        setQuery(station.name);
      }
    } else if (event.key === 'Tab') {
      setOpen(false);
      setQuery(station.name);
    }
  };

  const MarkerIcon = variant === 'origin' ? RouteStartIcon : RouteEndIcon;

  return (
    <div className={`station-field station-field--${variant}${open ? ' is-open' : ''}`}>
      <label className="station-label" htmlFor={inputId}>
        <MarkerIcon size={15} />
        {label}
      </label>
      <div className="station-control">
        <input
          ref={inputRef}
          id={inputId}
          className="station-input"
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-activedescendant={open && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined}
          aria-label={`${label} station`}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder={variant === 'origin' ? 'Search starting station…' : 'Search destination…'}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setHighlight(0);
          }}
          onFocus={handleFocus}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
        />
        <span className="station-control-icon" aria-hidden="true">
          <SearchIcon size={18} />
        </span>
      </div>

      {open && (
        <div className="station-menu">
          {hits.length === 0 ? (
            <p className="station-empty" role="status">
              No stations match <strong>“{query.trim() || query}”</strong>. Try an English or Hindi name,
              or a station code like RCK.
            </p>
          ) : (
            <>
              {query.trim() === '' && <p className="station-menu-caption">Popular stations</p>}
              <ul id={listboxId} role="listbox" aria-label={`${label} station suggestions`} className="station-list">
                {hits.map((hit, index) => {
                  const lineIndexes = net.stationLines[net.stationIndexById.get(hit.station.id) as number] ?? [];
                  const active = index === activeIndex;
                  return (
                    <li
                      key={hit.station.id}
                      id={`${listboxId}-opt-${index}`}
                      role="option"
                      aria-selected={active}
                      className={`station-option${active ? ' is-active' : ''}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => choose(hit.station)}
                      onMouseEnter={() => setHighlight(index)}
                    >
                      <span className="station-option-main">
                        <span className="station-option-name">{hit.station.name}</span>
                        {hit.station.hi && (
                          <span className="station-option-hi" lang="hi">
                            {hit.station.hi}
                          </span>
                        )}
                      </span>
                      <span className="station-option-lines">
                        {lineIndexes.map((lineIndex) => {
                          const line = net.lines[lineIndex];
                          return (
                            <span
                              key={line.id}
                              className="line-chip line-chip--sm"
                              style={{ backgroundColor: line.color, color: line.textColor }}
                            >
                              {lineDisplayName(line)}
                            </span>
                          );
                        })}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <p className="station-menu-hint" aria-hidden="true">
                <span>↑ ↓</span> move <span>Enter</span> select <span>Esc</span> close
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
