import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { getEnv } from "@/lib/env";

let cachedTransporter: Transporter | null = null;

function getTransporter(): Transporter {
  if (cachedTransporter) {
    return cachedTransporter;
  }
  const env = getEnv();
  cachedTransporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
    },
  });
  return cachedTransporter;
}

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
}

/** Sends a plain-text transactional email using Gmail SMTP. */
export async function sendEmail(input: SendEmailInput): Promise<void> {
  const env = getEnv();
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) {
    throw new Error("SMTP is not configured");
  }
  const transporter = getTransporter();
  await transporter.sendMail({
    from: env.MAIL_FROM || env.SMTP_USER,
    to: input.to,
    subject: input.subject,
    text: input.text,
  });
}

/** Sends a 6-digit OTP email for signup, extra email verification, or password reset. */
export async function sendOtpEmail(params: {
  to: string;
  otp: string;
  purpose: "signup" | "extra_email" | "password_reset" | "admin_invite";
}): Promise<void> {
  const purposeLabel =
    params.purpose === "password_reset"
      ? "reset your password"
      : params.purpose === "extra_email"
        ? "verify your extra email"
        : params.purpose === "admin_invite"
          ? "accept your organization admin invite"
          : "complete your Offerprint signup";

  await sendEmail({
    to: params.to,
    subject: `Your Offerprint code: ${params.otp}`,
    text: [
      `Use this 6-digit code to ${purposeLabel}:`,
      "",
      params.otp,
      "",
      "This code expires in 10 minutes. If you did not request it, you can ignore this email.",
    ].join("\n"),
  });
}
