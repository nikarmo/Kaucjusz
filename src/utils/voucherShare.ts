import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { downloadBlob } from './fileExport';
import { renderVoucherImage } from './voucherImage';
import { buildVoucherLink, type SharedVoucher } from './voucherLink';

/** 'image' works at the till by itself, 'link' saves the voucher in Kaucjusz */
export type ShareKind = 'image' | 'link';
export type ShareOutcome = 'shared' | 'copied' | 'downloaded' | 'cancelled';

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

const isCancel = (err: unknown) =>
  err instanceof Error && (err.name === 'AbortError' || /cancel/i.test(err.message));

async function shareNative(content: { url: string } | { files: string[] }, title: string): Promise<ShareOutcome> {
  try {
    await Share.share({ title, ...content });
    return 'shared';
  } catch (err) {
    if (isCancel(err)) return 'cancelled';
    throw err;
  }
}

/** Undefined when the browser cannot share this content. */
async function shareInBrowser(data: ShareData): Promise<ShareOutcome | undefined> {
  if (typeof navigator.share !== 'function') return undefined;
  if (data.files && !navigator.canShare?.({ files: data.files })) return undefined;
  try {
    await navigator.share(data);
    return 'shared';
  } catch (err) {
    return isCancel(err) ? 'cancelled' : undefined;
  }
}

/** Shares either the picture alone or the link alone. Rejects when neither sharing nor saving worked. */
export async function shareVoucher(voucher: SharedVoucher, kind: ShareKind): Promise<ShareOutcome> {
  const title = `Kupon ${voucher.store}`;
  const isNative = Capacitor.isNativePlatform();

  if (kind === 'link') {
    const url = buildVoucherLink(voucher);
    if (isNative) return shareNative({ url }, title);
    const outcome = await shareInBrowser({ url });
    if (outcome) return outcome;
    await navigator.clipboard.writeText(url);
    return 'copied';
  }

  const image = await renderVoucherImage(voucher);
  if (!image) throw new Error('This code cannot be drawn');
  if (isNative) {
    const { uri } = await Filesystem.writeFile({
      path: 'kupon.png',
      data: await toBase64(image),
      directory: Directory.Cache,
    });
    return shareNative({ files: [uri] }, title);
  }
  const outcome = await shareInBrowser({ files: [new File([image], 'kupon.png', { type: 'image/png' })] });
  if (outcome) return outcome;
  downloadBlob(image, 'kupon.png');
  return 'downloaded';
}
