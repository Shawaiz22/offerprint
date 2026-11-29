import { createPublicKey } from "node:crypto";
import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";

/** Publishes Offerprint's Ed25519 public key so anyone can verify offer signatures. */
export async function GET() {
  const { OFFERPRINT_SIGNING_PUBLIC_KEY } = getEnv();
  if (!OFFERPRINT_SIGNING_PUBLIC_KEY) {
    return NextResponse.json({ error: "Signing key not configured" }, { status: 503 });
  }

  const keyObj = createPublicKey({
    key: Buffer.from(OFFERPRINT_SIGNING_PUBLIC_KEY, "base64"),
    format: "der",
    type: "spki",
  });
  const pem = keyObj.export({ format: "pem", type: "spki" }).toString();

  return NextResponse.json(
    {
      algorithm: "Ed25519",
      spkiBase64: OFFERPRINT_SIGNING_PUBLIC_KEY,
      pem,
    },
    {
      headers: {
        "Cache-Control": "public, max-age=3600",
      },
    },
  );
}
