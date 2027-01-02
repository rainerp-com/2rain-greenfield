/** CODE-READ-1: a query in a design of made-up types: saved, read by its
 * approver, taken off, and beside roles that do not see everything. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';

import {
  AuthoredLogicBlockSchema,
  companyQueries,
  companyQueryOffers,
  companyQuerySourceOffers,
  companyQueryProblem,
  engineCatalogue,
  enginesInUse,
  parseNormalizedApplicationPackageJson,
  type LogicBlockDefinition,
} from '../../packages/canonical-model/src/index.js';
import { companyQueryLabels } from '../../packages/canonical-model/src/company-query.js';
import {
  applyCustomizationPatches,
  compileInSandbox,
  customizationTargets,
  CustomizationPatchSchema,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  logicBlockForm,
  logicBlockFromForm,
  serializeRelease,
} from '../../packages/customization/src/index.js';
import { companyQuerySummary } from '../../packages/customization/src/logic-block-review.js';
import { relationLabels } from '../../packages/customization/src/relation-labels.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { releaseLogicBlockIssues } from '../../packages/postgres-provider/src/logic-block-runtime.js';
import { FIRINGS, HEAT, woodByKiln } from '../helpers/company-query-engine.js';
import { scriptedDrafter } from '../helpers/drafting-kind-choice.js';
import {
  coldKilns,
  dearSkiffs,
  hideWorth,
  ownSkiffs,
  ownWorth,
  QUERIES,
  trades,
  tradesRelease,
} from '../helpers/company-query-fixture.js';
import '../helpers/company-code-here.js';

test('two queries of two trades stand in a design, and both plans hold', () => {
  const { authored, said } = trades(...QUERIES());
  assert.equal(said, null);
  // As it is drafted, and as a release stores it.
  const stored = tradesRelease(...QUERIES()) as {
    applications: { normalizedDefinitionBytesBase64: string }[];
  };
  const release = parseNormalizedApplicationPackageJson(
    Buffer.from(
      stored.applications.at(-1)!.normalizedDefinitionBytesBase64,
      'base64',
    ),
  );
  for (const definition of [authored, release]) {
    const queries = companyQueries(definition);
    assert.deepEqual(
      queries.ids.map((id) => [id, typeof queries.of(id)]),
      [
        ['cold-kilns', 'object'],
        ['dear-skiffs', 'object'],
        ['my-dear-skiffs', 'object'],
      ],
      queries.ids.map((id) => String(queries.of(id))).join(' | '),
    );
  }
});

test('a query does not stop a role from being kept to less, nor the other way round', () => {
  for (const reads of [hideWorth, ownSkiffs]) {
    assert.equal(trades(...QUERIES(), reads).said, null);
    assert.equal(trades(reads, ...QUERIES()).said, null);
  }
});

test('the approver reads every list, field, question and limit by its name', () => {
  const { authored } = trades(...QUERIES());
  const names = companyQueryLabels(authored, relationLabels(authored));
  const words = (block: LogicBlockDefinition) =>
    companyQuerySummary(block as never, names).join('\n');
  const kilns = words(coldKilns());
  for (const part of [
    'the records of Kilns (northstar.app:query.custom_kilns_list)',
    'Last fired (northstar.app:field.custom_kilns_last_fired)',
    'only where Answer (northstar.app:field.custom_firing_requests_answer) is Refused',
    'at most 500 rows, more is refused',
    'Today (today) is the company’s own day; nobody is asked.',
    'asks for Cold for more than (days) (longerThan); it starts as 20.',
    'Who may not see one of these lists, fields or links gets no answer',
    'It changes nothing',
    '  | return { cold: cold.sort((a, b) => b.days - a.days) };',
  ])
    assert.ok(kilns.includes(part), `${part}\n${kilns}`);
  assert.doesNotMatch(kilns, /cannot read other records/u);
  assert.match(
    words(dearSkiffs()),
    /Keeper \(northstar\.app:relation\.custom_skiffs_keeper\), what it is called/u,
  );
  assert.match(
    words(dearSkiffs(true)),
    /for a person who sees only their own records, worked out from those alone/u,
  );
});

test('a query is taken off, and the last one leaves nothing behind', () => {
  const off = (logicBlockId: string) => ({
    kind: 'removeCompanyRule',
    logicBlockId,
  });
  const saved = { kind: 'saveLogicBlock', block: coldKilns() };
  const { authored, said } = trades(saved, off('cold-kilns'));
  assert.equal(said, null);
  assert.ok(!('logicBlocks' in authored));
  assert.match(
    String(trades(off('cold-kilns')).said),
    /no company rule, query, drawing or calculation cold-kilns/u,
  );
});

test('a query never turns into a calculation that somebody saves by', () => {
  const { looksUp, ...rest } = coldKilns();
  void looksUp;
  const plain = {
    ...rest,
    inputs: rest.inputs.slice(0, 2),
    body: 'return { cold: [] };',
    examples: [
      {
        label: 'Nothing',
        input: { today: '2026-06-30', longerThan: 20 },
        output: { cold: [] },
      },
    ],
  };
  assert.match(
    String(
      trades(
        { kind: 'saveLogicBlock', block: coldKilns() },
        { kind: 'saveLogicBlock', block: plain },
      ).said,
    ),
    /is a query already/u,
  );
});

test('the form, the assistant and the stored member are one and the same query', async () => {
  const { compiled, ...block } = dearSkiffs(true);
  void compiled;
  const member = { kind: 'saveLogicBlock', block };
  assert.deepEqual(logicBlockFromForm(logicBlockForm(block)), member);
  const { authored } = trades();
  const targets = customizationTargets(authored as never);
  const drafted = await draftPatchFromRequest(
    scriptedDrafter([
      () => ({
        toolCalls: [{ name: DRAFT_CUSTOMIZATION_TOOL, input: member }],
      }),
    ]),
    'Which skiffs cost more to repair than they are worth?',
    targets,
  );
  assert.equal(drafted.status, 'parsed', JSON.stringify(drafted).slice(0, 500));
  assert.deepEqual((drafted as { patch: unknown }).patch, member);
});

test('the assistant is told lists, fields, choices and links by name, and no value of a record', () => {
  const offers = companyQueryOffers(
    trades().authored,
    relationLabels(trades().authored),
  );
  const kilns = offers.find(({ label }) => label === 'Kilns')!;
  assert.deepEqual(
    kilns.fields.map(({ label, fills, choices }) => [
      label,
      fills,
      choices?.map((one) => one.label),
    ]),
    [
      ['Name', 'text', undefined],
      ['Kind', 'text', ['Gas', 'Wood']],
      ['Last fired', 'date', undefined],
      // What an engine declares of a kiln stands among its fields.
      ['Heat now', 'integer', undefined],
    ],
  );
  const skiffs = offers.find(({ label }) => label === 'Skiffs')!;
  assert.deepEqual(
    skiffs.links.map(({ label, to }) => [label, to]),
    [['Keeper', 'northstar.app:entity.party']],
  );
});

test('a company rule is written by neither the form nor the assistant', () => {
  const block = {
    ...coldKilns(),
    uses: [
      {
        entityId: 'northstar.app:entity.custom_kilns',
        inputs: [],
        sets: [],
        guards: [],
        proposes: {},
      },
    ],
  };
  assert.equal(AuthoredLogicBlockSchema.safeParse(block).success, false);
});

test('a query reads an engine’s rows and figures as declared, and never another query', () => {
  const save = (block: LogicBlockDefinition) => ({
    kind: 'saveLogicBlock',
    block,
  });
  const { authored } = trades(...QUERIES(), save(woodByKiln(true)));
  const queries = companyQueries(authored);
  // QUERY-FIGURES-1: both are in use by it alone: no list, page or workflow has
  // them here, and an engine's reader looks for what it is asked among these.
  const before = enginesInUse(trades(...QUERIES()).authored);
  const used = enginesInUse(authored);
  assert.deepEqual(
    used?.figures.map(({ figureId }) => figureId),
    [...(before?.figures ?? []).map(({ figureId }) => figureId), HEAT],
    'the figure a query reads is not in use',
  );
  const rowsOf = (one: typeof before) =>
    (one?.sources ?? []).map(({ sourceId }) => sourceId).sort();
  assert.deepEqual(
    rowsOf(used),
    [...rowsOf(before), FIRINGS].sort(),
    'the rows a query reads are not in use',
  );
  const plan = queries.of('wood-and-cost');
  assert.ok(typeof plan === 'object', String(plan));
  // What it rests on holds what the engine's rows, column and figure rest on.
  assert.deepEqual(plan.rests.queryIds, [
    'northstar.app:query.custom_kilns_list',
  ]);
  assert.ok(
    plan.rests.fieldIds.includes('northstar.app:field.custom_skiffs_worth'),
  );
  // What a column hands on beside itself counts as named: its unit, its name.
  for (const kept of ['unit', 'title'] as const) {
    const more = companyQueries(
      trades(save(woodByKiln(false, kept))).authored,
    ).of(`wood-${kept}-kept`);
    assert.ok(typeof more === 'object', String(more));
    assert.ok(
      more.rests.fieldIds.includes('northstar.app:field.custom_skiffs_worth'),
      `what a column hands on, its ${kept}, rests on nothing`,
    );
  }
  const change = (at: number, column: unknown) => {
    const block = structuredClone(woodByKiln()) as unknown as {
      looksUp: { reads: { columns: unknown[] }[] };
    };
    block.looksUp.reads[0]!.columns[at] = column;
    return companyQueryProblem(authored, block as never);
  };
  assert.match(
    String(change(2, { key: 'unit', of: 'acme.pottery:column.unit' })),
    /whose unit can differ from row to row; read it beside it/u,
  );
  assert.match(
    String(change(1, { key: 'wood', of: 'acme.pottery:column.gone' })),
    /does not have/u,
  );
  const read = companyQuerySummary(
    woodByKiln() as never,
    companyQueryLabels(authored, relationLabels(authored)),
  ).join('\n');
  assert.match(
    read,
    /the rows of Firings \(acme\.pottery:source\.firings\): Kiln .*; Wood .*; Wood [^;]*, its unit/u,
  );
  // The catalogue holds the queries and the engine's rows, each once.
  const catalogue = engineCatalogue(authored);
  const { sources, problems } = catalogue;
  // What is offered to read: the engine's rows, never another query, and no
  // value of a kind a program has no input for.
  const firings = sources.get('acme.pottery:source.firings')!;
  const offered = companyQuerySourceOffers({
    ...catalogue,
    sources: new Map([
      ...sources,
      [
        firings.sourceId,
        {
          ...firings,
          columns: firings.columns.map((column, at) =>
            at === 2
              ? { ...column, value: { kind: 'picture' } as never }
              : column,
          ),
        },
      ],
    ]),
  });
  assert.deepEqual(
    offered
      .filter(({ source }) => !source.startsWith('northstar.'))
      .map(({ source, columns }) => [source, columns.length]),
    [['acme.pottery:source.firings', firings.columns.length - 1]],
  );
  assert.deepEqual(problems, []);
  assert.deepEqual(
    [...sources.keys()].filter((id) => /^(?:company|acme)/u.test(id)),
    [
      'acme.pottery:source.firings',
      'company.query:source.cold-kilns',
      'company.query:source.dear-skiffs',
      'company.query:source.my-dear-skiffs',
      'company.query:source.wood-and-cost',
    ],
  );
});

test('an upgrade that takes away a field a query reads goes through; the query goes idle, and Customize says so', async () => {
  const path = 'apps/web/release/app.authored.json';
  const target = JSON.parse(readFileSync(path, 'utf8')) as Record<
    'fields' | 'queries',
    Record<string, unknown>[]
  >;
  const ITEMS = 'northstar.app:query.item_list';
  const GONE = 'northstar.app:field.item_glaze';
  // What the company had: our items with one field more.
  const source = structuredClone(target);
  source.fields.push({
    ...source.fields.find(
      ({ fieldId }) => fieldId === 'northstar.app:field.item_sku',
    ),
    fieldId: GONE,
    label: 'Glaze',
  });
  const items = source.queries.find(({ queryId }) => queryId === ITEMS)!;
  const selections = items.selections as { field: { targetId: string } }[];
  selections.push({
    ...selections[0]!,
    field: { ...selections[0]!.field, targetId: GONE },
  });
  const block = JSON.parse(
    JSON.stringify(ownWorth())
      .replaceAll('northstar.app:query.custom_skiffs_list', ITEMS)
      .replaceAll('northstar.app:field.custom_skiffs_worth', GONE)
      .replaceAll(
        'northstar.app:entity.custom_skiffs',
        'northstar.app:entity.item',
      ),
  ) as LogicBlockDefinition;
  const tip = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  ).application;
  const done = await compileInSandbox({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      path,
      'northstar.app:package.application',
    ),
    base: target,
    chain: [CustomizationPatchSchema.parse({ kind: 'saveLogicBlock', block })],
    origins: [{ patchId: '1', differentBase: true, parent: source }],
    tip: serializeRelease(tip),
    upgradeBaseRoot: tip.compiled.releaseRoot,
  } as never);
  assert.equal(done.status, 'compiled', JSON.stringify(done).slice(0, 600));
  const { authored } = applyCustomizationPatches(target as never, [
    { kind: 'saveLogicBlock', block } as never,
  ]) as unknown as { authored: never };
  assert.equal(typeof companyQueries(authored).of('my-worth'), 'string');
  const targets = customizationTargets(authored);
  assert.deepEqual(targets.idlePrograms, ['my-worth']);
  assert.equal(
    customizationTargets(trades(...QUERIES()).authored as never).idlePrograms,
    undefined,
  );
});

test('a query whose example fails stops no release; a calculation still does', async () => {
  const wrong = (block: LogicBlockDefinition) => ({
    logicBlocks: [
      {
        ...block,
        examples: [{ ...block.examples[0]!, output: { all: [], charge: 1 } }],
      },
    ],
  });
  assert.deepEqual(await releaseLogicBlockIssues(wrong(ownWorth())), []);
  const { looksUp, ...calculation } = ownWorth();
  assert.ok(looksUp);
  assert.equal(
    (await releaseLogicBlockIssues(wrong(calculation as never))).length,
    1,
  );
});
