/**
 * YEAR-SLIPS-1, part C, without a database: groups of a report put together by
 * the record and never by its name, what is left out counted and added up for
 * every figure and currency, and which reports can make papers at all.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type {
  EngineColumnDeclaration,
  EngineSourceDeclaration,
} from '../../packages/canonical-model/src/engine-sources.js';
import {
  restsStand,
  restsTogether,
} from '../../packages/canonical-model/src/engine-sources.js';
import { composeRowPapers } from '../../packages/canonical-model/src/row-paper-read.js';
import {
  SourceReportChoicesSchema,
  oneSideMisfit,
  sourceReportMisfit,
} from '../../packages/canonical-model/src/source-report.js';
import {
  RECORD_MARK,
  type SortedGroup,
} from '../../packages/canonical-model/src/source-report-read.js';
import { wholeAnswer } from '../../packages/postgres-provider/src/row-paper-rights.js';

const C = (name: string) => `made.up:column.${name}`;
const KEEPER = 'made.up:entity.keeper';
const OTHER = 'made.up:entity.other';
const column = (
  name: string,
  value: EngineColumnDeclaration['value'],
  adds = false,
): EngineColumnDeclaration => ({
  columnId: C(name),
  label: name,
  value,
  ...(adds && { adds: true as const }),
});
const source: EngineSourceDeclaration = {
  sourceId: 'made.up:source.rows',
  label: 'Rows',
  row: 'one row',
  columns: [
    column('who', { kind: 'record', typeIds: [KEEPER, OTHER] }),
    column('part', { kind: 'text' }),
    column(
      'money',
      { kind: 'money', currency: { columnId: C('currency') } },
      true,
    ),
    column('currency', { kind: 'text' }),
    column('weight', { kind: 'quantity', unit: { columnId: C('unit') } }, true),
    column('unit', { kind: 'text' }),
    column('hours', { kind: 'quantity', unit: 'h' }, true),
  ],
  parts: [
    {
      partId: 'made.up:part.all',
      label: 'all',
      rests: { queryIds: ['made.up:query.list'], fieldIds: [] },
    },
  ],
  speaksOf: 'period',
  companies: 'one',
  order: [],
  limits: { rows: 10 },
};
const choices = (more: object = {}, least?: object) =>
  SourceReportChoicesSchema.parse({
    sourceId: source.sourceId,
    rows: {
      kind: 'by',
      columns: [{ columnId: C('who') }, { columnId: C('part') }],
    },
    figures: [
      { columnId: C('money'), label: 'Paid', show: 'net' },
      { columnId: C('hours'), label: 'Hours', show: 'net' },
    ],
    papers: {
      layout: 'made.up:document_template.one',
      ...(least && { least }),
    },
    csv: false,
    ...more,
  });
const group = (
  who: string | null,
  part: string,
  figure: 'money' | 'hours',
  per: string,
  net: string,
  unknown = 0,
): SortedGroup => ({
  figureId: C(figure),
  per,
  keys: [who, part],
  net,
  in: net,
  out: '0',
  unknown,
});
const id = (n: number) => `00000000-0000-4000-8000-00000000000${String(n)}`;
const who = (name: string, n: number, type = KEEPER) =>
  `${name}${RECORD_MARK}${type} ${id(n)}`;
const least = { figure: 0, amount: '500.00', currency: 'CAD' };
const read = (groups: readonly SortedGroup[], asked = choices({}, least)) =>
  composeRowPapers({ source, choices: asked, groups, typeId: KEEPER });
const short = (all: readonly { f: number; per: string | null; v: string }[]) =>
  all.map(({ f, per, v }) => `${String(f)} ${String(per)} ${v}`);

test('rows go together by the record, whatever a row calls it', () => {
  const { papers } = read([
    group(who('Same name', 1), 'a', 'money', 'CAD', '600.00'),
    group(who('Same name', 2), 'a', 'money', 'CAD', '700.00'),
    group(who('Called otherwise', 1), 'a', 'money', 'CAD', '1.5'),
    group(who('Same name', 1), 'b', 'hours', 'h', '2'),
  ]);
  assert.deepEqual(
    papers.map(({ record, title, sums, lines }) => [
      record.recordId,
      title,
      short(sums),
      lines.map((line) => [...line.keys, ...short(line.sums)]),
    ]),
    [
      [
        id(1),
        'Called otherwise',
        ['0 CAD 601.50', '1 h 2'],
        [
          ['a', '0 CAD 601.50'],
          ['b', '1 h 2'],
        ],
      ],
      [id(2), 'Same name', ['0 CAD 700.00'], [['a', '0 CAD 700.00']]],
    ],
  );
});

test('small is said of the whole time, by size, and never across currencies', () => {
  const found = read([
    // Small in each part, not together.
    group(who('Together', 1), 'a', 'money', 'CAD', '300.00'),
    group(who('Together', 1), 'b', 'money', 'CAD', '300.00'),
    group(who('Paid back', 2), 'a', 'money', 'CAD', '-900.00'),
    group(who('Small', 3), 'a', 'money', 'CAD', '499.99'),
    group(who('Small', 3), 'a', 'hours', 'h', '40'),
    group(who('Also dollars', 4), 'a', 'money', 'CAD', '1.00'),
    group(who('Also dollars', 4), 'a', 'money', 'USD', '2.00'),
    group(who('Something else', 5, OTHER), 'a', 'money', 'CAD', '9000.00'),
    group(null, 'a', 'money', 'CAD', '7.00'),
  ]);
  assert.deepEqual(
    found.papers.map(({ title }) => title),
    ['Together', 'Paid back', 'Also dollars'],
  );
  assert.deepEqual(
    found.apart.map(({ kind, rows, sums }) => [
      kind,
      rows.map(({ title }) => title),
      short(sums),
    ]),
    [
      ['below', ['Small'], ['0 CAD 499.99', '1 h 40']],
      ['otherType', ['Something else'], ['0 CAD 9000.00']],
      ['noRecord', ['No record is given'], ['0 CAD 7.00']],
    ],
  );
  assert.deepEqual(short(found.total), [
    '0 CAD 9207.99',
    '0 USD 2.00',
    '1 h 40',
  ]);
});

test('a row whose figure nobody knows is told by name', () => {
  assert.deepEqual(
    read([
      group(who('Known', 1), 'a', 'money', 'CAD', '600.00'),
      group(who('Not known', 2), 'a', 'money', 'CAD', '600.00', 1),
    ]).unknown,
    ['Not known'],
  );
});

test('which reports make papers, in words', () => {
  const misfit = (more: object, over = source, small?: object) =>
    sourceReportMisfit(choices(more, small), () => over);
  assert.equal(misfit({}, source, least), null);
  assert.match(
    misfit({}, { ...source, judged: true })!,
    /shows each person only what is theirs/u,
  );
  assert.match(
    misfit({}, { ...source, rows: 'mine' })!,
    /shows each person only what is theirs/u,
  );
  assert.match(
    misfit({
      balance: { opening: 'a', movement: 'b', closing: 'c', by: [] },
    })!,
    /no place for a start and an end/u,
  );
  // REPORT-TWO-1 beside YEAR-SLIPS-1: the paper would say the first side alone.
  assert.match(
    oneSideMisfit(
      { ...choices({}), beside: { sourceId: 'x' } } as never,
      () => source,
    )!,
    /sets two beside each other/u,
    'papers are made of one side of a report of two',
  );
  const weight = {
    figures: [{ columnId: C('weight'), label: 'Weight', show: 'net' }],
  };
  assert.match(
    misfit(weight, source, { figure: 0, amount: '5' })!,
    /several units/u,
  );
  assert.equal(misfit(weight), null);
});

test('what is gone from a design is found, and a half yes is a no', () => {
  const design = {
    queries: [
      {
        queryId: 'made.up:query.list',
        selections: [
          { field: { targetId: 'made.up:derived_state_field.stage' } },
        ],
      },
      { queryId: 'made.up:query.old', lifecycle: 'retired' },
    ],
    fields: [
      { fieldId: 'made.up:field.name', lifecycle: 'active' },
      { fieldId: 'made.up:field.hidden', lifecycle: 'retired' },
    ],
    relations: [{ relationId: 'made.up:relation.to', lifecycle: 'active' }],
    permissions: [{ permissionId: 'made.up:permission.read' }],
  };
  const rests = (more: object = {}) =>
    restsTogether([
      { queryIds: ['made.up:query.list'], fieldIds: ['made.up:field.name'] },
      { queryIds: [], fieldIds: [], ...more },
    ]);
  assert.equal(restsStand(design, rests()), true);
  assert.equal(
    restsStand(
      design,
      rests({ fieldIds: ['made.up:derived_state_field.stage'] }),
    ),
    true,
  );
  for (const gone of [
    { queryIds: ['made.up:query.old'] },
    { readQueryIds: ['made.up:query.never'] },
    { fieldIds: ['made.up:field.hidden'] },
    {
      links: [
        { queryId: 'made.up:query.list', relationId: 'made.up:relation.gone' },
      ],
    },
    {
      names: [
        { queryId: 'made.up:query.list', fieldIds: ['made.up:field.hidden'] },
      ],
    },
    { permissionIds: ['made.up:permission.gone'] },
  ])
    assert.equal(restsStand(design, rests(gone)), false, JSON.stringify(gone));
  // A permission of the platform stands in no design.
  assert.equal(
    restsStand(
      design,
      rests({ permissionIds: ['our.documents:permission.view'] }),
    ),
    true,
  );

  const own = new Map([['made.up:query.list', [{} as never]]]);
  assert.equal(wholeAnswer({ own: new Map(), hidden: new Set() }), true);
  assert.equal(wholeAnswer({ own, hidden: new Set() }), false);
  assert.equal(
    wholeAnswer({ own: new Map(), hidden: new Set(['made.up:field.name']) }),
    false,
  );
  assert.equal(wholeAnswer(null), false);
});
