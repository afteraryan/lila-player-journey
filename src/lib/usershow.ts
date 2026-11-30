/**
 * Which users the Users page's table shows besides passing the filters (the eye menu above the table):
 * the selected users, group A, group B, or their union when several are ticked. None ticked is "All":
 * every user that passes the filters. The filters apply in every case.
 */
export interface UShow {
  picked: boolean;
  A: boolean;
  B: boolean;
}
/** a row of the eye menu */
export type ShowRow = "all" | keyof UShow;

export const SHOW_ALL: UShow = { picked: false, A: false, B: false };
/** "All" is ticked when none of the three sets is */
export const showsAll = (w: UShow) => !w.picked && !w.A && !w.B;

/**
 * The menu's tick rules: ticking All unticks the other three; ticking one of the three unticks All;
 * unticking the last of the three ticks All again. Clicking All while it is ticked keeps it ticked, as
 * something is always ticked.
 */
export function tickShow(w: UShow, row: ShowRow): UShow {
  if (row === "all") return SHOW_ALL;
  return { ...w, [row]: !w[row] };
}

/** what the eye button says is shown: "All", "Selected", "A", "A, B", "Selected, A, B" */
export function showLabel(w: UShow): string {
  if (showsAll(w)) return "All";
  return [w.picked ? "Selected" : "", w.A ? "A" : "", w.B ? "B" : ""].filter(Boolean).join(", ");
}

/** is a user who passes the filters in the table: All, or in one of the ticked sets */
export function inShow(w: UShow, picked: boolean, group: "A" | "B" | undefined): boolean {
  return showsAll(w) || (w.picked && picked) || (w.A && group === "A") || (w.B && group === "B");
}
