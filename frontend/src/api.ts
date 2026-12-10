// Shared types + date/money helpers. All data is stored on the phone (see src/data.ts).
export type CategoryRow = { id: string; name: string; budget: number; order: number; spent: number };
export type SpendRow = { id: string; category_id: string; amount: number; note: string; date: string };
export type HistoryRow = { start: string; budget: number; spent: number; left: number };
export type WeekData = {
  start: string;
  end: string;
  total_budget: number;
  total_spent: number;
  remaining: number;
  categories: CategoryRow[];
  spends: SpendRow[];
};

export const money = (n: number) =>
  `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const pad = (n: number) => String(n).padStart(2, "0");
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseYmd = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const mondayOf = (d: Date) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
};
export const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const shortDate = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;

// green < 75%, orange 75-99%, red >= 100%
export function statusOf(spent: number, budget: number): "success" | "warning" | "error" {
  if (budget <= 0) return spent > 0 ? "error" : "success";
  const pct = spent / budget;
  if (pct >= 1) return "error";
  if (pct >= 0.75) return "warning";
  return "success";
}
