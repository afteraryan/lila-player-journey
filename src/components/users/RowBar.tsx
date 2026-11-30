"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { ArrowsRightLeftIcon, ChevronDownIcon, ChevronRightIcon, EyeIcon, PlusIcon, XMarkIcon } from "@heroicons/react/20/solid";
import { CheckIcon as Check16 } from "@heroicons/react/16/solid";
import type { Grp } from "@/lib/store";
import { showLabel, showsAll, tickShow, type ShowRow, type UShow } from "@/lib/usershow";
import { usePresence } from "../ui";
import { GROUP_COLOR } from "./colors";

const users = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "user" : "users"}`;

/**
 * The left of the row above the users table. Folded: "Compare" and the two groups' counts. Unfolded (only
 * by a click on "Compare", and folded only by another): the number selected, one chip per group that is
 * its count and, while users are selected, the way to put them in it, "None", and an x that clears the
 * selection. With nothing selected a chip offers an x that empties its group.
 */
export function CompareBar({
  open,
  onToggle,
  nPicked,
  count,
  pickedGrouped,
  putIn,
  unGroup,
  clearPicked,
  clearGroup,
}: {
  open: boolean;
  onToggle: () => void;
  nPicked: number;
  count: Record<Grp, number>;
  /** a selected user is in a group, so "None" does something */
  pickedGrouped: boolean;
  putIn: (g: Grp) => void;
  unGroup: () => void;
  clearPicked: () => void;
  clearGroup: (g: Grp) => void;
}) {
  const sel = nPicked === 1 ? "the selected user" : `the ${nPicked.toLocaleString("en-US")} selected users`;
  return (
    <div className={`ucmp${open ? " open" : ""}`}>
      <button className="ucmpbtn" onClick={onToggle} aria-expanded={open} aria-label="Compare" title="Compare groups A and B">
        <ArrowsRightLeftIcon />
        <span className="ucmpw">Compare</span>
        <ChevronRightIcon className="ucmpchev" />
      </button>
      {open ? (
        <div className="ucmpbody" role="group" aria-label="Groups">
          {nPicked ? (
            <span className="usn" title={`${nPicked.toLocaleString("en-US")} selected`}>
              <span className="usnw">{nPicked.toLocaleString("en-US")} selected</span>
              <span className="usnp" aria-hidden="true">
                {nPicked.toLocaleString("en-US")}
              </span>
            </span>
          ) : null}
          {(["A", "B"] as const).map((g) =>
            nPicked ? (
              <button key={g} className="uchip" onClick={() => putIn(g)} title={`Put ${sel} in group ${g}`} aria-label={`Put ${sel} in group ${g}. Group ${g}: ${users(count[g])}`}>
                <PlusIcon className="uplus" />
                <i style={{ background: GROUP_COLOR[g] }} />
                {g}
                <small>{count[g].toLocaleString("en-US")}</small>
              </button>
            ) : (
              <span key={g} className="uchip still">
                <span className="uchipl" title={`Group ${g}: ${users(count[g])}`}>
                  <i style={{ background: GROUP_COLOR[g] }} />
                  {g}
                  <small>{count[g].toLocaleString("en-US")}</small>
                </span>
                {count[g] ? (
                  <button className="cx" onClick={() => clearGroup(g)} aria-label={`Empty group ${g}`} title={`Empty group ${g}`}>
                    <XMarkIcon />
                  </button>
                ) : null}
              </span>
            ),
          )}
          <button
            className="uchip unone"
            aria-disabled={!pickedGrouped}
            onClick={() => {
              if (pickedGrouped) unGroup();
            }}
            title={pickedGrouped ? `Take ${sel} out of their group` : "Take the selected users out of their group"}
          >
            None
          </button>
          {nPicked ? (
            <button className="cx" onClick={clearPicked} aria-label="Clear the selection" title="Clear the selection">
              <XMarkIcon />
            </button>
          ) : null}
        </div>
      ) : (
        <span className="ucounts">
          {(["A", "B"] as const).map((g) => (
            <span key={g} title={`Group ${g}: ${users(count[g])}`}>
              <i style={{ background: GROUP_COLOR[g] }} />
              {count[g].toLocaleString("en-US")}
            </span>
          ))}
        </span>
      )}
    </div>
  );
}

const ROWS: { k: ShowRow; name: string }[] = [
  { k: "all", name: "All" },
  { k: "picked", name: "Selected" },
  { k: "A", name: "Group A" },
  { k: "B", name: "Group B" },
];

/**
 * The right of the row above the users table: an eye, what the table shows ("All", "Selected", "A, B"...)
 * and a menu of four boxes, All, Selected, Group A and Group B. The filters apply in every case.
 */
export function ShowMenu({ show, set, counts }: { show: UShow; set: (w: UShow) => void; counts: Record<ShowRow, number> }) {
  const [open, setOpen] = useState<HTMLButtonElement | null>(null);
  const all = showsAll(show);
  return (
    <>
      <button
        className={`ueye${all ? "" : " on"}${open ? " open" : ""}`}
        onClick={(e) => {
          const el = e.currentTarget;
          setOpen((o) => (o ? null : el));
        }}
        aria-haspopup="true"
        aria-expanded={!!open}
        aria-label="Choose which users the table shows"
        title="Choose which users the table shows"
      >
        <EyeIcon />
        <span className="ueyew">{showLabel(show)}</span>
        <ChevronDownIcon className="ueyechev" />
      </button>
      {open ? <ShowList anchor={open} show={show} set={set} counts={counts} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

/** the eye menu's boxes, laid on the page (not in the panel), so the panel's overflow cannot cut it */
function ShowList({ anchor, show, set, counts, onClose }: { anchor: HTMLButtonElement; show: UShow; set: (w: UShow) => void; counts: Record<ShowRow, number>; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [alive, setAlive] = useState(true);
  const [shown, leaving] = usePresence(alive);
  // under the button, its right edge on the button's; kept inside the window once its width is known
  const [pos, setPos] = useState(() => {
    const r = anchor.getBoundingClientRect();
    return { top: r.bottom + 4, left: r.right };
  });
  useLayoutEffect(() => {
    const w = ref.current?.offsetWidth ?? 0;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, anchor.getBoundingClientRect().right - w));
    if (left !== pos.left) setPos((p) => ({ ...p, left }));
  }, [anchor, pos.left]);
  const close = (refocus: boolean) => {
    setAlive(false);
    if (refocus) anchor.focus();
  };
  // after the closing animation the menu leaves the page
  useEffect(() => {
    if (!shown) onClose();
  }, [shown, onClose]);
  // the first ticked box takes the focus, so the arrows start there
  useEffect(() => {
    ref.current?.querySelector<HTMLInputElement>("input:checked")?.focus();
  }, []);
  // Esc, a click outside, a scroll of the page or a resize closes it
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
  /** up and down move between the boxes; Home and End go to the ends; Space ticks (the box's own key) */
  const keys = (e: ReactKeyboardEvent) => {
    const bs = [...(ref.current?.querySelectorAll<HTMLInputElement>("input") ?? [])];
    const i = bs.indexOf(document.activeElement as HTMLInputElement);
    const to = e.key === "ArrowDown" ? (i + 1) % bs.length : e.key === "ArrowUp" ? (i - 1 + bs.length) % bs.length : e.key === "Home" ? 0 : e.key === "End" ? bs.length - 1 : -1;
    if (to < 0) {
      if (e.key === "Tab") close(false);
      return;
    }
    e.preventDefault();
    bs[to]?.focus();
  };
  const all = showsAll(show);
  if (!shown) return null;
  return createPortal(
    <div ref={ref} className={`menu down multi ueyemenu${leaving ? " out" : ""}`} role="group" aria-label="Users the table shows" style={{ top: pos.top, left: pos.left }} onKeyDown={keys}>
      {ROWS.map((r) => (
        <label key={r.k} className="row">
          <input type="checkbox" checked={r.k === "all" ? all : show[r.k]} onChange={() => set(tickShow(show, r.k))} />
          <span className="cb">
            <Check16 />
          </span>
          <span className="name">{r.name}</span>
          <span className="num">{counts[r.k].toLocaleString("en-US")}</span>
        </label>
      ))}
    </div>,
    document.body,
  );
}
