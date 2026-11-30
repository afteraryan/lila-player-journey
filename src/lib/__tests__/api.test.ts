import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ScopeLike } from "@/lib/api";
import { emptyFilter, GET_EXCL_MAX, PICK_GET_MAX, type Filter } from "@/lib/filter";

/**
 * The tab's memory of answers (src/lib/api.ts): one request per URL, failures forgotten, bounded to 600
 * answers with the least recently used dropped first, never a request on its way and never /api/meta.
 * Each test gets a fresh module, so the memory starts empty.
 */

let api: typeof import("@/lib/api");

beforeEach(async () => {
  vi.resetModules();
  api = await import("@/lib/api");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** a load the test resolves or rejects by hand */
function deferred<T>() {
  let resolve!: (v: T) => void, reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

/** fetch replaced by a stub that answers each request with what `answer` returns */
function stubFetch(answer: (url: string, init?: RequestInit) => Response) {
  const fetch = vi.fn(async (url: string, init?: RequestInit) => answer(url, init));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("remember", () => {
  it("shares one request between everyone who asks for the same key while it is on its way", async () => {
    const d = deferred<string>();
    const load = vi.fn(() => d.promise);
    const first = api.remember("k", load);
    const second = api.remember("k", load);
    d.resolve("answer");
    expect(await first).toBe("answer");
    expect(await second).toBe("answer");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("answers from memory once the answer has arrived", async () => {
    await api.remember("k", async () => "answer");
    const load = vi.fn(async () => "again");
    expect(await api.remember("k", load)).toBe("answer");
    expect(load).not.toHaveBeenCalled();
  });

  it("forgets a failed load, so the next ask tries again", async () => {
    await expect(api.remember("k", async () => Promise.reject(new Error("offline")))).rejects.toThrow("offline");
    expect(api.asked("k")).toBe(false);
    expect(await api.remember("k", async () => "answer")).toBe("answer");
  });
});

describe("peek and asked", () => {
  it("peek gives nothing while the request is on its way, and asked is already true", async () => {
    const d = deferred<number>();
    const p = api.remember("k", () => d.promise);
    expect(api.asked("k")).toBe(true);
    expect(api.peek("k")).toBeUndefined();
    d.resolve(42);
    await p;
    expect(api.peek("k")).toBe(42);
  });

  it("asked is false for a key nobody asked for", () => {
    expect(api.asked("never")).toBe(false);
  });
});

describe("keep", () => {
  it("makes a worked-out value visible to peek and remember at once", async () => {
    api.keep("sum", 7);
    expect(api.peek("sum")).toBe(7);
    const load = vi.fn(async () => 0);
    expect(await api.remember("sum", load)).toBe(7);
    expect(load).not.toHaveBeenCalled();
  });
});

describe("prefetch", () => {
  it("starts the request the real ask then shares", async () => {
    const d = deferred<string>();
    const load = vi.fn(() => d.promise);
    api.prefetch("k", load);
    const real = api.remember("k", load);
    d.resolve("answer");
    expect(await real).toBe("answer");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("swallows a failure and leaves the key free for the real ask to try again", async () => {
    const d = deferred<string>();
    api.prefetch("k", () => d.promise);
    d.reject(new Error("offline"));
    await new Promise((settled) => setTimeout(settled, 0));
    expect(api.asked("k")).toBe(false);
  });
});

describe("the memory's size limit", () => {
  const LIMIT = 600;
  const fill = (from: number, to: number) => {
    for (let i = from; i < to; i++) api.keep(`k${i}`, i);
  };

  it("drops the least recently kept answer past 600 answers", () => {
    fill(0, LIMIT + 1);
    expect(api.asked("k0")).toBe(false);
    expect(api.asked("k1")).toBe(true);
    expect(api.asked(`k${LIMIT}`)).toBe(true);
  });

  it("counts a peek as a use, so a recently read answer is kept", () => {
    fill(0, LIMIT);
    api.peek("k0");
    fill(LIMIT, LIMIT + 1);
    expect(api.asked("k0")).toBe(true);
    expect(api.asked("k1")).toBe(false);
  });

  it("never drops a request that is still on its way", () => {
    api.remember("slow", () => new Promise(() => {}));
    fill(0, LIMIT);
    expect(api.asked("slow")).toBe(true);
    expect(api.asked("k0")).toBe(false);
  });

  it("never drops /api/meta", async () => {
    await api.remember("/api/meta", async () => ({ v: "3.local" }));
    fill(0, LIMIT);
    expect(api.asked("/api/meta")).toBe(true);
    expect(api.asked("k0")).toBe(false);
  });
});

describe("getJson", () => {
  it("fetches a URL once and answers later asks from memory", async () => {
    const fetch = stubFetch(() => Response.json({ maps: [] }));
    expect(await api.getJson("/api/meta")).toEqual({ maps: [] });
    expect(await api.getJson("/api/meta")).toEqual({ maps: [] });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("turns an error answer into an ApiError with the server's message and status, and asks again next time", async () => {
    const fetch = stubFetch(() => Response.json({ error: "No map with that id." }, { status: 404 }));
    const failed = api.getJson("/api/matches?map=Nowhere");
    await expect(failed).rejects.toBeInstanceOf(api.ApiError);
    await expect(failed).rejects.toMatchObject({ message: "No map with that id.", status: 404 });
    await api.getJson("/api/matches?map=Nowhere").catch(() => {});
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("reports status 0 when the request did not reach the server", async () => {
    stubFetch(() => {
      throw new TypeError("Failed to fetch");
    });
    await expect(api.getJson("/api/meta")).rejects.toMatchObject({ status: 0, message: "Could not reach the server. Check the connection." });
  });
});

describe("askRoute", () => {
  const excluding = (n: number): Filter => ({ ...emptyFilter("Lockdown"), excl: Array.from({ length: n }, (_, i) => i.toString(16).padStart(8, "0")) });

  it(`asks with a GET of the canonical URL up to ${GET_EXCL_MAX} excluded matches`, async () => {
    const fetch = stubFetch(() => Response.json({}));
    const f = excluding(GET_EXCL_MAX);
    await api.askRoute("heatmap", f, { layers: "kills" }, "3.local");
    expect(fetch).toHaveBeenCalledWith(api.routeUrl("heatmap", f, { layers: "kills" }, "3.local"), undefined);
  });

  it("POSTs the same parameters as JSON above that, and keeps the answer under the canonical URL", async () => {
    const fetch = stubFetch(() => Response.json({ total: 1 }));
    const f = excluding(GET_EXCL_MAX + 1);
    await api.askRoute("heatmap", f, { layers: "kills", cap: 5000, empty: "" }, "3.local");

    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("/api/heatmap");
    expect(init?.method).toBe("POST");
    const body = JSON.parse(String(init?.body));
    expect(body).toEqual({ map: "Lockdown", excl: f.excl, layers: "kills", cap: "5000" });

    expect(api.peek(api.routeUrl("heatmap", f, { layers: "kills", cap: 5000 }, "3.local"))).toEqual({ total: 1 });
  });
});

describe("askRoute with picked journeys", () => {
  const pick = (n: number) => Array.from({ length: n }, (_, i) => `${i.toString(16).padStart(8, "0")}.0`).join(",");

  it(`asks with a GET up to ${PICK_GET_MAX} picked journeys and POSTs above that`, async () => {
    const fetch = stubFetch(() => Response.json({}));
    const f = emptyFilter("Lockdown");
    await api.askRoute("journeys", f, { pick: pick(PICK_GET_MAX) }, "3.local");
    await api.askRoute("journeys", f, { pick: pick(PICK_GET_MAX + 1) }, "3.local");
    const [getCall, postCall] = fetch.mock.calls;
    expect(getCall[0]).toBe(api.routeUrl("journeys", f, { pick: pick(PICK_GET_MAX) }, "3.local"));
    expect(postCall[0]).toBe("/api/journeys");
    expect(JSON.parse(String(postCall[1]?.body))).toEqual({ map: "Lockdown", pick: pick(PICK_GET_MAX + 1) });
  });
});

describe("routeUrl", () => {
  it("is the route's path with the canonical query and the version", () => {
    const f: Filter = { ...emptyFilter("Lockdown"), humans: [2, null] };
    expect(api.routeUrl("events", f, { actor: "bot" }, "3.local")).toBe("/api/events?map=Lockdown&humans=2-&actor=bot&v=3.local");
  });
});

describe("getAllMatches", () => {
  it("follows the pages until the list is complete", async () => {
    const fetch = stubFetch((url) => {
      const offset = new URL(url, "https://example.test").searchParams.get("offset");
      return Response.json(
        offset === null
          ? { total: 3, complete: false, next: 2, columns: ["id"], rows: [["a"], ["b"]] }
          : { total: 3, complete: true, next: null, columns: ["id"], rows: [["c"]] },
      );
    });
    const all = await api.getAllMatches("Lockdown", "3.local");
    expect(all.rows).toEqual([["a"], ["b"], ["c"]]);
    expect(all).toMatchObject({ complete: true, next: null });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe("versionOf", () => {
  const meta = (v: string | undefined, version: number | null) => ({ v, version, timeZone: "Asia/Manila", maps: [], localDays: [] });

  it("prefers v, falls back to the bare version of an older server, and is empty before the first load", () => {
    expect(api.versionOf(meta("3.dpl_abc", 3))).toBe("3.dpl_abc");
    expect(api.versionOf(meta(undefined, 3))).toBe("3");
    expect(api.versionOf(meta(undefined, null))).toBe("");
  });
});

describe("filterOf, the website's Scope as an API filter (docs/API.md)", () => {
  const ids = ["e325a53a-1111-4222-8333-444455556666", "29be90a4-aaaa-4bbb-8ccc-ddddeeeeffff"];
  const scope = (over: Partial<ScopeLike> = {}): ScopeLike => ({
    map: "Lockdown",
    days: [true, true, true, true, true],
    hum: [0, 20],
    bot: [0, 20],
    dur: [0, 900],
    excl: [],
    match: null,
    ...over,
  });

  it("gives the empty filter when every day is ticked and every slider is at its ends", () => {
    expect(api.filterOf(scope(), ids, 20, 900)).toEqual(emptyFilter("Lockdown"));
  });

  it("lists the ticked days as dates from 10 Feb 2026", () => {
    expect(api.filterOf(scope({ days: [true, false, true, false, false] }), ids, 20, 900).days).toEqual(["2026-02-10", "2026-02-12"]);
  });

  it("reads a slider at its top as no upper limit", () => {
    const f = api.filterOf(scope({ hum: [2, 20], bot: [0, 5], dur: [60, 900] }), ids, 20, 900);
    expect([f.humans, f.bots, f.dur]).toEqual([
      [2, null],
      [0, 5],
      [60, null],
    ]);
  });

  it("excludes matches by short id and drops ids that are not on the map", () => {
    expect(api.filterOf(scope({ excl: [ids[1], "gone-0000"] }), ids, 20, 900).excl).toEqual(["29be90a4"]);
  });

  it("asks for one match only when that match is on the map", () => {
    expect(api.filterOf(scope({ match: ids[0], hum: [2, 20] }), ids, 20, 900)).toEqual({ ...emptyFilter("Lockdown"), match: ids[0] });
    expect(api.filterOf(scope({ match: "not-on-this-map" }), ids, 20, 900).match).toBeNull();
  });
});
