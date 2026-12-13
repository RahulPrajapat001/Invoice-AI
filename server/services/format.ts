/** 12345678.5 -> "1,23,45,678.50" (Indian digit grouping) */
export function indianFormat(v: number, decimals = 2): string {
  const neg = v < 0;
  const [whole0, frac] = Math.abs(v).toFixed(decimals).split(".");
  let whole = whole0;
  if (whole.length > 3) {
    let head = whole.slice(0, -3);
    const tail = whole.slice(-3);
    const groups: string[] = [];
    while (head.length > 2) {
      groups.unshift(head.slice(-2));
      head = head.slice(0, -2);
    }
    if (head) groups.unshift(head);
    whole = [...groups, tail].join(",");
  }
  return (neg ? "-" : "") + whole + (decimals ? "." + frac : "");
}

export const rupees = (v: number | null | undefined) => "₹" + indianFormat(Number(v ?? 0));

/** Western grouping, used where invoices print 12,345.00 */
export const western = (v: number, decimals = 2) =>
  v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

export const todayIso = () => new Date().toISOString().slice(0, 10);

export function addDays(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const round2 = (x: number) => Math.round(x * 100) / 100;
