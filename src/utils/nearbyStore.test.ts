import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import list from '../data/stores.json';
import { TILL_SHOPS } from './tillReminder';
import { formatDistance, nearestStores, planRecheck, storesAround } from './nearbyStore';
import { getStorePreset } from './voucherParser';

const at = (latitude: number, longitude: number, accuracy = 20) => ({ latitude, longitude, accuracy });
const cell = (lat: number, lon: number) => [Math.round((lat - 48.9) / 1e-4), Math.round((lon - 14) / 2e-4)];

describe('nearby store', () => {
  const points = new Uint16Array([...cell(52.2, 21), ...cell(50, 20), ...cell(52.201, 21)]);
  const stores: [string, number][] = [['Lidl', 2], ['Aldi', 1]];

  it('finds the nearest shop of every chain', () => {
    const [first, second] = nearestStores(points, at(52.2002, 21), stores);
    expect(first.store).toBe('Lidl');
    expect(first.metres).toBeCloseTo(22, 0);
    expect(second.store).toBe('Aldi');
    expect(second.metres).toBeCloseTo(89, 0);
    expect(nearestStores(points, at(52.2009, 21), stores)[0].store).toBe('Aldi');
  });

  it('counts a degree of longitude as shorter in Poland', () => {
    expect(nearestStores(points, at(52.2, 21.01), stores)[0].metres).toBeCloseTo(682, -1);
  });

  it('points only at shops within reach of the measured position', () => {
    const nearest = [{ store: 'Lidl', metres: 60 }, { store: 'Aldi', metres: 200 }, { store: 'Dino', metres: 260 }];
    expect(storesAround(nearest, 10)).toEqual(['Lidl']);
    expect(storesAround(nearest, 60)).toEqual(['Lidl', 'Aldi']);
    expect(storesAround(nearest, 250)).toEqual(['Lidl', 'Aldi']);
    expect(storesAround(nearest, 2000)).toEqual([]);
  });

  it('uses GPS again only when it is needed', () => {
    const minute = 60_000;
    const here = at(52.2, 21, 15);
    // 0.001 of a degree is 111 m
    expect(planRecheck(here, at(52.2002, 21, 30), 60 * minute)).toBe('keep');
    expect(planRecheck(here, at(52.2008, 21, 95), minute)).toBe('keep');
    expect(planRecheck(here, at(52.201, 21, 30), minute)).toBe('use');
    expect(planRecheck(null, at(52.2, 21, 30), minute)).toBe('use');
    expect(planRecheck(at(52.2, 21, 2000), at(52.2, 21, 30), minute)).toBe('use');
    expect(planRecheck(here, at(52.203, 21, 800), minute)).toBe('keep');
    expect(planRecheck(here, at(52.21, 21, 800), minute)).toBe('precise');
    expect(planRecheck(here, null, minute)).toBe('keep');
    expect(planRecheck(here, null, 5 * minute)).toBe('precise');
  });

  it('formats distances', () => {
    expect(formatDistance(3)).toBe('10 m');
    expect(formatDistance(234)).toBe('230 m');
    expect(formatDistance(1540)).toBe('1,5 km');
  });

  it('has a complete list with names that the app uses', () => {
    const file = readFileSync('src/data/stores.bin');
    const count = list.stores.reduce((sum, [, n]) => sum + Number(n), 0);
    expect(file.length).toBe(count * 4);
    for (const [name] of list.stores) expect(getStorePreset(String(name)).name).toBe(name);
    const names = list.stores.map(([name]) => name);
    for (const { store } of TILL_SHOPS) expect(names).toContain(store);
    // The very centre of Warsaw is never far from a Żabka
    const all = new Uint16Array(new Uint8Array(file).buffer);
    const zabka = nearestStores(all, at(52.2297, 21.0122)).find(({ store }) => store === 'Żabka');
    expect(zabka!.metres).toBeLessThan(500);
  });
});
