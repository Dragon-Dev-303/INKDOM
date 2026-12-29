/** The game's name as players see it. Internal keys (`inkdom.*` storage, SKUs) keep the first name, or saves would be lost. */
export const BRAND = 'Stikaboom';

/** Invite to the community. A new invite only has to be changed here (and in the advert: CHAT in tools/intro/make.mjs). */
export const DISCORD_URL = 'https://discord.gg/RPq3mQTzc';

/** The database signs its own messages and log lines with the first name; show today's name instead. */
export const senderName = (from: string): string => (from === 'Inkdom' ? BRAND : from);
