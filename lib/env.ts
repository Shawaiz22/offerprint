import "server-only";
import { z } from "zod";

const nonEmpty = z.string().min(1);
const urlString = z.string().url();
const portNumber = z.coerce.number().int().min(1).max(65535);

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const optionalEmail = z.preprocess(emptyToUndefined, z.string().email().optional());
const optionalPassword = z.preprocess(emptyToUndefined, z.string().min(8).optional());

const productionEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: urlString,
  DATABASE_URL: nonEmpty,
  BETTER_AUTH_SECRET: z.string().min(16),
  BETTER_AUTH_URL: urlString,
  GEMINI_API_KEY: nonEmpty,
  GEMINI_MODEL: nonEmpty,
  GEMINI_FALLBACK_MODEL: nonEmpty,
  SMTP_HOST: nonEmpty,
  SMTP_PORT: portNumber,
  SMTP_USER: nonEmpty,
  SMTP_PASS: nonEmpty,
  MAIL_FROM: nonEmpty,
  QSTASH_URL: urlString.default("https://qstash.upstash.io"),
  QSTASH_TOKEN: nonEmpty,
  QSTASH_CURRENT_SIGNING_KEY: nonEmpty,
  QSTASH_NEXT_SIGNING_KEY: nonEmpty,
  UPSTASH_REDIS_REST_URL: urlString,
  UPSTASH_REDIS_REST_TOKEN: nonEmpty,
  OFFERPRINT_SIGNING_PRIVATE_KEY: nonEmpty,
  OFFERPRINT_SIGNING_PUBLIC_KEY: nonEmpty,
  DOCUMENT_ENCRYPTION_KEY: nonEmpty,
  PHONE_HASH_PEPPER: nonEmpty,
  CRON_SECRET: z.string().min(12),
  PLATFORM_ADMIN_EMAIL: optionalEmail,
  PLATFORM_ADMIN_PASSWORD: optionalPassword,
  DEMO_PASSWORD: optionalPassword,
});

const nonProductionEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: urlString.default("http://localhost:3000"),
  DATABASE_URL: z.string().default(""),
  BETTER_AUTH_SECRET: z.string().default("dev-secret-placeholder-32-chars!!"),
  BETTER_AUTH_URL: urlString.default("http://localhost:3000"),
  GEMINI_API_KEY: z.string().default(""),
  GEMINI_MODEL: z.string().default(""),
  GEMINI_FALLBACK_MODEL: z.string().default(""),
  SMTP_HOST: z.string().default(""),
  SMTP_PORT: portNumber.default(587),
  SMTP_USER: z.string().default(""),
  SMTP_PASS: z.string().default(""),
  MAIL_FROM: z.string().default(""),
  QSTASH_URL: z.string().default("https://qstash.upstash.io"),
  QSTASH_TOKEN: z.string().default(""),
  QSTASH_CURRENT_SIGNING_KEY: z.string().default(""),
  QSTASH_NEXT_SIGNING_KEY: z.string().default(""),
  UPSTASH_REDIS_REST_URL: z.string().default(""),
  UPSTASH_REDIS_REST_TOKEN: z.string().default(""),
  OFFERPRINT_SIGNING_PRIVATE_KEY: z.string().default(""),
  OFFERPRINT_SIGNING_PUBLIC_KEY: z.string().default(""),
  DOCUMENT_ENCRYPTION_KEY: z.string().default(""),
  PHONE_HASH_PEPPER: z.string().default(""),
  CRON_SECRET: z.string().default(""),
  PLATFORM_ADMIN_EMAIL: z.string().optional(),
  PLATFORM_ADMIN_PASSWORD: z.string().optional(),
  DEMO_PASSWORD: z.string().optional(),
});

export type AppEnv = z.infer<typeof productionEnvSchema>;

/** Validates and parses environment variables, failing fast in production. */
export function parseEnv(raw: Record<string, string | undefined>): AppEnv {
  const isProd = raw.NODE_ENV === "production";
  const schema = isProd ? productionEnvSchema : nonProductionEnvSchema;
  const parsed = schema.safeParse(raw);

  if (!parsed.success) {
    const fields = parsed.error.issues
      .map((issue) => issue.path.join(".") || "unknown")
      .join(", ");
    throw new Error(`Invalid environment configuration for: ${fields}`);
  }

  return parsed.data;
}

let cachedEnv: AppEnv | null = null;

/** Returns the validated server environment configuration. */
export function getEnv(): AppEnv {
  if (cachedEnv) {
    return cachedEnv;
  }
  cachedEnv = parseEnv(process.env);
  return cachedEnv;
}
