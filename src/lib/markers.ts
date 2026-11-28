/**
 * Map markers. One drawing is used for the map and for the layer list, so they always match.
 * Events logged by a human are a filled disc; events logged by a bot are a dark disc with a coloured ring.
 */
import type { Group } from "./data";
import type { LayerId } from "./store";

export const COLOR = {
  kill: "#e5484d",
  death: "#ffb224",
  storm: "#8e4ec6",
  loot: "#30a46c",
  human: "#38bdf8",
  bot: "#b9b9b9",
} as const;

const cache = new Map<string, HTMLCanvasElement>();

function glyph(c: CanvasRenderingContext2D, g: Group, ink: string) {
  c.strokeStyle = ink;
  c.fillStyle = ink;
  c.lineWidth = 1.7;
  c.lineCap = "round";
  c.lineJoin = "round";
  c.beginPath();
  if (g === "kill") {
    c.arc(10, 10, 3.3, 0, Math.PI * 2);
    c.moveTo(10, 4.2);
    c.lineTo(10, 6.6);
    c.moveTo(10, 13.4);
    c.lineTo(10, 15.8);
    c.moveTo(4.2, 10);
    c.lineTo(6.6, 10);
    c.moveTo(13.4, 10);
    c.lineTo(15.8, 10);
    c.stroke();
  } else if (g === "death") {
    c.lineWidth = 2;
    c.moveTo(6.6, 6.6);
    c.lineTo(13.4, 13.4);
    c.moveTo(13.4, 6.6);
    c.lineTo(6.6, 13.4);
    c.stroke();
  } else if (g === "storm") {
    c.moveTo(11.4, 4.2);
    c.lineTo(6.4, 11);
    c.lineTo(9.6, 11);
    c.lineTo(8.6, 15.8);
    c.lineTo(13.6, 9);
    c.lineTo(10.4, 9);
    c.closePath();
    c.fill();
  } else {
    c.lineWidth = 1.5;
    c.rect(5.6, 8.2, 8.8, 6.2);
    c.moveTo(4.8, 5.8);
    c.lineTo(15.2, 5.8);
    c.lineTo(15.2, 8.2);
    c.lineTo(4.8, 8.2);
    c.closePath();
    c.moveTo(8.6, 10.8);
    c.lineTo(11.4, 10.8);
    c.stroke();
  }
}

/** a marker drawn at 3x, 20 by 20 units */
export function sprite(g: Group, bot: boolean): HTMLCanvasElement {
  const key = g + (bot ? "b" : "h");
  let cv = cache.get(key);
  if (cv) return cv;
  cv = document.createElement("canvas");
  cv.width = cv.height = 60;
  const c = cv.getContext("2d")!;
  c.scale(3, 3);
  const col = COLOR[g];
  c.beginPath();
  c.arc(10, 10, 9, 0, Math.PI * 2);
  c.fillStyle = "rgba(0,0,0,0.55)";
  c.fill();
  c.beginPath();
  c.arc(10, 10, 8, 0, Math.PI * 2);
  if (bot) {
    c.fillStyle = "#1b1b1b";
    c.fill();
    c.beginPath();
    c.arc(10, 10, 7.2, 0, Math.PI * 2);
    c.strokeStyle = col;
    c.lineWidth = 1.6;
    c.stroke();
    glyph(c, g, col);
  } else {
    c.fillStyle = col;
    c.fill();
    glyph(c, g, g === "death" ? "#1b1b1b" : "#fff");
  }
  cache.set(key, cv);
  return cv;
}

const LAYER_SPRITE: Partial<Record<LayerId, [Group, boolean]>> = {
  killH: ["kill", false],
  killB: ["kill", true],
  deathH: ["death", false],
  deathB: ["death", true],
  storm: ["storm", false],
  lootH: ["loot", false],
  lootB: ["loot", true],
};

/** draw the picture of a layer into a 60 by 60 canvas (layer list, selected area card) */
export function paintLayerIcon(cv: HTMLCanvasElement, id: LayerId) {
  const c = cv.getContext("2d")!;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, 60, 60);
  const s = LAYER_SPRITE[id];
  if (s) {
    c.drawImage(sprite(s[0], s[1]), 0, 0);
    return;
  }
  c.scale(3, 3);
  const bot = id === "routeB";
  c.strokeStyle = c.fillStyle = bot ? COLOR.bot : COLOR.human;
  c.lineWidth = 2;
  c.lineCap = "round";
  c.lineJoin = "round";
  if (bot) c.setLineDash([2.4, 3.4]);
  c.beginPath();
  c.moveTo(3, 15);
  c.bezierCurveTo(6, 6, 10, 16, 13, 9);
  c.lineTo(17, 5);
  c.stroke();
  c.setLineDash([]);
  c.beginPath();
  c.arc(17, 5, 2.2, 0, 6.3);
  c.fill();
}
