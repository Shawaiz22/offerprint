"use client";

import { useState } from "react";
import { useToast } from "@/components/ToastProvider";

/** Small copy-to-clipboard button with inline confirmation and toast feedback. */
export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const { showToast } = useToast();

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      showToast({ kind: "info", message: "Copied to clipboard." });
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast({ kind: "error", message: "Could not copy. Select and copy manually." });
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-2.5 py-1 text-[12.8px] font-medium text-ink hover:bg-paper"
    >
      {copied ? "Copied" : label}
    </button>
  );
}
