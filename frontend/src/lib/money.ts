// Money is whole cents everywhere; these turn it into text and back, with no floating point.
const WHOLE = new Intl.NumberFormat("en-US");

export function formatCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  return `${sign}$${WHOLE.format(Math.floor(absolute / 100))}.${String(absolute % 100).padStart(2, "0")}`;
}

const DOLLARS = /^\d{1,7}(\.\d{1,2})?$/;

// What an officer typed in a dollar box, as cents; nothing typed is 0, and anything that is not an
// amount of dollars and cents (a minus sign, letters, three decimals) is null.
export function parseDollars(text: string): number | null {
  const value = text.trim().replace(/^\$/, "").replace(/,/g, "");
  if (value === "") return 0;
  if (!DOLLARS.test(value)) return null;
  const [dollars, cents = ""] = value.split(".");
  return Number(dollars) * 100 + Number(cents.padEnd(2, "0"));
}

// Today's date in St. Louis as YYYY-MM-DD, for the "received on" boxes.
export function todayInStLouis(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
}
