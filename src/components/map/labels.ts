import { LAYERS, type LayerId } from "@/lib/store";

export const WHAT: Record<LayerId, string> = {
  spawnH: "Human spawn (first position logged)",
  spawnB: "Bot spawn (first position logged)",
  areaH: "Human spawn area",
  areaB: "Bot spawn area",
  lastH: "Human last seen, no death logged",
  lastB: "Bot last seen, no death logged",
  routeH: "Human route",
  routeB: "Bot route",
  killH: "Kill by a human",
  killB: "Kill by a bot",
  deathH: "Human death",
  deathB: "Bot death",
  storm: "Death in the storm",
  lootH: "Loot picked up by a human",
  lootB: "Loot picked up by a bot",
};

/** "kills by humans", "loot by bots": the layer's name inside a sentence */
export const NAME_OF = Object.fromEntries(LAYERS.map((l) => [l.id, l.name.charAt(0).toLowerCase() + l.name.slice(1)])) as Record<LayerId, string>;
