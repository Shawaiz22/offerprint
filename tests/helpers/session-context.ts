import type { SessionContext } from "@/server/auth/guards";

type SessionOverrides = {
  user?: Partial<SessionContext["user"]>;
  membership?: Partial<NonNullable<SessionContext["membership"]>> | null;
  organization?: Partial<NonNullable<SessionContext["organization"]>> | null;
  sanctions?: SessionContext["sanctions"];
};

/** Builds a candidate session by default; pass overrides for staff, admin or sanctioned callers. */
export function makeSessionContext(overrides: SessionOverrides = {}): SessionContext {
  return {
    user: {
      id: "user-1",
      name: "Asha Rao",
      email: "asha@inbox.example",
      kind: "candidate",
      phone: "+919999900000",
      phoneHash: "phone-hash-1",
      designation: null,
      isDemo: false,
      deletionScheduledAt: null,
      ...overrides.user,
    },
    membership:
      overrides.membership === null
        ? null
        : overrides.membership === undefined
          ? null
          : {
              id: "mem-1",
              orgId: "org-1",
              role: "admin",
              status: "active",
              permissions: [],
              orgType: "company",
              orgStatus: "verified",
              ...overrides.membership,
            },
    organization:
      overrides.organization === null || overrides.organization === undefined
        ? null
        : {
            id: "org-1",
            type: "company",
            displayName: "Nimbus Ledger",
            primaryDomain: "nimbusledger.example",
            status: "verified",
            undoWindowMinutes: 10,
            isDemo: true,
            ...overrides.organization,
          },
    sanctions: overrides.sanctions ?? [],
  };
}

/** Builds a verified company staff session (admin with an active membership). */
export function makeStaffSession(overrides: SessionOverrides = {}): SessionContext {
  return makeSessionContext({
    ...overrides,
    user: { id: "staff-1", kind: "staff", email: "hr@nimbusledger.example", ...overrides.user },
    membership: overrides.membership === undefined ? {} : overrides.membership,
    organization: overrides.organization === undefined ? {} : overrides.organization,
  });
}
