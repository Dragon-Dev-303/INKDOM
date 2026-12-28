import type { BuildingArchetype } from '@/meta/world';

const INK = '#0b0d12';
/** Width, wall colour and what stands on the roof of every kind of building. */
const LOOK: Record<BuildingArchetype, { w: number; wall: string; dark: string; roof: 'gable' | 'tank' | 'chimney' | 'cross' | 'siren' | 'dome' | 'mast' | 'dish' }> = {
  apartment: { w: 92, wall: '#e8865a', dark: '#b85c35', roof: 'tank' }, office: { w: 104, wall: '#7fb0e8', dark: '#4d7dba', roof: 'mast' }, factory: { w: 150, wall: '#b08a72', dark: '#7f5e4a', roof: 'chimney' },
  hospital: { w: 118, wall: '#f1eee6', dark: '#bdb8d0', roof: 'cross' }, 'police-station': { w: 112, wall: '#6d7fd6', dark: '#4553a3', roof: 'siren' }, laboratory: { w: 98, wall: '#74cfae', dark: '#3f977a', roof: 'dome' },
  tower: { w: 68, wall: '#c7a4e8', dark: '#8d68b5', roof: 'mast' }, 'command-center': { w: 140, wall: '#8d97a8', dark: '#5d6678', roof: 'dish' },
};

/** A building of the world map: its real number of floors, lit windows, and the flag of its owner on the roof. */
export function BuildingArt({ kind, floors, color, emblem, big = false, fight = false }: { kind: BuildingArchetype; floors: number; color: string | null; emblem?: string; big?: boolean; fight?: boolean }) {
  const k = LOOK[kind];
  const W = 240;
  const H = big ? 330 : 128;
  const fh = big ? Math.min(34, 226 / floors) : Math.min(13, 74 / floors);
  const w = big ? k.w * 1.2 : k.w * 0.72;
  const x = (W - w) / 2;
  const ground = H - (big ? 18 : 7);
  const top = ground - floors * fh;
  const cols = Math.max(3, Math.round(w / (big ? 27 : 17)));
  const gap = w / cols;
  const s = big ? 1 : 0.5;
  const sw = big ? 4 : 2.5;
  const fx = x + w * 0.24;
  const pole = 54 * s;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax meet" aria-hidden="true" stroke={INK} strokeWidth={sw} strokeLinejoin="round">
      <g transform={`translate(${x + w * 0.72} ${top})`}>
        {k.roof === 'gable' && <path d={`M${-30 * s} 0 0 ${-26 * s} ${30 * s} 0z`} fill={k.dark} />}
        {k.roof === 'tank' && <><path d={`M${-12 * s} 0v${-14 * s}M${12 * s} 0v${-14 * s}`} /><path d={`M${-17 * s} ${-14 * s}v${-20 * s}L0 ${-46 * s}l${17 * s} ${12 * s}v${20 * s}z`} fill="#a5673f" /></>}
        {k.roof === 'chimney' && <><path d={`M${-12 * s} 0v${-44 * s}h${18 * s}V0z`} fill={k.dark} /><g fill="#cfd8e6"><circle className="smoke" cx={-3 * s} cy={-54 * s} r={9 * s} /></g></>}
        {k.roof === 'cross' && <><rect x={-19 * s} y={-36 * s} width={38 * s} height={36 * s} fill="#fff" /><path d={`M0 ${-29 * s}v${22 * s}M${-11 * s} ${-18 * s}h${22 * s}`} stroke="#e2391b" strokeWidth={8 * s} /></>}
        {k.roof === 'siren' && <><path d={`M${-15 * s} 0v${-9 * s}h${30 * s}V0z`} fill="#cfd8e6" /><path className="siren" d={`M${-10 * s} ${-9 * s}a${10 * s} ${13 * s} 0 0 1 ${20 * s} 0z`} fill="#ff5a36" /></>}
        {k.roof === 'dome' && <path d={`M${-24 * s} 0a${24 * s} ${24 * s} 0 0 1 ${48 * s} 0z`} fill="#b7f0dc" />}
        {k.roof === 'mast' && <><path d={`M0 0v${-46 * s}M${-9 * s} ${-14 * s}h${18 * s}M${-6 * s} ${-28 * s}h${12 * s}`} /><circle className="siren" cx={0} cy={-49 * s} r={5 * s} fill="#ff5a36" /></>}
        {k.roof === 'dish' && <><path d={`M0 0v${-16 * s}`} /><path d={`M${-22 * s} ${-36 * s}a${24 * s} ${24 * s} 0 0 0 ${36 * s} ${24 * s}z`} fill="#fff7e3" /></>}
      </g>
      <path d={`M${fx} ${top}v${-pole}`} strokeWidth={sw * 2} /><path d={`M${fx} ${top}v${-pole}`} stroke="#cfd8e6" strokeWidth={sw * 0.8} />
      {color && (
        <g className="building-flag">
          <path d={`M${fx} ${top - pole}h${48 * s}l${-9 * s} ${14 * s} ${9 * s} ${14 * s}h${-48 * s}z`} fill={color} />
          {emblem && <text x={fx + 19 * s} y={top - pole + 21 * s} textAnchor="middle" fontSize={20 * s} fill="#fff" stroke="none">{emblem}</text>}
        </g>
      )}
      <rect x={x} y={top} width={w} height={ground - top} fill={k.wall} />
      <rect x={x + w * 0.86} y={top} width={w * 0.14} height={ground - top} fill={k.dark} stroke="none" />
      {Array.from({ length: floors }, (_, f) => (
        <g key={f}>
          {f > 0 && <path d={`M${x} ${top + f * fh}h${w}`} strokeWidth={sw * 0.6} />}
          {Array.from({ length: cols }, (_, c) => (f === floors - 1 && c === Math.floor(cols / 2)
            ? <rect key={c} x={x + c * gap + gap * 0.14} y={ground - fh * 0.82} width={gap * 0.72} height={fh * 0.82} fill="#7a4a2a" strokeWidth={sw * 0.6} />
            : <rect key={c} className={(f * 5 + c * 3) % 7 === 0 ? 'scene-window' : undefined} style={(f * 5 + c * 3) % 7 === 0 ? { animationDelay: `-${(f * 3 + c) % 9}s` } : undefined}
              x={x + c * gap + gap * 0.24} y={top + f * fh + fh * 0.24} width={gap * 0.52} height={fh * 0.5} fill={(f * 7 + c * 5) % 3 ? '#ffd76b' : '#2b2f5e'} strokeWidth={sw * 0.5} />))}
        </g>
      ))}
      <rect x={x - 5 * s} y={top - 5 * s} width={w + 10 * s} height={9 * s} fill={k.dark} />
      <path d={`M-4 ${ground}h${W + 8}v${H}h${-W - 8}z`} fill="#3b2b52" />
      {fight && <g className="city-fight" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}><text x={W / 2} y={top + (ground - top) / 2 + 14 * s} textAnchor="middle" fontSize={56 * s} stroke="none">⚔️</text></g>}
    </svg>
  );
}

/** A piece of land drawn from its box: soft, uneven coast, the same one every time. */
export function coast(b: { x: number; y: number; w: number; h: number }, seed: number, pad = 0): string {
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const n = 22;
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const wob = 0.94 + 0.05 * Math.sin(i * 2.4 + seed * 1.7) + 0.035 * Math.sin(i * 5.1 + seed * 3.1);
    // Between an ellipse and a box, so that every city stands on land.
    const p = 4.4;
    const r = (Math.abs(Math.cos(a)) ** p + Math.abs(Math.sin(a)) ** p) ** (-1 / p);
    return [cx + Math.cos(a) * r * (b.w / 2 - 6 + pad) * wob, cy + Math.sin(a) * r * (b.h / 2 - 6 + pad) * wob] as const;
  });
  const mid = (i: number) => { const p = pts[i % n]; const q = pts[(i + 1) % n]; return `${((p[0] + q[0]) / 2).toFixed(1)} ${((p[1] + q[1]) / 2).toFixed(1)}`; };
  return `M${mid(0)}${pts.map((_, i) => `Q${pts[(i + 1) % n][0].toFixed(1)} ${pts[(i + 1) % n][1].toFixed(1)} ${mid(i + 1)}`).join('')}Z`;
}
