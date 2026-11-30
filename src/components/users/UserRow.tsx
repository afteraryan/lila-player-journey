"use client";

import { Fragment, memo, type CSSProperties } from "react";
import { shortId, type Meta } from "@/lib/data";
import type { Grp } from "@/lib/store";
import type { User, UserJourney } from "@/lib/users";
import { END_COLOR, endOf } from "./colors";
import { blockTitle, cellOf, DENSE, jkey, type Col } from "./columns";

/**
 * One user: tick box, id, then the columns in their order (the strip is one of them). Clicks and hovers
 * are handled once by the table (data-u, data-k, data-open), so a row redraws only when its own props
 * change. Every cell's content is in a .cv span, which the alignment check measures.
 */
export const UserRow = memo(function UserRow({
  u,
  js,
  picked,
  grp,
  color,
  drawn,
  cur,
  meta,
  cols,
  sticky,
}: {
  u: User;
  js: UserJourney[];
  /** the user is selected: the tick box is checked */
  picked: boolean;
  /** the user's group, if they are in one */
  grp: Grp | null;
  /** the colour the map draws the user in: their group's, or the neutral one when only selected */
  color: string | null;
  drawn: Set<string> | null;
  /** the journey whose card is open, when it is this user's */
  cur: string | null;
  meta: Meta | null;
  cols: Col[];
  /** the left offset of the strip when it stays put, else null */
  sticky: number | null;
}) {
  const dense = js.length > DENSE;
  // a grouped row shows its group even when not selected: a stronger tint and a bar at its start
  const style = color ? ({ "--tint": `color-mix(in oklab, ${color} ${grp ? 12 : 7}%, transparent)`, ...(grp ? { "--grp": color } : null) } as CSSProperties) : undefined;
  return (
    <tr data-u={u.id} className={`link${color ? " on" : ""}${grp ? " grp" : ""}${cur ? " cur" : ""}`} style={style} title={grp ? `Group ${grp}` : undefined}>
      <td className="ck s1">
        <input type="checkbox" checked={picked} readOnly aria-label={`Select user ${shortId(u.id)}`} style={picked && color ? { accentColor: color } : undefined} />
      </td>
      <td className="l s2" data-c="user">
        <span className="cv mono uid" data-open="" title={`${u.id} · open the journey card`}>
          {shortId(u.id)}
        </span>
      </td>
      {cols.map((c) =>
        c.k === "strip" ? (
          <td key="strip" data-c="strip" className={`l${sticky != null ? " s3" : ""}`} style={sticky != null ? { left: sticky } : undefined}>
            <span className={`cv ustrip${dense ? " dense" : ""}`}>
              {js.map((j, i) => {
                const k = jkey(j);
                return (
                  <Fragment key={k}>
                    {i && j.day !== js[i - 1].day ? <b /> : null}
                    <i data-k={k} className={`${drawn && !drawn.has(k) ? "faded" : ""}${cur === k ? " focus" : ""}`} style={{ background: END_COLOR[endOf(j)] }} title={blockTitle(j, meta)} />
                  </Fragment>
                );
              })}
            </span>
          </td>
        ) : (
          <td key={c.k} data-c={c.k} className={c.align}>
            <span className="cv">{cellOf(c.k, u)}</span>
          </td>
        ),
      )}
    </tr>
  );
});
