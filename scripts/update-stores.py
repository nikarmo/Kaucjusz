"""Odświeża listę sklepów (src/data/stores.bin i stores.json) z otwartych danych Overture Maps.

Użycie: pip install pyarrow requests && python scripts/update-stores.py

Plik .bin to po 4 bajty na sklep (uint16 szerokość, uint16 długość), sieciami w kolejności z .json.
"""
import io
import json
import math
import pathlib
import re
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

import pyarrow.compute as pc
import pyarrow.parquet as pq
import requests

BUCKET = 'https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/'
WEST, EAST, SOUTH, NORTH = 14.1, 24.2, 48.9, 54.9
# Musi się zgadzać z src/utils/nearbyStore.ts
LAT0, LON0, LAT_STEP, LON_STEP = 48.9, 14.0, 1e-4, 2e-4

STORES = {
    'Biedronka': 'biedronka', 'Lidl': 'lidl', 'Kaufland': 'kaufland', 'Żabka': '[żz]abka', 'Netto': 'netto',
    'Auchan': 'auchan', 'Carrefour': 'carrefour', 'Dino': 'dino', 'Stokrotka': 'stokrotka',
    'Polomarket': 'polo ?market', 'Aldi': 'aldi',
}
SHOP = {'discount_store', 'food_and_beverage_store', 'convenience_store', 'shopping', 'market', 'retail', 'grocery_store', None}
# Punkty wewnątrz sklepu uzupełniają te, których brakuje jako sklep
INSIDE = {'atm', 'ev_charging_station', 'parking_lot', 'specialty_store', 'superstore', 'coffee_shop',
          'fast_food_restaurant', 'hardware_home_and_garden_store', 'shopping_mall'}
NOT_SHOP = (r'kwiac|flor|przedszk|restaur|hotel|vet|wetery|stacja|paliw|dystrybuc|logist|magazyn|centrala|arena|'
            r'ksi[ęe]g|bar\b|pizz|ch |galeria|park|studio|zabaw')
FILLER = (r'\b(sklep|market|supermarket|hipermarket|express|expres|polska|nord|mini|moje|easy|by|go|globi|bio|hiper|super|'
          r'stores?|poland|sp|z|o|mały|wielki|prosto|pieca|frapo|polo|convenience|' + '|'.join(STORES.values()) + r')\b')

http = requests.Session()


class RemoteFile(io.RawIOBase):
    def __init__(self, key, size):
        self.url, self.size, self.pos = BUCKET + key, size, 0

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, offset, whence=0):
        self.pos = offset + (0, self.pos, self.size)[whence]
        return self.pos

    def read(self, n=-1):
        n = self.size - self.pos if n < 0 else n
        if n == 0:
            return b''
        res = http.get(self.url, headers={'Range': f'bytes={self.pos}-{self.pos + n - 1}'}, timeout=60)
        res.raise_for_status()
        self.pos += len(res.content)
        return res.content


def listing(prefix, extra=''):
    res = http.get(f'{BUCKET}?list-type=2&prefix={prefix}{extra}', timeout=30)
    res.raise_for_status()
    return res.text


def read_places(file):
    parquet = pq.ParquetFile(RemoteFile(file[0], int(file[1])))
    meta = parquet.metadata
    index = {meta.schema.column(i).path: i for i in range(meta.num_columns)}
    columns = [c for c in ('bbox', 'names', 'brand', 'categories', 'basic_category', 'confidence', 'operating_status', 'addresses')
               if c in parquet.schema_arrow.names]
    rows = []
    for g in range(meta.num_row_groups):
        stats = lambda name: meta.row_group(g).column(index[name]).statistics
        if (stats('bbox.xmax').max < WEST or stats('bbox.xmin').min > EAST
                or stats('bbox.ymax').max < SOUTH or stats('bbox.ymin').min > NORTH):
            continue
        table = parquet.read_row_group(g, columns=columns)
        x, y = pc.struct_field(table['bbox'], 'xmin'), pc.struct_field(table['bbox'], 'ymin')
        inside = pc.and_(pc.and_(pc.greater(x, WEST), pc.less(x, EAST)), pc.and_(pc.greater(y, SOUTH), pc.less(y, NORTH)))
        rows += [r for r in map(match, table.filter(inside).to_pylist()) if r]
    return rows


def match(place):
    """(sieć, szerokość, długość, waga) albo None"""
    address = (place['addresses'] or [None])[0] or {}
    if address.get('country') != 'PL' or (place.get('operating_status') or '').endswith('closed'):
        return None
    name = ((place['names'] or {}).get('primary') or '').lower()
    if re.search(NOT_SHOP, name):
        return None
    category = (place.get('categories') or {}).get('primary') or place.get('basic_category')
    plain = not re.sub(r'[\W\d_]+', '', re.sub(FILLER, '', name))
    for store, pattern in STORES.items():
        if not re.search(rf'\b{pattern}\b', name):
            continue
        if category in SHOP and (plain or re.match(rf'(sklep\W+)?{pattern}\b', name)):
            weight = 10
        elif re.match(r'(inspiration store|wyspa iqos|przy|cpg)\b', name) or (plain and category in INSIDE):
            weight = 0
        else:
            return None
        return store, place['bbox']['ymin'], place['bbox']['xmin'], weight + (place['confidence'] or 0)
    return None


def metres(a, b):
    return math.hypot((a[0] - b[0]) * 111320, (a[1] - b[1]) * 111320 * math.cos(math.radians(a[0])))


def without_duplicates(points):
    grid, kept = defaultdict(list), []
    for point in sorted(points, key=lambda p: -p[2]):
        limit = 75 if point[2] > 5 else 200
        row, col = int(point[0] * 1000), int(point[1] * 1000)
        near = (q for dr in range(-2, 3) for dc in range(-4, 5) for q in grid[row + dr, col + dc])
        if any(metres(point, q) < limit for q in near):
            continue
        grid[row, col].append(point)
        kept.append(point)
    return kept


release = max(re.findall(r'<Prefix>release/([^/<]+)/</Prefix>', listing('release/', '&delimiter=/')))
files = re.findall(r'<Key>([^<]+)</Key>.*?<Size>(\d+)', listing(f'release/{release}/theme=places/type=place/'))
with ThreadPoolExecutor(8) as pool:
    found = [row for rows in pool.map(read_places, files) for row in rows]

data, counts = bytearray(), []
for store in STORES:
    points = without_duplicates([row[1:] for row in found if row[0] == store])
    cells = sorted({(round((lat - LAT0) / LAT_STEP), round((lon - LON0) / LON_STEP)) for lat, lon, _ in points})
    for lat, lon in cells:
        data += lat.to_bytes(2, 'little') + lon.to_bytes(2, 'little')
    counts.append([store, len(cells)])
    print(store, len(cells))

target = pathlib.Path(__file__).parent.parent / 'src' / 'data'
target.mkdir(exist_ok=True)
(target / 'stores.bin').write_bytes(data)
(target / 'stores.json').write_text(
    json.dumps({'date': release[:10], 'stores': counts}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(f'{release}: {len(data) // 4} sklepów, {len(data) // 1024} KB')
