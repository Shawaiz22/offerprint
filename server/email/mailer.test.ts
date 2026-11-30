import { beforeEach, describe, expect, it, vi } from "vitest";

const mockSendMail = vi.fn();
const mockCreateTransport = vi.fn(() => ({ sendMail: mockSendMail }));
const mockGetEnv = vi.fn();

vi.mock("nodemailer", () => ({
  default: { createTransport: (...args: unknown[]) => mockCreateTransport(...(args as [])) },
}));
vi.mock("@/lib/env", () => ({ getEnv: () => mockGetEnv() }));

const configured = {
  SMTP_HOST: "smtp.example",
  SMTP_PORT: 587,
  SMTP_USER: "sender@example.com",
  SMTP_PASS: "secret",
  MAIL_FROM: "Offerprint <no-reply@example.com>",
};

describe("mailer", () => {
  beforeEach(() => {
    vi.resetModules();
    mockSendMail.mockReset();
    mockCreateTransport.mockClear();
    mockGetEnv.mockReset();
  });

  it("refuses to send when SMTP is not configured", async () => {
    mockGetEnv.mockReturnValue({ ...configured, SMTP_HOST: "" });
    const { sendEmail } = await import("./mailer");
    await expect(sendEmail({ to: "a@b.com", subject: "s", text: "t" })).rejects.toThrow(
      "SMTP is not configured",
    );
    expect(mockCreateTransport).not.toHaveBeenCalled();
  });

  it("sends with MAIL_FROM and reuses the transporter", async () => {
    mockGetEnv.mockReturnValue(configured);
    const { sendEmail } = await import("./mailer");
    await sendEmail({ to: "a@b.com", subject: "Hi", text: "Body" });
    await sendEmail({ to: "c@d.com", subject: "Hi2", text: "Body2" });
    expect(mockCreateTransport).toHaveBeenCalledTimes(1);
    expect(mockCreateTransport).toHaveBeenCalledWith(
      expect.objectContaining({ host: "smtp.example", port: 587, secure: false }),
    );
    expect(mockSendMail).toHaveBeenNthCalledWith(1, {
      from: configured.MAIL_FROM,
      to: "a@b.com",
      subject: "Hi",
      text: "Body",
    });
  });

  it("falls back to the SMTP user as sender and uses TLS on port 465", async () => {
    mockGetEnv.mockReturnValue({ ...configured, MAIL_FROM: "", SMTP_PORT: 465 });
    const { sendEmail } = await import("./mailer");
    await sendEmail({ to: "a@b.com", subject: "s", text: "t" });
    expect(mockCreateTransport).toHaveBeenCalledWith(expect.objectContaining({ secure: true }));
    expect(mockSendMail).toHaveBeenCalledWith(expect.objectContaining({ from: "sender@example.com" }));
  });

  it.each([
    ["signup", "complete your Offerprint signup"],
    ["extra_email", "verify your extra email"],
    ["password_reset", "reset your password"],
    ["admin_invite", "accept your organization admin invite"],
  ] as const)("sends an OTP email for %s", async (purpose, phrase) => {
    mockGetEnv.mockReturnValue(configured);
    const { sendOtpEmail } = await import("./mailer");
    await sendOtpEmail({ to: "a@b.com", otp: "123456", purpose });
    const sent = mockSendMail.mock.calls[0]?.[0];
    expect(sent.subject).toBe("Your Offerprint code: 123456");
    expect(sent.text).toContain(phrase);
    expect(sent.text).toContain("123456");
  });
});
