"use client";

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { CheckIcon as Check16 } from "@heroicons/react/16/solid";
import { setUsers } from "@/lib/store";
import type { User } from "@/lib/users";
import { compute, dayNum, FIG_NAME, FIG_SHORT, figOf, FIGS, figText, kindOf, type Fig } from "@/lib/usersummary";
import { usePresence } from "../ui";
import type { Col } from "./columns";

/**
 * The bar under the users table, as at the foot of an Airtable grid: one cell per column with a figure
 * over every user in the list (not only the rows drawn). A <tfoot> of the same table, so it shares the
 * <col> widths and the sticky cells; it sticks to the bottom of the scroll box. Memoised on the list,
 * the columns and the choices, so scrolling the table never redraws or recomputes it.
 */
export const SummaryFoot = memo(function SummaryFoot({ rows, cols, summary, sticky }: { rows: User[]; cols: Col[]; summary: Record<string, Fig>; sticky: number | null }) {
  const figs = useMemo(() => {
    const out = new Map<string, { f: Fig; text: string }>();
    for (const c of cols) {
      const kind = kindOf(c.k);
      if (!kind || !c.sort) continue;
      const f = figOf(c.k, summary);
      if (f === "none") {
        out.set(c.k, { f, text: "" });
        continue;
      }
      const key = c.sort;
      const xs = kind === "date" ? rows.map((u) => dayNum(key(u) as string)) : rows.map((u) => key(u) as number);
      out.set(c.k, { f, text: figText(c.k, f, compute(f, xs)) || "–" });
    }
    return out;
  }, [rows, cols, summary]);
  const [open, setOpen] = useState<{ k: string; el: HTMLButtonElement } | null>(null);
  const n = rows.length;
  return (
    <tfoot>
      <tr>
        <td colSpan={2} className="l s1 ucount">
          <span className="cv">
            {n.toLocaleString("en-US")} {n === 1 ? "user" : "users"}
          </span>
        </td>
        {cols.map((c) => {
          const s = figs.get(c.k);
          const isStrip = c.k === "strip";
          const cls = `${c.align}${isStrip && sticky != null ? " s3" : ""}`;
          if (!s) return <td key={c.k} className={cls} style={isStrip && sticky != null ? { left: sticky } : undefined} />;
          const name = typeof c.head === "string" ? c.head : c.tip;
          const said = s.f === "none" ? `no summary` : `${FIG_NAME[s.f]} ${s.text}`;
          return (
            <td key={c.k} className={cls}>
              <button
                className={`ufig${s.f === "none" ? " none" : ""}${open?.k === c.k ? " open" : ""}`}
                aria-haspopup="listbox"
                aria-expanded={open?.k === c.k}
                aria-label={`${name}: ${said}. Change the summary`}
                title={s.f === "none" ? `${name}: choose a summary` : `${name}: ${FIG_NAME[s.f]} ${s.text}`}
                onClick={(e) => {
                  const el = e.currentTarget;
                  setOpen((o) => (o?.k === c.k ? null : { k: c.k, el }));
                }}
              >
                {s.f === "none" ? (
                  <small>Summary</small>
                ) : (
                  <>
                    <small>{FIG_SHORT[s.f]}</small>
                    <span>{s.text}</span>
                  </>
                )}
              </button>
            </td>
          );
        })}
      </tr>
      {open ? <FigMenu key={open.k} k={open.k} anchor={open.el} cur={figOf(open.k, summary)} onClose={() => setOpen(null)} /> : null}
    </tfoot>
  );
});

/** the figures a column allows, above its cell; laid on the page (not in the table), so the table's overflow cannot cut it */
function FigMenu({ k, anchor, cur, onClose }: { k: string; anchor: HTMLButtonElement; cur: Fig; onClose: () => void }) {
  const kind = kindOf(k)!;
  const ref = useRef<HTMLDivElement>(null);
  const [alive, setAlive] = useState(true);
  const [shown, leaving] = usePresence(alive);
  // above the cell, its right edge on the cell's; kept inside the window once its width is known
  const [pos, setPos] = useState(() => {
    const r = anchor.getBoundingClientRect();
    return { bottom: window.innerHeight - r.top + 4, right: Math.max(8, window.innerWidth - r.right) };
  });
  const close = (refocus: boolean) => {
    setAlive(false);
    if (refocus) anchor.focus();
  };
  // after the closing animation the menu leaves the page
  useEffect(() => {
    if (!shown) onClose();
  }, [shown, onClose]);
  useLayoutEffect(() => {
    const w = ref.current?.offsetWidth ?? 0;
    const most = window.innerWidth - w - 8;
    if (pos.right > most) setPos((p) => ({ ...p, right: Math.max(8, most) }));
  }, [pos.right]);
  // the checked figure takes the focus, so the arrows start there
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>("button.on")?.focus();
  }, []);
  // Esc, a click outside, a scroll of the table or a resize closes it
  useEffect(() => {
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !anchor.contains(t)) close(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close(true);
      }
    };
    const moved = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) close(false);
    };
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", esc, true);
    window.addEventListener("scroll", moved, true);
    window.addEventListener("resize", moved);
    return () => {
      window.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", esc, true);
      window.removeEventListener("scroll", moved, true);
      window.removeEventListener("resize", moved);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor]);
  const pick = (f: Fig) => {
    setUsers((s) => ({ summary: { ...s.summary, [k]: f } }));
    close(true);
  };
  /** up and down move between the figures; Home and End go to the ends */
  const keys = (e: ReactKeyboardEvent) => {
    const bs = [...(ref.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    const i = bs.indexOf(document.activeElement as HTMLButtonElement);
    const to = e.key === "ArrowDown" ? (i + 1) % bs.length : e.key === "ArrowUp" ? (i - 1 + bs.length) % bs.length : e.key === "Home" ? 0 : e.key === "End" ? bs.length - 1 : -1;
    if (to < 0) {
      if (e.key === "Tab") close(false);
      return;
    }
    e.preventDefault();
    bs[to]?.focus();
  };
  if (!shown) return null;
  return createPortal(
    <div
      ref={ref}
      className={`menu up ufigmenu${leaving ? " out" : ""}`}
      role="listbox"
      aria-label="Summary"
      style={{ bottom: pos.bottom, right: pos.right }}
      onKeyDown={keys}
    >
      {FIGS[kind].map((f) => (
        <button key={f} role="option" aria-selected={f === cur} className={f === cur ? "on" : ""} onClick={() => pick(f)}>
          <i>{f === cur ? <Check16 /> : null}</i>
          {f === "range" && kind === "date" ? "Range (in days)" : FIG_NAME[f]}
        </button>
      ))}
    </div>,
    document.body,
  );
}
