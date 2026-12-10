// Android/iOS: save / share / open backup files.
import * as DocumentPicker from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

// Android can save straight into a folder the user picks (Downloads, Drive, SD card...)
export const canSaveToFolder = Platform.OS === "android";
export const shareLabel = "Share backup file";

const isCancel = (e: unknown) => /cancel/i.test(String((e as Error)?.message ?? e));

export async function saveToFolder(csv: string, name: string): Promise<boolean> {
  let dir: Directory;
  try {
    dir = await Directory.pickDirectoryAsync();
  } catch (e) {
    if (isCancel(e)) return false;
    throw e;
  }
  const file = dir.createFile(name, "text/csv");
  await file.write(csv);
  return true;
}

export async function shareFile(csv: string, name: string) {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(csv);
  await Sharing.shareAsync(file.uri, { mimeType: "text/csv", dialogTitle: "Save backup", UTI: "public.comma-separated-values-text" });
}

export async function pickCsvText(): Promise<string | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.length) return null;
  return new File(res.assets[0].uri).text();
}
