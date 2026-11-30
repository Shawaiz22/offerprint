import { beforeEach, describe, expect, it } from "vitest";
import { sha256Hex } from "@/lib/auth/otp";
import { chainArg, entriesOf } from "@/tests/helpers/db-history";
import { createFakeDb } from "@/tests/helpers/fake-db";
import type { AppDb } from "@/server/db";
import { consumeExtraEmailOtp, extraEmailIdentifier } from "./extra-email-otp";

let fake = createFakeDb();
const db = () => fake.db as unknown as AppDb;

function row(attempts = 0, expiresIn = 60_000) {
  return {
    id: "v1",
    value: JSON.stringify({ otpHash: sha256Hex("123456"), attempts, lastSentAt: 0, userId: "u1", email: "a@b.com" }),
    expiresAt: new Date(Date.now() + expiresIn),
  };
}

beforeEach(() => {
  fake = createFakeDb();
});

describe("extraEmailIdentifier", () => {
  it("keys by user and a hash of the address, never the raw address", () => {
    const id = extraEmailIdentifier("u1", "a@b.com");
    expect(id).toBe(`extra-email:u1:${sha256Hex("a@b.com")}`);
    expect(id).not.toContain("a@b.com");
  });
});

describe("consumeExtraEmailOtp", () => {
  it("reports an unknown code as expired", async () => {
    fake.queue([]);
    expect(await consumeExtraEmailOtp(db(), "id", "123456")).toMatchObject({ error: { code: "OTP_EXPIRED" } });
    expect(entriesOf(fake, "delete")).toHaveLength(0);
  });

  it("deletes an expired row", async () => {
    fake.queue([row(0, -1)]);
    expect(await consumeExtraEmailOtp(db(), "id", "123456")).toMatchObject({ error: { code: "OTP_EXPIRED" } });
    expect(entriesOf(fake, "delete")).toHaveLength(1);
  });

  it("consumes the row on the right code", async () => {
    fake.queue([row()]);
    expect(await consumeExtraEmailOtp(db(), "id", "123456")).toEqual({ ok: true, data: null });
    expect(entriesOf(fake, "delete")).toHaveLength(1);
  });

  it("counts a wrong code and keeps the row", async () => {
    fake.queue([row(1)]);
    expect(await consumeExtraEmailOtp(db(), "id", "000000")).toEqual({
      ok: false,
      error: { code: "INVALID_OTP", message: "Incorrect code. Try again." },
    });
    const set = chainArg(entriesOf(fake, "update")[0], "set") as { value: string };
    expect(JSON.parse(set.value).attempts).toBe(2);
    expect(entriesOf(fake, "delete")).toHaveLength(0);
  });

  it("locks and deletes after the fifth wrong code", async () => {
    fake.queue([row(4)]);
    expect(await consumeExtraEmailOtp(db(), "id", "000000")).toMatchObject({ error: { code: "OTP_LOCKED" } });
    expect(entriesOf(fake, "delete")).toHaveLength(1);
    expect(entriesOf(fake, "update")).toHaveLength(0);
  });
});
