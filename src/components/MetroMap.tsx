import { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import type { WheelEvent as ReactWheelEvent, PointerEvent as ReactPointerEvent } from 'react';
import { getNetwork } from '../lib/network';
import { compileRouter, planAll } from '../lib/router';
import { buildMapPositions, LINE_PATHS } from '../lib/mapLayout';
import { lineDisplayName, formatDuration, formatRupees } from '../lib/format';
import { searchStations } from '../lib/search';
import type { DayType, Journey, RawStation } from '../lib/types';
import { SearchIcon } from './icons';

const net = getNetwork();
const router = compileRouter(net);

interface Props {
  dayType: DayType;
  onBack: () => void;
  origin: RawStation | null;
  destination: RawStation | null;
  onSelectOrigin: (s: RawStation) => void;
  onSelectDestination: (s: RawStation) => void;
}

export function MetroMap({ dayType, onBack, origin, destination, onSelectOrigin, onSelectDestination }: Props) {
  const positions = useMemo(() => buildMapPositions(net.lines), []);
  const [query, setQuery] = useState('');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [drag, setDrag] = useState<{ x: number; y: number; px: number; py: number } | null>(null);
  const [selected, setSelected] = useState<RawStation | null>(null);
  const [pickMode, setPickMode] = useState<'from' | 'to'>('from');
  const svgRef = useRef<SVGSVGElement>(null);

  const results = useMemo(() => (query.trim() ? searchStations(net, query, 8) : []), [query]);

  const journey: Journey | null = useMemo(() => {
    if (!origin || !destination || origin.id === destination.id) return null;
    return planAll(router, origin.id, destination.id, dayType)?.cheapest ?? null;
  }, [origin, destination, dayType]);

  const highlighted = useMemo(() => {
    const ids = new Set<string>();
    if (!journey) return ids;
    for (const step of journey.steps) {
      if (step.type === 'ride') step.stations.forEach((id) => ids.add(id));
      if (step.type === 'walk') { ids.add(step.from); ids.add(step.to); }
      if (step.type === 'change') ids.add(step.station);
      if (step.type === 'ticket-start' || step.type === 'ticket-end') ids.add(step.station);
    }
    return ids;
  }, [journey]);

  const viewW = 1200;
  const viewH = 1250;
  const cx = viewW / 2;
  const cy = viewH / 2;
  const tx = cx + pan.x - cx * zoom;
  const ty = cy + pan.y - cy * zoom;

  const clampZoom = (z: number) => Math.min(4, Math.max(0.5, z));

  const onWheel = (e: ReactWheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.9;
    setZoom((z) => clampZoom(z * factor));
  };

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    const target = e.target as Element;
    if (target.closest('[data-station]')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ x: e.clientX, y: e.clientY, px: pan.x, py: pan.y });
  };
  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    setPan({ x: drag.px + (e.clientX - drag.x), y: drag.py + (e.clientY - drag.y) });
  };
  const onPointerUp = () => setDrag(null);

  const zoomIn = () => setZoom((z) => clampZoom(z * 1.2));
  const zoomOut = () => setZoom((z) => clampZoom(z / 1.2));
  const resetView = () => { setZoom(1); setPan({ x: 0, y: 0 }); };

  const selectStation = (s: RawStation) => {
    setSelected(s);
    const p = positions.get(s.id);
    if (p) {
      // center on station
      setPan({ x: (cx - p.x) * zoom, y: (cy - p.y) * zoom });
      setZoom((z) => Math.max(z, 1.6));
    }
    setQuery('');
  };

  const useAs = (s: RawStation, which: 'from' | 'to') => {
    if (which === 'from') onSelectOrigin(s);
    else onSelectDestination(s);
  };

  return (
    <div className="map-page">
      <header className="site-header">
        <div className="site-header-inner">
          <div className="brand">
            <div className="brand-text">
              <p className="brand-name">Metro Map</p>
              <p className="brand-subtitle">Delhi NCR Metro &amp; RRTS network</p>
            </div>
          </div>
          <button type="button" className="back-btn" onClick={onBack}>Back to planner</button>
        </div>
      </header>

      <motion.div className="map-layout" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
        <aside className="map-panel">
          <div className="map-search">
            <label className="station-label" htmlFor="map-search">Search station</label>
            <div className="station-control">
              <span className="station-control-icon" aria-hidden="true"><SearchIcon size={16} /></span>
              <input id="map-search" className="station-input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search station" autoComplete="off" />
            </div>
            {query.trim() && results.length > 0 && (
              <ul className="map-search-results">
                {results.map((r) => (
                  <li key={r.station.id}>
                    <button type="button" className="map-search-result" onClick={() => selectStation(r.station)}>
                      <span>{r.station.name}</span>
                      {r.station.hi && <span className="station-option-hi" lang="hi">{r.station.hi}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="map-pick">
            <p className="settings-label">Set selected station as</p>
            <div className="day-toggle">
              <label className={`day-toggle-option${pickMode === 'from' ? ' is-selected' : ''}`}>
                <input type="radio" name="pickMode" checked={pickMode === 'from'} onChange={() => setPickMode('from')} />
                <span>From</span>
              </label>
              <label className={`day-toggle-option${pickMode === 'to' ? ' is-selected' : ''}`}>
                <input type="radio" name="pickMode" checked={pickMode === 'to'} onChange={() => setPickMode('to')} />
                <span>To</span>
              </label>
            </div>
          </div>

          {selected && (
            <div className="map-station-card">
              <p className="tl-label">SELECTED STATION</p>
              <p className="tl-station">{selected.name}</p>
              {selected.hi && <p className="tl-hindi" lang="hi">{selected.hi}</p>}
              <p className="tl-meta">{selected.lines.map((lid) => lineDisplayName(net.lineById.get(lid) ?? { id: lid, name: lid })).join(' · ')}</p>
              <div className="map-station-actions">
                <button type="button" className="map-action-btn" onClick={() => useAs(selected, 'from')}>Set as From</button>
                <button type="button" className="map-action-btn" onClick={() => useAs(selected, 'to')}>Set as To</button>
              </div>
            </div>
          )}

          <div className="map-route-card">
            <p className="settings-label">Route on map</p>
            <p className="tl-meta">From: {origin?.name ?? 'Not selected'}</p>
            <p className="tl-meta">To: {destination?.name ?? 'Not selected'}</p>
            {journey ? (
              <p className="tl-instruction">Highlighted: {formatRupees(journey.fare)} · {formatDuration(journey.timeSec)} · {journey.changes} change{journey.changes === 1 ? '' : 's'}</p>
            ) : (
              <p className="tl-meta">Select both stations to highlight a route.</p>
            )}
          </div>

          <div className="map-legend">
            <p className="settings-label">Lines</p>
            <ul className="map-legend-list">
              {net.lines.map((line) => (
                <li key={line.id} className="map-legend-item">
                  <span className="map-legend-swatch" style={{ backgroundColor: line.color }} />
                  <span>{lineDisplayName(line)}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>

        <div className="map-canvas-wrap">
          <div className="map-controls" aria-label="Map controls">
            <button type="button" className="icon-btn" onClick={zoomIn} aria-label="Zoom in">+</button>
            <button type="button" className="icon-btn" onClick={zoomOut} aria-label="Zoom out">−</button>
            <button type="button" className="icon-btn" onClick={resetView} aria-label="Reset view">⟳</button>
          </div>
          <svg
            ref={svgRef}
            className="map-svg"
            viewBox={`0 0 ${viewW} ${viewH}`}
            onWheel={onWheel}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={onPointerUp}
            role="img"
            aria-label="Delhi NCR transit map"
          >
            <rect x="0" y="0" width={viewW} height={viewH} fill="#f7f3e8" />
            <g transform={`translate(${tx} ${ty}) scale(${zoom})`}>
              {/* lines */}
              {net.lines.map((line) => {
                const path = LINE_PATHS[line.id] ?? [];
                if (path.length < 2) return null;
                const d = path.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
                return <path key={line.id} d={d} fill="none" stroke={line.color} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} />;
              })}
              {/* blue vaishali branch */}
              {LINE_PATHS.blue_vaishali && (
                <path d={LINE_PATHS.blue_vaishali.map((p,i)=>`${i===0?'M':'L'} ${p.x} ${p.y}`).join(' ')} fill="none" stroke={net.lineById.get('blue')?.color ?? '#3b76c0'} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} />
              )}
              {LINE_PATHS.green_branch && (
                <path d={LINE_PATHS.green_branch.map((p,i)=>`${i===0?'M':'L'} ${p.x} ${p.y}`).join(' ')} fill="none" stroke={net.lineById.get('green')?.color ?? '#54ab55'} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} />
              )}

              {/* highlight route */}
              {journey && journey.steps.map((step, idx) => {
                if (step.type !== 'ride') return null;
                const coords = step.stations.map((id) => positions.get(id)).filter(Boolean) as {x:number;y:number}[];
                if (coords.length < 2) return null;
                const d = coords.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
                return <path key={`hl-${idx}`} d={d} fill="none" stroke="#111" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />;
              })}

              {/* stations */}
              {net.stations.map((s) => {
                const p = positions.get(s.id);
                if (!p) return null;
                const isSel = selected?.id === s.id || origin?.id === s.id || destination?.id === s.id;
                const isHi = highlighted.has(s.id);
                const r = isSel ? 5.5 : isHi ? 4.5 : 3;
                return (
                  <g key={s.id} data-station={s.id} onClick={() => { setSelected(s); if (pickMode === 'from') onSelectOrigin(s); else onSelectDestination(s); }} style={{ cursor: 'pointer' }}>
                    <circle cx={p.x} cy={p.y} r={r} fill={isSel ? '#1c1c1c' : '#f7f3e8'} stroke={isHi ? '#111' : '#666'} strokeWidth={isSel ? 2.2 : 1.2} />
                    <text
                      x={p.x + 5}
                      y={p.y - 4}
                      fontSize={isSel ? 9 : isHi ? 7.5 : 5.2}
                      fontFamily="Georgia, 'Times New Roman', serif"
                      fill={isSel ? '#1c1c1c' : isHi ? '#222' : '#555'}
                      paintOrder="stroke"
                      stroke="#f7f3e8"
                      strokeWidth={isSel ? 2 : 1.5}
                      strokeLinejoin="round"
                    >
                      {s.name}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
          <p className="map-hint">Drag to pan. Scroll to zoom. Click a station to select it.</p>
        </div>
      </motion.div>
    </div>
  );
}
