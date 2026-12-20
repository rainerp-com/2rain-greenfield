// postgres-suite: postgres-171 (estimate 60 s)
// FIELD-ID-CHOICE-1: one company's abandoned label on a shared record type
// does not refuse another company's. Company B proposes "Amount" as text on
// the shared record type twice (the second time already numbered) and both
// changes are abandoned; company A then proposes "Amount" as a decimal. The
// one authoring rule, reading PostgreSQL's catalog on the runtime login,
// gives A the next identity nothing physical holds, A's change goes live, and
// A's column holds an exact decimal. B's columns are untouched.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  addedFieldId,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/index.js';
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
  expire,
  goLive,
  liveV1,
  masterTarget,
  prepare,
  refusal,
  stage,
  textType,
  withFields,
  withHarness,
} from '../helpers/module-storage-retire-harness.js';

const ns = FIXTURE_IDS.namespace;
const parent = FIXTURE_IDS.entityIds.parent;

/** v1 plus one optional field as `addField` names it: identity is the
 *  label's, or the key the authoring rule chose. */
function withAdded(identity: string, label: string, type: FieldType) {
  const definition = withFields(ordinaryModuleV1(), [
    { local: 'unused', label, type },
  ]) as { fields: Array<Record<string, unknown>> };
  definition.fields.at(-1)!.fieldId = addedFieldId(ns, parent, identity);
  return definition as unknown as Record<string, unknown>;
}

function amountChange(): CustomizationPatch {
  const parsed = parseCustomizationPatch({
    kind: 'addField',
    entity: parent,
    field: { label: 'Amount', type: 'decimal', scale: 2 },
  });
  assert.equal(parsed.status, 'parsed');
  return (parsed as { patch: CustomizationPatch }).patch;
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
    assert.equal(
      await columnType(harness, table, column('amount')),
      'character varying',
    );
    assert.equal(
      await columnType(harness, table, column('amount_2')),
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
    const chosen = await chooseLabelKeysFromCatalog(
      harness.runtime,
      amountChange(),
      { package: { namespace: ns } },
      { compiled: asSent.compiled },
      { compiled: liveA.compiled },
    );
    assert.equal(chosen.status, 'keyed', JSON.stringify(chosen));
    const key = (chosen as { change: { key?: string } }).change.key;
    assert.equal(
      key,
      'amount_3',
      'a numbered identity whose column exists is never chosen',
    );
    // Deterministic: a second author, or a replay, reads the same catalog.
    assert.deepEqual(
      await chooseLabelKeysFromCatalog(
        harness.runtime,
        amountChange(),
        { package: { namespace: ns } },
        { compiled: asSent.compiled },
        { compiled: liveA.compiled },
      ),
      chosen,
    );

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
    const entity = masterTarget(keyed);
    const writer = await harness.moduleWriter.connect();
    const recordId = randomUUID();
    try {
      await writer.query('BEGIN');
      await writer.query(
        `SELECT set_config('north_star.tenant_id', $1, true),
                set_config('north_star.environment_id', $2, true)`,
        [harness.context.tenantId, harness.context.environmentId],
      );
      const columns = entity.columns.filter(
        (candidate) =>
          !candidate.nullable ||
          candidate.canonicalFieldId === addedFieldId(ns, parent, key!),
      );
      await writer.query(
        `INSERT INTO north_star_module."${table}"
           (tenant_id, environment_id, "${entity.recordIdentity.column}",
            ${columns.map((c) => `"${c.physicalName}"`).join(', ')})
         VALUES ($1, $2, $3, ${columns.map((_, i) => `$${i + 4}`).join(', ')})`,
        [
          harness.context.tenantId,
          harness.context.environmentId,
          recordId,
          ...columns.map((c) =>
            c.canonicalFieldId === addedFieldId(ns, parent, key!)
              ? '12.50'
              : `x-${randomUUID().slice(0, 8)}`,
          ),
        ],
      );
      const read = await writer.query<{ amount: string }>(
        `SELECT "${column('amount_3')}"::text AS amount
           FROM north_star_module."${table}"
          WHERE "${entity.recordIdentity.column}" = $1`,
        [recordId],
      );
      assert.equal(read.rows[0]?.amount, '12.50');
      await writer.query('COMMIT');
    } catch (error) {
      await writer.query('ROLLBACK');
      throw error;
    } finally {
      writer.release();
    }
    // B's abandoned columns are untouched: never retyped, dropped or renamed.
    assert.equal(
      await columnType(harness, table, column('amount')),
      'character varying',
    );
    assert.equal(
      await columnType(harness, table, column('amount_2')),
      'character varying',
    );
  });
});
