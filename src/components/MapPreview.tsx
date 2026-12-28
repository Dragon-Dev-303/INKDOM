import { BUILDING, type LevelDef } from '@/game/level/building';
import type { ObjectiveKind, Team } from '@/game/sim/types';

const TEAM_FILL: Record<Team, string> = { ATTACKER: '#E4572E', DEFENDER: '#2E86DE', EMERALD: '#22C55E', AMBER: '#EAB308' };
const TEAM_MARK: Record<Team, string> = { ATTACKER: '▲', DEFENDER: '■', EMERALD: '●', AMBER: '◆' };

/**
 * Static SVG preview of a battlefield: structure, stairs, spawns and the objective
 * (siege flag zone + routes, CTF bases, territory zones). Used by the mode setup screen.
 */
export default function MapPreview({ level = BUILDING, objective = 'SIEGE', teams = ['ATTACKER', 'DEFENDER'] }: {
  level?: LevelDef; objective?: ObjectiveKind; teams?: readonly Team[];
}) {
  const L = level;
  const cam = L.camera;
  const w = cam.x1 - cam.x0;
  const h = cam.y1 - cam.y0;
  const X = (x: number) => x - cam.x0;
  const Y = (y: number) => cam.y1 - y;
  const pts = (p: number[][]) => p.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ');
  const interiors = L.interiors ?? [{ ...L.building, y0: 0 }, ...(L.housing ? [L.housing] : [])];
  const fs = Math.max(0.7, w / 48);
  const siege = objective === 'SIEGE' && !!L.gates;
  // The attackers' way up: along every floor from stairs to stairs, then to the flag.
  const route = [[-7, 0.6], ...L.stairs.flatMap((s) => [[s.foot.x, s.foot.y + 0.6], [s.top.x, s.top.y + 0.6]]), [L.flagPoleX ?? 0, (L.flagZone?.y0 ?? 0) + 0.6]];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Map preview: ${L.name}. ${L.blurb}`}>
      <rect x={0} y={0} width={w} height={h} fill="#1B1F2A" />
      {(L.skyline ?? []).map(([x, hh], i) => <rect key={`s${i}`} x={X(x)} y={Y(hh)} width={2.2} height={hh} fill="#20263a" />)}
      {interiors.map((r, i) => <rect key={`i${i}`} x={X(r.x0)} y={Y(r.y1)} width={r.x1 - r.x0} height={r.y1 - r.y0} fill={L.theme?.interior ?? '#343a46'} />)}
      {L.solids.slice(3).map((s, i) => (
        <rect key={i} x={X(s.x0)} y={Y(s.y1)} width={s.x1 - s.x0} height={s.y1 - s.y0} fill={L.theme?.wall ?? '#6B7280'} />
      ))}
      <rect x={X(cam.x0)} y={Y(0)} width={w} height={1} fill="#2a2f3a" />
      {(L.platforms ?? []).map((s, i) => (
        <rect key={`f${i}`} x={X(s.x0)} y={Y(s.y1)} width={s.x1 - s.x0} height={s.y1 - s.y0} fill="#94a3b8" />
      ))}
      {(L.guns ?? []).map((g) => (
        <g key={g.name} stroke={TEAM_FILL[g.team]} strokeWidth={0.4}>
          <line x1={X(g.x)} y1={Y(g.floor * 4)} x2={X(g.x)} y2={Y(g.floor * 4 + 1.2)} />
          <line x1={X(g.x)} y1={Y(g.floor * 4 + 1.2)} x2={X(g.x + g.dir * 1.6)} y2={Y(g.floor * 4 + 1.2)} />
        </g>
      ))}
      {L.stairs.map((s) => (
        <line key={s.id} x1={X(s.foot.x)} y1={Y(s.foot.y)} x2={X(s.top.x)} y2={Y(s.top.y)} stroke="#9CA3AF" strokeWidth={0.25} />
      ))}
      {objective === 'SIEGE' && (L.panes ?? []).map((p, i) => (
        <rect key={`p${i}`} x={X(p.rect.x0)} y={Y(p.rect.y1)} width={p.rect.x1 - p.rect.x0} height={p.rect.y1 - p.rect.y0} fill="#41557a" />
      ))}
      {objective === 'SIEGE' && (L.gates ?? []).map((g) => (
        <rect key={g.id} x={X(g.rect.x0) - 0.05} y={Y(g.rect.y1)} width={g.rect.x1 - g.rect.x0 + 0.1} height={g.rect.y1 - g.rect.y0} fill="#c9a227" />
      ))}
      {L.ladders.filter((l) => l.slab === undefined).map((l) => (
        <line key={l.id} x1={X(l.x)} y1={Y(l.y0)} x2={X(l.x)} y2={Y(l.y1 + 0.8)} stroke="#a08a5a" strokeWidth={0.3} strokeDasharray="0.3 0.2" />
      ))}
      {objective === 'SIEGE' && L.flagZone && (
        <>
          <rect x={X(L.flagZone.x0)} y={Y(L.flagZone.y1)} width={L.flagZone.x1 - L.flagZone.x0} height={L.flagZone.y1 - L.flagZone.y0} fill="#F4D35E" opacity={0.35} />
          <text x={X((L.flagZone.x0 + L.flagZone.x1) / 2)} y={Y(L.flagZone.y1 + 0.6)} fontSize={0.9} fill="#F4D35E" textAnchor="middle" fontWeight={800}>FLAG</text>
        </>
      )}
      {siege && (
        <>
          <polyline points={pts(route)} fill="none" stroke="#E4572E" strokeWidth={0.18} strokeDasharray="0.6 0.3" />
          <polyline points={pts([[-7, 1.2], [-1, 1.2], [-1, 4.9], [3, 4.9]])} fill="none" stroke="#fbbf24" strokeWidth={0.18} strokeDasharray="0.3 0.3" />
          <text x={X(-11.5)} y={Y(5.6)} fontSize={0.6} fill="#fbbf24">outside ladder (opens after F2)</text>
        </>
      )}
      {objective === 'CTF' && teams.map((t) => {
        const b = L.ctfBases?.[t];
        if (!b) return null;
        return (
          <g key={`b${t}`}>
            <rect x={X(b.x - 1.2)} y={Y(b.y + 2.6)} width={2.4} height={2.6} fill={TEAM_FILL[t]} opacity={0.25} />
            <line x1={X(b.x)} y1={Y(b.y)} x2={X(b.x)} y2={Y(b.y + 2.4)} stroke="#D1D5DB" strokeWidth={0.12} />
            <polygon points={pts([[b.x, b.y + 2.4], [b.x + 1.2, b.y + 2.1], [b.x, b.y + 1.8]])} fill={TEAM_FILL[t]} />
          </g>
        );
      })}
      {objective === 'TERRITORY' && (L.zones ?? []).map((z) => (
        <g key={z.id}>
          <rect x={X(z.rect.x0)} y={Y(z.rect.y1)} width={z.rect.x1 - z.rect.x0} height={z.rect.y1 - z.rect.y0} fill="#F4D35E" opacity={0.22} />
          <text x={X((z.rect.x0 + z.rect.x1) / 2)} y={Y(z.rect.y1 + 0.5)} fontSize={fs} fill="#F4D35E" textAnchor="middle" fontWeight={900}>{z.id}</text>
        </g>
      ))}
      {teams.map((t) => {
        const sp = L.spawns[t]?.[0];
        if (!sp) return null;
        return <text key={`p${t}`} x={X(sp.x)} y={Y(sp.y + 1.4)} fontSize={fs} fill={TEAM_FILL[t]} textAnchor="middle" fontWeight={900}>{TEAM_MARK[t]}</text>;
      })}
      {L.labelX !== undefined && L.floors.map((f) => (
        <text key={f.id} x={X(L.labelX!)} y={Y(f.y + 0.6)} fontSize={fs} fill="#9CA3AF" textAnchor="end">{f.name}</text>
      ))}
    </svg>
  );
}
