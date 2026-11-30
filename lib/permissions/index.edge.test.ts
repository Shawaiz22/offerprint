import { describe, expect, it } from "vitest";
import {
  can,
  getAllowedPermissionsForOrgType,
  getDefaultPermissionsForRole,
  isSanctionRestrictive,
  type MembershipForAuth,
  type SanctionForAuth,
} from "./index";

const now = new Date("2026-11-29T10:00:00Z");
const sanction = (over: Partial<SanctionForAuth> = {}): SanctionForAuth => ({
  level: "suspension",
  startsAt: new Date("2026-11-01T00:00:00Z"),
  endsAt: null,
  liftedAt: null,
  ...over,
});
const member = (over: Partial<MembershipForAuth> = {}): MembershipForAuth => ({
  role: "member",
  status: "active",
  permissions: ["issue_offers", "manage_team"],
  orgType: "company",
  orgStatus: "verified",
  ...over,
});

describe("getDefaultPermissionsForRole", () => {
  it("gives owners every permission for the org type", () => {
    expect(getDefaultPermissionsForRole("owner", "company")).toEqual(getAllowedPermissionsForOrgType("company"));
    expect(getDefaultPermissionsForRole("owner", "institution")).toContain("view_placements");
  });
  it("gives admins everything except manage_admins", () => {
    const admin = getDefaultPermissionsForRole("admin", "company");
    expect(admin).toContain("manage_team");
    expect(admin).not.toContain("manage_admins");
  });
  it("gives members nothing at a company and placements at an institution", () => {
    expect(getDefaultPermissionsForRole("member", "company")).toEqual([]);
    expect(getDefaultPermissionsForRole("member", "agency")).toEqual([]);
    expect(getDefaultPermissionsForRole("member", "institution")).toEqual(["view_placements"]);
  });
  it("never gives institutions trust permissions", () => {
    expect(getAllowedPermissionsForOrgType("institution")).not.toContain("issue_offers");
  });
});

describe("isSanctionRestrictive", () => {
  it("ignores warnings", () => {
    expect(isSanctionRestrictive(sanction({ level: "warning" }), now)).toBe(false);
  });
  it("ignores lifted, future and expired sanctions", () => {
    expect(isSanctionRestrictive(sanction({ liftedAt: new Date("2026-11-10T00:00:00Z") }), now)).toBe(false);
    expect(isSanctionRestrictive(sanction({ startsAt: new Date("2026-12-01T00:00:00Z") }), now)).toBe(false);
    expect(isSanctionRestrictive(sanction({ endsAt: now }), now)).toBe(false);
    expect(isSanctionRestrictive(sanction({ endsAt: new Date("2026-11-20T00:00:00Z") }), now)).toBe(false);
  });
  it("restricts for active open-ended and not-yet-ended sanctions at every level", () => {
    expect(isSanctionRestrictive(sanction(), now)).toBe(true);
    expect(isSanctionRestrictive(sanction({ level: "freeze", endsAt: new Date("2026-12-31T00:00:00Z") }), now)).toBe(true);
    expect(isSanctionRestrictive(sanction({ level: "blacklist" }), now)).toBe(true);
  });
  it("defaults to the current time", () => {
    expect(isSanctionRestrictive(sanction({ startsAt: new Date("2000-01-01T00:00:00Z") }))).toBe(true);
  });
});

describe("can", () => {
  it("denies without a membership or when it is not active", () => {
    expect(can(null, "issue_offers")).toBe(false);
    expect(can(undefined, "issue_offers")).toBe(false);
    expect(can(member({ status: "pending" }), "issue_offers", [], now)).toBe(false);
    expect(can(member({ status: "removed" }), "issue_offers", [], now)).toBe(false);
  });
  it("denies when the org is not verified", () => {
    for (const orgStatus of ["pending", "needs_info", "rejected", "suspended"] as const) {
      expect(can(member({ orgStatus }), "issue_offers", [], now)).toBe(false);
    }
  });
  it("denies permissions the org type cannot hold, even for owners", () => {
    expect(can(member({ role: "owner", orgType: "institution" }), "issue_offers", [], now)).toBe(false);
    expect(can(member({ role: "owner", orgType: "company" }), "view_placements", [], now)).toBe(false);
  });
  it("allows owners and members with the explicit permission only", () => {
    expect(can(member({ role: "owner", permissions: [] }), "manage_admins", [], now)).toBe(true);
    expect(can(member(), "issue_offers", [], now)).toBe(true);
    expect(can(member(), "verify_offers", [], now)).toBe(false);
  });
  it("blocks trust permissions under an active sanction, even for owners", () => {
    const s = [sanction()];
    expect(can(member(), "issue_offers", s, now)).toBe(false);
    expect(can(member({ role: "owner" }), "verify_offers", s, now)).toBe(false);
    expect(can(member({ role: "owner" }), "check_candidates", s, now)).toBe(false);
  });
  it("keeps non-trust permissions available under a sanction and ignores non-restrictive ones", () => {
    expect(can(member(), "manage_team", [sanction()], now)).toBe(true);
    expect(can(member(), "issue_offers", [sanction({ level: "warning" })], now)).toBe(true);
    expect(can(member(), "issue_offers", [sanction({ liftedAt: now })], now)).toBe(true);
  });
  it("defaults to the current time for sanction windows", () => {
    expect(can(member(), "issue_offers", [sanction({ startsAt: new Date("2000-01-01T00:00:00Z") })])).toBe(false);
  });
});
