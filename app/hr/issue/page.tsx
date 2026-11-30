import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { BulkCsvOfferForm } from "@/components/hr/BulkCsvOfferForm";
import { SingleOfferForm } from "@/components/hr/SingleOfferForm";
import { can } from "@/lib/permissions";
import { requireSession } from "@/server/auth/guards";

export const instant = false;

export default async function HrIssueOfferPage() {
  const session = await requireSession();
  if (!session.organization || !can(session.membership, "issue_offers", session.sanctions)) {
    redirect("/hr");
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6">
        <div>
          <h1 className="text-[25px] font-semibold text-ink">Issue offers</h1>
          <p className="mt-1 text-[14px] text-muted-ink">
            Every offer is digitally signed and gets a {session.organization.undoWindowMinutes}
            -minute undo window before emails are sent.
          </p>
        </div>

        <section aria-labelledby="single-offer-heading" className="rounded-[8px] border border-rule bg-sheet p-6">
          <h2 id="single-offer-heading" className="mb-4 text-[20px] font-semibold text-ink">
            Single offer
          </h2>
          <SingleOfferForm undoWindowMinutes={session.organization.undoWindowMinutes} />
        </section>

        <section aria-labelledby="bulk-csv-heading" className="rounded-[8px] border border-rule bg-sheet p-6">
          <h2 id="bulk-csv-heading" className="mb-4 text-[20px] font-semibold text-ink">
            CSV bulk issue
          </h2>
          <BulkCsvOfferForm />
        </section>
      </main>
    </div>
  );
}
