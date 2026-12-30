/**
 * BOOKS-ASK-1: what a company adds so that its assistant can answer about the
 * books and about a type it made up itself (kettles). No code names any of it.
 */
import assert from 'node:assert/strict';

import { BOOKS_COLUMNS as C } from '../../packages/canonical-model/src/books-sources.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import {
  draftReport,
  reportTargets,
} from '../../packages/customization/src/report-revision.js';
import type { Json } from './monthly-books-designs.js';
import { sourceReportPatch } from './source-report-designs.js';

const NS = 'northstar.app';
const JOURNALS = `${NS}:surface.bookkeeping_draft_list`;
const LINES = { reads: 'northstar.ledger:source.posted_lines' };
export const KETTLE = `${NS}:entity.custom_kettle`;
export const KETTLES = `${NS}:query.custom_kettle_list`;
export const kettle = (local: string) => `${NS}:field.custom_kettle_${local}`;

export const applied = (authored: Json, patches: readonly unknown[]): Json => {
  const done = applyCustomizationPatches(
    authored,
    patches.map((patch) => CustomizationPatchSchema.parse(patch)),
  );
  assert.ok(done.status === 'applied', JSON.stringify(done));
  return { ...(done.authored as Json), package: authored.package };
};

/** The type, without any report. */
export const withKettles = (authored: Json): Json =>
  applied(authored, [
    {
      kind: 'addRecordType',
      label: 'Kettle',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text' },
        {
          label: 'Metal',
          type: 'choice',
          options: ['Copper', 'Tin'],
        },
        { label: 'Sold on', type: 'date' },
        {
          label: 'Price',
          type: 'money',
          currency: { kind: 'fixed', code: 'CAD' },
        },
      ],
    },
  ]);

/** The company's own income statement, made on the form. */
export function incomeReport(authored: Json): Json {
  const line = (i: number, name: string, column: string, answers: string) => ({
    [`line${String(i)}.label`]: name,
    [`line${String(i)}.when0.column`]: column,
    [`line${String(i)}.when0.answers`]: answers,
  });
  return sourceReportPatch(authored, JOURNALS, LINES, {
    label: 'How we did',
    'keep0.column': C.group,
    'keep0.answers':
      'Income, Cost of sales, Operating expenses, Other income, Other costs',
    rows: 'lines',
    ...line(0, 'Sales', C.group, 'Income'),
    'line0.turned': 'on',
    ...line(1, 'Steel', C.account, '5000 Steel'),
    ...line(2, 'Other costs', C.group, 'Operating expenses, Other costs'),
    'line3.label': 'Result',
    'line3.adds': 'Sales, Steel, Other costs',
    'line3.turned': 'on',
    'figure0.column': C.net,
    'figure0.label': 'Amount',
    rest: 'Not on a line',
    total: '',
  });
}
/** That, and a report on its kettles. */
export function withReports(authored: Json): Json {
  const target = reportTargets(authored as never).find(
    ({ source }) => source.entityId === KETTLE,
  );
  assert.ok(target, 'kettles take no report');
  return applied(authored, [
    incomeReport(authored),
    draftReport(target, 'Kettles by metal', {
      dimensions: [{ kind: 'direct', fieldId: kettle('metal') }],
      filters: [{ kind: 'dateRange', fieldId: kettle('sold_on') }],
      measures: [
        {
          kind: 'inline',
          measureId: `${NS}:measure.kettles`,
          label: 'Kettles',
          operator: { kind: 'count' },
        },
        {
          kind: 'inline',
          measureId: `${NS}:measure.kettle_price`,
          label: 'Price',
          operator: { kind: 'sum', fieldId: kettle('price') },
        },
      ],
      outputs: [{ kind: 'table' }],
    } as never),
  ]);
}
