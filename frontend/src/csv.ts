// Backup file format (CSV).
//
// COMPATIBILITY RULES (keep these in every future version so old backups always import):
//  - Every row has a `type` column: meta | category | spend | week_budget.
//  - Columns are read by their header NAME, never by position. Column order does not matter.
//  - New versions may ADD columns or row types; existing column names and meanings never change.
//  - The importer ignores unknown columns and unknown row types, and uses defaults for missing ones.
//  - `format_version` (meta row) is informational; files from older or newer versions still import.
import { Category, Dump, newId, Snapshot, Spend } from "@/src/repo-types";

export const FORMAT_VERSION = 1;
const COLUMNS = ["type", "id", "name", "budget", "sort_order", "category_id", "amount", "note", "date", "week_start", "created_at"] as const;
type Col = (typeof COLUMNS)[number];
type Row = Partial<Record<Col, string | number>>;

const esc = (v: string | number | undefined) => {
  const s = v === undefined || v === null ? "" : String(v);
  return /[",\r\n]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(d: Dump): string {
  const rows: Row[] = [
    { type: "meta", name: "format_version", note: String(FORMAT_VERSION) },
    { type: "meta", name: "app", note: "Fast Track Budget" },
    { type: "meta", name: "exported_at", note: new Date().toISOString() },
    ...d.categories.map((c) => ({ type: "category", id: c.id, name: c.name, budget: c.budget, sort_order: c.sort_order })),
    ...d.spends.map((s) => ({
      type: "spend", id: s.id, category_id: s.category_id, amount: s.amount, note: s.note, date: s.date, created_at: s.created_at,
    })),
    ...d.snapshots.map((w) => ({
      type: "week_budget", week_start: w.week_start, category_id: w.category_id, name: w.name, budget: w.budget, sort_order: w.sort_order,
    })),
  ];
  // BOM so spreadsheet apps open it as UTF-8
  return "\uFEFF" + [COLUMNS.join(","), ...rows.map((r) => COLUMNS.map((c) => esc(r[c])).join(","))].join("\r\n") + "\r\n";
}

function parseRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

// Numbers: "12.50", "$1,234.50" and "12,50" (comma as decimal mark) are all accepted
const num = (s: string | undefined) => {
  let t = (s ?? "").replace(/[$\s]/g, "");
  if (/^-?[\d.]+,\d{1,2}$/.test(t)) t = t.replace(/\./g, "").replace(",", "."); // 12,50 or 1.234,50
  else t = t.replace(/,/g, "");
  const n = parseFloat(t);
  return Number.isFinite(n) ? n : NaN;
};
// Dates: YYYY-MM-DD (what the app writes), plus D/M/YYYY or D-M-YYYY if a spreadsheet app re-saved the file
const day = (s: string | undefined) => {
  const t = (s ?? "").trim();
  let y: string, mo: string, d: string;
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
  if (m) [, y, mo, d] = m;
  else if ((m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[T\s].*)?$/))) [, d, mo, y] = m;
  else return null;
  const out = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const check = new Date(Number(y), Number(mo) - 1, Number(d));
  return check.getMonth() === Number(mo) - 1 && check.getDate() === Number(d) ? out : null;
};

export type ParsedBackup = { dump: Dump; skipped: number; version: number | null };

export function fromCsv(text: string): ParsedBackup {
  const rows = parseRows(text.replace(/^\uFEFF/, ""));
  if (rows.length < 2) throw new Error("This file is empty or isn't a Fast Track Budget backup.");
  const header = rows[0].map((h) => h.trim().toLowerCase());
  if (!header.includes("type")) throw new Error("This file isn't a Fast Track Budget backup.");
  const get = (r: string[], col: Col) => {
    const i = header.indexOf(col);
    return i >= 0 ? (r[i] ?? "").trim() : undefined;
  };

  let version: number | null = null;
  let skipped = 0;
  const categories: Category[] = [];
  const spends: Spend[] = [];
  const snapshots: Snapshot[] = [];
  const catIds = new Set<string>();
  const spendIds = new Set<string>();

  const records = rows.slice(1).map((r) => ({ r, type: (get(r, "type") ?? "").toLowerCase() }));
  for (const { r, type } of records) {
    if (type === "meta" && get(r, "name") === "format_version") version = num(get(r, "note")) || null;
    if (type !== "category") continue;
    const id = get(r, "id") || newId();
    const name = (get(r, "name") ?? "").slice(0, 40);
    if (!name || catIds.has(id)) { skipped++; continue; }
    const b = num(get(r, "budget"));
    const o = num(get(r, "sort_order"));
    catIds.add(id);
    categories.push({ id, name, budget: b > 0 ? Math.round(b * 100) / 100 : 0, sort_order: Number.isFinite(o) ? o : categories.length });
  }
  for (const { r, type } of records) {
    if (type === "spend") {
      const id = get(r, "id") || newId();
      const catId = get(r, "category_id") ?? "";
      const amount = num(get(r, "amount"));
      const date = day(get(r, "date"));
      if (!catIds.has(catId) || !(amount > 0) || !date || spendIds.has(id)) { skipped++; continue; }
      spendIds.add(id);
      spends.push({
        id, category_id: catId, amount: Math.round(amount * 100) / 100, note: (get(r, "note") ?? "").slice(0, 100), date,
        created_at: get(r, "created_at") || `${date}T00:00:00.000Z`,
      });
    } else if (type === "week_budget") {
      const ws = day(get(r, "week_start"));
      const catId = get(r, "category_id");
      const b = num(get(r, "budget"));
      if (!ws || !catId) { skipped++; continue; }
      snapshots.push({
        week_start: ws, category_id: catId, name: get(r, "name") || "", budget: b > 0 ? b : 0,
        sort_order: Number.isFinite(num(get(r, "sort_order"))) ? num(get(r, "sort_order")) : 0,
      });
    }
    // meta, category (handled above) and unknown row types from newer versions are ignored here
  }
  if (!categories.length) throw new Error("No categories found. This file isn't a Fast Track Budget backup.");
  return { dump: { categories, spends, snapshots }, skipped, version };
}
