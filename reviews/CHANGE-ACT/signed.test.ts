/** READ-CHANGE-ACT, no database: an action that waits for a signature, and a link. */
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { normalizeApplicationPackage } from '@north-star/canonical-model';
import { compileDocuments } from '../../packages/compiler/src/documents.js';
import { applyCustomizationPatches } from '../../packages/customization/src/apply.js';
import { parseCustomizationPatch } from '../../packages/customization/src/index.js';
type Row = Record<string, unknown>;
const at = (l: string) => `northstar.app:${l}`;
const base = JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')) as Row;
// The members of test/unit/signed-move.test.ts, read from it so they stay the same.
const src = readFileSync('test/unit/signed-move.test.ts', 'utf8');
const cut = src.slice(src.indexOf('const order = at('), src.indexOf('const set = (')).replace(/: readonly Row\[\]|: Row/gu, '');
const { order, members, template, slot, guard } = new Function('at', `${cut}; return { order, members, template, slot, guard };`)(at) as Record<string, never>;
const SITE = at('relation.custom_order_form_site');
const first: Row[] = [
  { kind: 'addRecordType', label: 'Plot', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }] },
  ...(members as unknown as Row[]),
  { kind: 'addLink', entity: order, target: at('entity.custom_plot'), label: 'Site', required: false },
  { kind: 'declareLinkLater', entity: order, links: [SITE], change: 'yes' }, template, slot, guard];
const run = (name: string, more: Row[]) => {
  const parsed = [...first, ...more].map((p) => { const r = parseCustomizationPatch(p); if (r.status !== 'parsed') throw new Error(JSON.stringify([p.kind, r]).slice(0, 500)); return r.patch; });
  const a = applyCustomizationPatches(base, parsed);
  if (a.status !== 'applied') return console.log(`# ${name}: REFUSED ${(a as unknown as Row).message}`);
  const c = compileDocuments(normalizeApplicationPackage(a.authored as never) as never) as Row | null;
  console.log(`# ${name}: ${String(c?.message ?? 'ACCEPTED')}`);
};
const asking = (asks: string[], mustFill?: string[]) => ({ kind: 'extendLifecycle', entity: order, states: [], transitions: [], asking: [{ action: 'Accept', asks, ...(mustFill && { mustFill }) }] });
test('signed', () => {
  run('nothing', []);
  run('a field', [asking([at('field.custom_order_form_name')])]);
  run('a must link', [asking([SITE], [SITE])]);
  run('a link', [asking([SITE])]);
});
