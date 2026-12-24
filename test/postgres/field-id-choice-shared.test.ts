// postgres-suite: postgres-135 (estimate 49 s)
// FIELD-ID-CHOICE-1 (storage harness; the rule over the real catalog).
// 1. One company's abandoned label on a shared record type does not refuse
//    another company's. Company B proposes "Amount" as text on the shared
//    record type twice (the second time already numbered) and both changes
//    are abandoned; company A then proposes "Amount" as a decimal. The one
//    authoring rule, reading PostgreSQL's catalog on the runtime login, gives
//    A the next identity nothing physical holds, A's change goes live, and
//    A's column holds an exact decimal. B's columns are untouched.
// 2. A record type prepared with Plate as text and abandoned is sent again
//    with Plate as a decimal: the rule gives it vehicle_2, it goes live and
//    holds a value; the abandoned table is untouched.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  addedFieldId,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  PROJECTION_FAMILY_IDS,
  physicalNameFor,
  type CompileSuccess,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';
import { chooseLabelKeysFromCatalog } from '../../packages/postgres-provider/src/label-key-choice.js';
import {
  FIXTURE_IDS,
  ordinaryModuleV1,
} from '../fixtures/g2/module-conformance/definitions.js';
import {
  type FieldType,
  type Harness,
  columnType,
  decimalType,
  emptyModuleDefinition,
  expire,
  goLive,
  liveV1,
  masterTarget,
  prepare,
  projectionPayload,
  refusal,
  stage,
  textType,
  withFields,
  withHarness,
} from '../helpers/module-storage-retire-harness.js';

const ns = FIXTURE_IDS.namespace;
const notCompiled = () =>
  Promise.reject(new Error('a field never needs a compile under a number'));
const parent = FIXTURE_IDS.entityIds.parent;
type StorageEntity = StorageTargetPayloadV1['entities'][number];

/** v1 plus one optional field as `addField` names it: identity is the
 *  label's, or the key the authoring rule chose. */
function withAdded(identity: string, label: string, type: FieldType) {
  const definition = withFields(ordinaryModuleV1(), [
    { local: 'unused', label, type },
  ]) as { fields: Array<Record<string, unknown>> };
  definition.fields.at(-1)!.fieldId = addedFieldId(ns, parent, identity);
  return definition as unknown as Record<string, unknown>;
}

/** v1 plus several optional fields as `addField` names them. */
function withAddedAll(added: readonly [string, string, FieldType][]) {
  const definition = withFields(
    ordinaryModuleV1(),
    added.map(([identity, label, type]) => ({ local: identity, label, type })),
  ) as { fields: Array<Record<string, unknown>> };
  added.forEach(([identity], i) => {
    definition.fields.at(i - added.length)!.fieldId = addedFieldId(
      ns,
      parent,
      identity,
    );
  });
  return definition as unknown as Record<string, unknown>;
}

/** The fixture record type as Customize names a record type it adds: every
 *  ID's local part follows the record type's identity. */
function vehicle(identity: string, plate: FieldType): Record<string, unknown> {
  const definition = withFields(ordinaryModuleV1(), [
    { local: 'plate', label: 'Plate', type: plate },
  ]);
  return JSON.parse(
    JSON.stringify(definition).replaceAll('.master', `.${identity}`),
  ) as Record<string, unknown>;
}

function parsed(input: unknown): CustomizationPatch {
  const outcome = parseCustomizationPatch(input);
  assert.equal(outcome.status, 'parsed', JSON.stringify(outcome));
  return (outcome as { patch: CustomizationPatch }).patch;
}

function storageOf(compiled: CompileSuccess, entityId: string): StorageEntity {
  return projectionPayload<StorageTargetPayloadV1>(
    compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  ).entities.find((entity) => entity.entityId === entityId)!;
}

async function abandon(
  harness: Harness,
  live: Awaited<ReturnType<typeof liveV1>>,
  identity: string,
  type: FieldType,
) {
  const staged = await stage(
    harness,
    withAdded(identity, 'Amount', type),
    live.compiled,
  );
  await expire(harness, await prepare(harness, staged));
  return staged;
}

/** One row written as the application writes (module runtime login, only
 *  the release's columns), with 12.50 in `fieldId`; its value read back. */
async function holds(
  harness: Harness,
  entity: StorageEntity,
  fieldId: string,
): Promise<string | undefined> {
  const writer = await harness.moduleWriter.connect();
  const recordId = randomUUID();
  const target = entity.columns.find((c) => c.canonicalFieldId === fieldId)!;
  try {
    await writer.query('BEGIN');
    await writer.query(
      `SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true)`,
      [harness.context.tenantId, harness.context.environmentId],
    );
    const columns = entity.columns.filter(
      (candidate) => !candidate.nullable || candidate === target,
    );
    await writer.query(
      `INSERT INTO north_star_module."${entity.physicalTableName}"
         (tenant_id, environment_id, "${entity.recordIdentity.column}",
          ${columns.map((c) => `"${c.physicalName}"`).join(', ')})
       VALUES ($1, $2, $3, ${columns.map((_, i) => `$${i + 4}`).join(', ')})`,
      [
        harness.context.tenantId,
        harness.context.environmentId,
        recordId,
        ...columns.map((c) =>
          c === target ? '12.50' : `x-${randomUUID().slice(0, 8)}`,
        ),
      ],
    );
    const read = await writer.query<{ value: string }>(
      `SELECT "${target.physicalName}"::text AS value
         FROM north_star_module."${entity.physicalTableName}"
        WHERE "${entity.recordIdentity.column}" = $1`,
      [recordId],
    );
    await writer.query('COMMIT');
    return read.rows[0]?.value;
  } catch (error) {
    await writer.query('ROLLBACK');
    throw error;
  } finally {
    writer.release();
  }
}

test("one company's abandoned label on a shared record type does not refuse another company's", async () => {
  await withHarness('field-id-choice-shared', async (harness) => {
    const other = harness.otherCompany!;
    const liveA = await liveV1(harness);
    const liveB = await liveV1(other);

    // Company B: "Amount" as text, abandoned; then the numbered identity as
    // text too (an earlier owner's chosen key), abandoned.
    const textB = await abandon(other, liveB, 'amount', textType(30));
    await abandon(other, liveB, 'amount_2', textType(10));
    const table = masterTarget(textB).physicalTableName;
    const column = (identity: string) =>
      physicalNameFor('column', addedFieldId(ns, parent, identity));
    for (const identity of ['amount', 'amount_2'])
      assert.equal(
        await columnType(harness, table, column(identity)),
        'character varying',
      );

    // Company A drafts "Amount" as a decimal. As sent, its storage is taken.
    const asSent = await stage(
      harness,
      withAdded('amount', 'Amount', decimalType),
      liveA.compiled,
    );
    assert.match(
      await refusal(prepare(harness, asSent)),
      /^INERT_STORAGE_CONFLICT: /u,
      'without the rule the label is refused',
    );
    // The rule, on A's runtime login: the next identity nothing holds.
    const choose = () =>
      chooseLabelKeysFromCatalog(
        harness.runtime,
        parsed({
          kind: 'addField',
          entity: parent,
          field: { label: 'Amount', type: 'decimal', scale: 2 },
        }),
        { package: { namespace: ns } },
        { compiled: asSent.compiled },
        { compiled: liveA.compiled },
        notCompiled,
      );
    const chosen = await choose();
    assert.equal(chosen.status, 'keyed', JSON.stringify(chosen));
    const key = (chosen as { change: { key?: string } }).change.key;
    assert.equal(
      key,
      'amount_3',
      'a numbered identity whose column exists is never chosen',
    );
    // Deterministic: a second author, or a replay, reads the same catalog.
    assert.deepEqual(await choose(), chosen);

    // A's keyed change goes live and its column holds an exact decimal.
    const keyed = await stage(
      harness,
      withAdded(key!, 'Amount', decimalType),
      liveA.compiled,
    );
    await prepare(harness, keyed);
    await goLive(harness, keyed);
    assert.equal(
      await columnType(harness, table, column('amount_3')),
      'numeric',
    );
    assert.equal(
      await holds(harness, masterTarget(keyed), addedFieldId(ns, parent, key!)),
      '12.50',
    );
    // B's abandoned columns are untouched: never retyped, dropped or renamed.
    for (const identity of ['amount', 'amount_2'])
      assert.equal(
        await columnType(harness, table, column(identity)),
        'character varying',
      );
  });
});

test('a record type abandoned with another shape goes live again under a numbered identity', async () => {
  await withHarness('field-id-choice-record-type', async (harness) => {
    const empty = await stage(harness, emptyModuleDefinition(), null);
    await goLive(harness, empty);
    // "Vehicle" with Plate as text is prepared and abandoned.
    const abandoned = await stage(
      harness,
      vehicle('custom_vehicle', textType(20)),
      empty.compiled,
    );
    await expire(harness, await prepare(harness, abandoned));
    const table = storageOf(
      abandoned.compiled,
      `${ns}:entity.custom_vehicle`,
    ).physicalTableName;
    const plate = physicalNameFor('column', `${ns}:field.custom_vehicle_plate`);
    assert.equal(await columnType(harness, table, plate), 'character varying');

    // Sent again with Plate as a decimal: as sent, refused (today's rule).
    const asSent = await stage(
      harness,
      vehicle('custom_vehicle', decimalType),
      empty.compiled,
    );
    assert.match(
      await refusal(prepare(harness, asSent)),
      /^INERT_STORAGE_CONFLICT: /u,
    );
    const addVehicle = (plateType: object) =>
      parsed({
        kind: 'addRecordType',
        label: 'Vehicle',
        fields: [
          { label: 'Name', type: 'text' },
          { label: 'Plate', ...plateType },
        ],
      });
    let compiles = 0;
    const choose = async (asStaged: CompileSuccess, plate: FieldType) =>
      chooseLabelKeysFromCatalog(
        harness.runtime,
        addVehicle(
          plate === decimalType
            ? { type: 'decimal', scale: 2 }
            : { type: 'text' },
        ),
        { package: { namespace: ns } },
        { compiled: asStaged },
        { compiled: empty.compiled },
        async (keyed) => {
          compiles += 1;
          const key = (keyed as { key: string }).key;
          return {
            compiled: (
              await stage(
                harness,
                vehicle(`custom_${key}`, plate),
                empty.compiled,
              )
            ).compiled,
          };
        },
      );
    // Review F1: the same shape against the real catalog (Name and Plate
    // are text: varchar(n) compiled, character varying(n) in the catalog)
    // keeps its identity.
    const sameShape = await stage(
      harness,
      vehicle('custom_vehicle', textType(20)),
      empty.compiled,
    );
    assert.deepEqual(
      await choose(sameShape.compiled, textType(20)),
      { status: 'unchanged' },
      'a record type of the same shape keeps its identity',
    );
    const chosen = await choose(asSent.compiled, decimalType);
    assert.equal(chosen.status, 'keyed', JSON.stringify(chosen));
    assert.equal(
      (chosen as { change: { key?: string } }).change.key,
      'vehicle_2',
    );
    assert.equal(compiles, 0, 'no numbered table exists: nothing compiled');

    // Review F2: vehicle_2 is prepared and abandoned too; sent again, its
    // table (same shape, compiled under that number) is taken, not skipped.
    const numberedAbandoned = await stage(
      harness,
      vehicle('custom_vehicle_2', decimalType),
      empty.compiled,
    );
    await expire(harness, await prepare(harness, numberedAbandoned));
    const again = await choose(asSent.compiled, decimalType);
    assert.equal(
      (again as { change: { key?: string } }).change.key,
      'vehicle_2',
      'a numbered table of the same shape is taken: a lapse uses up no number',
    );
    assert.equal(compiles, 1, 'one compile under the number, to compare');

    // The numbered record type goes live and holds an exact decimal.
    const keyed = await stage(
      harness,
      vehicle('custom_vehicle_2', decimalType),
      empty.compiled,
    );
    await prepare(harness, keyed);
    await goLive(harness, keyed);
    assert.equal(
      await holds(
        harness,
        storageOf(keyed.compiled, `${ns}:entity.custom_vehicle_2`),
        `${ns}:field.custom_vehicle_2_plate`,
      ),
      '12.50',
    );
    // The abandoned table is untouched: never retyped, dropped or renamed.
    assert.equal(await columnType(harness, table, plate), 'character varying');
  });
});

test('a second company adding a field of the same shape shares its identity, unnumbered or numbered', async () => {
  await withHarness('field-id-choice-same-shape', async (harness) => {
    const other = harness.otherCompany!;
    const liveA = await liveV1(harness);
    const liveB = await liveV1(other);
    const choose = (label: string, type: object, staged: CompileSuccess) =>
      chooseLabelKeysFromCatalog(
        harness.runtime,
        parsed({ kind: 'addField', entity: parent, field: { label, ...type } }),
        { package: { namespace: ns } },
        { compiled: staged },
        { compiled: liveA.compiled },
        notCompiled,
      );

    // Review F2: B's "Amount" as text is abandoned and B's amount_2
    // (decimal) is live; A's decimal "Amount" shares amount_2.
    const amountB = await abandon(other, liveB, 'amount', textType(30));
    const numberedB = await stage(
      other,
      withAdded('amount_2', 'Amount', decimalType),
      liveB.compiled,
    );
    await prepare(other, numberedB);
    await goLive(other, numberedB);
    const asSent = await stage(
      harness,
      withAdded('amount', 'Amount', decimalType),
      liveA.compiled,
    );
    const chosen = await choose(
      'Amount',
      { type: 'decimal', scale: 2 },
      asSent.compiled,
    );
    assert.equal(chosen.status, 'keyed', JSON.stringify(chosen));
    assert.equal(
      (chosen as { change: { key?: string } }).change.key,
      'amount_2',
      'a numbered column of the same type is shared with the other company',
    );
    const keyed = await stage(
      harness,
      withAdded('amount_2', 'Amount', decimalType),
      liveA.compiled,
    );
    await prepare(harness, keyed);
    await goLive(harness, keyed);
    assert.equal(
      await holds(
        harness,
        masterTarget(keyed),
        addedFieldId(ns, parent, 'amount_2'),
      ),
      '12.50',
    );
    const table = masterTarget(amountB).physicalTableName;
    assert.equal(
      await columnType(
        harness,
        table,
        physicalNameFor('column', addedFieldId(ns, parent, 'amount_3')),
      ),
      undefined,
      'no third column',
    );

    // Review F1: B has "Notes" (text) live; A adds "Notes" (text): the
    // compiled varchar(240) and the catalog's character varying(240) are one
    // type, so A shares the identity (unnumbered). (A shared table's search
    // key follows one company's text fields in this harness, so A's
    // preparation is not part of this test.)
    const notesB = await stage(
      other,
      withAddedAll([
        ['amount_2', 'Amount', decimalType],
        ['notes', 'Notes', textType(240)],
      ]),
      numberedB.compiled,
    );
    await prepare(other, notesB);
    await goLive(other, notesB);
    const notesA = await stage(
      harness,
      withAddedAll([
        ['amount_2', 'Amount', decimalType],
        ['notes', 'Notes', textType(240)],
      ]),
      keyed.compiled,
    );
    assert.equal(
      await columnType(
        harness,
        table,
        physicalNameFor('column', addedFieldId(ns, parent, 'notes')),
      ),
      'character varying',
    );
    assert.deepEqual(
      await choose('Notes', { type: 'text' }, notesA.compiled),
      { status: 'unchanged' },
      'a text field of the same shape is shared, never numbered',
    );
  });
});
