import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const at = (p: string) => pathToFileURL(resolve(p)).href;
const { applyCustomizationPatches, customPermissionBindings } = await import(at('packages/customization/src/apply.ts'));
const { parseCustomizationPatch } = await import(at('packages/customization/src/index.ts'));
const { entity, id, followsAuthored, followChain } = await import(at('test/helpers/record-follows-fixture.ts'));
const { rentalApplication } = await import(at('test/helpers/line-totals-fixture.ts'));
const base = JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8'));
const zed = (checks: any[]) => [
  { kind: 'addRecordType', label: 'Zed', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Note', type: 'text' }, { label: 'Loss', type: 'decimal', scale: 2 }] },
  { kind: 'declareLifecycle', entity: entity('zed'), initial: 'Open', states: [{ label: 'Open' }, { label: 'Done' }], transitions: [{ label: 'Close', from: 'Open', to: 'Done' }] },
  { kind: 'extendLifecycle', entity: entity('zed'), states: [], transitions: [{ label: 'Shut', from: 'Open', to: 'Done', asks: [id('field', 'zed_note')] }] }, ...checks];
const guard = (action: string, requires: any) => ({ kind: 'guardMove', entity: entity('zed'), action, requires });
for (const [name, chain] of Object.entries({
  none: [], asks: zed([]),
  'a check on another field': zed([guard('Shut', { kind: 'numberGiven', field: id('field', 'zed_loss') })]),
  'a check on an action that asks nothing': zed([guard('Close', { kind: 'textGiven', field: id('field', 'zed_note') })]),
  'a check on the very field it asks': zed([guard('Shut', { kind: 'textGiven', field: id('field', 'zed_note') })]),
  'with a yes': zed([guard('Close', { kind: 'textGiven', field: id('field', 'zed_note') }), { kind: 'requireApproval', entity: entity('zed'), action: 'Close' }]),
})) {
  const done = applyCustomizationPatches(followsAuthored(followChain()), (chain as any[]).map((one) => { const p = parseCustomizationPatch(one); if (p.status !== 'parsed') throw new Error(JSON.stringify(p)); return p.patch; }));
  if (done.status !== 'applied') { console.log(name, 'REFUSED', done.message); continue; }
  try { const r = JSON.stringify(rentalApplication({ ...done.authored, package: base.package }, customPermissionBindings(done.authored)));
  console.log(name, createHash('sha256').update(r).digest('hex').slice(0, 16)); } catch (e) { console.log(name, 'COMPILER', String((e as Error).message).slice(0, 300)); }
}
