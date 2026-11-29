"use client";

import { useEffect, useState } from "react";

export function BatchCountdown({
  sendAfterIso,
  totalMinutes = 10,
}: {
  sendAfterIso: string;
  totalMinutes?: number;
}) {
  const [remainingSec, setRemainingSec] = useState(() =>
    Math.max(0, Math.floor((new Date(sendAfterIso).getTime() - Date.now()) / 1000)),
  );

  useEffect(() => {
    const id = setInterval(() => {
      const next = Math.max(
        0,
        Math.floor((new Date(sendAfterIso).getTime() - Date.now()) / 1000),
      );
      setRemainingSec(next);
    }, 1000);
    return () => clearInterval(id);
  }, [sendAfterIso]);

  const mins = Math.floor(remainingSec / 60);
  const secs = String(remainingSec % 60).padStart(2, "0");
  const totalSec = Math.max(1, totalMinutes * 60);
  const progress = Math.min(1, Math.max(0, remainingSec / totalSec));
  const r = 14;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - progress);

  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true" className="-rotate-90">
        <circle cx="18" cy="18" r={r} fill="none" stroke="var(--rule)" strokeWidth="2.5" />
        <circle
          cx="18"
          cy="18"
          r={r}
          fill="none"
          stroke="var(--pending)"
          strokeWidth="2.5"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
        />
      </svg>
      <span className="font-mono tabular-nums text-[16px] font-semibold text-pending">
        Sending in {mins}:{secs}
      </span>
    </span>
  );
}
