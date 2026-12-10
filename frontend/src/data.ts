// App logic on top of the local database (replaces the old server API).
import { addDays, CategoryRow, HistoryRow, mondayOf, parseYmd, WeekData, ymd } from "@/src/api";
import * as repo from "@/src/repo";
import { newId } from "@/src/repo-types";

const r2 = (n: number) => Math.round(n * 100) / 100;
const currentMonday = () => ymd(mondayOf(new Date()));

export async function getWeek(start: string): Promise<WeekData> {
  const end = ymd(addDays(parseYmd(start), 6));
  const live = await repo.listCategories();
  const spends = await repo.listSpends(start, end);
  const current = currentMonday();
  let cats = live.map((c) => ({ id: c.id, name: c.name, budget: c.budget, order: c.sort_order }));

  if (start === current) {
    // snapshot this week's budgets so the week keeps them after budgets change later
    await repo.replaceSnapshot(start, live.map((c) => ({
      week_start: start, category_id: c.id, name: c.name, budget: c.budget, sort_order: c.sort_order,
    })));
  } else if (start < current) {
    const snap = await repo.listSnapshots(start, start);
    if (snap.length) {
      const liveById = new Map(live.map((c) => [c.id, c]));
      const snapIds = new Set(snap.map((s) => s.category_id));
      const used = new Set(spends.map((s) => s.category_id));
      cats = [
        ...snap.map((s, i) => ({
          id: s.category_id, name: liveById.get(s.category_id)?.name ?? s.name, budget: s.budget, order: i,
        })),
        ...cats.filter((c) => used.has(c.id) && !snapIds.has(c.id)).map((c) => ({ ...c, budget: 0 })),
      ];
    }
  }

  const totals = new Map<string, number>();
  for (const s of spends) totals.set(s.category_id, (totals.get(s.category_id) ?? 0) + s.amount);
  const categories: CategoryRow[] = cats.map((c) => ({ ...c, spent: r2(totals.get(c.id) ?? 0) }));
  const totalBudget = cats.reduce((a, c) => a + c.budget, 0);
  const totalSpent = categories.reduce((a, c) => a + c.spent, 0);
  return {
    start, end,
    total_budget: r2(totalBudget),
    total_spent: r2(totalSpent),
    remaining: r2(totalBudget - totalSpent),
    categories,
    spends: spends.map(({ id, category_id, amount, note, date }) => ({ id, category_id, amount, note, date })),
  };
}

// Past weeks (not the current one), newest first. Budget = that week's snapshot, else today's budgets.
export async function getHistory(weeks = 12): Promise<HistoryRow[]> {
  const current = parseYmd(currentMonday());
  const first = ymd(addDays(current, -7 * weeks));
  const lastDay = ymd(addDays(current, -1));
  const budget = (await repo.listCategories()).reduce((a, c) => a + c.budget, 0);
  const snaps = new Map<string, number>();
  for (const s of await repo.listSnapshots(first, lastDay)) snaps.set(s.week_start, (snaps.get(s.week_start) ?? 0) + s.budget);
  const spent = new Map<string, number>();
  for (const s of await repo.listSpends(first, lastDay)) {
    const wk = ymd(mondayOf(parseYmd(s.date)));
    spent.set(wk, (spent.get(wk) ?? 0) + s.amount);
  }
  return Array.from({ length: weeks }, (_, i) => {
    const wk = ymd(addDays(current, -7 * (i + 1)));
    const b = snaps.get(wk) ?? budget;
    const s = r2(spent.get(wk) ?? 0);
    return { start: wk, budget: r2(b), spent: s, left: r2(b - s) };
  });
}

const cleanBudget = (b: number) => (Number.isFinite(b) && b > 0 ? r2(b) : 0);

export async function addCategory(name: string, budget: number) {
  if (!name.trim()) throw new Error("Enter a category name");
  const cats = await repo.listCategories();
  const order = cats.reduce((m, c) => Math.max(m, c.sort_order), -1) + 1;
  await repo.putCategory({ id: newId(), name: name.trim().slice(0, 40), budget: cleanBudget(budget), sort_order: order });
}

export async function updateCategory(id: string, name: string, budget: number) {
  const cat = (await repo.listCategories()).find((c) => c.id === id);
  if (!cat) throw new Error("Category not found");
  await repo.putCategory({ ...cat, name: name.trim().slice(0, 40) || cat.name, budget: cleanBudget(budget) });
}

export const deleteCategory = (id: string) => repo.deleteCategory(id);

export async function saveSpend(input: { id?: string; category_id: string; amount: number; note: string; date: string }) {
  if (!(input.amount > 0)) throw new Error("Enter an amount above 0");
  if (!(await repo.listCategories()).some((c) => c.id === input.category_id)) throw new Error("Pick a category");
  // keep the original entry time when editing so the list order doesn't change
  const existing = input.id ? (await repo.listSpends("0000-01-01", "9999-12-31")).find((s) => s.id === input.id) : undefined;
  await repo.putSpend({
    id: input.id ?? newId(),
    category_id: input.category_id,
    amount: r2(input.amount),
    note: input.note.trim().slice(0, 100),
    date: input.date,
    created_at: existing?.created_at ?? new Date().toISOString(),
  });
}

export const deleteSpend = (id: string) => repo.deleteSpend(id);
