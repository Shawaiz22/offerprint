import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("getEnv", () => {
  it("parses process.env once and returns the cached object", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("APP_URL", "http://localhost:4000");
    const { getEnv } = await import("./env");
    const first = getEnv();
    expect(first.APP_URL).toBe("http://localhost:4000");
    vi.stubEnv("APP_URL", "http://localhost:5000");
    expect(getEnv()).toBe(first);
  });

  it("throws on invalid configuration", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("APP_URL", "not a url");
    const { getEnv } = await import("./env");
    expect(() => getEnv()).toThrow(/APP_URL/);
  });
});
