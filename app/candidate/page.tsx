import { and, desc, eq, inArray, isNull, lte, or } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { ShareLinkForm } from "@/components/candidate/ShareLinkForm";
import { EmptyPrintState } from "@/components/EmptyPrintState";
import { OfferPrint, type OfferPrintStatus } from "@/components/OfferPrint";
import { PageHeader } from "@/components/PageHeader";
import { CONSENT_DEFAULT_DAYS, CONSENT_MAX_DAYS } from "@/lib/constants";
import { CONSENT_FIELD_LABELS, type ConsentField } from "@/lib/consent/fields";
import { formatInr, formatIstDate } from "@/lib/format";
import {
  respondConsentRequestAction,
  revokeConsentAction,
  revokeShareLinkAction,
} from "@/server/actions/consent";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import {
  consentRequest,
  dataAccessLog,
  offer,
  organization,
  shareLink,
  submission,
  userEmail,
} from "@/server/db/schema";

export const instant = false;

export default async function CandidateWorkspacePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await requireSession();
  if (session.user.kind !== "candidate") {
    redirect("/dashboard");
  }

  const params = await searchParams;
  const tab =
    params.tab === "requests" || params.tab === "shared" || params.tab === "activity"
      ? params.tab
      : "offers";

  const db = getDb();
  const now = new Date();

  const candidateOffers = await db
    .select()
    .from(offer)
    .where(
      and(
        eq(offer.candidateUserId, session.user.id),
        isNull(offer.deletedAt),
        or(isNull(offer.sendAfter), lte(offer.sendAfter, now)),
      ),
    )
    .orderBy(desc(offer.createdAt));

  const subs = await db
    .select({ id: submission.id, offerId: submission.offerId })
    .from(submission)
    .where(eq(submission.uploaderUserId, session.user.id));
  const offerToSubId = new Map(subs.map((s) => [s.offerId, s.id]));

  const emails = await db
    .select({ email: userEmail.email })
    .from(userEmail)
    .where(eq(userEmail.userId, session.user.id));
  const emailList = emails.map((e) => e.email);

  const requests = await db
    .select({
      req: consentRequest,
      orgName: organization.displayName,
    })
    .from(consentRequest)
    .innerJoin(organization, eq(consentRequest.requesterOrgId, organization.id))
    .where(
      or(
        eq(consentRequest.candidateUserId, session.user.id),
        emailList.length > 0 ? inArray(consentRequest.candidateEmail, emailList) : undefined,
      ),
    )
    .orderBy(desc(consentRequest.createdAt));

  const links = await db
    .select({ link: shareLink, code: offer.code, issuer: offer.issuerNameAtIssue })
    .from(shareLink)
    .innerJoin(offer, eq(shareLink.offerId, offer.id))
    .where(eq(shareLink.candidateUserId, session.user.id))
    .orderBy(desc(shareLink.createdAt));

  const accessLogs = await db
    .select({
      log: dataAccessLog,
      orgName: organization.displayName,
      offerCode: offer.code,
    })
    .from(dataAccessLog)
    .innerJoin(organization, eq(dataAccessLog.viewerOrgId, organization.id))
    .innerJoin(offer, eq(dataAccessLog.offerId, offer.id))
    .where(eq(dataAccessLog.candidateUserId, session.user.id))
    .orderBy(desc(dataAccessLog.at))
    .limit(20);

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

        <nav aria-label="Candidate sections" className="flex flex-wrap gap-2 border-b border-rule pb-2">
          {(["offers", "requests", "shared", "activity"] as const).map((t) => (
            <Link
              key={t}
              href={`/candidate?tab=${t}`}
              className={`inline-flex min-h-11 items-center rounded-[4px] px-4 text-[14px] font-medium capitalize transition-colors duration-150 ${
                tab === t
                  ? "border border-rule bg-sheet text-stamp"
                  : "text-muted-ink hover:bg-sheet/60 hover:text-ink"
              }`}
            >
              {t}
            </Link>
          ))}
        </nav>

        {tab === "offers" ? (
          candidateOffers.length === 0 ? (
            <EmptyPrintState
              title="No offers yet"
              description={`Upload a letter you received, or wait for a company to send one to ${session.user.email}.`}
              ctaLabel="Upload a letter"
              ctaHref="/candidate/upload"
            />
          ) : (
            <ul className="space-y-4">
              {candidateOffers.map((item) => {
                const subId = offerToSubId.get(item.id);
                const href = subId ? `/submissions/${subId}` : `/offers/${item.id}`;
                return (
                  <li key={item.id} className="rounded-[8px] border border-rule bg-sheet p-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <OfferPrint
                        seed={item.signature || item.fingerprint}
                        code={item.code}
                        status={
                          item.offerStatus === "Withdrawn"
                            ? "Withdrawn"
                            : (item.verificationStatus as OfferPrintStatus)
                        }
                        size={56}
                      />
                      <div className="flex-1 min-w-[200px]">
                        <p className="text-[16px] font-semibold text-ink">
                          {item.issuerNameAtIssue} — {item.role}
                        </p>
                        <p className="text-[14px] text-muted-ink tabular-nums">
                          {formatInr(item.annualCtc)} · {item.offerStatus}
                        </p>
                      </div>
                      <Link
                        href={href}
                        className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 text-[14px] font-medium text-stamp"
                      >
                        Open
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          )
        ) : null}

        {tab === "requests" ? (
          <div className="space-y-4">
            {requests.length === 0 ? (
              <p className="rounded-[8px] border border-rule bg-sheet p-6 text-[14px] text-muted-ink">
                No consent requests from companies yet.
              </p>
            ) : (
              requests.map(({ req, orgName }) => (
                <div key={req.id} className="rounded-[8px] border border-rule bg-sheet p-5 space-y-3 text-[14px]">
                  <div className="flex flex-wrap justify-between gap-2">
                    <div>
                      <p className="font-semibold text-ink">{orgName} requested access</p>
                      <p className="text-muted-ink">Purpose: {req.purpose}</p>
                    </div>
                    <span className="font-medium text-ink">{req.status}</span>
                  </div>

                  {req.status === "pending" && candidateOffers.length > 0 ? (
                    <form
                      action={async (fd) => {
                        "use server";
                        await respondConsentRequestAction(fd);
                      }}
                      className="space-y-3 border-t border-rule pt-3"
                    >
                      <input type="hidden" name="requestId" value={req.id} />
                      <fieldset className="space-y-1">
                        <legend className="font-medium text-ink">Select offers to share</legend>
                        {candidateOffers.map((o) => (
                          <label key={o.id} className="flex items-center gap-2">
                            <input type="checkbox" name="offerIds" value={o.id} />
                            <span>
                              {o.code} — {o.issuerNameAtIssue} ({o.role})
                            </span>
                          </label>
                        ))}
                      </fieldset>
                      <fieldset className="space-y-1">
                        <legend className="font-medium text-ink">Select fields</legend>
                        <div className="flex flex-wrap gap-3">
                          {req.requestedFields.map((f) => (
                            <label key={f} className="inline-flex items-center gap-1.5">
                              <input type="checkbox" name="fields" value={f} defaultChecked />
                              <span>{CONSENT_FIELD_LABELS[f as ConsentField] ?? f}</span>
                            </label>
                          ))}
                        </div>
                      </fieldset>
                      <div>
                        <label htmlFor={`days-${req.id}`} className="block font-medium text-ink">
                          Access duration (days, max {CONSENT_MAX_DAYS})
                        </label>
                        <input
                          id={`days-${req.id}`}
                          name="days"
                          type="number"
                          min={1}
                          max={CONSENT_MAX_DAYS}
                          defaultValue={CONSENT_DEFAULT_DAYS}
                          className="mt-1 block min-h-11 w-28 rounded-[4px] border border-rule px-3 py-1.5 tabular-nums"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          name="decision"
                          value="approved"
                          className="inline-flex min-h-11 items-center rounded-[4px] bg-verified px-4 py-2 font-medium text-white"
                        >
                          Approve access
                        </button>
                        <button
                          type="submit"
                          name="decision"
                          value="declined"
                          className="inline-flex min-h-11 items-center rounded-[4px] border border-rule px-4 py-2 font-medium text-rejected"
                        >
                          Decline
                        </button>
                      </div>
                    </form>
                  ) : null}

                  {req.status === "approved" ? (
                    <form
                      action={async (fd) => {
                        "use server";
                        await revokeConsentAction(fd);
                      }}
                    >
                      <input type="hidden" name="requestId" value={req.id} />
                      <button
                        type="submit"
                        className="inline-flex min-h-11 items-center rounded-[4px] border border-rejected px-4 py-1.5 font-medium text-rejected"
                      >
                        Revoke access
                      </button>
                    </form>
                  ) : null}
                </div>
              ))
            )}
          </div>
        ) : null}

        {tab === "shared" ? (
          <div className="space-y-6">
            {candidateOffers.length > 0 ? (
              <section className="rounded-[8px] border border-rule bg-sheet p-6">
                <h2 className="mb-4 text-[20px] font-semibold text-ink">Create a share link</h2>
                <ShareLinkForm
                  offers={candidateOffers.map((o) => ({
                    id: o.id,
                    code: o.code,
                    issuerNameAtIssue: o.issuerNameAtIssue,
                    role: o.role,
                  }))}
                />
              </section>
            ) : null}

            <section className="rounded-[8px] border border-rule bg-sheet p-6">
              <h2 className="mb-3 text-[20px] font-semibold text-ink">Your share links</h2>
              {links.length === 0 ? (
                <p className="text-[14px] text-muted-ink">No share links created yet.</p>
              ) : (
                <ul className="divide-y divide-rule text-[14px]">
                  {links.map(({ link, code, issuer }) => (
                    <li key={link.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div>
                        <p className="font-medium text-ink">
                          {code} — {issuer}
                        </p>
                        <p className="text-[12.8px] text-muted-ink">
                          Fields: {link.fields.join(", ")} ·{" "}
                          {link.revokedAt
                            ? "Revoked"
                            : `Expires ${formatIstDate(link.expiresAt)}`}
                        </p>
                      </div>
                      {!link.revokedAt ? (
                        <form
                          action={async (fd) => {
                            "use server";
                            await revokeShareLinkAction(fd);
                          }}
                        >
                          <input type="hidden" name="linkId" value={link.id} />
                          <button
                            type="submit"
                            className="inline-flex min-h-11 items-center rounded-[4px] border border-rule px-3 text-[12.8px] text-rejected"
                          >
                            Revoke
                          </button>
                        </form>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        ) : null}

        {tab === "activity" ? (
          <section className="rounded-[8px] border border-rule bg-sheet p-6">
            <h2 className="mb-3 text-[20px] font-semibold text-ink">Who saw what</h2>
            {accessLogs.length === 0 ? (
              <p className="text-[14px] text-muted-ink">No organization has viewed your data yet.</p>
            ) : (
              <ul className="divide-y divide-rule text-[14px]">
                {accessLogs.map(({ log, orgName, offerCode }) => (
                  <li key={log.id} className="py-2.5">
                    <strong>{orgName}</strong> viewed {log.fields.join(", ")} on{" "}
                    <span className="font-mono">{offerCode}</span> on {formatIstDate(log.at)} (via{" "}
                    {log.via})
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
      </main>
    </div>
  );
}
