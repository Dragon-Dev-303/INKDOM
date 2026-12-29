import type { Allocation } from '@/game/config/attributes';
import type { CharacterId } from '@/game/config/characters';
import type { StyleId } from '@/game/config/styles';
import type { ToolId } from '@/game/config/tools';

/** What the boss editor saves: preselected in every mode; the attributes count in local games. */
export interface BossBuild { character: CharacterId; style: StyleId; allocation: Allocation; tools: ToolId[] }
