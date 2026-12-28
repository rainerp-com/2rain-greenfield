/**
 * BATCH-284: what the join of a company's own queries with parts of a page,
 * reports and the engines' newer sources adds. The rows of a program keep their
 * mark wherever they stand, and a query reads only what stands in one snapshot.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { drawnRows } from '../../apps/web/src/drawings.js';
import { pagePartAnswers } from '../../apps/web/src/page-part-answers.js';
import {
  companyQuerySourceId,
  companyQuerySourceOffers,
  engineCatalogue,
  engineRestsOf,
  keptWithTheirUnits,
  workedOutWords,
  type WorkedOutMark,
} from '../../packages/canonical-model/src/index.js';
import { roleReadsProblem } from '../../packages/canonical-model/src/role-reads.js';
import '../../packages/postgres-provider/src/serving-gateways.js';
import { engineSourceReader } from '../../packages/postgres-provider/src/engine-source-reads.js';
import {
  saidWith,
  type SourceReportPage,
} from '../../packages/runtime/src/source-report.js';
import {
  hideWorth,
  ownSkiffs,
  ownWorth,
  QUERIES,
  REQUEST,
  seesKeepers,
  trades,
} from '../helpers/company-query-fixture.js';

const OWN: WorkedOutMark = {
  by: 'Cold kilns',
  asAt: '2026-06-30T10:42:00.000Z',
  onlyOwn: true,
};
const SOURCE = 'company.query:source.cold-kilns';

test('a part of a record page says whose program gave its rows, also when the reader has none of their own', async () => {
  const part = async (workedOut: WorkedOutMark | undefined, names: string[]) =>
    pagePartAnswers(
      {
        view: { engines: { sources: [{ sourceId: SOURCE }] } },
        company: 'a',
        record: { entityId: 'kiln', recordId: 'one' },
        children: [],
      } as never,
      {
        rowsOfRecord: () =>
          Promise.resolve({
            columns: [
              { columnId: 'name', label: 'Name', value: { kind: 'text' } },
            ],
            withheld: [],
            rows: names.map((name) => ({ rowId: name, values: { name } })),
            more: false,
            leftOut: false,
            ...(workedOut && { workedOut }),
          }),
      },
      [
        {
          entries: [{ source: SOURCE, columns: [{ columnId: 'name' }] }],
        } as never,
      ],
    );
  assert.deepEqual((await part(OWN, ['Tall']))[0]?.say, [workedOutWords(OWN)]);
  assert.deepEqual((await part(OWN, []))[0]?.say, [workedOutWords(OWN)]);
  // An engine's own rows say nothing of a program, and none is no part.
  assert.deepEqual((await part(undefined, ['Tall']))[0]?.say, []);
  assert.deepEqual(await part(undefined, []), []);
});

test('a report says whose program gave its rows, before what else it says', () => {
  const page = { said: ['Two have no day.'], chosen: false, workedOut: OWN };
  assert.deepEqual(saidWith(page as unknown as SourceReportPage), [
    workedOutWords(OWN),
    'Two have no day.',
  ]);
});

test('a query is offered no source whose engine works its rows out in a step of its own', () => {
  const { sources } = engineCatalogue(trades(...QUERIES()).authored);
  const offered = new Set(
    companyQuerySourceOffers({ sources, figures: new Map() } as never).map(
      ({ source }) => source,
    ),
  );
  assert.ok([...sources.values()].some(({ ownStep }) => ownStep));
  for (const source of sources.values()) {
    if (source.ofOneRecord) continue;
    const { prepare, source: read } = engineSourceReader(source.provider);
    // Whoever reads nothing on the snapshot of others has to say so.
    if (prepare && !read) assert.equal(source.ownStep, true, source.sourceId);
    if (source.ownStep) assert.ok(prepare, source.sourceId);
    if (source.ownStep || source.judged)
      assert.ok(!offered.has(source.sourceId), source.sourceId);
  }
});

test('a hidden currency or unit hides its amount for a query, a drawing, a list and a report alike', () => {
  const kept = { queryIds: ['q'], fieldIds: ['f:kept'] };
  const columns = [
    {
      columnId: 'amount',
      label: 'Amount',
      value: { kind: 'money', currency: { columnId: 'currency' } },
    },
    {
      columnId: 'currency',
      label: 'Currency',
      value: { kind: 'text' },
      rests: kept,
    },
    {
      columnId: 'much',
      label: 'How much',
      value: { kind: 'quantity', unit: { columnId: 'unit' } },
    },
    { columnId: 'unit', label: 'Unit', value: { kind: 'text' }, rests: kept },
    { columnId: 'name', label: 'Name', value: { kind: 'text' } },
  ] as const;
  // A list, a drawing over that list and a report ask this one function.
  const hidden = keptWithTheirUnits(columns, new Set(['currency', 'unit']));
  assert.deepEqual([...hidden].sort(), ['amount', 'currency', 'much', 'unit']);
  // A query rests on the currency of an amount it reads, and is not run.
  const restsOf = (valueId: string) =>
    engineRestsOf({
      source: { parts: [], columns },
      figures: [],
      columns: [{ said: 'value', of: { kind: 'engine', valueId } }],
    } as never);
  assert.deepEqual(restsOf('amount'), [kept]);
  assert.deepEqual(restsOf('much'), [kept]);
  assert.deepEqual(restsOf('name'), []);
  // A drawing over the company's own records, whose list names the currency
  // field apart from the amount.
  const list = {
    columns: ['name', 'amount'].map((field) => ({
      columnId: field,
      field,
      label: field,
      role: field === 'name' ? 'title' : 'value',
    })),
  } as never;
  const drawn = (currencyKept: boolean) =>
    drawnRows({
      drawing: {
        columns: [{ columnId: 'amount', label: 'Amount', canBeHidden: true }],
      } as never,
      whole: list,
      shown: list,
      records: [
        { recordId: 'a', values: { name: 'Tern', amount: '120.00' } },
      ] as never,
      withoutLabels: new Set(),
      present: (_record, _field, value) => String(value),
      currencyKept: (_record, field) => currencyKept && field === 'amount',
    });
  assert.deepEqual(
    (drawn(true) as readonly { readonly cells: unknown }[]).map(
      ({ cells }) => cells,
    ),
    [{ amount: { hidden: true } }],
  );
  assert.match(JSON.stringify(drawn(false)), /120\.00/u);
});

test('an automatic step that reads a list through a query is refused beside a role that is kept from it', () => {
  const save = { kind: 'saveLogicBlock', block: ownWorth() };
  const step = {
    workflowId: 'tell-somebody',
    trigger: {
      kind: 'recordCreated',
      triggerVersion: 'v1',
      recordTypeId: `northstar.app:entity.${REQUEST}`,
    },
    grants: {
      operations: [],
      queries: [],
      reads: [companyQuerySourceId('my-worth')],
    },
  };
  for (const [kept, words] of [
    [
      hideWorth,
      /“Worth” cannot be hidden from “Technician”: an automatic step/u,
    ],
    [ownSkiffs, /“Technician” cannot be kept to its own records of Skiffs/u],
  ] as const) {
    const { authored } = trades(seesKeepers, save, kept);
    assert.equal(roleReadsProblem(authored), null);
    const problem = roleReadsProblem({ ...authored, workflows: [step] });
    assert.match(String(problem?.rule), words);
    // One that reads something else stands beside it.
    assert.equal(
      roleReadsProblem({
        ...authored,
        workflows: [
          {
            ...step,
            grants: {
              ...step.grants,
              reads: ['northstar.stock:source.free_now'],
            },
          },
        ],
      }),
      null,
    );
  }
});
