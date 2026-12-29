import type { MoveCategory } from '../combat/movelist';

/** Fighting methods. The moves of each are in combat/moves.ts (`requires.style`); they replace the common move on the same buttons. */
export type StyleId = 'street' | 'judo' | 'karate' | 'boxing' | 'muaythai' | 'taekwondo' | 'wrestling';

export interface StyleDef {
  id: StyleId;
  name: string;
  icon: string;
  /** One line for the menus. */
  blurb: string;
  /** Move shown in the preview. */
  showMove: string;
  /** Damage per move category. */
  category: Partial<Record<MoveCategory, number>>;
}

export const STYLES: readonly StyleDef[] = [
  { id: 'street', name: 'Street', icon: '👟', blurb: 'A bit of everything: punches, kicks and no rules.', showMove: 'rear_uppercut', category: {} },
  { id: 'judo', name: 'Judo', icon: '🥋', blurb: 'Grab and throw. Blocking does not help against a throw.', showMove: 'judo_seoi', category: { punch: 0.9 } },
  { id: 'karate', name: 'Karate', icon: '👋', blurb: 'Fast straight punches, a guard-crushing chop and a flying side kick.', showMove: 'karate_yoko', category: {} },
  { id: 'boxing', name: 'Boxing', icon: '🥊', blurb: 'Fists only, but what fists: 15% more punch damage.', showMove: 'boxing_gazelle', category: { punch: 1.15 } },
  { id: 'muaythai', name: 'Muay Thai', icon: '🦵', blurb: 'Knees, elbows and the clinch at close range.', showMove: 'thai_flying_knee', category: {} },
  { id: 'taekwondo', name: 'Taekwondo', icon: '🦶', blurb: 'Long high kicks: 10% more kick damage, weaker punches.', showMove: 'tkd_twist', category: { kick: 1.1, punch: 0.85 } },
  { id: 'wrestling', name: 'Wrestling', icon: '🤼', blurb: 'Suplex, tackle and clothesline. Loud and rude.', showMove: 'wrestling_suplex', category: { punch: 0.95 } },
];

export const STYLE_IDS: readonly StyleId[] = STYLES.map((s) => s.id);
export const isStyleId = (v: unknown): v is StyleId => typeof v === 'string' && (STYLE_IDS as readonly string[]).includes(v);
export const getStyle = (id: StyleId | null | undefined): StyleDef => STYLES.find((s) => s.id === id) ?? STYLES[0];
