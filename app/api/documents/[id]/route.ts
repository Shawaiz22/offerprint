import { and, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { decryptDocument } from "@/lib/crypto/document-encryption";
import { getEnv } from "@/lib/env";
import { getSessionContext } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { document } from "@/server/db/schema";

/** Serves an encrypted document only after verifying authentication and access rights. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSessionContext();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const db = getDb();
  const [doc] = await db
    .select()
    .from(document)
    .where(and(eq(document.id, id), isNull(document.deletedAt)))
    .limit(1);

  if (!doc) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const isAdmin = session.user.kind === "platform_admin";
  const isOwner = doc.ownerUserId === session.user.id;
  const isSameOrg =
    doc.orgId !== null &&
    session.organization?.id === doc.orgId &&
    session.membership?.status === "active";

  if (!isAdmin && !isOwner && !isSameOrg) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const env = getEnv();
  const plaintext = decryptDocument(
    {
      ciphertext: doc.ciphertext,
      iv: doc.iv,
      authTag: doc.authTag,
    },
    env.DOCUMENT_ENCRYPTION_KEY,
  );

  return new NextResponse(new Uint8Array(plaintext), {
    status: 200,
    headers: {
      "Content-Type": doc.mime,
      "Content-Disposition": `inline; filename="document-${doc.id}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
