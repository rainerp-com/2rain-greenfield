// postgres-suite: postgres-135 (estimate 60 s)
// ROLLBACK-DRIFT-1, on the materializer: "Roll back" makes the parent release
// live again and drops nothing, so what the rolled back design stored stays on
// the tables all companies share. That stops nobody: the design's own stored
// plan explains optional columns, their indexes, rules that admit an empty
// value, extra search-key segments and whole record types no live design has.
// It never explains a live design's own object, a required column or a missing
// object; those are refused and named, another company's never by its release.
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
  columnType,
  decimalType,
  emptyModuleDefinition,
  goLive,
  goLiveThroughAttempt,
  liveThenRolledBack,
  masterTarget,
  prepare,
  recordSwitched,
  refusal,
  stage,
  textType,
  withFields,
  withHarness,
  type Harness,
  type Staged,
} from '../helpers/module-storage-retire-harness.js';

type FieldSpec = Parameters<typeof withFields>[1][number];
const memo: FieldSpec = { local: 'memo', label: 'Memo', type: textType(80) };
const note: FieldSpec = { local: 'note', label: 'Note', type: textType(80) };
const weight: FieldSpec = {
  local: 'weight',
  label: 'Weight',
  type: decimalType,
};
const badge: FieldSpec = { local: 'badge', label: 'Badge', type: textType(40) };
const gate = (...options: readonly string[]): FieldSpec => ({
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
  },
});

const inV6 = (definition: Record<string, unknown>): Record<string, unknown> =>
  JSON.parse(
    JSON.stringify(definition)
      .replaceAll(`"${LANGUAGE_VERSIONS.v3}"`, `"${LANGUAGE_VERSIONS.v6}"`)
      .replaceAll(
        `"${NORMALIZATION_PROFILE_VERSIONS.v3}"`,
        `"${NORMALIZATION_PROFILE_VERSIONS.v6}"`,
      ),
  ) as Record<string, unknown>;

type Fields = Array<Record<string, unknown>>;
/** v1 plus fields. Badge, when among them, is one no two records share. */
function design(
  fields: readonly FieldSpec[],
  change: (fields: Fields) => void = () => undefined,
): Record<string, unknown> {
  const definition = withFields(ordinaryModuleV1(), fields) as {
    fields: Fields;
  };
  for (const field of definition.fields)
    if (String(field.fieldId).endsWith('field.master_badge')) {
      field.businessKey = { scope: 'everywhere' };
      field.collation = 'unicodeCaseInsensitive';
    }
  change(definition.fields);
  return inV6(definition as unknown as Record<string, unknown>);
}

async function live(
  harness: Harness,
  definition = design([]),
): Promise<Staged> {
  const empty = await stage(harness, inV6(emptyModuleDefinition()), null);
  await goLive(harness, empty);
  const v1 = await stage(harness, definition, empty.compiled);
  await prepare(harness, v1);
  await goLive(harness, v1);
  return v1;
}

const check = (harness: Harness) =>
  harness.materializer.verifyLiveCatalog(harness.context).then(
    (result) => result.drift.join('; '),
    (error: unknown) => String((error as Error).message),
  );

/** A change goes live the whole way; returns the refusal, or ACCEPTED. */
async function change(
  harness: Harness,
  definition: Record<string, unknown>,
  parent: Staged,
): Promise<string> {
  const staged = await stage(harness, definition, parent.compiled);
  return refusal(
    goLiveThroughAttempt(harness, staged).then(({ generationId }) =>
      recordSwitched(harness, generationId),
    ),
  );
}

const tableOf = (staged: Staged) =>
  `north_star_module."${masterTarget(staged).physicalTableName}"`;

test('a field, Roll back, another field: it goes live, in every company', async () => {
  await withHarness('after-roll-back-text', async (harness) => {
    const other = harness.otherCompany!;
    const v1A = await live(harness);
    const v1B = await live(other);
    const gone = await liveThenRolledBack(harness, design([memo]), v1A);
    for (const [company, whose] of [
      [harness, 'its own'],
      [other, "another company's"],
    ] as const)
      assert.equal(
        await check(company),
        '',
        `${whose} rolled back text field stops a company`,
      );
    assert.equal(
      await change(other, design([note]), v1B),
      'ACCEPTED',
      "another company's rolled back field refused this company's field",
    );
    assert.equal(
      await change(harness, design([weight]), v1A),
      'ACCEPTED',
      'a rolled back field refused the next one',
    );
    // Nothing was dropped.
    assert.equal(
      await columnType(
        harness,
        masterTarget(gone).physicalTableName,
        columnOf(gone, 'memo'),
      ),
      'character varying',
    );
    for (const company of [harness, other])
      assert.equal(await check(company), '');
  });
});

test('what a rolled back design may leave stops nobody, kind by kind', async () => {
  await withHarness('after-roll-back-kinds', async (harness) => {
    const other = harness.otherCompany!;
    const v1A = await live(harness);
    const v1B = await live(other);
    for (const [what, definition] of [
      ['a number', design([weight])],
      ['a choice field', design([gate('Open', 'Shut')])],
      ['a field no two records share', design([badge])],
    ] as const) {
      await liveThenRolledBack(harness, definition, v1A);
      for (const company of [harness, other])
        assert.equal(
          await check(company),
          '',
          `${what} that was rolled back stops a company`,
        );
    }
    assert.equal(await change(other, design([note]), v1B), 'ACCEPTED');
    assert.equal(await change(harness, design([memo]), v1A), 'ACCEPTED');
  });
});

test('a rolled back design that made a live field searchable stops nobody', async () => {
  await withHarness('after-roll-back-search', async (harness) => {
    const other = harness.otherCompany!;
    // A search key holds twelve fields: the last of these is cut from it.
    const many = Array.from({ length: 13 }, (_, index) => ({
      local: `text_${String(index)}`,
      label: `Text ${String(index)}`,
      type: textType(20),
    }));
    const ordered = (last: number) =>
      design(many, (fields) => {
        for (const [index, field] of fields.slice(-13).entries())
          field.orderKey = index === 12 ? last : 1_000 + 10 * index;
      });
    const hidden = ordered(1_120);
    const first = ordered(1_005);
    const v1A = await live(harness, hidden);
    const liveB = await live(other, hidden);
    const gone = await liveThenRolledBack(harness, first, v1A);
    // No new name: only the shared search key grew.
    assert.equal(
      masterTarget(gone).searchKey!.segments.length,
      masterTarget(v1A).searchKey!.segments.length + 1,
    );
    for (const company of [harness, other])
      assert.equal(
        await check(company),
        '',
        'a segment only a rolled back design has stops a company',
      );
    assert.equal(
      await change(
        other,
        design([weight, ...many], (fields) => {
          for (const [index, field] of fields.slice(-13).entries())
            field.orderKey = 1_000 + 10 * index;
        }),
        liveB,
      ),
      'ACCEPTED',
    );
  });
});

test('a record type that was rolled back stops nobody, and its name is taken', async () => {
  await withHarness('after-roll-back-type', async (harness) => {
    const other = harness.otherCompany!;
    const emptyOf = async (company: Harness) => {
      const empty = await stage(company, inV6(emptyModuleDefinition()), null);
      await goLive(company, empty);
      return empty;
    };
    const emptyA = await emptyOf(harness);
    const emptyB = await emptyOf(other);
    await liveThenRolledBack(harness, design([memo]), emptyA);
    for (const company of [harness, other])
      assert.equal(
        await check(company),
        '',
        'a rolled back record type stops a company',
      );
    // The same record types with one more field: their tables are kept as they
    // are (people may have used them), so another label is asked for.
    assert.match(
      await change(harness, design([memo, weight]), emptyA),
      /^INERT_STORAGE_CONFLICT: a design that was live before .*another label/u,
    );
    // The very same design again is taken over.
    assert.equal(await change(other, design([memo]), emptyB), 'ACCEPTED');
    assert.equal(await check(harness), '');
  });
});

test('a new design that gives a rolled back field another shape is refused in words', async () => {
  await withHarness('after-roll-back-reuse', async (harness) => {
    const other = harness.otherCompany!;
    const v1A = await live(harness);
    const v1B = await live(other);
    await liveThenRolledBack(
      harness,
      design([memo, gate('Open', 'Shut'), badge]),
      v1A,
    );
    const words =
      /^INERT_STORAGE_CONFLICT: a design that was live before .*another label/u;
    for (const [what, definition] of [
      ['another type', design([{ ...memo, type: decimalType }])],
      ['other options', design([gate('Open', 'Ajar')])],
      [
        'no uniqueness',
        design([badge], (fields) => {
          delete fields.at(-1)!.businessKey;
        }),
      ],
    ] as const)
      for (const [company, parent] of [
        [harness, v1A],
        [other, v1B],
      ] as const)
        assert.match(
          await change(company, definition, parent),
          words,
          `a rolled back field with ${what} was not refused in words`,
        );
    assert.equal(await check(harness), '');
    // The same shape again is taken over.
    assert.equal(
      await change(harness, design([gate('Open', 'Shut'), memo]), v1A),
      'ACCEPTED',
    );
  });
});

test('a required column a rolled back design left is refused and named', async () => {
  await withHarness('after-roll-back-required', async (harness) => {
    const other = harness.otherCompany!;
    const empty = async (company: Harness) => {
      const staged = await stage(company, inV6(emptyModuleDefinition()), null);
      await goLive(company, staged);
      return staged;
    };
    const emptyA = await empty(harness);
    const emptyB = await empty(other);
    await liveThenRolledBack(
      harness,
      design([{ ...memo, required: true }]),
      emptyA,
    );
    assert.equal(await check(harness), '');
    // The other company brings the same record type without that field: every
    // save of it would be refused by the column.
    assert.match(
      await change(other, design([note]), emptyB),
      /^INERT_STORAGE_CONFLICT: a design that was live before .*another label/u,
      'a required column every live save leaves empty was accepted',
    );
    // The same with the field, optional there: a save without it is refused.
    assert.match(
      await change(other, design([memo]), emptyB),
      /^INERT_STORAGE_CONFLICT: a design that was live before .*another label/u,
      'a field that is optional here and required in the table was accepted',
    );
  });
});

test('a leftover changed since is refused, and only its own company reads the release', async () => {
  await withHarness('after-roll-back-changed', async (harness) => {
    const other = harness.otherCompany!;
    const v1A = await live(harness);
    const v1B = await live(other);
    const gone = await liveThenRolledBack(harness, design([weight]), v1A);
    const name = masterTarget(gone).physicalTableName;
    const column = columnOf(gone, 'weight');
    await harness.admin.query(
      `ALTER TABLE ${tableOf(gone)} ALTER COLUMN "${column}" TYPE numeric(20, 2)`,
    );
    const own = await check(harness);
    assert.match(
      own,
      new RegExp(`surplus managed column ${name}\\.${column}`, 'u'),
      'a leftover that is no longer what the design declared was accepted',
    );
    assert.ok(own.includes(gone.release), 'the own release is not named');
    const theirs = await change(other, design([note]), v1B);
    assert.match(theirs, /^CATALOG_DRIFT: /u);
    assert.ok(
      theirs.includes('a release of another company that was live before'),
      theirs,
    );
    assert.ok(
      !theirs.includes(gone.release),
      "another company's release is named to this one",
    );
  });
});

test("a live field's choices a rolled back design widened are refused and named", async () => {
  await withHarness('after-roll-back-widened', async (harness) => {
    const v1 = await live(harness, design([gate('Open', 'Shut')]));
    const gone = await liveThenRolledBack(
      harness,
      design([gate('Open', 'Shut', 'Ajar')]),
      v1,
    );
    const drift = await check(harness);
    assert.match(
      drift,
      /altered managed constraint /u,
      "a live field's own rule a rolled back design changed was accepted",
    );
    assert.ok(drift.includes(gone.release), drift);
  });
});

test('a live required field a rolled back design made optional stops nobody', async () => {
  await withHarness('after-roll-back-relaxed', async (harness) => {
    const needed = { ...note, required: true };
    const v1 = await live(harness, design([needed]));
    const optional = design([needed], (fields) => {
      fields.at(-1)!.presence = 'optional';
    });
    await liveThenRolledBack(harness, optional, v1);
    assert.equal(
      await check(harness),
      '',
      'a field made optional and rolled back stops its company',
    );
    assert.equal(
      await change(harness, design([needed, weight]), v1),
      'ACCEPTED',
    );
  });
});

test('a rule a rolled back design left on a field that is live is refused', async () => {
  await withHarness('after-roll-back-rule', async (harness) => {
    const other = harness.otherCompany!;
    const v1A = await live(harness);
    const v1B = await live(other);
    await liveThenRolledBack(harness, design([badge]), v1A);
    // Badge without its uniqueness, live in the other company. A preparation
    // refuses to come to this, so the release is pointed at directly.
    const plain = design([badge], (fields) => {
      delete fields.at(-1)!.businessKey;
      fields.at(-1)!.collation = 'binary';
    });
    await goLive(other, await stage(other, plain, v1B.compiled));
    assert.match(
      await check(other),
      /surplus managed index /u,
      'a unique index that refuses live saves was accepted',
    );
  });
});

test("a live design's own objects are never explained by a rolled back one", async () => {
  await withHarness('after-roll-back-live-objects', async (harness) => {
    const other = harness.otherCompany!;
    const v1A = await live(harness, design([badge, note]));
    const liveB = await live(other, design([badge, note]));
    const gone = await liveThenRolledBack(
      harness,
      design([badge, note, memo]),
      v1A,
    );
    assert.equal(await check(other), '');
    const table = tableOf(gone);
    const name = masterTarget(gone).physicalTableName;
    const noteColumn = columnOf(liveB, 'note');

    await harness.admin.query(
      `ALTER TABLE ${table} ALTER COLUMN "${noteColumn}" SET NOT NULL`,
    );
    assert.match(
      await check(other),
      new RegExp(`altered managed column ${name}\\.${noteColumn}`, 'u'),
      'a tightened live column was accepted',
    );
    await harness.admin.query(
      `ALTER TABLE ${table} ALTER COLUMN "${noteColumn}" DROP NOT NULL`,
    );
    assert.equal(await check(other), '');

    // The search key without Note, which is live.
    const key = masterTarget(gone).searchKey!;
    const rebuild = (segments: typeof key.segments) =>
      harness.admin.query(
        `ALTER TABLE ${table} DROP COLUMN "${key.physicalName}",
           ADD COLUMN "${key.physicalName}" text COLLATE "C" GENERATED ALWAYS AS (${searchKeyExpressionSql(segments, (item) => `"${item}"`)}) STORED`,
      );
    await rebuild(
      key.segments.filter((segment) => segment.sourceColumn !== noteColumn),
    );
    assert.match(
      await check(other),
      new RegExp(`altered managed column ${name}\\.${key.physicalName}`, 'u'),
      'a search key that misses a live field was accepted',
    );
  });
});
