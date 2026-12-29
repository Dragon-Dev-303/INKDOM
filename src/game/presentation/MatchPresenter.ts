import { magicColors } from '../render/magicArt';
import { chapterOf, storyHero } from '../sim/story';
import { originOf, storyOf } from '../story/catalog';
import type { Sfx, SfxName } from '../audio/sfx';
import { getMove } from '../combat/moves';
import { baseOf, getWeapon } from '../config/weapons';
import { evadeOf } from '../config/evades';
import { getCharacter } from '../config/characters';
import { getStyle } from '../config/styles';
import { gearItem } from '../sim/gear';
import { getBotType } from '../config/botTypes';
import { TOOLS } from '../config/tools';
import { TRAPS } from '../config/traps';
import { TUNING } from '../config/tuning';
import type { Fx } from '../render/fx';
import { helicopter, truck } from '../sim/rides';
import { REPAIR_SWING } from '../render/rig';
import { teamColor, type Banner, type Palette, type Toast } from '../render/renderer';
import { playerLabel, TEAM_SHAPE, teamLabel } from '../sim/teams';
import { getLevel } from '../level/maps';
import type { GameEvent, MatchState, WeaponId } from '../sim/types';

/** What certain weapons sound like in a comic. */
const WORDS: Record<string, string> = {
  pan_slap: 'CLANG!', pan_bonk: 'BONK!', bat_homer: 'HOME RUN!', hammer_slam: 'CRUNCH!', gun_butt: 'THUNK!',
  judo_seoi: 'IPPON!', judo_tomoe: 'WHEEE!', judo_osoto: 'TRIP!', wrestling_suplex: 'SUPLEX!', wrestling_tackle: 'OOF!', wrestling_lariat: 'CLOTHESLINED!',
  karate_shuto: 'HAI-YA!', karate_yoko: 'KIAI!', boxing_dempsey: 'LIGHTS OUT!', thai_clinch: 'CRACK!', tkd_naeryeo: 'TIMBER!', object_throw: 'SMASH!', object_push: 'SQUASH!',
  trap_banana: 'WHOOPS!', trap_spring: 'BOING!', trap_shock: 'BZZZT!',
};
const BASE_SHOT: Partial<Record<WeaponId, string>> = { PISTOL: 'pistol_shot', SMG: 'smg_burst', SHOTGUN: 'shotgun_blast', SNIPER: 'sniper_shot', ROCKET: 'rocket_shot' };
const SHOT_SOUND: Record<string, SfxName> = {
  pistol_shot: 'gunLight', smg_burst: 'gunRapid', shotgun_blast: 'gunHeavy', sniper_shot: 'gunSniper', rocket_shot: 'rocket',
};

/**
 * Turns simulation events into sound, effects, banners and toasts. Shared by the local
 * controller (events from its own simulation) and the online controller (events from the
 * server), so both look and sound identical.
 */
export class MatchPresenter {
  banners: Banner[] = [];
  toasts: Toast[] = [];
  private lastCaptureTick = 0;
  private lastHammer = 0;
  private lastRide = -1;

  constructor(private fx: Fx, private sfx: Sfx, private names: () => readonly (string | null)[] = () => []) {}

  reset(): void {
    this.banners = [];
    this.toasts = [];
    this.lastCaptureTick = 0;
    this.lastHammer = 0;
  }

  banner(text: string, color: string, ms: number, sub?: string): void {
    const now = performance.now();
    this.banners = [{ text, sub, color, start: now, until: now + ms }];
  }

  toast(text: string, color: string): void {
    const now = performance.now();
    this.toasts = [...this.toasts.slice(-2), { text, color, until: now + 1800 }];
  }

  /** Drop expired banners/toasts (call once per rendered frame). */
  prune(nowMs: number): void {
    this.banners = this.banners.filter((b) => b.until > nowMs);
    this.toasts = this.toasts.filter((t) => t.until > nowMs);
  }

  /** Capture ticking sound; call once per simulation tick (or snapshot). */
  tickSounds(state: MatchState): void {
    if (state.capture.state === 'CAPTURING' && state.tick - this.lastCaptureTick >= 30) {
      this.lastCaptureTick = state.tick;
      this.sfx.play('captureTick', state.capture.progress);
    }
    if (state.tick !== this.lastRide && state.tick % 7 === 0) {
      this.lastRide = state.tick;
      if (helicopter(state)) this.sfx.play('chopper');
      if (truck(state)?.moving) this.sfx.play('engine');
    }
    // Hammer blows land in time with the repair pose (rig.ts).
    const blow = Math.floor((state.tick + REPAIR_SWING * 0.15) / REPAIR_SWING);
    if (blow === this.lastHammer) return;
    this.lastHammer = blow;
    const busy = state.fighters.filter((f) => f.repairing);
    for (const f of busy) this.fx.hammer(f.pos.x + f.facing * 0.75, f.pos.y + 1.25);
    if (busy.length) this.sfx.play('hammer');
  }

  private playerLabel(state: MatchState, player: number): string {
    return playerLabel(state, player, this.names());
  }

  private fighterName(state: MatchState, id: number): string {
    const f = state.fighters[id];
    if (!f) return '?';
    if (f.isBoss) return this.playerLabel(state, f.playerIndex);
    return `${this.playerLabel(state, f.owner)}'s bot`;
  }

  private chapter(state: MatchState): void {
    const c = chapterOf(state);
    const now = getCharacter(c?.becomes);
    if (now) {
      const { pos } = storyHero(state);
      this.banner(`YOU ARE THE ${now.name.toUpperCase()} NOW!`, now.color, 4200, `${now.badge.icon} ${now.badge.name}: ${now.badge.text}`);
      this.fx.magic(pos.x, pos.y + 1, 2.4, ['#ffffff', now.color]);
      this.sfx.play('captured');
      return;
    }
    if (c) this.banner(c.title, '#F4D35E', 3200, c.sub);
    this.sfx.play('horn');
  }

  handle(state: MatchState, events: readonly GameEvent[], pal: Palette): void {
    this.fx.maxMarkers = state.config.players.length > 8 ? 9 : 28;
    for (const e of events) {
      switch (e.type) {
        case 'COUNTDOWN': this.banner(String(e.value), '#F3F4F6', 900); this.sfx.play('countdown'); break;
        case 'MATCH_START':
          if (state.prep.left > 0) { this.banner('TRAP TIME', '#F4D35E', 1500, `${Math.ceil(state.prep.left / 60)} seconds to get ready`); this.sfx.play('horn'); break; }
          if (state.story) { this.chapter(state); break; }
          if (state.rounds) { this.banner('ROUND 1', '#F3F4F6', 1400, state.config.rules.arms === 'RANDOM' ? 'Random weapons for everybody' : 'Buy your weapons'); this.sfx.play('countdown'); break; }
          this.banner('FIGHT!', '#F4D35E', 900); this.sfx.play('horn'); break;
        case 'ATTACK_START': {
          const m = getMove(e.attack);
          const who = state.fighters[e.fighter];
          if (who && (e.attack === 'mg_blink' || e.attack === 'sig_mate' || e.attack === 'sig_shadow')) this.fx.smoke(who.pos.x, who.pos.y, magicColors(e.attack)!);
          if (magicColors(e.attack)) { this.sfx.play(/frost|ice/.test(e.attack) ? 'ice' : 'magic'); break; }
          if (m?.shot) break; // the shot itself makes the noise
          const heavy = !!m && (m.category === 'weapon' || m.category === 'heavy' || m.category === 'special' || m.hit.damage >= 11);
          this.sfx.play(e.attack.startsWith('volt') ? 'zap' : heavy ? 'swingHeavy' : 'swingLight');
          break;
        }
        case 'DODGE': {
          const f = state.fighters[e.fighter];
          const { style } = evadeOf(f?.character);
          if (f && style === 'decoy') this.fx.smoke(f.pos.x, f.pos.y, ['#e2e8f0', '#94a3b8', '#5eead4']);
          else if (f && style === 'shadow') this.fx.smoke(f.pos.x, f.pos.y, ['#7e22ce', '#3b0764']);
          else if (f && (style === 'roll' || style === 'slide' || style === 'plow' || style === 'jet')) this.fx.dust(f.pos.x, f.pos.y);
          this.sfx.play(style === 'vanish' ? 'magic' : style === 'dome' ? 'zap' : style === 'slide' ? 'heal' : style === 'whirl' || style === 'plow' ? 'swingHeavy' : style === 'shadow' ? 'swingLight' : 'jump');
          break;
        }
        case 'HIT': {
          this.fx.hit(e.x, e.y, e.heavy || e.guardBreak, e.blocked);
          this.sfx.play(e.guardBreak ? 'guardBreak' : e.blocked ? 'block' : e.heavy ? 'hitHeavy' : 'hitLight');
          this.fx.damage(e.x, e.y + 0.55, e.damage, e.blocked);
          const how = getMove(e.attack)?.hit;
          const word = how?.word ?? WORDS[e.attack];
          const victim = state.fighters[e.victim];
          const spell = magicColors(e.attack);
          if (spell && !getMove(e.attack)?.shot?.blast) this.fx.magic(e.x, e.y, 0.7, spell);
          if (!e.blocked && how?.react) this.fx.react(e.victim, how.react);
          if (!e.blocked && e.heavy && how?.height === 'high' && victim) this.fx.teeth(e.x, victim.pos.y + 1.5 * victim.scale, Math.sign(victim.vel.x) || 1);
          // Rapid fire says its word once.
          if (!e.blocked && word && (e.combo <= 1 || !getMove(e.attack)?.shot)) { this.fx.word(e.x, e.y + 1.1, word); this.sfx.play(how?.react === 'flat' || how?.react === 'shake' || e.attack.startsWith('pan') ? 'bonk' : 'boing'); }
          else if (e.heavy && !e.blocked && !getMove(e.attack)?.shot && Math.random() < 0.6) this.fx.word(e.x, e.y + 1.1);
          if (e.counter) this.fx.text(e.x, e.y + 0.9, 'COUNTER', '#F97316');
          else if (e.guardBreak) this.fx.text(e.x, e.y + 0.9, 'GUARD BREAK', '#FDE047');
          break;
        }
        case 'SHOT': {
          const f = state.fighters[e.fighter];
          if (!f) break;
          if (e.move === 'mount_gun') { this.fx.muzzle(e.x, e.y, f.facing, e.aim, false); this.sfx.play('gunRapid'); break; }
          if (e.move === 'mg_thunder') {
            const s = state.shots.findLast((b) => b.move === e.move);
            if (s) this.fx.lightning(s.x, s.y + 7, s.y - 3);
            this.sfx.play('zap');
            break;
          }
          if (getMove(e.move)?.skill) { this.sfx.play(e.move.startsWith('volt') || e.move === 'sig_orb' ? 'zap' : e.move === 'sig_deadeye' ? 'gunSniper' : 'swingHeavy'); break; }
          if (getMove(e.move)?.prop) { this.sfx.play('swingHeavy'); break; }
          const reach = ((baseOf(f.weapon) === 'PISTOL' ? 0.62 : 0.4) + getWeapon(f.weapon).length) * f.scale;
          this.fx.muzzle(e.x + f.facing * Math.cos(e.aim) * reach, e.y + Math.sin(e.aim) * reach, f.facing, e.aim, !/^(pistol|smg)/.test(e.move));
          this.sfx.play((getWeapon(f.weapon).cls === 'rifle' && !f.aiming ? 'gunRapid' : undefined) ?? SHOT_SOUND[e.move] ?? SHOT_SOUND[BASE_SHOT[baseOf(f.weapon)] ?? ''] ?? 'gunLight');
          if (f.ammo === 0 && f.isBoss && !getMove(e.move)?.shot?.every) this.fx.text(f.pos.x, f.pos.y + 2.9, 'RELOADING', '#cbd5e1');
          break;
        }
        case 'MOUNT': {
          const f = state.fighters[e.fighter];
          if (!f || state.config.players[f.playerIndex]?.controller !== 'HUMAN') break;
          if (e.action === 'HOT') this.fx.text(f.pos.x, f.pos.y + 2.9, 'OVERHEATED', '#f87171');
          this.sfx.play(e.action === 'ON' ? 'command' : 'doorLocked');
          break;
        }
        case 'SHIELD':
          this.fx.hit(e.x, e.y, e.broken, true);
          this.sfx.play(e.broken ? 'guardBreak' : 'block');
          if (e.broken) { this.fx.word(e.x, e.y + 0.9, 'SHIELD BROKEN!', '#93c5fd'); this.fx.splinters(e.x, e.y, state.fighters[e.victim]?.facing ?? 1, 10); }
          break;
        case 'HEADSHOT': this.fx.word(e.x, e.y + 0.9, 'HEADSHOT!', '#f87171'); this.sfx.play('bonk'); break;
        case 'ROUND': {
          const human = state.config.players[e.player]?.controller === 'HUMAN';
          if (e.action === 'DENIED') { if (human) this.sfx.play('doorLocked'); }
          else if (e.action === 'BOUGHT') { if (human) this.sfx.play('command'); }
          else if (e.action === 'START') { this.banner(`ROUND ${e.n}`, '#F3F4F6', 1400, state.config.rules.arms === 'RANDOM' ? 'Random weapons for everybody' : 'Buy your weapons'); this.sfx.play('countdown'); }
          else if (e.action === 'LIVE') { this.banner('GO!', '#F4D35E', 900); this.sfx.play('horn'); }
          else {
            this.banner(e.winner ? `${teamLabel(state, e.winner, this.names())} WINS THE ROUND` : 'NOBODY WINS THE ROUND', e.winner ? teamColor(pal, e.winner) : '#F3F4F6', 2600);
            this.sfx.play(e.winner ? 'captured' : 'held');
          }
          break;
        }
        case 'STORY':
          switch (e.action) {
            case 'CHAPTER': this.chapter(state); break;
            case 'FIGHT': this.sfx.play('contested'); break;
            case 'CLEAR': this.banner('ROAD OPEN!', '#4ade80', 1200, 'Go on ➜'); this.sfx.play('doorUnlock'); break;
            case 'BOSS': this.banner(storyOf(state.config.map)?.boss.name ?? 'BOSS', '#ef4444', 2600, 'The big boss!'); this.sfx.play('horn'); break;
            case 'PHASE': this.banner('HE IS ANGRY NOW!', '#fb923c', 1800, `New weapon: ${getWeapon(storyHero(state).weapon).name}`); this.fx.explosion(e.x, e.y + 1.5, 1.6); this.sfx.play('explosion'); break;
            case 'LEARN': this.fx.word(e.x, e.y + 2.6, 'LEARNED!', '#4ade80'); this.sfx.play('heal'); break;
            case 'SPLAT': this.fx.word(e.x, e.y + 1.6, 'SPLAT!', '#a3e635'); this.sfx.play('bonk'); break;
          }
          break;
        case 'IMPACT': this.fx.impact(e.x, e.y); break;
        case 'EXPLODE': {
          const c = magicColors(e.move);
          if (c) this.fx.magic(e.x, e.y, e.r, c);
          if (!c || e.move === 'mg_meteor') this.fx.explosion(e.x, e.y, e.r);
          this.sfx.play(e.move === 'sig_orb' ? 'zap' : 'explosion');
          break;
        }
        case 'HEAL': {
          const f = state.fighters[e.fighter];
          if (f) this.fx.text(f.pos.x, f.pos.y + 2.5, `+${e.by}`, '#4ade80');
          this.sfx.play('heal');
          break;
        }
        case 'KO': {
          const f = state.fighters[e.victim];
          this.fx.ko(e.x, e.y);
          const pit = getLevel(state.config.map).pit;
          if (pit && e.x > pit.x0 && e.y < pit.y1) this.fx.word(e.x - 1, e.y + 3, 'SPLAT!', '#fb923c');
          if (f) this.fx.drop(f.weapon, e.x, e.y + 1.2, f.vel.x);
          this.sfx.play('ko');
          break;
        }
        case 'RESPAWN': {
          const f = state.fighters[e.fighter];
          this.fx.puff(f.pos.x, f.pos.y);
          if (f.isBoss) this.sfx.play('respawn');
          break;
        }
        case 'JUMP': { const f = state.fighters[e.fighter]; if (f) this.fx.dust(f.pos.x, f.pos.y); }
          if (state.fighters[e.fighter]?.isBoss) this.sfx.play('jump'); break;
        case 'COMMAND': {
          this.toast(`${this.playerLabel(state, e.player)} squad → ${e.command}`, teamColor(pal, e.team));
          this.sfx.play('command');
          break;
        }
        case 'SCORE': {
          const limit = state.config.rules.scoreLimit;
          if (limit > 0 && e.score === limit - 1 && state.config.rules.objective !== 'TERRITORY') {
            this.toast(`${TEAM_SHAPE[e.team]} ${teamLabel(state, e.team, this.names())}: MATCH POINT`, teamColor(pal, e.team));
          }
          break;
        }
        case 'FLAG': {
          const col = teamColor(pal, e.flagTeam);
          const flag = `${teamLabel(state, e.flagTeam, this.names())} flag`;
          if (e.action === 'TAKEN') { this.toast(`${this.fighterName(state, e.by)} took the ${flag}!`, col); this.sfx.play('contested'); }
          else if (e.action === 'DROPPED') this.toast(`${flag} dropped`, col);
          else if (e.action === 'RETURNED') { this.toast(`${flag} returned`, col); this.sfx.play('command'); }
          else {
            const scorer = state.fighters[e.by];
            this.banner('FLAG CAPTURED', scorer ? teamColor(pal, scorer.team) : col, 1600, this.fighterName(state, e.by));
            this.sfx.play('captured');
          }
          break;
        }
        case 'ZONE': {
          const name = (getLevel(state.config.map).zones ?? [])[e.zone]?.name ?? `Zone ${e.zone + 1}`;
          if (e.action === 'CAPTURED' && e.team) { this.toast(`${teamLabel(state, e.team, this.names())} took ${name}`, teamColor(pal, e.team)); this.sfx.play('command'); }
          else if (e.action === 'NEUTRALISED') this.toast(`${name} neutralised`, '#9CA3AF');
          else if (e.action === 'CONTESTED') this.toast(`${name} contested!`, '#ff5577');
          break;
        }
        case 'DOOR': {
          const gate = getLevel(state.config.map).gates?.[e.door];
          if (!gate) break;
          if (e.action === 'HIT') { this.fx.splinters(e.x, e.y, -gate.dir, 4); this.sfx.play('doorHit'); }
          else if (e.action === 'BLOCKED') {
            this.sfx.play('doorLocked');
            const f = state.fighters[e.by];
            if (f?.isBoss) this.fx.text(e.x, e.y + 0.9, 'LOCKED', '#cbd5e1');
          } else if (e.action === 'UNLOCKED') {
            this.banner('FLOOR CLEARED', '#F4D35E', 1400, `Break the ${gate.name}`);
            this.sfx.play('doorUnlock');
          } else {
            this.fx.splinters(e.x, e.y, gate.dir, 26);
            this.toast(`${gate.name} broken!`, teamColor(pal, 'ATTACKER'));
            this.sfx.play('doorBreak');
          }
          break;
        }
        case 'BREAK':
          this.fx.smash(e.x, e.y, e.part);
          if (e.part === 'slab') { this.fx.word(e.x, e.y + 1.4, 'CRASH!', '#fb923c'); this.sfx.play('doorBreak'); }
          this.sfx.play(e.part === 'window' ? 'glass' : 'crash'); break;
        case 'TRAP': {
          const t = TRAPS[e.kind];
          const human = state.config.players[e.player]?.controller === 'HUMAN';
          switch (e.action) {
            case 'SET': if (human) { this.fx.puff(e.x, e.y); this.sfx.play('hammer'); } break;
            case 'TAKEN': if (human) this.sfx.play('back'); break;
            case 'DENIED': if (human) { this.fx.text(e.x, e.y + 2.9, 'NOT HERE', '#cbd5e1'); this.sfx.play('doorLocked'); } break;
            case 'SPOTTED': if (human) { this.fx.text(e.x, e.y + 1.3, `${t.name}!`, '#fde047'); this.sfx.play('command'); } break;
            case 'DRONE_DOWN': this.fx.explosion(e.x, e.y, 0.7); this.fx.word(e.x, e.y + 0.8, 'BONK!'); this.sfx.play('bonk'); break;
            case 'START': this.banner('ATTACK!', '#F4D35E', 1200, 'Trap time is over'); this.sfx.play('horn'); break;
            case 'FIRED': this.sfx.play(t.id === 'banana' ? 'slip' : t.id === 'shock' ? 'zap' : 'boing'); break;
            case 'SHOT': this.sfx.play('gunRapid'); break;
            case 'HIT': this.fx.splinters(e.x, e.y + 0.8, 1, 4); this.sfx.play('doorHit'); break;
            default: this.fx.smash(e.x, e.y + 0.5, 'furniture'); this.sfx.play('crash');
          }
          break;
        }
        case 'PICKUP': this.sfx.play('boing'); break;
        case 'TOPPLE': this.fx.smash(e.x, e.y, 'furniture'); this.sfx.play('doorBreak'); break;
        case 'REPAIRED': {
          this.fx.text(e.x, e.y + 0.8, e.door >= 0 ? 'DOOR REPAIRED' : 'REPAIRED', '#4ade80');
          if (state.fighters[e.by]?.isBoss) this.sfx.play('doorUnlock');
          break;
        }
        case 'TOOL': {
          const t = TOOLS[e.tool];
          const f = state.fighters.find((x) => x.isBoss && x.playerIndex === e.player);
          const human = state.config.players[e.player]?.controller === 'HUMAN';
          if (!t || !f) break;
          if (e.action === 'DENIED') { if (human) this.sfx.play('doorLocked'); break; }
          if (e.action === 'BUY') { if (human) { this.fx.text(f.pos.x, f.pos.y + 2.9, `+ ${t.icon} ${t.name}`, '#fde68a'); this.sfx.play('command'); } break; }
          this.fx.text(f.pos.x, f.pos.y + 2.9, `${t.icon} ${t.name}`, '#4ade80');
          if (human) this.sfx.play('respawn');
          break;
        }
        case 'GEAR': {
          const f = state.fighters[e.fighter];
          const it = gearItem(e.gear);
          if (!f || !it) break;
          const def = it.weapon !== undefined ? getWeapon(it.weapon) : getStyle(it.style);
          this.fx.text(f.pos.x, f.pos.y + 2.9, `${def.icon} ${def.name}`, '#e2e8f0');
          if (state.config.players[f.playerIndex]?.controller === 'HUMAN') this.sfx.play('command');
          break;
        }
        case 'REINFORCE': {
          const f = state.fighters[e.fighter];
          if (!f) break;
          const ride = !state.doors.length ? '' : f.team === 'DEFENDER' ? ' · helicopter on its way' : ' · truck on its way';
          this.toast(`${this.playerLabel(state, e.player)} called in: ${getBotType(f.botType).name}${ride}`, teamColor(pal, f.team));
          this.sfx.play(ride && f.team === 'ATTACKER' ? 'truckHorn' : 'command');
          break;
        }
        case 'CAPTURE_STATE':
          if (e.state === 'CONTESTED') { this.toast('FLAG CONTESTED!', '#ff5577'); this.sfx.play('contested'); }
          else if (e.state === 'CAPTURING') this.toast('Attackers capturing the flag!', pal.attacker);
          break;
        case 'TIMER_WARNING':
          if (e.secondsLeft === 30) this.banner('0:30 REMAINING', '#ef4444', 1500);
          this.sfx.play('warning');
          break;
        case 'STUCK': if (e.level >= 2) this.fx.puff(e.x, e.y); break;
        case 'MATCH_END': {
          const ms = TUNING.match.endBannerSeconds * 1000 / 0.5;
          if (state.story) {
            this.banner('THE END', '#F4D35E', ms, originOf(state.config.map) ? `Now you know how to play the ${getCharacter(originOf(state.config.map))!.name}.` : 'You beat the big boss!');
            this.sfx.play('captured');
          } else if (state.config.rules.objective === 'SIEGE') {
            const atk = e.winner === 'ATTACKER';
            this.banner(atk ? 'ATTACKERS WIN' : 'DEFENDERS WIN', atk ? pal.attacker : pal.defender, ms, atk ? 'FLAG CAPTURED' : 'BUILDING HELD');
            this.sfx.play(atk ? 'captured' : 'held');
          } else if (state.config.rules.objective === 'TRAINING') {
            this.banner('SESSION OVER', '#F3F4F6', ms, 'TRAINING COMPLETE');
            this.sfx.play('held');
          } else if (!e.winner) {
            this.banner('DRAW', '#F3F4F6', ms, e.reason === 'TIMEOUT' ? 'TIME UP' : 'DEAD EVEN');
            this.sfx.play('held');
          } else {
            const label = teamLabel(state, e.winner, this.names());
            this.banner(`${label} WINS`, teamColor(pal, e.winner), ms,
              e.reason === 'SCORE' ? (state.rounds ? `${state.score[e.winner]} ROUNDS WON` : 'SCORE LIMIT REACHED') : 'TIME UP');
            this.sfx.play('captured');
          }
          break;
        }
        default: break;
      }
    }
  }
}
