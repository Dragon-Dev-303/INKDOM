import { Captions } from './audio/captions';
import { Sfx } from './audio/sfx';
import type { ResolvedCosmetics } from './config/shop';
import { controlLabels, GLOBAL_KEYS, type Bindings, type SchemeId } from './config/controls';
import { DT } from './config/tuning';
import { loadBindings } from './controlsStore';
import { EmoteBoard } from './presentation/EmoteBoard';
import { MatchPresenter } from './presentation/MatchPresenter';
import type { EmoteId } from './config/emotes';
import { KeyboardInput } from './core/input';
import { MouseInput } from './core/mouse';
import { PlayerPanels } from './core/playerInput';
import { newSeed } from './core/rng';
import { getLevel } from './level/maps';
import { Fx } from './render/fx';
import { PALETTES, Renderer } from './render/renderer';
import type { Settings } from './settings';
import {
  computeResults, createMatch, debugKillBots, debugSetCapture, debugSetTimer, forfeitMatch, isMatchOverForUi, stepMatch,
  type MatchResults,
} from './sim/match';
import { EMPTY_INPUT } from './sim/types';
import type { GameEvent, InputFrame, MatchConfig, MatchState } from './sim/types';
import { MatchLogger, type MatchLogPayload } from './telemetry/matchLog';

export interface ControllerCallbacks {
  onPauseChange: (paused: boolean) => void;
  /** `log` is null for modes the anonymous playtest log does not cover. */
  onMatchOver: (results: MatchResults, log: MatchLogPayload | null) => void;
  onMuteToggle: () => void;
  /** After every simulation step (guided lessons). */
  onTick?: (state: MatchState, events: readonly GameEvent[], inputs: readonly InputFrame[]) => void;
}

const MAX_STEPS_PER_FRAME = 5;

/**
 * Owns the canvas, the fixed-timestep loop (plan §5.6.1), input, audio, FX and logging.
 * React only mounts it and reacts to pause / match-over callbacks.
 */
export class GameController {
  private renderer: Renderer;
  private input = new KeyboardInput();
  private fx = new Fx();
  readonly emotes = new EmoteBoard();
  /** Player slots on this keyboard: the camera keeps them in view. */
  private humans: number[] = [];
  private state!: MatchState;
  private logger!: MatchLogger;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private paused = false;
  private finished = false;
  private debug: boolean;
  private slowMo = false;
  private stepOnce = false;
  private presenter: MatchPresenter;
  /** Bindings per player slot (null = CPU slot). */
  private bindings: (Bindings | null)[] = [];
  private panels: (PlayerPanels | null)[] = [];
  private mouse = new MouseInput();
  private captions = new Captions();
  private hints: (ReturnType<typeof controlLabels> | null)[] = [];
  private fpsSmooth = 60;
  private stepMs = 0;
  private resizeObs: ResizeObserver | null = null;
  private cosmetics: readonly (ResolvedCosmetics | null)[] = [];

  constructor(
    private canvas: HTMLCanvasElement,
    private config: MatchConfig,
    private settings: Settings,
    private sfx: Sfx,
    private sessionId: string,
    private cb: ControllerCallbacks,
    debugAllowed: boolean,
  ) {
    this.renderer = new Renderer(canvas, getLevel(config.map));
    this.presenter = new MatchPresenter(this.fx, sfx);
    this.debug = false;
    this.debugAllowed = debugAllowed;
    this.applySettings(settings);
    this.newMatch(config);
  }

  private debugAllowed: boolean;

  /** Render-only cosmetic loadouts, indexed by player (0 = P1, 1 = P2). */
  setCosmetics(c: readonly (ResolvedCosmetics | null)[]): void {
    this.cosmetics = c;
  }

  start(): void {
    this.sfx.onPlay = (name) => this.captions.note(name, performance.now());
    this.input.attach(window);
    this.mouse.attach(this.canvas);
    this.input.onGlobalKey = (code) => this.onGlobalKey(code);
    this.resizeObs = new ResizeObserver(() => this.renderer.resize());
    this.resizeObs.observe(this.canvas);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('blur', this.onBlur);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.input.detach();
    this.mouse.detach();
    this.sfx.onPlay = null;
    this.resizeObs?.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('blur', this.onBlur);
  }

  applySettings(s: Settings): void {
    this.settings = s;
    this.fx.shakeEnabled = s.screenShake;
    this.fx.calm = s.reducedFlashes;
    this.sfx.setVolumes(s.masterVolume, s.sfxVolume, s.muted);
    if (!s.mouseAim) this.mouse.active = false;
  }

  /**
   * Control schemes: one human uses the one-keyboard 'solo' layout (J K U I O L); two humans
   * share the keyboard with the local P1/P2 layouts (in slot order). Remapped keys come from Settings.
   */
  private loadControls(config: MatchConfig): void {
    const humans = config.players.map((p, i) => (p.controller === 'HUMAN' ? i : -1)).filter((i) => i >= 0);
    const schemes: SchemeId[] = humans.length <= 1 ? ['solo'] : ['localP1', 'localP2'];
    this.humans = humans.slice(0, 2);
    this.bindings = config.players.map(() => null);
    humans.slice(0, 2).forEach((slot, n) => { this.bindings[slot] = loadBindings(schemes[n]); });
    this.hints = this.bindings.map((b) => (b ? controlLabels(b) : null));
    this.panels = this.bindings.map((b) => (b ? new PlayerPanels() : null));
    this.input.setExtraBindings(this.bindings.filter((b): b is Bindings => !!b));
  }

  newMatch(config: MatchConfig): void {
    if (config.map !== this.config.map) this.renderer = new Renderer(this.canvas, getLevel(config.map));
    this.config = config;
    this.loadControls(config);
    this.state = createMatch(config, newSeed());
    this.logger = new MatchLogger(this.sessionId, this.state);
    this.finished = false;
    this.acc = 0;
    this.presenter.reset();
    this.fx.clear();
    this.emotes.clear();
    this.input.clear();
    this.mouse.clear();
    this.mouse.active = false;
  }

  restart(): void {
    this.newMatch(this.config);
    this.setPaused(false);
  }

  setPaused(p: boolean): void {
    if (this.paused === p) return;
    this.paused = p;
    this.input.clear();
    this.mouse.clear();
    this.last = performance.now();
    this.cb.onPauseChange(p);
  }

  isPaused(): boolean {
    return this.paused;
  }

  /** End the match now (training sessions, or "end match" from the pause menu); results follow. */
  endSession(): void {
    const events: GameEvent[] = [];
    forfeitMatch(this.state, null, events);
    this.presenter.handle(this.state, events, PALETTES[this.settings.colorScheme]);
    this.setPaused(false);
  }

  private onVisibility = () => {
    if (document.hidden && !this.finished) this.setPaused(true);
  };

  private onBlur = () => {
    if (!this.finished) this.setPaused(true);
  };

  private onGlobalKey(code: string) {
    const is = (list: readonly string[]) => list.includes(code);
    if (is(GLOBAL_KEYS.pause) && !this.finished) { this.setPaused(!this.paused); return; }
    if (is(GLOBAL_KEYS.mute)) { this.cb.onMuteToggle(); return; }
    if (!this.debugAllowed) return;
    const events: GameEvent[] = [];
    if (is(GLOBAL_KEYS.debug)) this.debug = !this.debug;
    else if (is(GLOBAL_KEYS.slowMo)) this.slowMo = !this.slowMo;
    else if (is(GLOBAL_KEYS.frameStep)) this.stepOnce = true;
    else if (is(GLOBAL_KEYS.killBots)) debugKillBots(this.state, 'DEFENDER', events);
    else if (is(GLOBAL_KEYS.capture90)) debugSetCapture(this.state, 0.9);
    else if (is(GLOBAL_KEYS.timer10)) debugSetTimer(this.state, 10);
    this.presenter.handle(this.state, events, PALETTES[this.settings.colorScheme]);
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const frameDt = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    if (frameDt > 0) this.fpsSmooth = this.fpsSmooth * 0.95 + (1 / frameDt) * 0.05;

    const runSim = !this.paused || this.stepOnce;
    if (runSim) {
      let scale = this.slowMo ? 0.25 : 1;
      if (this.state.phase === 'ENDED') scale *= 0.5;
      this.acc += this.stepOnce && this.paused ? DT : frameDt * scale;
      this.stepOnce = false;
      let steps = 0;
      const t0 = performance.now();
      while (this.acc >= DT && steps < MAX_STEPS_PER_FRAME) {
        this.tick();
        this.acc -= DT;
        steps++;
      }
      if (steps === MAX_STEPS_PER_FRAME) this.acc = 0;
      if (steps) this.stepMs = (performance.now() - t0) / steps;
      this.fx.update(frameDt * scale);
    }

    const nowMs = performance.now();
    this.mouse.setCursor(this.paused || this.finished || this.panels.some((p) => p?.menu.hovers(this.mouse)));
    this.renderer.render(this.state, this.paused ? 1 : Math.min(1, this.acc / DT), this.fx, {
      palette: PALETTES[this.settings.colorScheme],
      showHints: this.settings.showHints,
      debug: this.debug,
      showFps: this.settings.showFps,
      fps: this.fpsSmooth,
      stepMs: this.stepMs,
      now: nowMs,
      banners: this.presenter.banners,
      toasts: this.presenter.toasts,
      smallWindow: window.innerWidth < 1280 || window.innerHeight < 680,
      cosmetics: this.cosmetics,
      controlHints: this.hints,
      panels: this.panels,
      mouse: this.mouseOf() ?? undefined,
      follow: this.settings.closeCamera || this.state.story ? this.humans : undefined,
      emotes: this.emotes,
      calm: this.settings.reducedFlashes,
      caption: this.settings.subtitles ? this.captions.at(nowMs) : null,
      uiScale: this.settings.uiScale,
    });
    this.presenter.prune(nowMs);

    if (!this.finished && isMatchOverForUi(this.state)) {
      this.finished = true;
      const results = computeResults(this.state);
      this.cb.onMatchOver(results, this.logger.build(results));
    }
  };

  /** The mouse belongs to a player who is alone at this keyboard. */
  private mouseOf(): MouseInput | null {
    return this.settings.mouseAim && this.humans.length === 1 ? this.mouse : null;
  }

  private tick() {
    // Number keys buy directly when one player has the keyboard to themselves.
    const number = this.humans.length === 1 ? this.input.number() : 0;
    const at = this.renderer.toWorld(this.mouse.x, this.mouse.y);
    const inputs: InputFrame[] = this.bindings.map((b, p) => (b
      ? this.panels[p]!.read(this.input, b, this.state, p, number, this.mouseOf(), at)
      : EMPTY_INPUT));
    this.input.endTick();
    this.mouse.endTick();
    const events: GameEvent[] = [];
    stepMatch(this.state, inputs, events);
    const moved = (i: InputFrame | undefined) => !!i && (i.left || i.right || i.up || i.down);
    this.logger.record(this.state, events, [moved(inputs[0]), moved(inputs[1])]);
    this.presenter.handle(this.state, events, PALETTES[this.settings.colorScheme]);
    this.presenter.tickSounds(this.state);
    this.cb.onTick?.(this.state, events, inputs);
    for (const e of events) if (e.type === 'KO' && !this.state.story) this.react(e.victim, e.killer);
  }

  /** Out of play now (its avatar turns grey). */
  isDown(slot: number): boolean {
    const f = this.state.fighters.find((o) => o.isBoss && o.playerIndex === slot);
    return !!f && f.action === 'DEAD';
  }

  emote(slot: number, id: EmoteId): void {
    if (this.emotes.show(slot, id)) this.sfx.play('emote');
  }

  /** Computer bosses have feelings too: they gloat after a KO and sulk after their own. */
  private react(victim: number, killer: number): void {
    const cpu = (id: number) => { const f = this.state.fighters[id]; return f?.isBoss && this.state.config.players[f.playerIndex]?.controller === 'CPU' ? f.playerIndex : -1; };
    const any = (list: readonly EmoteId[]) => list[Math.floor(Math.random() * list.length)];
    const lost = cpu(victim);
    const won = cpu(killer);
    if (lost >= 0 && Math.random() < 0.7) this.emote(lost, any(['cry', 'angry', 'scared']));
    if (won >= 0 && Math.random() < 0.35) this.emote(won, any(['laugh', 'cool', 'thumbs']));
  }

}
