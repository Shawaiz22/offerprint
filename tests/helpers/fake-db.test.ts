import { describe, expect, it } from "vitest";
import { createFakeDb } from "./fake-db";

describe("createFakeDb", () => {
  it("resolves chains to queued results in order and records the calls", async () => {
    const fake = createFakeDb();
    fake.queue([{ id: 1 }], [{ id: 2 }]);
    const select = fake.db.select as () => { from: (t: string) => Promise<unknown> };
    expect(await select().from("a")).toEqual([{ id: 1 }]);
    expect(await select().from("b")).toEqual([{ id: 2 }]);
    expect(await select().from("c")).toEqual([]);
    expect(fake.history[0]?.calls[0]).toEqual({ method: "from", args: ["a"] });
  });

  it("runs transactions against the same fake", async () => {
    const fake = createFakeDb();
    fake.queue([{ ok: true }]);
    const tx = fake.db.transaction as (fn: (t: typeof fake.db) => Promise<unknown>) => Promise<unknown>;
    const out = await tx(async (t) => (t.insert as () => Promise<unknown>)());
    expect(out).toEqual([{ ok: true }]);
  });
});
