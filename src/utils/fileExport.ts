import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export type ExportOutcome = 'downloaded' | 'shared' | 'cancelled';

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Hands a text file over to the user. Android WebView ignores blob downloads,
 * so the native app writes the file to its cache and opens the system share
 * sheet instead. Rejects when the file could not be written or shared.
 */
export async function exportTextFile(
  content: string,
  filename: string,
  mime: string
): Promise<ExportOutcome> {
  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({
      path: filename,
      data: content,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    try {
      await Share.share({ title: filename, files: [uri] });
      return 'shared';
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (/cancel/i.test(message)) return 'cancelled';
      throw err;
    }
  }

  downloadBlob(new Blob([content], { type: mime }), filename);
  return 'downloaded';
}
