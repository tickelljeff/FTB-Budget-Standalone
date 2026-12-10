// On-device SQLite database. The file lives in the app's private storage, so data survives
// app restarts and phone restarts (it is only removed if the app is uninstalled or its data cleared).
import * as SQLite from "expo-sqlite";

import { BASE_CATEGORIES, Category, Dump, newId, Snapshot, Spend } from "@/src/repo-types";

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
const db = () => (dbPromise ??= open());

// Run every write one at a time so two transactions never overlap.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: (d: SQLite.SQLiteDatabase) => Promise<T>): Promise<T> {
  const next = queue.then(async () => fn(await db()));
  queue = next.catch(() => {});
  return next;
}

// Schema changes in future versions: bump user_version and add a new `if (version < N)` step.
async function open() {
  const d = await SQLite.openDatabaseAsync("fasttrack.db");
  await d.execAsync("PRAGMA journal_mode = WAL;");
  const version = (await d.getFirstAsync<{ user_version: number }>("PRAGMA user_version"))?.user_version ?? 0;
  if (version < 1) {
    await d.withTransactionAsync(async () => {
      await d.execAsync(`
        CREATE TABLE IF NOT EXISTS categories (
          id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL,
          budget REAL NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS spends (
          id TEXT PRIMARY KEY NOT NULL, category_id TEXT NOT NULL, amount REAL NOT NULL,
          note TEXT NOT NULL DEFAULT '', date TEXT NOT NULL, created_at TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS spends_date ON spends(date);
        CREATE TABLE IF NOT EXISTS week_budgets (
          week_start TEXT NOT NULL, category_id TEXT NOT NULL, name TEXT NOT NULL,
          budget REAL NOT NULL, sort_order INTEGER NOT NULL, PRIMARY KEY (week_start, category_id));
      `);
      for (const [i, name] of BASE_CATEGORIES.entries()) {
        await d.runAsync("INSERT INTO categories (id, name, budget, sort_order) VALUES (?, ?, 0, ?)", newId(), name, i);
      }
      await d.execAsync("PRAGMA user_version = 1");
    });
  }
  return d;
}

export async function listCategories() {
  return (await db()).getAllAsync<Category>("SELECT * FROM categories ORDER BY sort_order, rowid");
}

export async function putCategory(c: Category) {
  await serial((d) => d.runAsync(
    "INSERT OR REPLACE INTO categories (id, name, budget, sort_order) VALUES (?, ?, ?, ?)",
    c.id, c.name, c.budget, c.sort_order,
  ));
}

export async function deleteCategory(id: string) {
  await serial((d) => d.withTransactionAsync(async () => {
    await d.runAsync("DELETE FROM spends WHERE category_id = ?", id);
    await d.runAsync("DELETE FROM categories WHERE id = ?", id);
  }));
}

export async function listSpends(from: string, to: string) {
  return (await db()).getAllAsync<Spend>(
    "SELECT * FROM spends WHERE date >= ? AND date <= ? ORDER BY date DESC, created_at DESC", from, to,
  );
}

export async function putSpend(s: Spend) {
  await serial((d) => d.runAsync(
    "INSERT OR REPLACE INTO spends (id, category_id, amount, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    s.id, s.category_id, s.amount, s.note, s.date, s.created_at,
  ));
}

export async function deleteSpend(id: string) {
  await serial((d) => d.runAsync("DELETE FROM spends WHERE id = ?", id));
}

export async function listSnapshots(from: string, to: string) {
  return (await db()).getAllAsync<Snapshot>(
    "SELECT * FROM week_budgets WHERE week_start >= ? AND week_start <= ? ORDER BY sort_order", from, to,
  );
}

export async function replaceSnapshot(weekStart: string, rows: Snapshot[]) {
  await serial((d) => d.withTransactionAsync(async () => {
    await d.runAsync("DELETE FROM week_budgets WHERE week_start = ?", weekStart);
    for (const r of rows) await insertSnapshot(d, r);
  }));
}

const insertSnapshot = (d: SQLite.SQLiteDatabase, r: Snapshot) =>
  d.runAsync(
    "INSERT OR REPLACE INTO week_budgets (week_start, category_id, name, budget, sort_order) VALUES (?, ?, ?, ?, ?)",
    r.week_start, r.category_id, r.name, r.budget, r.sort_order,
  );

export async function dumpAll(): Promise<Dump> {
  const d = await db();
  return {
    categories: await d.getAllAsync<Category>("SELECT * FROM categories ORDER BY sort_order, rowid"),
    spends: await d.getAllAsync<Spend>("SELECT * FROM spends ORDER BY date, created_at"),
    snapshots: await d.getAllAsync<Snapshot>("SELECT * FROM week_budgets ORDER BY week_start, sort_order"),
  };
}

// Restore: wipe and reload everything in one transaction (all or nothing)
export async function replaceAll(dump: Dump) {
  await serial((d) => d.withTransactionAsync(async () => {
    await d.execAsync("DELETE FROM spends; DELETE FROM categories; DELETE FROM week_budgets;");
    for (const c of dump.categories) {
      await d.runAsync("INSERT OR REPLACE INTO categories (id, name, budget, sort_order) VALUES (?, ?, ?, ?)",
        c.id, c.name, c.budget, c.sort_order);
    }
    for (const s of dump.spends) {
      await d.runAsync(
        "INSERT OR REPLACE INTO spends (id, category_id, amount, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        s.id, s.category_id, s.amount, s.note, s.date, s.created_at);
    }
    for (const r of dump.snapshots) await insertSnapshot(d, r);
  }));
}
