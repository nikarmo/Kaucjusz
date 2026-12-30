import { describe, expect, it } from 'vitest';
import { findIssueDate, parseAldiCode } from './issueDate';

const now = new Date(2026, 11, 24, 12);
const find = (text: string, expiry?: string) => findIssueDate(text, expiry, now);

describe('findIssueDate', () => {
  it.each([
    ['09:39:41 2025-12-01', '2025-12-01'],
    ['00:39:41 2025.12. 01', '2025-12-01'],
    ['Data: 24.12.2026 13:09', '2026-12-24'],
    ['07:09:41 01-PAź-2025', '2025-10-01'],
    ['07:09:41 24-GRU-2025', '2025-12-24'],
    ['07:09:41 01-PA2-2025', '2025-10-01'],
  ])('reads %s', (line, date) => {
    expect(find(`ALDI\nSN 90560910\n${line}`)).toBe(date);
  });

  it('does not take the expiry or terms date for the issue date', () => {
    expect(find('Ważny do 20.12.2026')).toBeUndefined();
    expect(find('Do dnia:\n2026-12-20', '2026-12-20')).toBeUndefined();
    expect(find('Regulamin z 01.10.2025')).toBeUndefined();
    expect(find('Ważny do 2026-12-20\n2026-11-20 10:00', '2026-12-20')).toBe('2026-11-20');
  });

  it('ignores future, too old and nonexistent dates', () => {
    for (const d of ['2027-01-01', '2025-09-30', '2026-02-30']) expect(find(`${d} 10:00`)).toBeUndefined();
  });

  it('prefers the date with a time and gives up when unclear', () => {
    expect(find('2026-10-01\n2026-12-20 10:00')).toBe('2026-12-20');
    expect(find('2026-10-01\n2026-12-20')).toBeUndefined();
  });
});

describe('parseAldiCode', () => {
  it('reads the date and amount', () => {
    expect(parseAldiCode('0100000001251201120000000050', now)).toEqual({
      issuedDate: '2025-12-01',
      amount: 0.5,
    });
    expect(parseAldiCode('0100000001251201120000000051', now)).toEqual({ issuedDate: '2025-12-01' });
  });

  it('ignores other codes and impossible dates', () => {
    for (const code of [
      '0100000001251301120000000050',
      '0100000001251201250000000050',
      '9800000000000000000000000012',
      '201000002000500000000001',
    ]) {
      expect(parseAldiCode(code, now)).toBeUndefined();
    }
  });
});
