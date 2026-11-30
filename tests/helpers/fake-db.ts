import { vi } from "vitest";

type Row = Record<string, unknown>;

export interface FakeDb {
  /** Queue the rows the next awaited query chain resolves to (FIFO, across select/insert/update/delete). */
  queue: (...results: unknown[]) => void;
  /** Every chain started so far, as `{ op, calls }` where calls lists each chained method with its args. */
  history: { op: string; calls: { method: string; args: unknown[] }[] }[];
  /** The object to return from a mocked `getDb()`. */
  db: Record<string, unknown>;
}

/**
 * Builds a chainable, awaitable stand-in for a Drizzle database.
 * Each awaited chain (`select().from().where()...`) resolves to the next queued result, or `[]` when none is left.
 * `transaction(fn)` runs `fn` with the same fake so queued results keep their order.
 */
export function createFakeDb(): FakeDb {
  const results: unknown[] = [];
  const history: FakeDb["history"] = [];

  function startChain(op: string): unknown {
    const entry = { op, calls: [] as { method: string; args: unknown[] }[] };
    history.push(entry);
    const resolve = () => (results.length > 0 ? results.shift() : ([] as Row[]));
    const proxy: unknown = new Proxy(function chain() {}, {
      get(_target, prop) {
        if (prop === "then") {
          return (onOk: (v: unknown) => unknown, onErr?: (e: unknown) => unknown) => {
            try {
              return Promise.resolve(resolve()).then(onOk, onErr);
            } catch (error) {
              return Promise.reject(error).then(onOk, onErr);
            }
          };
        }
        return (...args: unknown[]) => {
          entry.calls.push({ method: String(prop), args });
          return proxy;
        };
      },
    });
    return proxy;
  }

  const db: Record<string, unknown> = {
    select: vi.fn(() => startChain("select")),
    selectDistinct: vi.fn(() => startChain("select")),
    insert: vi.fn(() => startChain("insert")),
    update: vi.fn(() => startChain("update")),
    delete: vi.fn(() => startChain("delete")),
    execute: vi.fn(() => startChain("execute")),
    transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };

  return {
    queue: (...next) => {
      results.push(...next);
    },
    history,
    db,
  };
}
