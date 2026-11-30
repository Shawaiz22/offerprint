import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockGetEnv = vi.fn();
const mockLimit = vi.fn();
const mockSlidingWindow = vi.fn((requests: number, window: string) => ({ requests, window }));
const mockRatelimitCtor = vi.fn();
const mockRedisCtor = vi.fn();

vi.mock("@/lib/env", () => ({ getEnv: () => mockGetEnv() }));
vi.mock("@upstash/redis", () => ({
  Redis: class {
    constructor(opts: unknown) {
      mockRedisCtor(opts);
    }
  },
}));
vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class {
    static slidingWindow = mockSlidingWindow;
    constructor(opts: unknown) {
      mockRatelimitCtor(opts);
    }
    limit = mockLimit;
  },
}));

describe("checkRateLimit without Redis", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    mockGetEnv.mockReturnValue({});
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("allows up to the bucket limit then blocks, per identifier", async () => {
    const { checkRateLimit } = await import("./rate-limit");
    for (let i = 0; i < 3; i += 1) {
      expect(await checkRateLimit("otpSend", "a@b.com")).toEqual({ allowed: true });
    }
    expect(await checkRateLimit("otpSend", "a@b.com")).toEqual({ allowed: false });
    expect(await checkRateLimit("otpSend", "other@b.com")).toEqual({ allowed: true });
    expect(mockRedisCtor).not.toHaveBeenCalled();
  });

  it("allows again once the window has passed", async () => {
    const { checkRateLimit } = await import("./rate-limit");
    for (let i = 0; i < 3; i += 1) {
      await checkRateLimit("otpSend", "x");
    }
    expect((await checkRateLimit("otpSend", "x")).allowed).toBe(false);
    vi.advanceTimersByTime(10 * 60_000 + 1);
    expect((await checkRateLimit("otpSend", "x")).allowed).toBe(true);
  });

  it("treats URL-only Redis config as unconfigured", async () => {
    mockGetEnv.mockReturnValue({ UPSTASH_REDIS_REST_URL: "https://r.example" });
    const { checkRateLimit } = await import("./rate-limit");
    expect((await checkRateLimit("login", "u")).allowed).toBe(true);
    expect(mockRedisCtor).not.toHaveBeenCalled();
  });
});

describe("checkRateLimit with Redis", () => {
  beforeEach(() => {
    vi.resetModules();
    mockLimit.mockReset();
    mockRatelimitCtor.mockClear();
    mockRedisCtor.mockClear();
    mockSlidingWindow.mockClear();
    mockGetEnv.mockReturnValue({
      UPSTASH_REDIS_REST_URL: "https://r.example",
      UPSTASH_REDIS_REST_TOKEN: "tok",
    });
  });

  it("uses the Upstash limiter, caching client and limiter per bucket", async () => {
    mockLimit.mockResolvedValueOnce({ success: true }).mockResolvedValueOnce({ success: false });
    const { checkRateLimit } = await import("./rate-limit");
    expect(await checkRateLimit("signup", "1.1.1.1")).toEqual({ allowed: true });
    expect(await checkRateLimit("signup", "1.1.1.1")).toEqual({ allowed: false });
    expect(mockRedisCtor).toHaveBeenCalledTimes(1);
    expect(mockRedisCtor).toHaveBeenCalledWith({ url: "https://r.example", token: "tok" });
    expect(mockRatelimitCtor).toHaveBeenCalledTimes(1);
    expect(mockSlidingWindow).toHaveBeenCalledWith(5, "10 m");
    expect(mockRatelimitCtor).toHaveBeenCalledWith(
      expect.objectContaining({ prefix: "offerprint:rl:signup" }),
    );
  });

  it("falls back to the in-memory limiter when Redis errors", async () => {
    mockLimit.mockRejectedValue(new Error("redis down"));
    const { checkRateLimit } = await import("./rate-limit");
    for (let i = 0; i < 5; i += 1) {
      expect((await checkRateLimit("ctcCheck", "ip")).allowed).toBe(true);
    }
    expect((await checkRateLimit("ctcCheck", "ip")).allowed).toBe(false);
  });
});
