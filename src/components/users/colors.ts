import { CONFIDENCE_WORDS } from "@/lib/inferred";
import { COLOR } from "@/lib/markers";
import type { Grp } from "@/lib/store";
import type { UserJourney } from "@/lib/users";

/* ---------- colours ---------- */

/**
 * The two groups: turquoise and pink, apart from each other, from the strip's five end colours and from
 * the markers, and readable on all three maps.
 */
export const GROUP_COLOR: Record<Grp, string> = { A: "#40f0d0", B: "#ff5fd2" };
/**
 * Selected users that are in no group yet: one neutral colour for all of them, so a selection never
 * looks like a group. A user takes a colour only when they are put in group A or B.
 */
export const NEUTRAL = "#dfe3ee";

/**
 * How a journey ended, five ways: a death in the colour of who ended it (a player in the human yellow, a
 * bot in the bot purple, the storm in its blue), and, inferred for the journeys with no death logged,
 * extracted (green), dropped off (red) and fell (white, the colour of the death glyph).
 */
export type End5 = "byPlayer" | "byBot" | "byStorm" | "extracted" | "droppedOff" | "fell";
export const END_COLOR: Record<End5, string> = { byPlayer: COLOR.human, byBot: COLOR.bot, byStorm: COLOR.storm, extracted: "#4fd66a", droppedOff: "#ff4d4d", fell: "#eceef5" };
export const END_NAME: Record<End5, string> = {
  byPlayer: "Killed by a player",
  byBot: "Killed by a bot",
  byStorm: "Died in the storm",
  extracted: "Extracted",
  droppedOff: "Dropped off",
  fell: "Fell",
};
/** the inferred ends say they are inferred; a fall is the weakest inference, and says how sure */
export const INFERRED_NOTE: Partial<Record<End5, string>> = {
  extracted: "inferred, not logged",
  droppedOff: "inferred, not logged",
  fell: `inferred, not logged · ${CONFIDENCE_WORDS.assumption.toLowerCase()}`,
};
export function endOf(j: UserJourney): End5 {
  if (j.outcome === "killed_by_player") return "byPlayer";
  if (j.outcome === "killed_by_bot") return "byBot";
  if (j.outcome === "killed_by_storm") return "byStorm";
  return j.inferred === "extracted" ? "extracted" : j.inferred === "fell" ? "fell" : "droppedOff";
}
export const endText = (e: End5) => (INFERRED_NOTE[e] ? `${END_NAME[e]} · ${INFERRED_NOTE[e]}` : END_NAME[e]);
