import { beforeEach, describe, expect, it, vi } from "vitest";
import { chainArg, entriesOf } from "@/tests/helpers/db-history";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { makeForm, makeSession } from "@/tests/helpers/session-fixtures";
import type { SessionContext } from "@/server/auth/guards";

const mockRequirePermission = vi.fn();
const mockAudit = vi.fn();
const mockRevalidate = vi.fn();
let fake = createFakeDb();

vi.mock("next/cache", () => ({ revalidatePath: (p: string) => mockRevalidate(p) }));
vi.mock("@/server/auth/guards", () => ({
  requirePermission: (...a: unknown[]) => mockRequirePermission(...a),
}));
vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/audit/append-audit-entry", () => ({
  appendAuditEntry: (...a: unknown[]) => mockAudit(...a),
}));

import {
  decideJoinRequestAction,
  inviteAdminAction,
  removeMemberAction,
  updateMemberPermissionsAction,
} from "./team";

function allow(ctx: SessionContext = makeSession()) {
  mockRequirePermission.mockResolvedValue({ ok: true, data: ctx });
}

const pendingMember = { id: "m-9", userId: "u-9", role: "member", status: "pending" };

beforeEach(() => {
  fake = createFakeDb();
  mockRequirePermission.mockReset();
  mockAudit.mockReset();
  mockRevalidate.mockReset();
});

describe("team actions: access control", () => {
  const forms = {
    decideJoinRequestAction: () => makeForm({ membershipId: "m-9", decision: "approve" }),
    updateMemberPermissionsAction: () => makeForm({ membershipId: "m-9" }),
    removeMemberAction: () => makeForm({ membershipId: "m-9" }),
  };

  it.each(Object.entries(forms))("%s returns the permission failure and does nothing", async (name, form) => {
    mockRequirePermission.mockResolvedValue({
      ok: false,
      error: { code: "FORBIDDEN", message: "no" },
    });
    const action = { decideJoinRequestAction, updateMemberPermissionsAction, removeMemberAction }[
      name as keyof typeof forms
    ];
    const res = await action(form());
    expect(res).toEqual({ ok: false, error: { code: "FORBIDDEN", message: "no" } });
    expect(mockRequirePermission).toHaveBeenCalledWith("manage_team");
    expect(fake.history).toHaveLength(0);
    expect(mockAudit).not.toHaveBeenCalled();
  });

  it("returns NO_ORG when the caller has no organization", async () => {
    allow(makeSession({ organization: null }));
    const res = await removeMemberAction(makeForm({ membershipId: "m-9" }));
    expect(res).toEqual({ ok: false, error: { code: "NO_ORG", message: "No organization." } });
    expect(fake.history).toHaveLength(0);
  });

  it("inviteAdminAction requires manage_admins", async () => {
    mockRequirePermission.mockResolvedValue({ ok: false, error: { code: "FORBIDDEN", message: "no" } });
    const res = await inviteAdminAction(null, makeForm({ email: "x@nimbus.example" }));
    expect(res.ok).toBe(false);
    expect(mockRequirePermission).toHaveBeenCalledWith("manage_admins");
  });
});

describe("decideJoinRequestAction", () => {
  it("rejects invalid input without touching the database", async () => {
    allow();
    for (const form of [
      makeForm({ decision: "approve" }),
      makeForm({ membershipId: "m-9", decision: "maybe" }),
    ]) {
      expect(await decideJoinRequestAction(form)).toEqual({
        ok: false,
        error: { code: "VALIDATION_ERROR", message: "Invalid request." },
      });
    }
    expect(fake.history).toHaveLength(0);
  });

  it("returns NOT_FOUND when the pending request is not in the caller's org", async () => {
    allow();
    fake.queue([]);
    const res = await decideJoinRequestAction(makeForm({ membershipId: "m-9", decision: "approve" }));
    expect(res).toEqual({ ok: false, error: { code: "NOT_FOUND", message: "Join request not found." } });
    expect(entriesOf(fake, "update")).toHaveLength(0);
  });

  it("rejects a request: marks it rejected, notifies, audits and revalidates", async () => {
    allow(makeSession({ membership: { role: "admin" } }));
    fake.queue([pendingMember]);
    const res = await decideJoinRequestAction(makeForm({ membershipId: "m-9", decision: "reject" }));
    expect(res).toEqual({ ok: true, data: null });
    expect(chainArg(entriesOf(fake, "update")[0], "set")).toMatchObject({
      status: "rejected",
      approvedBy: "user-1",
    });
    expect(chainArg(entriesOf(fake, "insert")[0], "values")).toMatchObject({
      userId: "u-9",
      type: "membership.rejected",
      href: "/staff/status",
    });
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        actorRole: "admin",
        action: "membership.rejected",
        entityId: "m-9",
        payload: { orgId: "org-1" },
      }),
    );
    expect(mockRevalidate).toHaveBeenCalledWith("/org/team");
  });

  it("approves a request granting only valid, non-admin permissions", async () => {
    allow();
    fake.queue([pendingMember]);
    const res = await decideJoinRequestAction(
      makeForm({
        membershipId: "m-9",
        decision: "approve",
        permissions: ["issue_offers", "manage_admins", "view_placements", "bogus"],
      }),
    );
    expect(res).toEqual({ ok: true, data: null });
    expect(chainArg(entriesOf(fake, "update")[0], "set")).toEqual({
      status: "active",
      role: "member",
      permissions: ["issue_offers"],
      approvedBy: "user-1",
    });
    expect(chainArg(entriesOf(fake, "insert")[0], "values")).toMatchObject({
      userId: "u-9",
      type: "membership.approved",
      title: "You now have access to Nimbus",
    });
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "membership.approved",
        payload: { orgId: "org-1", permissions: ["issue_offers"] },
      }),
    );
  });

  it("audits with the admin fallback role when the caller has no membership record", async () => {
    allow(makeSession({ membership: null }));
    fake.queue([pendingMember]);
    await decideJoinRequestAction(makeForm({ membershipId: "m-9", decision: "approve" }));
    expect(mockAudit).toHaveBeenCalledWith(expect.objectContaining({ actorRole: "admin" }));
  });
});

describe("updateMemberPermissionsAction", () => {
  it("refuses to edit owners or unknown members", async () => {
    allow();
    for (const rows of [[], [{ id: "m-1", role: "owner" }]]) {
      fake.queue(rows);
      const res = await updateMemberPermissionsAction(makeForm({ membershipId: "m-1" }));
      expect(res).toEqual({
        ok: false,
        error: { code: "FORBIDDEN", message: "Cannot edit owner permissions here." },
      });
    }
    expect(entriesOf(fake, "update")).toHaveLength(0);
  });

  it("lets an owner grant manage_admins", async () => {
    allow();
    fake.queue([{ id: "m-2", role: "member" }]);
    const res = await updateMemberPermissionsAction(
      makeForm({ membershipId: "m-2", permissions: ["manage_admins", "verify_offers", "view_placements"] }),
    );
    expect(res).toEqual({ ok: true, data: null });
    expect(chainArg(entriesOf(fake, "update")[0], "set")).toEqual({
      permissions: ["manage_admins", "verify_offers"],
    });
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "membership.permissions_updated",
        payload: { orgId: "org-1", permissions: ["manage_admins", "verify_offers"] },
      }),
    );
    expect(mockRevalidate).toHaveBeenCalledWith("/org/team");
  });

  it("lets an admin with manage_admins grant it, but drops it without that permission", async () => {
    allow(makeSession({ membership: { role: "admin", permissions: ["manage_team", "manage_admins"] } }));
    fake.queue([{ id: "m-2", role: "member" }]);
    await updateMemberPermissionsAction(makeForm({ membershipId: "m-2", permissions: ["manage_admins"] }));
    expect(chainArg(entriesOf(fake, "update")[0], "set")).toEqual({ permissions: ["manage_admins"] });

    allow(makeSession({ membership: { role: "admin", permissions: ["manage_team"] } }));
    fake.queue([{ id: "m-3", role: "member" }]);
    await updateMemberPermissionsAction(makeForm({ membershipId: "m-3", permissions: ["manage_admins"] }));
    expect(chainArg(entriesOf(fake, "update")[1], "set")).toEqual({ permissions: [] });
  });

  it("drops manage_admins when the caller has no membership record", async () => {
    allow(makeSession({ membership: null }));
    fake.queue([{ id: "m-2", role: "member" }]);
    await updateMemberPermissionsAction(makeForm({ membershipId: "m-2", permissions: ["manage_admins"] }));
    expect(chainArg(entriesOf(fake, "update")[0], "set")).toEqual({ permissions: [] });
  });
});

describe("removeMemberAction", () => {
  it("refuses to remove owners or members outside the org", async () => {
    allow();
    for (const rows of [[], [{ id: "m-1", role: "owner" }]]) {
      fake.queue(rows);
      const res = await removeMemberAction(makeForm({ membershipId: "m-1" }));
      expect(res).toEqual({
        ok: false,
        error: { code: "FORBIDDEN", message: "Cannot remove the organization owner." },
      });
    }
    expect(entriesOf(fake, "update")).toHaveLength(0);
  });

  it("removes a member, audits and revalidates", async () => {
    allow();
    fake.queue([{ id: "m-2", role: "member" }]);
    const res = await removeMemberAction(makeForm({ membershipId: "m-2" }));
    expect(res).toEqual({ ok: true, data: null });
    expect(chainArg(entriesOf(fake, "update")[0], "set")).toMatchObject({ status: "removed" });
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "membership.removed", entityId: "m-2", actorRole: "owner" }),
    );
    expect(mockRevalidate).toHaveBeenCalledWith("/org/team");
  });
});

describe("inviteAdminAction", () => {
  const invitee = { id: "u-5", name: "Ravi", kind: "staff" };

  it("rejects emails outside the org domain", async () => {
    allow();
    for (const email of ["", "ravi@other.example"]) {
      const res = await inviteAdminAction(null, makeForm({ email }));
      expect(res).toEqual({
        ok: false,
        error: {
          code: "DOMAIN_MISMATCH",
          message: "Admin email must be on nimbus.example.",
          field: "email",
        },
      });
    }
    expect(fake.history).toHaveLength(0);
  });

  it("rejects unknown users and non-staff users", async () => {
    allow();
    fake.queue([], [{ ...invitee, kind: "candidate" }]);
    for (let i = 0; i < 2; i += 1) {
      const res = await inviteAdminAction(null, makeForm({ email: "ravi@nimbus.example" }));
      expect(res).toMatchObject({ ok: false, error: { code: "USER_NOT_FOUND" } });
    }
    expect(entriesOf(fake, "insert")).toHaveLength(0);
  });

  it("refuses to demote an existing owner", async () => {
    allow();
    fake.queue([invitee], [{ id: "m-7", role: "owner" }]);
    const res = await inviteAdminAction(null, makeForm({ email: "ravi@nimbus.example" }));
    expect(res).toMatchObject({ ok: false, error: { code: "ALREADY_OWNER" } });
    expect(entriesOf(fake, "update")).toHaveLength(0);
  });

  it("creates an admin membership for a new member, normalising the email", async () => {
    allow();
    fake.queue([invitee], []);
    const res = await inviteAdminAction(null, makeForm({ email: "  RAVI@Nimbus.example " }));
    expect(res).toEqual({ ok: true, data: { message: "Ravi is now an admin." } });
    const inserts = entriesOf(fake, "insert");
    expect(chainArg(inserts[0], "values")).toMatchObject({
      orgId: "org-1",
      userId: "u-5",
      role: "admin",
      status: "active",
      invitedBy: "user-1",
      approvedBy: "user-1",
    });
    expect(chainArg(inserts[1], "values")).toMatchObject({ userId: "u-5", type: "org.admin_granted" });
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "org.admin_invited", entityId: "u-5" }),
    );
    expect(mockRevalidate).toHaveBeenCalledWith("/org/team");
  });

  it("reactivates an existing membership as admin", async () => {
    allow(makeSession({ membership: null }));
    fake.queue([invitee], [{ id: "m-7", role: "member" }]);
    const res = await inviteAdminAction(null, makeForm({ email: "ravi@nimbus.example" }));
    expect(res.ok).toBe(true);
    expect(chainArg(entriesOf(fake, "update")[0], "set")).toMatchObject({
      role: "admin",
      status: "active",
      endedAt: null,
    });
    expect(mockAudit).toHaveBeenCalledWith(expect.objectContaining({ actorRole: "owner" }));
  });
});
