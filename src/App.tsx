import { useEffect, useMemo, useState } from 'react';
import { getNetwork, dayTypeForDate } from './lib/network';
import { compileRouter, planAll } from './lib/router';
import { lineDisplayName, formatDuration, formatEffectiveDate, formatMinutesShort, formatRupees, ticketName } from './lib/format';
import type { DayType, Journey, Objective, RawLine, RawStation, Step } from './lib/types';
import { StationPicker } from './components/StationPicker';
import { ResultCards } from './components/ResultCards';
import { BookmarkIcon, GitHubIcon, InfoIcon, MetroIcon, SettingsIcon, SwapIcon, XIcon } from './components/icons';

const net = getNetwork();
const router = compileRouter(net);

function stationName(id: string): string {
  return net.stationById.get(id)?.name ?? id;
}

function stationHindi(id: string): string {
  return net.stationById.get(id)?.hi ?? '';
}

function dayLabel(dayType: DayType): string {
  return dayType === 'weekday' ? 'Mon–Sat' : 'Sun / holiday';
}

function terminalToward(line: RawLine, fromId: string, toId: string): string | null {
  const adj = new Map<string, string[]>();
  for (const [a, b] of line.edges) {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a)!.push(b);
    adj.get(b)!.push(a);
  }
  let prev = fromId;
  let cur = toId;
  const seen = new Set<string>([fromId, toId]);
  for (let i = 0; i < 300; i++) {
    const nexts = (adj.get(cur) ?? []).filter((n) => n !== prev);
    if (nexts.length === 0) return cur;
    if (nexts.length > 1) return null;
    const next = nexts[0];
    if (seen.has(next)) return null;
    seen.add(next);
    prev = cur;
    cur = next;
  }
  return null;
}

function directionText(lineId: string, fromId: string, toId: string): string {
  const line = net.lineById.get(lineId);
  if (!line) return `toward ${stationName(toId)}`;
  const terminal = terminalToward(line, fromId, toId);
  if (terminal && terminal !== toId) return `toward ${stationName(terminal)}`;
  return `toward ${stationName(toId)}`;
}

const SITE_URL = 'https://sharad64i.github.io/DelhiMetroRoute/';

export default function App() {
  const [origin, setOrigin] = useState<RawStation | null>(null);
  const [destination, setDestination] = useState<RawStation | null>(null);
  const [dayType, setDayType] = useState<DayType>(() => dayTypeForDate(new Date()));
  const [active, setActive] = useState<Objective>('cheapest');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [bookmarkNote, setBookmarkNote] = useState('');

  const journeys = useMemo(() => {
    if (!origin || !destination) return null;
    return planAll(router, origin.id, destination.id, dayType);
  }, [origin, destination, dayType]);

  useEffect(() => {
    setActive('cheapest');
  }, [origin?.id, destination?.id, dayType]);

  const activeJourney = journeys ? journeys[active] : null;

  const swap = () => {
    setOrigin(destination);
    setDestination(origin);
  };

  const handleBookmark = async () => {
    const url = window.location.href || SITE_URL;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'DelhiMetroRoute', url });
        setBookmarkNote('Use your browser share menu to add a bookmark.');
        return;
      }
    } catch {
      // User cancelled share or share failed; fall back to copy.
    }

    try {
      await navigator.clipboard.writeText(url);
      setBookmarkNote('Link copied. Press Ctrl+D (or Cmd+D on Mac) to bookmark it.');
    } catch {
      setBookmarkNote(`Bookmark this link: ${url}`);
    }
    window.setTimeout(() => setBookmarkNote(''), 5000);
  };

  return (
    <div className="app">
      <a className="skip-link" href="#main-content">Skip to route planner</a>

      <header className="site-header">
        <div className="site-header-inner">
          <div className="brand">
            <span className="brand-icon" aria-hidden="true">
              <MetroIcon size={28} />
            </span>
            <div className="brand-text">
              <p className="brand-name">DelhiMetroRoute</p>
              <p className="brand-subtitle">Delhi NCR Metro &amp; RRTS Route Planner</p>
            </div>
          </div>
          <div className="header-actions">
            <button
              type="button"
              className="icon-btn"
              aria-label="Bookmark this app"
              title="Bookmark this app"
              onClick={handleBookmark}
            >
              <BookmarkIcon size={20} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={settingsOpen ? 'Close settings' : 'Open settings'}
              aria-expanded={settingsOpen}
              aria-controls="settings-panel"
              onClick={() => setSettingsOpen((v) => !v)}
            >
              <SettingsIcon size={20} />
            </button>
          </div>
        </div>
        {bookmarkNote && <p className="bookmark-note" role="status">{bookmarkNote}</p>}
        {settingsOpen && (
          <div id="settings-panel" className="settings-panel">
            <div className="settings-inner">
              <p className="settings-label">Fare day</p>
              <div className="day-toggle" role="radiogroup" aria-label="Fare day">
                <label className={`day-toggle-option${dayType === 'weekday' ? ' is-selected' : ''}`}>
                  <input type="radio" name="dayType" value="weekday" checked={dayType === 'weekday'} onChange={() => setDayType('weekday')} />
                  <span>Mon–Sat</span>
                </label>
                <label className={`day-toggle-option${dayType === 'holiday' ? ' is-selected' : ''}`}>
                  <input type="radio" name="dayType" value="holiday" checked={dayType === 'holiday'} onChange={() => setDayType('holiday')} />
                  <span>Sun / holiday</span>
                </label>
              </div>
              <p className="settings-note">DMRC and Aqua Line fares can differ on Sundays/holidays. Other operators remain the same.</p>
            </div>
          </div>
        )}
      </header>

      <main id="main-content" className="page">
        <section className="planner" aria-label="Route planner">
          <div className="station-row">
            <StationPicker
              net={net}
              station={origin}
              label="From"
              placeholder="Enter source station"
              excludeId={destination?.id}
              onSelect={setOrigin}
            />
            <div className="swap-wrap">
              <button type="button" className="swap-btn" onClick={swap} aria-label="Swap origin and destination">
                <SwapIcon size={18} />
              </button>
            </div>
            <StationPicker
              net={net}
              station={destination}
              label="To"
              placeholder="Enter destination station"
              excludeId={origin?.id}
              onSelect={setDestination}
            />
          </div>

          {!origin || !destination ? (
            <p className="inline-notice" role="status">Select a source and destination station to see route options.</p>
          ) : origin.id === destination.id ? (
            <p className="inline-notice" role="status">Origin and destination cannot be the same. Choose a different station.</p>
          ) : journeys && activeJourney ? (
            <>
              <div className="route-options-wrap">
                <ResultCards journeys={journeys} active={active} onSelect={setActive} />
              </div>

              <div className="summary-card" aria-label="Journey summary">
                <div className="summary-cell">
                  <p className="summary-value"><span className="rupee">₹</span>{activeJourney.fare}</p>
                  <p className="summary-label">Total fare</p>
                </div>
                <div className="summary-divider" aria-hidden="true" />
                <div className="summary-cell">
                  <p className="summary-value">{formatDuration(activeJourney.timeSec)}</p>
                  <p className="summary-label">Estimated journey time</p>
                </div>
                <div className="summary-divider" aria-hidden="true" />
                <div className="summary-cell">
                  <p className="summary-value">{activeJourney.changes}</p>
                  <p className="summary-label">Number of changes</p>
                </div>
              </div>

              <p className="fare-meta">
                <span>{dayLabel(dayType)} fare</span>
                <span className="meta-dot" aria-hidden="true">·</span>
                <span>{activeJourney.tickets.length === 1 ? '1 ticket' : `${activeJourney.tickets.length} tickets`}</span>
                {activeJourney.transfers > 0 && (
                  <>
                    <span className="meta-dot" aria-hidden="true">·</span>
                    <span>{activeJourney.transfers === 1 ? '1 operator transfer' : `${activeJourney.transfers} operator transfers`}</span>
                  </>
                )}
              </p>

              <section className="details-section" aria-labelledby="journey-details-heading">
                <div className="details-header">
                  <h2 id="journey-details-heading" className="details-title">Journey Details</h2>
                </div>

                <div className="timeline" id="journey-panel" role="tabpanel" aria-labelledby={`route-tab-${activeJourney.objective}`} tabIndex={-1}>
                  {renderTimeline(activeJourney)}
                </div>
              </section>
            </>
          ) : (
            <p className="inline-notice" role="status">No route found between these stations.</p>
          )}
        </section>

        <aside className="info-card" aria-label="Journey time estimate information">
          <span className="info-card-icon" aria-hidden="true"><InfoIcon size={18} /></span>
          <p className="info-card-text">
            Journey times are estimates based on train running, waiting and walking times. Fares shown are standard adult single-journey fares. Confirm with the operator before travelling.
          </p>
        </aside>

        <p className="source-note">
          Data checked {formatEffectiveDate(net.data.meta.effectiveDate)}. {net.stations.length} stations. Not affiliated with DMRC, NMRC, Rapid Metro or NCRTC.
        </p>

        <footer className="site-footer">
          <p className="made-by">
            <span>Made by Sharad</span>
            <span className="made-by-links">
              <a className="icon-link" href="https://x.com/Sharad64e" target="_blank" rel="noreferrer noopener" aria-label="X profile">
                <XIcon size={15} />
                <span>@Sharad64e</span>
              </a>
              <a className="icon-link" href="https://github.com/Sharad64i" target="_blank" rel="noreferrer noopener" aria-label="GitHub profile">
                <GitHubIcon size={15} />
                <span>Sharad64i</span>
              </a>
            </span>
          </p>
        </footer>
      </main>
    </div>
  );
}



function renderTimeline(journey: Journey) {
  const steps = journey.steps;
  const items: React.ReactElement[] = [];
  let key = 0;
  const nextKey = () => key++;

  const pushStart = (stationId: string, lineId: string, toward: string, waitSec: number) => {
    const line = net.lineById.get(lineId);
    const lineName = line ? lineDisplayName(line) : lineId;
    items.push(
      <div className="tl-entry tl-entry--start" key={nextKey()}>
        <div className="tl-marker" aria-hidden="true"><span className="tl-dot tl-dot--start" /></div>
        <div className="tl-content">
          <p className="tl-label">START</p>
          <p className="tl-station">{stationName(stationId)}</p>
          {stationHindi(stationId) && <p className="tl-hindi" lang="hi">{stationHindi(stationId)}</p>}
          <p className="tl-instruction">Board the {lineName}.</p>
          <p className="tl-instruction"><strong>Direction:</strong> {toward}. Follow station signs for the {lineName} platform in this direction.</p>
          <p className="tl-meta">Average waiting time: about {formatMinutesShort(waitSec)}.</p>
        </div>
      </div>,
    );
  };

  const pushInterchange = (args: {
    stationId: string;
    fromLineId: string;
    toLineId: string;
    toward: string;
    waitSec: number;
    walkSec?: number;
    walkLabel?: string;
    newTicket?: boolean;
    newFareSystem?: string;
    exitFare?: number;
    boardStationId?: string;
  }) => {
    const fromLine = net.lineById.get(args.fromLineId);
    const toLine = net.lineById.get(args.toLineId);
    const fromName = fromLine ? lineDisplayName(fromLine) : args.fromLineId;
    const toName = toLine ? lineDisplayName(toLine) : args.toLineId;
    items.push(
      <div className="tl-entry tl-entry--interchange" key={nextKey()}>
        <div className="tl-marker" aria-hidden="true"><span className="tl-dot tl-dot--interchange" /></div>
        <div className="tl-content">
          <div className="interchange-card">
            <p className="tl-label">INTERCHANGE</p>
            <p className="tl-station">Interchange at {stationName(args.stationId)}</p>
            {stationHindi(args.stationId) && <p className="tl-hindi" lang="hi">{stationHindi(args.stationId)}</p>}
            <ul className="interchange-list">
              <li>Get off the {fromName}.</li>
              {args.newTicket && args.newFareSystem && (
                <li>Exit and buy a new {ticketName(args.newFareSystem as any)}{args.exitFare !== undefined ? ` (previous ticket: ${formatRupees(args.exitFare)})` : ''}.</li>
              )}
              {args.walkSec && args.boardStationId && args.boardStationId !== args.stationId ? (
                <li>Walk to {stationName(args.boardStationId)} ({formatMinutesShort(args.walkSec)}{args.walkLabel ? `, ${args.walkLabel}` : ''}).</li>
              ) : (
                <li>Follow the signs to the {toName}.</li>
              )}
              <li>Board the {toName}.</li>
              <li><strong>Direction / platform:</strong> {args.toward}. Follow station signs for the {toName} in this direction.</li>
            </ul>
            <p className="tl-meta">
              {args.walkSec ? `Walking time: about ${formatMinutesShort(args.walkSec)}. ` : ''}
              Average waiting time: about {formatMinutesShort(args.waitSec)}.
            </p>
          </div>
        </div>
      </div>,
    );
  };

  const pushDestination = (stationId: string, fareNote?: string, walkNote?: string) => {
    items.push(
      <div className="tl-entry tl-entry--destination" key={nextKey()}>
        <div className="tl-marker" aria-hidden="true"><span className="tl-dot tl-dot--destination" /></div>
        <div className="tl-content">
          <p className="tl-label">DESTINATION</p>
          <p className="tl-station">{stationName(stationId)}</p>
          {stationHindi(stationId) && <p className="tl-hindi" lang="hi">{stationHindi(stationId)}</p>}
          {walkNote && <p className="tl-instruction">{walkNote}</p>}
          <p className="tl-instruction">{fareNote ?? `Arrive at ${stationName(stationId)}.`}</p>
        </div>
      </div>,
    );
  };

  // Walk through steps.
  let i = 0;
  let accessWalk: Extract<Step, { type: 'walk' }> | null = null;
  let pendingExit: Extract<Step, { type: 'ticket-end' }> | null = null;
  let pendingInterchangeWalk: Extract<Step, { type: 'walk' }> | null = null;
  let lastRideLineId: string | null = null;

  while (i < steps.length) {
    const step = steps[i];

    if (step.type === 'walk') {
      const next = steps[i + 1];
      if (!next || next.type === 'ticket-start') {
        // Access walk before boarding.
        accessWalk = step;
        i++;
        continue;
      }
      if (pendingExit) {
        // Walk after exit: either transfer walk or final walk.
        if (pendingExit.final && i === steps.length - 1) {
          // Final exit + walk to destination.
          pushDestination(step.to, `Exit at ${stationName(pendingExit.station)} (${ticketName(pendingExit.fareSystem)}: ${formatRupees(pendingExit.fare)}). Walk to ${stationName(step.to)} (${formatMinutesShort(step.seconds)}, ${step.label}).`);
          pendingExit = null;
          i++;
          continue;
        }
        pendingInterchangeWalk = step;
        i++;
        continue;
      }
      // fallback: show as walk
      accessWalk = step;
      i++;
      continue;
    }

    if (step.type === 'ticket-start') {
      const nextRide = steps.slice(i + 1).find((s): s is Extract<Step, { type: 'ride' }> => s.type === 'ride');
      const toward = nextRide ? directionText(nextRide.lineId, nextRide.from, nextRide.to) : '';
      if (items.length === 0) {
        if (accessWalk && accessWalk.from !== accessWalk.to) {
          // Start at origin, walk to boarding station, then board.
          items.push(
            <div className="tl-entry tl-entry--start" key={nextKey()}>
              <div className="tl-marker" aria-hidden="true"><span className="tl-dot tl-dot--start" /></div>
              <div className="tl-content">
                <p className="tl-label">START</p>
                <p className="tl-station">{stationName(accessWalk.from)}</p>
                {stationHindi(accessWalk.from) && <p className="tl-hindi" lang="hi">{stationHindi(accessWalk.from)}</p>}
                <p className="tl-instruction">
                  Walk to {stationName(accessWalk.to)} ({formatMinutesShort(accessWalk.seconds)}, {accessWalk.label}).
                </p>
              </div>
            </div>,
          );
          const lineName = lineDisplayName(net.lineById.get(step.lineId) ?? { id: step.lineId, name: step.lineId });
          items.push(
            <div className="tl-entry" key={nextKey()}>
              <div className="tl-marker" aria-hidden="true"><span className="tl-dot" /></div>
              <div className="tl-content">
                <p className="tl-station">{stationName(step.station)}</p>
                {stationHindi(step.station) && <p className="tl-hindi" lang="hi">{stationHindi(step.station)}</p>}
                <p className="tl-instruction">Board the {lineName}.</p>
                <p className="tl-instruction"><strong>Direction:</strong> {toward}. Follow station signs for the {lineName} platform in this direction.</p>
                <p className="tl-meta">Average waiting time: about {formatMinutesShort(step.waitSec)}.</p>
              </div>
            </div>,
          );
        } else {
          pushStart(step.station, step.lineId, toward, step.waitSec);
        }
        accessWalk = null;
      } else if (pendingExit) {
        pushInterchange({
          stationId: pendingExit.station,
          fromLineId: lastRideLineId ?? step.lineId,
          toLineId: step.lineId,
          toward,
          waitSec: step.waitSec,
          walkSec: pendingInterchangeWalk?.seconds,
          walkLabel: pendingInterchangeWalk?.label,
          newTicket: true,
          newFareSystem: step.fareSystem,
          exitFare: pendingExit.fare,
          boardStationId: step.station,
        });
        pendingExit = null;
        pendingInterchangeWalk = null;
      }
      i++;
      continue;
    }

    if (step.type === 'ride') {
      lastRideLineId = step.lineId;
      // Collect intermediate stations (exclude boarding station; exclude final when next is change/exit/destination).
      const next = steps[i + 1];
      const nextIsChange = next?.type === 'change';
      const nextIsExit = next?.type === 'ticket-end';
      const lastIndex = step.stations.length - 1;
      const endIndex = (nextIsChange || nextIsExit) ? lastIndex - 1 : lastIndex;
      const middleStations = step.stations.slice(1, endIndex + 1);

      if (middleStations.length > 0) {
        const lineName = lineDisplayName(net.lineById.get(step.lineId) ?? { id: step.lineId, name: step.lineId });
        items.push(
          <div className="tl-entry tl-entry--group" key={nextKey()}>
            <div className="tl-marker" aria-hidden="true"><span className="tl-dot tl-dot--small" /></div>
            <div className="tl-content">
              <details className="mid-stations">
                <summary className="mid-stations-summary">
                  Show intermediate stations ({middleStations.length})
                </summary>
                <p className="tl-instruction mid-stations-note">Continue on the {lineName}.</p>
                <ol className="mid-stations-list">
                  {middleStations.map((stationId, idx) => (
                    <li key={`${stationId}-${idx}`} className="mid-station">
                      <span className="mid-station-name">{stationName(stationId)}</span>
                      {stationHindi(stationId) && <span className="mid-station-hi" lang="hi">{stationHindi(stationId)}</span>}
                    </li>
                  ))}
                </ol>
              </details>
            </div>
          </div>,
        );
      }
      i++;
      continue;
    }

    if (step.type === 'change') {
      const nextRide = steps.slice(i + 1).find((s): s is Extract<Step, { type: 'ride' }> => s.type === 'ride');
      const toward = nextRide ? directionText(nextRide.lineId, nextRide.from, nextRide.to) : '';
      pushInterchange({
        stationId: step.station,
        fromLineId: step.fromLineId,
        toLineId: step.toLineId,
        toward,
        waitSec: step.waitSec,
        newTicket: false,
      });
      i++;
      continue;
    }

    if (step.type === 'ticket-end') {
      if (step.final) {
        const next = steps[i + 1];
        if (next && next.type === 'walk' && i + 1 === steps.length - 1) {
          pendingExit = step;
          i++;
          continue;
        }
        pushDestination(step.station, `Exit at ${stationName(step.station)}. ${ticketName(step.fareSystem)}: ${formatRupees(step.fare)}.`);
        pendingExit = null;
        i++;
        continue;
      }
      pendingExit = step;
      i++;
      continue;
    }

    i++;
  }

  // Handle final exit followed by walk (collected above).
  if (pendingExit && pendingExit.final) {
    pushDestination(pendingExit.station, `Exit at ${stationName(pendingExit.station)}. ${ticketName(pendingExit.fareSystem)}: ${formatRupees(pendingExit.fare)}.`);
  }

  // Fallback for empty/same-station.
  if (items.length === 0) {
    pushDestination(journey.destination, `You are already at ${stationName(journey.destination)}.`);
  }

  return items;
}
