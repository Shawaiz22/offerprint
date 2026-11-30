import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

const validProdEnv: Record<string, string> = {
  NODE_ENV: "production",
  APP_URL: "https://offerprint.example",
  DATABASE_URL: "postgres://user:pass@host/db",
  BETTER_AUTH_SECRET: "0123456789abcdef0123456789abcdef",
  BETTER_AUTH_URL: "https://offerprint.example",
  GEMINI_API_KEY: "test-gemini-key",
  GEMINI_MODEL: "gemini-2.5-flash",
  GEMINI_FALLBACK_MODEL: "gemini-2.5-flash-lite",
  SMTP_HOST: "smtp.gmail.com",
  SMTP_PORT: "587",
  SMTP_USER: "noreply@offerprint.example",
  SMTP_PASS: "app-password",
  MAIL_FROM: "Offerprint <noreply@offerprint.example>",
  QSTASH_TOKEN: "qstash-token",
  QSTASH_CURRENT_SIGNING_KEY: "qstash-current-key",
  QSTASH_NEXT_SIGNING_KEY: "qstash-next-key",
  UPSTASH_REDIS_REST_URL: "https://redis.upstash.io",
  UPSTASH_REDIS_REST_TOKEN: "redis-token",
  OFFERPRINT_SIGNING_PRIVATE_KEY: "private-key-base64",
  OFFERPRINT_SIGNING_PUBLIC_KEY: "public-key-base64",
  DOCUMENT_ENCRYPTION_KEY: "encryption-key-base64",
  PHONE_HASH_PEPPER: "pepper-base64",
  CRON_SECRET: "cron-secret-value",
};

describe("parseEnv", () => {
  it("accepts a complete production environment", () => {
    const parsed = parseEnv(validProdEnv);
    expect(parsed.NODE_ENV).toBe("production");
    expect(parsed.SMTP_PORT).toBe(587);
    expect(parsed.APP_URL).toBe("https://offerprint.example");
  });

  it("fails fast in production when required keys are missing", () => {
    const missingDb = { ...validProdEnv };
    delete missingDb.DATABASE_URL;

    expect(() => parseEnv(missingDb)).toThrowError(/DATABASE_URL/);
  });

  it("fails in production when URLs or ports are invalid", () => {
    expect(() =>
      parseEnv({ ...validProdEnv, APP_URL: "not-a-url", SMTP_PORT: "99999" }),
    ).toThrowError(/APP_URL/);
  });

  it("does not leak secret values in error messages", () => {
    const bad = { ...validProdEnv, GEMINI_API_KEY: "" };
    try {
      parseEnv(bad);
      expect.fail("Expected parseEnv to throw");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      expect(message).not.toContain(validProdEnv.BETTER_AUTH_SECRET);
      expect(message).not.toContain(validProdEnv.DATABASE_URL);
    }
  });

  it("allows minimal defaults in development and test", () => {
    const dev = parseEnv({ NODE_ENV: "test" });
    expect(dev.NODE_ENV).toBe("test");
    expect(dev.APP_URL).toBe("http://localhost:3000");
    expect(dev.SMTP_PORT).toBe(587);
  });
});

describe("parseEnv optional admin fields", () => {
  it("treats blank optional email and password as unset", () => {
    const parsed = parseEnv({ ...validProdEnv, PLATFORM_ADMIN_EMAIL: " ", DEMO_PASSWORD: "" });
    expect(parsed.PLATFORM_ADMIN_EMAIL).toBeUndefined();
    expect(parsed.DEMO_PASSWORD).toBeUndefined();
  });
  it("rejects a malformed admin email or short password", () => {
    expect(() => parseEnv({ ...validProdEnv, PLATFORM_ADMIN_EMAIL: "nope" })).toThrow(/PLATFORM_ADMIN_EMAIL/);
    expect(() => parseEnv({ ...validProdEnv, PLATFORM_ADMIN_PASSWORD: "short" })).toThrow(/PLATFORM_ADMIN_PASSWORD/);
  });
});
