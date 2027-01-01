/** READ-CHANGE-1-S1: how long an ending of the first change takes with N
 * changes behind it, K of them endings themselves, in the real isolated worker,
 * on our whole design. node --import tsx reviews/CHANGE-1-S1/time.mts <N> <K> */
import { readFileSync } from 'node:fs';
import { tip } from '../../test/helpers/left-out.js';
import { company } from '../../test/helpers/live-company.js';
import { workOutInSandbox } from '../../packages/customization/src/sandbox.js';
import { authoredOfStored } from '../../packages/customization/src/index.js';
import { serializeRelease } from '../../packages/customization/src/release-envelope.js';
const [N, K = 0] = process.argv.slice(2).map(Number) as [number, number];
const source = JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8'));
const c = company(source);
const type = (label: string) => ({ kind: 'addRecordType', label, companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }] });
c.ship(type('Zorble'));
const first = c.ship({ kind: 'addField', entity: 'northstar.app:entity.custom_zorble', field: { label: 'First', type: 'text' } });
let at = 'zorble';
const boxes: string[] = [];
for (let i = 1; i <= N - K; i++) {
  if (i % 15 === 0) { c.ship(type(`Quint ${i}`)); at = `quint_${i}`; }
  else boxes.push(c.ship({ kind: 'addField', entity: `northstar.app:entity.custom_${at}`, field: { label: `Box ${i}`, type: i % 2 ? 'text' : 'number' } }));
}
for (let i = 0; i < K; i++) { const said = c.ends(boxes.pop()!); if (said !== 'live') throw new Error(said); }
const origins = c.chain.map(({ id, before }, i) => ({ patchId: id, differentBase: false, ...((i === 0 || c.chain[i - 1]!.change.kind === 'declareLiveChange') && { parent: authoredOfStored(before) }) }));
const t = performance.now();
const made: any = await workOutInSandbox({ liveChange: { kind: 'declareLiveChange', of: first } as any, tip: serializeRelease({ ...tip, normalizedDefinitionBytes: c.stored() } as any), input: { chain: c.chain.map(({ change }) => change), origins, answers: [], base: authoredOfStored(c.chain[1]!.before), held: 1 } }, {}).catch((e) => ({ refused: `${e.code} ${e.message}` }));
console.log(`${c.chain.length - 2} behind, ${K} of them endings: ${((performance.now() - t) / 1000).toFixed(1)} s`, made.refused ?? 'worked out');
