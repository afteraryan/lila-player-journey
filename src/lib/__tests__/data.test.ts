import { describe, expect, it } from "vitest";
import type { ApiMatch } from "@/lib/api";
import { clockPHT, dayLabel, matchDataOf, matchOf, mmss, pairFights, scoreOf, shortPlayer, spawnAreasOf, type Ev } from "@/lib/data";

const ev = (over: Partial<Ev>): Ev => ({ m: 0, t: 0, g: "kill", otherHuman: false, bot: false, u: 0, v: 0, j: 1, n: 1, other: null, ...over });

describe("scoreOf, the Match Data Score", () => {
  it("is 1 for a full match whose fights were all logged by both sides", () => {
    expect(scoreOf(50, 10, 10)).toBe(1);
  });

  it("weighs player files 75% and fights logged by both sides 25%", () => {
    // 20 of 50 files is 0.4, 1 of 4 fights is 0.25
    expect(scoreOf(20, 1, 4)).toBeCloseTo(0.75 * 0.4 + 0.25 * 0.25);
    expect(scoreOf(50, 0, 4)).toBe(0.75);
  });

  it("uses the player files share for both parts when no human fought", () => {
    expect(scoreOf(25, 0, 0)).toBe(0.5);
  });

  it("does not go above 1 when a match has more than 50 files", () => {
    expect(scoreOf(80, 4, 4)).toBe(1);
  });
});

describe("matchOf", () => {
  const row = { id: "m1", start: 0, dur: 600, humans: 3, bots: 20, files: 23, fights: 2, both: 1 };
  const at = (iso: string) => matchOf("Lockdown", 4, { ...row, start: Date.parse(iso) / 1000 });

  it("turns the start from seconds into milliseconds and keeps the match's place in the list", () => {
    const m = at("2026-02-10T02:00:00Z");
    expect(m.start).toBe(Date.parse("2026-02-10T02:00:00Z"));
    expect(m.k).toBe(4);
    expect(m.score).toBe(scoreOf(23, 1, 2));
  });

  it("numbers days by the Philippine date (UTC+8) the match started, from 10 Feb", () => {
    expect(at("2026-02-09T16:00:00Z").day).toBe(0); // 00:00 on 10 Feb in Manila
    expect(at("2026-02-10T15:59:00Z").day).toBe(0); // 23:59 on 10 Feb in Manila
    expect(at("2026-02-10T16:00:00Z").day).toBe(1); // 00:00 on 11 Feb in Manila
  });
});

describe("pairFights", () => {
  it("pairs a kill with the death of the kind of player the kill names, within 2 seconds", () => {
    const kill = ev({ g: "kill", j: 1, t: 100, otherHuman: false });
    const humanDeath = ev({ g: "death", j: 3, t: 100, bot: false });
    const botDeath = ev({ g: "death", j: 2, t: 101, bot: true });
    pairFights([kill, humanDeath, botDeath]);
    expect(kill.other).toBe(2);
    expect(botDeath.other).toBe(1);
    expect(humanDeath.other).toBeNull();
  });

  it("picks the death nearest in time", () => {
    const kill = ev({ g: "kill", j: 1, t: 100 });
    const far = ev({ g: "death", j: 2, t: 101.5, bot: true });
    const near = ev({ g: "death", j: 3, t: 99.5, bot: true });
    pairFights([near, kill, far]);
    expect(kill.other).toBe(3);
    expect(far.other).toBeNull();
  });

  it("leaves rows unpaired when they are more than 2 seconds apart or from the same player", () => {
    const kill = ev({ g: "kill", j: 1, t: 100 });
    const late = ev({ g: "death", j: 2, t: 102.5, bot: true });
    const own = ev({ g: "death", j: 1, t: 100, bot: true });
    pairFights([kill, own, late]);
    expect([kill.other, late.other, own.other]).toEqual([null, null, null]);
  });

  it("uses a death for one kill only", () => {
    const first = ev({ g: "kill", j: 1, t: 100 });
    const second = ev({ g: "kill", j: 4, t: 100 });
    const death = ev({ g: "death", j: 2, t: 100, bot: true });
    pairFights([first, second, death]);
    expect([first.other, second.other, death.other]).toEqual([2, null, 1]);
  });
});

describe("matchDataOf", () => {
  const journeyRow = (j: number, bot: boolean, over: Partial<ApiMatch["journeys"][number]> = {}): ApiMatch["journeys"][number] => ({
    j,
    userId: `player-${j}`,
    bot,
    died: 0,
    samples: 2,
    firstT: 0,
    firstU: 10,
    firstV: 20,
    lastT: 50,
    lastU: 30,
    lastV: 40,
    segs: [[10, 20, 30, 40]],
    times: [[0, 50]],
    ...over,
  });

  // columns in another order than the code lists them, to check rows are read by name
  const answer = (journeys: ApiMatch["journeys"], rows: (string | number)[][]): ApiMatch =>
    ({
      match: {} as ApiMatch["match"],
      journeys,
      events: { columns: ["j", "t", "g", "u", "v", "bot", "otherHuman", "n"], rows },
      inferred: { columns: [], rows: [] },
    }) as ApiMatch;

  it("sorts events by time, names their group and reads a missing count as 1", () => {
    const d = matchDataOf(answer([journeyRow(1, false)], [
      [1, 30, 3, 5, 5, 0, 0, 4],
      [1, 10, 3, 6, 6, 0, 0, 0],
    ]), 7);
    expect(d.events.map((e) => [e.t, e.g, e.n, e.m])).toEqual([
      [10, "loot", 1, 7],
      [30, "loot", 4, 7],
    ]);
  });

  it("puts humans first and names them Human 1, Human 2, then Bot 1", () => {
    const d = matchDataOf(answer([journeyRow(9, true), journeyRow(5, false), journeyRow(2, false)], []), 0);
    expect(d.journeys.map((j) => [j.j, j.name])).toEqual([
      [2, "Human 1"],
      [5, "Human 2"],
      [9, "Bot 1"],
    ]);
  });

  it("calls a lone human just Human", () => {
    const d = matchDataOf(answer([journeyRow(3, true), journeyRow(1, false)], []), 0);
    expect(d.journeys.map((j) => j.name)).toEqual(["Human", "Bot 1"]);
  });

  it("leaves out journeys without a route unless single samples are asked for", () => {
    const single = journeyRow(2, false, { segs: [], times: [], samples: 1 });
    expect(matchDataOf(answer([journeyRow(1, false), single], []), 0).journeys).toHaveLength(1);
    expect(matchDataOf(answer([journeyRow(1, false), single], []), 0, true).journeys).toHaveLength(2);
  });

  it("ends a killed journey at its death row and a surviving one at its last sample", () => {
    const killed = journeyRow(1, false, { died: 1 });
    const stormed = journeyRow(2, false, { died: 2 });
    const alive = journeyRow(3, false);
    const d = matchDataOf(answer([killed, stormed, alive], [
      [1, 45, 1, 25, 35, 0, 0, 1], // death of journey 1
      [2, 60, 2, 31, 41, 0, 0, 1], // storm death of journey 2, after its last sample
    ]), 0);
    const end = (j: number) => {
      const x = d.journeys.find((y) => y.j === j)!;
      return [x.endT, x.endU, x.endV];
    };
    expect(end(1)).toEqual([50, 25, 35]);
    expect(end(2)).toEqual([60, 31, 41]);
    expect(end(3)).toEqual([50, 30, 40]);
  });
});

describe("spawnAreasOf", () => {
  it("gives areas a radius from 20 to 25 metres, larger where more journeys began", () => {
    const areas = spawnAreasOf({ map: "Lockdown", areas: [
      { id: "a", bot: false, starts: 40, u: 0, v: 0 },
      { id: "b", bot: true, starts: 10, u: 0, v: 0 },
    ] }, 1000);
    // 1000 m across 10000 units: 1 m is 10 units
    expect(areas[0].r).toBeCloseTo(250);
    expect(areas[1].r).toBeCloseTo(225);
  });
});

describe("formatters", () => {
  it("mmss writes seconds as minutes and two-digit seconds, never below 0:00", () => {
    expect(mmss(245)).toBe("4:05");
    expect(mmss(59.9)).toBe("0:59");
    expect(mmss(-3)).toBe("0:00");
  });

  it("clockPHT writes the Philippine time of day", () => {
    expect(clockPHT(Date.UTC(2026, 1, 10, 0, 1))).toBe("08:01");
    expect(clockPHT(Date.UTC(2026, 1, 10, 16, 5))).toBe("00:05");
  });

  it("dayLabel names the weekday and date of a day index", () => {
    expect(dayLabel(0)).toBe("Tue 10 Feb");
    expect(dayLabel(4)).toBe("Sat 14 Feb");
  });

  it("shortPlayer shortens a human's id to 8 characters and leaves a bot's number alone", () => {
    expect(shortPlayer("e325a53a-1111-4222-8333-444455556666")).toBe("e325a53a");
    expect(shortPlayer("1042")).toBe("1042");
  });
});
