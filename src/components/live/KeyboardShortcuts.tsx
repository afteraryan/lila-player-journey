"use client";

import { CloseButton, Overlay } from "../ui";

/** the list of keyboard shortcuts of the live map, opened from the viewer settings */
export function KeyboardShortcuts({ onClose }: { onClose: () => void }) {
  return (
    <Overlay onClose={onClose}>
      <div className="modal keys" role="dialog" aria-label="Keyboard shortcuts">
        <div className="keys-head">
          <h2 className="h3" style={{ paddingTop: 6 }}>
            Keyboard shortcuts
          </h2>
          <CloseButton big onClick={onClose} />
        </div>
        <div className="keys-cols">
          <div>
            <p className="lbl">Playback</p>
            <div className="keyrow">
              Play / pause
              <span>
                <kbd>SPACE</kbd>
              </span>
            </div>
            <div className="keyrow">
              <div>
                Seek back / forward<small>5s, scaled by speed</small>
              </div>
              <span>
                <kbd>←</kbd>
                <kbd>→</kbd>
              </span>
            </div>
            <div className="keyrow">
              Slower / faster
              <span>
                <kbd>↓</kbd>
                <kbd>↑</kbd>
              </span>
            </div>
            <p className="lbl">View</p>
            <div className="keyrow">
              Fullscreen
              <span>
                <kbd>F</kbd>
              </span>
            </div>
            <div className="keyrow">
              Zoom in / out
              <span>
                <kbd>+</kbd>
                <kbd>-</kbd>
              </span>
            </div>
          </div>
          <div>
            <p className="lbl">Players</p>
            <div className="keyrow">
              <div>
                Previous / next player<small>Every player with a file in this match</small>
              </div>
              <span>
                <kbd>,</kbd>
                <kbd>.</kbd>
              </span>
            </div>
            <div className="keyrow">
              Fit the whole map
              <span>
                <kbd>HOME</kbd>
              </span>
            </div>
          </div>
        </div>
      </div>
    </Overlay>
  );
}
