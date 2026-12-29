'use client';

import { memo, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { BuildingArt } from '@/components/fx/BuildingArt';
import { cityMap, MAP_H, MAP_W, neighbours, type CityMapDef } from '@/meta/cityMap';
import type { BuildingView, CityView } from '@/meta/view';

const ROOFS = ['#e98a66', '#f3b765', '#8fb3d9', '#c99bc4'];
const ZOOMS = [1, 1.5, 2.2];

/** Everything that never changes: water, streets, parks and houses. */
const Ground = memo(function Ground({ m }: { m: CityMapDef }) {
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <rect x="-60" y="-60" width={MAP_W + 120} height={MAP_H + 120} fill="#d9e4b4" />
      <path d={m.blocks} fill="#f4e6c8" />
      <path d={m.parks} fill="#86cf78" />
      <path d={m.sea} fill="none" stroke="#f7e3a6" strokeWidth={26} />
      <path d={m.river} fill="none" stroke="#a7b982" strokeWidth={76} /><path d={m.river} fill="none" stroke="#4aa3e0" strokeWidth={62} /><path d={m.river} fill="none" stroke="#6bbcf0" strokeWidth={34} />
      <path className="map-flow" d={m.river} fill="none" stroke="#d3efff" strokeWidth={4} strokeDasharray="26 90" />
      <path d={m.sea} fill="#4aa3e0" />
      <path d={m.bridges} stroke="#0b0d12" strokeWidth={40} strokeLinecap="butt" /><path d={m.bridges} stroke="#cfd8e6" strokeWidth={33} strokeLinecap="butt" />
      <g fill="none">
        <path d={m.streets} stroke="#bfae8c" strokeWidth={17} /><path d={m.avenues} stroke="#a8691c" strokeWidth={25} />
        <path d={m.streets} stroke="#fffdf6" strokeWidth={12} /><path d={m.avenues} stroke="#ffcf52" strokeWidth={19} />
        <path d={m.avenues} stroke="#fff7dc" strokeWidth={2.5} strokeDasharray="11 13" strokeLinecap="butt" />
      </g>
      {m.houses.map((row, i) => (
        <g key={i} stroke="#5b4334" strokeWidth={1.6}>
          <path d={row.walls} fill="#b98d6c" />
          {row.roofs.map((d, k) => <path key={k} d={d} fill={ROOFS[k]} />)}
        </g>
      ))}
      {m.trees.map((t, i) => <g key={i} stroke="#2d6b3a" strokeWidth={2}><circle cx={t.x} cy={t.y - 7} r={8 + (i % 3)} fill={i % 2 ? '#4fae5a' : '#3f9a4d'} /></g>)}
      {[250, 760, 1290].map((x, i) => <g key={x} transform={`translate(${x} ${MAP_H - 26})`}><g className="map-boat" style={{ animationDelay: `-${i * 7}s` }} stroke="#0b0d12" strokeWidth={2.500}><path d="M-17 0h34l-7 10h-20z" fill="#a5673f" /><path d="M0 0v-27" /><path d="M2-26q18 7 15 21H2z" fill={['#ff5a36', '#fff7e3', '#ffd23f'][i]} /></g></g>)}
    </g>
  );
});

function Site({ b, at, state, onSelect }: { b: BuildingView; at: CityMapDef['sites'][number]; state: '' | ' on' | ' near'; onSelect: () => void }) {
  const color = b.owner?.color ?? null;
  const mark = b.siege ? '⚔️' : b.attack.kind === 'shielded' ? '🛡️' : b.owner && b.attack.kind === 'open' ? '🎯' : null;
  const what = `${b.owner ? `held by ${b.owner.name}` : 'free'}${b.siege ? ', siege running' : b.attack.kind === 'shielded' ? ', protected' : ''}`;
  return (
    <g className={`map-site${state}`} role="button" tabIndex={0} aria-pressed={state === ' on'} aria-label={`${b.def.name}: ${what}`} onClick={onSelect}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(); } }}>
      <path className="map-plot" d={at.block} fill={color ?? '#fffaf0'} />
      {b.siege && <circle className="city-ring" cx={at.x} cy={at.y} r={58} stroke="#ff2d2d" />}
      <g className="map-house"><BuildingArt kind={b.def.archetype} floors={b.def.floors} color={color} emblem={b.owner?.emblem} onMap={{ x: at.x, y: at.y + 30 }} /></g>
      <text className="map-name" x={at.x} y={at.y + 48} textAnchor="middle">{b.def.street}</text>
      {mark && <text className={b.siege ? 'city-fight' : undefined} x={at.x + 40} y={at.y - 22} fontSize={30} textAnchor="middle">{mark}</text>}
    </g>
  );
}

/** The city as a street map. Pick a building to light up its roads; zoom with the buttons, move by dragging. */
export function CityMap({ city, selected, onSelect }: { city: CityView; selected: string | null; onSelect: (id: string | null) => void }) {
  const m = cityMap(city.def.id);
  const [zoom, setZoom] = useState(0);
  const view = useRef<HTMLDivElement>(null);
  const middle = useRef<{ x: number; y: number } | null>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const sel = city.buildings.findIndex((b) => b.def.id === selected);
  const near = sel < 0 ? [] : neighbours(m, sel);

  // Zooming keeps the picked building, or else the middle, in view.
  useLayoutEffect(() => {
    const v = view.current;
    const c = middle.current;
    if (!v || !c) return;
    v.scrollLeft = c.x * v.scrollWidth - v.clientWidth / 2;
    v.scrollTop = c.y * v.scrollHeight - v.clientHeight / 2;
  }, [zoom]);
  // On a phone the map is wider than the screen: it opens on its middle.
  useLayoutEffect(() => { const v = view.current; if (v) v.scrollLeft = (v.scrollWidth - v.clientWidth) / 2; }, []);
  const zoomTo = (z: number) => {
    const v = view.current;
    if (!v) return;
    middle.current = sel >= 0 ? { x: m.sites[sel].x / MAP_W, y: m.sites[sel].y / MAP_H } : { x: (v.scrollLeft + v.clientWidth / 2) / v.scrollWidth, y: (v.scrollTop + v.clientHeight / 2) / v.scrollHeight };
    setZoom(z);
  };
  const down = (e: PointerEvent) => { const v = view.current; if (v && e.pointerType === 'mouse' && e.button === 0) drag.current = { x: e.clientX, y: e.clientY, left: v.scrollLeft, top: v.scrollTop, moved: false }; };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    const v = view.current;
    if (!d || !v) return;
    if (!e.buttons) { drag.current = null; return; }
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) d.moved = true;
    if (d.moved) { v.scrollLeft = d.left - e.clientX + d.x; v.scrollTop = d.top - e.clientY + d.y; }
  };

  // Lower buildings stand in front of the ones behind them.
  const order = city.buildings.map((_, i) => i).sort((a, b) => m.sites[a].y - m.sites[b].y);
  return (
    <div className="city-map">
      <div ref={view} className="city-map-view" onPointerDown={down} onPointerMove={move} onPointerLeave={() => { drag.current = null; }}
        onClickCapture={(e) => { if (drag.current?.moved) { e.stopPropagation(); e.preventDefault(); } drag.current = null; }}>
        <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} style={{ '--zoom': ZOOMS[zoom] } as CSSProperties} role="group" aria-label={`Street map of ${city.def.name} with ${city.buildings.length} buildings`}
          onClick={(e) => { if (!(e.target as Element).closest('.map-site')) onSelect(null); }}>
          <Ground m={m} />
          {sel >= 0 && <g key={sel} className="map-roads">{m.links.filter((l) => l.a === sel || l.b === sel).map((l) => <g key={`${l.a}-${l.b}`}><path d={l.path} /><path d={l.path} /></g>)}</g>}
          {order.map((i) => { const b = city.buildings[i]; return <Site key={b.def.id} b={b} at={m.sites[i]} state={i === sel ? ' on' : near.includes(i) ? ' near' : ''} onSelect={() => onSelect(b.def.id === selected ? null : b.def.id)} />; })}
        </svg>
      </div>
      <div className="city-map-zoom" role="group" aria-label="Zoom">
        <button type="button" aria-label="Zoom in" disabled={zoom === ZOOMS.length - 1} onClick={() => zoomTo(zoom + 1)}>+</button>
        <button type="button" aria-label="Zoom out" disabled={zoom === 0} onClick={() => zoomTo(zoom - 1)}>−</button>
      </div>
      <span className="city-map-title" aria-hidden="true">{city.def.name}</span>
    </div>
  );
}
