import Link from "next/link";
import { logoutAction } from "@/server/actions/auth/session";
import type { SessionContext } from "@/server/auth/guards";

type NavLink = { href: string; label: string };

const NAV_LINK_CLASS =
  "inline-flex min-h-11 items-center rounded-[4px] px-3 text-[14px] font-medium text-ink hover:bg-paper";

/** Picks the workspace links that fit the signed-in role. */
function workspaceLinks({ user, organization, membership }: SessionContext): NavLink[] {
  if (user.kind === "candidate") {
    return [
      { href: "/candidate", label: "Offers" },
      { href: "/insights", label: "Insights" },
      { href: "/settings", label: "Settings" },
    ];
  }
  if (user.kind === "platform_admin") {
    return [{ href: "/admin", label: "Admin queues" }];
  }
  if (organization && membership?.status === "active") {
    const home =
      organization.type === "institution"
        ? { href: "/coordinator", label: "Placements" }
        : { href: "/hr", label: "HR portal" };
    return [home, { href: "/org/team", label: "Team" }, { href: "/org/settings", label: "Organization" }];
  }
  return [];
}

interface AppHeaderProps {
  session: SessionContext;
  unreadNotifications?: number;
}

/** Shared top navigation bar for authenticated Offerprint workspaces. */
export function AppHeader({ session, unreadNotifications = 0 }: AppHeaderProps) {
  const { user, organization } = session;
  const links: NavLink[] = [
    ...workspaceLinks(session),
    { href: "/notifications", label: `Notifications${unreadNotifications > 0 ? ` (${unreadNotifications})` : ""}` },
  ];
  if (user.kind !== "platform_admin") {
    links.push({ href: "/report", label: "Report fraud" });
  }

  return (
    <header className="border-b border-rule bg-sheet">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-4">
          <Link
            href="/dashboard"
            className="inline-flex min-h-11 items-center text-[20px] font-semibold tracking-tight text-ink"
          >
            Offerprint
          </Link>

          {user.isDemo || organization?.isDemo ? (
            <span className="rounded-[4px] border border-rule bg-paper px-2 py-0.5 text-[12.8px] font-medium text-muted-ink">
              Demo data
            </span>
          ) : null}

          <nav aria-label="Workspace navigation" className="flex flex-wrap items-center gap-1 sm:gap-2">
            {links.map((link) => (
              <Link key={link.href} href={link.href} className={NAV_LINK_CLASS}>
                {link.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[14px] text-muted-ink">
            {user.name}
            {organization ? ` · ${organization.displayName}` : ""}
          </span>
          <form action={logoutAction}>
            <button
              type="submit"
              className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-3 py-1.5 text-[14px] font-medium text-ink hover:bg-paper"
            >
              Log out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
