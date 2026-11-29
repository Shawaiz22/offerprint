import { describe, expect, it } from "vitest";
import {
  ALL_PERMISSIONS,
  can,
  getDefaultPermissionsForRole,
  type MembershipForAuth,
  type SanctionForAuth,
} from "./index";

const companyOwner: MembershipForAuth = {
  role: "owner",
  status: "active",
  permissions: [],
  orgType: "company",
  orgStatus: "verified",
};

const companyStaff: MembershipForAuth = {
  role: "member",
  status: "active",
  permissions: ["issue_offers", "verify_offers"],
  orgType: "company",
  orgStatus: "verified",
};

const institutionCoordinator: MembershipForAuth = {
  role: "member",
  status: "active",
  permissions: ["view_placements"],
  orgType: "institution",
  orgStatus: "verified",
};

describe("can", () => {
  it("allows company owner all company permissions and denies institution-only ones", () => {
    for (const perm of ALL_PERMISSIONS) {
      if (perm === "view_placements") {
        expect(can(companyOwner, perm)).toBe(false);
      } else {
        expect(can(companyOwner, perm)).toBe(true);
      }
    }
  });

  it("allows institution coordinator view_placements and denies issuing", () => {
    expect(can(institutionCoordinator, "view_placements")).toBe(true);
    expect(can(institutionCoordinator, "issue_offers")).toBe(false);
  });

  it("denies all permissions when org is not verified or membership is not active", () => {
    expect(can({ ...companyOwner, orgStatus: "pending" }, "issue_offers")).toBe(false);
    expect(can({ ...companyOwner, orgStatus: "suspended" }, "manage_team")).toBe(false);
    expect(can({ ...companyStaff, status: "pending" }, "issue_offers")).toBe(false);
    expect(can({ ...companyStaff, status: "removed" }, "issue_offers")).toBe(false);
    expect(can(null, "issue_offers")).toBe(false);
  });

  it("blocks trust permissions under active freeze, suspension, or blacklist, but not warning", () => {
    const now = new Date("2026-11-29T12:00:00Z");
    const warning: SanctionForAuth = {
      level: "warning",
      startsAt: new Date("2026-11-01T00:00:00Z"),
      endsAt: null,
      liftedAt: null,
    };
    const suspension: SanctionForAuth = {
      level: "suspension",
      startsAt: new Date("2026-11-01T00:00:00Z"),
      endsAt: new Date("2026-12-15T00:00:00Z"),
      liftedAt: null,
    };
    const expiredSuspension: SanctionForAuth = {
      level: "suspension",
      startsAt: new Date("2026-10-01T00:00:00Z"),
      endsAt: new Date("2026-11-15T00:00:00Z"),
      liftedAt: null,
    };

    expect(can(companyStaff, "issue_offers", [warning], now)).toBe(true);
    expect(can(companyStaff, "issue_offers", [suspension], now)).toBe(false);
    expect(can(companyStaff, "verify_offers", [suspension], now)).toBe(false);
    expect(can(companyOwner, "check_candidates", [suspension], now)).toBe(false);
    expect(can(companyOwner, "manage_team", [suspension], now)).toBe(true);
    expect(can(companyStaff, "issue_offers", [expiredSuspension], now)).toBe(true);
  });

  it("grants owner defaults cleanly", () => {
    expect(getDefaultPermissionsForRole("owner", "institution")).toEqual([
      "manage_team",
      "manage_org",
      "manage_admins",
      "view_placements",
    ]);
  });
});
