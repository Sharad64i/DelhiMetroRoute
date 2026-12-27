import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { getNetwork, dayTypeForDate, FARE_SYSTEM_NAMES, fareVariesByDay } from './lib/network';
import { compileRouter, planAll } from './lib/router';
import { lineDisplayName, formatDuration, formatEffectiveDate, formatMinutesShort, formatRupees, formatStops, ticketName } from './lib/format';
import { OBJECTIVE_META, journeySignature } from './lib/presentation';
import type { DayType, Journey, Objective, RawStation, Step, Ticket } from './lib/types';
import { StationPicker } from './components/StationPicker';
import { ResultCards } from './components/ResultCards';
import {
  AlertIcon,
  ArrowRightIcon,
  ChangesIcon,
  ChevronDownIcon,
  ClockIcon,
  ExternalLinkIcon,
  InfoIcon,
  InstallIcon,
  RouteEndIcon,
  RouteStartIcon,
  ShieldIcon,
  SwapIcon,
  TicketIcon,
  WalkIcon,
  WifiIcon,
  WifiOffIcon,
} from './components/icons';

const net = getNetwork();
const router = compileRouter(net);

const DEFAULT_ORIGIN = 'DSTO'; // Dwarka Sector 21
const DEFAULT_DESTINATION = 'HCC'; // Millennium City Centre Gurugram

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

function stationName(id: string): string {
  return net.stationById.get(id)?.name ?? id;
}

function stationHindi(id: string): string {
  return net.stationById.get(id)?.hi ?? '';
}

function StationLabel({ id }: { id: string }) {
  const name = stationName(id);
  const hi = stationHindi(id);
  return (
    <span className="station-label-inline">
      <span className="station-label-name">{name}</span>
      {hi && (
        <span className="station-label-hi" lang="hi">
          {hi}
        </span>
      )}
    </span>
  );
}

function LineChip({ lineId }: { lineId: string }) {
  const line = net.lineById.get(lineId);
  if (!line) return <span className="line-chip line-chip--fallback">{lineId}</span>;
  return (
    <span className="line-chip" style={{ backgroundColor: line.color, color: line.textColor }}>
      {lineDisplayName(line)}
    </span>
  );
}

function useOnlineStatus() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

function useOfflineReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const handler = () => setReady(true);
    window.addEventListener('metroroute:offline-ready', handler as EventListener);
    // If a service worker is already controlling this page, the app is cached.
    if (navigator.serviceWorker?.controller) setReady(true);
    return () => window.removeEventListener('metroroute:offline-ready', handler as EventListener);
  }, []);
  return ready;
}

function useInstallPrompt() {
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  });

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = async () => {
    if (!promptEvent) return;
    await promptEvent.prompt();
    try {
      await promptEvent.userChoice;
    } finally {
      setPromptEvent(null);
    }
  };

  return { canInstall: !!promptEvent && !installed, installed, install };
}

function StatusPill({
  icon,
  label,
  tone = 'neutral',
}: {
  icon: React.ReactNode;
  label: string;
  tone?: 'neutral' | 'good' | 'warn';
}) {
  return (
    <span className={`status-pill status-pill--${tone}`} role="status" aria-live="polite">
      <span className="status-pill-icon" aria-hidden="true">
        {icon}
      </span>
      {label}
    </span>
  );
}

function pickStation(id: string): RawStation {
  const station = net.stationById.get(id);
  if (!station) throw new Error(`Unknown station: ${id}`);
  return station;
}

function dayLabel(dayType: DayType): string {
  return dayType === 'weekday' ? 'Mon–Sat fare' : 'Sun / holiday fare';
}

function App() {
  const [origin, setOrigin] = useState<RawStation>(() => pickStation(DEFAULT_ORIGIN));
  const [destination, setDestination] = useState<RawStation>(() => pickStation(DEFAULT_DESTINATION));
  const [dayType, setDayType] = useState<DayType>(() => dayTypeForDate(new Date()));
  const [active, setActive] = useState<Objective>('cheapest');
  const [showBreakdown, setShowBreakdown] = useState(false);

  const online = useOnlineStatus();
  const offlineReady = useOfflineReady();
  const { canInstall, installed, install } = useInstallPrompt();

  const journeys = useMemo(() => planAll(router, origin.id, destination.id, dayType), [origin.id, destination.id, dayType]);

  useEffect(() => {
    setActive('cheapest');
    setShowBreakdown(false);
  }, [origin.id, destination.id, dayType]);

  const activeJourney = journeys ? journeys[active] : null;
  const sameAsCheapest = journeys
    ? (['fastest', 'fewest'] as const).filter((o) => journeySignature(journeys[o]) === journeySignature(journeys.cheapest))
    : [];
  const allSame = sameAsCheapest.length === 2;

  const swap = () => {
    setOrigin(destination);
    setDestination(origin);
  };

  return (
    <div className="app">
      <a className="skip-link" href="#planner">
        Skip to planner
      </a>

      <header className="hero">
        <div className="hero-inner">
          <div className="brand-row">
            <div className="brand-mark" aria-hidden="true">
              <svg viewBox="0 0 64 64" width="44" height="44" fill="none" xmlns="http://www.w3.org/2000/svg">
                <defs>
                  <linearGradient id="markbg" x1="10" y1="6" x2="54" y2="58" gradientUnits="userSpaceOnUse">
                    <stop offset="0" stopColor="#163a5a" />
                    <stop offset="1" stopColor="#0a1a2b" />
                  </linearGradient>
                </defs>
                <rect width="64" height="64" rx="18" fill="url(#markbg)" />
                <path d="M18 44V21l14 16 14-16v23" stroke="#F7F4EC" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M16 51h32" stroke="#F6B93B" strokeWidth="2.8" strokeLinecap="round" />
                <circle cx="18" cy="21" r="3.8" fill="#FF8A3D" stroke="#F7F4EC" strokeWidth="1.8" />
                <circle cx="46" cy="21" r="3.8" fill="#2BB3A3" stroke="#F7F4EC" strokeWidth="1.8" />
                <circle cx="32" cy="37" r="3.2" fill="#F6B93B" stroke="#F7F4EC" strokeWidth="1.8" />
              </svg>
            </div>
            <div className="brand-copy">
              <p className="brand-name">
                MetroRoute <span className="brand-name-accent">Delhi NCR</span>
              </p>
              <p className="brand-tag">Offline metro route planner</p>
            </div>
            <div className="hero-status" aria-label="App status">
              <StatusPill
                icon={online ? <WifiIcon size={15} /> : <WifiOffIcon size={15} />}
                label={online ? 'Online' : 'Offline'}
                tone={online ? 'neutral' : 'good'}
              />
              <StatusPill
                icon={<ShieldIcon size={15} />}
                label={offlineReady ? 'Ready offline' : 'Caching for offline use'}
                tone={offlineReady ? 'good' : 'neutral'}
              />
              {canInstall && (
                <button type="button" className="install-btn" onClick={install}>
                  <InstallIcon size={15} />
                  Install app
                </button>
              )}
              {installed && !canInstall && (
                <StatusPill icon={<InstallIcon size={15} />} label="Installed" tone="good" />
              )}
            </div>
          </div>

          <div className="hero-main">
            <p className="hero-eyebrow">Delhi Metro · Airport Express · Rapid Metro · Noida Aqua · Namo Bharat</p>
            <h1 className="hero-title">
              Find the right metro route.
              <span className="hero-title-soft"> Before you tap in.</span>
            </h1>
            <p className="hero-lead">
              Compare the <strong>cheapest</strong>, <strong>fastest</strong> and <strong>fewest-change</strong> route
              side by side. Standard adult single-journey fares, no live trains — and it works fully offline after the
              first load.
            </p>
          </div>
        </div>
      </header>

      <main className="main" id="planner">
        <section className="planner-card" aria-labelledby="planner-heading">
          <div className="planner-card-head">
            <div>
              <p className="section-eyebrow">Plan a journey</p>
              <h2 id="planner-heading" className="section-title">
                Where are you going?
              </h2>
            </div>
            <p className="planner-card-note">
              <span className="planner-note-dot" aria-hidden="true" />
              No account. No tracking. Runs on your device.
            </p>
          </div>

          <div className="planner-grid">
            <div className="station-fields">
              <StationPicker net={net} station={origin} label="From" variant="origin" onSelect={setOrigin} />
              <div className="swap-row">
                <button type="button" className="swap-btn" onClick={swap} aria-label="Swap origin and destination">
                  <SwapIcon size={18} />
                  <span>Swap</span>
                </button>
                <span className="swap-rule" aria-hidden="true" />
              </div>
              <StationPicker
                net={net}
                station={destination}
                label="To"
                variant="destination"
                onSelect={setDestination}
              />
            </div>

            <div className="day-panel">
              <p className="day-panel-label" id="day-label">
                Fare day
              </p>
              <div className="day-segment" role="radiogroup" aria-labelledby="day-label">
                <label className={`day-option${dayType === 'weekday' ? ' is-selected' : ''}`}>
                  <input
                    type="radio"
                    name="dayType"
                    value="weekday"
                    checked={dayType === 'weekday'}
                    onChange={() => setDayType('weekday')}
                  />
                  <span className="day-option-name">Mon–Sat</span>
                  <span className="day-option-sub">Weekday fare</span>
                </label>
                <label className={`day-option${dayType === 'holiday' ? ' is-selected' : ''}`}>
                  <input
                    type="radio"
                    name="dayType"
                    value="holiday"
                    checked={dayType === 'holiday'}
                    onChange={() => setDayType('holiday')}
                  />
                  <span className="day-option-name">Sun / holiday</span>
                  <span className="day-option-sub">DMRC &amp; Aqua reduced</span>
                </label>
              </div>
              <p className="day-panel-note">
                {dayType === 'holiday'
                  ? 'Sunday/holiday fares apply to Delhi Metro and Noida Aqua Line. Airport Express, Rapid Metro and Namo Bharat fares stay the same.'
                  : 'Weekday fares apply. Switch to Sun / holiday for Sunday or national-holiday fares where they differ.'}
              </p>
              <p className="day-panel-auto">
                Auto-selected from your device date: <strong>{dayLabel(dayTypeForDate(new Date()))}</strong>.
              </p>
            </div>
          </div>

          <div className="planner-route-summary" aria-live="polite">
            <div className="planner-route-endpoint">
              <span className="planner-route-icon planner-route-icon--origin" aria-hidden="true">
                <RouteStartIcon size={16} />
              </span>
              <div>
                <span className="planner-route-label">From</span>
                <span className="planner-route-name">{origin.name}</span>
              </div>
            </div>
            <span className="planner-route-arrow" aria-hidden="true">
              <ArrowRightIcon size={20} />
            </span>
            <div className="planner-route-endpoint">
              <span className="planner-route-icon planner-route-icon--dest" aria-hidden="true">
                <RouteEndIcon size={16} />
              </span>
              <div>
                <span className="planner-route-label">To</span>
                <span className="planner-route-name">{destination.name}</span>
              </div>
            </div>
          </div>
        </section>

        {origin.id === destination.id ? (
          <section className="state-card" aria-live="polite">
            <div className="state-card-icon state-card-icon--info">
              <InfoIcon size={24} />
            </div>
            <div>
              <h2 className="state-card-title">You’re already there</h2>
              <p className="state-card-body">
                Pick a different destination to compare the cheapest, fastest and fewest-change routes.
              </p>
            </div>
          </section>
        ) : !journeys || !activeJourney ? (
          <section className="state-card state-card--warn" aria-live="polite">
            <div className="state-card-icon state-card-icon--warn">
              <AlertIcon size={24} />
            </div>
            <div>
              <h2 className="state-card-title">No route found</h2>
              <p className="state-card-body">
                We couldn’t find a route between these stations in the bundled network. Check the station names, or
                try a nearby interchange.
              </p>
            </div>
          </section>
        ) : (
          <div className="results-layout">
            <section className="results-section" aria-labelledby="results-heading">
              <div className="section-head">
                <div>
                  <p className="section-eyebrow">Compare</p>
                  <h2 id="results-heading" className="section-title">
                    Three ways to go
                  </h2>
                </div>
                <p className="section-head-note">Tap a card to see full details.</p>
              </div>

              {allSame && (
                <p className="same-route-note" role="status">
                  <InfoIcon size={16} />
                  <span>
                    For this trip, the same route is cheapest, fastest and has the fewest changes.
                  </span>
                </p>
              )}

              <ResultCards journeys={journeys} active={active} onSelect={setActive} />

              <p className="results-footnote">
                <span className="results-footnote-label">Tie-breaks:</span> Cheapest = fare → time → changes. Fastest =
                time → fare → changes. Fewest changes = changes → fare → time.
              </p>
            </section>

            <JourneyDetail
              journey={activeJourney}
              dayType={dayType}
              showBreakdown={showBreakdown}
              onToggleBreakdown={() => setShowBreakdown((v) => !v)}
            />
          </div>
        )}

        <section className="about-grid" aria-label="About this planner">
          <article className="about-card">
            <div className="about-card-icon" aria-hidden="true">
              <ShieldIcon size={22} />
            </div>
            <h2 className="about-card-title">Works offline</h2>
            <p className="about-card-body">
              The route engine, fare tables and station list are bundled into the app. After the first load, route
              searches run on your device with <strong>zero network calls</strong>. Install it for a full-screen app
              experience.
            </p>
          </article>
          <article className="about-card">
            <div className="about-card-icon" aria-hidden="true">
              <TicketIcon size={22} />
            </div>
            <h2 className="about-card-title">Separate tickets are real</h2>
            <p className="about-card-body">
              Delhi Metro, Airport Express, Rapid Metro, Noida Aqua Line and Namo Bharat use different fare systems.
              When a route crosses them, MetroRoute shows each ticket separately and adds the transfer/walk time.
            </p>
          </article>
          <article className="about-card">
            <div className="about-card-icon" aria-hidden="true">
              <ClockIcon size={22} />
            </div>
            <h2 className="about-card-title">Times are estimates</h2>
            <p className="about-card-body">
              Travel time = official in-train run times + a 5-minute average wait per boarding/line change + walk time
              for interchanges. It does <strong>not</strong> include security, ticket queues, crowding or live train
              schedules.
            </p>
          </article>
        </section>
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <div className="footer-brand">
            <p className="footer-title">MetroRoute Delhi NCR</p>
            <p className="footer-sub">
              Standard adult single-journey fares only. No passes, concessions, premium RRTS fares or live train data.
            </p>
            <p className="footer-meta">
              Network &amp; fares checked: <strong>{formatEffectiveDate(net.data.meta.effectiveDate)}</strong>.{' '}
              {net.stations.length} stations · {net.lines.length} lines/operators.
            </p>
          </div>
          <div className="footer-sources">
            <p className="footer-sources-title">Official sources</p>
            <ul className="footer-source-list">
              {net.data.meta.sources.map((source) => (
                <li key={source.name}>
                  <a className="footer-source-link" href={source.url} target="_blank" rel="noreferrer noopener">
                    <span>{source.name}</span>
                    <ExternalLinkIcon size={14} />
                  </a>
                  <span className="footer-source-note">{source.note}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="footer-bottom">
          <p>
            Not affiliated with DMRC, NMRC, Rapid Metro or NCRTC. Always confirm fares and service status with the
            operator before travelling.
          </p>
        </div>
      </footer>
    </div>
  );
}

function JourneyDetail({
  journey,
  dayType,
  showBreakdown,
  onToggleBreakdown,
}: {
  journey: Journey;
  dayType: DayType;
  showBreakdown: boolean;
  onToggleBreakdown: () => void;
}) {
  const meta = OBJECTIVE_META[journey.objective];
  const origin = journey.origin;
  const destination = journey.destination;
  const transfers = journey.tickets.length - 1;

  return (
    <section
      className="detail-card"
      id="journey-panel"
      role="tabpanel"
      aria-labelledby={`result-tab-${journey.objective}`}
      tabIndex={-1}
    >
      <div className="detail-head">
        <div>
          <p className="section-eyebrow">Route details</p>
          <h2 className="detail-title">{meta.title}</h2>
          <p className="detail-subtitle">{meta.ranking}</p>
        </div>
        <div className="detail-fare-pill">
          <span className="detail-fare-label">Total fare</span>
          <strong className="detail-fare-value">{formatRupees(journey.fare)}</strong>
          <span className="detail-fare-day">{dayLabel(dayType)}</span>
        </div>
      </div>

      <div className="detail-summary-grid" aria-label="Journey summary">
        <div className="summary-metric">
          <span className="summary-metric-icon" aria-hidden="true">
            <ClockIcon size={18} />
          </span>
          <div>
            <span className="summary-metric-label">Estimated time</span>
            <strong className="summary-metric-value">{formatDuration(journey.timeSec)}</strong>
          </div>
        </div>
        <div className="summary-metric">
          <span className="summary-metric-icon" aria-hidden="true">
            <TicketIcon size={18} />
          </span>
          <div>
            <span className="summary-metric-label">Tickets</span>
            <strong className="summary-metric-value">
              {journey.tickets.length === 1 ? '1 ticket' : `${journey.tickets.length} separate tickets`}
            </strong>
          </div>
        </div>
        <div className="summary-metric">
          <span className="summary-metric-icon" aria-hidden="true">
            <ChangesIcon size={18} />
          </span>
          <div>
            <span className="summary-metric-label">Changes</span>
            <strong className="summary-metric-value">
              {journey.changes === 0 ? 'Direct' : `${journey.changes} total`}
            </strong>
          </div>
        </div>
        <div className="summary-metric">
          <span className="summary-metric-icon" aria-hidden="true">
            <RouteStartIcon size={18} />
          </span>
          <div>
            <span className="summary-metric-label">Route</span>
            <strong className="summary-metric-value summary-metric-value--small">
              {stationName(origin)} <span className="summary-arrow">→</span> {stationName(destination)}
            </strong>
          </div>
        </div>
      </div>

      <div className="detail-breakdown">
        <button
          type="button"
          className="breakdown-toggle"
          onClick={onToggleBreakdown}
          aria-expanded={showBreakdown}
          aria-controls="time-breakdown"
        >
          <span className="breakdown-toggle-left">
            <InfoIcon size={16} />
            <span>Time includes waits and walks</span>
          </span>
          <span className={`breakdown-chevron${showBreakdown ? ' is-open' : ''}`} aria-hidden="true">
            <ChevronDownIcon size={18} />
          </span>
        </button>
        {showBreakdown && (
          <div id="time-breakdown" className="breakdown-panel">
            <div className="breakdown-row">
              <span>Riding time</span>
              <strong>{formatDuration(journey.rideSec)}</strong>
            </div>
            <div className="breakdown-row">
              <span>Waiting / boarding (5 min each)</span>
              <strong>{formatDuration(journey.waitSec)}</strong>
            </div>
            <div className="breakdown-row">
              <span>Walking between stations</span>
              <strong>{journey.walkSec > 0 ? formatDuration(journey.walkSec) : 'None'}</strong>
            </div>
            <div className="breakdown-row breakdown-row--total">
              <span>Estimated total</span>
              <strong>{formatDuration(journey.timeSec)}</strong>
            </div>
            <p className="breakdown-note">
              Estimated using official in-train run times plus a 5-minute average wait per boarding and line change.
              It does not include station entry, security, ticket purchase, crowding or real-time delays.
            </p>
          </div>
        )}
      </div>

      {journey.tickets.length > 0 && (
        <div className="tickets-block">
          <div className="tickets-block-head">
            <h3 className="tickets-title">Tickets to buy</h3>
            <p className="tickets-subtitle">
              {journey.tickets.length === 1
                ? 'One ticket covers this whole trip.'
                : `${journey.tickets.length} separate tickets — buy a new ticket when you switch operators.`}
            </p>
          </div>
          {journey.tickets.length > 1 && (
            <div className="transfer-callout" role="note">
              <AlertIcon size={18} />
              <p>
                This route crosses {journey.tickets.length} fare systems. You’ll need to <strong>exit and buy a new
                ticket</strong> at {transfers === 1 ? 'one transfer point' : `${transfers} transfer points`}. The fare
                above is the total of all tickets.
              </p>
            </div>
          )}
          <div className="ticket-list">
            {journey.tickets.map((ticket, index) => (
              <TicketCard key={`${ticket.fareSystem}-${ticket.from}-${ticket.to}-${index}`} ticket={ticket} index={index} total={journey.tickets.length} />
            ))}
          </div>
        </div>
      )}

      <div className="timeline-block">
        <div className="timeline-block-head">
          <h3 className="tickets-title">Step by step</h3>
          <p className="tickets-subtitle">
            {journey.changes === 0
              ? 'No changes on this route.'
              : `${journey.lineChanges} line change${journey.lineChanges === 1 ? '' : 's'}${journey.transfers > 0 ? `, ${journey.transfers} ticket transfer${journey.transfers === 1 ? '' : 's'}` : ''}.`}
          </p>
        </div>
        <ol className="timeline" aria-label="Route steps">
          {renderTimeline(journey)}
        </ol>
      </div>

      <div className="detail-notes" aria-label="Important notes">
        <p className="detail-notes-title">Before you travel</p>
        <ul className="detail-notes-list">
          <li>Standard adult single-journey fare only. Passes, concessions and premium RRTS fares are not included.</li>
          <li>Times are estimates (run times + 5 min waits + walks). No security/queue/crowding or live train times.</li>
          <li>When a route uses DMRC and another operator, you need separate tickets for each operator.</li>
          <li>
            Fares and network checked {formatEffectiveDate(net.data.meta.effectiveDate)}. Always confirm at the
            station or official operator source.
          </li>
        </ul>
      </div>
    </section>
  );
}

function TicketCard({ ticket, index, total }: { ticket: Ticket; index: number; total: number }) {
  const fsName = FARE_SYSTEM_NAMES[ticket.fareSystem];
  const varies = fareVariesByDay(ticket.fareSystem);
  return (
    <div className="ticket-card">
      <div className="ticket-card-top">
        <span className="ticket-card-index">Ticket {index + 1}{total > 1 ? ` of ${total}` : ''}</span>
        <span className="ticket-card-system">{fsName}</span>
      </div>
      <div className="ticket-card-route">
        <StationLabel id={ticket.from} />
        <span className="ticket-card-arrow" aria-hidden="true">→</span>
        <StationLabel id={ticket.to} />
      </div>
      <div className="ticket-card-bottom">
        <span className="ticket-card-fare">{formatRupees(ticket.fare)}</span>
        <span className="ticket-card-note">{varies ? 'Fare can vary on Sun/holidays' : 'Same fare every day'}</span>
      </div>
    </div>
  );
}

function renderTimeline(journey: Journey) {
  const items: ReactNode[] = [];
  let key = 0;
  const push = (node: ReactNode) => {
    items.push(<li key={key++} className="timeline-item">{node}</li>);
  };

  // Origin marker.
  push(
    <TimelineRow kind="origin" title="Start" icon={<RouteStartIcon size={18} />}>
      <div className="timeline-place">
        <StationLabel id={journey.origin} />
      </div>
    </TimelineRow>,
  );

  let lastTicketEnd: Extract<Step, { type: 'ticket-end' }> | null = null;

  for (let i = 0; i < journey.steps.length; i++) {
    const step = journey.steps[i];
    switch (step.type) {
      case 'walk': {
        // Access walk (before first ticket-start) or interchange/finish walk.
        const isAccess = i === 0;
        const isFinish = i === journey.steps.length - 1;
        push(
          <TimelineRow
            kind="walk"
            title={isAccess ? 'Walk to board' : isFinish ? 'Walk to destination' : 'Walk transfer'}
            icon={<WalkIcon size={18} />}
          >
            <p className="timeline-body">
              Walk from <strong>{stationName(step.from)}</strong> to <strong>{stationName(step.to)}</strong>
              <span className="timeline-muted"> · {formatMinutesShort(step.seconds)}</span>
            </p>
            <p className="timeline-meta">
              {step.label}
              {step.kind !== 'official' ? <span className="meta-tag">estimated</span> : <span className="meta-tag meta-tag--official">official</span>}
            </p>
          </TimelineRow>,
        );
        break;
      }
      case 'ticket-start': {
        push(
          <TimelineRow kind="ticket" title={`Buy ${ticketName(step.fareSystem)}`} icon={<TicketIcon size={18} />}>
            <p className="timeline-body">
              Board at <strong>{stationName(step.station)}</strong>
            </p>
            <div className="timeline-line-row">
              <LineChip lineId={step.lineId} />
              <span className="timeline-muted">Avg. wait {formatMinutesShort(step.waitSec)}</span>
            </div>
          </TimelineRow>,
        );
        break;
      }
      case 'ride': {
        const line = net.lineById.get(step.lineId);
        push(
          <TimelineRow kind="ride" title="Ride" icon={<span className="ride-dot" style={{ backgroundColor: line?.color ?? '#888' }} />}>
            <div className="timeline-line-row">
              <LineChip lineId={step.lineId} />
              <span className="timeline-muted">
                {formatStops(step.stops)} · {formatDuration(step.seconds)}
              </span>
            </div>
            <p className="timeline-body">
              <strong>{stationName(step.from)}</strong>
              <span className="timeline-arrow" aria-hidden="true"> → </span>
              <strong>{stationName(step.to)}</strong>
            </p>
            <details className="stop-details">
              <summary className="stop-summary">
                Show {step.stops + 1} stations
              </summary>
              <div className="stop-list">
                {step.stations.map((stationId, stationIndex) => (
                  <span key={`${stationId}-${stationIndex}`} className="stop-pill">
                    <span className="stop-pill-index">{stationIndex + 1}</span>
                    <span className="stop-pill-name">{stationName(stationId)}</span>
                    {stationHindi(stationId) && <span className="stop-pill-hi" lang="hi">{stationHindi(stationId)}</span>}
                  </span>
                ))}
              </div>
            </details>
          </TimelineRow>,
        );
        break;
      }
      case 'change': {
        push(
          <TimelineRow kind="change" title="Change line" icon={<ChangesIcon size={18} />}>
            <p className="timeline-body">
              At <strong>{stationName(step.station)}</strong>
            </p>
            <div className="timeline-line-row timeline-line-row--wrap">
              <LineChip lineId={step.fromLineId} />
              <span className="timeline-arrow" aria-hidden="true">→</span>
              <LineChip lineId={step.toLineId} />
              <span className="timeline-muted">Avg. wait {formatMinutesShort(step.waitSec)}</span>
            </div>
            <p className="timeline-meta">Same ticket — no exit needed.</p>
          </TimelineRow>,
        );
        break;
      }
      case 'ticket-end': {
        lastTicketEnd = step;
        push(
          <TimelineRow
            kind={step.final ? 'destination' : 'exit'}
            title={step.final ? 'Exit — destination reached' : 'Exit ticket'}
            icon={step.final ? <RouteEndIcon size={18} /> : <TicketIcon size={18} />}
          >
            <p className="timeline-body">
              Exit at <strong>{stationName(step.station)}</strong>
            </p>
            <p className="timeline-meta">
              {ticketName(step.fareSystem)}: <strong>{formatRupees(step.fare)}</strong>
              {step.fare === 0 ? <span className="meta-tag">no fare</span> : null}
              {!step.final && <span className="meta-tag meta-tag--warn">buy next ticket</span>}
            </p>
          </TimelineRow>,
        );
        break;
      }
    }
  }

  // If the journey ended with a walk after the final ticket exit, show a final arrival marker
  // (the walk itself was already rendered). If it ended with a ticket-end at destination, that
  // already serves as the destination marker.
  const lastStep = journey.steps[journey.steps.length - 1];
  if (lastStep?.type === 'walk') {
    push(
      <TimelineRow kind="destination" title="Arrive" icon={<RouteEndIcon size={18} />}>
        <div className="timeline-place">
          <StationLabel id={journey.destination} />
        </div>
        {lastTicketEnd && (
          <p className="timeline-meta">Last ticket exited at {stationName(lastTicketEnd.station)}.</p>
        )}
      </TimelineRow>,
    );
  }

  // Edge case: no steps (same origin/destination handled above, but keep safe).
  if (journey.steps.length === 0) {
    push(
      <TimelineRow kind="destination" title="Arrive" icon={<RouteEndIcon size={18} />}>
        <div className="timeline-place">
          <StationLabel id={journey.destination} />
        </div>
      </TimelineRow>,
    );
  }

  return items;
}

function TimelineRow({
  kind,
  title,
  icon,
  children,
}: {
  kind: 'origin' | 'walk' | 'ticket' | 'ride' | 'change' | 'exit' | 'destination';
  title: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={`timeline-row timeline-row--${kind}`}>
      <div className="timeline-marker" aria-hidden="true">
        <span className="timeline-icon">{icon}</span>
        <span className="timeline-line" />
      </div>
      <div className="timeline-content">
        <p className="timeline-title">{title}</p>
        {children}
      </div>
    </div>
  );
}

export default App;

