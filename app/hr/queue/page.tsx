import { and, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { formatInr } from "@/lib/format";
import { can } from "@/lib/permissions";
import { decideVerificationRequestAction } from "@/server/actions/verification-decision";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { offer, verificationRequest } from "@/server/db/schema";

export const instant = false;

export default async function HrVerificationQueuePage() {
  const session = await requireSession();
  if (!session.organization || !can(session.membership, "verify_offers", session.sanctions)) {
    redirect("/hr");
  }

  const db = getDb();
  const items = await db
    .select({ vr: verificationRequest, off: offer })
    .from(verificationRequest)
    .innerJoin(offer, eq(verificationRequest.offerId, offer.id))
    .where(
      and(
        eq(verificationRequest.orgId, session.organization.id),
        eq(verificationRequest.status, "open"),
      ),
    )
    .orderBy(desc(verificationRequest.createdAt));

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex items-center justify-between">
          <h1 className="text-[25px] font-semibold text-ink">Verification queue</h1>
          <Link href="/hr" className="text-[14px] text-stamp underline">
            Back to HR portal
          </Link>
        </div>

        {items.length === 0 ? (
          <p className="rounded-[8px] border border-rule bg-sheet p-6 text-[14px] text-muted-ink">
            No candidate submissions waiting for verification.
          </p>
        ) : (
          <div className="space-y-4">
            {items.map(({ vr, off }) => (
              <div key={vr.id} className="rounded-[8px] border border-rule bg-sheet p-5 space-y-3 text-[14px]">
                <div className="flex flex-wrap justify-between gap-2">
                  <div>
                    <p className="font-semibold text-ink">
                      {off.candidateName ?? "Candidate"} — {off.role}
                    </p>
                    <p className="text-muted-ink">
                      Code: <span className="font-mono">{off.code}</span> · CTC:{" "}
                      <span className="tabular-nums">{formatInr(off.annualCtc)}</span> · Offer date:{" "}
                      {off.offerDate}
                    </p>
                  </div>
                  {off.letterDocumentId ? (
                    <a
                      href={`/api/documents/${off.letterDocumentId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-stamp underline"
                    >
                      View uploaded letter
                    </a>
                  ) : null}
                </div>

                <form
                  action={async (fd) => {
                    "use server";
                    await decideVerificationRequestAction(fd);
                  }}
                  className="flex flex-wrap items-end gap-3 border-t border-rule pt-3"
                >
                  <input type="hidden" name="requestId" value={vr.id} />
                  <div className="flex-1 min-w-[200px]">
                    <label htmlFor={`vr-reason-${vr.id}`} className="block text-[12.8px] text-muted-ink">
                      Rejection reason (required if rejecting)
                    </label>
                    <input
                      id={`vr-reason-${vr.id}`}
                      name="reason"
                      type="text"
                      maxLength={300}
                      className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule px-3 py-1.5 text-[14px]"
                    />
                  </div>
                  <button
                    type="submit"
                    name="decision"
                    value="confirmed"
                    className="inline-flex min-h-11 items-center rounded-[4px] bg-verified px-4 py-2 font-medium text-white"
                  >
                    Confirm &amp; sign
                  </button>
                  <button
                    type="submit"
                    name="decision"
                    value="rejected"
                    className="inline-flex min-h-11 items-center rounded-[4px] border border-rejected px-4 py-2 font-medium text-rejected"
                  >
                    Reject
                  </button>
                </form>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
