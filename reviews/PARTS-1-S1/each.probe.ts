/** READ-PARTS-1-S1: each box that nothing needs, put away and compiled: an answer in
 * words, or a crash? <design> <shard> <of> */
import { readFileSync } from 'node:fs';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { usedOf } from '../../packages/canonical-model/src/parts-away.js';
import { compileRental } from '../../test/helpers/line-totals-fixture.js';
const [file, shard, of] = process.argv.slice(2);
const d = JSON.parse(readFileSync(file!, 'utf8')); const b = customPermissionBindings(d);
const all = [...d.fields.map((f: any) => ({ fieldId: f.fieldId, entityId: f.entity.targetId })), ...d.relations.map((f: any) => ({ relationId: f.relationId, entityId: f.sourceEntity.targetId }))];
const end = performance.now() + 75_000; const n: Record<string, number> = {}; const say: string[] = []; const good: string[] = [];
let i = 0, skipped = 0;
for (const box of all) {
  if (i++ % Number(of) !== Number(shard)) continue;
  const a = { ...d, partsAway: [{ partId: 'made.up:part.x', label: 'X', boxes: [box], choices: [] }] };
  if (usedOf(a).still.length) continue;
  if (performance.now() > end) { skipped += 1; continue; }
  let k: string;
  try { const r = compileRental(a, b) as any; k = r.status === 'compiled' ? 'compiled' : 'refused'; if (k === 'refused' && !/cannot be put away/u.test(JSON.stringify(r.diagnostics))) { k = 'refused otherwise'; say.push((box.fieldId ?? box.relationId) + ' ' + JSON.stringify(r.diagnostics).slice(0, 250)); } }
  catch (e) { k = 'crashed'; say.push((box.fieldId ?? box.relationId) + ' ' + String(e).slice(0, 250)); }
  n[k] = (n[k] ?? 0) + 1; if (k === 'compiled') good.push(box.fieldId ?? box.relationId);
}
console.log(JSON.stringify({ n, skipped, say, good }));
