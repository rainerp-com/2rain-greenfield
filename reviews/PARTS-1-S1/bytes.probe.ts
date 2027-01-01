/** READ-PARTS-1-S1: one design compiled in the tree this file is run in; the
 * SHA-256 of all it gives. Copy into each tree: <tree>/reviews/PARTS-1-S1/. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { compileRental } from '../../test/helpers/line-totals-fixture.js';
const json = (v: unknown) => JSON.stringify(v, (_k, x) => (x instanceof Uint8Array ? 'b:' + createHash('sha256').update(x).digest('hex') : typeof x === 'bigint' ? String(x) : x));
for (const file of process.argv.slice(2)) {
  const d = JSON.parse(readFileSync(file, 'utf8'));
  const done = compileRental(d, customPermissionBindings(d)) as any;
  console.log(file.split('/').at(-1), done.status, createHash('sha256').update(json(done)).digest('hex'), json(done).length, done.status === 'compiled' ? done.bundle.releaseManifest.projections.length : json(done.diagnostics).slice(0, 300));
}
