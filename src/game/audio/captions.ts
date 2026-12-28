import type { SfxName } from './sfx';

/** What a sound means, for players who play without sound. Punches and shots are visible anyway. */
const TEXT: Partial<Record<SfxName, string>> = {
  horn: 'Horn', truckHorn: 'Truck horn', chopper: 'Helicopter coming', engine: 'Truck coming', warning: 'Time is running out', countdown: 'Countdown beep',
  contested: 'The flag is contested', captured: 'Victory fanfare', held: 'Closing signal', guardBreak: 'Guard broken', doorHit: 'Banging on a door', doorLocked: 'Locked', doorUnlock: 'A door unlocks', doorBreak: 'A door breaks',
  glass: 'Glass breaking', crash: 'Something collapses', hammer: 'Hammering', explosion: 'Explosion', rocket: 'Rocket', gunSniper: 'Sniper shot', gunRapid: 'Rapid fire', gunHeavy: 'Heavy gunfire', gunLight: 'Gunfire', zap: 'Electricity', heal: 'Healing',
};
/** Important sounds push everyday ones aside. */
const MINOR = new Set<SfxName>(['gunLight', 'gunRapid', 'gunHeavy', 'hammer', 'heal', 'zap', 'chopper', 'engine', 'doorHit']);
const SHOW_MS = 1600;

export class Captions {
  private text = '';
  private minor = true;
  private until = 0;

  note(name: SfxName, now: number): void {
    const text = TEXT[name];
    const minor = MINOR.has(name);
    if (!text || (minor && !this.minor && now < this.until)) return;
    this.text = text;
    this.minor = minor;
    this.until = now + SHOW_MS;
  }

  at(now: number): string | null {
    return now < this.until ? `[${this.text}]` : null;
  }
}
