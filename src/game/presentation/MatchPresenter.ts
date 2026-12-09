import type { Sfx } from '../audio/sfx';
import { getMove } from '../combat/moves';
import { TUNING } from '../config/tuning';
import type { Fx } from '../render/fx';
import { teamColor, type Banner, type Palette, type Toast } from '../render/renderer';
import { playerLabel, TEAM_SHAPE, teamLabel } from '../sim/teams';
import { getLevel } from '../level/maps';
import type { GameEvent, MatchState } from '../sim/types';

/**
 * Turns simulation events into sound, effects, banners and toasts. Shared by the local
 * controller (events from its own simulation) and the online controller (events from the
 * server), so both look and sound identical.
 */
export class MatchPresenter {
  banners: Banner[] = [];
  toasts: Toast[] = [];
  private lastCaptureTick = 0;

  constructor(private fx: Fx, private sfx: Sfx, private names: () => readonly (string | null)[] = () => []) {}

  reset(): void {
    this.banners = [];
    this.toasts = [];
    this.lastCaptureTick = 0;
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

  handle(state: MatchState, events: readonly GameEvent[], pal: Palette): void {
    for (const e of events) {
      switch (e.type) {
        case 'COUNTDOWN': this.banner(String(e.value), '#F3F4F6', 900); this.sfx.play('countdown'); break;
        case 'MATCH_START': this.banner('FIGHT!', '#F4D35E', 900); this.sfx.play('horn'); break;
        case 'ATTACK_START': {
          const m = getMove(e.attack);
          const heavy = !!m && (m.category === 'weapon' || m.category === 'heavy' || m.category === 'special' || m.hit.damage >= 11);
          this.sfx.play(heavy ? 'swingHeavy' : 'swingLight');
          break;
        }
        case 'DODGE': this.sfx.play('jump'); break;
        case 'HIT': {
          this.fx.hit(e.x, e.y, e.heavy || e.guardBreak, e.blocked);
          this.sfx.play(e.guardBreak ? 'guardBreak' : e.blocked ? 'block' : e.heavy ? 'hitHeavy' : 'hitLight');
          if (e.counter) this.fx.text(e.x, e.y + 0.9, 'COUNTER', '#F97316');
          else if (e.guardBreak) this.fx.text(e.x, e.y + 0.9, 'GUARD BREAK', '#FDE047');
          break;
        }
        case 'KO': this.fx.ko(e.x, e.y); this.sfx.play('ko'); break;
        case 'RESPAWN': {
          const f = state.fighters[e.fighter];
          this.fx.puff(f.pos.x, f.pos.y);
          if (f.isBoss) this.sfx.play('respawn');
          break;
        }
        case 'JUMP': if (state.fighters[e.fighter]?.isBoss) this.sfx.play('jump'); break;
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
          if (state.config.rules.objective === 'SIEGE') {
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
              e.reason === 'SCORE' ? 'SCORE LIMIT REACHED' : 'TIME UP');
            this.sfx.play('captured');
          }
          break;
        }
        default: break;
      }
    }
  }
}
