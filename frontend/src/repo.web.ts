// Web preview only: same functions as repo.ts (SQLite on the phone), stored locally in the browser.
import { BASE_CATEGORIES, Category, Dump, newId, Snapshot, Spend } from "@/src/repo-types";
import { storage } from "@/src/utils/storage";

const KEY = "fasttrack_local_db_v1";
let state: Promise<Dump> | null = null;

const load = () =>
  (state ??= storage.getItem(KEY, "").then((raw) => {
    if (raw) return JSON.parse(raw) as Dump;
    return {
      categories: BASE_CATEGORIES.map((name, i) => ({ id: newId(), name, budget: 0, sort_order: i })),
      spends: [],
      snapshots: [],
    };
  }));

async function mutate(fn: (d: Dump) => void) {
  const d = await load();
  fn(d);
  await storage.setItem(KEY, JSON.stringify(d));
}

export async function listCategories() {
  return [...(await load()).categories].sort((a, b) => a.sort_order - b.sort_order);
}

export const putCategory = (c: Category) =>
  mutate((d) => {
    d.categories = [...d.categories.filter((x) => x.id !== c.id), c];
  });

export const deleteCategory = (id: string) =>
  mutate((d) => {
    d.categories = d.categories.filter((x) => x.id !== id);
    d.spends = d.spends.filter((s) => s.category_id !== id);
  });

export async function listSpends(from: string, to: string) {
  return (await load()).spends
    .filter((s) => s.date >= from && s.date <= to)
    .sort((a, b) => (b.date + b.created_at).localeCompare(a.date + a.created_at));
}

export const putSpend = (s: Spend) =>
  mutate((d) => {
    d.spends = [...d.spends.filter((x) => x.id !== s.id), s];
  });

export const deleteSpend = (id: string) =>
  mutate((d) => {
    d.spends = d.spends.filter((x) => x.id !== id);
  });

export async function listSnapshots(from: string, to: string) {
  return (await load()).snapshots
    .filter((r) => r.week_start >= from && r.week_start <= to)
    .sort((a, b) => a.sort_order - b.sort_order);
}

export const replaceSnapshot = (weekStart: string, rows: Snapshot[]) =>
  mutate((d) => {
    d.snapshots = [...d.snapshots.filter((r) => r.week_start !== weekStart), ...rows];
  });

export async function dumpAll(): Promise<Dump> {
  const d = await load();
  return { categories: await listCategories(), spends: [...d.spends], snapshots: [...d.snapshots] };
}

export const replaceAll = (dump: Dump) =>
  mutate((d) => {
    d.categories = dump.categories;
    d.spends = dump.spends;
    d.snapshots = dump.snapshots;
  });
