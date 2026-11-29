const inrFormatter = new Intl.NumberFormat("en-IN");

/** Formats an annual rupee integer using Indian numbering (e.g. Rs 9,50,000). */
export function formatInr(rupees: number): string {
  return `Rs ${inrFormatter.format(rupees)}`;
}

/** Formats an annual rupee integer as Lakhs Per Annum (e.g. 9.50 LPA). */
export function formatLpa(rupees: number): string {
  return `${(rupees / 100_000).toFixed(2)} LPA`;
}

/** Formats a UTC Date or ISO timestamp in Asia/Kolkata (IST). */
export function formatIstDate(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}
