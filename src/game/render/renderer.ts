import { CONTROL_LABELS, type controlLabels } from '../config/controls';
import { getMove } from '../combat/moves';
import type { MoveDef } from '../combat/types';
import { getWeapon, gunOf } from '../config/weapons';
import { getBotType } from '../config/botTypes';
import { getCharacter } from '../config/characters';
import { evadeOf } from '../config/evades';
import { TUNING } from '../config/tuning';
import type { LevelDef } from '../level/building';
import type { ResolvedCosmetics } from '../config/shop';
import { attackPhase, hitbox, hurtbox, isAlive } from '../sim/combat';
import { floorCondition, partsOf, repairSpot } from '../sim/damage';
import { defendersInRoom, nextDoor, flagLocked } from '../sim/siege';
import { drawDecor } from './decorArt';
import { drawHelicopter, drawTruck } from './ridesArt';
import { drawDrone, drawTrap } from './trapArt';
import { drawEmote } from './emoteArt';
import type { EmoteBoard } from '../presentation/EmoteBoard';
import { PREP, TRAPS } from '../config/traps';
import { openSlabs, solidView } from '../sim/floors';
import { inPrep, trapSpot } from '../sim/traps';
import { slabPart } from '../sim/damage';
import { grabSpot, kindOf } from '../sim/objects';
import { mountNear, mountOf } from '../sim/mounts';
import { drawMount, drawSkillShot, skillColors } from './mountArt';
import { type Book, bookOf, canSkill, castsSpells, SKILL_KEYS, SPELLS } from '../combat/blades';
import { signatureOf } from '../combat/signatureMoves';
import { canReinforce } from '../sim/match';
import { LESSONS, type LessonId } from '../story/lessons';
import { drawDecoy, drawEvade, evadeAlpha } from './evadeArt';
import { drawCastAbove, drawCastBelow, drawMagicShot, drawSwirl, lightning, magicColors, spins } from './magicArt';
import { entrance, helicopter, roofDrop, truck } from '../sim/rides';
import { getStyle } from '../config/styles';
import { playerLabel, TEAM_SHAPE, teamLabel } from '../sim/teams';
import type { Fighter, MatchState, Team } from '../sim/types';
import type { Fx } from './fx';
import { drawFigure, type FigureStyle, type Mood } from './figure';
import { plantFeet, type Feet } from './footwork';
import { mixJoints, Ragdoll } from './ragdoll';
import { react, REACT_TICKS } from './reactions';
import { drawGripHand, drawRocket, drawWeapon, gripWithBothHands, screenDir, shoulderGun } from './weaponArt';
import { drawBotGear, drawHeadgear, drawShield } from './characterLook';
import { BattleShop } from '../core/battleShop';
import { BuyMenu } from '../core/buyMenu';
import type { MouseInput } from '../core/mouse';
import type { PlayerPanels } from '../core/playerInput';
import { ROUNDS } from '../config/rounds';
import { pelletsOf, TRIGGER_MOVE } from '../sim/arms';
import { muzzleY } from '../sim/shots';
import { getRoomType } from '../config/rooms';
import { drawAir, drawDark, drawScene, type Light, type Stage } from './roomArt';
import { SHOP, TOOLS } from '../config/tools';
import { canBuy, shopOpen } from '../sim/tools';
import { bossAwake, fightOf, storyBoss, storyHero } from '../sim/story';
import { storyOf } from '../story/catalog';
import type { Story } from '../story/types';
import { type BubbleBox, drawBubble, drawFence, drawNpcs, drawProps as drawStoryProps, drawRoad, drawStoryAir, drawStorySky } from './storyArt';
import { drawHat } from './cosmetics';
import { baseStance, cheerPose, clipFor, mixPose, panicArms, poseFor, solveRig, turnJoints, WEAPON_LENGTH, type Joints, type Pose, type Vec } from './rig';

/** Drawn width of a siege door leaf (the solid part stays the gate's thin rect). */
const DOOR_W = 1.05;

/** Frames used to crossfade between animation states (mocap clips start from varied stances). */
const BLEND_TICKS = 4;
/** Impacts and strikes must read instantly: blending into them would soften the hit. */
const FAST_BLEND: Partial<Record<Fighter['action'], number>> = { HITSTUN: 1, BLOCKSTUN: 1, GUARDBREAK: 1, ATTACK: 2 };

/** Joints that swing on after a movement. */
const SOFT: readonly (keyof Pose)[] = ['aF', 'eF', 'aB', 'eB', 'kF', 'kB', 'torso', 'neck'];

export interface Palette {
  attacker: string; defender: string; attackerDark: string; defenderDark: string;
  emerald: string; amber: string; emeraldDark: string; amberDark: string;
  outline: number;
}

export const PALETTES: Record<'standard' | 'highContrast', Palette> = {
  standard: {
    attacker: '#E4572E', defender: '#2E86DE', attackerDark: '#9E3A1E', defenderDark: '#1D5C9C',
    emerald: '#22C55E', amber: '#EAB308', emeraldDark: '#15803D', amberDark: '#A16207', outline: 0,
  },
  highContrast: {
    attacker: '#FFB000', defender: '#00B3FF', attackerDark: '#B37B00', defenderDark: '#007DB3',
    emerald: '#7CFF6B', amber: '#FF6BD6', emeraldDark: '#3DA82F', amberDark: '#B3329A', outline: 1,
  },
};

/** " · Tank" for the HUD; empty for untyped bosses. */
function typeTag(f: Fighter): string {
  const c = getCharacter(f.character);
  return c ? ` · ${c.name}` : '';
}

export function teamColor(pal: Palette, team: Team): string {
  return team === 'ATTACKER' ? pal.attacker : team === 'DEFENDER' ? pal.defender : team === 'EMERALD' ? pal.emerald : pal.amber;
}
export function teamDark(pal: Palette, team: Team): string {
  return team === 'ATTACKER' ? pal.attackerDark : team === 'DEFENDER' ? pal.defenderDark : team === 'EMERALD' ? pal.emeraldDark : pal.amberDark;
}

export interface Banner { text: string; sub?: string; color: string; until: number; start: number }
export interface Toast { text: string; color: string; until: number }

export interface RenderOptions {
  palette: Palette;
  showHints: boolean;
  debug: boolean;
  showFps: boolean;
  fps: number;
  stepMs: number;
  now: number;
  banners: Banner[];
  toasts: Toast[];
  smallWindow: boolean;
  /** Cosmetic loadout per player index (0 = P1, 1 = P2); applied to that player's boss only. */
  cosmetics?: readonly (ResolvedCosmetics | null)[];
  /** Close camera: player slots to keep in view. Omitted = the whole level. */
  follow?: readonly number[];
  /** Online: the only player whose status line is shown. */
  you?: number;
  /** Key hints per player (defaults to the local two-player layouts). */
  controlHints?: readonly (ReturnType<typeof controlLabels> | null)[];
  /** Shop, gear and buy panels of the players at this screen, per player slot. */
  panels?: readonly (PlayerPanels | null)[];
  /** Mouse of the player at this screen, when they may aim with it. */
  mouse?: MouseInput;
  /** Player names shown in the HUD (online). */
  playerNames?: readonly (string | null)[];
  /** Accessibility: no white flash on hits; captions; size of the display. */
  calm?: boolean;
  caption?: string | null;
  uiScale?: number;
  /** Emotions shown over the bosses' heads. */
  emotes?: EmoteBoard;
}

const COLORS = {
  letterbox: '#0d0f15',
  skyTop: '#1B1F2A',
  skyBottom: '#262c3d',
  skyline: '#20263a',
  interior: '#343a46',
  wall: '#6B7280',
  slab: '#4B5563',
  pocket: '#3F4652',
  pocketLine: '#545c69',
  stair: '#9CA3AF',
  ladder: '#a08a5a',
  door: '#c9a227',
  street: '#2a2f3a',
  flag: '#F4D35E',
  text: '#F3F4F6',
  muted: '#9CA3AF',
};


/** Repeatable random numbers, so damage looks the same every frame and on every screen. */
function seeded(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

/** Height of the world shown around one player by the close camera. */
const CLOSE_VIEW = 9.5;
const CHEER_TICKS = 70;
const TURN_TICKS = 7;
/** After-images stay this long. */
const GHOST_TICKS = 14;
/** Middle joint and end of each limb. */
const LIMBS = [['elbowF', 'handF'], ['elbowB', 'handB'], ['kneeF', 'footF'], ['kneeB', 'footB']] as const;
const KICK_MOVES = new Set(['cartwheel', 'back_flip', 'flip_heel', 'leapfrog', 'slide_through', 'helicopter', 'head_bounce', 'meteor', 'sweep', 'knee', 'spear_vault', 'gun_boot', 'toe_stomp', 'thai_clinch']);

interface Loose {
  body: Ragdoll | null;
  tick: number;
  /** Last loose joints, blended into the pose while getting up. */
  last: Joints | null;
  /** Recent path of the striking hand, foot or weapon tip. */
  arc: { x: number; y: number; tick: number }[];
  move: string;
  kos: number;
  cheerUntil: number;
  /** Gun at the shoulder: 0 = arms as posed, 1 = shouldered. */
  hold: number;
  holdTick: number;
  /** Rounds seen last tick and the recoil of free fire, 1 → 0. */
  ammo: number;
  recoil: number;
  feet: Feet | null;
  /** Ticks spent standing about. */
  idle: number;
  /** Squash and stretch on a spring: − = pressed down, + = stretched. */
  squash: number; squashV: number;
  /** Falling speed before landing and running speed a moment ago. */
  fall: number; speed: number;
  facing: 1 | -1; turnedAt: number;
  /** The figure of the last few ticks (world), for smears, whipping limbs and after-images. */
  past: { tick: number; j: Joints; still: boolean }[];
  /** Jumps so far, and the somersault of this one (rig.ts `Look.flip`). */
  jumps: number; flip: number;
  /** Comic reaction under way. */
  react: { n: number; since: number };
}

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private scale = 1;
  private ox = 0;
  private oy = 0;
  private fx: Fx | null = null;
  /** Close camera: centre in game units and zoom, eased towards the players. */
  private cam: { x: number; y: number; scale: number; at: number } | null = null;
  private fitScale = 1;
  /** The level with the holes that are open now: loose bodies and dropped weapons fall through them. */
  private solid: LevelDef;
  /** Render-only memory per fighter: loose body, swing arcs and celebrations. */
  private loose = new Map<number, Loose>();
  /** Render-side pose memory per fighter for crossfades (never read by the simulation). */
  private poseMemory = new Map<number, { key: string; from: Pose; since: number; last: Pose; tick: number; vel: Partial<Record<keyof Pose, number>>; soft: Pose; attacks: number }>();

  constructor(private canvas: HTMLCanvasElement, private level: LevelDef) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D not supported');
    this.ctx = ctx;
    this.solid = level;
    this.resize();
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = Math.max(1, Math.floor(rect.width));
    this.h = Math.max(1, Math.floor(rect.height));
    this.canvas.width = Math.floor(this.w * this.dpr);
    this.canvas.height = Math.floor(this.h * this.dpr);
    const cam = this.level.camera;
    const cw = cam.x1 - cam.x0;
    const ch = cam.y1 - cam.y0;
    // Leave room for the HUD bands at the top and bottom.
    const hudTop = 0.15 * this.h;
    const hudBottom = 0.07 * this.h;
    const availH = this.h - hudTop - hudBottom;
    this.scale = this.fitScale = Math.min(this.w / cw, availH / ch);
    this.ox = (this.w - cw * this.scale) / 2 - cam.x0 * this.scale;
    this.oy = hudTop + (availH - ch * this.scale) / 2 + cam.y1 * this.scale;
  }

  private sx(x: number) { return this.ox + x * this.scale; }
  private sy(y: number) { return this.oy - y * this.scale; }
  /** Canvas pixels → game units, as last drawn. */
  toWorld(px: number, py: number): Vec { return { x: (px - this.ox) / this.scale, y: (this.oy - py) / this.scale }; }

  /** Follow the players: near enough to read the moves, wide enough to see the floor around them. */
  private moveCamera(state: MatchState, opt: RenderOptions) {
    // During trap time an attacker looks through the drone.
    const targets = (opt.follow ?? []).flatMap((p) => {
      const d = inPrep(state) ? state.drones[p] : undefined;
      if (d && state.config.players[p]?.team === 'ATTACKER') return [{ x: d.x, y: d.y - 1.5, facing: 0 }];
      let f = state.fighters.find((o) => o.isBoss && o.playerIndex === p);
      // Out for this round: watch a teammate.
      if (f && state.rounds && !isAlive(f)) f = state.fighters.find((o) => o.isBoss && o.team === f!.team && isAlive(o)) ?? f;
      return f ? [{ x: f.pos.x, y: f.pos.y, facing: f.facing }] : [];
    });
    // The big boss belongs in the picture.
    if (state.story && targets.length && bossAwake(state)) { const b = storyBoss(state); targets.push({ x: b.pos.x, y: b.pos.y, facing: 0 }); }
    // Look a little further towards the crosshair.
    const m = opt.mouse?.active && targets.length === 1 ? opt.mouse : null;
    const lookX = m ? Math.max(-1, Math.min(1, (m.x / this.w) * 2 - 1)) * 3.5 : 0;
    const lookY = m ? Math.max(-1, Math.min(1, 1 - (m.y / this.h) * 2)) * 1.5 : 0;
    const L = this.level.camera;
    const top = 0.15 * this.h;
    const area = this.h * 0.78;
    let goal = { x: (L.x0 + L.x1) / 2, y: (L.y0 + L.y1) / 2, scale: this.fitScale };
    if (targets.length) {
      const xs = targets.map((f) => f.x + (m ? lookX : f.facing * 1.2));
      const ys = targets.map((f) => f.y + lookY);
      const spanX = Math.max(...xs) - Math.min(...xs) + 11;
      const spanY = Math.max(...ys) - Math.min(...ys) + CLOSE_VIEW;
      goal = {
        x: (Math.max(...xs) + Math.min(...xs)) / 2, y: (Math.max(...ys) + Math.min(...ys)) / 2 + 2.2,
        scale: Math.max(this.fitScale, Math.min(this.w / spanX, area / spanY)),
      };
    }
    const dt = this.cam ? Math.max(0, Math.min(0.1, (opt.now - this.cam.at) / 1000)) : 1;
    const c = this.cam ?? { ...goal, at: opt.now };
    const k = 1 - Math.exp(-dt * 5);
    const kz = 1 - Math.exp(-dt * 2.5);
    this.cam = c;
    c.at = opt.now;
    c.x += (goal.x - c.x) * k;
    c.y += (goal.y - c.y) * k;
    c.scale += (goal.scale - c.scale) * kz;
    // Never look past the edge of the level; centre it when it is smaller than the screen.
    const halfW = this.w / 2 / c.scale;
    const halfH = area / 2 / c.scale;
    const x = L.x1 - L.x0 <= halfW * 2 ? (L.x0 + L.x1) / 2 : Math.max(L.x0 + halfW, Math.min(L.x1 - halfW, c.x));
    const y = L.y1 - L.y0 <= halfH * 2 ? (L.y0 + L.y1) / 2 : Math.max(L.y0 + halfH, Math.min(L.y1 - halfH, c.y));
    this.scale = c.scale;
    this.ox = this.w / 2 - x * c.scale;
    this.oy = top + area / 2 + y * c.scale;
  }

  // ---------- Story mode (render/storyArt.ts) ----------
  /** The sky of the last chapter fades into the new one. */
  private sky: { n: number; old: number; at: number } | null = null;

  private drawStory(state: MatchState, story: Story, now: number) {
    const n = state.story!.chapter;
    this.sky ??= { n, old: n, at: -1e9 };
    if (this.sky.n !== n) this.sky = { n, old: this.sky.n, at: now };
    const look = story.chapters[n];
    const cx = (this.w / 2 - this.ox) / this.scale;
    const cy = (this.oy - this.h / 2) / this.scale;
    const k = Math.min(1, (now - this.sky.at) / 900);
    if (k < 1) drawStorySky(this.ctx, this.w, this.h, story.chapters[this.sky.old], cx, cy, now);
    this.ctx.save();
    this.ctx.globalAlpha = k;
    if (k === 1) drawStorySky(this.ctx, this.w, this.h, look, cx, cy, now);
    else { const layer = this.layer(); drawStorySky(layer.getContext('2d')!, this.w, this.h, look, cx, cy, now); this.ctx.drawImage(layer, 0, 0, this.w, this.h); }
    this.ctx.restore();
    const s = this.stage(now);
    drawRoad(s, this.level, story);
    drawStoryProps(s, story.props);
    drawNpcs(s, story.npcs);
    const fight = fightOf(state);
    if (fight) for (const x of [fight.x0, fight.x1]) drawFence(s, x, fight.check.y);
  }

  private fade: HTMLCanvasElement | null = null;
  private layer(): HTMLCanvasElement {
    const c = (this.fade ??= document.createElement('canvas'));
    if (c.width !== this.w || c.height !== this.h) { c.width = this.w; c.height = this.h; }
    return c;
  }

  private drawBubbles(state: MatchState, story: Story, fs: number) {
    const placed: BubbleBox[] = [];
    for (const b of [...state.story!.bubbles].reverse()) {
      const f = b.id >= 0 ? state.fighters[b.id] : null;
      const n = f ? null : story.npcs[-1 - b.id];
      const at = f ? { x: f.pos.x, y: f.pos.y + (isAlive(f) ? 2.55 * f.scale : 1.2) } : n ? { x: n.x, y: n.y + 2.3 } : null;
      if (!at || (n && (this.sx(at.x) < 0 || this.sx(at.x) > this.w))) continue;
      drawBubble(this.ctx, this.w, b, state.tick, this.sx(at.x), this.sy(at.y), fs, 0.15 * this.h, placed);
    }
  }

  /** Chapter, health, the way to go and the big boss. */
  private storyHud(state: MatchState, story: Story, fs: number, now: number, L: ReturnType<typeof controlLabels>) {
    const ctx = this.ctx;
    const st = state.story!;
    const hero = storyHero(state);
    const boss = storyBoss(state);
    const bar = (x: number, y: number, bw: number, bh: number, part: number, color: string) => {
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(x, y, bw, bh);
      ctx.fillStyle = color;
      ctx.fillRect(x, y, bw * Math.max(0, part), bh);
    };
    const pw = Math.min(this.w * 0.26, 320);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(ctx, 10, 8, pw, fs * 3.9, 8);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.font = `800 ${fs * 0.9}px system-ui, sans-serif`;
    ctx.fillStyle = COLORS.text;
    ctx.fillText(isAlive(hero) ? `YOU  ${Math.ceil(hero.hp)} / ${hero.maxHp}` : downText(state, hero), 20, 8 + fs * 0.95);
    bar(20, 8 + fs * 1.8, pw - 20, fs * 0.9, hero.hp / hero.maxHp, hero.hp < hero.maxHp * 0.25 ? '#ef4444' : '#4ade80');

    bar(20, 8 + fs * 3, (pw - 28) / 2, fs * 0.42, hero.stamina / TUNING.combat.stamina.max, '#34d399');
    bar(28 + (pw - 28) / 2, 8 + fs * 3, (pw - 28) / 2, fs * 0.42, hero.energy / TUNING.combat.energy.max, '#c084fc');
    this.lessonHud(story.chapters[st.chapter].lessons ?? [], st.learned, pw, fs, L);

    const cw = Math.min(this.w * 0.36, fs * 24);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(ctx, this.w / 2 - cw / 2, 8, cw, fs * 2.9, 8);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.font = `900 ${fs * 1.1}px system-ui, sans-serif`;
    ctx.fillStyle = COLORS.flag;
    ctx.fillText(story.chapters[st.chapter].title, this.w / 2, 8 + fs * 0.95, cw - fs);
    const n = story.chapters.length;
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = i < st.chapter ? '#4ade80' : i === st.chapter ? COLORS.flag : '#4b5563';
      ctx.beginPath();
      ctx.arc(this.w / 2 + (i - (n - 1) / 2) * fs * 1.5, 8 + fs * 2.15, fs * (i === st.chapter ? 0.42 : 0.28), 0, Math.PI * 2);
      ctx.fill();
    }

    if (bossAwake(state)) {
      const bw = Math.min(this.w * 0.56, 720);
      const y = 8 + fs * 3.4;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      roundRect(ctx, this.w / 2 - bw / 2 - 10, y, bw + 20, fs * 2.7, 8);
      ctx.fill();
      ctx.font = `900 ${fs * 1.05}px system-ui, sans-serif`;
      ctx.fillStyle = '#fecaca';
      ctx.fillText(`${story.boss.face} ${story.boss.name}`, this.w / 2, y + fs * 0.85);
      bar(this.w / 2 - bw / 2, y + fs * 1.6, bw, fs * 0.8, boss.hp / boss.maxHp, '#ef4444');
      ctx.fillStyle = '#0b0e15';
      for (const p of story.boss.phases) ctx.fillRect(this.w / 2 - bw / 2 + bw * p.at - 1.5, y + fs * 1.6, 3, fs * 0.8);
    }

    // The road is open: which way. In a fight: who is outside the picture.
    const fight = fightOf(state);
    if (!fight && st.overAt < 0 && isAlive(hero) && Math.floor(now / 450) % 2) {
      ctx.font = `900 ${fs * 2.2}px system-ui, sans-serif`;
      ctx.textAlign = 'right';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      ctx.strokeText('GO ➜', this.w - 24, this.h * 0.32);
      ctx.fillStyle = COLORS.flag;
      ctx.fillText('GO ➜', this.w - 24, this.h * 0.32);
    }
    if (fight) for (const id of st.foes) {
      const f = state.fighters[id];
      const x = this.sx(f.pos.x);
      if (!isAlive(f) || (x > 0 && x < this.w)) continue;
      ctx.font = `800 ${fs * 1.5}px system-ui, sans-serif`;
      ctx.textAlign = x < 0 ? 'left' : 'right';
      ctx.fillStyle = COLORS.text;
      ctx.fillText(x < 0 ? `◀ ${st.faces[id]}` : `${st.faces[id]} ▶`, x < 0 ? 10 : this.w - 10, Math.max(this.h * 0.25, Math.min(this.h * 0.8, this.sy(f.pos.y + 1))));
    }
    ctx.textAlign = 'center';
  }

  /** Origin stories: what to try in this chapter, with the keys. */
  private lessonHud(list: readonly LessonId[], learned: readonly LessonId[], pw: number, fs: number, L: ReturnType<typeof controlLabels>) {
    if (!list.length) return;
    const ctx = this.ctx;
    const row = fs * 1.45;
    const y = 8 + fs * 4.3;
    ctx.fillStyle = 'rgba(8,12,24,0.72)';
    roundRect(ctx, 10, y, pw, fs * 1.5 + row * list.length, 8);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.font = `800 ${fs * 0.78}px system-ui, sans-serif`;
    ctx.fillStyle = COLORS.flag;
    ctx.fillText(learned.length === list.length ? '📘 ALL LEARNED!' : '📘 TRY THIS', 20, y + fs * 0.85);
    list.forEach((id, i) => {
      const ok = learned.includes(id);
      const at = y + fs * 1.4 + row * (i + 0.5);
      ctx.font = `800 ${fs * 0.78}px system-ui, sans-serif`;
      const keys = LESSONS[id].keys(L);
      const kw = Math.min(pw * 0.42, ctx.measureText(keys).width + fs * 0.8);
      ctx.fillStyle = ok ? 'rgba(74,222,128,0.25)' : '#e5e7eb';
      roundRect(ctx, 20, at - fs * 0.55, kw, fs * 1.1, 4);
      ctx.fill();
      ctx.fillStyle = ok ? '#4ade80' : '#111827';
      ctx.fillText(keys, 20 + fs * 0.4, at, kw - fs * 0.8);
      ctx.fillStyle = ok ? '#4ade80' : COLORS.text;
      ctx.font = `600 ${fs * 0.78}px system-ui, sans-serif`;
      ctx.fillText(`${ok ? '✔ ' : ''}${LESSONS[id].text}`, 28 + kw, at, pw - kw - 28);
    });
  }

  private names: readonly (string | null)[] | undefined;
  private calm = false;

  render(state: MatchState, alpha: number, fx: Fx, opt: RenderOptions): void {
    const ctx = this.ctx;
    this.names = opt.playerNames;
    this.calm = opt.calm ?? false;
    this.fx = fx;
    this.solid = solidView(state, this.level);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = COLORS.letterbox;
    ctx.fillRect(0, 0, this.w, this.h);

    this.moveCamera(state, opt);
    const shake = fx.shakeOffset();
    ctx.save();
    ctx.translate(shake.x * this.scale, shake.y * this.scale);
    this.drawWorld(state, opt.now);
    this.drawObjective(state, opt);
    this.drawRides(state, opt);
    this.drawTraps(state, opt);
    this.drawMounts(state, opt);
    const order = [...state.fighters].sort((a, b) => Number(isAlive(a)) - Number(isAlive(b)) || Number(a.isBoss) - Number(b.isBoss));
    this.drawProps(fx, opt.now);
    for (const f of order) {
      const at = state.phase === 'COUNTDOWN' && !state.story ? entrance(state, f, state.fighters.filter((o) => o.team === f.team && (f.team === 'ATTACKER' || o.isBoss) && o.id < f.id).length, this.level) : null;
      if (state.phase === 'COUNTDOWN' && !state.story && !at) continue;
      if (!at || (!at.x && !at.y)) { this.drawFighter(state, f, alpha, opt); continue; }
      ctx.save();
      ctx.translate(at.x * this.scale, -at.y * this.scale);
      this.drawFighter(state, f, alpha, opt);
      ctx.restore();
    }
    this.drawShots(state, alpha);
    this.drawDrones(state, opt);
    this.drawRepairs(state, opt);
    this.drawGrabHints(state, opt);
    this.drawMountHints(state, opt);
    this.drawFx(fx);
    this.drawRoomFront(state, opt);
    const story = state.story ? storyOf(this.level.id) : null;
    if (story) { drawStoryAir(this.stage(opt.now), story.chapters[state.story!.chapter].look); this.drawBubbles(state, story, Math.max(13, Math.min(20, this.h / 42))); }
    if (opt.debug) this.drawDebug(state);
    ctx.restore();

    if (opt.follow?.length && !story && !getRoomType(state.config.rules.room).view.sight) this.drawOffscreen(state, opt);
    this.drawHud(state, opt);
  }

  // ---------- Room type ----------
  private stage(now: number): Stage {
    return { ctx: this.ctx, w: this.w, h: this.h, scale: this.scale, sx: (x) => this.sx(x), sy: (y) => this.sy(y), cam: this.level.camera, now };
  }

  private cover: HTMLCanvasElement | null = null;

  /** Weather, lamps and darkness of the room type, over the fighters and under the HUD. */
  private drawRoomFront(state: MatchState, opt: RenderOptions) {
    const view = getRoomType(state.config.rules.room).view;
    if (view.air || view.edge || view.scene) drawAir(this.stage(opt.now), view);
    if (!view.sight || state.phase === 'ENDED') return;
    // Light around the teams at this screen (everybody when only computers play), shots and blasts.
    const local = state.config.players.filter((_, i) => opt.controlHints?.[i]).map((p) => p.team);
    const lights: Light[] = [];
    const add = (x: number, y: number, r: number) => lights.push({ x: this.sx(x), y: this.sy(y), r: r * this.scale });
    for (const f of state.fighters) if (!local.length || local.includes(f.team)) add(f.pos.x, f.pos.y + 1, f.isBoss ? view.sight : view.sight * 0.55);
    for (const s of state.shots) add(s.x, s.y, 1.5);
    state.drones.forEach((d, i) => { if (d && inPrep(state) && local.includes(state.config.players[i]?.team)) add(d.x, d.y, view.sight!); });
    this.cover ??= document.createElement('canvas');
    drawDark(this.ctx, this.cover, this.w, this.h, lights);
  }

  // ---------- World ----------
  private rect(x0: number, y0: number, x1: number, y1: number, color: string) {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(this.sx(x0), this.sy(y1), (x1 - x0) * this.scale, (y1 - y0) * this.scale);
  }

  private line(a: Vec, b: Vec, width: number, color: string) {
    const ctx = this.ctx;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, width * this.scale);
    ctx.beginPath();
    ctx.moveTo(this.sx(a.x), this.sy(a.y));
    ctx.lineTo(this.sx(b.x), this.sy(b.y));
    ctx.stroke();
  }

  private drawWorld(state: MatchState, now: number) {
    const L = this.level;
    const story = state.story ? storyOf(L.id) : null;
    if (story) { this.drawStory(state, story, now); return; }
    const view = getRoomType(state.config.rules.room).view;
    const themed = Object.keys(view.colors).length > 0;
    const C = { ...COLORS, ...L.theme, ...view.colors };
    const ctx = this.ctx;
    const cam = L.camera;
    const g = ctx.createLinearGradient(0, this.sy(cam.y1), 0, this.sy(0));
    g.addColorStop(0, C.skyTop);
    g.addColorStop(1, C.skyBottom);
    ctx.fillStyle = g;
    ctx.fillRect(this.sx(cam.x0), this.sy(cam.y1), (cam.x1 - cam.x0) * this.scale, (cam.y1 - cam.y0) * this.scale);
    if (themed) ctx.fillRect(-9, -9, this.w + 18, this.h + 18); // a room type has no letterbox
    if (view.scene) drawScene(this.stage(now), view);
    // The city stays out of the way of a room type's own scenery.
    if (!view.scene) for (const [x, hgt] of L.skyline ?? []) if (x < cam.x1) this.rect(x, 0, Math.min(x + 2.2, cam.x1), hgt, C.skyline);

    if (L.freeform) {
      if (!themed) { ctx.fillStyle = g; ctx.fillRect(-9, -9, this.w + 18, this.h + 18); }
      this.drawSkyMap(now, !view.scene, themed ? C.street : '#1a2030');
      return;
    }
    if (themed) { ctx.fillStyle = C.street; ctx.fillRect(-9, this.sy(0), this.w + 18, this.h + 18 - this.sy(0)); }
    else this.rect(cam.x0, cam.y0, cam.x1, 0, C.street);
    const interiors = L.interiors ?? [{ ...L.building, y0: 0 }, ...(L.housing ? [L.housing] : [])];
    for (const r of interiors) this.rect(r.x0, r.y0, r.x1, r.y1, C.interior);

    this.drawWallDamage(state);
    this.drawPanes(state);
    this.drawFurniture(state, now);

    // Solids (skip ground and invisible world walls).
    for (let i = 3; i < L.solids.length; i++) {
      const s = L.solids[i];
      const isSlab = s.y1 - s.y0 < 0.35;
      this.rect(s.x0, s.y0, s.x1, s.y1, isSlab ? C.slab : C.wall);
    }
    this.drawSlabs(state, C.slab, C.interior);
    for (const p of L.pockets) {
      this.rect(p.x0, p.y0, p.x1, p.y1, C.pocket);
      ctx.strokeStyle = C.pocketLine;
      ctx.lineWidth = Math.max(1, 0.04 * this.scale);
      for (let x = p.x0; x < p.x1 - 0.1; x += 2) {
        ctx.strokeRect(this.sx(x + 0.1), this.sy(p.y0 + 1.6), 1.8 * this.scale, 1.5 * this.scale);
        ctx.beginPath();
        ctx.moveTo(this.sx(x + 0.1), this.sy(p.y0 + 1.6));
        ctx.lineTo(this.sx(x + 1.9), this.sy(p.y0 + 0.1));
        ctx.stroke();
      }
    }
    if (L.siegeOnly) this.drawSign(L.name, C.accent ?? COLORS.flag);
    // Opening edge markers.
    for (const o of L.openings) {
      this.rect(o.x0 - 0.15, o.y1 - 0.06, o.x0, o.y1, COLORS.flag);
      this.rect(o.x1, o.y1 - 0.06, o.x1 + 0.15, o.y1, COLORS.flag);
    }
    // Stairs.
    for (const st of L.stairs) {
      this.line(st.foot, st.top, 0.12, COLORS.stair);
      const steps = 8;
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps;
        const t1 = (i + 1) / steps;
        const x0 = st.foot.x + (st.top.x - st.foot.x) * t0;
        const x1 = st.foot.x + (st.top.x - st.foot.x) * t1;
        const y0 = st.foot.y + (st.top.y - st.foot.y) * t0;
        const y1 = st.foot.y + (st.top.y - st.foot.y) * t1;
        this.line({ x: x0, y: y0 }, { x: x0, y: y1 }, 0.05, COLORS.stair);
        this.line({ x: x0, y: y1 }, { x: x1, y: y1 }, 0.05, COLORS.stair);
      }
    }
    // Ladders and ropes.
    for (const l of L.ladders) {
      if (l.slab !== undefined) continue; // drawn with the hole
      if (l.inside) { this.drawHatch(l.x, l.y1); if (l.rope) { this.drawRope(l.x, l.y0, l.y1, now); continue; } }
      this.line({ x: l.x - 0.25, y: l.y0 }, { x: l.x - 0.25, y: l.y1 + (l.inside ? 0.25 : 0.8) }, 0.06, COLORS.ladder);
      this.line({ x: l.x + 0.25, y: l.y0 }, { x: l.x + 0.25, y: l.y1 + (l.inside ? 0.25 : 0.8) }, 0.06, COLORS.ladder);
      for (let y = l.y0 + 0.3; y <= l.y1 + (l.inside ? 0.1 : 0.6); y += 0.4) this.line({ x: l.x - 0.25, y }, { x: l.x + 0.25, y }, 0.05, COLORS.ladder);
    }
    // Thin platforms over the bridges, hung from cables.
    for (const p of L.platforms ?? []) {
      for (const x of [p.x0 + 0.2, p.x1 - 0.2]) this.line({ x, y: p.y1 }, { x, y: p.y1 > 8 ? 13.4 : 7.7 }, 0.04, '#475569');
      this.rect(p.x0, p.y0, p.x1, p.y1, '#64748b');
      this.rect(p.x0, p.y1 - 0.08, p.x1, p.y1, '#cbd5e1');
    }
    // Bridge railings.
    if (L.guns) for (const y of [4, 8]) {
      const x1 = -L.building.x1;
      for (let x = -x1; x <= x1 + 0.01; x += x1 / 4) this.line({ x, y }, { x, y: y + 0.75 }, 0.05, '#475569');
      this.line({ x: -x1, y: y + 0.75 }, { x: x1, y: y + 0.75 }, 0.06, '#475569');
    }
    // Doors and window frames.
    this.drawGates(state);
    for (const d of state.doors.length ? L.doors.slice(1) : L.doors) {
      const r = d.rect;
      this.line({ x: r.x0 - 0.05, y: r.y0 }, { x: r.x0 - 0.05, y: r.y1 }, 0.06, COLORS.door);
      this.line({ x: r.x1 + 0.05, y: r.y0 }, { x: r.x1 + 0.05, y: r.y1 }, 0.06, COLORS.door);
      this.line({ x: r.x0 - 0.05, y: r.y1 }, { x: r.x1 + 0.05, y: r.y1 }, 0.06, COLORS.door);
    }
    for (const wdw of L.windows) {
      this.line({ x: wdw.x0, y: wdw.y1 }, { x: wdw.x1, y: wdw.y1 }, 0.06, COLORS.door);
    }
    // Floor labels.
    ctx.fillStyle = COLORS.muted;
    ctx.font = `600 ${Math.max(10, 0.45 * this.scale)}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    if (L.labelX !== undefined) for (const f of L.floors) ctx.fillText(f.name, this.sx(L.labelX), this.sy(f.y + 0.8));
    // How much of each floor is still in one piece.
    if (L.labelX !== undefined && state.parts.length) {
      ctx.font = `700 ${Math.max(9, 0.32 * this.scale)}px system-ui, sans-serif`;
      L.floors.slice(0, -1).forEach((f, i) => {
        const pct = Math.ceil(floorCondition(state, L, i) * 100);
        if (pct >= 100) return;
        ctx.fillStyle = pct > 66 ? COLORS.muted : pct > 33 ? '#fbbf24' : '#f87171';
        ctx.fillText(`${pct}%`, this.sx(L.labelX!), this.sy(f.y + 0.35));
      });
    }
  }

  /** Weak pieces of floor: planks that crack, then a hole with beams and a cable hanging into the room below. */
  private drawSlabs(state: MatchState, slab: string, interior: string) {
    const slabs = this.level.slabs;
    if (!slabs || !state.parts.length) return;
    const open = new Set(openSlabs(state, this.level));
    slabs.forEach((s, i) => {
      const r = s.rect;
      const mid = (r.x0 + r.x1) / 2;
      if (open.has(i)) {
        this.rect(r.x0, r.y0 - 0.02, r.x1, r.y1 + 0.02, interior);
        // Torn edges.
        const rnd = seeded(i * 53 + 11);
        for (const d of [1, -1]) {
          const x = d > 0 ? r.x0 : r.x1;
          for (let k = 0; k < 4; k++) this.line({ x: x - d * 0.05, y: r.y1 - 0.05 - k * 0.075 }, { x: x + d * (0.1 + rnd() * 0.28), y: r.y1 - 0.06 - k * 0.08 }, 0.07, k % 2 ? '#8a6234' : slab);
          this.line({ x: x + d * 0.08, y: r.y0 + 0.1 }, { x: x + d * (0.34 + rnd() * 0.2), y: r.y0 - 0.75 - rnd() * 0.5 }, 0.1, '#6b4a26');
        }
        // The cable players climb up.
        const foot = this.level.floors[s.floor - 1].y;
        for (let y = foot + 0.7; y < r.y1; y += 0.3) {
          const w = (q: number) => mid + Math.sin(q * 2.1 + i) * 0.05;
          this.line({ x: w(y), y }, { x: w(y + 0.3), y: Math.min(r.y1, y + 0.3) }, 0.07, '#1f2937');
          if (Math.round(y * 10) % 6 === 1) this.line({ x: w(y) - 0.12, y }, { x: w(y) + 0.12, y }, 0.06, '#475569');
        }
        this.line({ x: r.x0 + 0.1, y: r.y1 - 0.08 }, { x: r.x1 - 0.1, y: r.y1 - 0.08 }, 0.05, '#475569');
        return;
      }
      const part = slabPart(this.level, i);
      const hurt = 1 - state.parts[part] / partsOf(this.level)[part].hp;
      this.rect(r.x0, r.y0, r.x1, r.y1, '#6b4a26');
      for (let k = 0; k < 5; k++) this.rect(r.x0 + k * 0.4 + 0.02, r.y0 + 0.04, r.x0 + k * 0.4 + 0.38, r.y1, k % 2 ? '#a5733c' : '#94642f');
      if (hurt < 0.06) return;
      const rnd = seeded(i * 41 + 5);
      for (let k = 0; k < 1 + hurt * 8; k++) {
        const x = r.x0 + 0.15 + rnd() * 1.7;
        this.line({ x, y: r.y1 }, { x: x + (rnd() - 0.5) * 0.3, y: r.y0 + 0.02 }, 0.045, '#0d0f15');
      }
      if (hurt > 0.35) this.line({ x: mid - 0.5, y: r.y0 }, { x: mid + 0.3, y: r.y0 - 0.12 }, 0.07, '#8a6234');
    });
  }

  /** Free-form map: night sky, clouds, one tall ladder tower and platforms at every height. */
  private drawSkyMap(now: number, sky: boolean, ground: string) {
    const L = this.level;
    const ctx = this.ctx;
    const cam = L.camera;
    const rnd = seeded(77);
    if (sky) for (let i = 0; i < 46; i++) {
      const x = cam.x0 + rnd() * (cam.x1 - cam.x0);
      const y = 3 + rnd() * (cam.y1 - 3);
      ctx.globalAlpha = 0.35 + 0.35 * Math.sin(now / 700 + i * 1.9);
      const s = 0.05 + rnd() * 0.05;
      this.rect(x, y, x + s, y + s, '#fef9c3');
    }
    ctx.globalAlpha = 1;
    if (sky) {
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.arc(this.sx(14.5), this.sy(11.7), 1.1 * this.scale, 0.553, 4.65);
      ctx.arc(this.sx(15), this.sy(12), 0.98 * this.scale, -2.189, 1.109, true);
      ctx.fill();
    }
    const span = cam.x1 - cam.x0 + 8;
    for (let i = 0; i < 6; i++) {
      const x = cam.x0 - 4 + ((i * 7.7 + (now / 1000) * (0.12 + (i % 3) * 0.07)) % span);
      const y = 3.4 + ((i * 3.7) % 9);
      ctx.fillStyle = 'rgba(148,163,184,0.13)';
      for (const [dx, dy, r] of [[-1.1, 0, 0.6], [0, 0.25, 0.95], [1.1, 0, 0.7]]) {
        ctx.beginPath();
        ctx.arc(this.sx(x + dx), this.sy(y + dy), r * this.scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Ground: one long line, hatched below.
    const [gx0, gx1] = [cam.x0 - 9, cam.x1 + 9];
    ctx.fillStyle = ground;
    ctx.fillRect(-9, this.sy(0), this.w + 18, this.h + 18 - this.sy(0));
    for (let x = gx0; x < gx1; x += 0.8) this.line({ x: x + 0.7, y: -0.1 }, { x, y: -0.9 }, 0.05, '#39435a');
    this.rect(gx0, -0.12, gx1, 0, '#94a3b8');

    // The tower behind everything.
    for (const l of L.ladders) {
      const [x0, x1] = [l.x - 0.42, l.x + 0.42];
      for (const [a, b] of [[x0 - 0.75, x0], [x1 + 0.75, x1]]) this.line({ x: a, y: 0 }, { x: b, y: 2.6 }, 0.12, '#475569');
      this.line({ x: x0, y: 0 }, { x: x0, y: l.y1 + 0.7 }, 0.15, '#b08d57');
      this.line({ x: x1, y: 0 }, { x: x1, y: l.y1 + 0.7 }, 0.15, '#b08d57');
      for (let y = 0.35; y < l.y1 + 0.3; y += 0.42) this.line({ x: x0, y }, { x: x1, y }, 0.09, '#d6b47c');
      const glow = 0.6 + 0.4 * Math.sin(now / 420);
      ctx.fillStyle = `rgba(248,113,113,${0.25 * glow})`;
      ctx.beginPath();
      ctx.arc(this.sx(l.x), this.sy(l.y1 + 1), 0.6 * this.scale, 0, Math.PI * 2);
      ctx.fill();
      this.line({ x: x0, y: l.y1 + 0.7 }, { x: x1, y: l.y1 + 0.7 }, 0.12, '#b08d57');
      ctx.fillStyle = '#f87171';
      ctx.beginPath();
      ctx.arc(this.sx(l.x), this.sy(l.y1 + 1), 0.16 * this.scale, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const p of L.platforms ?? []) {
      const thick = p.y1 - p.y0 > 0.4;
      if (thick) for (const x of [p.x0 + 0.7, (p.x0 + p.x1) / 2, p.x1 - 0.7]) this.rect(x - 0.16, 0, x + 0.16, p.y0, '#3b455b');
      else this.rect(p.x0 + 0.25, p.y0 - 0.12, p.x1 - 0.25, p.y0, '#334155');
      this.rect(p.x0, p.y0, p.x1, p.y1, thick ? '#55617a' : '#64748b');
      this.rect(p.x0, p.y1 - 0.1, p.x1, p.y1, '#cbd5e1');
      if (thick) for (let x = p.x0 + 0.3; x < p.x1 - 0.2; x += 0.8) this.line({ x: x + 0.45, y: p.y1 - 0.18 }, { x, y: p.y0 + 0.08 }, 0.05, '#3b455b');
    }
  }

  /** Who looks at this screen: hidden traps stay hidden from attackers. */
  private trapAlpha(state: MatchState, opt: RenderOptions): number {
    const seen = opt.you !== undefined ? [state.config.players[opt.you]] : state.config.players.filter((p) => p.controller === 'HUMAN');
    if (!seen.length || seen.every((p) => p?.team === 'DEFENDER')) return 1;
    // Both sides on one screen: a faint outline, so the defender still finds them.
    return seen.some((p) => p?.team === 'DEFENDER') ? 0.3 : 0;
  }

  private brush() { return { ctx: this.ctx, sx: (x: number) => this.sx(x), sy: (y: number) => this.sy(y), scale: this.scale }; }

  private drawTraps(state: MatchState, opt: RenderOptions) {
    const ctx = this.ctx;
    const hidden = this.trapAlpha(state, opt);
    const b = this.brush();
    for (const t of state.traps) {
      const alpha = t.seen ? 1 : hidden;
      if (!alpha) continue;
      const d = TRAPS[t.kind];
      let dir: 1 | -1 = -1;
      if (d.id === 'turret') {
        let near = Infinity;
        for (const f of state.fighters) {
          const gap = Math.abs(f.pos.x - t.x);
          if (f.team === 'ATTACKER' && isAlive(f) && Math.abs(f.pos.y - t.y) < 2 && gap < near) { near = gap; dir = f.pos.x < t.x ? -1 : 1; }
        }
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      drawTrap(b, t.kind, t.x, t.y, { ready: state.tick >= t.readyAt - (d.id === 'turret' ? d.cooldown - 5 : 0), hurt: 1 - t.hp / d.hp, dir, now: opt.now });
      if (d.solid && t.hp < d.hp) {
        this.rect(t.x - 0.5, t.y + d.height + 0.25, t.x + 0.5, t.y + d.height + 0.36, 'rgba(0,0,0,0.65)');
        this.rect(t.x - 0.5, t.y + d.height + 0.25, t.x - 0.5 + t.hp / d.hp, t.y + d.height + 0.36, '#f59e0b');
      }
      ctx.restore();
    }
    if (!inPrep(state) || state.phase !== 'PLAYING') return;
    // Where the chosen trap would stand.
    for (const f of state.fighters) {
      const p = f.playerIndex;
      if (!f.isBoss || f.team !== 'DEFENDER' || state.config.players[p]?.controller !== 'HUMAN' || (opt.you !== undefined && opt.you !== p)) continue;
      const kind = state.prep.pick[p];
      if (state.prep.points[p] < TRAPS[kind].cost || f.mode !== 'GROUND') continue;
      const at = trapSpot(state, this.level, kind, f.floor, f.pos.x + (TRAPS[kind].solid ? f.facing * 0.7 : 0));
      if (at === null) continue;
      ctx.save();
      ctx.globalAlpha = 0.35 + 0.15 * Math.sin(opt.now / 160);
      drawTrap(b, kind, at, this.level.floors[f.floor].y, { ready: true, hurt: 0, dir: f.facing, now: opt.now });
      ctx.restore();
    }
  }

  private drawMounts(state: MatchState, opt: RenderOptions) {
    const b = this.brush();
    state.guns.forEach((g, i) => {
      const d = this.level.guns![i];
      drawMount(b, d, this.level.floors[d.floor].y, g, teamColor(opt.palette, d.team), state.tick);
    });
  }

  /** At a mounted gun: which key takes it, how to use it, and how hot it is. */
  private drawMountHints(state: MatchState, opt: RenderOptions) {
    if (!state.guns.length || state.phase !== 'PLAYING') return;
    const ctx = this.ctx;
    for (const f of state.fighters) {
      if (!f.isBoss || !isAlive(f) || state.config.players[f.playerIndex]?.controller !== 'HUMAN') continue;
      if (opt.you !== undefined && opt.you !== f.playerIndex) continue;
      const labels = opt.controlHints ? opt.controlHints[f.playerIndex] : (f.playerIndex === 0 ? CONTROL_LABELS.p1 : CONTROL_LABELS.p2);
      const held = mountOf(state, f);
      if (!labels || (held < 0 && mountNear(state, this.level, f) < 0)) continue;
      const y = f.pos.y;
      const x = f.pos.x;
      if (held >= 0) {
        const g = state.guns[held];
        this.rect(x - 0.7, y - 0.24, x + 0.7, y - 0.06, 'rgba(0,0,0,0.75)');
        this.rect(x - 0.66, y - 0.2, x - 0.66 + 1.32 * g.heat, y - 0.1, g.hot ? '#ef4444' : g.heat > 0.7 ? '#f97316' : '#38bdf8');
      }
      ctx.font = `800 ${Math.max(11, 0.32 * this.scale)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#000';
      ctx.fillStyle = '#fde68a';
      const text = held < 0 ? `[${labels.grab}] use the gun` : state.guns[held].hot ? 'TOO HOT, wait' : `[${labels.punch}] fire · [${labels.jumpClimb.split(' / ')[0]}/${labels.down.split(' / ')[0]}] aim · [${labels.grab}] leave`;
      ctx.strokeText(text, this.sx(x), this.sy(y - 0.5));
      ctx.fillText(text, this.sx(x), this.sy(y - 0.5));
    }
  }

  private drawDrones(state: MatchState, opt: RenderOptions) {
    if (!inPrep(state)) return;
    state.drones.forEach((d, i) => { if (d.up) drawDrone(this.brush(), d.x, d.y, teamColor(opt.palette, state.config.players[i].team), PREP.drone.sight, opt.now); });
  }

  /** Trapdoor in the floor that a rope or ladder leads through. */
  private drawHatch(x: number, y: number) {
    this.rect(x - 0.5, y - 0.3, x + 0.5, y, '#1f2430');
    this.rect(x - 0.5, y - 0.07, x + 0.5, y, '#c08a3e');
    this.line({ x: x - 0.5, y }, { x: x - 0.78, y: y + 0.62 }, 0.09, '#8a5f2b');
  }

  private drawRope(x: number, y0: number, y1: number, now: number) {
    const sway = (y: number) => x + Math.sin(now / 900 + x) * 0.05 * ((y1 - y) / (y1 - y0));
    const step = 0.4;
    for (let y = y0 + 0.15; y < y1 + 0.2; y += step) this.line({ x: sway(y), y }, { x: sway(y + step), y: Math.min(y1 + 0.2, y + step) }, 0.09, '#c8a165');
    for (let y = y0 + 0.5; y < y1; y += 0.65) this.line({ x: sway(y) - 0.03, y }, { x: sway(y) + 0.03, y: y + 0.06 }, 0.17, '#a37a40');
  }

  /** The building's name on a board above the street. */
  private drawSign(name: string, accent: string) {
    const ctx = this.ctx;
    const text = name.toUpperCase();
    const w = Math.max(4.6, text.length * 0.44 + 0.8);
    const x1 = -0.55;
    this.rect(x1, 7.1, -0.4, 7.25, COLORS.pocketLine);
    this.rect(x1, 8.15, -0.4, 8.3, COLORS.pocketLine);
    this.rect(x1 - w, 6.9, x1, 8.5, accent);
    this.rect(x1 - w + 0.1, 7, x1 - 0.1, 8.4, '#12161f');
    ctx.fillStyle = accent;
    ctx.font = `900 ${0.62 * this.scale}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, this.sx(x1 - w / 2), this.sy(7.68), (w - 0.5) * this.scale);
  }

  /** Cracks, then bare bricks and a hole, in every damaged piece of back wall. */
  private drawWallDamage(state: MatchState) {
    if (!state.parts.length) return;
    const ctx = this.ctx;
    partsOf(this.level).forEach((p, i) => {
      const hurt = 1 - state.parts[i] / p.hp;
      if (p.kind !== 'wall' || hurt < 0.08) return;
      const rnd = seeded(i * 131 + 7);
      const w = p.rect.x1 - p.rect.x0;
      const spots = hurt >= 1 ? 3 : hurt > 0.5 ? 2 : 1;
      for (let s = 0; s < spots; s++) {
        const cx = p.rect.x0 + w * (0.2 + 0.6 * ((s * 0.37 + rnd()) % 1));
        const cy = p.rect.y0 + 0.9 + rnd() * 1.7;
        const size = 0.35 + 0.65 * hurt * (s ? 0.7 : 1);
        if (hurt > 0.45) {
          // The plaster has come off.
          this.blob(cx, cy, size * 0.95, rnd, '#7a4a38');
          for (let r = -2; r <= 2; r++) {
            const half = size * 0.6 * (1 - Math.abs(r) / 3.4);
            this.line({ x: cx - half, y: cy + r * size * 0.26 }, { x: cx + half, y: cy + r * size * 0.26 }, 0.03, '#4d2c20');
          }
        }
        if (hurt >= 1 && s === 0) this.blob(cx, cy, size * 0.6, rnd, '#0b0d13');
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2 + rnd();
          let from = { x: cx + Math.cos(a) * size * 0.3, y: cy + Math.sin(a) * size * 0.3 };
          for (let n = 1; n <= 3; n++) {
            const b = a + (rnd() - 0.5) * 1.1;
            const to = { x: from.x + Math.cos(b) * size * 0.4, y: Math.max(p.rect.y0 + 0.05, Math.min(p.rect.y1 - 0.05, from.y + Math.sin(b) * size * 0.4)) };
            this.line(from, to, 0.05 / n + 0.015, '#0d0f15');
            from = to;
          }
        }
      }
      if (hurt > 0.45) {
        // Rubble along the foot of the wall.
        for (let k = 0; k < 7; k++) {
          const x = p.rect.x0 + w * rnd();
          const h = 0.08 + rnd() * 0.16;
          this.rect(x, p.rect.y0, x + 0.12 + rnd() * 0.2, p.rect.y0 + h, k % 2 ? '#7a4a38' : '#6b7280');
        }
      }
    });
    ctx.globalAlpha = 1;
  }

  /** A ragged round patch. */
  private blob(cx: number, cy: number, r: number, rnd: () => number, color: string) {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let k = 0; k < 11; k++) {
      const a = (k / 11) * Math.PI * 2;
      const q = r * (0.72 + rnd() * 0.4);
      const x = this.sx(cx + Math.cos(a) * q);
      const y = this.sy(cy + Math.sin(a) * q * 0.85);
      if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  }

  /** Furniture as it stands: whole, knocked crooked, or a flattened heap. Pictures hang off broken walls. */
  private drawFurniture(state: MatchState, now: number) {
    const ctx = this.ctx;
    const L = this.level;
    const health = new Map<number, number>();
    const walls: { x0: number; x1: number; floor: number; hp: number }[] = [];
    if (state.parts.length) partsOf(L).forEach((p, i) => {
      if (p.decor !== undefined) health.set(p.decor, state.parts[i] / p.hp);
      else if (p.kind === 'wall') walls.push({ x0: p.rect.x0, x1: p.rect.x1, floor: p.floor, hp: state.parts[i] });
    });
    (L.decor ?? []).forEach((d, i) => {
      const sx = this.sx(d.x);
      const sy = this.sy(d.y);
      const hp = health.get(i);
      if (hp !== undefined && hp < 0) return; // carried off
      const loose = hp === undefined && walls.some((w) => w.hp <= 0 && w.floor === Math.round(d.y / 4) && d.x >= w.x0 && d.x < w.x1);
      if (!loose && (hp === undefined || hp > 0.6)) { drawDecor(ctx, d, sx, sy, this.scale, this.dpr, L.theme, now); return; }
      const side = i % 2 ? 1 : -1;
      ctx.save();
      if (loose) {
        const up = 2.4 * this.scale;
        ctx.translate(sx, sy - up);
        ctx.rotate(side * 0.35);
        ctx.translate(0, up);
      } else {
        ctx.translate(sx, sy);
        ctx.rotate(side * (hp! > 0 ? 0.07 : 0.04));
        if (hp! <= 0) ctx.scale(1.12, 0.32);
      }
      drawDecor(ctx, d, 0, 0, this.scale, this.dpr, L.theme, now);
      ctx.restore();
      if (hp !== undefined && hp <= 0) {
        // Splintered boards sticking out of the heap.
        const rnd = seeded(i * 97 + 3);
        for (let k = 0; k < 6; k++) {
          const x = d.x + (rnd() - 0.5) * 1.8;
          const a = rnd() * Math.PI;
          const l = 0.25 + rnd() * 0.4;
          this.line({ x, y: d.y + 0.08 }, { x: x + Math.cos(a) * l, y: d.y + 0.1 + Math.sin(a) * l }, 0.08, k % 2 ? '#8a6234' : '#5f4020');
        }
      }
    });
  }

  /** Vehicles that bring the teams: truck in the street, helicopter over the roof. */
  private drawRides(state: MatchState, opt: RenderOptions) {
    const t = truck(state);
    const h = helicopter(state);
    if (!t && !h) return;
    const ctx = this.ctx;
    const cam = this.level.camera;
    const brush = { ctx, sx: (x: number) => this.sx(x), sy: (y: number) => this.sy(y), scale: this.scale };
    ctx.save();
    ctx.beginPath();
    ctx.rect(this.sx(cam.x0), this.sy(cam.y1), (cam.x1 - cam.x0) * this.scale, (cam.y1 - cam.y0) * this.scale);
    ctx.clip();
    if (t) drawTruck(brush, TUNING.rides.truckX - t.dx, -t.dx, t.moving, teamColor(opt.palette, 'ATTACKER'), opt.now);
    if (h) {
      const d = roofDrop(this.level);
      drawHelicopter(brush, d.x + h.dx, d.y + 2.95, Math.max(-0.18, Math.min(0.18, -h.dx * 0.03)), h.rope ? d.y : null, teamColor(opt.palette, 'DEFENDER'), opt.now);
    }
    ctx.restore();
  }

  /** A room object away from its place: carried, or spinning through the air. */
  private drawObject(part: number, x: number, y: number, turn: number, now: number) {
    const kind = kindOf(this.level, part);
    if (!kind) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(this.sx(x), this.sy(y));
    ctx.rotate(turn);
    drawDecor(ctx, { kind, x: part, y: 0 }, 0, 0.45 * this.scale, this.scale, this.dpr, this.level.theme, now);
    ctx.restore();
  }

  /** For the player at this screen: which key uses the object next to them. */
  private drawGrabHints(state: MatchState, opt: RenderOptions) {
    if (!opt.showHints || !state.parts.length || state.phase !== 'PLAYING') return;
    const ctx = this.ctx;
    for (const f of state.fighters) {
      if (!f.isBoss || !isAlive(f) || f.repairing || f.action !== 'NONE' || state.config.players[f.playerIndex]?.controller !== 'HUMAN') continue;
      if (opt.you !== undefined && opt.you !== f.playerIndex) continue;
      const labels = opt.controlHints ? opt.controlHints[f.playerIndex] : (f.playerIndex === 0 ? CONTROL_LABELS.p1 : CONTROL_LABELS.p2);
      const s = f.carry >= 0 ? null : grabSpot(state, this.level, f);
      if (!labels || (!s && f.carry < 0)) continue;
      ctx.font = `700 ${Math.max(10, 0.27 * this.scale)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#000';
      ctx.fillStyle = '#fde68a';
      const text = `[${labels.grab}] ${f.carry >= 0 ? 'throw' : s!.heavy ? 'push over' : 'grab'}`;
      const y = this.sy(f.pos.y) + 0.3 * this.scale;
      ctx.strokeText(text, this.sx(f.pos.x), y);
      ctx.fillText(text, this.sx(f.pos.x), y);
    }
  }

  /** Repairs: a progress bar over the thing being mended, and the key for a player who could mend something. */
  private drawRepairs(state: MatchState, opt: RenderOptions) {
    if (!state.parts.length || state.phase !== 'PLAYING') return;
    const ctx = this.ctx;
    for (const f of state.fighters) {
      if (f.team !== 'DEFENDER' || !isAlive(f)) continue;
      const mine = f.isBoss && state.config.players[f.playerIndex]?.controller === 'HUMAN' && (opt.you === undefined || opt.you === f.playerIndex);
      if (!f.repairing && !mine) continue;
      const s = repairSpot(state, this.level, f);
      if (!s) continue;
      const x = f.repairing ? s.x : f.pos.x;
      const y = f.pos.y + (f.repairing ? 1.75 : 2.95) + (f.id % 3) * 0.12;
      if (f.repairing) {
        this.rect(x - 0.62, y - 0.02, x + 0.62, y + 0.18, 'rgba(0,0,0,0.7)');
        this.rect(x - 0.58, y + 0.02, x - 0.58 + (1.16 * s.hp) / s.maxHp, y + 0.14, '#4ade80');
      } else if (s.hp < s.maxHp * 0.9) {
        const labels = opt.controlHints ? opt.controlHints[f.playerIndex] : (f.playerIndex === 0 ? CONTROL_LABELS.p1 : CONTROL_LABELS.p2);
        if (!labels) continue;
        ctx.font = `800 ${Math.max(11, 0.36 * this.scale)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#000';
        ctx.fillStyle = '#4ade80';
        const text = `Hold [${labels.repair}] repair${s.door >= 0 ? ' door' : ''}`;
        ctx.strokeText(text, this.sx(x), this.sy(y));
        ctx.fillText(text, this.sx(x), this.sy(y));
      }
    }
  }

  /** Back-wall windows: lit while whole, cracked when hit, dark with shards once smashed. */
  private drawPanes(state: MatchState) {
    const ctx = this.ctx;
    const health = new Map<object, number>();
    if (state.parts.length) partsOf(this.level).forEach((p, i) => { if (p.kind === 'window') health.set(p.rect, state.parts[i] / p.hp); });
    const glass = this.level.theme?.glass ?? '#41557a';
    for (const { rect: r } of this.level.panes ?? []) {
      const hp = health.get(r) ?? 1;
      const fallen = hp <= 0;
      this.rect(r.x0 - 0.12, r.y0 - 0.12, r.x1 + 0.12, r.y1 + 0.12, '#20252f');
      this.rect(r.x0, r.y0, r.x1, r.y1, fallen ? '#141824' : glass);
      if (!fallen) {
        ctx.globalAlpha = 0.35;
        this.rect(r.x0, r.y0, r.x1, r.y0 + (r.y1 - r.y0) * 0.45, '#e8c97a');
        ctx.globalAlpha = 1;
      } else {
        // Shards left in the frame.
        ctx.fillStyle = glass;
        for (const [x, y, dx, dy] of [[r.x0, r.y0, 0.7, 0.5], [r.x1, r.y0, -0.5, 0.8], [r.x0, r.y1, 0.4, -0.6], [r.x1, r.y1, -0.8, -0.35]]) {
          ctx.beginPath();
          ctx.moveTo(this.sx(x), this.sy(y));
          ctx.lineTo(this.sx(x + dx), this.sy(y));
          ctx.lineTo(this.sx(x), this.sy(y + dy));
          ctx.closePath();
          ctx.fill();
        }
      }
      const mx = (r.x0 + r.x1) / 2;
      const my = (r.y0 + r.y1) / 2;
      this.line({ x: mx, y: r.y0 }, { x: mx, y: r.y1 }, 0.07, '#20252f');
      if (!fallen) this.line({ x: r.x0, y: my }, { x: r.x1, y: my }, 0.05, '#20252f');
      this.rect(r.x0 - 0.2, r.y0 - 0.24, r.x1 + 0.2, r.y0 - 0.12, COLORS.slab);
      if (!fallen && hp < 0.95) {
        const rnd = seeded(Math.round(r.x0 * 10 + r.y0 * 100));
        const c = { x: mx + (rnd() - 0.5) * 0.7, y: my + (rnd() - 0.5) * 0.7 };
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * Math.PI * 2 + rnd() * 0.5;
          const l = (0.35 + rnd() * 0.5) * (1.3 - hp);
          this.line(c, { x: Math.max(r.x0, Math.min(r.x1, c.x + Math.cos(a) * l)), y: Math.max(r.y0, Math.min(r.y1, c.y + Math.sin(a) * l)) }, 0.03, '#eaf2ff');
        }
      }
    }
  }

  /** Siege doors: closed leaf with lock and damage, or the smashed frame. */
  private drawGates(state: MatchState) {
    const ctx = this.ctx;
    const next = nextDoor(state);
    state.doors.forEach((d, i) => {
      const g = this.level.gates?.[i];
      if (!g) return;
      const r = g.rect;
      const h = r.y1 - r.y0;
      // Seen at an angle: the near edge is where attackers are stopped, the leaf runs back from it.
      const near = g.dir > 0 ? r.x0 : r.x1;
      const at = (t: number) => near + g.dir * DOOR_W * t;
      const slab = (t0: number, t1: number, y0: number, y1: number, color: string, dx = 0) =>
        this.rect(Math.min(at(t0), at(t1)) + dx, r.y0 + h * y0, Math.max(at(t0), at(t1)) + dx, r.y0 + h * y1, color);
      const broken = d.state === 'BROKEN';
      // Frame: lintel and both posts.
      const frame = broken ? '#5b4a2a' : i === next ? COLORS.door : '#8d7434';
      slab(-0.1, 1.1, 1, 1.06, frame);
      slab(-0.1, 0, 0, 1, frame);
      slab(1, 1.1, 0, 1, frame);
      if (broken) {
        // The dark doorway, splinters left on the hinges and planks on the floor.
        slab(0, 1, 0, 1, 'rgba(8,10,15,0.55)');
        slab(0.84, 1, 0.68, 0.96, '#7d5a30');
        slab(0.9, 1, 0.06, 0.3, '#6b4a26');
        slab(0.76, 1, 0.8, 0.86, '#6b4a26');
        this.line({ x: near - 0.8, y: r.y0 + 0.06 }, { x: near + 0.5, y: r.y0 + 0.1 }, 0.09, '#7d5a30');
        this.line({ x: near + 0.2, y: r.y0 + 0.05 }, { x: near + 1.1, y: r.y0 + 0.22 }, 0.08, '#6b4a26');
        return;
      }
      const shake = state.tick - d.hitTick < 6 ? (state.tick % 2 ? 0.05 : -0.05) : 0;
      const locked = d.state === 'LOCKED';
      const [leaf, inset, trim] = locked ? ['#56606f', '#434b58', '#2f3540'] : ['#9a6b38', '#7d5429', '#4a3216'];
      slab(0, 1, 0, 1, leaf, shake);
      for (const [y0, y1] of [[0.08, 0.44], [0.54, 0.92]]) {
        slab(0.16, 0.84, y0, y1, trim, shake);
        slab(0.21, 0.84, y0, y1 - 0.02, inset, shake);
      }
      slab(0.05, 0.13, 0.44, 0.52, '#f0c96a', shake); // handle
      if (locked) {
        // Steel bar across the leaf, with the lock on it.
        slab(-0.06, 1.06, 0.46, 0.53, '#8b95a5', shake);
        slab(0.38, 0.62, 0.4, 0.55, '#e0a93b', shake);
        slab(0.47, 0.53, 0.44, 0.5, '#3a2a0c', shake);
      }
      // Cracks grow with the damage.
      const hurt = 1 - d.hp / d.maxHp;
      if (hurt > 0.05) {
        const mid = 0.45;
        for (const [t, k] of [[0.5, 1], [0.28, 0.7], [0.74, 0.55]]) {
          if (hurt * k < 0.12) continue;
          const pts = [mid + 0.5 * hurt * k, mid + 0.22 * hurt * k, mid, mid - 0.2 * hurt * k, mid - 0.42 * hurt * k];
          for (let n = 1; n < pts.length; n++) {
            this.line({ x: at(t + (n % 2 ? 0 : 0.12)) + shake, y: r.y0 + h * pts[n - 1] }, { x: at(t + (n % 2 ? 0.12 : 0)) + shake, y: r.y0 + h * pts[n] }, 0.05, '#0d0f15');
          }
        }
      }
      if (i !== next) return;
      // The door in play carries its status.
      const mx = at(0.5);
      const cx = this.sx(mx);
      const ty = this.sy(r.y1 + 0.5);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.max(10, 0.42 * this.scale)}px system-ui, sans-serif`;
      if (d.state === 'LOCKED') { ctx.fillStyle = COLORS.text; ctx.fillText('🔒', cx, ty); }
      else {
        this.rect(mx - 0.8, r.y1 + 0.35, mx + 0.8, r.y1 + 0.55, 'rgba(0,0,0,0.65)');
        this.rect(mx - 0.8, r.y1 + 0.35, mx - 0.8 + (1.6 * d.hp) / d.maxHp, r.y1 + 0.55, COLORS.flag);
      }
    });
    // The ladder window is shuttered for attackers until the F2 door is broken.
    const shutter = this.level.gates?.findIndex((g) => g.from === this.level.ladders[0]?.topFloor) ?? -1;
    if (state.doors.length && state.doors[shutter]?.state !== 'BROKEN') for (const w of this.level.windows) {
      this.rect(w.x0, w.y0, w.x1, w.y1, '#59606d');
      for (let y = w.y0 + 0.3; y < w.y1; y += 0.4) this.rect(w.x0, y, w.x1, y + 0.08, '#2b2f38');
    }
  }

  private drawObjective(state: MatchState, opt: RenderOptions) {
    switch (state.config.rules.objective) {
      case 'SIEGE': this.drawFlag(state, opt); break;
      case 'CTF': this.drawCtf(state, opt); break;
      case 'TERRITORY': this.drawZones(state, opt); break;
      default: break;
    }
  }

  /** A pennant on a pole standing at (x, y). */
  private pennant(x: number, y: number, color: string, now: number, height = 2.4) {
    const ctx = this.ctx;
    this.line({ x, y }, { x, y: y + height }, 0.07, '#D1D5DB');
    const wave = Math.sin(now / 200 + x) * 0.08;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(this.sx(x), this.sy(y + height));
    ctx.lineTo(this.sx(x + 1.2), this.sy(y + height - 0.25 + wave));
    ctx.lineTo(this.sx(x), this.sy(y + height - 0.6));
    ctx.closePath();
    ctx.fill();
  }

  private drawCtf(state: MatchState, opt: RenderOptions) {
    const L = this.level;
    for (const team of state.teams) {
      const b = L.ctfBases?.[team];
      if (!b) continue;
      const col = teamColor(opt.palette, team);
      this.ctx.globalAlpha = 0.25;
      this.rect(b.x - 1.2, b.y, b.x + 1.2, b.y + 0.12, col);
      this.ctx.globalAlpha = 0.1;
      this.rect(b.x - 1.2, b.y, b.x + 1.2, b.y + 2.6, col);
      this.ctx.globalAlpha = 1;
    }
    for (const fl of state.ctf) {
      const col = teamColor(opt.palette, fl.team);
      if (fl.carrier >= 0) {
        const c = state.fighters[fl.carrier];
        if (c) this.pennant(c.pos.x - c.facing * 0.35, c.pos.y + 1.2 * c.scale, col, opt.now, 1.6);
      } else {
        this.pennant(fl.x, fl.y, col, opt.now);
        if (!fl.atHome) {
          const ctx = this.ctx;
          ctx.font = `800 ${Math.max(9, 0.32 * this.scale)}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillStyle = COLORS.text;
          ctx.fillText('DROPPED', this.sx(fl.x + 0.5), this.sy(fl.y + 2.8));
        }
      }
    }
  }

  private drawZones(state: MatchState, opt: RenderOptions) {
    const ctx = this.ctx;
    (this.level.zones ?? []).forEach((z, i) => {
      const st = state.zones[i];
      if (!st) return;
      const r = z.rect;
      const owner = st.owner ? teamColor(opt.palette, st.owner) : '#9CA3AF';
      const pulse = st.contested ? 0.2 + 0.1 * Math.sin(opt.now / 90) : 0.14;
      ctx.globalAlpha = pulse;
      this.rect(r.x0, r.y0, r.x1, r.y1, st.contested ? '#ff5577' : owner);
      ctx.globalAlpha = 1;
      this.rect(r.x0, r.y0, r.x1, r.y0 + 0.08, owner);
      // Progress bar under the label, in the capturing team's colour.
      const bw = r.x1 - r.x0;
      this.rect(r.x0, r.y1 + 0.15, r.x1, r.y1 + 0.3, 'rgba(0,0,0,0.6)');
      if (st.capturer) this.rect(r.x0, r.y1 + 0.15, r.x0 + bw * st.progress, r.y1 + 0.3, teamColor(opt.palette, st.capturer));
      ctx.font = `900 ${Math.max(10, 0.5 * this.scale)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = owner;
      ctx.fillText(`${z.id}`, this.sx((r.x0 + r.x1) / 2), this.sy(r.y1 + 0.75));
    });
  }

  private drawFlag(state: MatchState, opt: RenderOptions) {
    const L = this.level;
    const z = L.flagZone;
    if (!z || L.flagPoleX === undefined) return;
    const cap = state.capture;
    const pulse = cap.state === 'CAPTURING' ? 0.12 + 0.08 * Math.sin(opt.now / 120) : cap.state === 'CONTESTED' ? 0.18 : 0.08;
    this.ctx.globalAlpha = pulse + 0.1;
    this.rect(z.x0, z.y0, z.x1, z.y1, cap.state === 'CONTESTED' ? '#ff5577' : COLORS.flag);
    this.ctx.globalAlpha = 1;
    this.rect(z.x0, z.y0, z.x1, z.y0 + 0.08, COLORS.flag);

    const x = L.flagPoleX;
    const py = z.y0;
    this.line({ x, y: py }, { x, y: py + 3.4 }, 0.08, '#D1D5DB');
    if (flagLocked(state)) {
      // Chained up until the roof door is broken.
      for (let y = py + 0.5; y < py + 1.5; y += 0.25) this.line({ x: x - 0.2, y }, { x: x + 0.2, y: y + 0.18 }, 0.07, '#94a3b8');
      this.rect(x - 0.2, py + 0.75, x + 0.2, py + 1.1, '#c9a227');
    }
    const color = mixColor(opt.palette.defender, opt.palette.attacker, cap.progress);
    const ctx = this.ctx;
    ctx.fillStyle = color;
    ctx.beginPath();
    const wave = Math.sin(opt.now / 200) * 0.08;
    ctx.moveTo(this.sx(x), this.sy(py + 3.4));
    ctx.lineTo(this.sx(x + 1.6), this.sy(py + 3.1 + wave));
    ctx.lineTo(this.sx(x), this.sy(py + 2.6));
    ctx.closePath();
    ctx.fill();
  }

  // ---------- Fighters ----------
  private drawFighter(state: MatchState, f: Fighter, alpha: number, opt: RenderOptions) {
    const ctx = this.ctx;
    const x = f.prevPos.x + (f.pos.x - f.prevPos.x) * alpha;
    const y = f.prevPos.y + (f.pos.y - f.prevPos.y) * alpha;
    const pal = opt.palette;
    let a = 1;
    if (!isAlive(f)) {
      const since = state.tick - f.deathTick - TUNING.combat.bodyFadeTicks;
      a = since > 0 ? Math.max(0, 1 - since / 30) : 1;
      if (a <= 0) return;
    } else if (f.spawnProtected && Math.floor(state.tick / 6) % 2 === 0) a = 0.4;
    if (isAlive(f)) a *= evadeAlpha(f);

    const flashing = !this.calm && state.tick < f.flashUntil;
    const base = teamColor(pal, f.team);
    const dark = teamDark(pal, f.team);
    const front = flashing ? '#FFFFFF' : base;
    const back = flashing ? '#DDDDDD' : dark;
    let mem = this.loose.get(f.id);
    if (!mem || state.tick < mem.tick) {
      mem = { body: null, tick: state.tick, last: null, arc: [], move: '', kos: f.stats.kos, cheerUntil: 0, hold: 1, holdTick: state.tick, ammo: f.ammo, recoil: 0,
        feet: null, idle: 0, squash: 0, squashV: 0, fall: 0, speed: f.vel.x, facing: f.facing, turnedAt: -99, past: [], jumps: f.id, flip: 0, react: { n: this.fx?.reacts.get(f.id)?.n ?? 0, since: -99 } };
      this.loose.set(f.id, mem);
    }
    if (f.stats.kos > mem.kos) mem.cheerUntil = state.tick + CHEER_TICKS;
    mem.kos = f.stats.kos;
    const resting = f.action === 'NONE' && f.mode === 'GROUND' && !f.crouching && Math.abs(f.vel.x) < 0.3;
    const cheering = resting && state.tick < mem.cheerUntil;
    const weak = isAlive(f) && f.hp < f.maxHp * 0.25;
    const steps = Math.max(0, Math.min(4, state.tick - mem.holdTick));
    mem.idle = resting ? mem.idle + steps : 0;
    const variant = this.variantOf(f, state.tick);
    if (f.mode === 'AIR' && f.vel.y > 7 && mem.fall <= 0) {
      // Off from a run: two jumps out of three become a somersault.
      mem.jumps++;
      mem.flip = f.action === 'NONE' && Math.abs(f.vel.x) > 3 && !gunOf(f.weapon) && f.carry < 0 && mem.jumps % 3 ? Math.sign(f.vel.x) * f.facing : 0;
    } else if (f.mode !== 'AIR') mem.flip = 0;
    let target = poseFor(f, state.tick, { variant, idle: mem.idle, flip: mem.flip });
    if (cheering) target = cheerPose(baseStance(f), state.tick);
    else if (weak && !gunOf(f.weapon) && f.action === 'NONE' && f.mode === 'GROUND' && Math.abs(f.vel.x) > 1.5) target = panicArms(target, state.tick);
    const usingObject = f.carry >= 0 || (f.action === 'ATTACK' && !!getMove(f.moveId)?.prop);
    if (f.carry >= 0 && f.action !== 'ATTACK') target = { ...target, aF: 2.9, eF: 0.35, aB: 2.9, eB: 0.35, wpn: 0 };
    // Both hands on the grips of a mounted gun.
    const manned = mountOf(state, f);
    if (manned >= 0) { const up = state.guns[manned].aim; target = { ...target, torso: 0.12, aF: 1.15 - up * 0.5, eF: 0.35, aB: 1.05 - up * 0.5, eB: 0.4, hF: 0.35, kF: 0.25, hB: -0.35, kB: 0.1 }; }
    let pose = this.blendedPose(f, target, state.tick);
    const body = this.bodyWeight(state, f, mem, pose, steps);
    pose = body.pose;
    const grounded = f.mode === 'GROUND' || f.mode === 'STAIR';
    let j = solveRig(pose, f.scale, grounded, WEAPON_LENGTH[f.weapon]);
    const down = f.action === 'DEAD' || f.action === 'KNOCKDOWN';
    const move = f.action === 'ATTACK' ? getMove(f.moveId) : null;
    // Repairing: the weapon is put away for a hammer.
    const holding = f.action !== 'DEAD' && !f.repairing && !usingObject && manned < 0;
    if (!down && f.action !== 'HITSTUN' && !f.repairing && !usingObject && manned < 0 && f.mode !== 'LADDER' && !cheering) gripWithBothHands(j, f.weapon, f.scale);
    const gun = gunOf(f.weapon);
    if (gun) {
      const m = f.action === 'ATTACK' ? getMove(f.moveId) : null;
      const shooting = !!m?.shot && !m.prop;
      const ready = holding && f.mode !== 'LADDER' && !cheering && !body.reacting && (f.aiming || f.action === 'NONE' || (shooting && !m?.shot?.hip) || m?.category === 'kick');
      // Up to the shoulder in a few ticks, never in a jump.
      mem.hold = Math.max(0, Math.min(1, mem.hold + (f.aiming ? 0.4 : ready ? 0.2 : -0.34) * (state.tick - mem.holdTick)));
      const loading = f.ammo === 0 && f.action === 'NONE' && state.tick >= f.reloadAt - gun.reloadTicks;
      const since = state.tick - mem.holdTick;
      mem.recoil = f.aiming && f.ammo < mem.ammo ? 1 : Math.max(0, mem.recoil - 0.16 * since);
      mem.ammo = f.ammo;
      const jerk = f.aiming ? mem.recoil : shooting ? Math.max(0, Math.min(1, j.weaponAngle - Math.PI / 2 - f.aim)) : 0;
      const running = f.mode !== 'AIR' && Math.abs(f.vel.x) > 0.3;
      const breath = Math.sin(((state.tick + f.id * 31) / 72) * Math.PI * 2) * 0.012;
      if (holding && !down) {
        shoulderGun(j, f.weapon, f.scale, {
          aim: f.aiming && !loading ? f.aim + jerk * 0.12 : shooting ? f.aim + jerk * 0.3 : loading ? -0.4 : running ? -0.16 + Math.sin(f.stride * 4) * 0.04 : -0.03 + breath,
          kick: jerk, reload: loading ? state.tick : null, weight: mem.hold,
        });
      }
    }
    mem.holdTick = state.tick;
    if (pose.turn) j = turnJoints(j, pose.turn);
    // Feet hold on to the floor, except while running, kicking, turning or leaving it.
    const planted = f.mode === 'GROUND' && f.grounded && !down && f.action !== 'GETUP' && f.action !== 'DODGE' && !pose.roll && pose.hop < 0.02 && Math.cos(pose.turn) > 0.97
      && (f.action !== 'NONE' || resting || f.crouching) && !kicks(move);
    mem.feet = planted ? plantFeet(mem.feet, j, x, f.facing, f.scale, state.tick) : null;
    // Frozen in the blow: both sides tremble during hit-stop.
    const jitter = f.hitstop > 0 ? (state.tick % 2 ? 0.045 : -0.045) : 0;
    const wide = 1 + (1 - body.tall) * 0.6;
    let W = (p: Vec): Vec => ({ x: x + jitter + f.facing * (j.hip.x + (p.x - j.hip.x) * wide), y: y + p.y * body.tall });
    const loose = this.looseJoints(state, f, mem, down, () => mapAll(j, W));
    if (loose) { j = loose; W = (p) => p; }
    const back180 = !loose && Math.cos(pose.turn) < 0;
    const looks = (back180 ? -f.facing : f.facing) as 1 | -1;
    const cos = f.isBoss && f.playerIndex >= 0 ? opt.cosmetics?.[f.playerIndex] ?? null : null;
    const type = getCharacter(f.character);
    const belt = f.isBoss ? type?.color ?? null : f.botType && f.botType !== 'basic' ? getBotType(f.botType).color : null;

    const drag = this.motion(state, f, mem, mapAll(j, W), !!move?.stunt || f.action === 'DODGE' || mem.flip !== 0, front, a, loose ? 1 : f.facing);
    const cast = isAlive(f) && !loose ? move : null;
    if (cast) drawCastBelow(this.brush(), f, cast, x, y, 0);
    drawDecoy(this.brush(), f, x, y);
    drawEvade(this.brush(), f, x, y);
    if (cast && spins(cast)) drawSwirl(this.brush(), f, cast, x, y, pose.turn, false, 0);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    drawFigure(ctx, j, (p) => { const q = W(p); return [this.sx(q.x), this.sy(q.y)]; }, this.scale, {
      front, back, band: f.isBoss || flashing ? null : belt, outline: !!pal.outline, weight: f.isBoss ? 0.105 : 0.092, scale: f.scale,
      facing: looks, mood: body.reacting ? 'hurt' : moodOf(f, weak, cheering), speed: f.vel.x, time: state.tick + f.id * 31, strike: this.strikeOf(f, move, variant), drag,
    }, (hx, hy, r) => {
      // A bought hat replaces the type's headgear.
      if (cos?.hat) drawHat(ctx, hx, hy, r, looks, cos.hat);
      else if (type) drawHeadgear(ctx, hx, hy, r, looks, type.id, type.color);
      else if (!f.isBoss) drawBotGear(ctx, hx, hy, r, looks, f.botType ?? 'basic', getBotType(f.botType).color);
    }, () => {
      const tip = W(j.weaponTip);
      if (f.carry >= 0) {
        const l = W(j.handF);
        const r = W(j.handB);
        this.drawObject(f.carry, (l.x + r.x) / 2, (l.y + r.y) / 2 + 0.35, 0, opt.now);
      }
      if (f.repairing) {
        // A claw hammer in line with the forearm.
        const h = W(j.handF);
        const e = W(j.elbowF);
        const n = Math.hypot(h.x - e.x, h.y - e.y) || 1;
        const u = { x: (h.x - e.x) / n, y: (h.y - e.y) / n };
        const head = { x: h.x + u.x * 0.34, y: h.y + u.y * 0.34 };
        this.line({ x: h.x - u.x * 0.08, y: h.y - u.y * 0.08 }, head, 0.07, '#b98247');
        this.line({ x: head.x - u.y * 0.15, y: head.y + u.x * 0.15 }, { x: head.x + u.y * 0.15, y: head.y - u.x * 0.15 }, 0.14, '#cbd5e1');
      }
      if (f.weapon !== 'FISTS' && holding) {
        const hand = W(j.handF);
        const at: [number, number] = [this.sx(hand.x), this.sy(hand.y)];
        drawWeapon(ctx, f.weapon, at[0], at[1], screenDir(at, [this.sx(tip.x), this.sy(tip.y)]), this.scale * f.scale, looks, cos?.weapon ?? null);
        if (gunOf(f.weapon) && mem.hold > 0.5) {
          const other = W(j.handB);
          drawGripHand(ctx, this.sx(other.x), this.sy(other.y), 0.058 * f.scale * this.scale, back);
        }
      }
      const carried = f.isBoss && (state.wallets[f.playerIndex]?.shield ?? 0) > 0;
      if ((f.botType === 'riot' || carried) && !down && f.mode !== 'LADDER') {
        // A bought shield hangs on the back until the player blocks.
        const up = !carried || f.action === 'BLOCK' || f.action === 'BLOCKSTUN';
        const s = W({ x: (up ? 0.45 : -0.32) * f.scale, y: (f.crouching ? 0.65 : 0.95) * f.scale });
        if (!loose) drawShield(ctx, this.sx(s.x), this.sy(s.y), (up ? 1.3 : 0.95) * f.scale * this.scale, up ? f.facing : -f.facing);
      }
      if (cos?.trail && this.fx && isAlive(f) && attackPhase(f) === 'active') {
        const m = getMove(f.moveId);
        const kick = m?.category === 'kick' || !!m?.id.includes('kick') || m?.id === 'knee' || m?.id === 'sweep';
        const end = f.weapon !== 'FISTS' && m?.category === 'weapon' ? tip : W(kick ? j.footF : j.handF);
        this.fx.trail(end.x, end.y, cos.trail.colors);
      }
    });
    ctx.restore();
    if (isAlive(f) && !loose) this.drawArc(state, f, mem, j, W, variant);
    if (cast) {
      if (spins(cast)) drawSwirl(this.brush(), f, cast, x, y, pose.turn, true, 0);
      drawCastAbove(this.brush(), f, cast, x, y, [j.handF, j.handB].map((h) => { const q = W(h); return [this.sx(q.x), this.sy(q.y)] as const; }), 0);
    }
    if (f.action === 'GUARDBREAK' || (f.action === 'KNOCKDOWN' && f.grounded)) this.drawStars(W(j.head), f.scale, state.tick);

    if (isAlive(f)) this.drawMarkers(state, f, x, y, loose ? null : j, opt, a);
    const mood = f.isBoss ? opt.emotes?.current(f.playerIndex, opt.now) : null;
    if (mood) {
      const r = Math.max(15, 0.5 * this.scale);
      const ex = this.sx(x);
      const ey = this.sy(y + 3.05 * f.scale) - r * 1.1;
      ctx.save();
      ctx.globalAlpha = Math.min(1, (2600 - mood.since) / 300, mood.since / 120) * 0.92;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex, ey, r * 1.35, Math.PI * 0.6, Math.PI * 2.4);
      ctx.lineTo(ex, ey + r * 1.85);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      drawEmote(ctx, mood.id, ex, ey, r, mood.since);
    }
    if (f.comboHits >= 2 && isAlive(f)) {
      ctx.save();
      ctx.font = `900 ${Math.max(12, 0.42 * this.scale)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#000';
      ctx.fillStyle = '#F4D35E';
      const ty = this.sy(y + 2.75 * f.scale);
      ctx.strokeText(`${f.comboHits} HITS`, this.sx(x), ty);
      ctx.fillText(`${f.comboHits} HITS`, this.sx(x), ty);
      ctx.restore();
    }
  }

  /** Which of a move's animations to show: they take turns from one attack to the next. */
  private variantOf(f: Fighter, tick: number): number {
    const m = this.poseMemory.get(f.id);
    if (!m || tick < m.since) return f.id;
    if (f.action === 'ATTACK' && !m.key.startsWith(`ATTACK:${f.moveId}:`)) m.attacks++;
    return m.attacks + f.id;
  }

  /** The limb that is landing a blow right now: its fist or foot grows for an instant. */
  private strikeOf(f: Fighter, m: MoveDef | null, variant: number): FigureStyle['strike'] {
    if (!m || m.shot || attackPhase(f) === 'startup') return null;
    const kick = kicks(m);
    if (!kick && m.category === 'weapon' && f.weapon !== 'FISTS') return null;
    const k = Math.max(0, 1 - Math.max(0, f.actionTick - m.frames.startup - m.frames.active) / 6);
    const snap = clipFor(m, variant)?.snap;
    if (k <= 0 || (!kick && !snap && m.category !== 'punch' && m.category !== 'heavy')) return null;
    return { limb: kick ? 'footF' : snap === 'aB' || m.clip === 'lead_hook' ? 'handB' : 'handF', k: k * Math.min(1, m.hit.damage / 11) };
  }

  /**
   * What gives a body weight: it leans into a start and back into a stop, sinks when it lands,
   * turns round instead of flipping over, and comic hits squash or spin it.
   */
  private bodyWeight(state: MatchState, f: Fighter, m: Loose, p: Pose, steps: number): { pose: Pose; tall: number; reacting: boolean } {
    const tick = state.tick;
    const air = f.mode === 'AIR';
    if (!air && m.fall < -3) m.squashV += Math.max(-0.2, m.fall * 0.013);
    if (air && f.vel.y > 7 && m.fall <= 0) m.squashV += 0.05;
    m.fall = air ? f.vel.y : 0;
    for (let i = 0; i < steps; i++) {
      m.squashV = (m.squashV - m.squash * 0.2) * 0.76;
      m.squash = Math.max(-0.35, Math.min(0.16, m.squash + m.squashV));
      m.speed += (f.vel.x - m.speed) * 0.16;
    }
    let out = { ...p };
    let tall = 1 + m.squash * 0.55;
    const free = f.action === 'NONE' && f.mode === 'GROUND';
    if (free) {
      const push = Math.max(-0.4, Math.min(0.3, (f.vel.x - m.speed) * f.facing * 0.1));
      out.torso += push;
      out.neck -= push * 0.6;
    }
    if (!air) out.drop += Math.max(0, -m.squash) * 0.8;
    // Acrobatics have the twist in their own motion.
    if (m.facing !== f.facing) { m.facing = f.facing; m.turnedAt = getMove(f.moveId)?.stunt ? -99 : tick; }
    const turned = (tick - m.turnedAt + 1) / TURN_TICKS;
    if (turned < 1 && (free || air) && f.action !== 'ATTACK') out.turn += Math.PI * (1 - turned * turned * (3 - 2 * turned));
    // Comic reaction: during the hit and on, until the fighter does something.
    const r = this.fx?.reacts.get(f.id);
    if (r && r.n !== m.react.n) m.react = { n: r.n, since: tick };
    const t = tick - m.react.since;
    let reacting = false;
    if (r && t >= 0 && t < REACT_TICKS[r.kind] && (f.action === 'HITSTUN' || (free && Math.abs(f.vel.x) < 1.2 && !f.crouching))) {
      const q = react(r.kind, out, t);
      out = q.pose;
      tall *= q.tall;
      reacting = true;
    } else if (t > 1 && !air) m.react.since = -99;
    return { pose: out, tall, reacting };
  }

  private blendedPose(f: Fighter, target: Pose, tick: number): Pose {
    const key = `${f.action}:${f.moveId ?? ''}:${f.mode === 'AIR' ? 'air' : ''}${f.crouching ? 'c' : ''}`;
    let m = this.poseMemory.get(f.id);
    if (!m || tick < m.since) {
      m = { key, from: target, since: tick, last: target, tick, vel: {}, soft: target, attacks: 0 };
      this.poseMemory.set(f.id, m);
    } else if (m.key !== key) {
      m.key = key;
      m.from = m.last;
      m.since = tick;
    }
    const t = Math.min(1, (tick - m.since) / (FAST_BLEND[f.action] ?? BLEND_TICKS));
    const out = t >= 1 || f.action === 'DEAD' ? target : mixPose(m.from, target, t * t * (3 - 2 * t));
    m.last = out;
    // Only the blow itself is exact; afterwards the limbs swing on with what speed they have.
    return this.softBody(m, out, tick, f.action === 'BLOCK' || (f.action === 'ATTACK' && attackPhase(f) !== 'recovery'));
  }

  /**
   * Follow-through: arms, knees, spine and neck trail the pose on a light spring, so limbs swing
   * and settle instead of moving like rods. Strikes and guards stay exact: they must land on
   * their hitbox.
   */
  private softBody(m: { tick: number; vel: Partial<Record<keyof Pose, number>>; soft: Pose }, target: Pose, tick: number, exact: boolean): Pose {
    const steps = Math.max(0, Math.min(4, tick - m.tick));
    m.tick = tick;
    if (exact) {
      if (steps) for (const k of SOFT) m.vel[k] = Math.max(-0.16, Math.min(0.16, ((target[k] - m.soft[k]) / steps) * 0.5));
      m.soft = { ...target };
      return target;
    }
    const out = { ...target };
    for (const k of SOFT) {
      let v = m.vel[k] ?? 0;
      let x = m.soft[k];
      for (let i = 0; i < steps; i++) { v = (v + (target[k] - x) * 0.3) * 0.6; x += v; }
      m.vel[k] = v;
      out[k] = x;
    }
    m.soft = out;
    return out;
  }

  /**
   * Loose body while knocked down or KO'd: starts from the current pose with the speed of the
   * blow. Returns world joints, or null when the posed figure should be drawn.
   */
  private looseJoints(state: MatchState, f: Fighter, m: Loose, down: boolean, posed: () => Joints): Joints | null {
    const len = WEAPON_LENGTH[f.weapon];
    const steps = Math.min(4, state.tick - m.tick);
    m.tick = state.tick;
    if (down) {
      if (!m.body) m.body = new Ragdoll(posed(), f.scale, { x: f.vel.x * 1.25, y: Math.max(f.vel.y, 2) + (f.action === 'DEAD' ? 2.5 : 1) });
      const tether = f.action === 'KNOCKDOWN' ? { x: f.pos.x, y: f.pos.y } : null;
      for (let i = 0; i < steps; i++) m.body.step(this.solid.solids, tether);
      m.last = m.body.joints(len);
      return m.last;
    }
    m.body = null;
    // Respawned: drop the old body instead of sliding it across the level.
    if (f.action !== 'GETUP' || !m.last) { m.last = null; return null; }
    const t = Math.min(1, f.actionTick / Math.max(1, f.actionDuration * 0.7));
    if (t >= 1) { m.last = null; return null; }
    return mixJoints(m.last, posed(), t * t * (3 - 2 * t));
  }

  /**
   * Drawn motion, as in the hand-made stick fights: a limb that covers a lot of ground between two
   * ticks leaves a smear over the area it swept, acrobatics leave fading copies of the whole
   * figure. Returns how far each limb has to bend back.
   */
  private motion(state: MatchState, f: Fighter, mem: Loose, now: Joints, ghosts: boolean, color: string, alpha: number, side: 1 | -1): FigureStyle['drag'] {
    const tick = state.tick;
    const past = mem.past;
    if (past[past.length - 1]?.tick !== tick) past.push({ tick, j: now, still: f.hitstop > 0 });
    // Paused or respawned elsewhere: nothing to connect.
    while (past.length && (tick - past[0].tick > GHOST_TICKS || Math.abs(past[0].j.hip.x - now.hip.x) > 5 || Math.abs(past[0].j.hip.y - now.hip.y) > 5)) past.shift();
    const ctx = this.ctx;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (ghosts) {
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.5, 0.085 * this.scale);
      for (const p of past) {
        const age = tick - p.tick;
        if (age < 3 || p.tick % 4) continue;
        ctx.globalAlpha = 0.3 * alpha * (1 - age / (GHOST_TICKS + 1));
        for (const line of [[p.j.handB, p.j.elbowB, p.j.shoulder, p.j.elbowF, p.j.handF], [p.j.neckTop, p.j.shoulder, p.j.hip], [p.j.footB, p.j.kneeB, p.j.hip, p.j.kneeF, p.j.footF]]) {
          ctx.beginPath();
          line.forEach((v, i) => (i ? ctx.lineTo(this.sx(v.x), this.sy(v.y)) : ctx.moveTo(this.sx(v.x), this.sy(v.y))));
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(this.sx(p.j.head.x), this.sy(p.j.head.y), 0.2 * f.scale * this.scale, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    const drag: FigureStyle['drag'] = {};
    ctx.fillStyle = color;
    for (const [joint, tip] of LIMBS) {
      for (let i = Math.max(1, past.length - 3); i < past.length; i++) {
        const p = past[i - 1];
        const q = past[i];
        // How the limb moves against its own body; running along is no smear.
        const dx = q.j[tip].x - p.j[tip].x - (q.j.hip.x - p.j.hip.x);
        const dy = q.j[tip].y - p.j[tip].y - (q.j.hip.y - p.j.hip.y);
        const d = Math.hypot(dx, dy) / Math.max(1, q.tick - p.tick);
        if (q === past[past.length - 1] && !q.still) {
          const k = -Math.min(0.55, 0.16 / Math.max(0.01, d));
          drag[tip] = d < 0.03 ? undefined : { x: dx * k * side, y: dy * k };
        }
        if (d < 0.17 * f.scale || q.still) continue;
        ctx.globalAlpha = Math.min(0.34, d * 0.9) * alpha * (1 - (tick - q.tick) / 3.5);
        ctx.beginPath();
        ctx.moveTo(this.sx(p.j[joint].x), this.sy(p.j[joint].y));
        ctx.lineTo(this.sx(p.j[tip].x), this.sy(p.j[tip].y));
        // The tip swings in an arc: the outer edge bulges away from the joint.
        const mx = (p.j[tip].x + q.j[tip].x) / 2;
        const my = (p.j[tip].y + q.j[tip].y) / 2;
        const ox = mx - (p.j[joint].x + q.j[joint].x) / 2;
        const oy = my - (p.j[joint].y + q.j[joint].y) / 2;
        const out = (d * 0.4) / (Math.hypot(ox, oy) || 1);
        ctx.quadraticCurveTo(this.sx(mx + ox * out), this.sy(my + oy * out), this.sx(q.j[tip].x), this.sy(q.j[tip].y));
        ctx.lineTo(this.sx(q.j[joint].x), this.sy(q.j[joint].y));
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
    return drag;
  }

  /** White-to-colour smear behind a fast strike. */
  private drawArc(state: MatchState, f: Fighter, mem: Loose, j: Joints, W: (p: Vec) => Vec, variant: number) {
    const m = getMove(f.moveId);
    const phase = attackPhase(f);
    if (m && !m.shot && (phase === 'active' || (phase === 'startup' && f.actionTick >= m.frames.startup - 3))) {
      const kick = kicks(m);
      const armed = m.category === 'weapon' && f.weapon !== 'FISTS' && m.id !== 'gun_butt' && !kick;
      const back = m.clip === 'jab' || m.clip === 'lead_hook' || m.clip === 'spin_backfist';
      const end = (q: Joints) => W(armed ? q.weaponTip : kick ? q.footF : back ? q.handB : q.handF);
      if (mem.move !== m.id) { mem.move = m.id; mem.arc = []; }
      if (mem.arc[mem.arc.length - 1]?.tick !== state.tick && f.hitstop <= 0) {
        // A fast swing covers a lot of ground in one tick: fill in the curve between two of them.
        if (mem.arc.length) for (const u of [0.25, 0.5, 0.75]) {
          const p = poseFor({ ...f, actionTick: f.actionTick - 1 + u }, state.tick, { variant });
          const q = turnJoints(solveRig(p, f.scale, f.mode === 'GROUND' || f.mode === 'STAIR', WEAPON_LENGTH[f.weapon]), p.turn);
          mem.arc.push({ ...end(q), tick: state.tick - 1 + u });
        }
        mem.arc.push({ ...end(j), tick: state.tick });
      }
    }
    mem.arc = mem.arc.filter((q) => state.tick - q.tick < 9);
    const arc = mem.arc;
    if (arc.length < 2) { if (!m) mem.move = ''; return; }
    const glow = skillColors(mem.move) ?? magicColors(mem.move);
    const strong = !!m && (m.hit.damage >= 11 || m.category === 'special');
    const ctx = this.ctx;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 1; i < arc.length; i++) {
      const fresh = 1 - (state.tick - arc[i].tick) / 9;
      ctx.globalAlpha = 0.7 * fresh;
      this.line(arc[i - 1], arc[i], (strong ? 0.2 : 0.12) * fresh * (0.4 + (0.6 * i) / arc.length), glow ? glow[1] : strong ? '#fdba74' : '#ffffff');
      if (glow) this.line(arc[i - 1], arc[i], 0.07 * fresh, glow[0]);
    }
    ctx.restore();
  }

  /** Cartoon stars circling a dazed head. */
  private drawStars(head: Vec, scale: number, tick: number) {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = '#fde047';
    for (let i = 0; i < 3; i++) {
      const a = tick / 9 + (i * Math.PI * 2) / 3;
      const cx = this.sx(head.x + Math.cos(a) * 0.38 * scale);
      const cy = this.sy(head.y + (0.32 + Math.sin(a) * 0.1) * scale);
      const r = 0.085 * this.scale;
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const q = (k * Math.PI) / 5 - Math.PI / 2;
        const l = k % 2 ? r * 0.45 : r;
        if (k) ctx.lineTo(cx + Math.cos(q) * l, cy + Math.sin(q) * l); else ctx.moveTo(cx + Math.cos(q) * l, cy + Math.sin(q) * l);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private propsAt = 0;
  private drawProps(fx: Fx, now: number) {
    const dt = Math.max(0, Math.min(0.05, (now - this.propsAt) / 1000));
    this.propsAt = now;
    fx.settleProps(this.solid.solids, dt);
    for (const p of fx.props) {
      this.ctx.globalAlpha = Math.min(1, p.life);
      drawWeapon(this.ctx, p.weapon, this.sx(p.x), this.sy(p.y), p.dir, this.scale);
    }
    this.ctx.globalAlpha = 1;
  }

  /** Tracers and rockets. */
  private drawShots(state: MatchState, alpha: number) {
    const ctx = this.ctx;
    ctx.save();
    ctx.lineCap = 'round';
    for (const s of state.shots) {
      const x = s.px + (s.x - s.px) * alpha;
      const y = s.py + (s.y - s.py) * alpha;
      const owner = state.fighters[s.owner];
      if (s.prop >= 0) { this.drawObject(s.prop, x, y, (state.tick + alpha) * 0.22 * Math.sign(s.vx || 1), state.tick * 16); continue; }
      if (s.move === 'grenade_throw' || s.move === 'flash_throw') {
        const flash = s.move === 'flash_throw';
        ctx.fillStyle = flash ? '#e5e7eb' : '#3f6212';
        ctx.beginPath();
        ctx.arc(this.sx(x), this.sy(y), 0.14 * this.scale, 0, Math.PI * 2);
        ctx.fill();
        this.line({ x, y }, { x: x + Math.cos(state.tick * 0.4) * 0.2, y: y + Math.sin(state.tick * 0.4) * 0.2 }, 0.07, flash ? '#38bdf8' : '#facc15');
        continue;
      }
      if (magicColors(s.move)) { drawMagicShot(this.brush(), s.move, x, y, s.vx, s.vy, state.tick + alpha); continue; }
      if (skillColors(s.move)) { drawSkillShot(this.brush(), s.move, x, y, s.vx, s.vy, state.tick + alpha); continue; }
      const mounted = s.move === 'mount_gun';
      const muzzle = mounted ? 0 : owner ? ((getWeapon(owner.weapon).cls === 'pistol' ? 0.62 : 0.4) + getWeapon(owner.weapon).length) * owner.scale : 0;
      // Still inside the barrel.
      const gone = owner ? Math.hypot(x - owner.pos.x, y - muzzleY(owner)) : 0;
      if (owner && gone < muzzle) continue;
      if (s.move === 'rocket_shot') {
        drawRocket(ctx, this.sx(x), this.sy(y), Math.atan2(-s.vy, s.vx), this.scale);
        this.fx?.rocketSmoke(x - s.vx * 0.03, y - s.vy * 0.03);
        continue;
      }
      const sniper = s.move === 'sniper_shot';
      const tail = sniper ? 0.06 : 0.028;
      // The trail starts at the muzzle, never behind the shooter.
      const flown = mounted ? tail : owner ? (gone - muzzle) / Math.max(1, Math.hypot(s.vx, s.vy)) : tail;
      const back = Math.min(tail, flown);
      const from = { x: x - s.vx * back, y: y - s.vy * back };
      ctx.globalAlpha = 0.45;
      this.line(from, { x, y }, 0.13, '#fb923c');
      ctx.globalAlpha = 1;
      this.line(from, { x, y }, 0.055, '#fff7cc');
    }
    ctx.restore();
  }

  /** Close camera: arrows at the screen edge point to enemy bosses out of view. */
  private drawOffscreen(state: MatchState, opt: RenderOptions) {
    const ctx = this.ctx;
    const mine = opt.follow!.map((p) => state.config.players[p]?.team);
    const top = 0.16 * this.h;
    const bottom = 0.9 * this.h;
    for (const f of state.fighters) {
      if (!f.isBoss || mine.includes(f.team) || !isAlive(f)) continue;
      const x = this.sx(f.pos.x);
      const y = this.sy(f.pos.y + 1);
      if (x > 0 && x < this.w && y > top * 0.6 && y < this.h) continue;
      const ex = Math.max(26, Math.min(this.w - 26, x));
      const ey = Math.max(top + 20, Math.min(bottom, y));
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(Math.atan2(y - ey, x - ex));
      ctx.fillStyle = teamColor(opt.palette, f.team);
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(14, 0); ctx.lineTo(-8, -10); ctx.lineTo(-8, 10); ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawMarkers(state: MatchState, f: Fighter, x: number, y: number, j: Joints | null, opt: RenderOptions, a: number) {
    const ctx = this.ctx;
    const pal = opt.palette;
    const color = teamColor(pal, f.team);
    const topY = y + (j ? Math.max(j.head.y + 0.25, 0.6) : 1) + 0.15;
    const cx = this.sx(x);
    const cy = this.sy(topY + 0.25);
    const r = 0.16 * this.scale;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = color;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (f.team === 'ATTACKER') {
      ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy + r * 0.8); ctx.lineTo(cx - r, cy + r * 0.8); ctx.closePath();
    } else if (f.team === 'DEFENDER') {
      ctx.rect(cx - r * 0.85, cy - r * 0.85, r * 1.7, r * 1.7);
    } else if (f.team === 'EMERALD') {
      ctx.arc(cx, cy, r * 0.95, 0, Math.PI * 2);
    } else {
      ctx.moveTo(cx, cy - r * 1.1); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r * 1.1); ctx.lineTo(cx - r, cy); ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();

    ctx.font = `700 ${Math.max(9, 0.34 * this.scale)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (f.isBoss) {
      // Crown + player tag.
      const crY = cy - r * 2.1;
      ctx.fillStyle = '#F4D35E';
      ctx.beginPath();
      ctx.moveTo(cx - r, crY + r * 0.5); ctx.lineTo(cx - r, crY - r * 0.3); ctx.lineTo(cx - r * 0.5, crY + r * 0.1);
      ctx.lineTo(cx, crY - r * 0.5); ctx.lineTo(cx + r * 0.5, crY + r * 0.1); ctx.lineTo(cx + r, crY - r * 0.3);
      ctx.lineTo(cx + r, crY + r * 0.5); ctx.closePath(); ctx.fill();
      const full = playerLabel(state, f.playerIndex, this.names);
      // In a crowd only people carry their name.
      const tag = state.story ? (f.id ? state.story.faces[f.id] ?? '' : 'YOU') : full === 'CPU' && state.config.players.length > 8 ? '' : full.length > 10 ? `${full.slice(0, 9)}…` : full;
      ctx.fillStyle = COLORS.text;
      ctx.fillText(tag, cx + r * 2.3, cy);
    } else {
      ctx.fillStyle = COLORS.text;
      const cmd = state.squads[f.owner]?.command[0] ?? '';
      ctx.fillText(state.story ? state.story.faces[f.id] ?? '' : `${f.botIndex}${cmd}`, cx + r * 2.6, cy);
    }
    // Guns: rounds left under the health bar.
    const gun = getWeapon(f.weapon).gun;
    if (gun) {
      const gw = 0.8 * this.scale;
      const n = gun.mag;
      const gy = cy + r * 1.6 + Math.max(3, 0.08 * this.scale) + 2;
      const loading = f.ammo === 0 ? 1 - Math.max(0, Math.min(1, (f.reloadAt - state.tick) / gun.reloadTicks)) : 0;
      ctx.fillStyle = '#F4D35E';
      if (f.ammo === 0) ctx.fillRect(cx - gw / 2, gy, gw * loading, 2);
      else if (n > 12) ctx.fillRect(cx - gw / 2, gy, gw * (f.ammo / n), 2.5);
      else for (let i = 0; i < f.ammo; i++) ctx.fillRect(cx - gw / 2 + (gw / n) * i, gy, Math.max(1, gw / n - 1.5), 2.5);
    }
    // Health bar.
    const bw = 0.8 * this.scale;
    const bh = Math.max(3, 0.08 * this.scale);
    const by = cy + r * 1.6;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(cx - bw / 2, by, bw, bh);
    ctx.fillStyle = f.hp / f.maxHp < 0.25 ? '#ef4444' : color;
    ctx.fillRect(cx - bw / 2, by, bw * (f.hp / f.maxHp), bh);
    const w = f.isBoss ? state.wallets[f.playerIndex] : undefined;
    if (w && w.armor > 0) {
      ctx.fillStyle = '#93c5fd';
      ctx.fillRect(cx - bw / 2, by - bh * 0.8, bw * (w.armor / SHOP.armor), bh * 0.6);
    }
    if (w && w.shield > 0) {
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(cx - bw / 2, by - bh * (w.armor > 0 ? 1.7 : 0.8), bw * (w.shield / SHOP.shield), bh * 0.6);
    }
    ctx.restore();
  }

  private drawFx(fx: Fx) {
    const ctx = this.ctx;
    for (const p of fx.particles()) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      const s = p.size * this.scale;
      if (p.kind === 'smoke') {
        ctx.globalAlpha *= 0.5;
        ctx.beginPath();
        ctx.arc(this.sx(p.x), this.sy(p.y), s * (1 + 1.6 * (1 - p.life / p.max)), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'spark') {
        this.line({ x: p.x, y: p.y }, { x: p.x - p.vx * 0.035, y: p.y - p.vy * 0.035 }, p.size, p.color);
      } else ctx.fillRect(this.sx(p.x) - s / 2, this.sy(p.y) - s / 2, s, s);
    }
    for (const b of fx.bolts) {
      ctx.globalAlpha = Math.min(1, b.life / 0.18);
      lightning(ctx, this.sx(b.x) + 0.4 * this.scale, this.sy(b.y0), this.sx(b.x), this.sy(b.y1), 0.075 * this.scale, b.seed + Math.floor(b.life * 25), magicColors('mg_thunder')!);
    }
    for (const b of fx.bursts) {
      const t = 1 - b.life / b.max;
      const cx = this.sx(b.x);
      const cy = this.sy(b.y);
      const r = b.r * this.scale;
      ctx.globalAlpha = 1 - t * 0.7;
      ctx.fillStyle = ctx.strokeStyle = b.color;
      ctx.beginPath();
      if (b.kind === 'ring') {
        ctx.lineWidth = r * 0.25 * (1 - t) + 1;
        ctx.arc(cx, cy, r * (0.3 + 0.8 * t), 0, Math.PI * 2);
        ctx.stroke();
        continue;
      }
      // Star for impacts, forward-stretched star for muzzle flashes.
      const flash = b.kind === 'flash';
      const n = flash ? 5 : 8;
      for (let i = 0; i < n * 2; i++) {
        const ang = b.dir + (i * Math.PI) / n;
        const len = r * (i % 2 ? 0.35 : 1) * (0.6 + 0.4 * t) * (flash ? 0.55 + 0.75 * Math.max(0, Math.cos(ang - b.dir)) : 1);
        const px = cx + Math.cos(ang) * len + (flash ? Math.cos(b.dir) * r * 0.4 : 0);
        const py = cy + Math.sin(ang) * len + (flash ? Math.sin(b.dir) * r * 0.4 : 0);
        if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const m of fx.markers) {
      ctx.globalAlpha = Math.min(1, m.life / (m.max * 0.4));
      // Pops in oversized, then settles.
      const age = m.max - m.life;
      const pop = age < 0.12 ? 0.6 + (age / 0.12) * 0.7 : Math.max(1, 1.3 - (age - 0.12) * 3);
      ctx.font = `900 ${Math.max(11, m.size * this.scale * pop)}px system-ui, sans-serif`;
      ctx.lineWidth = Math.max(3, 0.07 * this.scale);
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#000';
      ctx.save();
      ctx.translate(this.sx(m.x), this.sy(m.y));
      ctx.rotate(m.tilt);
      ctx.strokeText(m.text, 0, 0);
      ctx.fillStyle = m.color;
      ctx.fillText(m.text, 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // ---------- Debug overlay (F3) ----------
  private drawDebug(state: MatchState) {
    const ctx = this.ctx;
    const L = this.level;
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    for (const s of L.solids) ctx.strokeRect(this.sx(s.x0), this.sy(s.y1), (s.x1 - s.x0) * this.scale, (s.y1 - s.y0) * this.scale);
    const nodes = new Map(L.nav.nodes.map((n) => [n.id, n]));
    ctx.strokeStyle = 'rgba(80,220,255,0.6)';
    for (const e of L.nav.edges) {
      const a = nodes.get(e.a)!;
      const b = nodes.get(e.b)!;
      ctx.setLineDash(e.type === 'drop' ? [4, 4] : []);
      ctx.beginPath();
      ctx.moveTo(this.sx(a.x), this.sy(a.y + 0.2));
      ctx.lineTo(this.sx(b.x), this.sy(b.y + 0.2));
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(80,220,255,0.9)';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    for (const n of L.nav.nodes) {
      ctx.fillRect(this.sx(n.x) - 3, this.sy(n.y + 0.2) - 3, 6, 6);
      ctx.fillText(n.id, this.sx(n.x), this.sy(n.y + 0.55));
    }
    for (const f of state.fighters) {
      if (!isAlive(f)) continue;
      const hb = hurtbox(f);
      ctx.strokeStyle = 'rgba(80,255,120,0.8)';
      ctx.strokeRect(this.sx(hb.x0), this.sy(hb.y1), (hb.x1 - hb.x0) * this.scale, (hb.y1 - hb.y0) * this.scale);
      const ab = hitbox(f);
      if (ab) {
        ctx.fillStyle = 'rgba(255,60,60,0.45)';
        ctx.fillRect(this.sx(ab.x0), this.sy(ab.y1), (ab.x1 - ab.x0) * this.scale, (ab.y1 - ab.y0) * this.scale);
      }
      const mem = state.bots[f.id];
      ctx.fillStyle = '#fff';
      ctx.fillText(`${f.action}${mem ? ' ' + mem.fsm : ''} ${f.mode}`, this.sx(f.pos.x), this.sy(f.pos.y - 0.35));
    }
  }

  // ---------- HUD ----------
  private drawHud(state: MatchState, opt: RenderOptions) {
    const ctx = this.ctx;
    const w = this.w;
    const h = this.h;
    const fs = Math.max(11, Math.min(18, h / 48)) * (opt.uiScale ?? 1);
    const pal = opt.palette;
    ctx.textBaseline = 'middle';
    const story = state.story ? storyOf(this.level.id) : null;
    if (story || getRoomType(state.config.rules.room).view.scene) {
      // Room types can have a light floor: the lines at the bottom need a dark ground.
      const g = ctx.createLinearGradient(0, h - fs * 8, 0, h);
      g.addColorStop(0, 'rgba(6,8,14,0)');
      g.addColorStop(0.45, 'rgba(6,8,14,0.72)');
      g.addColorStop(1, 'rgba(6,8,14,0.88)');
      ctx.fillStyle = g;
      ctx.fillRect(0, h - fs * 8, w, fs * 8);
    }

    const classic = state.config.rules.objective === 'SIEGE' && state.config.players.length === 2;
    if (story) this.storyHud(state, story, fs, opt.now, opt.controlHints?.[0] ?? CONTROL_LABELS.p1);
    else if (classic) {
      const panelW = Math.min(w * 0.36, 460);
      this.teamPanel(state, 'ATTACKER', 10, 8, panelW, fs, pal.attacker);
      this.teamPanel(state, 'DEFENDER', w - panelW - 10, 8, panelW, fs, pal.defender);
    } else {
      this.squadPanels(state, fs, pal, opt);
    }

    // Timer.
    const by = 8 + fs * 2.6;
    if (!story) {
    const unlimited = state.config.rules.timerSeconds <= 0;
    const secs = Math.ceil(state.timeLeftTicks / 60);
    const timer = unlimited ? 'TRAINING' : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    const tw = unlimited ? fs * 8 : fs * 5.2;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(ctx, w / 2 - tw / 2, 8, tw, fs * 2.3, 8);
    ctx.fill();
    ctx.fillStyle = !unlimited && secs <= 30 ? '#ef4444' : COLORS.text;
    ctx.font = `800 ${fs * (unlimited ? 1.2 : 1.6)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(timer, w / 2, 8 + fs * 1.15);
    }

    const doorIdx = nextDoor(state);
    if (inPrep(state) && state.phase === 'PLAYING') {
      const left = Math.ceil(state.prep.left / 60);
      const bw = Math.min(w * 0.3, fs * 20);
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      roundRect(ctx, w / 2 - bw / 2, by, bw, fs * 3.2, 8);
      ctx.fill();
      ctx.fillStyle = left <= 5 ? '#ef4444' : COLORS.flag;
      ctx.font = `900 ${fs * 1.5}px system-ui, sans-serif`;
      ctx.fillText(`TRAP TIME  0:${String(left).padStart(2, '0')}`, w / 2, by + fs * 1.1);
      ctx.fillStyle = COLORS.text;
      ctx.font = `600 ${fs * 0.72}px system-ui, sans-serif`;
      ctx.fillText('Defenders set traps · attackers scout with the drone', w / 2, by + fs * 2.5, bw - fs);
    } else if (state.config.rules.objective === 'SIEGE') {
      // The next door while the way up is closed, then the capture bar.
      const cap = state.capture;
      const door = cap.progress > 0 ? undefined : state.doors[doorIdx];
      const bw = Math.min(w * 0.24, 320);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      roundRect(ctx, w / 2 - bw / 2 - 6, by, bw + 12, fs * 2.2, 6);
      ctx.fill();
      ctx.fillStyle = '#374151';
      ctx.fillRect(w / 2 - bw / 2, by + fs * 1.15, bw, fs * 0.75);
      ctx.fillStyle = door?.state === 'LOCKED' ? '#6B7280' : cap.state === 'CONTESTED' ? '#ff5577' : COLORS.flag;
      ctx.fillRect(w / 2 - bw / 2, by + fs * 1.15, bw * (door ? door.hp / door.maxHp : cap.progress), fs * 0.75);
      ctx.font = `700 ${fs * 0.8}px system-ui, sans-serif`;
      ctx.fillStyle = COLORS.text;
      const label = cap.state === 'IDLE' ? 'FLAG' : cap.state;
      let text = `${label}  ${Math.round(cap.progress * 100)}%`;
      const gate = door && this.level.gates?.[doorIdx];
      if (door && gate) {
        const guards = defendersInRoom(state, gate).length;
        text = door.state === 'UNLOCKED' ? `BREAK THE ${gate.name.toUpperCase()}` : `${gate.name.toUpperCase()} LOCKED · ${guards ? `${guards} DEFENDER${guards === 1 ? '' : 'S'} LEFT` : 'ENTER THE FLOOR'}`;
      }
      ctx.fillText(text, w / 2, by + fs * 0.55);
    } else if (!story) {
      this.scoreBoard(state, w / 2, by, fs, pal);
    }

    // Toasts.
    let ty = by + fs * 3;
    ctx.font = `700 ${fs * 0.9}px system-ui, sans-serif`;
    for (const t of opt.toasts) {
      if (t.until < opt.now) continue;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      const tw2 = ctx.measureText(t.text).width + fs * 1.4;
      roundRect(ctx, w / 2 - tw2 / 2, ty - fs * 0.7, tw2, fs * 1.4, 6);
      ctx.fill();
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, w / 2, ty);
      ty += fs * 1.6;
    }

    if (opt.caption) {
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      const cw = ctx.measureText(opt.caption).width + fs * 1.6;
      roundRect(ctx, w / 2 - cw / 2, h * 0.8 - fs * 0.8, cw, fs * 1.6, 6);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(opt.caption, w / 2, h * 0.8);
    }

    // Player footers: online only this player's; both slots in two-player matches, otherwise the (up to two) humans.
    const players = state.config.players;
    const footers = opt.you !== undefined ? (opt.you < 0 ? [] : [opt.you])
      : players.length <= 2 && !story ? players.map((_, i) => i) : players.map((p, i) => (p.controller === 'HUMAN' ? i : -1)).filter((i) => i >= 0).slice(0, 2);
    footers.forEach((p, side) => { this.playerFooter(state, p, side as 0 | 1, fs, opt); this.toolBar(state, p, side as 0 | 1, fs, opt); this.gearPanel(state, p, side as 0 | 1, fs, opt); this.buyPanel(state, p, side as 0 | 1, footers.length > 1, fs, opt); });

    // Banners; in a story above the speech bubbles.
    const bannerY = h * (story ? 0.25 : 0.45);
    ctx.textAlign = 'center';
    for (const b of opt.banners) {
      if (b.until < opt.now) continue;
      const life = (opt.now - b.start) / (b.until - b.start);
      const alphaB = life < 0.1 ? life / 0.1 : life > 0.8 ? (1 - life) / 0.2 : 1;
      ctx.globalAlpha = Math.max(0, Math.min(1, alphaB));
      ctx.font = `900 ${fs * 3.2}px system-ui, sans-serif`;
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.strokeText(b.text, w / 2, bannerY);
      ctx.fillStyle = b.color;
      ctx.fillText(b.text, w / 2, bannerY);
      if (b.sub) {
        ctx.font = `700 ${fs * 1.3}px system-ui, sans-serif`;
        ctx.lineWidth = 4;
        ctx.strokeText(b.sub, w / 2, bannerY + fs * 2.6);
        ctx.fillStyle = COLORS.text;
        ctx.fillText(b.sub, w / 2, bannerY + fs * 2.6);
      }
      ctx.globalAlpha = 1;
    }

    if (opt.mouse) this.crosshair(state, opt, fs);

    if (opt.showFps || opt.debug) {
      ctx.font = `12px monospace`;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#9ef';
      const extra = opt.debug ? `  step ${opt.stepMs.toFixed(2)}ms  seed ${state.seed}  tick ${state.tick}` : '';
      ctx.fillText(`${opt.fps.toFixed(0)} fps${extra}`, 12, h - fs * 3.2);
    }
    if (opt.smallWindow) {
      ctx.font = `600 ${fs * 0.8}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fbbf24';
      ctx.fillText('Enlarge your window (1280×720 or more) for the best experience', w / 2, h - fs * 4.4);
    }
  }

  private teamPanel(state: MatchState, team: Team, x: number, y: number, pw: number, fs: number, color: string) {
    const ctx = this.ctx;
    const boss = state.fighters.find((f) => f.team === team && f.isBoss)!;
    const bots = state.fighters.filter((f) => f.team === team && !f.isBoss);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(ctx, x, y, pw, fs * 5.1, 8);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.font = `800 ${fs}px system-ui, sans-serif`;
    ctx.fillStyle = color;
    const shape = TEAM_SHAPE[team];
    const who = playerLabel(state, boss.playerIndex, this.names);
    ctx.fillText(`${shape} ${team === 'ATTACKER' ? 'ATTACKERS' : 'DEFENDERS'} · ${who}${typeTag(boss)}`, x + 10, y + fs * 0.9);

    const barX = x + 10;
    const barW = pw - 20;
    const barY = y + fs * 1.7;
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(barX, barY, barW, fs * 0.9);
    ctx.fillStyle = isAlive(boss) ? color : '#4b5563';
    ctx.fillRect(barX, barY, barW * (boss.hp / boss.maxHp), fs * 0.9);
    ctx.font = `700 ${fs * 0.75}px system-ui, sans-serif`;
    ctx.fillStyle = COLORS.text;
    const bossText = isAlive(boss) ? `${Math.ceil(boss.hp)}/${boss.maxHp}` : downText(state, boss);
    ctx.fillText(bossText, barX + 6, barY + fs * 0.47);

    // Stamina (green) and energy (violet) gauges.
    const gY = y + fs * 2.95;
    const gW = (barW - 8) / 2;
    const gauge = (gx: number, frac: number, col: string, label: string) => {
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(gx, gY, gW, fs * 0.38);
      ctx.fillStyle = col;
      ctx.fillRect(gx, gY, gW * Math.max(0, Math.min(1, frac)), fs * 0.38);
      ctx.fillStyle = COLORS.muted;
      ctx.font = `700 ${fs * 0.5}px system-ui, sans-serif`;
      ctx.fillText(label, gx, gY - fs * 0.25);
    };
    gauge(barX, boss.stamina / TUNING.combat.stamina.max, '#34d399', 'STAMINA');
    gauge(barX + gW + 8, boss.energy / TUNING.combat.energy.max, boss.energy >= 50 ? '#c084fc' : '#7c3aed', 'ENERGY');

    const cells = Math.max(3, bots.length);
    const pipW = (barW - (cells - 1) * 8) / cells;
    const pipY = y + fs * 3.95;
    bots.forEach((b, i) => {
      const px = barX + i * (pipW + 8);
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(px, pipY, pipW, fs * 0.7);
      ctx.fillStyle = isAlive(b) ? color : '#4b5563';
      ctx.fillRect(px, pipY, pipW * (b.hp / b.maxHp), fs * 0.7);
      ctx.fillStyle = COLORS.text;
      ctx.font = `700 ${fs * 0.6}px system-ui, sans-serif`;
      const icon = b.botType && b.botType !== 'basic' ? ` ${getBotType(b.botType).icon}` : '';
      const t = isAlive(b) ? `${b.botIndex}${icon}` : `${b.botIndex} · ${Math.max(0, Math.ceil((b.respawnAt - state.tick) / 60))}s`;
      ctx.fillText(t, px + 4, pipY + fs * 0.36);
    });
  }

  /** Generic team panels: teams alternate left/right; each boss gets a health row and squad pips. */
  private squadPanels(state: MatchState, fs: number, pal: Palette, opt: RenderOptions) {
    const ctx = this.ctx;
    const w = this.w;
    const pw = Math.min(w * 0.3, 380);
    const colY: [number, number] = [8, 8];
    state.teams.forEach((team, ti) => {
      const side = ti % 2;
      const x = side === 0 ? 10 : w - pw - 10;
      const y = colY[side];
      const color = teamColor(pal, team);
      const bosses = state.fighters.filter((f) => f.isBoss && f.team === team);
      const big = bosses.length > 4;
      const perRow = 8;
      const rowH = big ? fs * 1.05 : fs * 1.55;
      const ph = fs * 1.6 + (big ? Math.ceil(bosses.length / perRow) : bosses.length) * rowH + fs * 0.3;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      roundRect(ctx, x, y, pw, ph, 8);
      ctx.fill();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${fs * 0.95}px system-ui, sans-serif`;
      ctx.fillStyle = color;
      ctx.fillText(`${TEAM_SHAPE[team]} ${teamLabel(state, team, this.names)}`, x + 10, y + fs * 0.85);
      ctx.textAlign = 'right';
      ctx.font = `900 ${fs * 1.05}px system-ui, sans-serif`;
      ctx.fillText(String(Math.floor(state.score[team])), x + pw - 10, y + fs * 0.85);
      if (big) {
        // Large teams: one small cell per player, filled by health.
        ctx.textAlign = 'left';
        ctx.font = `700 ${fs * 0.7}px system-ui, sans-serif`;
        ctx.fillStyle = COLORS.text;
        ctx.fillText(`${bosses.filter((b) => isAlive(b)).length}/${bosses.length} standing`, x + pw * 0.42, y + fs * 0.85);
        const cw = (pw - 20 - (perRow - 1) * 4) / perRow;
        bosses.forEach((b, i) => {
          const cx = x + 10 + (i % perRow) * (cw + 4);
          const cy = y + fs * 1.6 + Math.floor(i / perRow) * rowH;
          ctx.fillStyle = '#1f2937';
          ctx.fillRect(cx, cy, cw, fs * 0.75);
          ctx.fillStyle = color;
          if (isAlive(b)) ctx.fillRect(cx, cy, cw * (b.hp / b.maxHp), fs * 0.75);
          if (b.playerIndex === opt.you) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.strokeRect(cx, cy, cw, fs * 0.75); }
          ctx.fillStyle = isAlive(b) ? COLORS.text : '#9ca3af';
          ctx.font = `700 ${fs * 0.5}px system-ui, sans-serif`;
          ctx.fillText(isAlive(b) ? playerLabel(state, b.playerIndex, this.names) : '✕', cx + 3, cy + fs * 0.4, cw - 6);
        });
      } else bosses.forEach((b, i) => {
        const ry = y + fs * 1.6 + i * rowH;
        const barX = x + 10;
        const barW = pw - 20;
        ctx.textAlign = 'left';
        ctx.font = `700 ${fs * 0.62}px system-ui, sans-serif`;
        ctx.fillStyle = COLORS.muted;
        const bots = state.fighters.filter((f) => f.owner === b.playerIndex && !f.isBoss);
        const up = bots.filter((f) => isAlive(f)).length;
        const name = playerLabel(state, b.playerIndex, this.names);
        ctx.fillText(`${name}${typeTag(b)}${bots.length ? ` · squad ${up}/${bots.length}` : ''} · ${b.stats.kos} KO`, barX, ry + fs * 0.3);
        ctx.fillStyle = '#1f2937';
        ctx.fillRect(barX, ry + fs * 0.65, barW, fs * 0.55);
        ctx.fillStyle = isAlive(b) ? color : '#4b5563';
        ctx.fillRect(barX, ry + fs * 0.65, barW * (b.hp / b.maxHp), fs * 0.55);
        if (!isAlive(b)) {
          ctx.fillStyle = COLORS.text;
          ctx.font = `700 ${fs * 0.5}px system-ui, sans-serif`;
          ctx.fillText(downText(state, b), barX + 4, ry + fs * 0.93);
        }
      });
      colY[side] += ph + 6;
    });
  }

  /** Objective scoreboard under the timer for non-siege modes. */
  private scoreBoard(state: MatchState, cx: number, y: number, fs: number, pal: Palette) {
    const ctx = this.ctx;
    const rules = state.config.rules;
    const zones = this.level.zones ?? [];
    let line2 = '';
    if (rules.objective === 'TRAINING') line2 = '';
    else if (rules.scoreLimit > 0) line2 = `FIRST TO ${rules.scoreLimit}`;
    else line2 = 'MOST POINTS WINS';
    if (state.rounds) line2 = `ROUND ${state.rounds.n} · FIRST TO ${rules.scoreLimit} · ${state.rounds.phase === 'BUY' ? (rules.arms === 'RANDOM' ? 'GET READY' : 'BUY TIME') : state.rounds.phase === 'LIVE' ? 'FIGHT' : 'ROUND OVER'}`;
    if (rules.objective === 'CTF') line2 = `CAPTURE ${rules.scoreLimit}`;
    const items = state.teams.map((t) => ({ text: `${TEAM_SHAPE[t]} ${Math.floor(state.score[t])}`, color: teamColor(pal, t) }));
    if (rules.objective === 'TRAINING') {
      const t = state.config.players.find((p) => p.controller === 'HUMAN')?.team ?? state.teams[0];
      items.splice(0, items.length, { text: `KOs ${state.score[t]}`, color: COLORS.text });
    }
    ctx.font = `900 ${fs * 1.05}px system-ui, sans-serif`;
    const gap = fs * 1.2;
    const widths = items.map((it) => ctx.measureText(it.text).width);
    const total = widths.reduce((a, b) => a + b, 0) + gap * (items.length - 1);
    const bw = Math.max(total + fs * 1.6, fs * (state.rounds ? 16 : 9));
    const extraRow = rules.objective === 'CTF' || (rules.objective === 'TERRITORY' && zones.length > 0);
    const bh = fs * (line2 ? 2.2 : 1.5) + (extraRow ? fs * 1.1 : 0);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(ctx, cx - bw / 2, y, bw, bh, 6);
    ctx.fill();
    ctx.textBaseline = 'middle';
    let x = cx - total / 2;
    items.forEach((it, i) => {
      ctx.textAlign = 'left';
      ctx.fillStyle = it.color;
      ctx.fillText(it.text, x, y + fs * 0.75);
      x += widths[i] + gap;
    });
    if (line2) {
      ctx.textAlign = 'center';
      ctx.font = `700 ${fs * 0.6}px system-ui, sans-serif`;
      ctx.fillStyle = COLORS.muted;
      ctx.fillText(line2, cx, y + fs * 1.65);
    }
    if (!extraRow) return;
    const ry = y + fs * (line2 ? 2.2 : 1.5) + fs * 0.35;
    ctx.font = `800 ${fs * 0.62}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    if (rules.objective === 'CTF') {
      const parts = state.ctf.map((fl) => ({
        text: `${TEAM_SHAPE[fl.team]} ${fl.carrier >= 0 ? 'TAKEN' : fl.atHome ? 'HOME' : 'DROPPED'}`,
        color: teamColor(pal, fl.team),
      }));
      parts.forEach((p, i) => {
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, cx + (i - (parts.length - 1) / 2) * fs * 6, ry);
      });
    } else {
      zones.forEach((z, i) => {
        const st = state.zones[i];
        ctx.fillStyle = st?.contested ? '#ff5577' : st?.owner ? teamColor(pal, st.owner) : COLORS.muted;
        ctx.fillText(`${z.id}${st?.contested ? '!' : ''}`, cx + (i - (zones.length - 1) / 2) * fs * 2.4, ry);
      });
    }
  }

  /** Coins, the chosen tool and what is active; above it the open shop. */
  private toolBar(state: MatchState, player: number, side: 0 | 1, fs: number, opt: RenderOptions) {
    const L = opt.controlHints ? opt.controlHints[player] : null;
    const w = state.wallets[player];
    if (L && state.rounds) { this.roundBar(state, player, side, fs, opt); return; }
    if (!L || !w || !shopOpen(state)) return;
    const ctx = this.ctx;
    const x = side === 0 ? 12 : this.w - 12;
    const y = this.h - fs * (opt.showHints ? 4.5 : 3.4);
    if (inPrep(state) && state.phase === 'PLAYING') this.prepBar(state, player, side, fs, y, L);
    const t = TOOLS[w.pick];
    const has = w.bag[w.pick] > 0 && !t.instant && !inPrep(state);
    const others = TOOLS.filter((o, i) => i !== w.pick && !o.instant && w.bag[i] > 0).length;
    const secs = (until: number, icon: string) => (until > state.tick ? ` ${icon}${Math.ceil((until - state.tick) / 60)}s` : '');
    const text = `🪙 ${w.coins} · [${L.shop}] shop${inPrep(state) ? '' : ' · '}${has ? `[${L.useTool}] ${t.icon} ${t.name} ×${w.bag[w.pick]}${others ? ` · [${L.nextTool}] next tool` : ''}` : inPrep(state) ? '' : 'bag empty'}`
      + secs(w.hasteUntil, '🥤') + secs(w.glovesUntil, '🥊') + secs(w.ammoUntil, '🔋') + (w.armor > 0 ? ` · 🦺 ${Math.ceil(w.armor)}` : '') + (w.shield > 0 ? ` · 🛡️ ${Math.ceil(w.shield)}` : '');
    ctx.textAlign = side === 0 ? 'left' : 'right';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${fs * 0.85}px system-ui, sans-serif`;
    ctx.fillStyle = '#fde68a';
    ctx.fillText(text, x, y);

    const shop = opt.panels?.[player]?.shop;
    if (!shop?.open) return;
    const items = BattleShop.items(state, player);
    const row = fs * 1.75;
    const pw = Math.min(this.w * 0.46, fs * 30);
    const ph = row * items.length + fs * 3.6;
    const px = side === 0 ? 72 : this.w - pw - 72; // beside the avatars
    const py = y - fs - ph;
    ctx.fillStyle = 'rgba(10,13,22,0.88)';
    roundRect(ctx, px, py, pw, ph, 10);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fbbf24';
    ctx.font = `900 ${fs * 1.05}px system-ui, sans-serif`;
    ctx.fillText('BATTLE SHOP', px + fs, py + fs * 1.1);
    ctx.textAlign = 'right';
    ctx.fillText(`🪙 ${w.coins}`, px + pw - fs, py + fs * 1.1);
    items.forEach((i, n) => {
      const it = TOOLS[i];
      const ry = py + fs * 2.9 + n * row;
      const can = canBuy(state, player, i);
      if (n === shop.cursor) {
        ctx.fillStyle = 'rgba(251,191,36,0.2)';
        ctx.fillRect(px + 4, ry - row / 2, pw - 8, row);
      }
      ctx.fillStyle = can === 'yes' ? COLORS.text : '#6b7280';
      ctx.textAlign = 'left';
      ctx.font = `700 ${fs * 0.85}px system-ui, sans-serif`;
      ctx.fillText(`${n < 10 ? (n + 1) % 10 : ' '}  ${it.icon} ${it.name}${w.bag[i] ? ` ×${w.bag[i]}` : ''}`, px + fs, ry);
      ctx.font = `500 ${fs * 0.68}px system-ui, sans-serif`;
      ctx.fillText(it.text, px + fs * 11, ry, pw - fs * 15);
      ctx.textAlign = 'right';
      ctx.font = `800 ${fs * 0.85}px system-ui, sans-serif`;
      ctx.fillText(can === 'full' ? 'MAX' : String(it.cost), px + pw - fs, ry);
    });
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.muted;
    ctx.font = `600 ${fs * 0.7}px system-ui, sans-serif`;
    ctx.fillText(`${L.jumpClimb.split(' / ')[0]}/${L.down.split(' / ')[0]} choose · ${L.punch} buy · ${L.shop} close. The fight goes on!`, px + fs, py + ph - fs * 0.6);
  }

  /** Round matches: money, the weapons in the pockets and the tool. */
  private roundBar(state: MatchState, player: number, side: 0 | 1, fs: number, opt: RenderOptions) {
    const ctx = this.ctx;
    const L = opt.controlHints![player]!;
    const w = state.wallets[player];
    const own = state.rounds!.own[player] ?? [];
    const held = state.fighters.find((f) => f.isBoss && f.playerIndex === player)?.weapon;
    const x = side === 0 ? 12 : this.w - 12;
    const y = this.h - fs * (opt.showHints ? 3.6 : 2.5);
    const t = TOOLS[w.pick];
    const parts = own.flatMap((id, i) => (id ? [{ text: `${i + 1} ${getWeapon(id).name}`, on: id === held }] : []));
    const text = [
      ...(state.config.rules.arms === 'RANDOM' ? [] : [{ text: `$${w.coins}`, on: true }]), ...parts, { text: '4 Fists', on: held === 'FISTS' },
      ...(w.bag[w.pick] > 0 && !t.instant ? [{ text: `[${L.useTool}] ${t.icon} ×${w.bag[w.pick]}`, on: false }] : []),
      ...(w.armor > 0 ? [{ text: `🦺 ${Math.ceil(w.armor)}`, on: false }] : []),
      ...(w.shield > 0 ? [{ text: `🛡️ ${Math.ceil(w.shield)} [${L.block}]`, on: false }] : []),
    ];
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = `800 ${fs * 0.9}px system-ui, sans-serif`;
    const gap = fs * 0.6;
    const wide = text.map((p) => ctx.measureText(p.text).width + fs);
    let px = side === 0 ? x : x - wide.reduce((a, b) => a + b + gap, -gap);
    text.forEach((p, i) => {
      ctx.fillStyle = p.on ? 'rgba(251,191,36,0.9)' : 'rgba(0,0,0,0.6)';
      roundRect(ctx, px, y - fs * 0.75, wide[i], fs * 1.5, 5);
      ctx.fill();
      ctx.fillStyle = p.on ? '#111827' : COLORS.text;
      ctx.fillText(p.text, px + fs / 2, y);
      px += wide[i] + gap;
    });
  }

  /** The buy menu of a round match. */
  private buyPanel(state: MatchState, player: number, side: 0 | 1, half: boolean, fs: number, opt: RenderOptions) {
    const L = opt.controlHints?.[player];
    const menu = opt.panels?.[player]?.menu;
    if (!L || !menu) return;
    menu.hits = [];
    if (!menu.open || !state.rounds) return;
    const ctx = this.ctx;
    const pages = BuyMenu.pages(state, player);
    const items = BuyMenu.items(state, player, menu.page);
    const pw = Math.min(this.w * (half ? 0.48 : 0.8), fs * 50);
    const row = Math.min(fs * 2, (this.h * 0.66 - fs * 5) / Math.max(pages.length, 12));
    const ph = row * Math.max(pages.length, 12) + fs * 5;
    const px = half ? (side === 0 ? 8 : this.w - pw - 8) : (this.w - pw) / 2;
    const py = Math.max(8 + fs * 7, (this.h - ph) * 0.55);
    const tabW = Math.min(pw * 0.32, fs * 12);
    const coins = state.wallets[player].coins;
    ctx.fillStyle = 'rgba(10,13,22,0.93)';
    roundRect(ctx, px, py, pw, ph, 10);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fbbf24';
    ctx.font = `900 ${fs * 1.15}px system-ui, sans-serif`;
    ctx.fillText(`BUY · ${Math.ceil(state.rounds.left / 60)}s`, px + fs, py + fs * 1.3);
    ctx.textAlign = 'right';
    ctx.fillText(`$${coins}`, px + pw - fs, py + fs * 1.3);
    const top = py + fs * 2.6;
    const over = (x: number, y: number, w: number) => !!opt.mouse && opt.mouse.x >= x && opt.mouse.x < x + w && opt.mouse.y >= y && opt.mouse.y < y + row;
    ctx.textAlign = 'left';
    pages.forEach((p, i) => {
      const y = top + i * row;
      menu.hits.push({ x: px + 4, y, w: tabW - 4, h: row, page: i, item: -1 });
      if (i === menu.page || over(px + 4, y, tabW - 4)) {
        ctx.fillStyle = i === menu.page ? 'rgba(251,191,36,0.3)' : 'rgba(255,255,255,0.1)';
        ctx.fillRect(px + 4, y, tabW - 4, row - 2);
      }
      ctx.fillStyle = COLORS.text;
      ctx.font = `700 ${fs * 0.82}px system-ui, sans-serif`;
      ctx.fillText(`${i < 10 ? (i + 1) % 10 : ' '}  ${p.icon} ${p.name}`, px + fs * 0.8, y + row / 2, tabW - fs);
    });
    const ix = px + tabW + fs * 0.5;
    const iw = pw - tabW - fs;
    const slots = Math.max(pages.length, 12);
    // More fighting methods than fit: show the part around the chosen one.
    const first = Math.max(0, Math.min(items.length - slots, menu.item - Math.floor(slots / 2)));
    items.slice(first, first + slots).forEach((it, k) => {
      const i = first + k;
      const y = top + k * row;
      menu.hits.push({ x: ix, y, w: iw, h: row, page: menu.page, item: i });
      if (i === menu.item || over(ix, y, iw)) {
        ctx.fillStyle = i === menu.item ? 'rgba(56,189,248,0.28)' : 'rgba(255,255,255,0.1)';
        ctx.fillRect(ix, y, iw, row - 2);
      }
      const can = it.state === 'yes';
      ctx.globalAlpha = can || it.state === 'own' ? 1 : 0.45;
      ctx.textAlign = 'left';
      ctx.fillStyle = COLORS.text;
      ctx.font = `700 ${fs * 0.85}px system-ui, sans-serif`;
      ctx.fillText(`${i < 10 ? (i + 1) % 10 : ' '}  ${it.weapon ? '' : `${it.icon} `}${it.name}`, ix + fs * 0.5, y + row / 2, iw * 0.42);
      if (it.weapon) {
        const def = getWeapon(it.weapon);
        const size = Math.min((iw * 0.26) / (def.length + 0.1), row * 1.9);
        // Dark metal needs a light ground.
        ctx.fillStyle = '#7b869c';
        roundRect(ctx, ix + iw * 0.44, y + 1, iw * 0.36, row - 4, 4);
        ctx.fill();
        drawWeapon(ctx, it.weapon, ix + iw * 0.52, y + row * 0.42, 0, size, 1, null);
      } else if (it.text) {
        ctx.font = `500 ${fs * 0.68}px system-ui, sans-serif`;
        ctx.fillText(it.text, ix + iw * 0.36, y + row / 2, iw * 0.46);
      }
      ctx.textAlign = 'right';
      ctx.font = `800 ${fs * 0.85}px system-ui, sans-serif`;
      ctx.fillStyle = it.state === 'own' ? '#4ade80' : can ? '#fde68a' : '#f87171';
      ctx.fillText(it.state === 'own' ? 'YOURS' : it.price ? `$${it.price}` : 'FREE', ix + iw - fs * 0.5, y + row / 2);
      ctx.globalAlpha = 1;
    });
    ctx.textAlign = 'left';
    ctx.font = `600 ${fs * 0.7}px system-ui, sans-serif`;
    const w = items[menu.item]?.weapon;
    const d = w ? getWeapon(w) : null;
    const shot = d && getMove(TRIGGER_MOVE[d.base] ?? '');
    const pellets = w && shot ? pelletsOf(w, shot) : 1;
    ctx.fillStyle = COLORS.text;
    const kos = d ? ` · KO bonus $${d.cls === 'knife' ? ROUNDS.knifeKo : ROUNDS.ko}` : '';
    ctx.fillText(d ? (d.gun ? `Damage ${Math.round(d.gun.damage)}${pellets > 1 ? ` × ${pellets}` : ''} · ${Math.round(3600 / d.gun.rate)} shots a minute · ${d.gun.mag} rounds · reload ${(d.gun.reloadTicks / 60).toFixed(1)} s${kos}` : `Damage ×${(d.melee?.damage ?? 1).toFixed(2)} · length ${d.length.toFixed(2)}${kos}`) : items[menu.item]?.text ?? '', px + fs, py + ph - fs * 1.75, pw - fs * 2);
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(`Mouse: click to buy · Keys: ${L.move} class · ${L.jumpClimb.split(' / ')[0]}/${L.down.split(' / ')[0]} choose · ${L.punch} buy${half ? '' : ' · or two number keys'} · ${L.shop} close`, px + fs, py + ph - fs * 0.75, pw - fs * 2);
  }

  /** Crosshair at the mouse, wider while the shot is less exact; before the first click a hint. */
  private crosshair(state: MatchState, opt: RenderOptions, fs: number) {
    const m = opt.mouse!;
    const ctx = this.ctx;
    const p = opt.you ?? opt.follow?.[0] ?? state.config.players.findIndex((o) => o.controller === 'HUMAN');
    const f = state.fighters.find((o) => o.isBoss && o.playerIndex === p);
    if (!f || state.phase === 'ENDED' || opt.panels?.[p]?.menu.hovers(m)) return;
    const gun = gunOf(f.weapon);
    if (!m.active) {
      if (!gun || !opt.showHints || !isAlive(f)) return;
      ctx.textAlign = 'center';
      ctx.font = `700 ${fs * 0.85}px system-ui, sans-serif`;
      ctx.fillStyle = '#fde68a';
      ctx.fillText('🖱 Click to aim and shoot with the mouse', this.w / 2, this.h - fs * 5.6);
      return;
    }
    const wide = gun ? fs * 0.45 + Math.min(1.2, Math.abs(f.vel.x) * 0.1 + (f.grounded ? 0 : 0.5) + (this.loose.get(f.id)?.recoil ?? 0) * 0.6) * fs * 0.6 : fs * 0.35;
    const empty = !!gun && f.ammo <= 0;
    for (const [color, width] of [['rgba(0,0,0,0.8)', 4.5], [empty ? '#f87171' : '#a7f3d0', 2]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(m.x + dx * wide, m.y + dy * wide); ctx.lineTo(m.x + dx * (wide + fs * 0.6), m.y + dy * (wide + fs * 0.6)); }
      if (empty) { ctx.moveTo(m.x + fs * 1.5, m.y); ctx.arc(m.x, m.y, fs * 1.5, 0, Math.PI * 2 * (1 - Math.max(0, Math.min(1, (f.reloadAt - state.tick) / gun!.reloadTicks)))); }
      ctx.stroke();
    }
    ctx.fillStyle = empty ? '#f87171' : '#a7f3d0';
    ctx.fillRect(m.x - 1, m.y - 1, 2, 2);
  }

  /** The open gear panel: method, weapon, gun or bare hands. */
  private gearPanel(state: MatchState, player: number, side: 0 | 1, fs: number, opt: RenderOptions) {
    const L = opt.controlHints?.[player];
    const gear = opt.panels?.[player]?.gear;
    if (!L || !gear?.open) return;
    const ctx = this.ctx;
    const rows = gear.view(state, player);
    const row = fs * 1.9;
    const pw = Math.min(this.w * 0.44, fs * 25);
    const ph = row * rows.length + fs * 3.8;
    const px = side === 0 ? 72 : this.w - pw - 72;
    const py = Math.max(this.h * 0.19, 8 + fs * 9.5); // under the team panel: the fighters stay visible
    ctx.fillStyle = 'rgba(10,13,22,0.9)';
    roundRect(ctx, px, py, pw, ph, 10);
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#38bdf8';
    ctx.font = `900 ${fs * 1.05}px system-ui, sans-serif`;
    ctx.fillText('GEAR', px + fs, py + fs * 1.1);
    rows.forEach((r, n) => {
      const ry = py + fs * 2.9 + n * row;
      if (n === gear.cursor) {
        ctx.fillStyle = 'rgba(56,189,248,0.2)';
        ctx.fillRect(px + 4, ry - row / 2, pw - 8, row);
      }
      ctx.textAlign = 'left';
      ctx.fillStyle = r.active ? COLORS.text : COLORS.muted;
      ctx.font = `700 ${fs * 0.85}px system-ui, sans-serif`;
      ctx.fillText(`${n + 1}  ${r.name}`, px + fs, ry);
      ctx.fillText(`‹ ${r.icon} ${r.item} ›`, px + fs * 9, ry, pw - fs * 14);
      if (r.active) {
        ctx.textAlign = 'right';
        ctx.fillStyle = '#4ade80';
        ctx.fillText('IN USE', px + pw - fs, ry);
      }
    });
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.muted;
    ctx.font = `600 ${fs * 0.7}px system-ui, sans-serif`;
    ctx.fillText(`${L.jumpClimb.split(' / ')[0]}/${L.down.split(' / ')[0]} choose · ${L.punch} next · ${L.kick} previous · ${L.gear} close. The fight goes on!`, px + fs, py + ph - fs * 0.7, pw - fs * 2);
  }

  /** Trap time: the trap shelf of a defender, or how to fly the drone. */
  private prepBar(state: MatchState, player: number, side: 0 | 1, fs: number, y: number, L: ReturnType<typeof controlLabels>) {
    const ctx = this.ctx;
    const attacker = state.config.players[player].team === 'ATTACKER';
    const cell = fs * 5.4;
    const pw = attacker ? fs * 21 : cell * TRAPS.length + fs;
    const ph = fs * (attacker ? 3.4 : 7);
    const px = side === 0 ? 72 : this.w - pw - 72;
    const py = y - fs * 1.2 - ph;
    ctx.fillStyle = 'rgba(10,13,22,0.85)';
    roundRect(ctx, px, py, pw, ph, 10);
    ctx.fill();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.flag;
    ctx.font = `900 ${fs * 0.95}px system-ui, sans-serif`;
    if (attacker) {
      const up = state.drones[player]?.up;
      ctx.fillText(up ? '🛸 YOUR DRONE' : '🛸 DRONE SHOT DOWN', px + fs * 0.8, py + fs * 1.05);
      ctx.fillStyle = COLORS.text;
      ctx.font = `600 ${fs * 0.75}px system-ui, sans-serif`;
      ctx.fillText(up ? `${L.move} / ${L.jumpClimb} / ${L.down} fly. Traps you light up stay visible.` : 'The attack starts when the time is up.', px + fs * 0.8, py + fs * 2.35, pw - fs * 1.6);
      return;
    }
    const points = state.prep.points[player];
    const pick = state.prep.pick[player];
    ctx.fillText(`SET YOUR TRAPS · ${points} point${points === 1 ? '' : 's'} left`, px + fs * 0.8, py + fs * 1.05);
    TRAPS.forEach((t, i) => {
      const cx = px + fs / 2 + cell * i;
      const can = points >= t.cost;
      ctx.fillStyle = i === pick ? 'rgba(251,191,36,0.3)' : 'rgba(255,255,255,0.06)';
      roundRect(ctx, cx + 2, py + fs * 1.9, cell - 4, fs * 3, 6);
      ctx.fill();
      if (i === pick) { ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2; ctx.stroke(); }
      ctx.globalAlpha = can ? 1 : 0.4;
      ctx.textAlign = 'center';
      ctx.fillStyle = COLORS.text;
      ctx.font = `${fs * 1.3}px system-ui, sans-serif`;
      ctx.fillText(`${t.icon}`, cx + cell / 2 - fs * 0.6, py + fs * 2.95);
      ctx.font = `800 ${fs * 0.85}px system-ui, sans-serif`;
      ctx.fillText(String(t.cost), cx + cell / 2 + fs * 1, py + fs * 2.95);
      ctx.font = `600 ${fs * 0.62}px system-ui, sans-serif`;
      ctx.fillText(t.name, cx + cell / 2, py + fs * 4.3, cell - 8);
      ctx.globalAlpha = 1;
    });
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.muted;
    ctx.font = `600 ${fs * 0.7}px system-ui, sans-serif`;
    ctx.fillText(TRAPS[pick].text, px + fs * 0.8, py + fs * 5.45, pw - fs * 1.6);
    ctx.fillStyle = '#fde68a';
    ctx.fillText(`[${L.nextTool}] next trap · [${L.useTool}] set it here, or take one back · doors are open to you`, px + fs * 0.8, py + fs * 6.35, pw - fs * 1.6);
  }

  /** Six skills with their keys; grey = not enough stamina or energy. `low` = the crouching book of a mage. */
  private skillBar(f: Fighter, set: Book, side: 0 | 1, fs: number, L: ReturnType<typeof controlLabels>, up: number, low?: boolean) {
    const ctx = this.ctx;
    const key = { P: L.punch, K: L.kick, L: L.block, W: L.weapon, H: L.heavy, S: L.special };
    const w = Math.min(fs * 7.2, (this.w * 0.48 - 24) / SKILL_KEYS.length);
    const h = fs * 2.3;
    const x0 = side === 0 ? 12 : this.w - 12 - w * SKILL_KEYS.length;
    const y = this.h - fs * up - h;
    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    SKILL_KEYS.forEach((k, i) => {
      const m = set[k];
      const x = x0 + i * w;
      const ready = canSkill(f, m);
      ctx.globalAlpha = (ready ? 1 : 0.5) * (low === undefined || low === f.crouching ? 1 : 0.62);
      ctx.fillStyle = f.moveId === m.id ? 'rgba(251,191,36,0.55)' : 'rgba(10,13,22,0.82)';
      roundRect(ctx, x + 2, y, w - 4, h, 6);
      ctx.fill();
      const own = magicColors(m.id);
      if (own) { ctx.fillStyle = own[1]; ctx.fillRect(x + 6, y + 1, w - 12, 2.5); }
      const need = m.cost?.energy ?? 0;
      if (need) {
        ctx.fillStyle = ready ? '#fbbf24' : '#a16207';
        ctx.fillRect(x + 6, y + h - 4, (w - 12) * Math.min(1, f.energy / need), 2.5);
      }
      ctx.fillStyle = ready ? '#fde68a' : '#9ca3af';
      ctx.font = `900 ${fs * 0.9}px system-ui, sans-serif`;
      ctx.fillText(low ? `${L.down} + ${key[k]}` : key[k], x + w / 2, y + h * 0.32, w - 8);
      ctx.fillStyle = COLORS.text;
      ctx.font = `600 ${fs * 0.66}px system-ui, sans-serif`;
      ctx.fillText(m.name, x + w / 2, y + h * 0.7, w - 8);
    });
    ctx.restore();
  }

  private playerFooter(state: MatchState, player: number, side: 0 | 1, fs: number, opt: RenderOptions) {
    const ctx = this.ctx;
    const boss = state.fighters.find((f) => f.isBoss && f.playerIndex === player);
    if (!boss) return;
    const ctrl = state.config.players[player]?.controller ?? 'CPU';
    const color = teamColor(opt.palette, boss.team);
    // Online: only the local player's hints are given (null = don't show).
    const L = opt.controlHints ? opt.controlHints[player] : (side === 0 ? CONTROL_LABELS.p1 : CONTROL_LABELS.p2);
    const hasSquad = state.fighters.some((f) => f.owner === player && !f.isBoss);
    const cmd = state.squads[player]?.command ?? 'FOLLOW';
    const held = getWeapon(boss.weapon);
    const weapon = held.name.toUpperCase() + (held.gun ? ` ${boss.ammo > 0 ? `${boss.ammo}/${held.gun.mag}` : 'RELOADING'}` : '');
    const who = playerLabel(state, player, this.names);
    const squadText = hasSquad ? ` · squad ${cmd}` : '';
    const r = state.reserves[player];
    const wait = r ? Math.ceil((r.readyTick - state.tick) / 60) : 0;
    const call = (!hasSquad && !canReinforce(state, player)) || !L || ctrl === 'CPU' || !r ? ''
      : r.left > 0 ? `[${L.addBot}] add ${getBotType(r.pick).icon} ${getBotType(r.pick).name}${wait > 0 ? ` in ${wait}s` : ''} (${r.left} left) · [${L.nextBot}] change type` : 'No reinforcements left';
    const main = ctrl === 'CPU'
      ? `CPU · ${teamLabel(state, boss.team, this.names)}${squadText} · ${weapon}`
      : `${who}${squadText}${hasSquad && L ? ` [${L.command}]` : ''}${boss.style && boss.style !== 'street' ? ` · ${getStyle(boss.style).name.toUpperCase()}` : ''} · ${weapon}${L ? ` ${state.story ? '' : ` · [${L.gear}] ${state.rounds ? 'next weapon' : 'change gear'}`}` : ''}`;
    const blade = bookOf(state.config.rules, boss);
    const magic = castsSpells(state.config.rules, boss);
    const own = signatureOf(boss.character);
    if (blade && L && ctrl === 'HUMAN') {
      const up = (opt.showHints ? 3.6 : 2.6) + (call ? 1.2 : 0);
      this.skillBar(boss, blade, side, fs, L, up, magic ? false : undefined);
      if (magic) this.skillBar(boss, SPELLS[1], side, fs, L, up + 2.5, true);
    }
    const hint = !L ? '' : magic ? `${L.move} move · ${L.jumpClimb} jump · hold ${L.down} for the second row of spells · hold ${L.block} block, tap it for the spell · ${L.dodge} ${evadeOf(boss.character).name.toLowerCase()}` : blade ? `${L.move} move · ${L.jumpClimb} jump · ${L.down} crouch · hold ${L.block} block, tap it for the skill · ${L.dodge} dodge · after a hit press another skill at once` : `${L.move} move · ${L.jumpClimb} jump · ${L.down} crouch · ${L.punch} punch · ${L.kick} kick · ${L.heavy} heavy · ${L.weapon} ${boss.weapon === 'FISTS' ? 'elbow' : held.gun ? 'shoot' : 'weapon'} · ${L.special} special${own && !state.config.rules.blades ? ` · ${L.down}+${L.special} ${own.name}` : ''} · ${L.kick}+${L.heavy} 360 kick · ${L.punch}+${L.kick} flip over · hold ${L.block} block · tap ${L.block} or ${L.dodge} ${evadeOf(boss.character).name.toLowerCase()}${state.parts.length ? ` · ${L.grab} grab object` : ''}`;
    const x = side === 0 ? 12 : this.w - 12;
    ctx.textAlign = side === 0 ? 'left' : 'right';
    ctx.font = `800 ${fs * 0.85}px system-ui, sans-serif`;
    ctx.fillStyle = color;
    const showHint = opt.showHints && ctrl === 'HUMAN' && !!hint;
    ctx.fillText(main, x, this.h - fs * (showHint ? 2.0 : 1.0));
    if (call) {
      ctx.fillStyle = r.left > 0 && wait <= 0 ? COLORS.flag : COLORS.muted;
      ctx.font = `700 ${fs * 0.8}px system-ui, sans-serif`;
      ctx.fillText(call, x, this.h - fs * (showHint ? 3.2 : 2.2));
    }
    if (showHint) {
      ctx.font = `500 ${fs * 0.68}px system-ui, sans-serif`;
      ctx.fillStyle = COLORS.muted;
      ctx.fillText(hint, x, this.h - fs * 0.85);
    }
  }
}

const downText = (state: MatchState, f: Fighter) => (state.rounds ? 'OUT' : `KO — respawn ${Math.max(0, Math.ceil((f.respawnAt - state.tick) / 60))}`);

/** World joints from rig joints. */
function mapAll(j: Joints, fn: (p: Vec) => Vec): Joints {
  const out = { weaponAngle: j.weaponAngle } as Joints;
  for (const k of Object.keys(j) as (keyof Joints)[]) if (k !== 'weaponAngle') out[k] = fn(j[k]);
  return out;
}

/** Moves that strike with a leg. */
function kicks(m: MoveDef | null): boolean {
  return !!m && (m.category === 'kick' || m.clip.includes('kick') || KICK_MOVES.has(m.id));
}

function moodOf(f: Fighter, weak: boolean, cheering: boolean): Mood {
  switch (f.action) {
    case 'DEAD': return 'ko';
    case 'KNOCKDOWN': case 'GUARDBREAK': case 'GETUP': return 'dizzy';
    case 'HITSTUN': return 'hurt';
    case 'ATTACK': case 'BLOCK': case 'BLOCKSTUN': return 'angry';
    default: return cheering ? 'happy' : weak ? 'hurt' : 'calm';
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function mixColor(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => Math.round(((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}
