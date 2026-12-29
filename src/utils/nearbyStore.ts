import list from '../data/stores.json';
import listUrl from '../data/stores.bin?url';

export interface Position {
  latitude: number;
  longitude: number;
  /** Radius in metres in which the phone really is */
  accuracy: number;
}

export interface StoreDistance {
  store: string;
  metres: number;
}

// The file format is described in scripts/update-stores.py
const LAT0 = 48.9;
const LON0 = 14;
const LAT_STEP = 1e-4;
const LON_STEP = 2e-4;
const METRES_PER_DEGREE = 111320;

/** From the middle of a shop to its tills or doors, with the error of the list itself */
const SHOP_RADIUS_M = 150;
/** A worse position says too little to point at a shop */
export const USEFUL_ACCURACY_M = 300;

export const STORE_LIST = list;

let points: Promise<Uint16Array> | undefined;

/** Read on first use only, because most people never turn this on. */
export function loadStorePoints(): Promise<Uint16Array> {
  points ??= fetch(listUrl)
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return new Uint16Array(await res.arrayBuffer());
    })
    .catch((err) => {
      points = undefined;
      throw err;
    });
  return points;
}

/** The nearest shop of every chain, beginning with the closest one. Works offline. */
export function nearestStores(
  points: Uint16Array,
  position: Position,
  stores = list.stores as [string, number][]
): StoreDistance[] {
  const metresPerLon = METRES_PER_DEGREE * Math.cos((position.latitude * Math.PI) / 180);
  let i = 0;
  return stores
    .map(([store, count]) => {
      let best = Infinity;
      for (const end = i + count * 2; i < end; i += 2) {
        const dy = (LAT0 + points[i] * LAT_STEP - position.latitude) * METRES_PER_DEGREE;
        const dx = (LON0 + points[i + 1] * LON_STEP - position.longitude) * metresPerLon;
        best = Math.min(best, dx * dx + dy * dy);
      }
      return { store, metres: Math.sqrt(best) };
    })
    .sort((a, b) => a.metres - b.metres);
}

/** Chains whose shop the phone may be in. */
export function storesAround(nearest: StoreDistance[], accuracy: number): string[] {
  if (accuracy > USEFUL_ACCURACY_M) return [];
  const limit = SHOP_RADIUS_M + Math.min(accuracy, 100);
  return nearest.filter(({ metres }) => metres <= limit).map(({ store }) => store);
}

export function formatDistance(metres: number): string {
  if (metres < 1000) return `${Math.max(10, Math.round(metres / 10) * 10)} m`;
  return `${(metres / 1000).toLocaleString('pl-PL', { maximumFractionDigits: 1 })} km`;
}
