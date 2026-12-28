/** The two typefaces of the game for canvas text. A canvas cannot read CSS variables, so their names are looked up once. */
const FALLBACK = 'system-ui, sans-serif';
let found: { display: string; body: string } | null = null;

function names() {
  if (found) return found;
  if (typeof document === 'undefined' || typeof getComputedStyle === 'undefined') return { display: FALLBACK, body: FALLBACK };
  const css = getComputedStyle(document.documentElement);
  const read = (name: string) => { const v = css.getPropertyValue(name).trim(); return v ? `${v}, ${FALLBACK}` : FALLBACK; };
  found = { display: read('--font-display'), body: read('--font-body') };
  return found;
}

/** `font(900, 20)`: heavy text uses the lettering of the game, lighter text the reading font. */
export function font(weight: number, px: number): string {
  const n = names();
  return weight >= 900 ? `400 ${px}px ${n.display}` : `${weight} ${px}px ${n.body}`;
}
