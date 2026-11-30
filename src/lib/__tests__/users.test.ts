import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Meta } from "@/lib/data";
import type { ApiUserJourneys, ApiUsers } from "@/lib/users";

/** The Users page's answers (src/lib/users.ts). Each test gets a fresh module, so the tab's memory starts empty. */

let users: typeof import("@/lib/users");

beforeEach(async () => {
  vi.resetModules();
  users = await import("@/lib/users");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const MATCH_A = "e325a53a-1111-4222-8333-444455556666";
const MATCH_B = "29be90a4-aaaa-4bbb-8ccc-ddddeeeeffff";
const page = { total: 0, offset: 0, limit: 20000, complete: true, next: null, maps: ["AmbroseValley", "GrandRift", "Lockdown"] };

describe("usersOf", () => {
  it("names each column and keeps only the maps a user played in perMap", () => {
    const a: ApiUsers = {
      ...page,
      columns: ["user", "matches", "days", "firstDay", "lastDay", "kills", "loot", "byPlayer", "byBot", "byStorm", "alive", "seconds", "perMap"],
      rows: [["u1", 3, 2, "2026-02-11", "2026-02-13", 5, 7, 1, 1, 0, 1, 900, [1, 0, 2]]],
    };
    expect(users.usersOf(a)).toEqual([
      {
        id: "u1",
        matches: 3,
        days: 2,
        firstDay: "2026-02-11",
        lastDay: "2026-02-13",
        kills: 5,
        loot: 7,
        byPlayer: 1,
        byBot: 1,
        byStorm: 0,
        alive: 1,
        // an answer without the inferred columns reads them as 0
        extracted: 0,
        droppedOff: 0,
        fell: 0,
        seconds: 900,
        perMap: { AmbroseValley: 1, Lockdown: 2 },
      },
    ]);
  });
});

const JOURNEY_COLUMNS = ["u", "m", "j", "map", "start", "day", "outcome", "died", "seconds", "kills", "loot", "samples", "inferred"];
const journeysPage = (over: Partial<ApiUserJourneys>): ApiUserJourneys => ({
  ...page,
  outcomes: ["alive_at_last_sample", "killed_by_player", "killed_by_bot", "killed_by_storm"],
  inferred: ["none", "extracted", "dropped_off", "fell"],
  columns: JOURNEY_COLUMNS,
  rows: [],
  userIds: [],
  matchIds: [],
  ...over,
});

describe("userJourneysOf", () => {
  it("resolves the indexes into user ids, match ids, maps, outcomes and inferred ends", () => {
    const a = journeysPage({ userIds: ["u1"], matchIds: [MATCH_A], rows: [[0, 0, 4, 2, 1770700000, "2026-02-10", 0, 0, 300, 2, 6, 60, 1]] });
    expect(users.userJourneysOf(a)).toEqual([
      { user: "u1", matchId: MATCH_A, j: 4, map: "Lockdown", start: 1770700000000, day: "2026-02-10", outcome: "alive_at_last_sample", inferred: "extracted", died: 0, seconds: 300, kills: 2, loot: 6, samples: 60 },
    ]);
  });

  it("reads the inferred end as none when the answer has no inferred column", () => {
    const a = journeysPage({ columns: JOURNEY_COLUMNS.slice(0, -1), inferred: undefined, userIds: ["u1"], matchIds: [MATCH_A], rows: [[0, 0, 4, 2, 1770700000, "2026-02-10", 1, 1, 300, 2, 6, 60]] });
    expect(users.userJourneysOf(a)[0]).toMatchObject({ outcome: "killed_by_player", inferred: "none" });
  });
});

describe("getUserJourneys", () => {
  it("joins the pages and points every row into the joined user and match lists", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const second = new URL(url, "https://example.test").searchParams.get("offset") === "1";
        return Response.json(
          second
            ? journeysPage({ complete: true, userIds: ["u2", "u1"], matchIds: [MATCH_B], rows: [[1, 0, 0, 0, 0, "", 0, 0, 0, 0, 0, 0, 0], [0, 0, 1, 0, 0, "", 0, 0, 0, 0, 0, 0, 0]] })
            : journeysPage({ complete: false, next: 1, userIds: ["u1"], matchIds: [MATCH_A], rows: [[0, 0, 0, 0, 0, "", 0, 0, 0, 0, 0, 0, 0]] }),
        );
      }),
    );
    const all = await users.getUserJourneys("3.local");
    expect(users.userJourneysOf(all).map((x) => [x.user, x.matchId, x.j])).toEqual([
      ["u1", MATCH_A, 0],
      ["u1", MATCH_B, 0],
      ["u2", MATCH_B, 1],
    ]);
    expect(all).toMatchObject({ complete: true, next: null, userIds: ["u1", "u2"], matchIds: [MATCH_A, MATCH_B] });
  });

  it("asks for up to 200 users with a GET and POSTs a longer list", async () => {
    const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => Response.json(journeysPage({})));
    vi.stubGlobal("fetch", fetch);
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `user-${String(i).padStart(4, "0")}`);
    await users.getUserJourneys("3.local", ids(200));
    await users.getUserJourneys("3.local", ids(201));
    expect(fetch.mock.calls[0][1]).toBeUndefined();
    expect(fetch.mock.calls[1][0]).toBe("/api/users/journeys");
    expect(JSON.parse(String(fetch.mock.calls[1][1]?.body)).user).toHaveLength(201);
  });
});

describe("userJourneysKey", () => {
  it("is the same for the same users in any order or case", () => {
    expect(users.userJourneysKey("3", ["B", "a", "b"])).toBe(users.userJourneysKey("3", ["a", "b"]));
    expect(users.userJourneysKey("3")).toBe("user-journeys:3:all");
  });
});

describe("pickFor", () => {
  it("writes the pick of a map's journeys and leaves out journeys of other maps", () => {
    const meta = { mapById: { Lockdown: { matches: [{ id: MATCH_A }, { id: MATCH_B }] } } } as unknown as Meta;
    const pick = users.pickFor(meta, "Lockdown", [
      { matchId: MATCH_B, j: 3, map: "Lockdown" },
      { matchId: MATCH_A, j: 0 },
      { matchId: "0badc0de-0000-4000-8000-000000000000", j: 1, map: "GrandRift" },
    ]);
    expect(pick).toBe("29be90a4.3,e325a53a.0");
  });
});
