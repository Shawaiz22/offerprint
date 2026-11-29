import Link from "next/link";
import { logoutAction } from "@/server/actions/auth";
import type { SessionContext } from "@/server/auth/guards";

interface AppHeaderProps {
  session: SessionContext;
  unreadNotifications?: number;
}

/** Shared top navigation bar for authenticated Offerprint workspaces. */
export function AppHeader({ session, unreadNotifications = 0 }: AppHeaderProps) {
  const { user, organization, membership } = session;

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
            {user.kind === "candidate" ? (
              <>
                <Link
                  href="/candidate"
                  className="inline-flex min-h-11 items-center rounded-[4px] px-3 text-[14px] font-medium text-ink hover:bg-paper"
                >
                  Offers
                </Link>
                <Link
                  href="/insights"
                  className="inline-flex min-h-11 items-center rounded-[4px] px-3 text-[14px] font-medium text-ink hover:bg-paper"
                >
                  Insights
                </Link>
                <Link
                  href="/settings"
                  className="inline-flex min-h-11 items-center rounded-[4px] px-3 text-[14px] font-medium text-ink hover:bg-paper"
                >
                  Settings
                </Link>
              </>
            ) : null}

            {user.kind === "staff" && organization && membership?.status === "active" ? (
              <>
                {organization.type === "institution" ? (
                  <Link
                    href="/coordinator"
                    className="inline-flex min-h-11 items-center rounded-[4px] px-3 text-[14px] font-medium text-ink hover:bg-paper"
                  >
                    Placements
                  </Link>
                ) : (
                  <Link
                    href="/hr"
                    className="inline-flex min-h-11 items-center rounded-[4px] px-3 text-[14px] font-medium text-ink hover:bg-paper"
                  >
                    HR portal
                  </Link>
                )}
                <Link
                  href="/org/team"
                  className="inline-flex min-h-11 items-center rounded-[4px] px-3 text-[14px] font-medium text-ink hover:bg-paper"
                >
                  Team
                </Link>
                <Link
                  href="/org/settings"
                  className="inline-flex min-h-11 items-center rounded-[4px] px-3 text-[14px] font-medium text-ink hover:bg-paper"
                >
                  Organization
                </Link>
              </>
            ) : null}

            {user.kind === "platform_admin" ? (
              <Link
                href="/admin"
                className="inline-flex min-h-11 items-center rounded-[4px] px-3 text-[14px] font-medium text-ink hover:bg-paper"
              >
                Admin queues
              </Link>
            ) : null}

            <Link
              href="/notifications"
              className="inline-flex min-h-11 items-center rounded-[4px] px-3 text-[14px] font-medium text-ink hover:bg-paper"
            >
              Notifications{unreadNotifications > 0 ? ` (${unreadNotifications})` : ""}
            </Link>
            {user.kind !== "platform_admin" ? (
              <Link
                href="/report"
                className="inline-flex min-h-11 items-center rounded-[4px] px-3 text-[14px] font-medium text-ink hover:bg-paper"
              >
                Report fraud
              </Link>
            ) : null}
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
