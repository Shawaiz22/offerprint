import type { FakeDb } from "./fake-db";

/** Returns the payload (`values(...)` or `set(...)`) of every insert or update chain, in call order. */
export function payloadsOf(fake: FakeDb, op: "insert" | "update"): unknown[] {
  return fake.history
    .filter((entry) => entry.op === op)
    .map((entry) => entry.calls.find((c) => c.method === "values" || c.method === "set")?.args[0]);
}

/** Returns how many chains of the given operation were started. */
export function countOps(fake: FakeDb, op: string): number {
  return fake.history.filter((entry) => entry.op === op).length;
}
