import { createHash } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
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
import { dataAccessLog, offer, shareLink } from "@/server/db/schema";

export const instant = false;

export default async function ShareLinkViewerPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const session = await requireSession();
  if (!session.organization || !can(session.membership, "check_candidates", session.sanctions)) {
    return (
      <div className="min-h-screen bg-paper text-ink">
        <AppHeader session={session} />
        <main id="main-content" className="mx-auto max-w-lg px-4 py-12">
          <h1 className="text-[25px] font-semibold text-ink">Access restricted</h1>
          <p className="mt-2 text-[14px] text-muted-ink">
            Share links open only for logged-in members of a verified organization with candidate
            check permission.
          </p>
        </main>
      </div>
    );
  }

  const { token } = await params;
  const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
  const now = new Date();
  const db = getDb();

  const [row] = await db
    .select({ link: shareLink, off: offer })
    .from(shareLink)
    .innerJoin(offer, eq(shareLink.offerId, offer.id))
    .where(
      and(
        eq(shareLink.tokenHash, tokenHash),
        isNull(shareLink.revokedAt),
        gt(shareLink.expiresAt, now),
        isNull(offer.deletedAt),
      ),
    )
    .limit(1);

  if (!row) {
    notFound();
  }

  await db.insert(dataAccessLog).values({
    viewerUserId: session.user.id,
    viewerOrgId: session.organization.id,
    candidateUserId: row.link.candidateUserId,
    offerId: row.off.id,
    fields: row.link.fields,
    via: "share_link",
  });

  const projected = pickConsentedOfferFields(row.off, row.link.fields);

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
        <h1 className="text-[25px] font-semibold text-ink">Shared offer details</h1>
        <section className="rounded-[8px] border border-rule bg-sheet p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <OfferPrint
              seed={row.off.signature || row.off.fingerprint}
              code={row.off.code}
              status={row.off.verificationStatus as OfferPrintStatus}
              size={56}
            />
            <span className="text-[12.8px] text-muted-ink">
              Expires {formatIstDate(row.link.expiresAt)}
            </span>
          </div>
          <dl className="grid grid-cols-1 gap-3 text-[14px] sm:grid-cols-2">
            {(Object.entries(projected) as [ConsentField, string | number | null][]).map(
              ([key, value]) => (
                <div key={key} className="rounded-[4px] border border-rule bg-paper p-3">
                  <dt className="text-[12.8px] text-muted-ink">{CONSENT_FIELD_LABELS[key]}</dt>
                  <dd className="mt-1 font-medium tabular-nums text-ink">
                    {typeof value === "number" ? formatInr(value) : (value ?? "—")}
                  </dd>
                </div>
              ),
            )}
          </dl>
        </section>
      </main>
    </div>
  );
}
