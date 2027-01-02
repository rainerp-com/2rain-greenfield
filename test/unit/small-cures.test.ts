import assert from 'node:assert/strict';
import test from 'node:test';

import { mayOpenList } from '../../apps/web/src/engine-list.js';
import { choiceNames } from '../../apps/web/src/choice-names.js';
import { stageStopWords } from '../../apps/web/src/stage-stop.js';
import { refusalWords } from '../../apps/web/src/refusal-words.js';
import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import {
  PRIOR_REFUSED,
  priorSentence,
} from '../../packages/canonical-model/src/prior-words.js';
import {
  lineAccountSentence,
  lineKindsMissing,
} from '../../packages/canonical-model/src/said-account.js';
import {
  ReleaseRoutingOperationGateway,
  ReleaseRoutingQueryGateway,
} from '../../packages/postgres-provider/src/serving-gateways.js';
import {
  SemanticOperationGateway,
  SemanticOperationMediationAuthority,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../packages/runtime/src/semantic-query-gateway.js';

// SMALL-CURES-1, without a database: what a person reads. The record type is
// made up: no code names it.
const KETTLE = 'made.up:entity.kettle';
const f = (local: string) => `made.up:field.kettle_${local}`;
const view = {
  projections: { query: { payload: { queries: [] } } },
} as unknown as RequestRuntimeView;
const pages = [
  {
    lifecycle: 'active',
    fields: [
      { fieldId: f('name'), kind: 'textFieldType' },
      { fieldId: f('day'), kind: 'dateFieldType' },
      { fieldId: f('litres'), kind: 'exactDecimalFieldType' },
      { fieldId: f('owner_id'), kind: 'textFieldType' },
      {
        fieldId: f('stage'),
        kind: 'enumFieldType',
        options: [
          { optionId: 'made.up:option.hot', label: 'Hot' },
          { optionId: 'made.up:option.cold', label: 'Cold' },
        ],
      },
    ],
  },
];
let made = 0;
const kettle = (values: Record<string, string>): SemanticRecordDto => ({
  archived: false,
  entityId: KETTLE,
  recordId: `00000000-0000-4000-8000-${String((made += 1)).padStart(12, '0')}`,
  revision: 1,
  values: Object.fromEntries(
    Object.entries(values).map(([local, value]) => [f(local), value]),
  ),
});
const names = (...records: readonly SemanticRecordDto[]) => [
  ...choiceNames(
    view,
    pages,
    records,
    (record) => (record.values[f('name')] as string | undefined) ?? null,
  ).values(),
];

test('two that read alike say what tells them apart, in words', () => {
  assert.deepEqual(
    names(
      kettle({ name: 'Copper', day: '2026-01-05', litres: '2.500' }),
      kettle({ name: 'Copper', day: '2026-01-06', litres: '2.500' }),
      kettle({ name: 'Iron', day: '2026-01-05' }),
    ),
    ['Copper · 2026-01-05', 'Copper · 2026-01-06', 'Iron'],
  );
  assert.deepEqual(
    names(
      kettle({ name: 'Copper', stage: 'made.up:option.hot' }),
      kettle({ name: 'Copper', stage: 'made.up:option.cold' }),
    ),
    ['Copper · Hot', 'Copper · Cold'],
  );
  // Three need two of them.
  assert.deepEqual(
    names(
      kettle({ name: 'Copper', day: '2026-01-05', litres: '1.00' }),
      kettle({ name: 'Copper', day: '2026-01-05', litres: '2.00' }),
      kettle({ name: 'Copper', day: '2026-01-06', litres: '1.00' }),
    ),
    [
      'Copper · 2026-01-05 · 1',
      'Copper · 2026-01-05 · 2',
      'Copper · 2026-01-06 · 1',
    ],
  );
});

test('five thousand of one name are told apart without quadratic work', () => {
  const many = (count: number) =>
    Array.from({ length: count }, (_, at) =>
      kettle({
        name: 'Copper',
        day: `2026-01-${String((at % 28) + 1).padStart(2, '0')}`,
        litres: `${String(at)}.5`,
      }),
    );
  const measured = (count: number) => {
    const records = many(count);
    const start = process.cpuUsage();
    const told = names(...records);
    const { user, system } = process.cpuUsage(start);
    assert.equal(new Set(told).size, count);
    return (user + system) / 1000;
  };
  measured(500);
  const [some, all] = [measured(1_000), measured(5_000)];
  // Five times as many: far from the twenty-five times of a list that is
  // copied for each record.
  assert.ok(
    all < Math.max(some, 20) * 15,
    `1,000 took ${some.toFixed(0)} ms, 5,000 took ${all.toFixed(0)} ms`,
  );
});

test('a note as long as a page is cut where it tells two apart', () => {
  const [first] = names(
    kettle({ name: 'Copper', owner_id: `a ${'long '.repeat(60)}` }),
    kettle({ name: 'Copper', owner_id: 'short' }),
  );
  assert.ok(first!.length < 100 && first!.endsWith('…'), first);
});

test('a press that the stage does not allow names the stage that stops it', () => {
  const stages = new Map([
    [
      f('stage'),
      {
        options: [
          { optionId: 'hot', label: 'Hot' },
          { optionId: 'cold', label: 'Cold' },
        ],
      },
    ],
    [
      f('paper'),
      {
        options: [
          { optionId: 'open', label: 'Open' },
          { optionId: 'closed', label: 'Closed' },
        ],
      },
    ],
  ]);
  const is = (local: string, optionId: string) => ({
    kind: 'fieldComparisonPredicate',
    schemaVersion: 'v6',
    field: { kind: 'fieldReference', schemaVersion: 'v6', targetId: f(local) },
    operator: 'equals',
    value: { kind: 'textValue', schemaVersion: 'v6', value: optionId },
  });
  const both = {
    kind: 'allPredicate',
    schemaVersion: 'v6',
    terms: [is('stage', 'cold'), is('paper', 'open')],
  };
  const said = (stage: string, paper: string) =>
    stageStopWords(
      'Pour',
      {
        values: { [f('stage')]: stage, [f('paper')]: paper },
        precondition: both,
      },
      stages,
    );
  assert.equal(
    said('hot', 'open'),
    '“Pour” cannot be done while this is “Hot”. Nothing was changed.',
  );
  // The second of two compared, not the first that has a name.
  assert.equal(
    said('cold', 'closed'),
    '“Pour” cannot be done while this is “Closed”. Nothing was changed.',
  );
  // Both stop it, or neither does: no stage is named as the one.
  const general =
    '“Pour” cannot be done with this as it stands now. Nothing was changed.';
  assert.equal(said('hot', 'closed'), general);
  assert.equal(said('cold', 'open'), general);
  // A line that its header stops: the stage of the header.
  const header = { name: 'Round 7', archived: false };
  const values = { [f('stage')]: 'hot' };
  assert.equal(
    stageStopWords(
      'Pour',
      { values, stageFieldId: f('stage') },
      stages,
      header,
    ),
    '“Pour” cannot be done while the record this belongs to, Round 7, is “Hot”. Nothing was changed.',
  );
  assert.equal(
    stageStopWords(
      'Pour',
      { values, precondition: is('stage', 'cold') },
      stages,
      header,
    ),
    '“Pour” cannot be done while the record this belongs to, Round 7, is “Hot”. Nothing was changed.',
  );
  assert.equal(
    stageStopWords('Pour', { values: null }, stages, {
      name: null,
      archived: true,
    }),
    '“Pour” cannot be done: the record this belongs to is archived. Nothing was changed.',
  );
});

test('an ID or the name of a part of the program never tells them apart', () => {
  const alike = ['1', '2'].map((n) =>
    kettle({
      name: 'Copper',
      owner_id: `11111111-1111-4111-8111-11111111111${n}`,
    }),
  );
  assert.deepEqual(names(...alike), ['Copper', 'Copper']);
  assert.deepEqual(names(kettle({})), ['Without a name']);
});

test('what was written as it stands now: which box, and what belongs in it', () => {
  const now = { closedThrough: '2025-12-31', booksStart: '2020-01-01' };
  const close = { date: '2026-01-31', span: 'period' };
  assert.equal(
    priorSentence({ ...close, expectedPrior: '' }, now),
    '“Books closed through now” was left empty, but the books are closed through 2025-12-31. Write 2025-12-31 there, then do it again. Nothing was changed.',
  );
  assert.equal(
    priorSentence(
      { ...close, expectedPrior: '2025-11-30' },
      { ...now, closedThrough: null },
    ),
    '“Books closed through now” says 2025-11-30, but the books are not closed. Leave it empty, then do it again. Nothing was changed.',
  );
  assert.match(
    priorSentence({ ...close, expectedPrior: '' })!,
    /was left empty, and that is not what stands in the books\. Look at what stands there now/u,
    'a day was told that could not be read',
  );
  assert.match(
    priorSentence({ date: '2021-01-01', expectedPrior: '' }, now)!,
    /^“Current books start” was left empty, but these books start on 2020-01-01\./u,
  );
  const put = { code: '6050', label: 'Rent', active: 'yes' };
  assert.match(
    priorSentence({ ...put, expectedLabel: '', expectedActive: '' })!,
    /^This company has an account 6050 already\. Choose another code/u,
  );
  const changed = { ...put, expectedLabel: 'Hire', expectedActive: 'yes' };
  assert.match(
    priorSentence(changed, { account: 'there' })!,
    /is not what account 6050 has now/u,
  );
  // Nothing is said of an account that is not there but that it is not there.
  assert.equal(
    priorSentence(changed, { account: 'none' }),
    'This company has no account 6050. Nothing was changed.',
  );
  assert.match(
    priorSentence(changed)!,
    /^No account 6050 with that current name and state was found/u,
    'more was told than could be read',
  );
  assert.equal(priorSentence({ runId: 'x' }), undefined);
  assert.ok(PRIOR_REFUSED.test('ledger.closePriorChanged'));
  assert.ok(!PRIOR_REFUSED.test('ledger.staleRevision'));
});

test('a list whose figures are not all theirs is not offered', async () => {
  const page = {
    dataSourceQueryId: 'made.up:query.kettle_stock',
    list: { columns: [], views: [], figures: { sums: [] } },
  } as unknown as Parameters<typeof mayOpenList>[2];
  const plain = {
    ...page,
    list: { columns: [], views: [] },
  } as unknown as typeof page;
  const asked: (string | null)[] = [];
  const gateway = (list: boolean, figures: boolean) =>
    ({
      previewEligibility: async () => (list ? 'eligible' : 'ineligible'),
      previewListFigures: async (
        _view: unknown,
        _query: string,
        _figures: unknown,
        company: string | null,
      ) => {
        asked.push(company);
        return figures;
      },
    }) as unknown as Parameters<typeof mayOpenList>[1];
  assert.equal(await mayOpenList(view, gateway(true, true), page, 'c'), true);
  assert.equal(await mayOpenList(view, gateway(true, false), page, 'c'), false);
  assert.equal(await mayOpenList(view, gateway(false, true), page, 'c'), false);
  assert.deepEqual(asked, ['c', 'c'], 'asked of the company of the page');
  // A list without figures asks nothing more than before.
  assert.equal(await mayOpenList(view, gateway(true, false), plain, 'c'), true);
  assert.equal(asked.length, 2);
});

test('every question of a gateway is asked of the release that is live', () => {
  // One that is not passed on is answered by the installed application, which
  // knows no type a company made: the owner's own lists left the menu.
  for (const [routed, asked] of [
    [ReleaseRoutingQueryGateway, SemanticQueryGateway],
    [ReleaseRoutingOperationGateway, SemanticOperationGateway],
  ] as const) {
    const own = new Set(Object.getOwnPropertyNames(routed.prototype));
    assert.deepEqual(
      Object.getOwnPropertyNames(asked.prototype).filter(
        (name) => !own.has(name),
      ),
      [],
    );
  }
});

test('the live release checks hidden inputs in the company named by the form', async () => {
  type Router = ConstructorParameters<typeof ReleaseRoutingOperationGateway>;
  type Inputs = Parameters<SemanticOperationGateway['hiddenRecordInputs']>;
  const fields = [f('finish'), f('size')];
  const route = (release: string) => ({
    operationGateway: {
      async hiddenRecordInputs(...[asked, boxes, company]: Inputs) {
        assert.equal(asked.release.releaseId, release);
        assert.deepEqual(boxes, fields);
        assert.equal(
          company,
          'Harbour',
          'the release lost the company of the form',
        );
        return new Set([release === 'first' ? f('finish') : f('size')]);
      },
    },
  });
  const gateway = new ReleaseRoutingOperationGateway(
    route as unknown as Router[0],
    {} as Router[1],
    new SemanticOperationMediationAuthority(),
  );
  for (const [releaseId, hidden] of [
    ['first', f('finish')],
    ['next', f('size')],
  ] as const) {
    const issued = { release: { releaseId } } as unknown as Inputs[0];
    assert.deepEqual(
      await gateway.hiddenRecordInputs(issued, fields, 'Harbour'),
      new Set([hidden]),
      'the form used another release',
    );
  }
});

test('no refusal of these blames somebody who was not there', () => {
  for (const code of [
    'ledger.closePriorChanged',
    'ledger.priorChanged',
    'ledger.closeExceptionsChanged',
    'bank.depositTotalChanged',
    'bank.outstandingChanged',
    'openItemPost.lineRoleInvalid',
    'openItemPost.lineAccountRole',
    'MODULE_OPERATION_PRECONDITION_REFUSED',
  ]) {
    const said = refusalWords(new Error(code))?.sentence;
    assert.ok(said, code);
    assert.doesNotMatch(said, /somebody|faster|openItemPost|northstar/iu, code);
  }
  const why = (message: string) =>
    plainRefusalSentence(
      Object.assign(new Error(message), {
        name: 'ModuleRuntimeInterpreterError',
        code: 'MODULE_OPERATION_PRECONDITION_REFUSED',
      }),
    );
  assert.equal(
    why('Another bill was made in its place since, so it cannot come back.'),
    'Another bill was made in its place since, so it cannot come back.',
  );
  // The engine's own note for its builders is not a sentence for a person.
  assert.equal(
    why('operation precondition does not hold on the prior image'),
    null,
  );
});

test('a line without a kind is told what to choose', () => {
  const kinds = [
    'northstar.ledger:role.expense',
    'northstar.ledger:role.fixed_asset',
  ];
  assert.equal(
    lineKindsMissing(['line 1', 'line 3'], kinds, false),
    'Line 1, line 3 do not say what they are booked as. Choose “Expense” or “Fixed asset” in “Posting role” on each of them; until then it is not issued.',
  );
  const line = '11111111-1111-4111-8111-111111111111';
  assert.equal(
    lineAccountSentence(
      `openItemPost.lineAccountRole: ${line} northstar.ledger:role.payable 2000`,
      'line 2',
    ),
    'Line 2 says account 2000, and that account is of the kind “Payable”, which this document does not post to. Choose another one in “Account number” on that line, then issue it again. Nothing was issued.',
  );
  assert.match(
    lineAccountSentence(`openItemPost.lineAccountUnknown: ${line} - 9`)!,
    /^A line says account 9, and this company has no account with that number/u,
  );
});
