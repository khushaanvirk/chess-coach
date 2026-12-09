import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CoachClientError,
  describeCoachError,
  requestReview,
  requestTrends,
} from "@/lib/coach/client";
import {
  COACH_MODELS,
  DEFAULT_COACH_MODEL,
  coachModelLabel,
  isCoachModel,
  toCoachModel,
} from "@/lib/coach/models";
import { getKnownUsernames } from "@/lib/coach/states";
import type { ReviewPacket } from "@/lib/coach/types";

const packet = {} as ReviewPacket;

const respond = (body: unknown, status = 200) =>
  vi.fn().mockResolvedValue({
    status,
    json: () =>
      body instanceof Error ? Promise.reject(body) : Promise.resolve(body),
  });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("coach API client", () => {
  it("returns data from a successful response and posts JSON", async () => {
    const fetchMock = respond({ ok: true, data: { costUsd: 0.04 } });
    vi.stubGlobal("fetch", fetchMock);

    const result = await requestReview({ packet, gameSans: [], model: "claude-opus-5-5" });

    expect(result).toEqual({ costUsd: 0.04 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/coach/review");
    expect(init.method).toBe("POST");
    expect(init.headers["Content-Type"]).toBe("application/json");
  });

  it("turns an API error envelope into a typed error", async () => {
    vi.stubGlobal(
      "fetch",
      respond({ ok: false, error: { code: "limit_reached", message: "x", resetsAt: 1 } }, 429)
    );

    const error = await requestTrends({ digests: [], model: "claude-opus-5-5" }).catch((e) => e);
    expect(error).toBeInstanceOf(CoachClientError);
    expect(error).toMatchObject({ code: "limit_reached", resetsAt: 1 });
  });

  it("reports an unreachable server as offline and a cancel as aborted", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(
      requestReview({ packet, gameSans: [], model: "claude-opus-5-5" })
    ).rejects.toMatchObject({ code: "offline" });

    const controller = new AbortController();
    controller.abort();
    await expect(
      requestReview({ packet, gameSans: [], model: "claude-opus-5-5" }, controller.signal)
    ).rejects.toMatchObject({ code: "aborted" });
  });

  it("handles a response that isn't JSON", async () => {
    vi.stubGlobal("fetch", respond(new SyntaxError("bad json"), 502));
    await expect(
      requestReview({ packet, gameSans: [], model: "claude-opus-5-5" })
    ).rejects.toMatchObject({ code: "failed" });
  });
});

describe("describeCoachError", () => {
  it.each([
    ["not_logged_in", /\/login/],
    ["limit_reached", /used up/],
    ["budget_exceeded", /safety cap/],
    ["invalid_output", /wrong shape/],
    ["offline", /npm run app/],
    ["aborted", /Cancelled/],
  ] as const)("explains %s in plain words", (code, pattern) => {
    expect(describeCoachError(new CoachClientError(code, "raw"))).toMatch(pattern);
  });

  it("mentions when the limit resets", () => {
    expect(
      describeCoachError(new CoachClientError("limit_reached", "raw", 1_790_000_000))
    ).toMatch(/resets/);
  });

  it("falls back to the message for other errors", () => {
    expect(describeCoachError(new CoachClientError("failed", "boom"))).toBe("boom");
    expect(describeCoachError(new Error("plain"))).toBe("plain");
    expect(describeCoachError("weird")).toBe("Something went wrong.");
  });
});

describe("getKnownUsernames", () => {
  it("reads Chesskit's stored username history", () => {
    const store: Record<string, string> = {
      "chesscom-username": JSON.stringify("Khushaan, other"),
      "lichess-username": "not json",
    };
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => store[k] ?? null } });

    expect(getKnownUsernames()).toEqual(["Khushaan", "other"]);
  });

  it("returns nothing outside the browser", () => {
    expect(getKnownUsernames()).toEqual([]);
  });
});

describe("isCoachModel", () => {
  it("accepts only the models on offer", () => {
    expect(isCoachModel("claude-opus-5-5")).toBe(true);
    expect(isCoachModel("gpt-9")).toBe(false);
    expect(isCoachModel(5)).toBe(false);
  });

  it("rejects a model this app used to offer, and names that every object has", () => {
    expect(isCoachModel("claude-opus-5")).toBe(false);
    expect(isCoachModel("claude-haiku-4-5")).toBe(false);
    expect(isCoachModel("toString")).toBe(false);
    expect(isCoachModel("constructor")).toBe(false);
  });
});

describe("toCoachModel", () => {
  it("keeps a model on offer", () => {
    for (const id of Object.keys(COACH_MODELS)) expect(toCoachModel(id)).toBe(id);
  });

  it("maps a saved model that was retired to the one that replaced it", () => {
    expect(toCoachModel("claude-opus-5")).toBe("claude-opus-5-5");
    expect(toCoachModel("claude-sonnet-5")).toBe("claude-sonnet-5-5");
    expect(toCoachModel("claude-haiku-4-5")).toBe("claude-haiku-5-5");
  });

  it("falls back to the default for anything else", () => {
    expect(toCoachModel("gpt-9")).toBe(DEFAULT_COACH_MODEL);
    expect(toCoachModel("toString")).toBe(DEFAULT_COACH_MODEL);
    expect(toCoachModel(undefined)).toBe(DEFAULT_COACH_MODEL);
  });

  it("only ever returns a model the server accepts", () => {
    for (const saved of ["claude-opus-5", "claude-sonnet-5", "claude-haiku-4-5", "x", null]) {
      expect(isCoachModel(toCoachModel(saved))).toBe(true);
    }
  });
});

describe("coachModelLabel", () => {
  it("names a model on offer, a retired one a saved review carries, and an unknown id", () => {
    expect(coachModelLabel("claude-opus-5-5")).toBe("Claude Opus 5.5 (best)");
    expect(coachModelLabel("claude-opus-5")).toBe("Claude Opus 5");
    expect(coachModelLabel("claude-haiku-4-5")).toBe("Claude Haiku 4.5");
    expect(coachModelLabel("some-future-model")).toBe("some-future-model");
    expect(coachModelLabel("toString")).toBe("toString");
  });
});

describe("coachModelAtom", () => {
  it("runs the replacement when the browser saved a retired model, and saves a new choice", async () => {
    const saved = new Map<string, string>([["coach-model", JSON.stringify("claude-sonnet-5")]]);
    const localStorage = {
      getItem: (k: string) => saved.get(k) ?? null,
      setItem: (k: string, v: string) => void saved.set(k, v),
      removeItem: (k: string) => void saved.delete(k),
    };
    vi.stubGlobal("window", { localStorage, addEventListener: () => {}, removeEventListener: () => {} });
    vi.stubGlobal("localStorage", localStorage);
    vi.resetModules();
    const { createStore } = await import("jotai");
    const { coachModelAtom } = await import("@/lib/coach/states");
    const store = createStore();
    const stop = store.sub(coachModelAtom, () => {});

    expect(store.get(coachModelAtom)).toBe("claude-sonnet-5-5");
    store.set(coachModelAtom, "claude-haiku-5-5");
    expect(store.get(coachModelAtom)).toBe("claude-haiku-5-5");
    expect(saved.get("coach-model")).toBe(JSON.stringify("claude-haiku-5-5"));
    stop();
  });
});
