import type { SessionContext } from "@/server/auth/guards";

type MembershipOverride = Partial<NonNullable<SessionContext["membership"]>>;
type OrgOverride = Partial<NonNullable<SessionContext["organization"]>>;

/** Builds a staff session with an active org owner membership, overridable per test. */
export function makeSession(
  overrides: {
    user?: Partial<SessionContext["user"]>;
    membership?: MembershipOverride | null;
    organization?: OrgOverride | null;
  } = {},
): SessionContext {
  return {
    user: {
      id: "user-1",
      name: "Tara",
      email: "tara@nimbus.example",
      kind: "staff",
      phone: "+919999999999",
      phoneHash: "hash",
      designation: "HR",
      isDemo: false,
      deletionScheduledAt: null,
      ...overrides.user,
    },
    membership:
      overrides.membership === null
        ? null
        : {
            id: "mem-1",
            orgId: "org-1",
            role: "owner",
            status: "active",
            permissions: ["manage_team", "manage_org", "manage_admins"],
            orgType: "company",
            orgStatus: "verified",
            ...overrides.membership,
          },
    organization:
      overrides.organization === null
        ? null
        : {
            id: "org-1",
            type: "company",
            displayName: "Nimbus",
            primaryDomain: "nimbus.example",
            status: "verified",
            undoWindowMinutes: 10,
            isDemo: false,
            ...overrides.organization,
          },
    sanctions: [],
  };
}

/** Builds a FormData from plain string entries; array values append repeated keys. */
export function makeForm(entries: Record<string, string | string[] | Blob>): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    if (Array.isArray(value)) {
      value.forEach((v) => form.append(key, v));
    } else {
      form.append(key, value);
    }
  }
  return form;
}
