// postgres-suite: postgres-604 (estimate 163 s)
// STORAGE-ON-1 (BATCH-250C review N1), on the materializer: two companies on
// the same shared tables. A prepared review is a live root before its go-live
// runs its checks, indexes, folded columns and search-key rebuild. Until then
// those are optional for every company, in a preparation and in the final
// check inside a go-live; one that is there is still compared.
//  A. company A's undecided review does not refuse B's preparation or go-live,
//     and A's own go-live still works afterwards;
//  B. B's approved change, prepared before A's review, still goes live;
//  C. what was applied and is gone, or is there and wrong, is still refused;
//  D. a choice check two companies share is widened by the later go-live;
//  E. a search key without a live field, or with one nobody names, is refused;
//  F. a company that goes live between two steps of another's go-live keeps its
//     field in the shared search key;
//  G. a choice check that holds an option of a refused design is widened by a
//     go-live too, and never narrowed.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LANGUAGE_VERSIONS,
  NORMALIZATION_PROFILE_VERSIONS,
} from '../../packages/canonical-model/src/index.js';
import { searchKeyExpressionSql } from '../../packages/canonical-model/src/search-key.js';
import {
  FIXTURE_IDS,
  FIXTURE_LANGUAGE_VERSION,
  ordinaryModuleV1,
} from '../fixtures/g2/module-conformance/definitions.js';
import {
  columnOf,
  decimalType,
  emptyModuleDefinition,
  expire,
  goLive,
  goLiveThroughAttempt,
  masterTarget,
  prepare,
  prepareForAttempt,
  recordPreparation,
  refusal,
  stage,
  textType,
  withFields,
  withHarness,
  type Harness,
  type Staged,
  type StagedPreparation,
} from '../helpers/module-storage-retire-harness.js';

const memo = { local: 'memo', label: 'Memo', type: textType(80) };
const note = { local: 'note', label: 'Note', type: textType(80) };
const weight = { local: 'weight', label: 'Weight', type: decimalType };
const choice = (
  local: string,
  label: string,
  options: readonly string[],
): { local: string; label: string; type: Record<string, unknown> } => ({
  local,
  label,
  type: {
    kind: 'enumFieldType',
    options: options.map((option, index) => ({
      kind: 'enumOption',
      label: option,
      optionId: `${FIXTURE_IDS.namespace}:option.${local}_${option.toLowerCase()}`,
      orderKey: 10 * (index + 1),
      schemaVersion: FIXTURE_LANGUAGE_VERSION,
    })),
    schemaVersion: FIXTURE_LANGUAGE_VERSION,
  },
});
const gate = choice('gate', 'Gate', ['Open', 'Shut']);
const bay = choice('bay', 'Bay', ['Free', 'Taken']);
const badge = { local: 'badge', label: 'Badge', type: textType(40) };

/** The definition in the language that has scoped uniqueness. */
const inV6 = (definition: Record<string, unknown>): Record<string, unknown> =>
  JSON.parse(
    JSON.stringify(definition)
      .replaceAll(`"${LANGUAGE_VERSIONS.v3}"`, `"${LANGUAGE_VERSIONS.v6}"`)
      .replaceAll(
        `"${NORMALIZATION_PROFILE_VERSIONS.v3}"`,
        `"${NORMALIZATION_PROFILE_VERSIONS.v6}"`,
      ),
  ) as Record<string, unknown>;

/** v1 plus fields; Badge, when among them, is one no two records share. */
function design(
  ...fields: ReadonlyArray<typeof weight | typeof gate>
): Record<string, unknown> {
  const definition = withFields(ordinaryModuleV1(), fields) as {
    fields: Array<Record<string, unknown>>;
  };
  for (const field of definition.fields)
    if (String(field.fieldId).endsWith('field.master_badge')) {
      field.businessKey = { scope: 'everywhere' };
      field.collation = 'unicodeCaseInsensitive';
    }
  return inV6(definition as unknown as Record<string, unknown>);
}

async function live(harness: Harness): Promise<Staged> {
  const empty = await stage(harness, inV6(emptyModuleDefinition()), null);
  await goLive(harness, empty);
  const v1 = await stage(harness, design(), empty.compiled);
  await prepare(harness, v1);
  await goLive(harness, v1);
  return v1;
}

interface Review {
  readonly ready: StagedPreparation;
  readonly staged: Staged;
}

/** A review prepared and waiting for a decision nobody takes. */
async function undecided(
  harness: Harness,
  definition: Record<string, unknown>,
  parent: Staged,
): Promise<Review> {
  const staged = await stage(harness, definition, parent.compiled);
  const ready = await prepareForAttempt(harness, staged);
  await recordPreparation(harness, staged, ready);
  return { ready, staged };
}

const decided = (harness: Harness, review: Review) =>
  goLiveThroughAttempt(harness, review.staged, review.ready, {
    recorded: true,
  });

const check = (harness: Harness) =>
  harness.materializer.verifyLiveCatalog(harness.context).then(
    (result) => result.drift.join('; '),
    (error: unknown) => String((error as Error).message),
  );

/** The names the shared table holds: checks and indexes by exact name. */
async function stored(harness: Harness, table: string): Promise<Set<string>> {
  const { rows } = await harness.admin.query<{ name: string }>(
    `SELECT conname::text AS name FROM pg_constraint WHERE conrelid = $1::regclass
     UNION SELECT indexrelid::regclass::text FROM pg_index WHERE indrelid = $1::regclass`,
    [`north_star_module."${table}"`],
  );
  return new Set(rows.map((row) => row.name.replace('north_star_module.', '')));
}

test("one company's undecided review refuses no other company's change (scenario A)", async () => {
  await withHarness('undecided-a', async (harness) => {
    const other = harness.otherCompany!;
    const v1A = await live(harness);
    const v1B = await live(other);
    const review = await undecided(harness, design(gate, badge, memo), v1A);
    const entity = masterTarget(review.staged);
    const waiting = [
      ...entity.checkConstraints.map((item) => item.physicalName),
      ...entity.indexes
        .filter(
          (index) =>
            !masterTarget(v1A).indexes.some(
              (known) => known.physicalName === index.physicalName,
            ),
        )
        .map((index) => index.physicalName),
    ];
    const before = await stored(harness, entity.physicalTableName);
    assert.ok(
      waiting.some((name) => !before.has(name)),
      'the review left nothing to its go-live, so it tests nothing',
    );

    const second = await stage(other, design(bay, note, weight), v1B.compiled);
    let ready: StagedPreparation | undefined;
    assert.equal(
      await refusal(
        prepareForAttempt(other, second).then((value) => {
          ready = value;
        }),
      ),
      'ACCEPTED',
      "another company's undecided review refused this company's change",
    );
    await goLiveThroughAttempt(other, second, ready);
    assert.equal(await check(harness), '');
    assert.equal(await check(other), '');

    // The review is approved after all; its own go-live adds what waited.
    await decided(harness, review);
    const after = await stored(harness, entity.physicalTableName);
    assert.deepEqual(
      waiting.filter((name) => !after.has(name)),
      [],
      'a release went live without its own checks and indexes',
    );
    assert.equal(await check(harness), '');
    assert.equal(await check(other), '');
  });
});

test('an approved change prepared before another company sent its review still goes live (scenario B)', async () => {
  await withHarness('undecided-b', async (harness) => {
    const other = harness.otherCompany!;
    const v1A = await live(harness);
    const v1B = await live(other);
    const number = await undecided(other, design(weight, note), v1B);
    await undecided(harness, design(gate, badge, memo), v1A);
    assert.equal(
      await refusal(decided(other, number)),
      'ACCEPTED',
      "another company's undecided review stopped an approved go-live",
    );
    assert.equal(await check(other), '');
  });
});

test('what was applied and is gone, or is there and wrong, is still refused (C)', async () => {
  await withHarness('undecided-c', async (harness) => {
    const other = harness.otherCompany!;
    const v1A = await live(harness);
    const v1B = await live(other);
    const review = await undecided(harness, design(gate, badge), v1A);
    const liveB = await stage(other, design(bay), v1B.compiled);
    await goLiveThroughAttempt(other, liveB);
    const entity = masterTarget(review.staged);
    const table = `north_star_module."${entity.physicalTableName}"`;
    const gateColumn = columnOf(review.staged, 'gate');
    const checkOf = (staged: Staged, column: string) =>
      masterTarget(staged).checkConstraints.find(
        (item) =>
          masterTarget(staged).columns.find(
            (candidate) => candidate.canonicalFieldId === item.canonicalFieldId,
          )?.physicalName === column,
      )!.physicalName;
    const next = await stage(other, design(bay, weight), liveB.compiled);

    // The review's own check, stored with another rule before its go-live.
    const gateCheck = checkOf(review.staged, gateColumn);
    await harness.admin.query(
      `ALTER TABLE ${table} ADD CONSTRAINT "${gateCheck}" CHECK ("${gateColumn}" = 'x') NOT VALID`,
    );
    assert.match(
      await refusal(prepare(other, next)),
      new RegExp(
        `^CATALOG_DRIFT: .*altered managed constraint .*${gateCheck}`,
        'u',
      ),
      'a wrong check under a waiting name was accepted',
    );
    await harness.admin.query(
      `ALTER TABLE ${table} DROP CONSTRAINT "${gateCheck}"`,
    );

    // An index of the review's, stored over another column.
    const waitingIndex = entity.indexes.find(
      (index) =>
        index.indexKind === 'scopedUnique' &&
        !masterTarget(v1A).indexes.some(
          (known) => known.physicalName === index.physicalName,
        ),
    )!.physicalName;
    await harness.admin.query(
      `CREATE UNIQUE INDEX "${waitingIndex}" ON ${table} ("${gateColumn}")`,
    );
    assert.match(
      await refusal(prepare(other, next)),
      new RegExp(
        `^CATALOG_DRIFT: .*altered managed index .*${waitingIndex}`,
        'u',
      ),
      'a wrong index under a waiting name was accepted',
    );
    await harness.admin.query(`DROP INDEX north_star_module."${waitingIndex}"`);

    // The live release's own check is gone.
    const bayCheck = checkOf(liveB, columnOf(liveB, 'bay'));
    await harness.admin.query(
      `ALTER TABLE ${table} DROP CONSTRAINT "${bayCheck}"`,
    );
    assert.match(
      await refusal(prepare(other, next)),
      new RegExp(
        `^CATALOG_DRIFT: .*missing managed constraint .*${bayCheck}`,
        'u',
      ),
      'a live check that is gone was read as not applied yet',
    );
    await harness.admin.query(
      `ALTER TABLE ${table} ADD CONSTRAINT "${bayCheck}"
         CHECK ("${columnOf(liveB, 'bay')}" = ANY (ARRAY[${masterTarget(liveB)
           .checkConstraints.find((item) => item.physicalName === bayCheck)!
           .enumOptionIds.map((id) => `'${id}'`)
           .join(', ')}])) NOT VALID`,
    );
    assert.equal(await check(other), '');

    // The review is approved and its go-live has added its check, but has not
    // switched yet; then the check is gone.
    await goLiveThroughAttempt(harness, review.staged, review.ready, {
      failBeforeSwap: true,
      recorded: true,
    });
    assert.equal(await check(other), '');
    await harness.admin.query(
      `ALTER TABLE ${table} DROP CONSTRAINT "${gateCheck}"`,
    );
    assert.match(
      await check(other),
      new RegExp(`missing managed constraint .*${gateCheck}`, 'u'),
      'a check a running go-live already added was read as not applied yet',
    );
  });
});

test('a waiting choice field with more options than the one that went live widens the shared check (D)', async () => {
  await withHarness('undecided-d', async (harness) => {
    const other = harness.otherCompany!;
    const v1A = await live(harness);
    const v1B = await live(other);
    const wide = await undecided(
      harness,
      design(choice('gate', 'Gate', ['Open', 'Shut', 'Locked'])),
      v1A,
    );
    const narrow = await stage(other, design(gate), v1B.compiled);
    assert.equal(
      await refusal(goLiveThroughAttempt(other, narrow)),
      'ACCEPTED',
      "another company's wider undecided choice field stopped a go-live",
    );
    assert.equal(await check(other), '');
    await decided(harness, wide);
    const entity = masterTarget(wide.staged);
    const { rows } = await harness.admin.query<{ definition: string }>(
      `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
        WHERE conrelid = $1::regclass AND conname = $2`,
      [
        `north_star_module."${entity.physicalTableName}"`,
        entity.checkConstraints.find((item) =>
          item.enumOptionIds.some((id) => id.endsWith('gate_locked')),
        )!.physicalName,
      ],
    );
    assert.match(
      rows[0]!.definition,
      /gate_locked/u,
      'a choice field went live without one of its options',
    );
    assert.equal(await check(harness), '');
    assert.equal(await check(other), '');
    // The stored check loses an option both live designs offer.
    const name = entity.checkConstraints.find((item) =>
      item.enumOptionIds.some((id) => id.endsWith('gate_locked')),
    )!.physicalName;
    const table = `north_star_module."${entity.physicalTableName}"`;
    await harness.admin.query(
      `ALTER TABLE ${table} DROP CONSTRAINT "${name}", ADD CONSTRAINT "${name}"
         CHECK ("${columnOf(wide.staged, 'gate')}" = ANY (ARRAY['${FIXTURE_IDS.namespace}:option.gate_open'::text])) NOT VALID`,
    );
    assert.match(
      await check(harness),
      new RegExp(`altered managed constraint .*${name}`, 'u'),
      'a stored check that refuses an option of a live design was accepted',
    );
  });
});

test('a search key without a live field, or with a field no design names, is refused (E)', async () => {
  await withHarness('undecided-e', async (harness) => {
    const other = harness.otherCompany!;
    const v1A = await live(harness);
    const v1B = await live(other);
    const liveB = await stage(other, design(note), v1B.compiled);
    await goLiveThroughAttempt(other, liveB);
    await undecided(harness, design(memo), v1A);
    assert.equal(await check(other), '');
    const entity = masterTarget(liveB);
    const table = `north_star_module."${entity.physicalTableName}"`;
    const key = entity.searchKey!.physicalName;
    const { rows } = await harness.admin.query<{ expression: string }>(
      `SELECT pg_get_expr(d.adbin, d.adrelid) AS expression FROM pg_attrdef d
         JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
        WHERE d.adrelid = $1::regclass AND a.attname = $2`,
      [table, key],
    );
    const built = rows[0]!.expression;
    const rebuild = (expression: string) =>
      harness.admin.query(
        `ALTER TABLE ${table} DROP COLUMN "${key}",
           ADD COLUMN "${key}" text COLLATE "C" GENERATED ALWAYS AS (${expression}) STORED`,
      );
    // The key as version 1 had it: Note cannot be found by search.
    const v1Key = masterTarget(v1B).searchKey!.segments;
    assert.ok(
      !v1Key.some(
        (segment) => segment.sourceColumn === columnOf(liveB, 'note'),
      ),
    );
    await rebuild(searchKeyExpressionSql(v1Key, (name) => `"${name}"`));
    assert.match(
      await check(other),
      new RegExp(
        `altered managed column ${entity.physicalTableName}\\.${key}`,
        'u',
      ),
      'a search key that misses a live field was accepted',
    );
    // The key with a segment over a column no design searches by.
    const stray = entity.recordIdentity.column;
    await rebuild(
      `${built} || ("${stray}")::text`.replace(
        '("record_id")::text',
        `''::text`,
      ),
    );
    assert.match(
      await check(other),
      new RegExp(
        `altered managed column ${entity.physicalTableName}\\.${key}`,
        'u',
      ),
      'a search key no design describes was accepted',
    );
  });
});

/** The definition with a text field on the second record type (its roles). */
function withRoleText(
  definition: Record<string, unknown>,
  local: string,
): Record<string, unknown> {
  const roles = withFields(ordinaryModuleV1(), [
    { local, label: local, type: textType(40) },
  ]) as { fields: Array<Record<string, unknown>> };
  const added = roles.fields.at(-1)!;
  added.fieldId = `${FIXTURE_IDS.namespace}:field.master_role_${local}`;
  added.entity = {
    ...(added.entity as Record<string, unknown>),
    targetId: FIXTURE_IDS.entityIds.child,
  };
  const { fields } = inV6(roles as unknown as Record<string, unknown>) as {
    fields: Array<Record<string, unknown>>;
  };
  return {
    ...definition,
    fields: [...(definition.fields as unknown[]), fields.at(-1)],
  };
}

test('a field another company made live between two steps stays in the shared search key (review note 1)', async () => {
  await withHarness('undecided-f', async (harness) => {
    const other = harness.otherCompany!;
    const v1A = await live(harness);
    const v1B = await live(other);
    // A's go-live grows two search keys: the record type's and its roles'.
    const both = await undecided(
      harness,
      withRoleText(design(memo), 'code'),
      v1A,
    );
    const dock = await stage(
      other,
      withRoleText(design(), 'dock'),
      v1B.compiled,
    );
    let between: string | undefined;
    harness.faults.afterStepCommitted = async () => {
      if (between !== undefined) return;
      between = 'RUNNING';
      between = await refusal(goLiveThroughAttempt(other, dock));
    };
    const outcome = await refusal(decided(harness, both));
    delete harness.faults.afterStepCommitted;
    assert.equal(
      between,
      'ACCEPTED',
      'the other company could not go live between two steps',
    );
    assert.equal(
      await check(other),
      '',
      'a search key was rebuilt without a field another company made live meanwhile',
    );
    assert.equal(outcome, 'ACCEPTED');
    assert.equal(await check(harness), '');
  });
});

test('a go-live widens a choice check that holds a refused option (G, review note 3)', async () => {
  await withHarness('undecided-g', async (harness) => {
    const other = harness.otherCompany!;
    const v1A = await live(harness);
    const v1B = await live(other);
    const small = choice('gate', 'Gate', ['Open', 'Shut']);
    const liveA = await stage(harness, design(small), v1A.compiled);
    await goLiveThroughAttempt(harness, liveA);
    // A proposes Zoned too; its preparation widens the shared check. Refused.
    const zoned = await stage(
      harness,
      design(choice('gate', 'Gate', ['Open', 'Shut', 'Zoned'])),
      liveA.compiled,
    );
    await expire(harness, await prepare(harness, zoned));
    // B brings its own Gate, without Zoned and with an option of its own.
    const own = await stage(
      other,
      design(choice('gate', 'Gate', ['Open', 'Shut', 'Broken'])),
      v1B.compiled,
    );
    const ready = await prepareForAttempt(other, own);
    assert.equal(
      await refusal(goLiveThroughAttempt(other, own, ready)),
      'ACCEPTED',
      'an approved choice field could not go live beside a refused option',
    );
    const entity = masterTarget(own);
    const { rows } = await harness.admin.query<{ definition: string }>(
      `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
        WHERE conrelid = $1::regclass AND conname = $2`,
      [
        `north_star_module."${entity.physicalTableName}"`,
        entity.checkConstraints.find((item) =>
          item.enumOptionIds.some((id) => id.endsWith('gate_broken')),
        )!.physicalName,
      ],
    );
    for (const option of ['open', 'shut', 'zoned', 'broken'])
      assert.match(
        rows[0]!.definition,
        new RegExp(`gate_${option}'`, 'u'),
        'widening the shared check dropped an option',
      );
    assert.equal(await check(harness), '');
    assert.equal(await check(other), '');
  });
});
