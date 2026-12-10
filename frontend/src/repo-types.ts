// Shared shapes for the on-device database (SQLite on Android/iOS, a local fallback on the web preview).
export type Category = { id: string; name: string; budget: number; sort_order: number };
export type Spend = { id: string; category_id: string; amount: number; note: string; date: string; created_at: string };
// Budget each category had in a given week (so past weeks keep their old budgets)
export type Snapshot = { week_start: string; category_id: string; name: string; budget: number; sort_order: number };
export type Dump = { categories: Category[]; spends: Spend[]; snapshots: Snapshot[] };

export const BASE_CATEGORIES = ["Groceries", "Fuel", "Entertainment", "Dining Out", "Snacks", "Other"];

export const newId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 6)}`;
