/**
 * BOOKS-REPORT-1, without a database: whoever is kept to their own records is
 * told nothing by a report over the books, the stock or a company's records.
 * Their readers add up every record of the company, so every list a source or a
 * column rests on has to be the person's whole.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  engineSourceIndex,
  keptWithTheirUnits,
  type EngineRests,
} from '../../packages/canonical-model/src/engine-sources.js';
import '../../packages/canonical-model/src/index.js';
import { BOOKS_COLUMNS } from '../../packages/canonical-model/src/books-sources.js';
import {
  recordColumnPath,
  recordSourceId,
} from '../../packages/canonical-model/src/record-sources.js';
import { ROWS_COLUMN } from '../../packages/canonical-model/src/source-report.js';
import { READY_SOURCE_REPORTS } from '../../packages/customization/src/index.js';
import {
  applyReportRevision,
  draftSourceReport,
} from '../../packages/customization/src/report-revision.js';
import { baseAuthored } from '../helpers/monthly-books-designs.js';
import {
  entity,
  field,
  hide,
  MACHINE,
  PRICE,
  shop,
} from '../helpers/role-reads-fixture.js';
import { sourceReportPatch } from '../helpers/source-report-designs.js';

void test('every list a source rests on is asked whole', () => {
  const sources = engineSourceIndex(baseAuthored());
  const seen = new Set<string>();
  for (const { sourceId } of sources.names) {
    const source = sources.of(sourceId);
    if (!source) continue;
    seen.add(source.provider);
    const rests: EngineRests[] = [
      ...source.parts.map((part) => part.rests),
      ...source.columns.flatMap((column) => column.rests ?? []),
    ];
    assert.ok(source.parts.length, sourceId);
    // BOOKS-PROOF-1: one that asks each record as whoever looks may be read by
    // who sees a part of a list: a row that is not theirs is not in it.
    if (source.judged) continue;
    for (const { queryIds, wholeQueryIds = [] } of rests)
      assert.deepEqual(
        [...wholeQueryIds],
        [...queryIds],
        `a part of a list is enough for ${sourceId}`,
      );
  }
  assert.deepEqual([...seen].sort(), [
    'northstar.aitrail',
    'northstar.bank',
    'northstar.currency',
    'northstar.ledger',
    'northstar.ledger.accounts',
    // MAIL-2: the mailboxes and what came to them, in every design with a type.
    'northstar.mail',
    'northstar.outside',
    'northstar.programs',
    'northstar.records',
    'northstar.start',
    'northstar.stock',
    'northstar.stockworth',
    'northstar.taxbooks',
    'northstar.unposted',
    // ASK-PERSON-1: what is asked of the person looking rests on no list.
    'northstar.workflow',
  ]);
});

void test('a field two links away asks every list on the way', () => {
  const sources = engineSourceIndex(baseAuthored());
  let far = 0;
  for (const { sourceId } of sources.names)
    for (const { columnId, rests } of sources.of(sourceId)!.columns) {
      if (!sources.ofCompany(sourceId)) continue;
      const { via } = recordColumnPath(columnId);
      if (via.length < 2) continue;
      far += 1;
      assert.ok(
        rests!.queryIds.length >= 2 ||
          // Back at the list the first link leads to.
          new Set(rests!.queryIds).size === 1,
        columnId,
      );
      const first = sources
        .of(sourceId)!
        .columns.find(
          (c) =>
            recordColumnPath(c.columnId).via.length === 1 &&
            recordColumnPath(c.columnId).via[0] === via[0],
        );
      if (first)
        assert.ok(
          rests!.queryIds.includes(first.rests!.queryIds[0]!),
          `${columnId} is told without the right to the list it goes by`,
        );
    }
  assert.ok(far > 0);
});

void test('what a line came from and its job are told with the right to those lists', () => {
  const { columns } = engineSourceIndex(baseAuthored()).of(
    'northstar.ledger:source.posted_lines',
  )!;
  const rests = columns.find((c) => c.columnId === BOOKS_COLUMNS.from)?.rests;
  assert.ok(
    rests?.queryIds.includes('northstar.app:query.bookkeeping_draft_list'),
  );
});

void test('an amount goes with its currency, a quantity with its unit', () => {
  const column = (name: string) => `invented.till:column.${name}`;
  const kept = keptWithTheirUnits(
    [
      { columnId: column('money'), label: 'M', value: { kind: 'text' } },
      {
        columnId: column('taken'),
        label: 'Taken',
        value: { kind: 'money', currency: { columnId: column('money') } },
      },
      {
        columnId: column('fixed'),
        label: 'In CAD',
        value: { kind: 'money', currency: 'CAD' },
      },
    ],
    new Set([column('money')]),
  );
  assert.deepEqual([...kept], [column('money'), column('taken')]);
});

void test('a field may be hidden from a role beside a report that uses it, whichever came first', () => {
  const list = `${entity(MACHINE).replace(':entity.', ':surface.')}_list`;
  const report = sourceReportPatch(
    shop().authored,
    list,
    { reads: recordSourceId(list) },
    {
      label: 'What the machines cost',
      'by0.column': field(`${MACHINE}_name`),
      'figure0.column': ROWS_COLUMN,
      'keep0.column': PRICE,
      'keep0.how': 'filled',
    },
  );
  assert.equal(shop(report, hide(MACHINE, PRICE)).said, null);
  assert.equal(shop(hide(MACHINE, PRICE), report).said, null);
});

void test('a change that is applied again asks no engine what it lists today', () => {
  const def = baseAuthored() as never;
  let read = 0;
  const counted = new Proxy(def as object, {
    get: (of, key) => {
      if (key === 'openItems') read += 1;
      return Reflect.get(of, key) as unknown;
    },
  });
  const sources = engineSourceIndex(def);
  const host = {
    ...(sourceReportPatch(
      baseAuthored(),
      'northstar.app:surface.item_stock_list',
      {
        ready: 'cash_flow',
      },
    ).body as { source: never }),
  }.source;
  const { choices } = READY_SOURCE_REPORTS.find((r) => r.id === 'cash_flow')!;
  const patch = draftSourceReport(
    {
      sources,
      layouts: [],
      hosts: [{ source: host, label: 'Stock', reports: [] }] as never,
    },
    'northstar.app:surface.item_stock_list',
    'Cash',
    choices,
  );
  read = 0;
  assert.equal(applyReportRevision(counted as never, patch, false), null);
  assert.equal(read, 0, 'the design was walked for the engines');
});
