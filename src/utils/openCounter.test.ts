import { describe, expect, it } from 'vitest';
import { dueSignals, parseCounterState } from './openCounter';

describe('dueSignals', () => {
  it('counts a day, a month and a first opening once each', () => {
    expect(dueSignals({}, '2026-12-27')).toEqual(['otwarcie-dzienne', 'otwarcie-miesieczne', 'pierwsze-otwarcie']);
    expect(dueSignals({ day: '2026-12-27' }, '2026-12-27')).toEqual([]);
    expect(dueSignals({ day: '2026-12-27' }, '2026-12-28')).toEqual(['otwarcie-dzienne']);
    expect(dueSignals({ day: '2026-12-31' }, '2027-01-01')).toEqual(['otwarcie-dzienne', 'otwarcie-miesieczne']);
  });

  it('counts nothing when turned off', () => {
    expect(dueSignals({ off: true }, '2026-12-27')).toEqual([]);
  });
});

it('ignores damaged settings', () => {
  for (const raw of [null, 'x', 'null', '{"day":5}']) expect(parseCounterState(raw).day).toBeUndefined();
  expect(parseCounterState('{"off":true,"day":"2026-12-27"}')).toEqual({ off: true, day: '2026-12-27' });
});
