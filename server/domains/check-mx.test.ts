import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockResolveMx = vi.fn();
const mockResolveTxt = vi.fn();

vi.mock("node:dns/promises", () => ({
  resolveMx: (...args: unknown[]) => mockResolveMx(...args),
  resolveTxt: (...args: unknown[]) => mockResolveTxt(...args),
}));

import { checkMx, checkOfferprintDnsTxt } from "./check-mx";

describe("checkMx", () => {
  beforeEach(() => {
    mockResolveMx.mockReset();
  });

  it("returns true when the domain has MX records and normalises the lookup", async () => {
    mockResolveMx.mockResolvedValueOnce([{ exchange: "mx.acme.example", priority: 10 }]);
    await expect(checkMx("  ACME.example ")).resolves.toBe(true);
    expect(mockResolveMx).toHaveBeenCalledWith("acme.example");
  });

  it("returns false for an empty domain without querying DNS", async () => {
    await expect(checkMx("   ")).resolves.toBe(false);
    expect(mockResolveMx).not.toHaveBeenCalled();
  });

  it("returns false when the MX list is empty", async () => {
    mockResolveMx.mockResolvedValueOnce([]);
    await expect(checkMx("acme.example")).resolves.toBe(false);
  });

  it("returns false when DNS rejects", async () => {
    mockResolveMx.mockRejectedValueOnce(new Error("ENOTFOUND"));
    await expect(checkMx("nope.example")).resolves.toBe(false);
  });

  describe("timeout", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("returns false when the lookup hangs past the timeout", async () => {
      mockResolveMx.mockReturnValueOnce(new Promise(() => undefined));
      const pending = checkMx("slow.example");
      await vi.advanceTimersByTimeAsync(4_100);
      await expect(pending).resolves.toBe(false);
    });
  });
});

describe("checkOfferprintDnsTxt", () => {
  beforeEach(() => {
    mockResolveTxt.mockReset();
  });

  it("matches a TXT record split across chunks", async () => {
    mockResolveTxt.mockResolvedValueOnce([["other=1"], ["offerprint-verify=", "abc123"]]);
    await expect(checkOfferprintDnsTxt(" Acme.example", "abc123")).resolves.toBe(true);
    expect(mockResolveTxt).toHaveBeenCalledWith("_offerprint.acme.example");
  });

  it("returns false when no record carries the token", async () => {
    mockResolveTxt.mockResolvedValueOnce([["offerprint-verify=wrong"]]);
    await expect(checkOfferprintDnsTxt("acme.example", "abc123")).resolves.toBe(false);
  });

  it("returns false for an empty domain or token without querying DNS", async () => {
    await expect(checkOfferprintDnsTxt("", "abc")).resolves.toBe(false);
    await expect(checkOfferprintDnsTxt("acme.example", "")).resolves.toBe(false);
    expect(mockResolveTxt).not.toHaveBeenCalled();
  });

  it("returns false when DNS rejects", async () => {
    mockResolveTxt.mockRejectedValueOnce(new Error("ENODATA"));
    await expect(checkOfferprintDnsTxt("acme.example", "abc")).resolves.toBe(false);
  });
});
