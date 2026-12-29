/** Calls to the database functions of 20261228000000_meta_game.sql, with readable errors. */

/** The part of supabase-js used here (tests run the same code on a local Postgres). */
export interface Rpc { rpc(name: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }> }

export const META_MIGRATION = 'supabase/migrations/20261228000000_meta_game.sql';

/** A rule of the game said no. `message` is written for the player. */
export class RuleError extends Error {
  constructor(readonly code: string, message: string, readonly status = 409) { super(message); }
}

const TEXT: Record<string, string> = {
  insufficient_points: 'You do not have enough points for that.',
  treasury_empty: 'The team treasury does not have enough points for that.',
  no_team: 'You are not in a team yet.',
  no_permission: 'Your role in the team does not allow that.',
  already_in_team: 'You are already in a team. Leave it first.',
  player_in_team: 'That player is already in a team.',
  player_not_found: 'There is no player with that username.',
  not_yourself: 'You cannot do that with yourself.',
  team_full: 'The team is full: it already has ten bosses.',
  too_many_invites: 'There are too many open invitations. Take some back first.',
  already_invited: 'That player is already invited.',
  not_invited: 'That invitation is no longer open.',
  name_taken: 'Another team already uses that name or tag.',
  founder_must_hand_over: 'Hand the team over to somebody else before you leave, or close it.',
  cooldown: 'An agreement between you was broken. Wait until the pause is over.',
  already_agreed: 'That is already how things are between you.',
  at_war: 'You are at war. Agree on a ceasefire first.',
  offer_open: 'There is already an open offer between you.',
  no_offer: 'There is no open offer to answer.',
  end_agreement_first: 'End the agreement with this team first.',
  already_claimed: 'You already collected this reward.',
  no_reward: 'There is no reward to collect here.',
  not_played: 'Play one online match during the event first.',
  own_building: 'This building already belongs to your team.',
  shielded: 'This building is protected right now.',
  truce: 'An event is running here: no attacks until it is over.',
  window_closed: 'This building can only be attacked during its weekly attack time.',
  agreement: 'You have an agreement with the owner. End it before you attack.',
  newcomers: 'The owner is a new, small team and still protected.',
  too_soon: 'Your last attack here failed. Wait 30 minutes before the next one.',
  siege_running: 'A siege is already running. Finish it first.',
  siege_over: 'This siege is over.',
  not_your_siege: 'Only the two teams and their allies can take part in this siege.',
  not_your_building: 'This building does not belong to your team.',
  not_governing: 'Your team needs at least 16 buildings in this city.',
  at_maximum: 'There is nothing left to improve here.',
  changed: 'Somebody on your team was faster. Look at the new values and try again.',
  shield_not_ready: 'The shield generator is not built, or was used in the last seven days.',
  too_many_worlds: 'You can own at most three private worlds.',
  world_not_found: 'There is no private world with that code.',
  world_full: 'That private world is full.',
  season_closed: 'This season is already closed.',
  season_not_started: 'This season has not started yet.',
  code_unknown: 'There is no such invite code. Check the letters.',
  own_code: 'You cannot invite yourself.',
  not_new: 'Codes are for new members: within 7 days of joining and before the first purchase.',
  code_taken: 'This code already exists. Choose another one.',
  too_early: 'Wait until the refund time is over.',
  not_found: 'Not found.',
  bad_request: 'That is not possible.',
};
const STATUS: Record<string, number> = { code_unknown: 404, insufficient_points: 402, treasury_empty: 402, no_permission: 403, not_your_siege: 403, not_your_building: 403, no_team: 403, not_found: 404, player_not_found: 404, world_not_found: 404, bad_request: 400 };

export async function call<T = unknown>(db: Rpc, name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (!error) return data as T;
  if (error.code === 'P0001' && TEXT[error.message]) throw new RuleError(error.message, TEXT[error.message], STATUS[error.message] ?? 409);
  // PGRST202 / 42883: the function does not exist.
  if (error.code === 'PGRST202' || error.code === '42883') throw new RuleError('not_installed', `This part of the game is not switched on yet: the database needs ${META_MIGRATION}.`, 503);
  throw new Error(`${name}: ${error.message}`);
}
