import { describe, expect, it } from 'vitest';
import { buildAppIntentUrl, buildVoucherLink, findSharedVoucher, readVoucherLink, type SharedVoucher } from './voucherLink';

const now = new Date('2026-12-25T10:00:00.000Z');
const voucher: SharedVoucher = {
  code: '201000302002500000000003',
  format: 'CODE_128',
  store: 'Lidl',
  amount: 2.8,
  bottlesCount: 8,
  scannedAt: now.toISOString(),
  expiresAt: '2027-04-04',
};
const reopen = (v: SharedVoucher) => {
  const link = buildVoucherLink(v);
  return readVoucherLink(link.slice(link.indexOf('#')), now);
};

describe('voucher links', () => {
  it('is short and readable', () => {
    expect(buildVoucherLink(voucher)).toBe(
      'https://nikarmo.github.io/Kaucjusz/#kupon=Lidl;2.80;201000302002500000000003;2027-04-04;8'
    );
    expect(reopen(voucher)).toEqual(voucher);
  });

  it.each([
    ['no item count', { bottlesCount: undefined }],
    ['no time limit', { bottlesCount: undefined, expiresAt: null }],
    ['QR code with separators', { format: 'QR_CODE', code: 'https://a.pl/?x=1;2&y=ż 50%' }],
    ['EAN without item count', { format: 'EAN_13', code: '2930205008004', bottlesCount: undefined }],
    ['Polish store name', { store: 'Żabka; „u Łucji”' }],
  ])('carries the whole voucher: %s', (_, change) => {
    expect(reopen({ ...voucher, ...change })).toEqual({ ...voucher, ...change });
  });

  it('leaves the note out', () => {
    expect(buildVoucherLink({ ...voucher, note: 'tajne' } as SharedVoucher)).not.toContain('tajne');
  });

  it('accepts a link whose separators were encoded on the way', () => {
    expect(readVoucherLink('#kupon=Lidl%3B2.80%3B123%3B2027-04-04', now)).toMatchObject({ code: '123' });
  });

  it('ignores other addresses', () => {
    expect(readVoucherLink('')).toBeUndefined();
    expect(readVoucherLink('#cos')).toBeUndefined();
  });

  it.each([
    ['cut link', 'Lidl;2.80;2010003020'],
    ['cut date', 'Lidl;2.80;2010003020;2027-04'],
    ['no data', ''],
    ['bad encoding', 'Lidl;2.80;%E0%A4;2027-04-04'],
    ['negative amount', 'Lidl;-1.00;123;2027-04-04'],
    ['no code', 'Lidl;2.80;;2027-04-04'],
    ['no store', ';2.80;123;2027-04-04'],
    ['impossible day', 'Lidl;2.80;123;2027-02-31'],
    ['too many fields', 'Lidl;2.80;123;2027-04-04;8;QR_CODE;x'],
  ])('rejects a damaged link: %s', (_, data) => {
    expect(readVoucherLink(`#kupon=${data}`)).toBeNull();
  });
});

describe('findSharedVoucher', () => {
  it('finds the link inside a message', () => {
    const link = buildVoucherLink(voucher);
    expect(findSharedVoucher(`Kupon Lidl\nZapisz: ${link}\nmiłego dnia`, now)).toEqual(voucher);
    expect(findSharedVoucher(`(${link}).`, now)).toEqual(voucher);
  });

  it('reads the address that opens the Android app', () => {
    const polish = { ...voucher, store: 'Żabka; „50%”' };
    const intent = buildAppIntentUrl(polish);
    expect(intent).toContain('scheme=kaucjusz;package=pl.kaucjusz.app;');
    const opened = `kaucjusz://kupon/${intent.slice('intent://kupon/'.length, intent.indexOf('#Intent'))}`;
    expect(findSharedVoucher(opened, now)).toEqual(polish);
  });

  it('tells a damaged link from ordinary text', () => {
    expect(findSharedVoucher('https://nikarmo.github.io/Kaucjusz/#kupon=Lidl;2.80')).toBeNull();
    expect(findSharedVoucher('9812345678901234567890123452')).toBeUndefined();
  });
});
