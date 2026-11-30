import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { countOps, payloadsOf } from "@/tests/helpers/db-payloads";
import { makeSessionContext } from "@/tests/helpers/session-context";
import { createShareLinkAction, revokeShareLinkAction } from "./share-links";

let fake = createFakeDb();
const mocks = vi.hoisted(() => ({
  getSessionContext: vi.fn(),
  appendAuditEntry: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/auth/guards", () => ({ getSessionContext: mocks.getSessionContext }));
vi.mock("@/server/audit/append-audit-entry", () => ({ appendAuditEntry: mocks.appendAuditEntry }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ APP_URL: "https://offerprint.test/" }) }));

function form(fields: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    for (const item of Array.isArray(v) ? v : [v]) data.append(k, item);
  }
  return data;
}

describe("createShareLinkAction", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.getSessionContext.mockResolvedValue(makeSessionContext());
  });

  it("denies visitors and non-candidates", async () => {
    mocks.getSessionContext.mockResolvedValueOnce(null);
    expect(await createShareLinkAction(null, form({ offerId: "o1", fields: ["role"] }))).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    mocks.getSessionContext.mockResolvedValueOnce(makeSessionContext({ user: { kind: "staff" } }));
    expect(await createShareLinkAction(null, form({ offerId: "o1", fields: ["role"] }))).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
  });

  it("blocks sharing while a restrictive sanction is active", async () => {
    const suspension = { level: "suspension" as const, startsAt: new Date(Date.now() - 1000), endsAt: null, liftedAt: null };
    mocks.getSessionContext.mockResolvedValueOnce(makeSessionContext({ sanctions: [suspension] }));
    expect(await createShareLinkAction(null, form({ offerId: "o1", fields: ["role"] }))).toMatchObject({
      ok: false,
      error: { code: "SANCTIONED" },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("needs an offer and at least one valid field", async () => {
    expect(await createShareLinkAction(null, form({ fields: ["role"] }))).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(await createShareLinkAction(null, form({ offerId: "o1", fields: ["secret"] }))).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR" },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("cannot share an offer that is not the caller's", async () => {
    fake.queue([]);
    expect(await createShareLinkAction(null, form({ offerId: "not-mine", fields: ["role"] }))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(countOps(fake, "insert")).toBe(0);
  });

  it("stores only the SHA-256 of a random token and returns the full link once", async () => {
    fake.queue([{ id: "o1" }], [{ id: "link-1" }]);
    const res = await createShareLinkAction(null, form({ offerId: "o1", fields: ["role", "company"], days: "3" }));
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const token = res.data.shareUrl.replace("https://offerprint.test/share/", "");
    expect(token.length).toBeGreaterThanOrEqual(32);
    const [row] = payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
    expect(row.tokenHash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(JSON.stringify(row)).not.toContain(token);
    expect(row).toMatchObject({ offerId: "o1", candidateUserId: "user-1", fields: ["role", "company"] });
    const days = ((row.expiresAt as Date).getTime() - Date.now()) / 86_400_000;
    expect(Math.round(days)).toBe(3);
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "share_link.created", entityId: "link-1", payload: { offerId: "o1", fields: ["role", "company"], days: 3 } }),
    );
    expect(JSON.stringify(mocks.appendAuditEntry.mock.calls)).not.toContain(token);
  });

  it("creates a different token each time", async () => {
    fake.queue([{ id: "o1" }], [{ id: "l1" }], [{ id: "o1" }], [{ id: "l2" }]);
    const a = await createShareLinkAction(null, form({ offerId: "o1", fields: ["role"] }));
    const b = await createShareLinkAction(null, form({ offerId: "o1", fields: ["role"] }));
    expect(a.ok && b.ok && a.data.shareUrl !== b.data.shareUrl).toBe(true);
  });
});

describe("revokeShareLinkAction", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.getSessionContext.mockResolvedValue(makeSessionContext());
  });

  it("denies non-candidates", async () => {
    mocks.getSessionContext.mockResolvedValueOnce(null);
    expect(await revokeShareLinkAction(form({ linkId: "l1" }))).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(countOps(fake, "update")).toBe(0);
  });

  it("sets revokedAt for the caller's own link", async () => {
    expect(await revokeShareLinkAction(form({ linkId: "l1" }))).toEqual({ ok: true, data: null });
    const [update] = payloadsOf(fake, "update") as Array<{ revokedAt: Date }>;
    expect(update.revokedAt).toBeInstanceOf(Date);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/candidate");
  });
});
