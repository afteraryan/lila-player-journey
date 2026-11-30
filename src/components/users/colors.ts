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
 * One group of 8 users or fewer: each user gets their own colour, kept while they stay ticked. None is a
 * group's colour, none is white (a white box reads as unticked), none is the strip's green or red.
 */
export const OWN_COLORS = ["#ff9a3c", "#c58cff", "#7d9bff", "#e8c37a", "#b8f2ff", "#ffd23f", "#c97b4a", "#9fe870"];
export const OWN_MAX = OWN_COLORS.length;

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
