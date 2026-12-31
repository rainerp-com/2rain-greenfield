/**
 * REPORT-TWO-1, without a database, on record types made up for it: the form
 * gives back what was saved, the assistant drafts the same member, what does
 * not go together is refused in words, a report on one side keeps its bytes,
 * and a figure of a statement stands on one of the two sides.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  sourceReportChoices,
  sourceReportEditor,
  sourceReportSubmission,
} from '../../apps/web/src/customize-source-report.js';
import {
  ACCOUNT_KINDS,
  BOOKS_COLUMNS,
  BOOKS_LINES_SOURCE,
  BOOKS_WHEN_PAID_SOURCE,
  GOODS_CHOICE,
} from '../../packages/canonical-model/src/books-sources.js';
import { reportDigest } from '../../packages/canonical-model/src/declared-report.js';
import {
  BESIDE_SURFACE_READER,
  usesTwoSides,
} from '../../packages/canonical-model/src/source-beside.js';
import {
  lessThat,
  percentOf,
} from '../../packages/canonical-model/src/source-beside-read.js';
import {
  sourceReportProblem,
  type SourceReportChoices,
} from '../../packages/canonical-model/src/source-report.js';
import { sourceReportWords } from '../../packages/canonical-model/src/source-report-words.js';
import type { ReportBody } from '../../packages/canonical-model/src/schemas.js';
import {
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  READY_SOURCE_REPORTS,
  sourceReportTargets,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { sourceReportRows } from '../../packages/runtime/src/source-report.js';
import { historyRelease } from '../helpers/change-history-fixture.js';
import { groupOf } from '../../packages/postgres-provider/src/ledger-groups.js';
import { holdsClosedPart } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { choosesKinds, kindChoice } from '../helpers/drafting-kind-choice.js';
import {
  baseAuthored,
  booksChain,
  type Json,
} from '../helpers/monthly-books-designs.js';
import {
  sentForm,
  sourceReportPatch,
} from '../helpers/source-report-designs.js';
import {
  AUTHORED,
  COUNTED,
  field,
  itself,
  ledTo,
  list,
  PLANNED,
  records,
  TYPES,
} from '../helpers/two-sides-design.js';

/** The ready reports as they were stored before a second side was known. */
const BEFORE: readonly string[] = [
  // CURRENCY-1: the cash flow counts what lines are worth at home, exchange apart.
  '520fe3e1c4face33e8a33f268310196973a8d7c718fce5c1652abad083d94975',
  // CASH-BASIS-1's two, as batch 288 has them.
  '786b9ea2577b21eb88c75dfeafdc1e1363f712e8090ef4a9d701053f5cac1f1b',
  '913305b6eeaecab2ef5a730e2dbce936e6628c43bf4a6a4df5451cfcc009e0fb',
  // TAX-BOXES-1: the tax form.
  '12c6135217dcb605549c7911784144dcfbfc4ce50ebf83ddf78923c75b186687',
  // TOGETHER-1's four, as batch 296 has them.
  '3b7f39577c0cdd04848cf541f36b892f312b28929053aed04a33e239e917dbc6',
  '4104b2a759aa41ec43a66a7aa847cdded3dfae83f333d6fcd6000c159680b928',
  'ca68805a09c140d4e72042cee64bf55221689ad3909f50d1d2c156092821a6fd',
  '9966bdcaf1dd673953604a2280582492c1f3a8fda5a06ff50c779b81fb66322f',
  'a0d4bd616f5eb8258e66bf360613cad2e9f06ac26fde593e61ead6a1a30f28b8',
  '40413a12e38eeb095f025864edb76262b509bf1d32f25cdf8d21fbbb3541155d',
];
const targets = () => sourceReportTargets(AUTHORED as never);
const bodyOf = (report: Json) =>
  report.body as { engine: SourceReportChoices } & ReportBody;
const problem = (choices: SourceReportChoices) =>
  sourceReportProblem(choices, (id) => targets().sources.of(id));

void test('what was saved is what the form shows and sends again', () => {
  for (const [report, local] of [
    [COUNTED, 'own_tally'],
    [PLANNED, 'voyage'],
  ] as const) {
    const { sources, hosts } = targets();
    const host = hosts.find((one) => one.source.listSurfaceId === list(local))!;
    const { engine } = bodyOf(report);
    const [source, beside] = [
      sources.of(engine.sourceId)!,
      sources.of(engine.beside!.sourceId)!,
    ];
    const form = sentForm(
      sourceReportEditor(host, source, {
        label: 'Again',
        choices: engine,
        beside,
      }),
    );
    assert.deepEqual(sourceReportChoices(source, form, beside), engine);
    assert.equal(problem(engine), null);
  }
});

void test('a second side is chosen on the form and can be taken off again', () => {
  const { sources, hosts } = targets();
  const host = hosts.find(
    (one) => one.source.listSurfaceId === list('voyage'),
  )!;
  const source = sources.of(records('voyage'))!;
  const { engine } = bodyOf(PLANNED);
  const offer = sourceReportEditor(
    host,
    source,
    { label: '', choices: undefined },
    sources.names,
  );
  assert.match(offer, /Set another list beside it/u);
  assert.ok(offer.includes(encodeURIComponent(records('voyage_cost'))));
  // Without the second side the form is that of a report on one list.
  const alone = sentForm(
    sourceReportEditor(host, source, { label: 'One', choices: engine }),
  );
  const drafted = sourceReportSubmission(targets(), alone);
  assert.equal(bodyOf(drafted as never).engine.beside, undefined);
});

void test('the assistant drafts the same member as the form', async () => {
  const definition = AUTHORED;
  const options = customizationTargets(definition as never);
  const { engine } = bodyOf(COUNTED);
  let system = '';
  const toolInput = {
    kind: 'addReportRevision',
    report: {
      listSurfaceId: list('own_tally'),
      label: 'Ropes, ours and the loft',
      status: 'active',
      engine,
    },
  };
  const model: DraftingModel = {
    modelId: 'scripted',
    next(request) {
      if (choosesKinds(request))
        return Promise.resolve(kindChoice([toolInput]));
      system = request.system;
      return Promise.resolve({
        text: '',
        toolCalls: [
          { id: 'call-1', input: toolInput, name: DRAFT_CUSTOMIZATION_TOOL },
        ],
      });
    },
  };
  const result = await draftPatchFromRequest(
    model,
    'Compare our ropes with what the loft counted.',
    options,
  );
  assert.ok(result.status === 'parsed', JSON.stringify(result));
  const member = (patch: unknown) => ({
    ...(patch as Json),
    reportId: null,
    revisionId: null,
  });
  assert.deepEqual(member(result.patch), member(COUNTED));
  assert.ok(system.includes(ledTo('own_tally_rope')));
  assert.equal(
    booksChain([...TYPES, result.patch as unknown as Json]).status,
    'applied',
  );
});

void test('what does not go together is refused in words', () => {
  const { engine } = bodyOf(COUNTED);
  const beside = engine.beside!;
  const other = (
    change: Partial<typeof beside>,
    more: Partial<SourceReportChoices> = {},
  ) => problem({ ...engine, ...more, beside: { ...beside, ...change } });
  const [first, second] = beside.on;
  assert.match(
    other({ on: [{ columnId: first!.columnId }, second!] })!,
    /Say whether “Rope, the record” meets by its name or by its code\. The code is safer/u,
  );
  assert.match(
    other({ on: [{ columnId: first!.columnId, by: 'code' }, second!] })!,
    /“Rope, the record” has no code to meet by/u,
  );
  assert.match(
    other({ on: [first!] })!,
    /each column of the rows what it meets/u,
  );
  assert.match(
    other({ pairs: [...beside.pairs, ...beside.pairs] })!,
    /Each figure needs one/u,
  );
  assert.match(other({ theirs: beside.ours })!, /two names/u);
  assert.match(
    other({}, { compare: 'before' })!,
    /a second period are for a report on one list/u,
  );
  assert.match(
    other({
      turns: [
        { from: 'BOX', is: '12', to: 'coil' },
        { from: 'coil', is: '2', to: 'm' },
      ],
    })!,
    /Turn each unit once/u,
  );
  const plan = bodyOf(PLANNED).engine;
  const paid = plan.beside!;
  assert.match(
    problem({
      ...plan,
      beside: { ...paid, on: [{ columnId: field('voyage_cost_day') }] },
    })!,
    /“Day” is a day and “The record itself” is not, so they cannot meet/u,
  );
  assert.match(
    problem({
      ...plan,
      beside: { ...paid, on: [{ columnId: itself('voyage_cost') }] },
    })!,
    /name records of two kinds, so they cannot meet by the record/u,
  );
  // A turned figure is for two sides; a line of a statement turns by itself.
  const one = { ...engine };
  delete one.beside;
  assert.match(
    problem({ ...one, figures: [{ ...one.figures[0]!, turned: true }] })!,
    /only beside another list/u,
  );
});

// BATCH-291: CASH-BASIS-1 asks every report over money how goods count. With two
// sides one answer is for both, wherever the source stands that asks.
void test('what a source asks of every report is said once for both sides', () => {
  const books = baseAuthored();
  const own = sourceReportTargets(books as never);
  const inBooks = {
    reads: BOOKS_LINES_SOURCE,
    beside: BOOKS_WHEN_PAID_SOURCE,
  };
  const typed = {
    label: 'Booked and paid',
    'by0.column': BOOKS_COLUMNS.day,
    'figure0.column': BOOKS_COLUMNS.net,
    ours: 'Booked',
    theirs: 'Paid',
    'on0.column': BOOKS_COLUMNS.day,
    'on0.by': 'month',
    'pair0.column': BOOKS_COLUMNS.paidAmount,
    'pair0.label': 'Paid',
  };
  const saved = (of: typeof inBooks, more: Record<string, string>) =>
    bodyOf(
      sourceReportPatch(
        books as never,
        'northstar.app:surface.bookkeeping_draft_list',
        of,
        { ...typed, ...more },
      ),
    ).engine;
  assert.throws(() => saved(inBooks, {}), /Say first: “Goods count”/u);
  const engine = saved(inBooks, { chosen0: 'sold' });
  assert.deepEqual(engine.chosen, [
    { choiceId: GOODS_CHOICE, optionId: 'sold' },
  ]);
  const of = (id: string) => own.sources.of(id);
  assert.equal(sourceReportProblem(engine, of), null);
  assert.match(
    sourceReportProblem({ ...engine, chosen: undefined }, of)!,
    /Say first: “Goods count”/u,
  );
  // Both sides ask, and one answer is enough.
  assert.equal(
    sourceReportProblem(
      {
        ...engine,
        sourceId: BOOKS_WHEN_PAID_SOURCE,
        figures: [
          { ...engine.figures[0]!, columnId: BOOKS_COLUMNS.paidAmount },
        ],
      },
      of,
    ),
    null,
  );
  // Neither asks: then nobody answers.
  const alone = { ...engine };
  delete alone.beside;
  assert.match(sourceReportProblem(alone, of)!, /does not ask for a choice/u);
  assert.match(
    sourceReportWords(
      of(engine.sourceId),
      engine,
      of(engine.beside!.sourceId),
    ).join(' '),
    /Goods count when sold or used\./u,
  );
});

void test('who approves reads both sides, how they meet and what is worked out', () => {
  const { sources } = targets();
  const { engine } = bodyOf(COUNTED);
  const said = sourceReportWords(
    sources.of(engine.sourceId),
    engine,
    sources.of(engine.beside!.sourceId),
  ).join(' ');
  for (const words of [
    /“Our tally” reads “Own tally”/u,
    /Beside it stands “The loft”: “Loft slip”/u,
    /Rope, the record is What, by the name and Quay is Where, whatever its capitals/u,
    /“Difference” is “We have” less “They counted”/u,
    /What is only on one side is shown as not there/u,
    /Totals are worked out from the totals/u,
  ])
    assert.match(said, words);
});

void test('a percent is of the size, exact, and of nothing there is none', () => {
  assert.equal(percentOf('-120.00', '-100.00'), '-120.0');
  assert.equal(percentOf('-40.00', '-100.00'), '-40.0');
  assert.equal(percentOf('1', '3'), '33.3');
  assert.equal(percentOf('1', '800'), '0.1');
  assert.equal(percentOf('-1', '100000'), '0.0');
  assert.equal(percentOf('5', '0.00'), null);
  assert.equal(lessThat('100.10', '0.2'), '99.90');
});

void test('a report on one list keeps its bytes and its reader', () => {
  // As they were before a second side was known.
  const digests = READY_SOURCE_REPORTS.map(({ choices }) =>
    reportDigest({
      version: 'source-report/v1',
      source: { queryId: 'a.b:query.c' },
      engine: choices,
    } as never),
  );
  assert.deepEqual(digests, BEFORE);
  for (const { choices } of READY_SOURCE_REPORTS)
    assert.equal(usesTwoSides(choices), false);
  assert.equal(usesTwoSides(bodyOf(COUNTED).engine), true);
  assert.ok(BESIDE_SURFACE_READER > 275);
});

void test('every kind of income and of cost stands on one of the two sides', () => {
  const groups = { income: new Set<string>(), expense: new Set<string>() };
  for (const kind of Object.keys(ACCOUNT_KINDS))
    for (const of of ['income', 'expense'] as const)
      groups[of].add(
        groupOf({ class: of, group: `northstar.ledger:role.${kind}` }),
      );
  const sold = new Set(['income', 'otherIncome']);
  const cost = new Set(['costOfSales', 'operating', 'otherCosts']);
  const balance = new Set(['fixedAssets', 'loans']);
  for (const group of [...groups.income, ...groups.expense])
    assert.ok(
      sold.has(group) || cost.has(group) || balance.has(group),
      `${group} is in no side`,
    );
});

void test('it is closed in the real sign-in, by what already closes a source', () => {
  for (const report of [COUNTED, PLANNED])
    assert.equal(holdsClosedPart(report as never), true);
});

void test('a release with a second side asks for its own reader, one without does not', () => {
  const floor = (...reports: readonly Json[]) =>
    parseCompiledApplication(
      historyRelease([...TYPES, ...reports]),
    ).application.compiled.bundle.releaseManifest.projections.find(
      ({ familyId }) => familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!.requiredRuntimeCapability.minimumVersion;
  const alone = sourceReportPatch(
    AUTHORED,
    list('voyage'),
    { reads: records('voyage') },
    { label: 'Plans', 'by0.column': field('voyage_name') },
  );
  assert.ok(floor(COUNTED) >= BESIDE_SURFACE_READER);
  assert.ok(floor(alone) < BESIDE_SURFACE_READER);
});

test('a report of two sides goes to Excel with figures as figures and its day as a day', () => {
  const amount = (value: string, per = 'CAD') => ({
    amounts: [{ value, per }],
  });
  const pair = {
    ours: amount('30.50'),
    theirs: amount('20.00'),
    difference: amount('10.50'),
    ofOurs: amount('65.6', 'CAD'),
    ofTheirs: { amounts: [], none: 'nothing' },
  };
  const rows = sourceReportRows(
    {
      source: {
        columns: [{ columnId: 'day', label: 'Day', value: { kind: 'date' } }],
      },
      choices: {
        rows: { kind: 'by', columns: [{ columnId: 'day' }] },
        figures: [{ label: 'Planned' }],
        beside: {
          ours: 'Plan',
          theirs: 'Books',
          pairs: [{ label: 'Booked', difference: 'Less', ofOurs: 'Percent' }],
        },
        total: 'All',
      },
    } as never,
    {
      times: [],
      today: '2025-06-30',
      said: [],
      beside: {
        rows: [{ keys: ['2025-06-01'], raw: [], apart: '', pairs: [pair] }],
        total: [pair],
        count: { all: 1, onlyOurs: 0, onlyTheirs: 0, apart: 0 },
        shown: 1,
        without: [],
        partly: [],
      },
    } as never,
    'Works',
  );
  const money = (value: string) => ({
    kind: 'money',
    amount: value,
    currency: 'CAD',
    scale: 2,
  });
  assert.deepEqual(rows[1], [
    'Row',
    'Works',
    null,
    { kind: 'date', date: '2025-06-30' },
    { kind: 'date', date: '2025-06-01' },
    ...[money('30.50'), 'CAD', ''],
    ...[money('20.00'), 'CAD', ''],
    ...[money('10.50'), 'CAD', ''],
    // A percent is a number, never money of the currency it is a percent of.
    ...[{ kind: 'number', value: '65.6', scale: 1 }, 'CAD', ''],
  ]);
  assert.deepEqual(rows[2]!.slice(0, 2), ['Total', 'Works']);
  assert.equal(rows[2]![4], 'All');
});
