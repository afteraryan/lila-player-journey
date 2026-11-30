"use client";

import { CloseButton, Overlay, Switch } from "../ui";
import { KeyboardShortcuts } from "./KeyboardShortcuts";
import { MARK_SECONDS, SPEEDS, speedLabel, type Settings } from "./constants";

/** the viewer settings drawer of the live map: speed, camera, and what the map shows */
export function SettingsDrawer({
  si,
  setSi,
  set,
  setSet,
  track,
  keys,
  setKeys,
  onClose,
}: {
  si: number;
  setSi: (i: number) => void;
  set: Settings;
  setSet: (s: Settings) => void;
  track: (v: boolean) => void;
  keys: boolean;
  setKeys: (v: boolean) => void;
  onClose: () => void;
}) {
  return (
    <Overlay onClose={onClose} align="right">
      <div className="drawer" role="dialog" aria-label="Viewer settings">
        <div className="drawer-head">
          <h2 className="h3">Viewer settings</h2>
          <CloseButton onClick={onClose} />
        </div>
        <div className="drawer-body">
          <div>
            <p className="lbl">Playback</p>
            <div className="speedrow">
              <p>Speed</p>
              <span>{speedLabel(SPEEDS[si])}</span>
            </div>
            <input
              className="slider"
              type="range"
              min={0}
              max={SPEEDS.length - 1}
              step={1}
              value={si}
              onChange={(e) => setSi(Number(e.target.value))}
              style={{ ["--fill" as string]: `${(si / (SPEEDS.length - 1)) * 100}%` }}
              aria-label="Speed"
            />
          </div>
          <div>
            <p className="lbl">Camera</p>
            <Switch on={set.follow} onChange={track} title="Track player" text="The camera follows the selected player, until you pan away" />
          </div>
          <div>
            <p className="lbl">Map overlay</p>
            <Switch on={set.names} onChange={(v) => setSet({ ...set, names: v })} title="Player names" text="Label every player on the map" />
            <Switch on={set.bots} onChange={(v) => setSet({ ...set, bots: v })} title="Bots" text="Show AI players on the map" />
            <Switch on={set.events} onChange={(v) => setSet({ ...set, events: v })} title="Event markers" text={`Show kills, deaths and loot pickups for ${MARK_SECONDS} seconds after they happen`} />
            <Switch on={set.trail} onChange={(v) => setSet({ ...set, trail: v })} title="Player trail" text="The path of the selected player, or of the players picked on the timeline" />
            <Switch
              on={set.shots}
              onChange={(v) => setSet({ ...set, shots: v })}
              title="Shooting lines"
              text="A line from the shooter to the player they killed, for a moment after each kill. The data has kills only, no single shots"
            />
          </div>
        </div>
        <div className="drawer-foot">
          <button className="btn soft" onClick={() => setKeys(true)}>
            Keyboard shortcuts
          </button>
        </div>
      </div>
      {keys ? <KeyboardShortcuts onClose={() => setKeys(false)} /> : null}
    </Overlay>
  );
}
