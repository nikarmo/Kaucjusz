import { describe, expect, it } from 'vitest';
import { parseReceiptOcrText, withDepositOnly } from './receiptOcr';

const parse = (...lines: string[]) => {
  const { rawText: _raw, ...fields } = parseReceiptOcrText(lines.join('\n'));
  return fields;
};

describe('parseReceiptOcrText', () => {
  it('reads store, total, item count and expiry', () => {
    expect(
      parse(
        'BIEDRONKA',
        '2 x Butelka PET 0,50 1,00',
        '3 x Puszka 0,50 1,50',
        'SUMA PLN 2,50',
        'Do wykorzystania do dnia: 2027-04-16'
      )
    ).toEqual({ store: 'Biedronka', bottlesCount: 5, amount: 2.5, expiryDate: '2027-04-16' });
  });

  it('reads a Polish date and a total printed below its label', () => {
    expect(parse('Netto', 'SUMA:', '7,00', 'Ważny do 16.04.2027')).toEqual({
      store: 'Netto',
      amount: 7,
      expiryDate: '2027-04-16',
    });
  });

  it('understands "zł" misread by OCR', () => {
    expect(parse('Lidl', 'SUMA 5.0021').amount).toBe(5);
  });

  it('adds up items when there is no total', () => {
    expect(parse('10 x Puszka 0,50', '1 x Butelka 1,00')).toEqual({ bottlesCount: 11, amount: 6 });
  });

  it('ignores amounts in the terms and conditions', () => {
    expect(parse('Kaufland', 'Regulamin: zakupy za 20,00')).toEqual({ store: 'Kaufland' });
  });

  it.each(['31.02.2027', '2027-02-29', '2027-13-01'])('ignores a date that does not exist: %s', (d) => {
    expect(parse('Netto', `Ważny do ${d}`).expiryDate).toBeUndefined();
  });

  it('recognises Aldi when the company form is glued to the name', () => {
    expect(
      parse(
        'ALDISp.z 0.0.',
        'NIP: 107OOO2973',
        'Nr bonu0324',
        '1x Opakowania jednorazowe 0,50 2+',
        'Kupon jest wazny 30 dni od _daty wydania.'
      )
    ).toEqual({ store: 'Aldi', bottlesCount: 1, amount: 0.5, validityDays: 30 });
    expect(parse('A1DI', 'NIP: 1070002973').store).toBe('Aldi');
  });

  it.each([
    ['LIDLSp. z o.o.', 'Lidl'],
    ['NETTOSp. z o.o.', 'Netto'],
    ['DINOPolska S.A.', 'Dino'],
  ])('recognises a glued name: %s', (line, store) => {
    expect(parse(line).store).toBe(store);
  });

  it('does not find a short store name inside another word', () => {
    expect(parse('Geraldine', 'dinozaur', 'nettowy').store).toBeUndefined();
  });

  it('reads a Lidl voucher for packaging without deposit', () => {
    expect(
      parse(
        'Lidl sp. z o.o sp.k.',
        'SUMA RABATU',
        '1x But. bez kaucji 0.10',
        '1 0.10',
        'Kupon jest ważny 30 dni od daty jego',
        'zakupy za min. 2 zł + wartość tego kuponu.',
        '07:09:41 01-PAź-2025'
      )
    ).toEqual({ store: 'Lidl', bottlesCount: 1, amount: 0.1, issuedDate: '2025-10-01', validityDays: 30 });
    expect(parse('Kupon jest ważny 20 dni od daty').validityDays).toBeUndefined();
  });

  it('reads the total of an older Biedronka voucher', () => {
    const items = ['30x Puszka 15.00', '115x But. plastikowa 57.50'];
    expect(parse('Biedronka', ...items, '145 72.50')).toEqual({
      store: 'Biedronka',
      bottlesCount: 145,
      amount: 72.5,
    });
    expect(parse('Biedronka', ...items).amount).toBe(72.5);
  });

  it('returns nothing for unreadable text', () => {
    expect(parse('~~ ;; ||')).toEqual({});
    expect(parse('')).toEqual({});
  });
});

describe('withDepositOnly', () => {
  it('drops an amount that cannot be a deposit, and keeps the rest', () => {
    expect(withDepositOnly({ store: 'Lidl', amount: 0.11, rawText: '' })).toEqual({ store: 'Lidl', amount: undefined, rawText: '' });
    expect(withDepositOnly({ amount: 0.1, rawText: '' }).amount).toBe(0.1);
    expect(withDepositOnly({ amount: 72.5, rawText: '' }).amount).toBe(72.5);
  });
});
