/** READ-PARTS-1-S1: the compile of one design, the middle of seven; "away": with
 * the first box that may go. */
import { readFileSync } from 'node:fs';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { compileRental } from '../../test/helpers/line-totals-fixture.js';
const [file, box] = process.argv.slice(2);
let d = JSON.parse(readFileSync(file!, 'utf8'));
if (box) {
  const f = d.fields.find((x: any) => x.fieldId === box);
  d = { ...d, partsAway: [{ partId: 'made.up:part.x', label: 'X', boxes: [{ fieldId: box, entityId: f.entity.targetId }], choices: [] }] };
}
const b = customPermissionBindings(d); const t: number[] = [];
for (let i = 0; i < 8; i += 1) { const s = performance.now(); const r = compileRental(d, b) as any; if (r.status !== 'compiled') throw new Error(JSON.stringify(r.diagnostics).slice(0, 400)); if (i) t.push(performance.now() - s); }
t.sort((a, z) => a - z); console.log(box ? 'away ' : 'whole', Math.round(t[3]!), t.map(Math.round).join(' '));
