import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { emailOTP } from "better-auth/plugins";
import { OTP_MAX_ATTEMPTS, OTP_RESEND_SECONDS, OTP_TTL_MIN } from "@/lib/constants";
import { getEnv } from "@/lib/env";
import { getDb, schema } from "@/server/db";
import { sendOtpEmail } from "@/server/email/mailer";

type AuthInstance = ReturnType<typeof createBetterAuth>;

function createBetterAuth() {
  const env = getEnv();
  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema,
    }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 8,
    },
    user: {
      additionalFields: {
        kind: {
          type: "string",
          required: false,
          defaultValue: "candidate",
        },
        phone: {
          type: "string",
          required: false,
          defaultValue: "",
        },
        phoneHash: {
          type: "string",
          required: false,
          defaultValue: "",
        },
        designation: {
          type: "string",
          required: false,
        },
        isDemo: {
          type: "boolean",
          required: false,
          defaultValue: false,
        },
        deletionScheduledAt: {
          type: "date",
          required: false,
        },
        deletedAt: {
          type: "date",
          required: false,
        },
      },
    },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: OTP_TTL_MIN * 60,
        allowedAttempts: OTP_MAX_ATTEMPTS,
        storeOTP: "hashed",
        overrideDefaultEmailVerification: true,
        rateLimit: {
          window: OTP_RESEND_SECONDS,
          max: 1,
        },
        async sendVerificationOTP({ email, otp, type }) {
          const purpose =
            type === "forget-password" ? "password_reset" : "signup";
          await sendOtpEmail({ to: email, otp, purpose });
        },
      }),
      nextCookies(),
    ],
  });
}

let cachedAuth: AuthInstance | null = null;

/** Returns the singleton Better Auth server instance. */
export function getAuth(): AuthInstance {
  if (!cachedAuth) {
    cachedAuth = createBetterAuth();
  }
  return cachedAuth;
}
