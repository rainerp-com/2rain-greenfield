/**
 * CHANGE-MUST: what the mark "older records may lack it" says to whom, without
 * a database, on record types that no code names.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { bindCompanyBudget } from '../../packages/canonical-model/src/company-budget.js';
import { bindAggregateWindow } from '../../packages/canonical-model/src/filtered-aggregates.js';
import {
  askedOfNobody,
  declaresOlderMayLack,
  answerOlder,
  carryOlder,
  mustBeGiven,
  olderMayLackProblem,
} from '../../packages/canonical-model/src/older-may-lack.js';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';
import { sameButForAsking } from '../../packages/compiler/src/storage.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { mustsThatCome } from '../../packages/postgres-provider/src/musts-swap.js';
import { projectionPayload } from '../compiler/helpers.js';
import { authoredWith } from '../helpers/change-history-fixture.js';
import { budgetType, isBudget } from '../helpers/company-budget-fixture.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import * as outside from '../helpers/outside-form-design.js';

type Json = Record<string, unknown>;
const NS = 'northstar.app:';
const TINT = `${NS}field.custom_zorble_tint`;
const SHELF = `${NS}relation.custom_zorble_shelf`;
const design = (tint: Json, shelf: Json): Json => {
  const applied = applyCustomizationPatches(
    firstPartyAuthored,
    [
      {
        kind: 'addRecordType',
        label: 'Shelf',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addRecordType',
        label: 'Zorble',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Tint', type: 'text', ...tint },
        ],
      },
      {
        kind: 'addLink',
        entity: `${NS}entity.custom_zorble`,
        label: 'Shelf',
        target: `${NS}entity.custom_shelf`,
        ...shelf,
      },
    ].map((one) => CustomizationPatchSchema.parse(one)),
  );
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return applied.authored as Json;
};
const one = (of: Json, table: string, key: string, id: string): Json =>
  (of[table] as Json[]).find((row) => row[key] === id)!;
const MARKED = { required: true, olderRecords: 'newOnly' };
const compiled = (authored: Json) => {
  const { application } = parseCompiledApplication(
    rentalApplication(
      authored as never,
      customPermissionBindings(authored as never),
    ),
  );
  const storage = projectionPayload<StorageTargetPayloadV1>(
    application.compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  const { operations } = projectionPayload<{
    operations: {
      operationId: string;
      inputContract: {
        fields: { fieldId: string; required: boolean }[];
        relationInputs: { relationId: string; required: boolean }[];
      };
    }[];
  }>(application.compiled, PROJECTION_FAMILY_IDS.operationCatalog);
  const contract = (verb: string) =>
    operations.find(
      ({ operationId }) =>
        operationId === `${NS}operation.custom_zorble_${verb}`,
    )!.inputContract;
  return {
    contract,
    storage,
    entity: storage.entities.find(
      ({ entityId }) => entityId === `${NS}entity.custom_zorble`,
    )!,
  };
};

test('the mark stands on a box and a link that may be empty', () => {
  const authored = design(MARKED, MARKED);
  const tint = one(authored, 'fields', 'fieldId', TINT);
  const shelf = one(authored, 'relations', 'relationId', SHELF);
  assert.deepEqual(
    [tint.presence, tint.olderMayLack, shelf.required, shelf.olderMayLack],
    ['optional', 'newOnly', false, 'newOnly'],
  );
  assert.ok(mustBeGiven(tint) && mustBeGiven(shelf));
  assert.ok(declaresOlderMayLack(authored));
  assert.equal(declaresOlderMayLack(design({}, {})), false);
  assert.equal(olderMayLackProblem(authored), null);
  assert.match(
    olderMayLackProblem({ fields: [{ ...tint, presence: 'required' }] })!
      .message,
    /may be empty/u,
  );
  // It is said only of a must.
  assert.equal(
    CustomizationPatchSchema.safeParse({
      kind: 'addField',
      entity: `${NS}entity.custom_zorble`,
      field: { label: 'Note', type: 'text', olderRecords: 'newOnly' },
    }).success,
    false,
  );
  askedOfNobody(tint);
  assert.equal(mustBeGiven(tint), false);
});

test('a new record is asked by its contract and by the database side, an edit is not', () => {
  const { contract, entity, storage } = compiled(design(MARKED, MARKED));
  const asked = (verb: string) =>
    contract(verb).fields.find(({ fieldId }) => fieldId === TINT)!.required;
  assert.deepEqual([asked('create'), asked('update')], [true, false]);
  assert.equal(contract('create').relationInputs[0]!.required, true);
  assert.deepEqual(
    entity.asksNew?.map(({ id }) => id),
    [TINT, SHELF],
  );
  const column = entity.columns.find(
    ({ canonicalFieldId }) => canonicalFieldId === TINT,
  )!;
  assert.equal(column.nullable, true);
  assert.equal(
    storage.relations.find(({ relationId }) => relationId === SHELF)!
      .relationColumn.nullable,
    true,
  );
  // A type without the mark says nothing new, down to the byte.
  const plain = compiled(design({}, {})).entity;
  assert.equal(Object.hasOwn(plain, 'asksNew'), false);
  const { asksNew: _asks, ...rest } = entity;
  void _asks;
  assert.deepEqual(rest, plain);
});

test('two claims on one column differ in asking alone, or not', () => {
  const free = compiled(design({}, {})).entity.columns.find(
    ({ canonicalFieldId }) => canonicalFieldId === TINT,
  )!;
  const must = {
    ...free,
    defaultSemantics: 'none' as const,
    fieldContract: { ...free.fieldContract, required: true },
    requiredAfterTightening: true,
    shapeFingerprint: 'another',
  };
  assert.equal(sameButForAsking(free, must), true);
  assert.equal(sameButForAsking(must, free), true);
  // Another shape is never let through by it.
  assert.equal(
    sameButForAsking(free, { ...free, shapeFingerprint: 'another' }),
    false,
  );
  assert.equal(
    sameButForAsking(free, { ...must, postgresqlType: 'integer' as never }),
    false,
  );
  assert.equal(
    sameButForAsking(
      { ...free, nullable: false },
      { ...must, nullable: false },
    ),
    false,
  );
});

test('what comes back as a must keeps its answer, and what is new is counted', () => {
  const [free, must] = [
    design({}, {}),
    design({ required: true }, { required: true }),
  ];
  assert.deepEqual(
    mustsThatCome(free as never, must as never).map(
      ({ fieldId, relationId }) => fieldId ?? relationId,
    ),
    [TINT, SHELF],
  );
  assert.deepEqual(mustsThatCome(must as never, must as never), []);
  const back = structuredClone(must);
  answerOlder(back, 'whenEdited', new Set([TINT, SHELF]));
  assert.equal(one(back, 'fields', 'fieldId', TINT).olderMayLack, 'whenEdited');
  assert.deepEqual(mustsThatCome(free as never, back as never), []);
  // Made again as a plain must, it keeps what was said; free again, it is free.
  const again = structuredClone(must);
  carryOlder(again, back);
  assert.deepEqual(again, back);
  const own = design(MARKED, MARKED);
  carryOlder(own, back);
  assert.equal(one(own, 'fields', 'fieldId', TINT).olderMayLack, 'newOnly');
  const let_ = structuredClone(free);
  carryOlder(let_, back);
  assert.deepEqual(let_, free);
  // Said of every record: a full must, which the go-live counts.
  answerOlder(back, 'every', new Set([TINT, SHELF]));
  assert.deepEqual(back, must);
});

test('a figure that needs a value in every record refuses a marked box, in words', () => {
  const day = {
    fieldId: 'made:field.day',
    fieldType: { kind: 'dateFieldType' },
    presence: 'required',
  };
  const window = {
    fieldId: day.fieldId,
    from: { fieldId: 'made:field.first', inclusive: true },
  };
  const bound = (field: object) =>
    bindAggregateWindow(
      window as never,
      new Map([[day.fieldId, field as never]]),
      new Map([
        ['made:field.first', { ...day, fieldId: 'made:field.first' } as never],
      ]),
      new Set(),
    );
  assert.equal(bound(day).status, 'bound');
  const refused = bound({
    ...day,
    presence: 'optional',
    olderMayLack: 'newOnly',
  });
  assert.ok(refused.status === 'refused');
  assert.match(refused.message, /reads a required date/u);
});

test('a budget over a marked amount does not take its rows for whole', () => {
  const rowsWhole = (amount: Json) => {
    const type = budgetType();
    (type.fields as Json[])[2] = { ...(type.fields as Json[])[2], ...amount };
    const authored = authoredWith([type, isBudget]);
    return bindCompanyBudget(authored)?.rowsWhole;
  };
  assert.equal(rowsWhole({}), true);
  assert.equal(rowsWhole({ olderRecords: 'newOnly' }), false);
});

test('a form for people outside has to ask what a new record is asked', () => {
  const plonk = {
    kind: 'declareOutsideForm',
    entity: outside.entity('plonk'),
    title: 'Say hello',
    intro: 'Say who you are.',
    fields: [outside.field('plonk_name'), outside.field('plonk_phone')],
    must: [outside.field('plonk_name')],
    days: '90',
    after: 'We have it.',
  };
  const wish = {
    kind: 'addField',
    entity: outside.entity('plonk'),
    field: { label: 'Wish', type: 'text', ...MARKED },
  };
  assert.equal(outside.companyWith(plonk).said, null);
  assert.match(
    outside.companyWith(wish, plonk).said ?? 'it was accepted',
    /needs “Wish”, and the form does not ask it/u,
  );
});
