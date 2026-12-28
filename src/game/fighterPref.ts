import { isAllocation, NO_POINTS, type Allocation } from './config/attributes';
import { DEFAULT_SQUAD, isSquad, type BotTypeId } from './config/botTypes';
import { isLoadout, type ToolId } from './config/tools';
import { isStyleId, type StyleId } from './config/styles';
import { isCharacterId, type CharacterId } from './config/characters';

/** The fighter type this browser picked last (preselected for P1 in every mode). */
const KEY = 'inkdom.fighter.v1';
export const DEFAULT_FIGHTER: CharacterId = 'commander';

export function loadFighter(): CharacterId {
  try {
    const v = window.localStorage.getItem(KEY);
    return isCharacterId(v) ? v : DEFAULT_FIGHTER;
  } catch {
    return DEFAULT_FIGHTER;
  }
}

export function saveFighter(id: CharacterId): void {
  try {
    window.localStorage.setItem(KEY, id);
  } catch {
    // Storage blocked: the pick still applies to this session.
  }
}

const STYLE_KEY = 'inkdom.style.v1';

/** Fighting method picked last. */
export function loadStyle(): StyleId {
  try {
    const v = window.localStorage.getItem(STYLE_KEY);
    return isStyleId(v) ? v : 'street';
  } catch {
    return 'street';
  }
}

export function saveStyle(id: StyleId): void {
  try {
    window.localStorage.setItem(STYLE_KEY, id);
  } catch {
    // Storage blocked: the pick still applies to this session.
  }
}

const TOOLS_KEY = 'inkdom.tools.v1';

/** Tools bought before the last battle. */
export function loadTools(): ToolId[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(TOOLS_KEY) ?? 'null');
    return isLoadout(v) ? v : [];
  } catch {
    return [];
  }
}

export function saveTools(tools: readonly ToolId[]): void {
  try {
    window.localStorage.setItem(TOOLS_KEY, JSON.stringify(tools));
  } catch {
    // Storage blocked: the pick still applies to this session.
  }
}

/** Attribute points of the boss editor. They count in local games. */
const POINTS_KEY = 'inkdom.attributes.v1';

export function loadAttributes(): Allocation {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(POINTS_KEY) ?? 'null');
    return isAllocation(v) ? v : { ...NO_POINTS };
  } catch {
    return { ...NO_POINTS };
  }
}

export function saveAttributes(a: Allocation): void {
  try {
    window.localStorage.setItem(POINTS_KEY, JSON.stringify(a));
  } catch {
    // Storage blocked: the account still has them.
  }
}

/** The bot squad saved in the hangar (preselected for the first human slot). */
const SQUAD_KEY = 'inkdom.squad.v1';

export function loadSquad(): BotTypeId[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(SQUAD_KEY) ?? 'null');
    return isSquad(v) ? v : [...DEFAULT_SQUAD];
  } catch {
    return [...DEFAULT_SQUAD];
  }
}

/** False when the browser refuses to store it. */
export function saveSquad(squad: readonly BotTypeId[]): boolean {
  try {
    window.localStorage.setItem(SQUAD_KEY, JSON.stringify(squad));
    return true;
  } catch {
    return false;
  }
}
