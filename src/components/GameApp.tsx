'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Sfx } from '@/game/audio/sfx';
import { BUILD_VERSION } from '@/game/config/tuning';
import { EMPTY_CAREER, levelFor, loadCareer, recordMatch, type Career } from '@/game/career';
import { attributeBudget, fitAllocation, traitsOf } from '@/game/config/attributes';
import { isLessonId, LessonCoach, lessonConfig, type LessonId } from '@/game/tutorial/lessons';
import { LessonPanel, LessonStart } from './modes/LessonPanel';
import { DEFAULT_SQUAD, type BotTypeId } from '@/game/config/botTypes';
import type { CharacterId } from '@/game/config/characters';
import type { StyleId } from '@/game/config/styles';
import type { ToolId } from '@/game/config/tools';
import { DEFAULT_FIGHTER, loadAttributes, loadFighter, loadSquad, loadStyle, loadTools, saveFighter, saveSquad, saveStyle, saveTools } from '@/game/fighterPref';
import AvatarBar from './modes/Avatars';
import { playerLabel } from '@/game/sim/teams';
import { GameController } from '@/game/GameController';
import { usePower } from './usePower';
import { buildConfig, defaultChoices, drawFighters, normalizeChoices, slotTeams } from '@/game/modes/build';
import { getMode, isModeId } from '@/game/modes/registry';
import { computeRewards } from '@/game/modes/rewards';
import type { ModeChoices, ModeId } from '@/game/modes/types';
import { DEFAULT_SETTINGS, getSessionId, loadSettings, saveSettings, type Settings } from '@/game/settings';
import type { MatchResults } from '@/game/sim/match';
import type { MatchConfig } from '@/game/sim/types';
import type { MatchLogPayload } from '@/game/telemetry/matchLog';
import { resolveLoadout, type ResolvedCosmetics } from '@/game/config/shop';
import { useAccount } from '@/lib/account/AccountContext';
import { submitFeedback, submitMatchLog } from '@/lib/api';
import { useRouter } from 'next/navigation';
import FighterSelect from './modes/FighterSelect';
import ModeResults, { type RewardInfo } from './modes/ModeResults';
import ModeSelect from './modes/ModeSelect';
import ModeSetup from './modes/ModeSetup';
import { bladesHere } from './modes/SkillList';
import StorySelect from './modes/StorySelect';
import SquadSelect, { hasSquads } from './modes/SquadSelect';
import ToolSelect from './modes/ToolSelect';
import { FeedbackScreen, HomeScreen, HowToScreen, PauseMenu, SettingsScreen } from './screens';

type Screen = 'home' | 'howto' | 'settings' | 'modes' | 'stories' | 'setup' | 'fighters' | 'squad' | 'shop' | 'game' | 'results' | 'feedback';

/** Preselect the remembered fighter type and squad for the first human slot. */
function withFavourites(c: ModeChoices, character: CharacterId, style: StyleId, squad: BotTypeId[], tools: ToolId[]): ModeChoices {
  const me = c.slots.findIndex((s) => s.controller === 'HUMAN');
  return { ...c, slots: c.slots.map((s, i) => (i === me ? { ...s, character, style, squad, tools } : s)) };
}

/** Attributes of the boss editor for a player who is alone at the keyboard; two people fight on equal terms. */
function withAttributes(config: MatchConfig, career: Career): MatchConfig {
  const me = config.players.filter((p) => p.controller === 'HUMAN');
  if (me.length !== 1) return config;
  const points = fitAllocation(loadAttributes(), attributeBudget(levelFor(career.xp)));
  return { ...config, players: config.players.map((p) => (p === me[0] ? { ...p, traits: traitsOf(p.character, points) } : p)) };
}

/** Top-level screen router (plan §4.13). The canvas game runs only on the 'game' screen. */
export default function GameApp() {
  const [screen, setScreen] = useState<Screen>('modes');
  const [returnTo, setReturnTo] = useState<Screen>('home');
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [modeId, setModeId] = useState<ModeId>('siege');
  const [choicesByMode, setChoicesByMode] = useState<Partial<Record<ModeId, ModeChoices>>>({});
  const [favourite, setFavourite] = useState<CharacterId>(DEFAULT_FIGHTER);
  const [favouriteStyle, setFavouriteStyle] = useState<StyleId>('street');
  const [favouriteSquad, setFavouriteSquad] = useState<BotTypeId[]>([...DEFAULT_SQUAD]);
  const [favouriteTools, setFavouriteTools] = useState<ToolId[]>([]);
  const [config, setConfig] = useState<MatchConfig>(() => buildConfig(getMode('siege')!, defaultChoices(getMode('siege')!)));
  const [matchKey, setMatchKey] = useState(0);
  const [paused, setPaused] = useState(false);
  const [results, setResults] = useState<MatchResults | null>(null);
  const [log, setLog] = useState<MatchLogPayload | null>(null);
  const [reward, setReward] = useState<RewardInfo | null>(null);
  const [career, setCareer] = useState<Career>(EMPTY_CAREER);
  const [session, setSession] = useState({ played: 0, wins: 0 });
  const [uploadStatus, setUploadStatus] = useState('');
  const [touchOnly, setTouchOnly] = useState(false);
  const [sessionId, setSessionId] = useState('');
  const [sfx] = useState(() => new Sfx());
  /** Guided lesson running in the battle (/play?lesson=move). */
  const [lesson, setLesson] = useState<LessonId | null>(null);
  const [wanted, setWanted] = useState<LessonId | null>(null);
  const settingsRef = useRef(settings);
  const lessonRef = useRef<LessonId | null>(null);
  useEffect(() => { lessonRef.current = lesson; }, [lesson]);
  const configRef = useRef(config);
  const { account } = useAccount();
  const router = useRouter();

  const mode = getMode(modeId)!;
  const choices = choicesByMode[modeId] ?? withFavourites(defaultChoices(mode), favourite, favouriteStyle, favouriteSquad, favouriteTools);
  const setChoices = (c: ModeChoices) => setChoicesByMode((m) => ({ ...m, [modeId]: c }));

  // Cosmetics are shown on the first human player's boss.
  const myLook = account.signedIn ? resolveLoadout(account.loadout) : null;
  const firstHuman = config.players.findIndex((p) => p.controller === 'HUMAN');
  const cosmetics: (ResolvedCosmetics | null)[] = config.players.map((_, i) => (i === firstHuman ? myLook : null));
  const humanSlots = config.players.map((p, i) => (p.controller === 'HUMAN' ? i : -1)).filter((i) => i >= 0);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    // Browser-only values (localStorage, sessionStorage, matchMedia, URL) are read after mount
    // so the server-rendered HTML matches the first client render.
    /* eslint-disable react-hooks/set-state-in-effect */
    setSettings(loadSettings());
    setSessionId(getSessionId());
    setCareer(loadCareer());
    setFavourite(loadFighter());
    setFavouriteStyle(loadStyle());
    setFavouriteSquad(loadSquad());
    setFavouriteTools(loadTools());
    setTouchOnly(window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(pointer: fine)').matches);
    const l = new URLSearchParams(window.location.search).get('lesson');
    if (isLessonId(l)) setWanted(l);
    const q = new URLSearchParams(window.location.search).get('mode');
    if (q && isModeId(q)) { setModeId(q); setScreen(q === 'story' ? 'stories' : 'setup'); }
    /* eslint-enable react-hooks/set-state-in-effect */
    const unlock = () => sfx.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [sfx]);

  useEffect(() => {
    sfx.setVolumes(settings.masterVolume, settings.sfxVolume, settings.muted);
  }, [settings, sfx]);

  const power = usePower();
  const updateSettings = useCallback((s: Settings) => {
    setSettings(s);
    saveSettings(s);
  }, []);

  const go = (s: Screen) => {
    sfx.play('click');
    setScreen(s);
  };

  const startMatch = (base: MatchConfig) => {
    const cfg = withAttributes({ ...base, power }, career);
    setLesson(null);
    setConfig(cfg);
    configRef.current = cfg;
    setResults(null);
    setLog(null);
    setReward(null);
    setUploadStatus('');
    setPaused(false);
    setMatchKey((k) => k + 1);
    go('game');
  };

  const startLesson = (id: LessonId) => {
    startMatch(lessonConfig(id, favourite));
    setLesson(id);
  };

  const pickFighter = (slot: number, id: CharacterId | undefined) => {
    sfx.play('click');
    setChoices(normalizeChoices(mode, { ...choices, slots: choices.slots.map((s, i) => (i === slot ? { ...s, character: id } : s)) }));
    if (id && slot === choices.slots.findIndex((s) => s.controller === 'HUMAN')) {
      setFavourite(id);
      saveFighter(id);
    }
  };

  const pickStyle = (slot: number, style: StyleId) => {
    sfx.play('click');
    setChoices(normalizeChoices(mode, { ...choices, slots: choices.slots.map((s, i) => (i === slot ? { ...s, style } : s)) }));
    if (slot === choices.slots.findIndex((s) => s.controller === 'HUMAN')) {
      setFavouriteStyle(style);
      saveStyle(style);
    }
  };

  const pickSquad = (slot: number, squad: BotTypeId[] | undefined) => {
    sfx.play('click');
    setChoices(normalizeChoices(mode, { ...choices, slots: choices.slots.map((s, i) => (i === slot ? { ...s, squad } : s)) }));
    if (squad && slot === choices.slots.findIndex((s) => s.controller === 'HUMAN')) {
      setFavouriteSquad(squad);
      saveSquad(squad);
    }
  };
  const pickTools = (slot: number, tools: ToolId[]) => {
    sfx.play('click');
    setChoices(normalizeChoices(mode, { ...choices, slots: choices.slots.map((s, i) => (i === slot ? { ...s, tools } : s)) }));
    if (slot === choices.slots.findIndex((s) => s.controller === 'HUMAN')) {
      setFavouriteTools(tools);
      saveTools(tools);
    }
  };
  /** Training and matches between CPUs have no shop. */
  const hasShop = (choices.objective !== 'TRAINING' && choices.slots.some((s) => s.controller === 'HUMAN')) && choices?.objective !== 'ROUNDS' && !mode.blades;
  const battle = () => startMatch(drawFighters(buildConfig(mode, choices, bladesHere())));

  const onMatchOver = useCallback((r: MatchResults, l: MatchLogPayload | null) => {
    const cfg = configRef.current;
    if (lessonRef.current) { router.push('/tutorial'); return; }
    const m = getMode(cfg.mode);
    setResults(r);
    setLog(l);
    const me = cfg.players.findIndex((p) => p.controller === 'HUMAN');
    if (m && me >= 0) {
      const rw = computeRewards(r, m, me, { ai: cfg.rules.ai });
      if (m.ranked) {
        const { before, after } = recordMatch(m.id, rw);
        setReward({ reward: rw, before, after });
        setCareer(after);
      } else {
        setReward(null);
      }
      setSession((s) => ({ played: s.played + 1, wins: s.wins + (rw.result === 'WIN' ? 1 : 0) }));
    } else {
      setReward(null);
      setSession((s) => ({ ...s, played: s.played + 1 }));
    }
    setScreen('results');
    if (l && settingsRef.current.shareStats) {
      setUploadStatus('Saving anonymous match stats…');
      void submitMatchLog(l).then((res) =>
        setUploadStatus(res.ok ? 'Anonymous match stats saved. Thanks!' : 'Match stats not saved (offline or not configured).'),
      );
    }
  }, [router]);

  const toggleMute = useCallback(() => {
    const s = { ...settingsRef.current, muted: !settingsRef.current.muted };
    setSettings(s);
    saveSettings(s);
  }, []);

  const downloadLog = () => {
    if (!log) return;
    const blob = new Blob([JSON.stringify(log, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stikaboom-match-${log.seed}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  /** Swap sides in two-team modes: the slot list's halves trade places. */
  const swapSides = () => {
    const resultMode = getMode(config.mode);
    if (!resultMode) return;
    const c = choicesByMode[resultMode.id] ?? defaultChoices(resultMode);
    const half = c.slots.length / 2;
    const swapped = normalizeChoices(resultMode, { ...c, slots: [...c.slots.slice(half), ...c.slots.slice(0, half)] });
    setChoicesByMode((m) => ({ ...m, [resultMode.id]: swapped }));
    // Same fighters as the last battle, random draws included.
    const drawn = [...config.players.slice(half), ...config.players.slice(0, half)];
    const next = buildConfig(resultMode, { ...swapped, slots: swapped.slots.map((s, i) => ({ ...s, character: drawn[i]?.character, style: drawn[i]?.style, squad: drawn[i]?.squad, tools: s.controller === 'HUMAN' ? s.tools : undefined })) }, bladesHere());
    startMatch(drawFighters(next));
  };
  const canSwap = config.rules.objective !== 'STORY' && new Set(slotTeams(choices.teamCount, choices.slotsPerTeam)).size === 2 && config.mode === modeId;

  return (
    <main className="app">
      {wanted && screen === 'modes' && <LessonStart id={wanted} onStart={() => { const id = wanted; setWanted(null); startLesson(id); }} onBack={() => router.push('/tutorial')} />}
      {screen === 'home' && (
        <HomeScreen
          touchOnly={touchOnly}
          onPlay={() => go('modes')}
          onHowTo={() => { setReturnTo('home'); go('howto'); }}
          onSettings={() => { setReturnTo('home'); go('settings'); }}
          onFeedback={() => { setReturnTo('home'); go('feedback'); }}
          onShop={() => router.push('/shop')}
          account={account}
        />
      )}
      {screen === 'howto' && <HowToScreen onBack={() => go(returnTo)} />}
      {screen === 'settings' && <SettingsScreen settings={settings} onChange={updateSettings} onBack={() => go(returnTo)} />}
      {screen === 'modes' && !wanted && (
        <ModeSelect career={career} onPick={(id) => { setModeId(id); go(id === 'story' ? 'stories' : 'setup'); }} onBack={() => router.push('/')} />
      )}
      {screen === 'stories' && (
        <StorySelect
          career={career} ai={choices.ai} onAi={(ai) => { sfx.play('click'); setChoices({ ...choices, ai }); }} onBack={() => go('modes')}
          onPlay={(map) => startMatch(drawFighters(buildConfig(mode, normalizeChoices(mode, { ...choices, map }))))}
        />
      )}
      {screen === 'setup' && (
        <ModeSetup
          mode={mode} choices={choices} career={career} onChange={setChoices}
          onNext={() => go('fighters')} onBack={() => go('modes')}
        />
      )}
      {screen === 'fighters' && (
        <FighterSelect
          mode={mode} choices={choices} onPick={pickFighter} onStyle={pickStyle}
          onWeapon={(slot, weapon) => setChoices({ ...choices, slots: choices.slots.map((s, i) => (i === slot ? { ...s, weapon } : s)) })}
          nextLabel={hasSquads(mode, choices) ? 'CHOOSE BOTS' : hasShop ? 'BATTLE SHOP' : 'START BATTLE'}
          onStart={() => (hasSquads(mode, choices) ? go('squad') : hasShop ? go('shop') : battle())} onBack={() => go('setup')}
        />
      )}
      {screen === 'squad' && (
        <SquadSelect mode={mode} choices={choices} onPick={pickSquad} nextLabel={hasShop ? 'BATTLE SHOP' : 'START BATTLE'} onStart={() => (hasShop ? go('shop') : battle())} onBack={() => go('fighters')} />
      )}
      {screen === 'shop' && (
        <ToolSelect mode={mode} choices={choices} onPick={pickTools} onStart={battle} onBack={() => go(hasSquads(mode, choices) ? 'squad' : 'fighters')} />
      )}
      {screen === 'game' && (
        <GameView
          key={matchKey}
          config={config}
          settings={settings}
          sfx={sfx}
          sessionId={sessionId}
          cosmetics={cosmetics}
          paused={paused}
          onPauseChange={setPaused}
          onMatchOver={onMatchOver}
          onMuteToggle={toggleMute}
          lesson={lesson}
          onLesson={(id) => (id ? startLesson(id) : router.push('/tutorial'))}
          onQuit={() => { setPaused(false); if (lesson) router.push('/tutorial'); else go('modes'); }}
        />
      )}
      {screen === 'results' && results && (
        <ModeResults
          results={results}
          config={config}
          mode={getMode(config.mode) ?? mode}
          reward={reward}
          me={humanSlots.length === 1 ? humanSlots[0] : null}
          session={session}
          uploadStatus={uploadStatus}
          onRematch={() => startMatch(config)}
          onSwap={canSwap ? swapSides : null}
          onFighters={() => go(config.rules.objective === 'STORY' ? 'stories' : 'fighters')}
          onModes={() => go('modes')}
          onHome={() => router.push('/')}
          onFeedback={() => { setReturnTo('results'); go('feedback'); }}
          onDownload={log ? downloadLog : null}
        />
      )}
      {screen === 'feedback' && (
        <FeedbackScreen
          onBack={() => go(returnTo === 'results' && results ? 'results' : 'home')}
          onSubmit={(answers) => submitFeedback({ ...answers, sessionId: sessionId || getSessionId(), buildVersion: BUILD_VERSION })}
        />
      )}
    </main>
  );
}

function GameView(props: {
  config: MatchConfig; settings: Settings; sfx: Sfx; sessionId: string; paused: boolean;
  cosmetics: (ResolvedCosmetics | null)[];
  onPauseChange: (p: boolean) => void; onMatchOver: (r: MatchResults, l: MatchLogPayload | null) => void;
  onMuteToggle: () => void; onQuit: () => void;
  lesson: LessonId | null;
  /** Next lesson, or null: back to the overview. */
  onLesson: (id: LessonId | null) => void;
}) {
  const [coach] = useState(() => (props.lesson ? new LessonCoach(props.lesson) : null));
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctrlRef = useRef<GameController | null>(null);
  const [ctrl, setCtrl] = useState<GameController | null>(null);
  const cbRef = useRef(props);
  useEffect(() => {
    cbRef.current = props;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const debugAllowed = process.env.NODE_ENV !== 'production' || new URLSearchParams(window.location.search).has('debug');
    const ctrl = new GameController(
      canvas, props.config, props.settings, props.sfx, props.sessionId || 'anonymous',
      {
        onPauseChange: (p) => cbRef.current.onPauseChange(p),
        onMatchOver: (r, l) => cbRef.current.onMatchOver(r, l),
        onMuteToggle: () => cbRef.current.onMuteToggle(),
        onTick: coach ? (state, events, inputs) => coach.tick(state, events, inputs) : undefined,
      },
      debugAllowed,
    );
    ctrlRef.current = ctrl;
    setCtrl(ctrl);
    ctrl.setCosmetics(props.cosmetics);
    ctrl.start();
    return () => {
      ctrl.destroy();
      ctrlRef.current = null;
    };
    // The controller is created once per match (component is keyed by match).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    ctrlRef.current?.applySettings(props.settings);
  }, [props.settings]);

  return (
    <>
      <canvas ref={canvasRef} className="game-canvas" aria-label="Stikaboom battle" />
      {coach && <LessonPanel coach={coach} onNext={props.onLesson} />}
      {ctrl && !props.paused && (
        <AvatarBar board={ctrl.emotes} isDown={(slot) => ctrl.isDown(slot)} onEmote={(slot, id) => ctrl.emote(slot, id)}
          players={props.config.players.map((p, slot) => ({ slot, name: playerLabel({ config: props.config }, slot), team: p.team, character: p.character, mine: p.controller === 'HUMAN' })).filter((p) => p.mine || props.config.rules.objective !== 'STORY')} />
      )}
      {props.paused && (
        <PauseMenu
          onResume={() => ctrlRef.current?.setPaused(false)}
          onRestart={() => ctrlRef.current?.restart()}
          onQuit={props.onQuit}
          onEndSession={props.config.rules.objective === 'TRAINING' ? () => ctrlRef.current?.endSession() : undefined}
        />
      )}
    </>
  );
}
