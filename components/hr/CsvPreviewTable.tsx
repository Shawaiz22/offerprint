import { formatInr } from "@/lib/format";
import type { BatchValidationResult } from "@/lib/offers/validate-batch";

type PreviewRow = BatchValidationResult["rows"][number];

function ConfirmCell({ row }: { row: PreviewRow }) {
  if (row.hasBlockingError) {
    return <span className="text-[12px] text-rejected">Fix row</span>;
  }
  if (row.flags.length === 0) {
    return <>—</>;
  }
  return (
    <label className="inline-flex items-center gap-1.5 text-[12px]">
      <input type="checkbox" name="checkedRow" value={String(row.rowNumber)} />
      <span>I&apos;ve checked this</span>
    </label>
  );
}

function FlagsCell({ flags }: { flags: string[] }) {
  if (flags.length === 0) {
    return <span className="text-verified">OK</span>;
  }
  return (
    <ul className="list-disc pl-4 text-rejected">
      {flags.map((f) => (
        <li key={f}>{f}</li>
      ))}
    </ul>
  );
}

/** Row-by-row preview of a validated offer CSV with flags and per-row confirmation boxes. */
export function CsvPreviewTable({ rows }: { rows: PreviewRow[] }) {
  return (
    <div className="overflow-x-auto rounded-[4px] border border-rule">
      <table className="w-full border-collapse text-left text-[13px]">
        <caption className="sr-only">CSV preview with row checks</caption>
        <thead className="bg-paper text-muted-ink">
          <tr className="border-b border-rule">
            <th scope="col" className="p-2">Row</th>
            <th scope="col" className="p-2">Candidate</th>
            <th scope="col" className="p-2">Role</th>
            <th scope="col" className="p-2">CTC</th>
            <th scope="col" className="p-2">Flags</th>
            <th scope="col" className="p-2">Confirm</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule bg-sheet">
          {rows.map((row) => (
            <tr key={row.rowNumber}>
              <td className="p-2 tabular-nums">{row.rowNumber}</td>
              <td className="p-2">
                <p className="font-medium">{row.candidateName || "—"}</p>
                <p className="text-[12px] text-muted-ink">{row.candidateEmail || "—"}</p>
              </td>
              <td className="p-2">{row.role || "—"}</td>
              <td className="p-2 tabular-nums">{formatInr(row.annualCtc)}</td>
              <td className="p-2">
                <FlagsCell flags={row.flags} />
              </td>
              <td className="p-2">
                <ConfirmCell row={row} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
