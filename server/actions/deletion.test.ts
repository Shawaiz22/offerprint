import { beforeEach, describe, expect, it, vi } from "vitest";
import { DELETION_GRACE_DAYS } from "@/lib/constants";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { payloadsOf } from "@/tests/helpers/db-payloads";
import { makeSessionContext } from "@/tests/helpers/session-context";
import {
  cancelAccountDeletionAction,
  markAllNotificationsReadAction,
  requestAccountDeletionAction,
} from "./deletion";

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

describe("account deletion actions", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
  });

  describe("requestAccountDeletionAction", () => {
    it("denies callers without a candidate session", async () => {
      mocks.getSessionContext.mockResolvedValueOnce(null);
      expect(await requestAccountDeletionAction()).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });

      mocks.getSessionContext.mockResolvedValueOnce(makeSessionContext({ user: { kind: "staff" } }));
      expect(await requestAccountDeletionAction()).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
      expect(fake.history).toHaveLength(0);
    });

    it("schedules deletion after the grace window, notifies and audits", async () => {
      mocks.getSessionContext.mockResolvedValue(makeSessionContext());
      const before = Date.now();
      const res = await requestAccountDeletionAction();

      expect(res.ok).toBe(true);
      const [update] = payloadsOf(fake, "update") as Array<{ deletionScheduledAt: Date }>;
      const delta = update.deletionScheduledAt.getTime() - before;
      expect(delta).toBeGreaterThanOrEqual(DELETION_GRACE_DAYS * 86_400_000 - 1000);
      expect(delta).toBeLessThan(DELETION_GRACE_DAYS * 86_400_000 + 5000);
      expect(payloadsOf(fake, "insert")[0]).toMatchObject({
        userId: "user-1",
        type: "account.deletion_scheduled",
      });
      expect(mocks.appendAuditEntry).toHaveBeenCalledWith(
        expect.objectContaining({ action: "user.deletion_scheduled", entityId: "user-1" }),
      );
      expect(mocks.revalidatePath).toHaveBeenCalledWith("/settings");
      if (res.ok) {
        expect(res.data.message).toContain(update.deletionScheduledAt.toISOString().slice(0, 10));
      }
    });
  });

  describe("cancelAccountDeletionAction", () => {
    it("requires a session", async () => {
      mocks.getSessionContext.mockResolvedValueOnce(null);
      expect(await cancelAccountDeletionAction()).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
      expect(fake.history).toHaveLength(0);
    });

    it("clears the scheduled deletion for the caller only", async () => {
      mocks.getSessionContext.mockResolvedValue(makeSessionContext());
      const res = await cancelAccountDeletionAction();
      expect(res).toEqual({ ok: true, data: null });
      expect(payloadsOf(fake, "update")).toEqual([{ deletionScheduledAt: null }]);
      expect(mocks.revalidatePath).toHaveBeenCalledWith("/settings");
    });
  });

  describe("markAllNotificationsReadAction", () => {
    it("requires a session", async () => {
      mocks.getSessionContext.mockResolvedValueOnce(null);
      expect(await markAllNotificationsReadAction()).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
    });

    it("marks unread notifications as read and refreshes the page", async () => {
      mocks.getSessionContext.mockResolvedValue(makeSessionContext());
      const res = await markAllNotificationsReadAction();
      expect(res).toEqual({ ok: true, data: null });
      const [update] = payloadsOf(fake, "update") as Array<{ readAt: Date }>;
      expect(update.readAt).toBeInstanceOf(Date);
      expect(mocks.revalidatePath).toHaveBeenCalledWith("/notifications");
    });
  });
});
