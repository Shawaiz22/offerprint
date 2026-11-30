import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { countOps, payloadsOf } from "@/tests/helpers/db-payloads";
import { executeAccountDeletion } from "./execute-deletion";

let fake = createFakeDb();
const mocks = vi.hoisted(() => ({ appendAuditEntry: vi.fn() }));

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/audit/append-audit-entry", () => ({ appendAuditEntry: mocks.appendAuditEntry }));

describe("executeAccountDeletion (fake db)", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
  });

  it("wipes documents, anonymizes offers and the user, and revokes every consent request", async () => {
    // update document, delete userEmail, update shareLink, select consent requests
    fake.queue([], [], [], [{ id: "req-1" }, { id: "req-2" }]);
    await executeAccountDeletion("u-9");

    expect(fake.db.transaction).toHaveBeenCalledTimes(1);
    const updates = payloadsOf(fake, "update") as Array<Record<string, unknown>>;

    const docWipe = updates[0];
    expect(docWipe.deletedAt).toBeInstanceOf(Date);
    expect((docWipe.ciphertext as Buffer).length).toBe(0);
    expect((docWipe.iv as Buffer).length).toBe(0);
    expect((docWipe.authTag as Buffer).length).toBe(0);

    expect(countOps(fake, "delete")).toBe(1);
    expect(updates[1]).toHaveProperty("revokedAt");
    expect(updates.filter((u) => u.status === "revoked")).toHaveLength(2);
    expect(updates.filter((u) => "revokedAt" in u)).toHaveLength(3);
    expect(updates).toContainEqual({ candidateUserId: null, candidateEmail: null, candidateName: null });

    const userUpdate = updates.at(-1) as Record<string, unknown>;
    expect(userUpdate).toMatchObject({
      name: "Deleted user",
      email: "deleted-u-9@deleted.invalid",
      phone: "",
      deletionScheduledAt: null,
    });
    expect(userUpdate.deletedAt).toBeInstanceOf(Date);
  });

  it("appends a system audit entry inside the same transaction without personal data", async () => {
    await executeAccountDeletion("u-9");
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(
      {
        actorUserId: null,
        actorRole: "system",
        action: "user.deleted_anonymized",
        entityType: "user",
        entityId: "u-9",
        payload: {},
      },
      fake.db,
    );
  });

  it("skips per-request work when the user has no consent requests", async () => {
    fake.queue([], [], [], []);
    await executeAccountDeletion("u-9");
    const updates = payloadsOf(fake, "update");
    // documents, share links, offers, user
    expect(updates).toHaveLength(4);
  });
});
