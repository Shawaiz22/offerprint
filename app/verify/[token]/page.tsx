import { and, eq, isNull } from "drizzle-orm";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OfferPrint, type OfferPrintStatus } from "@/components/OfferPrint";
import { CtcMatchForm } from "@/components/verify/CtcMatchForm";
import { getDb } from "@/server/db";
import { offer, organization } from "@/server/db/schema";
import { checkRateLimit } from "@/server/rate-limit";

export const instant = false;

export default async function PublicVerifyTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  const rl = await checkRateLimit("verifyPage", ip);
  if (!rl.allowed) {
    return (
      <div className="min-h-screen bg-paper text-ink">
        <main id="main-content" className="mx-auto max-w-lg px-4 py-12">
          <h1 className="text-[25px] font-semibold text-ink">Too many requests</h1>
          <p className="mt-2 text-[14px] text-muted-ink">Wait a few minutes and try again.</p>
        </main>
      </div>
    );
  }

  const db = getDb();
  const [row] = await db
    .select({
      code: offer.code,
      verifyToken: offer.verifyToken,
      issuerNameAtIssue: offer.issuerNameAtIssue,
      issuerDomain: offer.issuerDomain,
      offerDate: offer.offerDate,
      offerStatus: offer.offerStatus,
      verificationStatus: offer.verificationStatus,
      signature: offer.signature,
      fingerprint: offer.fingerprint,
      orgStatus: organization.status,
      isDemo: organization.isDemo,
    })
    .from(offer)
    .leftJoin(organization, eq(offer.orgId, organization.id))
    .where(and(eq(offer.verifyToken, token), isNull(offer.deletedAt)))
    .limit(1);

  if (!row) {
    notFound();
  }

  const printStatus: OfferPrintStatus =
    row.offerStatus === "Withdrawn" ? "Withdrawn" : (row.verificationStatus as OfferPrintStatus);
  const issuerSuspended = row.orgStatus === "suspended";

  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="border-b border-rule bg-sheet">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="text-[20px] font-semibold text-ink">
            Offerprint
          </Link>
          {row.isDemo ? (
            <span className="rounded-[4px] border border-rule bg-paper px-2 py-0.5 text-[12.8px] text-muted-ink">
              Demo data
            </span>
          ) : null}
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
        <section className="rounded-[8px] border border-rule bg-sheet p-6">
          <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
            <OfferPrint
              seed={row.signature || row.fingerprint}
              code={row.code}
              status={printStatus}
              size={160}
              animate
            />
            <div className="space-y-2">
              <p className="font-mono text-[14px] text-muted-ink">{row.code}</p>
              <h1 className="text-[25px] font-semibold text-ink">{row.issuerNameAtIssue}</h1>
              <div className="flex flex-wrap gap-2 text-[12.8px]">
                {row.orgStatus === "verified" ? (
                  <span className="rounded-[4px] border border-verified px-2 py-0.5 font-medium text-verified">
                    Verified company
                  </span>
                ) : null}
                {issuerSuspended ? (
                  <span className="rounded-[4px] border border-rejected px-2 py-0.5 font-medium text-rejected">
                    Issuer suspended
                  </span>
                ) : null}
              </div>
              <p className="text-[14px] text-muted-ink tabular-nums">
                Issue date: {row.offerDate}
              </p>
              <p className="text-[12.8px] text-muted-ink">
                No candidate name or salary is shown on public verification pages.
              </p>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="ctc-match-heading"
          className="rounded-[8px] border border-rule bg-sheet p-6"
        >
          <h2 id="ctc-match-heading" className="text-[20px] font-semibold text-ink">
            Check CTC amount
          </h2>
          <p className="mt-1 mb-4 text-[14px] text-muted-ink">
            Confirm whether the CTC printed on the letter matches the issuer&apos;s record.
          </p>
          <CtcMatchForm verifyToken={row.verifyToken} />
        </section>
      </main>
    </div>
  );
}
