import { and, eq, isNull } from "drizzle-orm";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { offer } from "@/server/db/schema";
import { checkRateLimit } from "@/server/rate-limit";

export const instant = false;

export default async function VerifyLookupPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; email?: string }>;
}) {
  const params = await searchParams;
  const code = params.code?.trim().toUpperCase() ?? "";
  const email = params.email?.trim().toLowerCase() ?? "";

  if (!code || !email) {
    return (
      <div className="min-h-screen bg-paper text-ink">
        <main id="main-content" className="mx-auto max-w-lg px-4 py-12">
          <h1 className="text-[25px] font-semibold text-ink">Check an offer letter</h1>
          <p className="mt-2 text-[14px] text-muted-ink">
            Both the offer code and the candidate email are required to look up an offer.
          </p>
          <Link href="/" className="mt-4 inline-block text-[14px] text-stamp underline">
            Back to Offerprint
          </Link>
        </main>
      </div>
    );
  }

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  const rl = await checkRateLimit("verifyPage", ip);
  if (!rl.allowed) {
    return (
      <div className="min-h-screen bg-paper text-ink">
        <main id="main-content" className="mx-auto max-w-lg px-4 py-12">
          <h1 className="text-[25px] font-semibold text-ink">Too many checks</h1>
          <p className="mt-2 text-[14px] text-muted-ink">Wait a few minutes and try again.</p>
        </main>
      </div>
    );
  }

  const db = getDb();
  const [matched] = await db
    .select({ verifyToken: offer.verifyToken })
    .from(offer)
    .where(
      and(
        eq(offer.code, code),
        eq(offer.candidateEmail, email),
        isNull(offer.deletedAt),
      ),
    )
    .limit(1);

  if (matched) {
    redirect(`/verify/${matched.verifyToken}`);
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      <main id="main-content" className="mx-auto max-w-lg px-4 py-12">
        <h1 className="text-[25px] font-semibold text-ink">No matching offer found</h1>
        <p className="mt-2 text-[14px] text-muted-ink">
          Check that both the offer code and candidate email match what appears on the letter.
        </p>
        <Link href="/" className="mt-4 inline-block text-[14px] text-stamp underline">
          Try another check
        </Link>
      </main>
    </div>
  );
}
