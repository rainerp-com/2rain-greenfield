// postgres-suite: postgres-386 (estimate 267 s)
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
  decimalType,
  emptyModuleDefinition,
  goLive,
  goLiveThroughAttempt,
  liveThenRolledBack,
  masterTarget,
  prepare,
  projectionPayload,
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

const due: FieldSpec = {
  local: 'due',
  label: 'Due at',
  type: {
    kind: 'dateTimeFieldType',
    precision: 'millisecond',
    schemaVersion: FIXTURE_LANGUAGE_VERSION,
    timezoneSemantics: 'utcInstant',
  },
};
/** The master as a company's own record type: only one holds a date-time. */
const own = (definition: Record<string, unknown>): Record<string, unknown> =>
  JSON.parse(
    JSON.stringify(definition).replaceAll(
      ':entity.master',
      ':entity.custom_master',
    ),
  ) as Record<string, unknown>;
/** `design` with a date-time field: nine columns, one check, one index. */
const withDue = (more: readonly FieldSpec[] = []): Record<string, unknown> => ({
  ...design([due, ...more]),
  dateTimeFields: [
    {
      schemaVersion: LANGUAGE_VERSIONS.v6,
      fieldId: `${FIXTURE_IDS.namespace}:field.master_due`,
      entityId: FIXTURE_IDS.entityIds.parent,
      logicalType: 'dateTime',
      zoneSource: { kind: 'perRecordIana', version: 'v1' },
    },
  ],
});

/** `design` with an optional link from a role record to another master. */
function withLink(
  target: string = FIXTURE_IDS.entityIds.parent,
): Record<string, unknown> {
  const definition = design([]) as { relations: Record<string, unknown>[] };
  definition.relations.push({
    ...definition.relations[0],
    orderKey: 20,
    ownership: 'reference',
    relationId: `${FIXTURE_IDS.namespace}:relation.master_role_second`,
    required: false,
    targetEntity: {
      ...(definition.relations[0]!.targetEntity as Record<string, unknown>),
      targetId: target,
    },
  });
  return definition as unknown as Record<string, unknown>;
}
const relationsOf = (staged: Staged): number =>
  projectionPayload<StorageTargetPayloadV1>(
    staged.compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  ).relations.length;

/** The choice rule of Gate: its name and its column. */
function gateCheck(staged: Staged): { check: string; column: string } {
  const column = columnOf(staged, 'gate');
  const rule = masterTarget(staged).checkConstraints.find((item) =>
    item.canonicalFieldId.endsWith('field.master_gate'),
  )!;
  return { check: rule.physicalName, column };
}
/** That rule as the database holds it. */
const gateRule = async (harness: Harness, staged: Staged): Promise<string> =>
  (
    await harness.admin.query<{ rule: string }>(
      `SELECT pg_get_constraintdef(oid) AS rule FROM pg_constraint
        WHERE conname = $1`,
      [gateCheck(staged).check],
    )
  ).rows[0]!.rule;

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

// ROLLBACK-DRIFT-2 slice 2 (review D1): the check that ties a date-time
// field's columns together lists them in the database's own order.
test('a rolled back date-time field stops nobody, on a live type and with its type', async () => {
  await withHarness('after-roll-back-due', async (harness) => {
    const other = harness.otherCompany!;
    const v1A = await live(harness, own(design([])));
    const v1B = await live(other, own(design([])));
    await liveThenRolledBack(harness, own(withDue()), v1A);
    for (const company of [harness, other])
      assert.equal(
        await check(company),
        '',
        'a rolled back date-time field stops a company',
      );
    assert.equal(await change(other, own(design([note])), v1B), 'ACCEPTED');
    assert.equal(await change(harness, own(design([memo])), v1A), 'ACCEPTED');
  });
  await withHarness('after-roll-back-due-type', async (harness) => {
    const other = harness.otherCompany!;
    const emptyOf = async (company: Harness) => {
      const empty = await stage(company, inV6(emptyModuleDefinition()), null);
      await goLive(company, empty);
      return empty;
    };
    const emptyA = await emptyOf(harness);
    const emptyB = await emptyOf(other);
    await liveThenRolledBack(harness, own(withDue()), emptyA);
    for (const company of [harness, other])
      assert.equal(
        await check(company),
        '',
        'a rolled back record type with a date-time field stops a company',
      );
    assert.equal(await change(other, own(withDue()), emptyB), 'ACCEPTED');
    assert.equal(await change(harness, own(withDue()), emptyA), 'ACCEPTED');
  });
});

test('a rolled back link stops nobody', async () => {
  await withHarness('after-roll-back-link', async (harness) => {
    const other = harness.otherCompany!;
    const v1A = await live(harness);
    const v1B = await live(other);
    const gone = await liveThenRolledBack(harness, withLink(), v1A);
    // One more foreign key than the design that is live again.
    assert.equal(relationsOf(gone), relationsOf(v1A) + 1);
    for (const company of [harness, other])
      assert.equal(
        await check(company),
        '',
        'a rolled back link stops a company',
      );
    assert.equal(await change(other, design([note]), v1B), 'ACCEPTED');
    // Slice 4: the same link to another record type would read the kept IDs as
    // records of that type.
    assert.match(
      await change(harness, withLink(FIXTURE_IDS.entityIds.child), v1A),
      /^INERT_STORAGE_CONFLICT: a design that was live before .*another label/u,
      'a link came back to another record type',
    );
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
      await change(other, design([]), emptyB),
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
      !theirs.includes(gone.release),
      "another company's release is named to this one",
    );
    assert.ok(
      theirs.includes('a release of another company that was live before'),
      theirs,
    );
  });
});

// ROLLBACK-DRIFT-2 slice 3 (review N4): "Roll back" of an added choice, or of
// a stage (a lifecycle's stages are the choices of its status field), leaves
// the choice in the shared database rule. The release's own plan explains it.
test('a choice added to a live list and rolled back stops nobody', async () => {
  await withHarness('after-roll-back-widened', async (harness) => {
    const other = harness.otherCompany!;
    const v1A = await live(harness, design([gate('Open', 'Shut')]));
    const v1B = await live(other, design([gate('Open', 'Shut')]));
    const gone = await liveThenRolledBack(
      harness,
      design([gate('Open', 'Shut', 'Ajar')]),
      v1A,
    );
    for (const company of [harness, other])
      assert.equal(
        await check(company),
        '',
        'a choice that was taken back stops a company',
      );
    assert.equal(
      await change(other, design([gate('Open', 'Shut'), note]), v1B),
      'ACCEPTED',
    );
    // The next choice of the same list, in each company: the choice taken
    // back stays in the shared rule beside it, nothing is narrowed.
    assert.equal(
      await change(harness, design([gate('Open', 'Shut', 'Bolted')]), v1A),
      'ACCEPTED',
      'after a choice was taken back the list takes no other choice',
    );
    const admitted = await gateRule(harness, gone);
    for (const option of ['open', 'shut', 'ajar', 'bolted'])
      assert.ok(admitted.includes(`gate_${option}`), admitted);
    for (const company of [harness, other])
      assert.equal(await check(company), '');
  });
});

test('a list that lost two choices, then the field itself, stops nobody', async () => {
  await withHarness('after-roll-back-twice', async (harness) => {
    const other = harness.otherCompany!;
    const v0A = await live(harness);
    const v0B = await live(other);
    // Gate goes live, two choices come and go one after the other, and then
    // the field itself is taken back. The rule holds all four choices, which
    // no single release declared.
    const list = await stage(
      harness,
      design([gate('Open', 'Shut')]),
      v0A.compiled,
    );
    await recordSwitched(
      harness,
      (await goLiveThroughAttempt(harness, list)).generationId,
    );
    for (const added of ['Ajar', 'Bolted'])
      await liveThenRolledBack(
        harness,
        design([gate('Open', 'Shut', added)]),
        list,
      );
    await goLive(harness, v0A);
    for (const company of [harness, other])
      assert.equal(
        await check(company),
        '',
        'a list that lost two choices and then its field stops a company',
      );
    assert.equal(await change(other, design([note]), v0B), 'ACCEPTED');
    // The field again with its first two choices: the stored rule has others,
    // and records may hold them, so another label is asked for.
    assert.match(
      await change(harness, design([gate('Open', 'Shut')]), v0A),
      /^INERT_STORAGE_CONFLICT: a design that was live before .*another label/u,
      'a field came back over a rule with choices it does not have',
    );
    // A choice nobody ever declared, in the same leftover rule: refused.
    const { check: rule, column } = gateCheck(list);
    await harness.admin.query(
      `ALTER TABLE ${tableOf(list)} DROP CONSTRAINT "${rule}",
         ADD CONSTRAINT "${rule}" CHECK ("${column}" IN (
           '${FIXTURE_IDS.namespace}:option.gate_open',
           '${FIXTURE_IDS.namespace}:option.gate_painted',
           '${FIXTURE_IDS.namespace}:option.gate_shut')) NOT VALID`,
    );
    assert.match(
      await check(other),
      /surplus managed constraint /u,
      'a leftover rule with a choice no release had was accepted',
    );
  });
});

test('a choice rule no stored plan explains is refused, wider or narrower', async () => {
  await withHarness('after-roll-back-rule-drift', async (harness) => {
    const other = harness.otherCompany!;
    // Two choices, then three: the first release is past, the second live.
    const two = await live(harness, design([gate('Open', 'Shut')]));
    const three = await stage(
      harness,
      design([gate('Open', 'Shut', 'Ajar')]),
      two.compiled,
    );
    await recordSwitched(
      harness,
      (await goLiveThroughAttempt(harness, three)).generationId,
    );
    const liveB = await live(other, design([]));
    await liveThenRolledBack(
      harness,
      design([gate('Open', 'Shut', 'Ajar', 'Bolted')]),
      three,
    );
    assert.equal(await check(harness), '');
    const ruled = async (...options: readonly string[]) => {
      const { check: rule, column } = gateCheck(three);
      await harness.admin.query(
        `ALTER TABLE ${tableOf(three)} DROP CONSTRAINT "${rule}",
           ADD CONSTRAINT "${rule}" CHECK ("${column}" IN (${options
             .map(
               (option) =>
                 `'${FIXTURE_IDS.namespace}:option.gate_${option.toLowerCase()}'`,
             )
             .toSorted()
             .join(', ')})) NOT VALID`,
      );
    };
    // As the check writes it: accepted, so the two refusals below are of the
    // choices and not of the spelling.
    await ruled('Open', 'Shut', 'Ajar', 'Bolted');
    assert.equal(await check(harness), '');
    await ruled('Open', 'Shut', 'Ajar', 'Painted');
    for (const company of [harness, other])
      assert.match(
        await check(company),
        /(?:altered|surplus) managed constraint /u,
        'a choice no release ever had was accepted in the rule',
      );
    assert.match(
      await change(other, design([note]), liveB),
      /^CATALOG_DRIFT: /u,
    );
    // The rule of the older release, without a choice that is live.
    await ruled('Open', 'Shut');
    assert.match(
      await check(harness),
      /altered managed constraint /u,
      'a rule that refuses a live choice was accepted',
    );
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
