import { expect, it } from 'vitest';
import { formatSensorReport } from './sensorReport';

it('writes one value for each 200 ms and marks what is missing', () => {
  const report = formatSensorReport(
    {
      duration: 800,
      motion: [
        [10, 0, 3, 6],
        [30, 0, 3, 7],
        [210, 0, 0, -9.81],
        [650, 1, null, undefined],
      ],
      angles: [],
      notes: ['wykryto położenie 500 ms'],
    },
    'test'
  );
  expect(report.split('\n')).toEqual([
    'Kaucjusz, czujnik: test',
    'Ruch: 4 odczytów, najdłuższa przerwa 440 ms',
    'x: 0.0 0.0 - 1.0',
    'y: 3.0 0.0 - null',
    'z: 6.0 -9.8 - null',
    'Kąty: brak odczytów',
    'Zdarzenia: wykryto położenie 500 ms',
  ]);
});
