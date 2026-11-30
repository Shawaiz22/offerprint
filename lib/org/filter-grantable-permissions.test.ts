import { describe, expect, it } from "vitest";
import { filterGrantablePermissions } from "./filter-grantable-permissions";

const allowed = ["manage_team", "manage_admins", "issue_offers"] as const;

describe("filterGrantablePermissions", () => {
  it("keeps allowed known permissions in order", () => {
    expect(
      filterGrantablePermissions(["issue_offers", "manage_team"], { allowedForOrg: allowed, canGrantAdmins: false }),
    ).toEqual(["issue_offers", "manage_team"]);
  });

  it("drops unknown strings and permissions the org type does not allow", () => {
    expect(
      filterGrantablePermissions(["root", "manage_team", "view_analytics"], {
        allowedForOrg: ["manage_team"],
        canGrantAdmins: true,
      }),
    ).toEqual(["manage_team"]);
  });

  it("drops manage_admins unless the grantor may grant it", () => {
    expect(
      filterGrantablePermissions(["manage_admins", "manage_team"], { allowedForOrg: allowed, canGrantAdmins: false }),
    ).toEqual(["manage_team"]);
    expect(
      filterGrantablePermissions(["manage_admins", "manage_team"], { allowedForOrg: allowed, canGrantAdmins: true }),
    ).toEqual(["manage_admins", "manage_team"]);
  });

  it("returns an empty list for no input", () => {
    expect(filterGrantablePermissions([], { allowedForOrg: allowed, canGrantAdmins: true })).toEqual([]);
  });
});
