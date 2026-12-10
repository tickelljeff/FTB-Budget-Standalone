# Fast Track Budget – PRD
## Problem
Simple weekly spend tracker. Weekly Budget = sum of category budgets. Spends allocated to categories, subtracted from budget. Dashboard colour coded per category: green <75%, orange 75–99%, red >=100%. No-frills, low cost.

## Current version (Dec 2026) – standalone
User request: remove household / multi-user features; standalone Android app ready for Google Play or direct download; local SQL database that survives app/phone restart; CSV export/import for backup & restore, compatible across future versions.

### Architecture
- Expo app only. Data in on-device SQLite (`expo-sqlite`, `src/repo.ts`, schema versioned with PRAGMA user_version). Web preview uses a browser-storage fallback (`src/repo.web.ts`) with the same functions.
- App logic in `src/data.ts` (week view, budget snapshots per week, history, CRUD). Writes serialized through a queue.
- Backup: `src/csv.ts` (format), `src/backup.ts` (Android: save to a chosen folder via system picker, or share; open via document picker), `src/backup.web.ts`.
- Backend reduced to a health endpoint (stores nothing).

### CSV format contract (format_version 1)
Header: type,id,name,budget,sort_order,category_id,amount,note,date,week_start,created_at. Row types: meta, category, spend, week_budget. Columns are read by name; future versions may only ADD columns/row types; unknown ones ignored; missing ones defaulted. Importer also tolerates spreadsheet-resaved dates (D/M/YYYY) and amounts (12,50 / $1,234.50). Restore replaces all data after confirmation, in one transaction.

### Removed
Household code / join / leave, "Entered by" name, 15s server sync.

## Implemented earlier
Dashboard with week navigation, add/edit/delete spends, categories & budgets editor, history (12 weeks), share summary, Monday transfer banner, weekly budget snapshots, app icon/splash.

## Backlog
- P1: Reminder to back up (e.g. monthly prompt)
- P2: Custom currency symbol; charts of weekly trends
