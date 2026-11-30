import { and, eq, isNull } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { CopyButton } from "@/components/CopyButton";
import { OfferPrint, type OfferPrintStatus } from "@/components/OfferPrint";
import { formatInr, formatLpa } from "@/lib/format";
import { can } from "@/lib/permissions";
import {
  candidateOfferFlagAction,
  candidateOfferStatusAction,
  companyOfferStatusAction,
} from "@/server/actions/offers";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { offer } from "@/server/db/schema";

export const instant = false;

export default async function OfferDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession();
  const { id } = await params;

  const db = getDb();
  const [row] = await db
    .select()
    .from(offer)
    .where(and(eq(offer.id, id), isNull(offer.deletedAt)))
    .limit(1);

  if (!row) {
    notFound();
  }

  const isCandidateOwner =
    session.user.kind === "candidate" &&
    row.candidateUserId === session.user.id &&
    (row.sendAfter === null || row.sendAfter <= new Date());
  const isIssuerStaff =
    session.organization !== null && row.orgId === session.organization.id;
  const isAdmin = session.user.kind === "platform_admin";

  if (!isCandidateOwner && !isIssuerStaff && !isAdmin) {
    notFound();
  }

  const canIssue =
    isIssuerStaff && can(session.membership, "issue_offers", session.sanctions);

  const printStatus: OfferPrintStatus =
    row.offerStatus === "Withdrawn"
      ? "Withdrawn"
      : (row.verificationStatus as OfferPrintStatus);

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-mono text-[14px] text-muted-ink">{row.code}</p>
              <CopyButton value={row.code} label="Copy code" />
            </div>
            <h1 className="text-[25px] font-semibold text-ink">
              {row.issuerNameAtIssue} — {row.role}
            </h1>
          </div>
          <Link
            href={isCandidateOwner ? "/candidate" : "/hr"}
            className="text-[14px] text-stamp underline"
          >
            Back
          </Link>
        </div>

        <section className="rounded-[8px] border border-rule bg-sheet p-6">
          <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
            <OfferPrint
              seed={row.signature || row.fingerprint}
              code={row.code}
              status={printStatus}
              size={160}
            />
            <dl className="grid flex-1 grid-cols-1 gap-3 text-[14px] sm:grid-cols-2">
              <div>
                <dt className="text-muted-ink">Issued to</dt>
                <dd className="font-medium text-ink">
                  {row.candidateName ?? "—"} ({row.candidateEmail ?? "—"})
                </dd>
              </div>
              <div>
                <dt className="text-muted-ink">Offer status</dt>
                <dd className="font-medium text-ink">
                  {row.offerStatus}
                  {row.offerStatus === "Joined" && !row.joinedConfirmedAt
                    ? " (waiting for candidate)"
                    : ""}
                  {row.statusReason ? ` — ${row.statusReason}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-muted-ink">Annual CTC</dt>
                <dd className="font-medium tabular-nums text-ink">
                  {formatInr(row.annualCtc)} ({formatLpa(row.annualCtc)})
                </dd>
              </div>
              <div>
                <dt className="text-muted-ink">Fixed / Variable</dt>
                <dd className="tabular-nums text-ink">
                  {formatInr(row.annualFixed)} / {formatInr(row.annualVariable ?? 0)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-ink">Offer date / Joining</dt>
                <dd className="tabular-nums text-ink">
                  {row.offerDate} / {row.joiningDate ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-ink">Public verify link</dt>
                <dd>
                  <Link href={`/verify/${row.verifyToken}`} className="text-stamp underline">
                    Open verify page
                  </Link>
                </dd>
              </div>
            </dl>
          </div>

          {row.letterDocumentId ? (
            <div className="mt-4 border-t border-rule pt-4">
              <a
                href={`/api/documents/${row.letterDocumentId}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 text-[14px] font-medium text-stamp underline"
              >
                Download offer letter PDF
              </a>
            </div>
          ) : null}
        </section>

        {isCandidateOwner ? (
          <section className="rounded-[8px] border border-rule bg-sheet p-6 space-y-4">
            <h2 className="text-[20px] font-semibold text-ink">Your response</h2>

            {row.offerStatus === "Offered" ? (
              <div className="flex flex-wrap gap-3">
                <form
                  action={async (fd) => {
                    "use server";
                    await candidateOfferStatusAction(fd);
                  }}
                >
                  <input type="hidden" name="offerId" value={row.id} />
                  <input type="hidden" name="actionType" value="Accepted" />
                  <button
                    type="submit"
                    className="inline-flex min-h-11 items-center rounded-[4px] bg-verified px-4 py-2 text-[14px] font-medium text-white"
                  >
                    Accept offer
                  </button>
                </form>
                <form
                  action={async (fd) => {
                    "use server";
                    await candidateOfferStatusAction(fd);
                  }}
                >
                  <input type="hidden" name="offerId" value={row.id} />
                  <input type="hidden" name="actionType" value="Declined" />
                  <button
                    type="submit"
                    className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 text-[14px] font-medium text-ink"
                  >
                    Decline offer
                  </button>
                </form>
              </div>
            ) : null}

            {row.offerStatus === "Joined" && !row.joinedConfirmedAt ? (
              <form
                action={async (fd) => {
                  "use server";
                  await candidateOfferStatusAction(fd);
                }}
              >
                <input type="hidden" name="offerId" value={row.id} />
                <input type="hidden" name="actionType" value="confirm_joined" />
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-4 py-2 text-[14px] font-medium text-white"
                >
                  Confirm Joined
                </button>
              </form>
            ) : null}

            <div className="flex flex-wrap gap-3 border-t border-rule pt-4">
              <form
                action={async (fd) => {
                  "use server";
                  await candidateOfferFlagAction(fd);
                }}
              >
                <input type="hidden" name="offerId" value={row.id} />
                <input type="hidden" name="flag" value="not_me" />
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center rounded-[4px] border border-rejected bg-sheet px-4 py-2 text-[14px] font-medium text-rejected"
                >
                  Not me
                </button>
              </form>
              <form
                action={async (fd) => {
                  "use server";
                  await candidateOfferFlagAction(fd);
                }}
              >
                <input type="hidden" name="offerId" value={row.id} />
                <input type="hidden" name="flag" value="details_wrong" />
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center rounded-[4px] border border-pending bg-sheet px-4 py-2 text-[14px] font-medium text-pending"
                >
                  Details look wrong
                </button>
              </form>
            </div>
          </section>
        ) : null}

        {canIssue ? (
          <section className="rounded-[8px] border border-rule bg-sheet p-6 space-y-4">
            <h2 className="text-[20px] font-semibold text-ink">Company actions</h2>

            {row.offerStatus === "Accepted" ? (
              <form
                action={async (fd) => {
                  "use server";
                  await companyOfferStatusAction(fd);
                }}
              >
                <input type="hidden" name="offerId" value={row.id} />
                <input type="hidden" name="targetStatus" value="Joined" />
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-4 py-2 text-[14px] font-medium text-white"
                >
                  Mark Joined
                </button>
              </form>
            ) : null}

            {row.offerStatus !== "Withdrawn" ? (
              <form
                action={async (fd) => {
                  "use server";
                  await companyOfferStatusAction(fd);
                }}
                className="flex flex-wrap items-end gap-3 border-t border-rule pt-4"
              >
                <input type="hidden" name="offerId" value={row.id} />
                <input type="hidden" name="targetStatus" value="Withdrawn" />
                <div className="flex-1 min-w-[220px]">
                  <label htmlFor="withdraw-reason" className="block text-[14px] font-medium text-ink">
                    Withdrawal reason (required)
                  </label>
                  <input
                    id="withdraw-reason"
                    name="reason"
                    type="text"
                    required
                    minLength={3}
                    maxLength={300}
                    placeholder="Issued in error"
                    className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center rounded-[4px] border border-rejected bg-sheet px-4 py-2 text-[14px] font-medium text-rejected"
                >
                  Withdraw offer
                </button>
              </form>
            ) : null}
          </section>
        ) : null}
      </main>
    </div>
  );
}
