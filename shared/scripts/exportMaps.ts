import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AREA_IDS, getArea } from '../src/maps/registry';
import { toTiledJSON } from '../src/maps/tiled';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '../../client/public/maps');
mkdirSync(out, { recursive: true });
for (const id of AREA_IDS) {
  const map = getArea(id);
  if (!map) continue;
  writeFileSync(resolve(out, `${id}.json`), JSON.stringify(toTiledJSON(map)));
  const unverified = map.objects.filter((o) => o.type === 'building' && !o.verified).length;
  console.log(`exported ${id}.json  ${map.width}x${map.height}  objects=${map.objects.length}${unverified ? `  unverified buildings=${unverified}` : ''}`);
}
