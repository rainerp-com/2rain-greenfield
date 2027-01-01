/** READ-CHANGE-1-S1: the musts of the design read, each in a case of my own.
 * Those named MUST are red on 23f2d0a75b. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { company } from '../../test/helpers/live-company.js';
import { smallDesign } from '../../test/helpers/small-design.js';
import { alone } from '../../test/helpers/live-table.js';
import { changeKindBase, changeKindCases } from '../../test/helpers/change-kind-cases.js';
import { firstPartyAuthored } from '../../test/helpers/customization-fixture.js';
import { parseCustomizationPatch } from '../../packages/customization/src/index.js';
import { holdsOnLive } from '../../packages/customization/src/live-change.js';
type Json = Record<string, any>;
const Z = 'northstar.app:entity.custom_zorble';
const type = (label: string, fields: Json[] = []) => ({ kind: 'addRecordType', label, companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, ...fields] });
const life = { kind: 'declareLifecycle', entity: Z, initial: 'Open', states: [{ label: 'Open' }, { label: 'Closed' }], transitions: [{ label: 'Close', from: 'Open', to: 'Closed' }] };
const late = (days: string) => ({ kind: 'declareFarDates', entity: Z, days });
const live = (of: string, more: Json = {}) => ({ kind: 'declareLiveChange', of, ...more });
const world = () => { const c = company(smallDesign()); c.ship(type('Zorble', [{ label: 'Day', type: 'date' }])); c.ship(life); return c; };
const days = (c: ReturnType<typeof company>) => /"days":"?(\d+)/u.exec(JSON.stringify((c.design() as Json).farDates ?? (c.design() as Json)))?.[1];
const byteSame = (c: ReturnType<typeof company>) => assert.ok(Buffer.from(c.upgraded()).equals(Buffer.from(c.stored())), 'our next version differs');
const example = (kind: string) => { const one = (changeKindCases as Json)[kind]; return alone(kind, { source: one.source ?? changeKindBase, prefix: one.prefix ?? [], change: one.change }); };

test('1, 2: four endings deep, and three numbers one over the other', () => {
  const c = world();
  const [a, b, d] = [c.ship(late('31')), c.ship(late('41')), c.ship(late('51'))];
  assert.equal(c.ends(b), 'live'); const e1 = c.chain.at(-1)!.id; assert.equal(days(c), '51');
  assert.equal(c.ends(d), 'live'); assert.equal(days(c), '31'); byteSame(c);
  assert.equal(c.ends(e1), 'live'); const e2 = c.chain.at(-1)!.id; assert.equal(days(c), '41'); byteSame(c);
  assert.equal(c.ends(e2), 'live'); const e3 = c.chain.at(-1)!.id; assert.equal(days(c), '31'); byteSame(c);
  assert.equal(c.ends(e3), 'live'); assert.equal(days(c), '41'); byteSame(c);
  assert.equal(c.ends(a), 'live'); assert.equal(days(c), '41');
  assert.equal(c.ends(b), 'live'); assert.equal(days(c), undefined); byteSame(c);
});
test('3: a set of three, one part in another form first, then all of it, and back', () => {
  const c = world();
  const set = c.ship({ kind: 'changeSet', patches: ['Shade', 'Tag', 'Batch'].map((label) => ({ kind: 'addField', entity: Z, field: { label, type: 'text' } })) });
  assert.equal(c.ends(set, { member: 1, instead: { kind: 'addField', entity: Z, field: { label: 'Mark', type: 'text' } } }), 'live');
  const seen = () => c.rows('fields').filter((f: Json) => f.entity.targetId === Z && f.lifecycle !== 'retired' && !/derived_state/u.test(f.fieldId)).map((f: Json) => f.label).join();
  assert.equal(seen(), 'Name,Day,Shade,Mark,Batch');
  assert.equal(c.ends(set), 'live'); assert.equal(seen(), 'Name,Day'); byteSame(c);
  assert.equal(c.ends(c.chain.at(-1)!.id), 'live'); assert.equal(seen(), 'Name,Day,Shade,Mark,Batch'); byteSame(c);
});
test('4: no difference and nothing left behind is taken in a set', () => {
  const of = '00000000-0000-4000-8000-000000000001';
  for (const extra of [{ difference: { packed: 'AAAA' } }, { leaves: [{ member: 0, change: {} }] }, {}])
    assert.equal(parseCustomizationPatch({ kind: 'changeSet', patches: [late('3'), live(of, extra)] }).status, 'unsupported');
});
test('5: a stage with two ways on keeps both, twice over', () => {
  const c = world();
  const s = c.ship({ kind: 'extendLifecycle', entity: Z, states: [{ label: 'Paused' }], transitions: [{ label: 'Pause', from: 'Open', to: 'Paused' }, { label: 'Go on', from: 'Paused', to: 'Open' }, { label: 'Give up', from: 'Paused', to: 'Closed' }] });
  const ways = () => (c.rows('stateMachines').find((m: Json) => m.entity.targetId === Z) as Json).transitions.map((x: Json) => x.label).sort().join();
  for (let i = 0; i < 2; i++) { assert.equal(c.ends(s), 'live'); assert.equal(ways(), 'Close,Give up,Go on'); byteSame(c); assert.equal(c.ends(c.chain.at(-1)!.id), 'live'); assert.equal(ways(), 'Close,Give up,Go on,Pause'); byteSame(c); }
});
test('6, 7: a number field stays in use; a credit holds money; what made nothing is not said to have ended', () => {
  const c = world();
  const n = c.ship({ kind: 'declareNumbering', entity: Z, label: 'Ticket', prefix: 'Q', start: '0007' });
  assert.equal(c.ends(n), 'live');
  const f = c.rows('fields').find((x: Json) => x.label === 'Ticket') as Json;
  assert.ok(f.lifecycle !== 'retired' && !f.numbering); byteSame(c);
  assert.ok(holdsOnLive({ kind: 'declareTimeCorrections', entity: Z, credit: Z } as never));
  const o = world(); const x = o.ship(late('31')); o.ship(late('41'));
  assert.equal(o.ends(x), 'live');
  assert.match(o.ends(x), /not in your live design/u);
});
test('MUST 3: after a number series ended, a change that a later one wrote over can still end', () => {
  const c = world();
  assert.equal(c.ends(c.ship({ kind: 'declareNumbering', entity: Z, label: 'Ticket', prefix: 'Q', start: '0007' })), 'live');
  const x = c.ship(late('31')); c.ship(late('41'));
  assert.equal(c.ends(x), 'live'); byteSame(c);
});
test('10, 11: a must that comes back is asked for; a link that comes back as a must is refused', () => {
  const c = world();
  const q = c.ship(type('Quint', [{ label: 'Size', type: 'number', required: true }]));
  const Q = 'northstar.app:entity.custom_quint';
  assert.equal(c.ends(q, { instead: type('Quint', [{ label: 'Size', type: 'number' }]) }), 'live');
  const free = c.chain.at(-1)!.id;
  const must = () => (c.rows('fields').find((x: Json) => x.label === 'Size' && x.entity.targetId === Q) as Json).presence;
  assert.equal(must(), 'optional');
  assert.match(c.ends(free), /Say what is asked of them/u);
  assert.equal(c.ends(free, { old: 'whenEdited' }), 'live');
  assert.equal(must(), 'required'); byteSame(c);
});
test('MUST 1: a calculation of the company that fills in a value is not ended as if it held nothing', () => {
  const block = { logicBlockId: 'zorble-amount', label: 'Amount', description: 'x', inputs: [], outputs: [{ key: 'amount', label: 'Amount', type: 'integer' }], body: 'return { amount: 1 };', examples: [],
    uses: [{ entityId: Z, inputs: [], sets: [{ port: 'amount', fieldId: 'northstar.app:field.custom_zorble_amount', when: 'always' }], guards: [] }] };
  assert.ok(holdsOnLive({ kind: 'saveLogicBlock', block } as never), 'what it filled in stays as it was, and is booked so');
});
for (const kind of ['declareLinkLater', 'declareDocumentEmail'])
  test(`MUST 2: the right that ${kind} gives does not come back by an ending`, () => {
    const { source, prefix, change } = example(kind);
    const c = company(source as never); for (const p of prefix) c.ship(p);
    const id = c.ship(change);
    assert.equal(c.ends(id), 'live');
    assert.match(c.ends(c.chain.at(-1)!.id), /is not open yet/u);
  });
test('MUST 2: a kind of files that customers see does not come back either', () => {
  const E = 'northstar.app:entity.item', F = 'northstar.app:field.custom_item_photos';
  const c = company(firstPartyAuthored as never);
  c.ship({ kind: 'addDocumentField', schemaVersion: 'northstar.document-field/v1', entityId: E, fieldId: F, label: 'Evidence', type: 'files', maxCount: 1, required: false, allowedCategoryIds: [] });
  const id = c.ship({ kind: 'addUploadCategory', schemaVersion: 'northstar.document-category/v1', entityId: E, fieldId: F, categoryId: 'northstar.app:category.custom_item_evidence', label: 'Evidence', contentTypes: ['image/png'], maxBytes: 1024, maxCount: 1, required: false, retentionClass: 'northstar.documents:retention.manual', visibility: 'customer', documentExpiryDate: null });
  assert.equal(c.ends(id), 'live');
  const said = c.ends(c.chain.at(-1)!.id);
  assert.match(said, /is not open yet/u);
});
