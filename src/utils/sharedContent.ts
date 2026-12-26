import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { readTillAddress } from './tillReminder';
import { findSharedVoucher, type SharedVoucher } from './voucherLink';

interface RawContent {
  text?: string;
  image?: string;
  mimeType?: string;
}

interface SharedContentPlugin {
  take(): Promise<RawContent>;
  addListener(event: 'received', listener: () => void): Promise<PluginListenerHandle>;
}

const SharedContent = registerPlugin<SharedContentPlugin>('SharedContent');

export type SharedContentResult =
  | { kind: 'voucher'; voucher: SharedVoucher }
  | { kind: 'image'; file: File }
  | { kind: 'till'; store: string }
  | { kind: 'damaged' }
  | { kind: 'unknown' };

/** A link is preferred, because it holds the exact data; undefined when nothing was shared. */
export function interpretSharedContent(raw: RawContent): SharedContentResult | undefined {
  const store = raw.text ? readTillAddress(raw.text) : undefined;
  if (store) return { kind: 'till', store };
  const voucher = raw.text ? findSharedVoucher(raw.text) : undefined;
  if (voucher) return { kind: 'voucher', voucher };
  if (raw.image) {
    const bytes = Uint8Array.from(atob(raw.image), (c) => c.charCodeAt(0));
    const type = raw.mimeType ?? 'image/jpeg';
    return { kind: 'image', file: new File([bytes], 'udostepniony-kupon', { type }) };
  }
  if (voucher === null) return { kind: 'damaged' };
  return raw.text ? { kind: 'unknown' } : undefined;
}

/** Android app only: content opened in or shared to Kaucjusz from another app. */
export function listenForSharedContent(
  onContent: (content: SharedContentResult) => void,
  onError: () => void
): () => void {
  if (!Capacitor.isNativePlatform()) return () => {};
  const takeNow = async () => {
    try {
      const content = interpretSharedContent(await SharedContent.take());
      if (content) onContent(content);
    } catch {
      onError();
    }
  };
  const handle = SharedContent.addListener('received', () => void takeNow());
  void takeNow();
  return () => void handle.then((h) => h.remove());
}
