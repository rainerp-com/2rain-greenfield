/**
 * BOOKS-REPORT-1 (BATCH-283-NOTES 32): what a report change writes is stored
 * when it is drafted. Every publish applies all recorded changes again and
 * compares the release, so a source of ours that is renamed, gets a column,
 * loses one or goes may not change a byte of what a company has, or stop it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  goneSourceReportForm,
  sourceReportSubmission,
} from '../../apps/web/src/customize-source-report.js';
import { sourceReportHtml } from '../../apps/web/src/source-report.js';
import {
  engineSourceIndex,
  registerEngineSourceProvider,
  type EngineSourceDeclaration,
} from '../../packages/canonical-model/src/engine-sources.js';
import {
  openedSourceReport,
  resolveSourceReport,
} from '../../packages/canonical-model/src/source-report-body.js';
import { sourceReportTargets } from '../../packages/customization/src/index.js';
import { monthlyBooksOffers } from '../../packages/customization/src/change-kinds/declare-monthly-books.js';
import { releaseDigests } from '../helpers/company-rule-fixture.js';
import {
  baseAuthored,
  booksAuthored,
} from '../helpers/monthly-books-designs.js';
import {
  sentForm,
  servedWith,
  sourceReportPatch,
} from '../helpers/source-report-designs.js';

const BROOK = 'invented.brook';
const LEVELS = `${BROOK}:source.levels`;
const LIST = 'northstar.app:surface.item_stock_list';
const first: EngineSourceDeclaration = {
  sourceId: LEVELS,
  label: 'Levels of the brook',
  row: 'one reading',
  columns: [
    {
      columnId: `${BROOK}:column.place`,
      label: 'Where',
      value: { kind: 'text' },
    },
    {
      columnId: `${BROOK}:column.height`,
      label: 'Height',
      value: { kind: 'quantity', unit: 'cm' },
      adds: true,
    },
  ],
  parts: [
    {
      partId: `${BROOK}:part.all`,
      label: 'Brook',
      rests: {
        queryIds: ['northstar.app:query.location_list'],
        fieldIds: [],
      },
    },
  ],
  order: [],
  companies: 'one',
  speaksOf: 'now',
  limits: { rows: 100 },
};
let there: readonly EngineSourceDeclaration[] = [first];
registerEngineSourceProvider({ provider: BROOK, sources: () => there });

void test('a source of ours that changes or goes stops nothing and changes no byte', () => {
  const report = sourceReportPatch(
    baseAuthored(),
    LIST,
    { reads: LEVELS },
    {
      label: 'High water',
      rows: 'by',
      'by0.column': `${BROOK}:column.place`,
      'figure0.column': `${BROOK}:column.height`,
    },
  );
  const choices = (report.body as { engine: never }).engine;
  const opened = () =>
    openedSourceReport(engineSourceIndex(baseAuthored()), choices);
  const stored = releaseDigests(servedWith(report));
  assert.ok(opened());
  const [place, height] = first.columns;
  for (const [what, sources, opens] of [
    [
      'other names, and one column more',
      [
        {
          ...first,
          label: 'Water',
          row: 'a look at the brook',
          columns: [
            { ...place!, label: 'At' },
            { ...height!, label: 'How high' },
            { ...place!, columnId: `${BROOK}:column.who`, label: 'Who looked' },
          ],
        },
      ],
      true,
    ],
    ['a column gone', [{ ...first, columns: [height!] }], false],
    ['the source gone', [], false],
  ] as const) {
    there = sources;
    assert.deepEqual(releaseDigests(servedWith(report)), stored, what);
    assert.equal(opened() !== null, opens, what);
  }
  // Its page says so in words, and it can still be taken off.
  const page = sourceReportHtml(
    { label: 'High water', revision: report } as never,
    null,
    new URL('http://localhost/'),
    'Mill',
    { kind: 'gone' },
    true,
  );
  assert.match(page, /What this report reads is not there any more/u);
  const targets = sourceReportTargets(booksAuthored([report]) as never);
  const host = targets.hosts.find((h) => h.source.listSurfaceId === LIST)!;
  assert.equal(host.reports.length, 1);
  const off = sourceReportSubmission(targets, {
    ...sentForm(goneSourceReportForm(host, host.reports[0]!)),
    status: 'retired',
  });
  assert.equal(off.status, 'retired');
  servedWith(report, off as never);
  // Nobody drafts a new one on what is not there.
  assert.equal(
    resolveSourceReport(targets.sources, host.source, choices),
    'What this report reads is not offered here.',
  );
  there = [first];
  assert.ok(opened(), 'its figures come back with its source');
});

void test('a design with the earlier cash flow page keeps it, shows nothing by it, and may take it off', () => {
  const part = (show: boolean) => ({
    kind: 'declareMonthlyBooks',
    part: 'cashFlow',
    entity: 'northstar.app:entity.legal_entity',
    show,
  });
  const had = booksAuthored([part(true)]);
  assert.deepEqual(had.monthlyBooks, [
    { part: 'cashFlow', entityId: 'northstar.app:entity.legal_entity' },
  ]);
  servedWith(part(true));
  const offered = (definition: Parameters<typeof monthlyBooksOffers>[0]) =>
    monthlyBooksOffers(definition)
      .filter((one) => one.part === 'cashFlow')
      .map((one) => one.shown);
  assert.deepEqual(offered(baseAuthored()), [], 'offered to a new company');
  assert.deepEqual(offered(had), [true]);
  assert.deepEqual(offered(booksAuthored([part(true), part(false)])), []);
});
