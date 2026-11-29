import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionContext } from "./guards";

const mockGetSession = vi.fn();
const mockSelect = vi.fn();

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("next/server", () => ({
  connection: vi.fn(async () => undefined),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock("@/server/auth/better-auth", () => ({
  getAuth: () => ({
    api: {
      getSession: mockGetSession,
    },
  }),
}));

vi.mock("@/server/db", () => ({
  getDb: () => ({
    select: mockSelect,
  }),
}));

function setupDbChain(rows: unknown[]) {
  const limit = vi.fn(async () => rows);
  const where = vi.fn(() => ({ limit }));
  const innerJoin = vi.fn(() => ({ where }));
  const from = vi.fn(() => ({ where, innerJoin }));
  return { from, where, limit };
}

describe("auth guards", () => {
  beforeEach(() => {
    vi.resetModules();
    mockGetSession.mockReset();
    mockSelect.mockReset();
  });

  it("denies unauthenticated callers in requirePermission", async () => {
    mockGetSession.mockResolvedValueOnce(null);
    const { requirePermission } = await import("./guards");

    const res = await requirePermission("issue_offers");
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("UNAUTHENTICATED");
    }
  });

  it("denies a staff member lacking the requested permission or wrong orgId", async () => {
    mockGetSession.mockResolvedValueOnce({ user: { id: "u1" } });
    mockSelect
      .mockReturnValueOnce(
        setupDbChain([
          {
            id: "u1",
            name: "Tara",
            email: "tara@nimbusledger.example",
            kind: "staff",
            phone: "+919999999999",
            phoneHash: "hash1",
            designation: "HR",
            isDemo: false,
            deletionScheduledAt: null,
            deletedAt: null,
          },
        ]),
      )
      .mockReturnValueOnce(
        setupDbChain([
          {
            id: "m1",
            orgId: "org-1",
            role: "member",
            status: "active",
            permissions: ["verify_offers"],
            orgType: "company",
            orgStatus: "verified",
            orgDisplayName: "Nimbus",
            orgPrimaryDomain: "nimbusledger.example",
            orgUndoWindowMinutes: 10,
            orgIsDemo: false,
          },
        ]),
      )
      .mockReturnValueOnce({
        from: vi.fn(() => ({
          where: vi.fn(async () => []),
        })),
      });

    const { requirePermission } = await import("./guards");
    const deniedPerm = await requirePermission("issue_offers");
    expect(deniedPerm.ok).toBe(false);
    if (!deniedPerm.ok) {
      expect(deniedPerm.error.code).toBe("FORBIDDEN");
    }
  });

  it("allows an active verified member with the required permission and no restrictive sanction", async () => {
    mockGetSession.mockResolvedValueOnce({ user: { id: "u1" } });
    mockSelect
      .mockReturnValueOnce(
        setupDbChain([
          {
            id: "u1",
            name: "Tara",
            email: "tara@nimbusledger.example",
            kind: "staff",
            phone: "+919999999999",
            phoneHash: "hash1",
            designation: "HR",
            isDemo: false,
            deletionScheduledAt: null,
            deletedAt: null,
          },
        ]),
      )
      .mockReturnValueOnce(
        setupDbChain([
          {
            id: "m1",
            orgId: "org-1",
            role: "member",
            status: "active",
            permissions: ["issue_offers"],
            orgType: "company",
            orgStatus: "verified",
            orgDisplayName: "Nimbus",
            orgPrimaryDomain: "nimbusledger.example",
            orgUndoWindowMinutes: 10,
            orgIsDemo: false,
          },
        ]),
      )
      .mockReturnValueOnce({
        from: vi.fn(() => ({
          where: vi.fn(async () => []),
        })),
      });

    const { requirePermission } = await import("./guards");
    const allowed = await requirePermission("issue_offers", "org-1");
    expect(allowed.ok).toBe(true);
    if (allowed.ok) {
      const ctx: SessionContext = allowed.data;
      expect(ctx.user.id).toBe("u1");
      expect(ctx.organization?.id).toBe("org-1");
    }
  });

  it("denies non-platform_admin in requirePlatformAdmin", async () => {
    mockGetSession.mockResolvedValueOnce({ user: { id: "u1" } });
    mockSelect
      .mockReturnValueOnce(
        setupDbChain([
          {
            id: "u1",
            name: "Riya",
            email: "riya@inbox.example",
            kind: "candidate",
            phone: "+919999999999",
            phoneHash: "hash1",
            designation: null,
            isDemo: false,
            deletionScheduledAt: null,
            deletedAt: null,
          },
        ]),
      )
      .mockReturnValueOnce(setupDbChain([]))
      .mockReturnValueOnce({
        from: vi.fn(() => ({
          where: vi.fn(async () => []),
        })),
      });

    const { requirePlatformAdmin } = await import("./guards");
    const res = await requirePlatformAdmin();
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("FORBIDDEN");
    }
  });
});
