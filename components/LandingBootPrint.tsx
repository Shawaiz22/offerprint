"use client";

import { useEffect, useState } from "react";
import { buildPrintPaths } from "@/lib/print/build-print-paths";

const BOOT_ARCS = buildPrintPaths("offerprint-specimen-2026-verified");
const STORAGE_KEY = "offerprint_boot_played";

/** Non-blocking landing specimen print that draws itself once per browser session (~900 ms). */
export function LandingBootPrint() {
  const [animate, setAnimate] = useState(false);

  useEffect(() => {
    let rafId = 0;
    try {
      if (window.sessionStorage.getItem(STORAGE_KEY) === "1") {
        return;
      }
      window.sessionStorage.setItem(STORAGE_KEY, "1");
      rafId = window.requestAnimationFrame(() => setAnimate(true));
    } catch {
      // sessionStorage may be unavailable; render final state cleanly
    }
    return () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  return (
    <div className="rounded-[8px] border border-rule bg-sheet p-6">
      <div className="flex items-center justify-between border-b border-rule pb-3 text-[12.8px] text-muted-ink">
        <span className="font-mono">OP-2026-000042</span>
        <span>Ed25519 signed</span>
      </div>

      <div className="mt-5 flex flex-col items-center gap-4 py-2 text-center">
        <svg
          width="148"
          height="148"
          viewBox="0 0 160 160"
          role="img"
          aria-label="Specimen Offerprint thumbprint, Verified"
          className="rounded-full"
        >
          <circle
            cx="80"
            cy="80"
            r="78"
            fill="var(--sheet)"
            stroke="var(--rule)"
            strokeWidth="1.5"
          />
          {BOOT_ARCS.map((arc, idx) => (
            <path
              key={`${arc.ringIndex}-${idx}`}
              d={arc.d}
              fill="none"
              stroke="var(--ink)"
              strokeWidth="2.2"
              strokeLinecap="round"
              style={
                animate
                  ? {
                      transformOrigin: "80px 80px",
                      animation: `print-ridge-reveal 480ms ease-out ${arc.ringIndex * 40}ms both`,
                    }
                  : undefined
              }
            />
          ))}
        </svg>

        <span
          className="inline-flex items-center gap-1.5 rounded-[4px] border border-verified bg-sheet px-3 py-1 text-[13px] font-semibold tracking-wide text-verified"
          style={
            animate
              ? {
                  animation: "stamp-press 260ms ease-out 620ms both",
                }
              : undefined
          }
        >
          <span aria-hidden="true">●</span>
          <span>Verified</span>
        </span>
      </div>

      <dl className="mt-4 space-y-2 border-t border-rule pt-4 text-[13px]">
        <div className="flex justify-between gap-2">
          <dt className="text-muted-ink">Issuer</dt>
          <dd className="font-medium text-ink">Confirmed by domain</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-muted-ink">Public view</dt>
          <dd className="font-medium text-ink">No name, no salary</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-muted-ink">Audit trail</dt>
          <dd className="font-medium text-ink">SHA-256 hash-chained</dd>
        </div>
      </dl>
    </div>
  );
}
