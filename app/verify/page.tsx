import { and, eq, isNull } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LookupMessage } from "@/components/verify/LookupMessage";
import { getDb } from "@/server/db";
import { offer } from "@/server/db/schema";
import { checkRateLimit } from "@/server/rate-limit";

export const instant = false;

async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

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
      <LookupMessage
        title="Check an offer letter"
        body="Both the offer code and the candidate email are required to look up an offer."
        link={{ href: "/", label: "Back to Offerprint" }}
      />
    );
  }

  const rl = await checkRateLimit("verifyPage", await clientIp());
  if (!rl.allowed) {
    return <LookupMessage title="Too many checks" body="Wait a few minutes and try again." />;
  }

  const [matched] = await getDb()
    .select({ verifyToken: offer.verifyToken })
    .from(offer)
    .where(and(eq(offer.code, code), eq(offer.candidateEmail, email), isNull(offer.deletedAt)))
    .limit(1);

  if (matched) {
    redirect(`/verify/${matched.verifyToken}`);
  }

  return (
    <LookupMessage
      title="No matching offer found"
      body="Check that both the offer code and candidate email match what appears on the letter."
      link={{ href: "/", label: "Try another check" }}
    />
  );
}
