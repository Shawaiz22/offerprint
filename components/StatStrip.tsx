type Stat = { label: string; value: number; tone?: "verified" };

/** Row of labelled counters used at the top of workspace pages. */
export function StatStrip({ label, items }: { label: string; items: Stat[] }) {
  return (
    <section
      aria-label={label}
      className="grid grid-cols-1 divide-y divide-rule rounded-[8px] border border-rule bg-sheet sm:grid-cols-3 sm:divide-x sm:divide-y-0"
    >
      {items.map((item) => (
        <div key={item.label} className="px-5 py-4">
          <p className="text-[12.8px] text-muted-ink">{item.label}</p>
          <p
            className={`mt-1 text-[28px] font-semibold tabular-nums ${item.tone === "verified" ? "text-verified" : "text-ink"}`}
          >
            {item.value}
          </p>
        </div>
      ))}
    </section>
  );
}
