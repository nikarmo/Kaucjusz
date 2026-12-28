import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ isNative: vi.fn(), writeFile: vi.fn(), share: vi.fn(), render: vi.fn(), download: vi.fn() }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: mocks.isNative } }));
vi.mock('@capacitor/filesystem', () => ({
  Filesystem: { writeFile: mocks.writeFile },
  Directory: { Cache: 'CACHE' },
}));
vi.mock('@capacitor/share', () => ({ Share: { share: mocks.share } }));
vi.mock('./fileExport', () => ({ downloadBlob: mocks.download }));
vi.mock('./voucherImage', () => ({ renderVoucherImage: mocks.render }));

import { buildVoucherLink } from './voucherLink';
import { shareVoucher } from './voucherShare';

const voucher = {
  code: '123',
  format: 'CODE_128',
  store: 'Lidl',
  amount: 2.8,
  scannedAt: '2026-12-25T10:00:00.000Z',
  expiresAt: '2027-04-04',
};
const LINK = buildVoucherLink(voucher);
const writeText = vi.fn();
const setNavigator = (nav: object) => vi.stubGlobal('navigator', { clipboard: { writeText }, ...nav });
const named = (name: string) => Object.assign(new Error(name), { name });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.render.mockResolvedValue(new Blob(['png']));
});
afterEach(() => vi.unstubAllGlobals());

describe('shareVoucher in the browser', () => {
  it('shares the picture without any text', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    setNavigator({ share, canShare: () => true });
    await expect(shareVoucher(voucher, 'image')).resolves.toBe('shared');
    const sent = share.mock.calls[0][0];
    expect(Object.keys(sent)).toEqual(['files']);
    expect(sent.files[0].name).toBe('kupon.png');
  });

  it('shares the link without the picture', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    setNavigator({ share, canShare: () => true });
    await expect(shareVoucher(voucher, 'link')).resolves.toBe('shared');
    expect(share).toHaveBeenCalledWith({ url: LINK });
    expect(mocks.render).not.toHaveBeenCalled();
  });

  it('saves the picture when pictures cannot be shared', async () => {
    const share = vi.fn();
    setNavigator({ share, canShare: () => false });
    await expect(shareVoucher(voucher, 'image')).resolves.toBe('downloaded');
    expect(share).not.toHaveBeenCalled();
    expect(mocks.download).toHaveBeenCalledWith(expect.any(Blob), 'kupon.png');
  });

  it('does nothing more when the user changes their mind', async () => {
    setNavigator({ share: vi.fn().mockRejectedValue(named('AbortError')), canShare: () => true });
    await expect(shareVoucher(voucher, 'link')).resolves.toBe('cancelled');
    await expect(shareVoucher(voucher, 'image')).resolves.toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
    expect(mocks.download).not.toHaveBeenCalled();
  });

  it('copies the link when sharing is refused or missing', async () => {
    setNavigator({ share: vi.fn().mockRejectedValue(named('NotAllowedError')) });
    await expect(shareVoucher(voucher, 'link')).resolves.toBe('copied');
    setNavigator({});
    await expect(shareVoucher(voucher, 'link')).resolves.toBe('copied');
    expect(writeText.mock.calls).toEqual([[LINK], [LINK]]);
  });

  it('fails when the code cannot be drawn', async () => {
    mocks.render.mockResolvedValue(null);
    setNavigator({});
    await expect(shareVoucher(voucher, 'image')).rejects.toThrow();
  });
});

describe('shareVoucher in the Android app', () => {
  beforeEach(() => {
    mocks.isNative.mockReturnValue(true);
    mocks.writeFile.mockResolvedValue({ uri: 'file:///cache/kupon.png' });
    vi.stubGlobal(
      'FileReader',
      class {
        result = 'data:image/png;base64,QUJD';
        onload = () => {};
        readAsDataURL() {
          this.onload();
        }
      }
    );
  });

  it('writes the picture as a real file and shares it', async () => {
    mocks.share.mockResolvedValue({});
    await expect(shareVoucher(voucher, 'image')).resolves.toBe('shared');
    expect(mocks.writeFile).toHaveBeenCalledWith({ path: 'kupon.png', data: 'QUJD', directory: 'CACHE' });
    expect(mocks.share).toHaveBeenCalledWith({ title: 'Kupon Lidl', files: ['file:///cache/kupon.png'] });
  });

  it('shares the link alone', async () => {
    mocks.share.mockResolvedValue({});
    await expect(shareVoucher(voucher, 'link')).resolves.toBe('shared');
    expect(mocks.share).toHaveBeenCalledWith({ title: 'Kupon Lidl', url: LINK });
    expect(mocks.writeFile).not.toHaveBeenCalled();
  });

  it('tells a closed share sheet from a failure', async () => {
    mocks.share.mockRejectedValue(new Error('Share canceled'));
    await expect(shareVoucher(voucher, 'image')).resolves.toBe('cancelled');
    mocks.share.mockRejectedValue(new Error('no provider'));
    await expect(shareVoucher(voucher, 'image')).rejects.toThrow('no provider');
  });
});
