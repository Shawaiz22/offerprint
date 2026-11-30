import Link from "next/link";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { CandidateActivityTab } from "@/components/candidate/CandidateActivityTab";
import { CandidateOffersTab } from "@/components/candidate/CandidateOffersTab";
import { CandidateRequestsTab } from "@/components/candidate/CandidateRequestsTab";
import { CandidateSharedTab } from "@/components/candidate/CandidateSharedTab";
import { PageHeader } from "@/components/PageHeader";
import { requireSession } from "@/server/auth/guards";
import {
  loadCandidateAccessLogs,
  loadCandidateOffers,
  loadCandidateRequests,
  loadCandidateShareLinks,
} from "./workspace-data";

export const instant = false;

const TABS = ["offers", "requests", "shared", "activity"] as const;
type Tab = (typeof TABS)[number];

function parseTab(value: string | undefined): Tab {
  return TABS.find((t) => t === value) ?? "offers";
}

function TabNav({ active }: { active: Tab }) {
  return (
    <nav aria-label="Candidate sections" className="flex flex-wrap gap-2 border-b border-rule pb-2">
      {TABS.map((t) => (
        <Link
          key={t}
          href={`/candidate?tab=${t}`}
          className={`inline-flex min-h-11 items-center rounded-[4px] px-4 text-[14px] font-medium capitalize transition-colors duration-150 ${
            active === t
              ? "border border-rule bg-sheet text-stamp"
              : "text-muted-ink hover:bg-sheet/60 hover:text-ink"
          }`}
        >
          {t}
        </Link>
      ))}
    </nav>
  );
}

async function TabContent({ tab, userId, email }: { tab: Tab; userId: string; email: string }) {
  if (tab === "activity") {
    return <CandidateActivityTab logs={await loadCandidateAccessLogs(userId)} />;
  }
  if (tab === "shared") {
    const [{ offers }, links] = await Promise.all([loadCandidateOffers(userId), loadCandidateShareLinks(userId)]);
    return <CandidateSharedTab offers={offers} links={links} />;
  }
  if (tab === "requests") {
    const [{ offers }, requests] = await Promise.all([loadCandidateOffers(userId), loadCandidateRequests(userId)]);
    return <CandidateRequestsTab requests={requests} offers={offers} />;
  }
  const { offers, offerToSubId } = await loadCandidateOffers(userId);
  return <CandidateOffersTab offers={offers} offerToSubId={offerToSubId} email={email} />;
}

export default async function CandidateWorkspacePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await requireSession();
  if (session.user.kind !== "candidate") {
    redirect("/dashboard");
  }
  const tab = parseTab((await searchParams).tab);

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        <PageHeader
          title="Your offers"
          subtitle="Verified offers from issuers and letters you uploaded for checking."
          actions={
            <Link
              href="/candidate/upload"
              className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white hover:opacity-95"
            >
              Upload a letter
            </Link>
          }
        />
        <TabNav active={tab} />
        <TabContent tab={tab} userId={session.user.id} email={session.user.email} />
      </main>
    </div>
  );
}
