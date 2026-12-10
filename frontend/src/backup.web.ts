// Web preview: download / pick backup files in the browser.
import * as DocumentPicker from "expo-document-picker";

export const canSaveToFolder = false;
export const shareLabel = "Download backup file";

export async function saveToFolder(): Promise<boolean> {
  return false;
}

export async function shareFile(csv: string, name: string) {
  const doc = (globalThis as any).document;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = doc.createElement("a");
  a.href = url;
  a.download = name;
  doc.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function pickCsvText(): Promise<string | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ["text/csv", "text/plain", "*/*"] });
  if (res.canceled || !res.assets?.length) return null;
  return (await fetch(res.assets[0].uri)).text();
}
