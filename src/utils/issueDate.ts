import { hasRealTime, toIsoDate } from './dates';

// Deposit vouchers have existed in Poland since this day
const SYSTEM_START = '2025-10-01';

const MONTHS = [
  /^sty/i, /^lut/i, /^mar/i, /^kwi/i, /^maj/i, /^cze/i,
  /^lip/i, /^sie/i, /^wr/i, /^pa/i, /^lis/i, /^gru/i,
];

const pad = (n: number) => String(n).padStart(2, '0');
const localIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function plausible(iso: string | undefined, now: Date): string | undefined {
  return iso && iso >= SYSTEM_START && iso <= localIso(now) ? iso : undefined;
}

/**
 * Day the voucher was printed, read from receipt text. Undefined when there is no
 * believable date or when several different ones leave it unclear.
 */
export function findIssueDate(
  text: string,
  expiryDate?: string,
  now = new Date()
): string | undefined {
  const all = new Set<string>();
  const withTime = new Set<string>();
  for (const line of text.split('\n')) {
    if (/regulamin|wykorzyst|wa[zż]n[yia]\s*do|data\s*wa[zż]no/i.test(line)) continue;
    const found = [
      ...[...line.matchAll(/(?<!\d)(20\d{2})\s?[-./]\s?(\d{2})\s?[-./]\s?(\d{2})(?!\d)/g)].map((m) =>
        toIsoDate(m[1], m[2], m[3])
      ),
      ...[...line.matchAll(/(?<!\d)(\d{2})\s?[-./]\s?(\d{2})\s?[-./]\s?(20\d{2})(?!\d)/g)].map((m) =>
        toIsoDate(m[3], m[2], m[1])
      ),
      // Lidl / Tomra: "01-PAź-2025"; the last letter is often misread
      ...[...line.matchAll(/(?<!\d)(\d{2})\s?[-–.]\s?([a-z]{2}\S)\s?[-–.]\s?(20\d{2})(?!\d)/gi)].map(
        (m) => {
          const month = MONTHS.findIndex((re) => re.test(m[2])) + 1;
          return month > 0 ? toIsoDate(m[3], pad(month), m[1]) : undefined;
        }
      ),
    ];
    for (const raw of found) {
      const iso = plausible(raw, now);
      if (!iso || iso === expiryDate) continue;
      all.add(iso);
      if (/(?<!\d)\d{2}:\d{2}/.test(line)) withTime.add(iso);
    }
  }
  const candidates = withTime.size > 0 ? withTime : all;
  return candidates.size === 1 ? [...candidates][0] : undefined;
}

/**
 * Aldi prints the voucher data inside the code:
 * 0100000001 251201 120000 000050 = voucher 0001, 2025-12-01 12:00:00, 0,50 zł (made-up number).
 */
export function parseAldiCode(
  code: string,
  now = new Date()
): { issuedDate: string; amount?: number } | undefined {
  const m = code.match(/^01\d{8}(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{6})$/);
  if (!m || !hasRealTime(m[4], m[5], m[6])) return undefined;
  const issuedDate = plausible(toIsoDate(`20${m[1]}`, m[2], m[3]), now);
  if (!issuedDate) return undefined;
  const grosze = Number(m[7]);
  const valid = grosze >= 5 && grosze <= 50000 && grosze % 5 === 0;
  return valid ? { issuedDate, amount: grosze / 100 } : { issuedDate };
}
