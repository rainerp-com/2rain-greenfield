// postgres-suite: postgres-135 (estimate 60 s)
// STORAGE-ON-1 step 2, on the materializer: a go-live that failed for good
// after it added a rule (a choice check, a unique index) over a column no live
// design names. Every live write leaves that column empty and each such rule
// admits an empty value, so the leftover stops nobody. Only a design that names
// the column with other rules is refused, for every company, in a plain
// sentence; the same rules are taken over; a leftover that no longer is what
// the failed design declared is refused as before. Nothing is dropped. (Rules
// over live columns and backfilled values stay refused:
// module-storage-in-flight-guard.test.ts.)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  LANGUAGE_VERSIONS,
  NORMALIZATION_PROFILE_VERSIONS,
} from '../../packages/canonical-model/src/index.js';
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
