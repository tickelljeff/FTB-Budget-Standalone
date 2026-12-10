import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Modal, Platform, Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CategoryRow, money, mondayOf, ymd } from "@/src/api";
import { canSaveToFolder, pickCsvText, saveToFolder, shareFile, shareLabel } from "@/src/backup";
import { fromCsv, ParsedBackup, toCsv } from "@/src/csv";
import { addCategory, deleteCategory, getWeek, updateCategory } from "@/src/data";
import { dumpAll, replaceAll } from "@/src/repo";
import { makeStyles, useTheme } from "@/src/theme";

export default function Categories() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const thisWeek = ymd(mondayOf(new Date()));
  const { data } = useQuery({
    queryKey: ["week", thisWeek],
    queryFn: () => getWeek(thisWeek),
  });
  const [newName, setNewName] = useState("");
  const [newBudget, setNewBudget] = useState("");
  const [confirmDelId, setConfirmDelId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["week"] });
    qc.invalidateQueries({ queryKey: ["history"] });
  };

  const add = async () => {
    setError("");
    try {
      await addCategory(newName, parseFloat(newBudget) || 0);
      setNewName("");
      setNewBudget("");
      refresh();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const clearConfirms = () => {
    setConfirmDelId(null);
  };

  return (
    <View style={styles.root}>
      <Pressable testID="categories-header" onPress={clearConfirms} style={[styles.header, styles.dismissArea, { flexGrow: 0, paddingTop: insets.top + 8 }]}>
        <Pressable testID="categories-back-button" style={styles.headerBtn} onPress={() => router.back()}>
          <Text style={styles.link}>Done</Text>
        </Pressable>
        <Text style={styles.title}>Categories & budget</Text>
        <View style={styles.headerBtn} />
      </Pressable>
      <KeyboardAwareScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        <Pressable
          testID="categories-dismiss-area"
          style={styles.dismissArea}
          onPress={clearConfirms}
        >
        <View style={styles.weekly}>
          <Text style={styles.weeklyLabel}>Weekly Budget</Text>
          <Text testID="weekly-budget-total" style={styles.weeklyValue}>{money(data?.total_budget ?? 0)}</Text>
        </View>

        {data?.categories.map((c) => (
          <CategoryEditor
            key={c.id + c.name + c.budget}
            cat={c}
            onChange={refresh}
            confirming={confirmDelId === c.id}
            setConfirming={(on) => setConfirmDelId(on ? c.id : null)}
          />
        ))}

        <Text style={styles.label}>Add category</Text>
        <View style={styles.row}>
          <TextInput
            testID="new-category-name-input"
            style={[styles.input, { flex: 1, minWidth: 0 }]}
            value={newName}
            onChangeText={setNewName}
            placeholder="Name"
            placeholderTextColor={colors.muted}
            maxLength={40}
          />
          <TextInput
            testID="new-category-budget-input"
            style={[styles.input, styles.budgetInput]}
            value={newBudget}
            onChangeText={setNewBudget}
            placeholder="$0"
            placeholderTextColor={colors.muted}
            keyboardType="decimal-pad"
          />
        </View>
        <Pressable
          testID="add-category-button"
          style={[styles.addBtn, !newName.trim() && { opacity: 0.4 }]}
          disabled={!newName.trim()}
          onPress={add}
        >
          <Text style={styles.addText}>Add category</Text>
        </Pressable>
        {!!error && <Text style={styles.error}>{error}</Text>}

        <BackupSection onRestored={() => qc.invalidateQueries()} />
        </Pressable>
      </KeyboardAwareScrollView>
    </View>
  );
}

function CategoryEditor({
  cat, onChange, confirming, setConfirming,
}: { cat: CategoryRow; onChange: () => void; confirming: boolean; setConfirming: (on: boolean) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [name, setName] = useState(cat.name);
  const [budget, setBudget] = useState(cat.budget ? String(cat.budget) : "");
  const confirmDel = confirming;

  const save = async () => {
    const b = parseFloat(budget) || 0;
    if (!name.trim() || (name.trim() === cat.name && b === cat.budget)) {
      setName(cat.name);
      return;
    }
    await updateCategory(cat.id, name, b);
    onChange();
  };

  const remove = async () => {
    await deleteCategory(cat.id);
    onChange();
  };

  return (
    <View style={styles.cat}>
      <View style={styles.row}>
        <TextInput
          testID={`category-name-input-${cat.name}`}
          style={[styles.input, { flex: 1, minWidth: 0 }]}
          value={name}
          onChangeText={setName}
          onBlur={save}
          onFocus={() => setConfirming(false)}
          onSubmitEditing={save}
          maxLength={40}
        />
        <TextInput
          testID={`category-budget-input-${cat.name}`}
          style={[styles.input, styles.budgetInput]}
          value={budget}
          onChangeText={setBudget}
          onBlur={save}
          onFocus={() => setConfirming(false)}
          onSubmitEditing={save}
          placeholder="$0"
          placeholderTextColor={colors.muted}
          keyboardType="decimal-pad"
        />
        <Pressable
          testID={`delete-category-${cat.name}`}
          style={styles.del}
          onPress={() => (confirmDel ? remove() : setConfirming(true))}
        >
          <Text style={{ color: confirmDel ? colors.error : colors.muted, fontWeight: "600" }}>{confirmDel ? "Sure?" : "✕"}</Text>
        </Pressable>
      </View>
      {confirmDel && <Text style={styles.warn}>{"Deleting also removes this category's spends. Tap \"Sure?\" to confirm."}</Text>}
    </View>
  );
}

const fileName = () => `fast-track-budget-backup-${ymd(new Date())}.csv`;

function BackupSection({ onRestored }: { onRestored: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [pending, setPending] = useState<ParsedBackup | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg("");
    setErr("");
    try {
      await fn();
    } catch (e: any) {
      setErr(e?.message || "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const exportTo = (where: "folder" | "share") =>
    run(async () => {
      const csv = toCsv(await dumpAll());
      if (where === "folder") {
        if (await saveToFolder(csv, fileName())) setMsg("Backup saved.");
      } else await shareFile(csv, fileName());
    });

  const pick = () =>
    run(async () => {
      setPending(null);
      const text = await pickCsvText();
      if (text !== null) setPending(fromCsv(text));
    });

  const restore = () =>
    run(async () => {
      const p = pending!;
      await replaceAll(p.dump);
      setPending(null);
      onRestored();
      setMsg(`Restored ${p.dump.categories.length} categories and ${p.dump.spends.length} spends.`);
    });

  return (
    <View testID="backup-section">
      <Text style={styles.label}>Backup & restore</Text>
      <Text style={styles.hint}>
        Your data is stored only on this phone. Save a backup file regularly and keep a copy somewhere safe
        (e.g. Google Drive) - uninstalling the app deletes its data.
      </Text>
      {canSaveToFolder && (
        <Pressable testID="export-folder-button" style={styles.backupBtn} disabled={busy} onPress={() => exportTo("folder")}>
          <Text style={styles.addText}>Save backup to phone</Text>
        </Pressable>
      )}
      <Pressable testID="export-share-button" style={styles.backupBtn} disabled={busy} onPress={() => exportTo("share")}>
        <Text style={styles.addText}>{shareLabel}</Text>
      </Pressable>
      <Pressable testID="import-button" style={styles.backupBtn} disabled={busy} onPress={pick}>
        <Text style={styles.addText}>Restore from backup file</Text>
      </Pressable>
      {busy && <ActivityIndicator style={{ marginTop: 10 }} color={colors.brandPrimary} />}
      <Modal visible={!!pending} transparent animationType="fade" onRequestClose={() => setPending(null)}>
        <View style={styles.backdrop}>
        {pending && (
        <View testID="restore-confirm" style={styles.confirmBox}>
          <Text style={styles.confirmTitle}>Restore this backup?</Text>
          <Text testID="restore-summary" style={styles.confirmText}>
            {`Found ${pending.dump.categories.length} categories and ${pending.dump.spends.length} spends`}
            {pending.skipped ? ` (${pending.skipped} unreadable ${pending.skipped === 1 ? "row" : "rows"} will be skipped)` : ""}
            {". This replaces ALL data currently in the app."}
          </Text>
          <View style={[styles.row, { marginTop: 12 }]}>
            <Pressable testID="restore-cancel-button" style={styles.plainBtn} onPress={() => setPending(null)}>
              <Text style={styles.addText}>Cancel</Text>
            </Pressable>
            <Pressable testID="restore-confirm-button" style={styles.dangerBtn} disabled={busy} onPress={restore}>
              <Text style={{ color: colors.onError, fontWeight: "700" }}>Replace my data</Text>
            </Pressable>
          </View>
        </View>
        )}
        </View>
      </Modal>
      {!!msg && <Text testID="backup-message" style={styles.ok}>{msg}</Text>}
      {!!err && <Text testID="backup-error" style={styles.error}>{err}</Text>}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  dismissArea: { flexGrow: 1, ...(Platform.OS === "web" ? ({ cursor: "auto" } as object) : {}) },
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 8, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: c.divider,
  },
  headerBtn: { minWidth: 64, height: 44, justifyContent: "center", paddingHorizontal: 8 },
  link: { color: c.info, fontSize: 16, fontWeight: "600" },
  title: { fontSize: 17, fontWeight: "700", color: c.onSurface },
  weekly: { backgroundColor: c.surfaceSecondary, borderRadius: 12, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: c.border },
  weeklyLabel: { color: c.muted, fontSize: 13 },
  weeklyValue: { color: c.onSurface, fontSize: 28, fontWeight: "700", marginTop: 4 },
  cat: { marginBottom: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  input: { backgroundColor: c.surfaceTertiary, borderRadius: 10, height: 48, paddingHorizontal: 12, fontSize: 16, color: c.onSurface },
  budgetInput: { width: 100, textAlign: "right" },
  del: { minWidth: 48, height: 48, alignItems: "center", justifyContent: "center" },
  warn: { color: c.error, fontSize: 13, marginTop: 4 },
  label: { fontSize: 13, fontWeight: "700", color: c.muted, marginTop: 24, marginBottom: 8, textTransform: "uppercase" },
  addBtn: { marginTop: 10, height: 48, borderRadius: 12, borderWidth: 1, borderColor: c.borderStrong, alignItems: "center", justifyContent: "center" },
  addText: { color: c.onSurface, fontWeight: "600", fontSize: 16 },
  error: { color: c.error, marginTop: 8 },
  hint: { color: c.muted, fontSize: 13, lineHeight: 19, marginBottom: 10 },
  backupBtn: { marginTop: 10, height: 48, borderRadius: 12, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  backdrop: { flex: 1, backgroundColor: c.overlay, justifyContent: "center", padding: 24 },
  confirmBox: { padding: 16, borderRadius: 16, backgroundColor: c.surface },
  confirmTitle: { color: c.onSurface, fontSize: 18, fontWeight: "700", marginBottom: 8 },
  confirmText: { color: c.onSurface, fontSize: 14, lineHeight: 20 },
  dangerBtn: { flex: 1, height: 44, borderRadius: 10, backgroundColor: c.error, alignItems: "center", justifyContent: "center" },
  plainBtn: { flex: 1, height: 44, borderRadius: 10, borderWidth: 1, borderColor: c.border, alignItems: "center", justifyContent: "center" },
  ok: { color: c.success, marginTop: 10, fontWeight: "600" },
}));
