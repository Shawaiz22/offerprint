"use client";

import { useEffect, useState } from "react";

export function BatchCountdown({ sendAfterIso }: { sendAfterIso: string }) {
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

  return (
    <span className="font-mono tabular-nums text-[16px] font-semibold text-pending">
      Sending in {mins}:{secs}
    </span>
  );
}
