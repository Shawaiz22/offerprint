/**
 * Prints fresh secrets for .env.local and Vercel. Run once: npx tsx scripts/generate-keys.ts
 */
import { generateKeyPairSync, randomBytes } from "node:crypto";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");

const lines = [
  `OFFERPRINT_SIGNING_PRIVATE_KEY=${privateKey.export({ format: "der", type: "pkcs8" }).toString("base64")}`,
  `OFFERPRINT_SIGNING_PUBLIC_KEY=${publicKey.export({ format: "der", type: "spki" }).toString("base64")}`,
  `DOCUMENT_ENCRYPTION_KEY=${randomBytes(32).toString("base64")}`,
  `PHONE_HASH_PEPPER=${randomBytes(32).toString("base64")}`,
  `BETTER_AUTH_SECRET=${randomBytes(32).toString("base64")}`,
  `CRON_SECRET=${randomBytes(24).toString("base64url")}`,
];

console.log(lines.join("\n"));
