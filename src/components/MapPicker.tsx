"use client";

import { useState } from "react";
import { ArrowsRightLeftIcon, CheckIcon } from "@heroicons/react/20/solid";
import { GlobeAltIcon, MapIcon, PlayCircleIcon } from "@heroicons/react/24/outline";
import { clockPHT, dayLabel, mmss, shortId, type MapId, type Match, type Meta } from "@/lib/data";
import { DAYS, scopeLabel, setScope, useView, type Scope } from "@/lib/store";
import { CloseButton, Field, Overlay, Select } from "./ui";

const thumb = (id: MapId) => `/maps/thumb_${id}.webp`;
const SHOWN = 60;

/** the card at the top of the side panel; a click opens the picker */
export function MapCard({ meta }: { meta: Meta | null }) {
  const scope = useView((s) => s.scope);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="mapcard" onClick={() => setOpen(true)} aria-label="Change map, date or match">
        <span className="thumb">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumb(scope.map)} alt="" />
        </span>
        <span className="names">
          <span className="t14">{meta?.mapById[scope.map].name ?? " "}</span>
          <span className="t12">{scopeLabel(scope)}</span>
        </span>
        <ArrowsRightLeftIcon />
      </button>
      {open && meta ? <Picker meta={meta} start={scope} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function Picker({ meta, start, onClose }: { meta: Meta; start: Scope; onClose: () => void }) {
  const [tab, setTab] = useState<"maps" | "matches">(start.match ? "matches" : "maps");
  const [want, setWant] = useState<Scope>(start);
  const [q, setQ] = useState("");
  const [mapFilter, setMapFilter] = useState<MapId | "all">("all");
  const s = q.trim().toLowerCase();

  const maps = meta.maps.filter((m) => !s || m.name.toLowerCase().includes(s));
  const all: Match[] = tab === "matches" ? meta.maps.flatMap((m) => (mapFilter === "all" || mapFilter === m.id ? m.matches : [])) : [];
  const hit = all.filter((m) => !s || m.id.toLowerCase().includes(s)).sort((a, b) => a.start - b.start);
  const byDay = DAYS.map((d) => hit.filter((m) => m.day === d));

  const same = want.map === start.map && want.day === start.day && want.match === start.match;
  const wantMatch = want.match ? meta.byId.get(want.match) : undefined;

  return (
    <Overlay onClose={onClose}>
      <div className="modal" role="dialog" aria-label={tab === "maps" ? "Select map" : "Select match"}>
        <div className="modal-head">
          <h2>{tab === "maps" ? "Select map" : "Select match"}</h2>
          <CloseButton big onClick={onClose} />
        </div>
        <div className="modal-body">
          <nav className="modal-tabs">
            <button
              className={tab === "maps" ? "on" : ""}
              onClick={() => {
                setTab("maps");
                setQ("");
              }}
            >
              <MapIcon />
              Maps
            </button>
            <button
              className={tab === "matches" ? "on" : ""}
              onClick={() => {
                setTab("matches");
                setQ("");
              }}
            >
              <PlayCircleIcon />
              Matches
            </button>
          </nav>
          <div className="modal-main">
            <div className="modal-search">
              <Field value={q} onChange={setQ} placeholder={tab === "maps" ? "Search maps…" : "Search matches by ID…"} />
              {tab === "matches" ? (
                <Select
                  icon={<GlobeAltIcon />}
                  value={mapFilter}
                  onChange={setMapFilter}
                  options={[{ value: "all" as const, label: "All maps" }, ...meta.maps.map((m) => ({ value: m.id, label: m.name }))]}
                />
              ) : null}
            </div>
            <div className="modal-list">
              {tab === "maps" ? (
                <section>
                  <div className="sec-head">
                    <h2>LILA BLACK</h2>
                    <span className="badge">{maps.length}</span>
                  </div>
                  <div className="grid3">
                    {maps.map((m) => {
                      const on = want.map === m.id && !want.match;
                      return (
                        <button key={m.id} className={`tile${on ? " on" : ""}`} onClick={() => setWant({ map: m.id, day: want.match ? null : want.day, match: null })}>
                          <span className="pic">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={thumb(m.id)} alt="" />
                          </span>
                          {on ? (
                            <span className="tick">
                              <CheckIcon />
                            </span>
                          ) : null}
                          <span className="cap">
                            <span className="t14">{m.name}</span>
                            <span className="t12">{m.matches.length} matches</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {!maps.length ? <p className="empty-note">No map has that name.</p> : null}
                </section>
              ) : (
                <>
                  {byDay.map((list, d) =>
                    list.length ? (
                      <section key={d}>
                        <div className="sec-head">
                          <h2>{dayLabel(d)}</h2>
                          <span className="badge">{list.length}</span>
                        </div>
                        <div className="grid3">
                          {list.slice(0, SHOWN).map((m) => {
                            const on = want.match === m.id;
                            return (
                              <button key={m.id} className={`tile wide${on ? " on" : ""}`} onClick={() => setWant({ map: m.map, day: null, match: m.id })}>
                                <span className="pic">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={thumb(m.map)} alt="" loading="lazy" />
                                </span>
                                {on ? (
                                  <span className="tick">
                                    <CheckIcon />
                                  </span>
                                ) : null}
                                <span className="cap">
                                  <span className="t14">
                                    {clockPHT(m.start)} <span className="mono">{shortId(m.id)}</span>
                                  </span>
                                  <span className="t12">
                                    {meta.mapById[m.map].name} · {mmss(m.dur)} · {m.humans}H {m.bots}B
                                  </span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                        {list.length > SHOWN ? (
                          <p className="empty-note">
                            First {SHOWN} of {list.length} shown. Type part of a match ID to find the others.
                          </p>
                        ) : null}
                      </section>
                    ) : null,
                  )}
                  {byDay.every((l) => !l.length) ? <p className="empty-note">No match has that ID.</p> : null}
                </>
              )}
            </div>
          </div>
        </div>
        <div className="modal-foot">
          <div className="cur">
            <span className="thumb">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumb(want.map)} alt="" />
            </span>
            <div>
              <p className="t14">{meta.mapById[want.map].name}</p>
              <p className="t12">{wantMatch ? `Match ${shortId(wantMatch.id)} · ${dayLabel(wantMatch.day)} ${clockPHT(wantMatch.start)}` : scopeLabel(want)}</p>
            </div>
          </div>
          <div className="acts">
            <Select
              label="Date"
              dir="up"
              value={wantMatch ? wantMatch.day : want.day}
              onChange={(day) => setWant({ map: want.map, day, match: null })}
              options={[{ value: null, label: "All dates" }, ...DAYS.map((d) => ({ value: d as number | null, label: dayLabel(d) }))]}
            />
            <button
              className="btn primary"
              disabled={same}
              onClick={() => {
                setScope(want);
                onClose();
              }}
            >
              Apply
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}
