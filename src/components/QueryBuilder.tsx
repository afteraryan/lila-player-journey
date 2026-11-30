"use client";
/**
 * The Users page's filter: rows of [field] [operator] [value] ×, joined by one AND / OR for the list,
 * and groups of rows with their own AND / OR (one level). Drawn with the site's own controls: the
 * pill dropdowns (Select) and inputs of the Matches page. The query itself is src/lib/userquery.ts.
 */
import { PlusIcon, XMarkIcon } from "@heroicons/react/20/solid";
import { isoDay, MAP_IDS, type Meta } from "@/lib/data";
import { FIELDS, isGroup, kindOf, OPS, type Cond, type FieldId, type Group, type Item, type Join, type Op, type Query } from "@/lib/userquery";
import { Select } from "./ui";

const JOINS = [
  { value: "and" as Join, label: "and" },
  { value: "or" as Join, label: "or" },
];

function nextId(q: Query): number {
  let n = 0;
  for (const x of q.items) {
    n = Math.max(n, x.id);
    if (isGroup(x)) for (const c of x.items) n = Math.max(n, c.id);
  }
  return n + 1;
}
const newCond = (id: number, field: FieldId = "matches"): Cond => ({ id, field, op: OPS[kindOf(field)][0].op, a: "", b: "" });

/**
 * Where a row's AND / OR goes: "Where" on the list's first row (inside a group the first row needs no
 * word, the group already stands after one), the choice on the second, the word after.
 */
function JoinCell({ i, join, set, inGroup }: { i: number; join: Join; set: (j: Join) => void; inGroup?: boolean }) {
  return <span className="qjoin">{i === 0 ? (inGroup ? null : "Where") : i === 1 ? <Select value={join} options={JOINS} onChange={set} /> : join}</span>;
}

function CondRow({ c, set, remove, meta, days, fresh }: { c: Cond; set: (c: Cond) => void; remove: () => void; meta: Meta | null; days: string[]; fresh: boolean }) {
  const kind = kindOf(c.field);
  const dayOpts = [{ value: "", label: "Day" }, ...days.map((d) => ({ value: d, label: isoDay(d) }))];
  const field = (
    <Select
      value={c.field}
      options={FIELDS.map((f) => ({ value: f.id, label: f.name }))}
      onChange={(f) => {
        // the value stays when the new field reads values the same way ("Avg time" reads 5 as minutes)
        const same = kindOf(f) === kind && (f === "time") === (c.field === "time");
        set({ ...c, field: f, op: same ? c.op : OPS[kindOf(f)][0].op, a: same ? c.a : "", b: same ? c.b : "" });
      }}
    />
  );
  const op = <Select value={c.op} options={OPS[kind].map((o) => ({ value: o.op, label: o.name }))} onChange={(o: Op) => set({ ...c, op: o })} />;
  const text = (v: "a" | "b", auto?: boolean) => (
    <input
      className="qin"
      value={c[v]}
      autoFocus={auto}
      inputMode={kind === "num" && c.field !== "time" ? "numeric" : undefined}
      placeholder={c.field === "time" ? "m:ss" : kind === "text" ? "ID" : ""}
      aria-label={`Value${v === "b" ? ", highest" : ""}`}
      onChange={(e) => set({ ...c, [v]: e.target.value })}
    />
  );
  const day = (v: "a" | "b") => <Select value={c[v]} options={dayOpts} onChange={(d) => set({ ...c, [v]: d })} />;
  let value;
  if (kind === "map") value = <Select value={c.a} options={[{ value: "", label: "Map" }, ...MAP_IDS.map((id) => ({ value: id as string, label: meta?.mapById[id].name ?? id }))]} onChange={(a) => set({ ...c, a })} />;
  else if (kind === "date")
    value =
      c.op === "between" ? (
        <>
          {day("a")}
          <span className="qand">and</span>
          {day("b")}
        </>
      ) : (
        day("a")
      );
  else
    value =
      c.op === "between" ? (
        <>
          {text("a", fresh)}
          <span className="qand">and</span>
          {text("b")}
        </>
      ) : (
        text("a", fresh)
      );
  return (
    <>
      {field}
      {op}
      <span className="qval">{value}</span>
      <button className="qx" onClick={remove} aria-label="Remove this condition" title="Remove">
        <XMarkIcon />
      </button>
    </>
  );
}

/** `days` are the local days of the data (from /api/meta), the choices for the date fields */
export default function QueryBuilder({ q, set, meta, days, fresh, onAdd }: { q: Query; set: (q: Query) => void; meta: Meta | null; days: string[]; fresh: number | null; onAdd: (id: number) => void }) {
  const put = (i: number, x: Item | null) => set({ ...q, items: x ? q.items.map((y, k) => (k === i ? x : y)) : q.items.filter((_, k) => k !== i) });
  const add = (group: boolean) => {
    const id = nextId(q);
    const c = newCond(group ? id + 1 : id);
    set({ ...q, items: [...q.items, group ? ({ id, join: "and", items: [c] } as Group) : c] });
    onAdd(c.id);
  };
  return (
    <div className="qb">
      {q.items.map((x, i) => (
        <div className={`qrow${isGroup(x) ? " g" : ""}`} key={x.id}>
          <JoinCell i={i} join={q.join} set={(join) => set({ ...q, join })} />
          {isGroup(x) ? (
            <div className="qgroup">
              {x.items.map((c, k) => (
                <div className="qrow" key={c.id}>
                  <JoinCell i={k} join={x.join} set={(join) => put(i, { ...x, join })} inGroup />
                  <CondRow
                    c={c}
                    meta={meta}
                    days={days}
                    fresh={fresh === c.id}
                    set={(c2) => put(i, { ...x, items: x.items.map((y) => (y.id === c.id ? c2 : y)) })}
                    remove={() => put(i, x.items.length > 1 ? { ...x, items: x.items.filter((y) => y.id !== c.id) } : null)}
                  />
                </div>
              ))}
              <button
                className="minibtn qadd"
                onClick={() => {
                  const c = newCond(nextId(q));
                  put(i, { ...x, items: [...x.items, c] });
                  onAdd(c.id);
                }}
              >
                <PlusIcon />
                Filter
              </button>
            </div>
          ) : (
            <CondRow c={x} meta={meta} days={days} fresh={fresh === x.id} set={(c) => put(i, c)} remove={() => put(i, null)} />
          )}
        </div>
      ))}
      <div className="qfoot">
        <button className="minibtn qadd" onClick={() => add(false)}>
          <PlusIcon />
          Filter
        </button>
        {q.items.length ? (
          <button className="minibtn qadd" onClick={() => add(true)}>
            <PlusIcon />
            Group
          </button>
        ) : null}
        <span style={{ flex: 1 }} />
        {q.items.length ? (
          <button className="minibtn fill" onClick={() => set({ join: "and", items: [] })}>
            Clear filters
          </button>
        ) : null}
      </div>
    </div>
  );
}
