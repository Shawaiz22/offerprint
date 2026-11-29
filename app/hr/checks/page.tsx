import { and, desc, eq, gt, isNull } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { RequestConsentForm } from "@/components/hr/RequestConsentForm";
import { OfferPrint, type OfferPrintStatus } from "@/components/OfferPrint";
import {
  CONSENT_FIELD_LABELS,
  pickConsentedOfferFields,
  type ConsentField,
} from "@/lib/consent/fields";
import { formatInr, formatIstDate } from "@/lib/format";
import { can } from "@/lib/permissions";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import {
  consentGrant,
  consentRequest,
  dataAccessLog,
  offer,
} from "@/server/db/schema";

export const instant = false;

export default async function HrChecksPage() {
  const session = await requireSession();
  if (!session.organization || !can(session.membership, "check_candidates", session.sanctions)) {
    redirect("/hr");
  }

  const db = getDb();
  const org = session.organization;
  const now = new Date();

  const requests = await db
    .select()
    .from(consentRequest)
    .where(eq(consentRequest.requesterOrgId, org.id))
    .orderBy(desc(consentRequest.createdAt))
    .limit(20);

  const grants = await db
    .select({
      grant: consentGrant,
      req: consentRequest,
      off: offer,
    })
    .from(consentGrant)
    .innerJoin(consentRequest, eq(consentGrant.consentRequestId, consentRequest.id))
    .innerJoin(offer, eq(consentGrant.offerId, offer.id))
    .where(
      and(
        eq(consentRequest.requesterOrgId, org.id),
        eq(consentRequest.status, "approved"),
        isNull(consentGrant.revokedAt),
        gt(consentGrant.expiresAt, now),
        isNull(offer.deletedAt),
      ),
    )
    .orderBy(desc(consentGrant.createdAt));

  for (const { grant, off } of grants) {
    if (off.candidateUserId) {
      await db.insert(dataAccessLog).values({
        viewerUserId: session.user.id,
        viewerOrgId: org.id,
        candidateUserId: off.candidateUserId,
        offerId: off.id,
        fields: grant.fields,
        via: "consent",
      });
    }
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-[25px] font-semibold text-ink">Candidate checks</h1>
            <p className="text-[14px] text-muted-ink">
              Request consent to view verified offer details. Every view is logged.
            </p>
          </div>
          <Link href="/hr" className="text-[14px] text-stamp underline">
            Back to HR portal
          </Link>
        </div>

        <section className="rounded-[8px] border border-rule bg-sheet p-6">
          <h2 className="mb-4 text-[20px] font-semibold text-ink">Request consent</h2>
          <RequestConsentForm />
        </section>

        <section className="rounded-[8px] border border-rule bg-sheet p-6 space-y-4">
          <h2 className="text-[20px] font-semibold text-ink">
            Approved offer cards ({grants.length})
          </h2>
          {grants.length === 0 ? (
            <p className="text-[14px] text-muted-ink">No active consented offers yet.</p>
          ) : (
            <div className="space-y-4">
              {grants.map(({ grant, req, off }) => {
                const projected = pickConsentedOfferFields(off, grant.fields);
                return (
                  <div key={grant.id} className="rounded-[8px] border border-rule bg-paper p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <OfferPrint
                        seed={off.signature || off.fingerprint}
                        code={off.code}
                        status={off.verificationStatus as OfferPrintStatus}
                        size={56}
                      />
                      <span className="text-[12.8px] text-muted-ink">
                        For {req.candidateEmail} · Expires {formatIstDate(grant.expiresAt)}
                      </span>
                    </div>

                    <dl className="grid grid-cols-1 gap-3 text-[14px] sm:grid-cols-3">
                      {(Object.entries(projected) as [ConsentField, string | number | null][]).map(
                        ([key, value]) => (
                          <div key={key} className="rounded-[4px] border border-rule bg-sheet p-3">
                            <dt className="text-[12.8px] text-muted-ink">
                              {CONSENT_FIELD_LABELS[key]}
                            </dt>
                            <dd className="mt-1 font-medium tabular-nums text-ink">
                              {typeof value === "number" ? formatInr(value) : (value ?? "—")}
                            </dd>
                          </div>
                        ),
                      )}
                    </dl>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-[8px] border border-rule bg-sheet p-6">
          <h2 className="mb-3 text-[20px] font-semibold text-ink">Sent requests</h2>
          {requests.length === 0 ? (
            <p className="text-[14px] text-muted-ink">No consent requests sent yet.</p>
          ) : (
            <ul className="divide-y divide-rule text-[14px]">
              {requests.map((r) => (
                <li key={r.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                  <span>
                    {r.candidateEmail} — {r.purpose}
                  </span>
                  <span className="font-medium text-ink">{r.status}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
