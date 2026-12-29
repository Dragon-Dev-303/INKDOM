/**
 * The night city of Stikaboom behind every menu: sky, moon, two rows of houses, lit windows, a helicopter
 * with a searchlight. Plain SVG that the browser draws once; only a few parts move, by transform or opacity.
 */
function noise(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

interface House { x: number; w: number; h: number; roof: number }
function row(seed: number, min: number, max: number, wide: number): House[] {
  const r = noise(seed);
  const out: House[] = [];
  for (let x = -20; x < 1620;) {
    const w = Math.round(wide * (0.65 + r() * 0.8));
    out.push({ x, w, h: Math.round(min + r() * (max - min)), roof: Math.floor(r() * 4) });
    x += w + Math.round(r() * 8);
  }
  return out;
}
const FAR = row(77, 170, 390, 78);
const NEAR = row(4242, 90, 270, 128);
const r = noise(99);
const STARS = Array.from({ length: 46 }, () => ({ x: Math.round(r() * 1600), y: Math.round(r() * 420), s: 1 + Math.round(r() * 2) }));
const LIGHTS = NEAR.flatMap((b, i) => (i % 2 ? [{ x: b.x + 22, y: 900 - b.h + 30 + (i % 3) * 32, d: (i * 1.7) % 9 }] : []));

const houses = (list: House[], fill: string, windows: string) => list.map((b) => {
  const y = 900 - b.h;
  return (
    <g key={b.x}>
      <path d={`M${b.x} 900V${y}h${b.w}V900z`} fill={fill} />
      {b.roof === 0 && <path d={`M${b.x + b.w * 0.3} ${y}v-26h${b.w * 0.3}v26zM${b.x + b.w * 0.45} ${y - 26}v-24`} fill={fill} stroke={fill} strokeWidth={4} />}
      {b.roof === 1 && <path d={`M${b.x + 8} ${y}v-12h${b.w * 0.4}v12z`} fill={fill} />}
      {b.roof === 2 && <path d={`M${b.x + b.w / 2} ${y}v-46`} stroke={fill} strokeWidth={5} />}
      <rect x={b.x + 12} y={y + 16} width={Math.max(0, Math.floor((b.w - 24) / 24) * 24)} height={b.h} fill={windows} />
    </g>
  );
});

export default function SceneBackdrop() {
  return (
    <div className="scene" aria-hidden="true">
      <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="sc-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0d0f24" /><stop offset=".45" stopColor="#2a1b4d" /><stop offset=".74" stopColor="#8a2f55" /><stop offset="1" stopColor="#ff7a3c" />
          </linearGradient>
          <radialGradient id="sc-moon"><stop offset="0" stopColor="#ffe9b0" stopOpacity=".5" /><stop offset="1" stopColor="#ffe9b0" stopOpacity="0" /></radialGradient>
          <linearGradient id="sc-beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff3c4" stopOpacity=".42" /><stop offset="1" stopColor="#fff3c4" stopOpacity="0" /></linearGradient>
          <pattern id="sc-wf" width="24" height="30" patternUnits="userSpaceOnUse"><rect x="4" y="4" width="8" height="12" fill="#5b3a72" /></pattern>
          <pattern id="sc-wn" width="48" height="60" patternUnits="userSpaceOnUse"><rect x="4" y="6" width="13" height="17" fill="#ffc34d" opacity=".55" /><rect x="28" y="6" width="13" height="17" fill="#0a0c1a" /><rect x="4" y="36" width="13" height="17" fill="#0a0c1a" /><rect x="28" y="36" width="13" height="17" fill="#ffc34d" opacity=".28" /></pattern>
        </defs>
        <rect width="1600" height="900" fill="url(#sc-sky)" />
        {STARS.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.s} fill="#fff" opacity={0.35 + (i % 4) * 0.15} />)}
        <circle cx="1190" cy="210" r="250" fill="url(#sc-moon)" />
        <circle cx="1190" cy="210" r="78" fill="#ffeec2" /><circle cx="1164" cy="190" r="15" fill="#f1d38d" /><circle cx="1215" cy="236" r="20" fill="#f1d38d" /><circle cx="1212" cy="176" r="9" fill="#f1d38d" />
        <g className="scene-clouds" fill="#4a2a63" opacity=".6">
          <path d="M120 300q20-46 74-36 26-40 84-20 60-10 66 34 40 4 34 22H110q-16-2 10 0z" /><path d="M820 380q16-34 58-28 30-34 76-12 44-4 50 26 30 4 24 14H812z" /><path d="M1360 330q16-34 58-28 30-34 76-12 44-4 50 26 30 4 24 14h-216z" />
        </g>
        {houses(FAR, '#351d4c', 'url(#sc-wf)')}
        <g className="scene-chopper">
          <path className="scene-beam" d="M0 26-90 620H110z" fill="url(#sc-beam)" />
          <path d="M-46 0q0-26 40-26h26q26 4 32 26l-6 14q-6 8-20 8h-48q-20-2-24-22z" fill="#12162a" /><path d="M-40-6-128-20v12L-40 8zM-128-34v32" fill="#12162a" stroke="#12162a" strokeWidth="7" />
          <path d="M22-18h10q12 4 16 18H22z" fill="#7cc0ff" opacity=".7" /><path d="M0-26v-12M-30 26v10h70" stroke="#12162a" strokeWidth="5" fill="none" /><ellipse className="scene-rotor" cx="0" cy="-40" rx="92" ry="4" fill="#12162a" />
          <circle className="scene-blink" cx="-128" cy="-36" r="5" fill="#ff5a36" />
        </g>
        {houses(NEAR, '#151530', 'url(#sc-wn)')}
        {LIGHTS.map((l) => <rect key={l.x} className="scene-window" style={{ animationDelay: `-${l.d}s` }} x={l.x} y={l.y} width="13" height="17" fill="#ffe08a" />)}
      </svg>
    </div>
  );
}
