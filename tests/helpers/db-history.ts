import type { FakeDb } from "./fake-db";

type HistoryEntry = FakeDb["history"][number];

/** Returns the first argument of a chained method (e.g. `set`, `values`) on one recorded query. */
export function chainArg(entry: HistoryEntry | undefined, method: string): unknown {
  return entry?.calls.find((c) => c.method === method)?.args[0];
}

/** Lists the recorded queries of one kind (`select`, `insert`, `update`, `delete`) in call order. */
export function entriesOf(fake: FakeDb, op: string): HistoryEntry[] {
  return fake.history.filter((h) => h.op === op);
}
