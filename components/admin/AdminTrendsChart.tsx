"use client";

import dynamic from "next/dynamic";

const InnerChart = dynamic(
  async () => {
    const mod = await import("recharts");
    return function Chart({
      data,
    }: {
      data: { orgName: string; verifiedCount: number; withdrawnCount: number }[];
    }) {
      return (
        <div className="h-64 w-full">
          <mod.ResponsiveContainer width="100%" height="100%">
            <mod.BarChart data={data}>
              <mod.XAxis dataKey="orgName" tick={{ fontSize: 12 }} />
              <mod.YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
              <mod.Tooltip />
              <mod.Bar dataKey="verifiedCount" name="Verified" fill="#1E7A4C" />
              <mod.Bar dataKey="withdrawnCount" name="Withdrawn" fill="#B3261E" />
            </mod.BarChart>
          </mod.ResponsiveContainer>
        </div>
      );
    };
  },
  { ssr: false, loading: () => <div className="h-64 w-full rounded-[4px] bg-paper" /> },
);

export function AdminTrendsChart({
  data,
}: {
  data: { orgName: string; verifiedCount: number; withdrawnCount: number }[];
}) {
  if (data.length === 0) {
    return <p className="text-[14px] text-muted-ink">No organization stats yet.</p>;
  }
  return <InnerChart data={data} />;
}
