import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb } from "@/tests/helpers/fake-db";

const mockGetSession = vi.fn();
let fake = createFakeDb();

vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock("next/server", () => ({ connection: vi.fn(async () => undefined) }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));
vi.mock("@/server/auth/better-auth", () => ({
  getAuth: () => ({ api: { getSession: mockGetSession } }),
}));
vi.mock("@/server/db", () => ({ getDb: () => fake.db }));

const dbUser = {
  id: "u1",
  name: "Tara",
  email: "tara@nimbus.example",
  kind: "staff",
  phone: "+919999999999",
  phoneHash: "hash1",
  designation: "HR",
  isDemo: false,
  deletionScheduledAt: null,
  deletedAt: null,
};

const activeMembership = {
  id: "m1",
  orgId: "org-1",
  role: "owner",
  status: "active",
  permissions: ["manage_team"],
  orgType: "company",
  orgStatus: "verified",
  orgDisplayName: "Nimbus",
  orgPrimaryDomain: "nimbus.example",
  orgUndoWindowMinutes: 10,
  orgIsDemo: false,
};

describe("getSessionContext", () => {
  beforeEach(() => {
    vi.resetModules();
    mockGetSession.mockReset();
    fake = createFakeDb();
  });

  it("returns null without a session and never touches the database", async () => {
    mockGetSession.mockResolvedValueOnce(null);
    const { getSessionContext } = await import("./guards");
    expect(await getSessionContext()).toBeNull();
    expect(fake.history).toHaveLength(0);
  });

  it("returns null when the user row is missing", async () => {
    mockGetSession.mockResolvedValueOnce({ user: { id: "u1" } });
    fake.queue([]);
    const { getSessionContext } = await import("./guards");
    expect(await getSessionContext()).toBeNull();
  });

  it("returns null for a soft-deleted user", async () => {
    mockGetSession.mockResolvedValueOnce({ user: { id: "u1" } });
    fake.queue([{ ...dbUser, deletedAt: new Date() }]);
    const { getSessionContext } = await import("./guards");
    expect(await getSessionContext()).toBeNull();
    expect(fake.history).toHaveLength(1);
  });

  it("builds the full context with membership, organization and sanctions", async () => {
    mockGetSession.mockResolvedValueOnce({ user: { id: "u1" } });
    const startsAt = new Date("2026-01-01");
    fake.queue(
      [dbUser],
      [activeMembership],
      [{ level: "warning", startsAt, endsAt: null, liftedAt: null }],
    );
    const { getSessionContext } = await import("./guards");
    const ctx = await getSessionContext();
    expect(ctx?.user).toMatchObject({ id: "u1", kind: "staff", phoneHash: "hash1" });
    expect(ctx?.user).not.toHaveProperty("deletedAt");
    expect(ctx?.membership).toMatchObject({ id: "m1", orgId: "org-1", role: "owner" });
    expect(ctx?.organization).toMatchObject({ id: "org-1", displayName: "Nimbus", undoWindowMinutes: 10 });
    expect(ctx?.sanctions).toEqual([{ level: "warning", startsAt, endsAt: null, liftedAt: null }]);
  });

  it("returns a null membership and organization for users without one", async () => {
    mockGetSession.mockResolvedValueOnce({ user: { id: "u1" } });
    fake.queue([{ ...dbUser, kind: "candidate" }], [], []);
    const { getSessionContext } = await import("./guards");
    const ctx = await getSessionContext();
    expect(ctx?.membership).toBeNull();
    expect(ctx?.organization).toBeNull();
    expect(ctx?.sanctions).toEqual([]);
  });

  it("skips the phone-hash condition when the user has no phone hash and no org", async () => {
    mockGetSession.mockResolvedValueOnce({ user: { id: "u1" } });
    fake.queue([{ ...dbUser, phoneHash: "" }], [], []);
    const { getSessionContext } = await import("./guards");
    const ctx = await getSessionContext();
    expect(ctx?.sanctions).toEqual([]);
  });
});

describe("requireSession", () => {
  beforeEach(() => {
    vi.resetModules();
    mockGetSession.mockReset();
    fake = createFakeDb();
  });

  it("redirects to /login without a session", async () => {
    mockGetSession.mockResolvedValueOnce(null);
    const { requireSession } = await import("./guards");
    await expect(requireSession()).rejects.toThrow("REDIRECT:/login");
  });

  it("returns the context for a signed-in user", async () => {
    mockGetSession.mockResolvedValueOnce({ user: { id: "u1" } });
    fake.queue([{ ...dbUser, kind: "candidate" }], [], []);
    const { requireSession } = await import("./guards");
    expect((await requireSession()).user.id).toBe("u1");
  });
});

describe("requirePermission and requirePlatformAdmin edge paths", () => {
  beforeEach(() => {
    vi.resetModules();
    mockGetSession.mockReset();
    fake = createFakeDb();
  });

  it("denies a wrong organization id with an organization-specific message", async () => {
    mockGetSession.mockResolvedValueOnce({ user: { id: "u1" } });
    fake.queue([dbUser], [activeMembership], []);
    const { requirePermission } = await import("./guards");
    const res = await requirePermission("manage_team", "org-other");
    expect(res).toEqual({
      ok: false,
      error: { code: "FORBIDDEN", message: "You do not have access to this organization." },
    });
  });

  it("denies unauthenticated callers in requirePlatformAdmin", async () => {
    mockGetSession.mockResolvedValueOnce(null);
    const { requirePlatformAdmin } = await import("./guards");
    const res = await requirePlatformAdmin();
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe("UNAUTHENTICATED");
  });

  it("allows a platform admin", async () => {
    mockGetSession.mockResolvedValueOnce({ user: { id: "u1" } });
    fake.queue([{ ...dbUser, kind: "platform_admin" }], [], []);
    const { requirePlatformAdmin } = await import("./guards");
    const res = await requirePlatformAdmin();
    expect(res.ok).toBe(true);
  });
});
