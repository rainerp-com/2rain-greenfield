import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  aloneActs,
  askableActs,
} from '../../packages/canonical-model/src/app-alone.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';

const NS = 'northstar.app:';
type Row = Record<string, unknown>;
const shipped = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const designOf = (...changes: readonly object[]) => {
  const made = applyCustomizationPatches(
    shipped,
    changes.map((change) => CustomizationPatchSchema.parse(change)),
  );
  assert.ok(made.status === 'applied', JSON.stringify(made));
  return normalizeApplicationPackage(made.authored as never) as unknown as Row;
};
const type = (label: string, more: object = {}) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Name', type: 'text', required: true },
    { label: 'Telephone', type: 'text' },
    { label: 'Weight', type: 'decimal', scale: 2 },
  ],
  ...more,
});
const ZIBBET = `${NS}entity.custom_zibbet`;
const stages = {
  kind: 'declareLifecycle',
  entity: ZIBBET,
  initial: 'Open',
  states: [{ label: 'Open' }, { label: 'Done' }],
  transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
};
const act = (design: unknown, name: string) =>
  aloneActs(design).get(`${NS}operation.custom_zibbet_${name}`);
const names = (ids: readonly string[] | undefined) =>
  ids?.map((id) => id.split('_').at(-1));
const with_ = (design: Row, more: Row): Row => ({ ...design, ...more });
const workflow = (trigger: Row, does: readonly string[]) => ({
  workflows: [
    {
      workflowId: 'made',
      trigger: { recordTypeId: ZIBBET, ...trigger },
      grants: { operations: does, queries: [] },
    },
  ],
});

// DOOR-2: what an app may do by itself, on types that no code names.
test('of a type with stages an app makes drafts, and changes a draft but for its amounts', () => {
  const design = designOf(type('Zibbet'), stages);
  const makes = act(design, 'create')!;
  assert.deepEqual(names(makes.fields), ['name', 'telephone', 'weight']);
  assert.ok(makes.while?.stateId.endsWith('zibbet_open'), makes.while?.stateId);
  const changes = act(design, 'update')!;
  assert.deepEqual(names(changes.fields), ['name', 'telephone']);
  assert.deepEqual(changes.while, makes.while);
  for (const id of aloneActs(design).keys())
    assert.match(id, /_(?:create|update)$/u, 'no move, no archive');
});

test('of a type without stages only a field that nothing reads is left', () => {
  const design = designOf(type('Zibbet'));
  assert.deepEqual(names(act(design, 'update')!.fields), ['name', 'telephone']);
  assert.equal(act(design, 'update')!.while, undefined);
  // A value that starts from it: then what it says counts at once.
  const read = with_(design, {
    resolvedValues: [
      { sourceFieldId: `${NS}field.custom_zibbet_telephone`, kind: 'start' },
    ],
  });
  assert.deepEqual(names(act(read, 'update')!.fields), ['name']);
  assert.deepEqual(names(act(read, 'create')!.fields), ['name']);
  // One it must fill in is not harmless: then it makes none.
  const must = with_(design, {
    formulaRules: [{ of: `${NS}field.custom_zibbet_name` }],
  });
  assert.equal(act(must, 'create'), undefined);
});

test('a part of the design that nobody has ruled on closes it', () => {
  const design = designOf(type('Zibbet'), stages);
  for (const section of ['recordFollowers', 'stepDeadlines', 'madeUpLater'])
    assert.equal(
      act(with_(design, { [section]: [{ entityId: ZIBBET }] }), 'create'),
      undefined,
      section,
    );
  const operations = (design.operations as Row[]).map((one) =>
    String(one.operationId).endsWith('custom_zibbet_update')
      ? { ...one, changeApproval: { kind: 'changeApproval' } }
      : one,
  );
  assert.equal(act(with_(design, { operations }), 'update'), undefined);
});

test('what a record sets off counts as done by the app', () => {
  const design = designOf(type('Zibbet'), stages);
  const made = { kind: 'recordCreated' };
  const asks = with_(design, workflow(made, []));
  assert.deepEqual(act(asks, 'create')!.setsOff, ['made']);
  assert.equal(act(asks, 'update')!.setsOff, undefined);
  const finish = (design.operations as Row[])
    .map(({ operationId }) => String(operationId))
    .find((id) => /zibbet.*finish/u.test(id))!;
  const moves = with_(design, workflow(made, [finish]));
  assert.equal(act(moves, 'create'), undefined, 'it moved it without a yes');
  assert.ok(act(moves, 'update'));
  const changed = with_(
    design,
    workflow({ kind: 'conditionOnRecord' }, [finish]),
  );
  assert.equal(act(changed, 'update'), undefined);
  // One that does no more than an app may do itself.
  const update = `${NS}operation.custom_zibbet_update`;
  assert.ok(act(with_(design, workflow(made, [update])), 'create'));
});

test('a type that all companies share is never changed from outside', () => {
  const design = designOf(type('Zibbet', { companyOwnership: 'tenantShared' }));
  assert.equal(act(design, 'create'), undefined);
  assert.equal(act(design, 'update'), undefined);
});

test('an app asks for what one yes does whole, of lists of one company', () => {
  const asks = askableActs(
    normalizeApplicationPackage(structuredClone(shipped) as never),
  );
  const may = (name: string) => asks.has(`${NS}permission.${name}`);
  for (const yes of ['sales_order_create', 'purchase_order_release'])
    assert.ok(may(yes), yes);
  // Shared by all companies; a posting; an archive; closing a month.
  for (const no of [
    'item_update',
    'party_create',
    'customer_invoice_post',
    'sales_order_archive',
    'advance_period_lock',
    'reopen_period',
  ])
    assert.ok(!may(no), no);
});

test('of the application as we ship it: drafts, and nothing that counts at once', () => {
  const found = aloneActs(
    normalizeApplicationPackage(structuredClone(shipped) as never),
  );
  assert.deepEqual([...found.keys()].map((id) => id.split('.').at(-1)).sort(), [
    'bookkeeping_draft_create',
    'bookkeeping_draft_line_create',
    'purchase_order_create',
    'purchase_order_line_create',
    'purchase_order_update',
    'sales_order_create',
    'sales_order_line_create',
    'sales_order_line_update',
    'sales_order_update',
  ]);
  for (const one of found.values()) {
    assert.ok(one.while ?? one.parents, one.operationId);
    for (const field of one.fields)
      assert.doesNotMatch(
        field,
        /actor|price_source|price_basis/u,
        'the platform writes it',
      );
  }
});
