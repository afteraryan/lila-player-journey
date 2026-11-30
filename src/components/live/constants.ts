export const SPEEDS = [0.5, 1, 2, 4, 8, 16];
export const speedLabel = (s: number) => `${s}×`;
export const MARK_SECONDS = 20; // how long an event marker stays on the live map
export const FEED_SECONDS = 12; // how long a kill stays in the kill feed
export const JUMP_SECONDS = 5; // how far the back and forward buttons move the match time
export const SHOT_SECONDS = 2; // match seconds a shooting line stays after a kill
export const SHOT_REAL = 0.7; // and never less than this many real seconds, so it is seen at high speed
/** One kill: where the shooter stood, and where the victim died when the victim has a file of its own. */
export interface Shot {
  t: number;
  j: number;
  bot: boolean;
  other: number | null;
  u: number;
  v: number;
  to: { u: number; v: number } | null;
}

export interface Settings {
  follow: boolean;
  names: boolean;
  bots: boolean;
  events: boolean;
  trail: boolean;
  shots: boolean;
}
