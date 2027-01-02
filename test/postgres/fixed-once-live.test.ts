// postgres-suite: postgres-870 (estimate 140 s)
/**
 * REAL-FAULTS-1: a box that is fixed once a record is made goes live, whatever
 * kind of box it is, also where a check at the save reads it. The trial of a
 * new design tried to change it, was refused, and nothing went live.
 *
 * The parcels are made up (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { formulaValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { COMPANY } from '../agent/agent-world.js';
import { targetsOf } from '../helpers/formula-world.js';
import { ent, fld, op } from '../helpers/structure-fixture.js';
import {
  prepareStructureWorld,
  refusalOf,
} from '../helpers/structure-world.js';

const PARCEL = ent('parcel');
const box = (local: string) => fld(`parcel_${local}`);
const option = (local: string) =>
  `northstar.app:option.custom_parcel_kind_${local}`;
const V = { schemaVersion: 'v6' } as const;
const own = (local: string) => ({
  ...V,
  kind: 'field',
  fieldId: box(local),
  select: 'value',
});
const compare = (local: string, operator: string, scalar: object) => ({
  ...V,
  kind: 'comparison',
  operator,
  left: own(local),
  right: { ...V, kind: 'literal', scalar },
});
const isKind = (operator: string, local: string) =>
  compare('kind', operator, { kind: 'text', value: option(local) });
const check = (name: string, message: string, predicate: object) => ({
  kind: 'addValidation',
  rule: {
    ...V,
    kind: 'validationRule',
    ruleId: `northstar.app:rule.custom_parcel_${name}`,
    targetId: PARCEL,
    boundOperationIds: ['create', 'update'].map((does) => op(`parcel_${does}`)),
    trigger: { ...V, kind: 'afterDefaultsOrChangedFields' },
    absence: { ...V, kind: 'validationThreeValued' },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message,
    fieldAnchors: [box('kind')],
    predicate,
  },
  whenThen: true,
});
const FIELDS = [
  { label: 'Name', type: 'text', required: true },
  { label: 'Price', type: 'decimal', scale: 2, required: true },
  { label: 'Code', type: 'text' },
  { label: 'Fragile', type: 'yesNo' },
  { label: 'Pieces', type: 'number' },
  { label: 'Weight', type: 'decimal', scale: 2 },
  { label: 'Sent on', type: 'date' },
  { label: 'Worth', type: 'money', currency: { kind: 'fixed', code: 'CAD' } },
  {
    label: 'Kind',
    type: 'choice',
    required: true,
    options: ['Sold', 'Gift', 'Returned'],
  },
];
const parcel = {
  kind: 'addRecordType',
  label: 'Parcel',
  companyOwnership: 'entityOwned',
  fields: FIELDS,
};
const FIXED = [
  'code',
  'fragile',
  'pieces',
  'weight',
  'sent_on',
  'worth',
  'kind',
];

test('a box that is fixed once goes live, whatever kind it is', async (t) => {
  await withEphemeralPostgres(
    'fixed-once-live',
    async ({ connection, pool }) => {
      const w = await prepareStructureWorld(
        connection,
        pool,
        'fixed-once-live',
      );
      try {
        await w.ship(parcel);
        await t.test('every kind of box in one change', () =>
          w.ship({
            kind: 'changeSet',
            patches: FIXED.map((local) => ({
              kind: 'addDerivedValue',
              schemaVersion: 'v6',
              entity: PARCEL,
              value: { kind: 'createOnly', fieldId: box(local) },
            })),
          }),
        );
        await t.test('a check that reads it and another box', async () => {
          await w.ship(
            check('gift', 'A gift costs nothing.', {
              ...V,
              kind: 'any',
              terms: [
                isKind('notEqual', 'gift'),
                compare('price', 'lessThan', {
                  kind: 'decimal',
                  value: '1',
                  precision: 38,
                  scale: 2,
                  currency: null,
                  unit: null,
                }),
              ],
            }),
          );
          const make = (kind: string, price: string, recordId = randomUUID()) =>
            w.invoke('custom_parcel_create', {
              recordId,
              legalEntityId: COMPANY,
              values: {
                [box('name')]: 'A parcel',
                [box('kind')]: option(kind),
                [box('price')]: price,
              },
              relations: {},
            });
          const edit = (recordId: string, patch: object) =>
            w.invoke('custom_parcel_update', {
              recordId,
              expectedRevision: 1,
              patch,
            });
          assert.match(await refusalOf(make('gift', '5')), /costs nothing/u);
          const [gift, sold] = [randomUUID(), randomUUID()];
          w.succeeded(await make('gift', '0', gift));
          w.succeeded(await make('sold', '5', sold));
          assert.match(
            await refusalOf(edit(gift, { [box('price')]: '5' })),
            /costs nothing/u,
          );
          assert.match(
            await refusalOf(edit(gift, { [box('kind')]: option('sold') })),
            /MODULE_FIELD_UNSUPPORTED/u,
            'the check allowed a change to the fixed choice',
          );
          w.succeeded(await edit(sold, { [box('price')]: '7' }));
        });
        await t.test(
          'and a formula that no edit can pass, for one box is fixed',
          async () => {
            const applied = applyCustomizationPatches(
              JSON.parse(
                readFileSync('apps/web/release/app.authored.json', 'utf8'),
              ) as Record<string, unknown>,
              [CustomizationPatchSchema.parse(parcel)],
            );
            assert.ok(applied.status === 'applied', JSON.stringify(applied));
            const target = targetsOf(applied.authored as never)!.find(
              ({ entityId }) => entityId === PARCEL,
            )!;
            await w.ship(
              formulaValidationDraft(target, {
                formula: '[Price] = [Weight] * 2',
                message: 'A parcel costs 2.00 a kilogram.',
              }),
            );
          },
        );
        await t.test('and one that reads nothing else', async () => {
          await w.ship(
            check(
              'returned',
              'What came back is written down elsewhere.',
              isKind('notEqual', 'returned'),
            ),
          );
        });
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
