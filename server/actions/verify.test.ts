import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { checkCtcMatchAction } from "./verify";

let fake = createFakeDb();
const mocks = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  headerValues: new Map<string, string>(),
}));

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/rate-limit", () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock("next/headers", () => ({
  headers: async () => ({ get: (name: string) => mocks.headerValues.get(name) ?? null }),
}));

const TOKEN = "tok_abcdefghij1234";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

describe("checkCtcMatchAction", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.headerValues.clear();
    mocks.checkRateLimit.mockResolvedValue({ allowed: true });
  });

  it("rejects malformed input before touching the rate limiter or the database", async () => {
    const res = await checkCtcMatchAction(null, form({ verifyToken: "short", annualCtc: "950000" }));
    expect(res).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    const decimal = await checkCtcMatchAction(null, form({ verifyToken: TOKEN, annualCtc: "950000.5" }));
    expect(decimal).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
    expect(fake.history).toHaveLength(0);
  });

  it("limits by client IP and by token, using the first forwarded address", async () => {
    mocks.headerValues.set("x-forwarded-for", "203.0.113.9, 10.0.0.1");
    fake.queue([{ annualCtc: 950000, verificationStatus: "Verified" }]);
    await checkCtcMatchAction(null, form({ verifyToken: TOKEN, annualCtc: "950000" }));
    expect(mocks.checkRateLimit).toHaveBeenCalledWith("ctcCheck", "ip:203.0.113.9");
    expect(mocks.checkRateLimit).toHaveBeenCalledWith("ctcCheck", `tok:${TOKEN}`);
  });

  it("falls back to x-real-ip, then to unknown", async () => {
    mocks.headerValues.set("x-real-ip", "198.51.100.4");
    await checkCtcMatchAction(null, form({ verifyToken: TOKEN, annualCtc: "1" }));
    expect(mocks.checkRateLimit).toHaveBeenCalledWith("ctcCheck", "ip:198.51.100.4");

    mocks.headerValues.clear();
    await checkCtcMatchAction(null, form({ verifyToken: TOKEN, annualCtc: "1" }));
    expect(mocks.checkRateLimit).toHaveBeenCalledWith("ctcCheck", "ip:unknown");
  });

  it("blocks when either bucket is exhausted without querying the offer", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({ allowed: true }).mockResolvedValueOnce({ allowed: false });
    const res = await checkCtcMatchAction(null, form({ verifyToken: TOKEN, annualCtc: "950000" }));
    expect(res).toMatchObject({ ok: false, error: { code: "RATE_LIMITED" } });
    expect(fake.history).toHaveLength(0);
  });

  it("returns Match only when the entered CTC equals the stored CTC", async () => {
    fake.queue([{ annualCtc: 950000, verificationStatus: "Verified" }]);
    expect(await checkCtcMatchAction(null, form({ verifyToken: TOKEN, annualCtc: "950000" }))).toEqual({
      ok: true,
      data: { result: "Match" },
    });
    fake.queue([{ annualCtc: 950000, verificationStatus: "Verified" }]);
    expect(await checkCtcMatchAction(null, form({ verifyToken: TOKEN, annualCtc: "900000" }))).toEqual({
      ok: true,
      data: { result: "No match" },
    });
  });

  it("answers No match for an unknown token so it never reveals which tokens exist", async () => {
    fake.queue([]);
    expect(await checkCtcMatchAction(null, form({ verifyToken: TOKEN, annualCtc: "950000" }))).toEqual({
      ok: true,
      data: { result: "No match" },
    });
  });
});
