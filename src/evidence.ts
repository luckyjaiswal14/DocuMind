export type Page = { version: string; page: number; text: string };
export type Anchor = Omit<Page, "text"> & {
  start: number;
  end: number;
  quote: string;
};
// UTF-16 code units, half-open, on the original extracted page.
export function resolve(pages: Page[], a: Anchor) {
  const hits = pages.filter(
    (p) => p.version === a.version && p.page === a.page,
  );
  if (
    hits.length !== 1 ||
    !Number.isInteger(a.start) ||
    !Number.isInteger(a.end) ||
    a.start < 0 ||
    a.end <= a.start ||
    a.end > hits[0].text.length ||
    !a.quote.trim()
  )
    return;
  const text = hits[0].text;
  if (text.slice(a.start, a.end) !== a.quote) return;
  return [text.slice(0, a.start), a.quote, text.slice(a.end)];
}
function policy(version: string, date: string, days: number, until = "") {
  const effective = "Effective " + date;
  const rule =
    "Complete the incident review within " +
    days +
    " business days of receipt.";
  const text =
    effective +
    "\n\n4.2   Review window\n\n" +
    rule +
    "\n\nRecord the outcome in the incident register.";
  const cite = (quote: string) => ({
    version,
    page: 1,
    start: text.indexOf(quote),
    end: text.indexOf(quote) + quote.length,
    quote,
  });
  return {
    version,
    date,
    days,
    until,
    text,
    page: 1,
    rule: cite(rule),
    effective: cite(effective),
  };
}
export const policies = [
  policy("v1", "2025-01-01", 10, "2026-04-01"),
  policy("v2", "2026-04-01", 5),
];
export function applicable(date: string, rows = policies) {
  return rows.filter((p) => p.date <= date && (!p.until || date < p.until));
}
export function calculate(quantity: number, unit: string) {
  if (
    unit !== "case" ||
    !Number.isSafeInteger(quantity) ||
    quantity <= 0 ||
    !Number.isSafeInteger(quantity * 25)
  )
    return;
  return quantity * 25;
}
