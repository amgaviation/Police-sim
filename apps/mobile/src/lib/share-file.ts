import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Opens the phone's share sheet with a file. The copy we made is deleted afterwards. */
export async function shareFile(
  name: string,
  text: string,
  mimeType: 'text/csv' | 'application/json' = 'text/csv',
): Promise<void> {
  const folder = new Directory(Paths.cache, 'shared');
  folder.create({ intermediates: true, idempotent: true });
  const file = new File(folder, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(text);
  try {
    await Sharing.shareAsync(file.uri, {
      mimeType,
      UTI: mimeType === 'text/csv' ? 'public.comma-separated-values-text' : 'public.json',
    });
  } finally {
    // Android hands the file over after the sheet closes, so there it stays until the next one.
    if (process.env.EXPO_OS === 'ios' && file.exists) file.delete();
  }
}
/** Files left from sharing hold someone's earnings. Cleared when they sign out. */
export function dropShared(): void {
  const folder = new Directory(Paths.cache, 'shared');
  if (folder.exists) folder.delete();
}
