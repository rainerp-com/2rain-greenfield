// postgres-suite: postgres-309 (estimate 60 s)
// STORAGE-ON-1 step 2, on the materializer: a go-live that failed for good
// after it added a rule (a choice check, a unique index) over a column no live
// design names. Every live write leaves that column empty and each such rule
// admits an empty value, so the leftover stops nobody. Only a design that names
// the column with other rules is refused, for every company, in a plain
// sentence; the same rules are taken over; a leftover that no longer is what
// the failed design declared is refused as before. Nothing is dropped. (Rules
// over live columns and backfilled values stay refused:
// module-storage-in-flight-guard.test.ts.) An index that is not unique
// enforces nothing: a failed date-time field (its window index ends in the
// record ID) and a failed index over a live column stop nobody either, nor does
// a failed field unique within its parent (the parent link is live). And a
// go-live that finished its storage is made live by its own approval only.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  LANGUAGE_VERSIONS,
  NORMALIZATION_PROFILE_VERSIONS,
} from '../../packages/canonical-model/src/index.js';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';
import {
  FIXTURE_IDS,
  FIXTURE_LANGUAGE_VERSION,
  ordinaryModuleV1,
} from '../fixtures/g2/module-conformance/definitions.js';
import {
  columnOf,
  columnType,
  emptyModuleDefinition,
  expire,
  failedForGood,
  goLive,
  goLiveThroughAttempt,
  masterTarget,
  prepare,
  prepareForAttempt,
  projectionPayload,
  recordPreparation,
  refusal,
  stage,
  textType,
  withFields,
  withHarness,
  type Harness,
  type Staged,
} from '../helpers/module-storage-retire-harness.js';

const memo = { local: 'memo', label: 'Memo', type: textType(80) };
const gate = (options: readonly string[]) => ({
  local: 'gate',
  label: 'Gate',
  type: {
    kind: 'enumFieldType',
    options: options.map((option, index) => ({
      kind: 'enumOption',
      label: option,
      optionId: `${FIXTURE_IDS.namespace}:option.gate_${option.toLowerCase()}`,
      orderKey: 10 * (index + 1),
      schemaVersion: FIXTURE_LANGUAGE_VERSION,
    })),
    schemaVersion: FIXTURE_LANGUAGE_VERSION,
  } as Record<string, unknown>,
});
const badge = { local: 'badge', label: 'Badge', type: textType(40) };

const inV6 = (definition: Record<string, unknown>): Record<string, unknown> =>
  JSON.parse(
    JSON.stringify(definition)
      .replaceAll(`"${LANGUAGE_VERSIONS.v3}"`, `"${LANGUAGE_VERSIONS.v6}"`)
      .replaceAll(
        `"${NORMALIZATION_PROFILE_VERSIONS.v3}"`,
        `"${NORMALIZATION_PROFILE_VERSIONS.v6}"`,
      ),
  ) as Record<string, unknown>;

/** v1 plus fields; Badge, when among them, unique or not. */
function design(
  fields: ReadonlyArray<typeof memo>,
  unique = true,
): Record<string, unknown> {
  const definition = withFields(ordinaryModuleV1(), fields) as {
    fields: Array<Record<string, unknown>>;
  };
  for (const field of definition.fields)
    if (String(field.fieldId).endsWith('field.master_badge')) {
      field.collation = 'unicodeCaseInsensitive';
      if (unique) field.businessKey = { scope: 'everywhere' };
    }
  return inV6(definition as unknown as Record<string, unknown>);
}

async function live(harness: Harness): Promise<Staged> {
  const empty = await stage(harness, inV6(emptyModuleDefinition()), null);
  await goLive(harness, empty);
  const v1 = await stage(harness, design([]), empty.compiled);
  await prepare(harness, v1);
  await goLive(harness, v1);
  return v1;
}

/** A go-live that ran its storage and then failed for good. */
async function failed(
  harness: Harness,
  definition: Record<string, unknown>,
  parent: Staged,
): Promise<Staged> {
  const staged = await stage(harness, definition, parent.compiled);
  const { generationId } = await goLiveThroughAttempt(
    harness,
    staged,
    undefined,
    { failBeforeSwap: true },
  );
  await failedForGood(harness, generationId);
  return staged;
}

const check = (harness: Harness) =>
  harness.materializer.verifyLiveCatalog(harness.context).then(
    (result) => result.drift.join('; '),
    (error: unknown) => String((error as Error).message),
  );

/** Two records written as the live design writes them: its own columns only. */
async function writesTwoRecords(harness: Harness, of: Staged): Promise<void> {
  const entity = masterTarget(of);
  const { rows } = await harness.admin.query<{ name: string; type: string }>(
    `SELECT attname AS name, format_type(atttypid, atttypmod) AS type FROM pg_attribute
      WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped
        AND attnotnull AND NOT atthasdef`,
    [`north_star_module."${entity.physicalTableName}"`],
  );
  const known = new Set(entity.columns.map((column) => column.physicalName));
  const optional = entity.columns.find((column) => column.nullable);
  assert.ok(optional || known.size > 0);
  for (const label of ['one', 'two']) {
    const values = rows.map(({ name, type }) =>
      name === 'tenant_id'
        ? harness.context.tenantId
        : name === 'environment_id'
          ? harness.context.environmentId
          : type === 'uuid'
            ? randomUUID()
            : /^(?:numeric|integer)/u.test(type)
              ? '1'
              : type === 'boolean'
                ? 'true'
                : /^(?:date|time)/u.test(type)
                  ? '2026-01-02'
                  : `${label}-${name.slice(-6)}`,
    );
    await harness.admin.query(
      `INSERT INTO north_star_module."${entity.physicalTableName}"
         (${rows.map(({ name }) => `"${name}"`).join(', ')})
       VALUES (${rows.map((_, index) => `$${String(index + 1)}`).join(', ')})`,
      values,
    );
  }
}

test('what a failed go-live left over a column no live design names stops no company', async () => {
  await withHarness('failed-leftovers-harmless', async (harness) => {
    const other = harness.otherCompany!;
    const v1A = await live(harness);
    const v1B = await live(other);
    const lost = await failed(
      harness,
      design([gate(['Open', 'Shut']), badge, memo]),
      v1A,
    );
    assert.equal(
      await check(harness),
      '',
      'a rule over a column no live design names still stops its own company',
    );
    assert.equal(
      await check(other),
      '',
      'a rule over a column no live design names still stops other companies',
    );
    const weight = { local: 'note', label: 'Note', type: textType(30) };
    for (const [company, parent] of [
      [harness, v1A],
      [other, v1B],
    ] as const)
      await goLiveThroughAttempt(
        company,
        await stage(company, design([weight]), parent.compiled),
      );
    // The leftover rules are still there, and refuse no live write.
    await writesTwoRecords(harness, v1A);
    const { physicalTableName } = masterTarget(lost);
    for (const local of ['gate', 'badge', 'memo'])
      assert.ok(
        await columnType(harness, physicalTableName, columnOf(lost, local)),
        'a leftover column was dropped',
      );
    assert.equal(await check(harness), '');
  });
});

test('only a design that names the column with other rules is refused, with its way out', async () => {
  await withHarness('failed-leftovers-other-rules', async (harness) => {
    const other = harness.otherCompany!;
    const v1A = await live(harness);
    const v1B = await live(other);
    await failed(harness, design([gate(['Open', 'Shut']), badge]), v1A);
    const label = /^INERT_STORAGE_CONFLICT: .*another label/u;
    for (const [what, definition] of [
      ['other options', design([gate(['Open', 'Ajar'])])],
      ['no uniqueness', design([badge], false)],
    ] as const)
      for (const [company, parent] of [
        [harness, v1A],
        [other, v1B],
      ] as const)
        assert.match(
          await refusal(
            prepare(company, await stage(company, definition, parent.compiled)),
          ),
          label,
          `a design with ${what} was prepared over a rule it does not declare`,
        );
    assert.equal(await check(harness), '');
    // The way out the sentence names.
    const relabelled = structuredClone(gate(['Open', 'Ajar']));
    await expire(
      harness,
      await prepare(
        harness,
        await stage(
          harness,
          design([{ ...relabelled, local: 'gate_state', label: 'Gate state' }]),
          v1A.compiled,
        ),
      ),
    );

    // The same rules, in a different design: taken over, live, and searchable
    // by nobody else's leftovers once it is refused in turn.
    const same = await stage(
      other,
      design([gate(['Open', 'Shut']), memo]),
      v1B.compiled,
    );
    await goLiveThroughAttempt(other, same);
    assert.equal(await check(other), '');
    const lapsed = await stage(
      harness,
      design([gate(['Open', 'Shut']), badge, memo]),
      v1A.compiled,
    );
    await expire(harness, await prepare(harness, lapsed));
    assert.equal(await check(harness), '');
  });
});

test('a leftover that is no longer what the failed design declared is refused', async () => {
  await withHarness('failed-leftovers-changed', async (harness) => {
    const v1 = await live(harness);
    const lost = await failed(harness, design([gate(['Open', 'Shut'])]), v1);
    const entity = masterTarget(lost);
    const table = `north_star_module."${entity.physicalTableName}"`;
    const column = columnOf(lost, 'gate');
    const name = entity.checkConstraints.find((item) =>
      item.enumOptionIds.some((id) => id.endsWith('gate_open')),
    )!.physicalName;
    await harness.admin.query(
      `ALTER TABLE ${table} DROP CONSTRAINT "${name}",
         ADD CONSTRAINT "${name}" CHECK ("${column}" IS NOT NULL) NOT VALID`,
    );
    assert.match(
      await check(harness),
      new RegExp(
        `surplus managed constraint ${entity.physicalTableName}\\.${name}`,
        'u',
      ),
      'a leftover rule that refuses every live write was accepted',
    );
  });
});

/** The record types as a company's own (only those hold a date-time field). */
const asOwnType = (
  definition: Record<string, unknown>,
): Record<string, unknown> =>
  JSON.parse(
    JSON.stringify(definition).replaceAll(
      ':entity.master',
      ':entity.custom_master',
    ),
  ) as Record<string, unknown>;

const due = {
  local: 'due',
  label: 'Due at',
  type: {
    kind: 'dateTimeFieldType',
    precision: 'millisecond',
    schemaVersion: FIXTURE_LANGUAGE_VERSION,
    timezoneSemantics: 'utcInstant',
  } as Record<string, unknown>,
};

/** The own type: a live Plate that `search` makes searchable (an index over a
 *  live column), and the date-time field Due at. */
function ownType(options: {
  readonly due?: boolean;
  readonly more?: ReadonlyArray<typeof memo>;
  /** a text field on the second record type, unique within its parent */
  readonly slot?: boolean;
  readonly search?: boolean;
}): Record<string, unknown> {
  const definition = design([
    { local: 'plate', label: 'Plate', type: textType(40) },
    ...(options.due ? [due] : []),
    ...(options.more ?? []),
  ]) as { fields: Array<Record<string, unknown>> } & Record<string, unknown>;
  const plate = definition.fields.find((field) =>
    String(field.fieldId).endsWith('field.master_plate'),
  )!;
  plate.collation = 'unicodeCaseInsensitive';
  plate.searchable = options.search === true;
  if (options.slot) {
    const slot = structuredClone(plate);
    slot.fieldId = `${FIXTURE_IDS.namespace}:field.master_role_slot`;
    slot.label = 'Slot';
    slot.orderKey = 900;
    slot.entity = {
      ...(slot.entity as Record<string, unknown>),
      targetId: FIXTURE_IDS.entityIds.child,
    };
    slot.businessKey = { scope: 'parent' };
    definition.fields.push(slot);
  }
  if (options.due)
    definition.dateTimeFields = [
      {
        schemaVersion: LANGUAGE_VERSIONS.v6,
        fieldId: `${FIXTURE_IDS.namespace}:field.master_due`,
        entityId: FIXTURE_IDS.entityIds.parent,
        logicalType: 'dateTime',
        zoneSource: { kind: 'perRecordIana', version: 'v1' },
      },
    ];
  return asOwnType(definition);
}

/** Every index a design declares, with its table. */
const declaredIndexes = (staged: Staged) =>
  projectionPayload<StorageTargetPayloadV1>(
    staged.compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  ).entities.flatMap(({ indexes, physicalTableName }) =>
    indexes.map((index) => ({ ...index, table: physicalTableName })),
  );

test('an index a failed go-live left that refuses no live write stops no company (review L1)', async () => {
  await withHarness('failed-leftovers-plain-index', async (harness) => {
    const other = harness.otherCompany!;
    const start = async (company: Harness) => {
      const empty = await stage(
        company,
        asOwnType(inV6(emptyModuleDefinition())),
        null,
      );
      await goLive(company, empty);
      const v1 = await stage(company, ownType({}), empty.compiled);
      await prepare(company, v1);
      await goLive(company, v1);
      return v1;
    };
    const v1A = await start(harness);
    const v1B = await start(other);
    const known = new Set(
      declaredIndexes(v1A).map((index) => index.physicalName),
    );
    for (const [what, kind, definition] of [
      ['a date-time field', 'dateTimeWindow', ownType({ due: true })],
      [
        'an index over a live column',
        'foldedAccess',
        ownType({ search: true }),
      ],
      [
        'a field unique within its parent',
        'scopedUnique',
        ownType({ slot: true }),
      ],
    ] as const) {
      const lost = await failed(harness, definition, v1A);
      const added = declaredIndexes(lost).filter(
        (index) => !known.has(index.physicalName),
      );
      assert.deepEqual(
        added.map((index) => index.indexKind),
        [kind],
      );
      const { rows } = await harness.admin.query<{ present: boolean }>(
        'SELECT to_regclass($1) IS NOT NULL AS present',
        [`north_star_module."${added[0]!.physicalName}"`],
      );
      assert.equal(rows[0]!.present, true, `${what}: no index was left`);
      for (const company of [harness, other])
        assert.equal(
          await check(company),
          '',
          `${what} that failed to go live stops a company`,
        );
      if (kind === 'scopedUnique') continue;
      // Its shape is still compared: a unique one under that name refuses.
      const { rows: stored } = await harness.admin.query<{ sql: string }>(
        'SELECT pg_get_indexdef(to_regclass($1)) AS sql',
        [`north_star_module."${added[0]!.physicalName}"`],
      );
      const drop = `DROP INDEX north_star_module."${added[0]!.physicalName}"`;
      await harness.admin.query(drop);
      await harness.admin.query(
        stored[0]!.sql.replace('CREATE INDEX', 'CREATE UNIQUE INDEX'),
      );
      assert.match(
        await check(other),
        new RegExp(
          `surplus managed index ${added[0]!.table}\\.${added[0]!.physicalName}`,
          'u',
        ),
        'a unique index under the name of a plain one was accepted',
      );
      await harness.admin.query(drop);
      await harness.admin.query(stored[0]!.sql);
      assert.equal(await check(other), '');
    }
    const next = await stage(other, ownType({ more: [memo] }), v1B.compiled);
    assert.equal(
      await refusal(goLiveThroughAttempt(other, next)),
      'ACCEPTED',
      "another company's failed date-time field stopped this company's change",
    );
    assert.equal(await check(harness), '');
  });
});

test('storage one approval finished is refused to a second approval, in plain words (review note 2)', async () => {
  await withHarness('failed-leftovers-second-approval', async (harness) => {
    const v1 = await live(harness);
    const staged = await stage(harness, design([memo]), v1.compiled);
    const ready = await prepareForAttempt(harness, staged);
    await recordPreparation(harness, staged, ready);
    const again = { failBeforeSwap: true, recorded: true };
    await goLiveThroughAttempt(harness, staged, ready, again);
    assert.match(
      await refusal(goLiveThroughAttempt(harness, staged, ready, again)),
      /^ATTEMPT_READY_EVIDENCE_MISSING: .*approving it again does not help\. Send another change/u,
    );
  });
});
