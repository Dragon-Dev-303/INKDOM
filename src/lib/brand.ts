/** The game's name as players see it. Internal keys (`inkdom.*` storage, SKUs) keep the first name, or saves would be lost. */
export const BRAND = 'Stikaboom';

/** The database signs its own messages and log lines with the first name; show today's name instead. */
export const senderName = (from: string): string => (from === 'Inkdom' ? BRAND : from);
