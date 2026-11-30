import { CopyButton } from "@/components/CopyButton";

export type ProofMode = "dns" | "letter";

const MODES: { value: ProofMode; label: string }[] = [
  { value: "dns", label: "Verify with DNS TXT" },
  { value: "letter", label: "Upload authorization letter" },
];

function DnsInstructions({ domain, dnsToken }: { domain: string; dnsToken: string }) {
  return (
    <div className="space-y-2 text-[14px] text-ink">
      <p>Add this TXT record to your domain DNS:</p>
      <div className="rounded-[4px] border border-rule bg-sheet p-3 font-mono text-[12.8px]">
        <p>Host: _offerprint.{domain}</p>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          <p className="break-all">Value: offerprint-verify={dnsToken}</p>
          <CopyButton value={`offerprint-verify=${dnsToken}`} label="Copy value" />
        </div>
      </div>
    </div>
  );
}

function LetterUpload({ domain, orgName }: { domain: string; orgName: string }) {
  return (
    <div className="space-y-3 text-[14px]">
      <p className="text-muted-ink">
        Print the template on company letterhead, have a director or registrar sign it, and upload the PDF or photo
        (max 2 MB).
      </p>
      <a
        href={`/api/org/auth-letter-template?domain=${encodeURIComponent(domain)}&org=${encodeURIComponent(orgName)}`}
        className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 text-[14px] font-medium text-stamp underline"
      >
        Download letter template (PDF)
      </a>
      <div>
        <label htmlFor="claim-auth-file" className="block text-[14px] font-medium text-ink">
          Signed authorization letter
        </label>
        <input
          id="claim-auth-file"
          name="authorizationFile"
          type="file"
          accept="application/pdf,image/png,image/jpeg,image/webp"
          className="mt-1.5 block w-full text-[14px] text-ink"
        />
      </div>
    </div>
  );
}

/** Lets the claimant choose DNS TXT or a signed letter as proof, and shows the matching steps. */
export function ProofOfAuthority({
  mode,
  onModeChange,
  domain,
  orgName,
  dnsToken,
}: {
  mode: ProofMode;
  onModeChange: (mode: ProofMode) => void;
  domain: string;
  orgName: string;
  dnsToken: string;
}) {
  return (
    <fieldset className="space-y-3 rounded-[8px] border border-rule bg-paper p-4">
      <legend className="px-1 text-[14px] font-semibold text-ink">Proof of authority</legend>
      <div className="flex flex-wrap gap-2">
        {MODES.map((m) => (
          <button
            key={m.value}
            type="button"
            onClick={() => onModeChange(m.value)}
            aria-pressed={mode === m.value}
            className={`min-h-11 rounded-[4px] border px-3 py-2 text-[14px] font-medium ${
              mode === m.value ? "border-stamp bg-sheet text-stamp" : "border-rule bg-sheet text-ink"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>
      {mode === "dns" ? <DnsInstructions domain={domain} dnsToken={dnsToken} /> : <LetterUpload domain={domain} orgName={orgName} />}
    </fieldset>
  );
}
