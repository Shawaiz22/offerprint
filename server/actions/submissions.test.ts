import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { payloadsOf } from "@/tests/helpers/db-payloads";
import { makeSessionContext } from "@/tests/helpers/session-context";
import { inviteHrForSubmissionAction, retryExplanationAction } from "./submissions";

let fake = createFakeDb();
const mocks = vi.hoisted(() => ({
  getSessionContext: vi.fn(),
  explainChecksWithAi: vi.fn(),
  sendEmail: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/auth/guards", () => ({ getSessionContext: mocks.getSessionContext }));
vi.mock("@/lib/ai/client", () => ({ explainChecksWithAi: mocks.explainChecksWithAi }));
vi.mock("@/server/email/mailer", () => ({ sendEmail: mocks.sendEmail }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ APP_URL: "https://offerprint.test/" }) }));

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

describe("retryExplanationAction", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.getSessionContext.mockResolvedValue(makeSessionContext());
  });

  it("requires a session", async () => {
    mocks.getSessionContext.mockResolvedValueOnce(null);
    expect(await retryExplanationAction(form({ submissionId: "s1" }))).toMatchObject({
      ok: false,
      error: { code: "UNAUTHENTICATED" },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("does not explain submissions that belong to someone else", async () => {
    fake.queue([]);
    expect(await retryExplanationAction(form({ submissionId: "s1" }))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(mocks.explainChecksWithAi).not.toHaveBeenCalled();
  });

  it("sends the stored checks and status to Gemini and saves the explanation", async () => {
    const checks = [{ code: "DOMAIN_MISMATCH", strength: "strong", passed: false, detail: "Domain differs", evidenceIds: ["x"] }];
    fake.queue([{ sub: { checks, fieldResults: { role: "mismatch" } }, off: { verificationStatus: "Rejected" } }]);
    const explanation = { headline: "Needs review", explanation: "Domain differs.", nextSteps: [] };
    mocks.explainChecksWithAi.mockResolvedValueOnce({ ok: true, data: explanation });

    expect(await retryExplanationAction(form({ submissionId: "s1" }))).toEqual({ ok: true, data: null });
    expect(mocks.explainChecksWithAi).toHaveBeenCalledWith({
      verificationStatus: "Rejected",
      checks: [{ code: "DOMAIN_MISMATCH", strength: "strong", passed: false, detail: "Domain differs" }],
      fieldResults: { role: "mismatch" },
    });
    expect(payloadsOf(fake, "update")).toEqual([{ explanation }]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/submissions/s1");
  });

  it("tolerates missing stored checks", async () => {
    fake.queue([{ sub: { checks: null, fieldResults: null }, off: { verificationStatus: "Pending Verification" } }]);
    mocks.explainChecksWithAi.mockResolvedValueOnce({ ok: true, data: {} });
    await retryExplanationAction(form({ submissionId: "s1" }));
    expect(mocks.explainChecksWithAi).toHaveBeenCalledWith(
      expect.objectContaining({ checks: [], fieldResults: {} }),
    );
  });

  it("returns the AI error and saves nothing when Gemini fails", async () => {
    fake.queue([{ sub: { checks: [], fieldResults: {} }, off: { verificationStatus: "Rejected" } }]);
    mocks.explainChecksWithAi.mockResolvedValueOnce({ ok: false, error: { code: "AI_UNAVAILABLE", message: "Try again." } });
    expect(await retryExplanationAction(form({ submissionId: "s1" }))).toEqual({
      ok: false,
      error: { code: "AI_UNAVAILABLE", message: "Try again." },
    });
    expect(payloadsOf(fake, "update")).toHaveLength(0);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("inviteHrForSubmissionAction", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.getSessionContext.mockResolvedValue(makeSessionContext());
    mocks.sendEmail.mockResolvedValue(undefined);
  });

  it("denies non-candidates", async () => {
    mocks.getSessionContext.mockResolvedValueOnce(makeSessionContext({ user: { kind: "staff" } }));
    expect(await inviteHrForSubmissionAction(null, form({ submissionId: "s1", hrEmail: "hr@x.com" }))).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
  });

  it("rejects an address without @", async () => {
    expect(await inviteHrForSubmissionAction(null, form({ submissionId: "s1", hrEmail: "hr-at-x.com" }))).toMatchObject({
      ok: false,
      error: { code: "INVALID_EMAIL" },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("only invites for the caller's own submission", async () => {
    fake.queue([]);
    expect(await inviteHrForSubmissionAction(null, form({ submissionId: "s1", hrEmail: "hr@x.com" }))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(mocks.sendEmail).not.toHaveBeenCalled();
    expect(payloadsOf(fake, "update")).toHaveLength(0);
  });

  it("saves the normalized HR email and emails a registration link", async () => {
    fake.queue([{ id: "vr-1", domain: "nimbus.com" }]);
    const res = await inviteHrForSubmissionAction(null, form({ submissionId: "s1", hrEmail: "  HR@Nimbus.com " }));
    expect(res).toEqual({ ok: true, data: { message: "Invitation saved for hr@nimbus.com." } });
    expect(payloadsOf(fake, "update")).toEqual([{ invitedHrEmail: "hr@nimbus.com" }]);
    expect(mocks.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "hr@nimbus.com",
        text: expect.stringContaining("https://offerprint.test/register-company"),
      }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/submissions/s1");
  });

  it("saves but does not email .example addresses, and survives mail failures", async () => {
    fake.queue([{ id: "vr-1", domain: "nimbus.com" }]);
    await inviteHrForSubmissionAction(null, form({ submissionId: "s1", hrEmail: "hr@demo.example" }));
    expect(mocks.sendEmail).not.toHaveBeenCalled();

    fake = createFakeDb();
    fake.queue([{ id: "vr-1", domain: "nimbus.com" }]);
    mocks.sendEmail.mockRejectedValueOnce(new Error("smtp down"));
    const res = await inviteHrForSubmissionAction(null, form({ submissionId: "s1", hrEmail: "hr@nimbus.com" }));
    expect(res.ok).toBe(true);
  });
});
