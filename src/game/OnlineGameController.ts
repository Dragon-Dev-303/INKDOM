import { Captions } from './audio/captions';
import { Sfx } from './audio/sfx';
import type { ResolvedCosmetics } from './config/shop';
import { controlLabels, GLOBAL_KEYS, type Bindings } from './config/controls';
import { DT } from './config/tuning';
import { loadBindings } from './controlsStore';
import { KeyboardInput } from './core/input';
import { MouseInput } from './core/mouse';
import { PlayerPanels } from './core/playerInput';
import { getLevel } from './level/maps';
import { encodeInput } from './net/codec';
import { OnlineView } from './net/onlineView';
import type { OnlineClient } from './net/OnlineClient';
import type { ServerMsg } from './net/protocol';
import { EMOTES } from './config/emotes';
import { EmoteBoard } from './presentation/EmoteBoard';
import { MatchPresenter } from './presentation/MatchPresenter';
import { Fx } from './render/fx';
import { PALETTES, Renderer } from './render/renderer';
import type { Settings } from './settings';

/**
 * Online match view (INKDOM_v2_Plan.md §4.3): samples the local keyboard at 60 Hz and sends
 * input frames, draws what net/onlineView.ts makes of the server's snapshots, and plays the
 * events through the shared presenter. The server is authoritative.
 */
export class OnlineGameController {
  private renderer: Renderer;
  private input = new KeyboardInput();
  private fx = new Fx();
  readonly emotes = new EmoteBoard();
  private presenter: MatchPresenter;
  private view: OnlineView;
  private bindings: Bindings = loadBindings('solo');
  private hints = controlLabels(this.bindings);
  private panels = new PlayerPanels();
  private mouse = new MouseInput();
  private captions = new Captions();
  private raf = 0;
  private last = 0;
  private acc = 0;
  private unsub: () => void;
  private resizeObs: ResizeObserver | null = null;
  private fps = 60;

  constructor(
    private canvas: HTMLCanvasElement,
    private client: OnlineClient,
    start: Extract<ServerMsg, { t: 'start' }>,
    private settings: Settings,
    private sfx: Sfx,
    private cosmetics: readonly (ResolvedCosmetics | null)[],
    private onMenu: () => void,
  ) {
    this.renderer = new Renderer(canvas, getLevel(start.config.map));
    this.view = new OnlineView(start);
    this.names = start.names;
    this.you = start.you;
    this.presenter = new MatchPresenter(this.fx, sfx, () => this.names);
    this.input.setExtraBindings([this.bindings]);
    this.applySettings(settings);
    this.unsub = client.on((m) => this.onMessage(m));
  }

  private names: string[];
  /** Own player slot; -1 = only watching. */
  readonly you: number;
  private get watching(): boolean { return this.you < 0; }

  applySettings(s: Settings): void {
    this.settings = s;
    this.fx.shakeEnabled = s.screenShake;
    this.fx.calm = s.reducedFlashes;
    this.sfx.setVolumes(s.masterVolume, s.sfxVolume, s.muted);
    if (!s.mouseAim) this.mouse.active = false;
  }

  private onMessage(m: ServerMsg) {
    if (m.t === 'snap') this.view.receive(m, performance.now());
    else if (m.t === 'joined') {
      this.view.joined(m.slot, m.player);
      this.names = Object.assign([...this.names], { [m.slot]: m.name });
      this.presenter.toast(`${m.name} joined the fight`, '#86efac');
    }
    else if (m.t === 'emote' && m.slot >= 0 && EMOTES[m.e] && this.emotes.show(m.slot, EMOTES[m.e].id)) this.sfx.play('emote');
  }

  isDown(slot: number): boolean {
    const f = this.view.state.fighters.find((o) => o.isBoss && o.playerIndex === slot);
    return !!f && f.action === 'DEAD';
  }

  start(): void {
    this.sfx.onPlay = (name) => this.captions.note(name, performance.now());
    this.input.attach(window);
    this.mouse.attach(this.canvas);
    this.input.onGlobalKey = (code) => {
      if ((GLOBAL_KEYS.pause as readonly string[]).includes(code)) this.onMenu();
    };
    this.resizeObs = new ResizeObserver(() => this.renderer.resize());
    this.resizeObs.observe(this.canvas);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.input.detach();
    this.mouse.detach();
    this.sfx.onPlay = null;
    this.resizeObs?.disconnect();
    this.unsub();
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    if (dt > 0) this.fps = this.fps * 0.95 + (1 / dt) * 0.05;
    // Send one input frame per 60 Hz tick (taps between ticks are kept by KeyboardInput).
    this.acc += dt;
    let n = 0;
    if (this.watching) { this.acc = 0; this.input.endTick(); this.mouse.endTick(); }
    while (this.acc >= DT && n < 4) {
      const mouse = this.settings.mouseAim ? this.mouse : null;
      const frame = this.panels.read(this.input, this.bindings, this.view.state, this.you, this.input.number(), mouse, this.renderer.toWorld(this.mouse.x, this.mouse.y));
      this.input.endTick();
      this.mouse.endTick();
      const { seq, events } = this.view.input(frame);
      this.client.sendInput(seq, encodeInput(frame));
      this.presenter.handle(this.view.state, events, PALETTES[this.settings.colorScheme]);
      this.acc -= DT;
      n++;
    }
    if (n === 4) this.acc = 0;
    this.fx.update(dt);

    const nowMs = performance.now();
    const state = this.view.state;
    this.presenter.handle(state, this.view.advance(nowMs), PALETTES[this.settings.colorScheme]);
    this.presenter.tickSounds(state);
    this.mouse.setCursor(this.panels.menu.hovers(this.mouse) || state.phase === 'ENDED');
    const hints: (ReturnType<typeof controlLabels> | null)[] = state.config.players.map(() => null);
    if (!this.watching) hints[this.you] = this.hints;
    this.view.drawn(nowMs, this.acc / DT, () => this.renderer.render(state, this.view.alpha(nowMs), this.fx, {
      palette: PALETTES[this.settings.colorScheme],
      showHints: this.settings.showHints,
      debug: false,
      showFps: this.settings.showFps,
      fps: this.fps,
      stepMs: this.client.rtt,
      now: nowMs,
      banners: this.presenter.banners,
      toasts: this.presenter.toasts,
      smallWindow: window.innerWidth < 1280 || window.innerHeight < 680,
      cosmetics: this.cosmetics,
      controlHints: hints,
      panels: state.config.players.map((_, i) => (i === this.you ? this.panels : null)),
      mouse: this.settings.mouseAim && !this.watching ? this.mouse : undefined,
      you: this.you,
      follow: this.settings.closeCamera && !this.watching ? [this.you] : undefined,
      playerNames: this.names,
      emotes: this.emotes,
      calm: this.settings.reducedFlashes,
      caption: this.settings.subtitles ? this.captions.at(nowMs) : null,
      uiScale: this.settings.uiScale,
    }));
    this.presenter.prune(nowMs);
  };
}
