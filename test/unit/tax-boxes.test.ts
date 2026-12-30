/**
 * TAX-BOXES-1: what the tax engine puts into the shared catalogues, where the
 * real sign-in keeps it closed, and the mark of a tax the company owes itself
 * on the sales tax page. Every rate and name is invented.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  reviewShown,
  taxProposal,
  versionWords,
} from '../../apps/web/src/tax-settings.js';
import { engineSourceIndex } from '../../packages/canonical-model/src/engine-sources.js';
import { recordSourceId } from '../../packages/canonical-model/src/record-sources.js';
import { isOneOf } from '../../packages/canonical-model/src/source-condition.js';
import {
  openedSourceReport,
  REST_LINE,
} from '../../packages/canonical-model/src/source-report-body.js';
import { composeSourceReport } from '../../packages/canonical-model/src/source-report-read.js';
import {
  ROWS_COLUMN,
  SourceReportChoicesSchema,
} from '../../packages/canonical-model/src/source-report.js';
import { wearTableRows } from '../../packages/canonical-model/src/wear-tables.js';
import { STEP_CATALOG } from '../../packages/canonical-model/src/step-catalog.js';
import {
  TAX_RETURN_BOXES_SOURCE,
  TAX_RETURNS_SOURCE,
  TAX_ROWS_SOURCE,
  TAX_WEAR_SOURCE,
  taxSources,
} from '../../packages/canonical-model/src/tax-sources.js';
import '../../packages/domain/src/bookkeeping/definition.js';
import { customizationTargets } from '../../packages/customization/src/index.js';
import {
  STAFF_PARTS_CLOSED,
  staffMakesLists,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import type { TaxSettings } from '../../packages/postgres-provider/src/tax-catalog.js';
import { entity, field, MACHINE, shop } from '../helpers/role-reads-fixture.js';
import { sourceReportPatch } from '../helpers/source-report-designs.js';
import { sortSourceRows } from '../helpers/source-report-rows.js';
import { supplierTaxApplication } from '../helpers/supplier-tax-design.js';

const names = (definition: unknown) =>
  taxSources(definition).map(({ sourceId }) => sourceId);

test('a design with tax offers the rows, the returns and their boxes; without tax only the wear table, without books nothing', () => {
  const withTax = names(supplierTaxApplication().authored);
  for (const source of [
    TAX_ROWS_SOURCE,
    TAX_RETURNS_SOURCE,
    TAX_RETURN_BOXES_SOURCE,
    TAX_WEAR_SOURCE,
  ])
    assert.ok(withTax.includes(source), source);
  const { before } = supplierTaxApplication();
  assert.deepEqual(names({ ...before, documentTaxes: [] }), [TAX_WEAR_SOURCE]);
  assert.deepEqual(names({}), []);
});

test('the real sign-in opens none of it: the form, the lists and both buttons are closed parts', () => {
  const { authored } = supplierTaxApplication();
  const closed = STAFF_PARTS_CLOSED.untilOwnReview;
  const form = sourceReportPatch(
    authored,
    'northstar.app:surface.bookkeeping_draft_list',
    { ready: 'tax_form' },
  );
  assert.equal(form.kind, 'addReportRevision');
  assert.match(JSON.stringify(form), /"sourceId"/u);
  assert.ok(closed.addReportRevision!.includes('sourceId'));
  assert.equal(staffMakesLists(), false);
  const ready = customizationTargets(authored as never).lists.find(
    ({ surfaceId }) => surfaceId === TAX_RETURNS_SOURCE,
  )!.ofSource!.ready![0]!.patches as readonly {
    readonly kind: string;
  }[];
  const buttons = ready.filter(({ kind }) => kind === 'addPopupActionRevision');
  assert.equal(buttons.length, 2);
  for (const button of buttons)
    assert.match(JSON.stringify(button), /"kind":"engineAction"/u);
  assert.ok(closed.addPopupActionRevision!.includes('kind=engineAction'));
});

test('filing and taking back post only by a person’s yes, and are no step of anything else', () => {
  for (const kind of ['fileTaxReturn', 'undoTaxReturn'] as const) {
    const entry = STEP_CATALOG[kind];
    assert.equal(entry.onlyByYes, 'posts');
    assert.ok(entry.notAStep, kind);
    assert.ok(typeof entry.button !== 'string', kind);
    assert.equal(entry.button.keys, 'derived');
    assert.equal(entry.button.compared, 'underLocks');
  }
});

test('the module that owns the table of wear hands it in: of 200.00 in class 8, 40.00 by the version in use and 60.00 by the proposal', () => {
  const eight = wearTableRows().filter(
    ({ wearClass, acquiredFrom, usedFrom, version }) =>
      wearClass === '8' &&
      (version.startsWith('2')
        ? acquiredFrom === '2025-01-01' && usedFrom === null
        : usedFrom === '2024-01-01'),
  );
  assert.deepEqual(
    eight.map(({ rate, firstYear, leftOut, version }) => [
      rate,
      firstYear,
      leftOut,
      version,
    ]),
    [
      ['20', '20', '10', '1, in use'],
      ['20', '30', '10', '2, a proposal'],
    ],
  );
  const proposal = eight.at(-1)!;
  assert.match(proposal.confirmed, /confirm with your accountant/u);
  assert.match(proposal.address!, /^https:/u);
});

const settings: TaxSettings = {
  companyId: '11111111-1111-4111-8111-111111111111',
  places: [{ placeId: 'place-1', label: 'Place 1' }],
  taxes: [{ componentId: 'tax-a', label: 'Tax A', placeId: 'place-1' }],
  rules: [],
  codes: [],
  numbers: [],
  history: [],
  accounts: [],
};
const typed = (owed: string) =>
  taxProposal(settings, 'code', {
    code: 'Y',
    label: 'Code Y',
    from: '2026-02-01',
    tax0: 'tax-a',
    rate0: '5',
    back0: '40',
    ...(owed && { owed0: owed }),
  });

test('the mark is typed by a person, said in words, and a code without it keeps its bytes', () => {
  const parts = (owed: string) =>
    (typed(owed).body.version as { components: Record<string, unknown>[] })
      .components;
  assert.equal(parts('yes')[0]!.ownedByUs, true);
  assert.ok(!('ownedByUs' in parts('')[0]!));
  // Whatever else a browser sends is no mark.
  assert.ok(!('ownedByUs' in parts('on')[0]!));
  const shown = (owed: string) =>
    reviewShown(settings, {
      reviewId: settings.companyId,
      digest: 'd',
      action: 'putCode',
      proposal: typed(owed).body as never,
      replaces: [],
    });
  assert.match(
    shown('yes').rows.at(-1)!.join(' '),
    /5 %, owed by the company itself on what it buys, 40 % of it claimed back/u,
  );
  assert.match(shown('yes').notes.join(' '), /for your accountant to say/u);
  assert.doesNotMatch(JSON.stringify(shown('')), /itself/u);
  assert.equal(
    versionWords(settings, {
      version: 1,
      effectiveFrom: '2026-02-01',
      until: null,
      counts: true,
      enteredAt: '2026-01-01T00:00:00Z',
      enteredBy: settings.companyId,
      components: [
        {
          componentId: 'tax-a',
          label: 'Tax A',
          ratePercent: '5.000000',
          recoverablePercent: '0.000000',
          ownedByUs: true,
        },
      ],
    }),
    'Tax A (Place 1) 5 %, owed by the company itself on what it buys, nothing claimed back on your bills',
  );
});

test('each named line of a report over a type a company made opens the rows it counts', () => {
  const list = `${entity(MACHINE).replace(':entity.', ':surface.')}_list`;
  const sources = engineSourceIndex(shop().authored);
  const sourceId = recordSourceId(list);
  const name = field(`${MACHINE}_name`);
  const line = (lineId: string, ...of: string[]) => ({
    kind: 'sorted',
    lineId,
    label: `Line ${lineId}`,
    when: { where: isOneOf(name, of) },
  });
  const choices = SourceReportChoicesSchema.parse({
    sourceId,
    rows: {
      kind: 'lines',
      against: false,
      // The second takes only what the first left.
      lines: [
        line('one', 'Saw', 'Drill'),
        line('two', 'Drill', 'Lathe'),
        { kind: 'sum', lineId: 'both', label: 'Both', of: ['one', 'two'] },
      ],
      rest: 'Others',
      onlyFilled: false,
    },
    figures: [{ columnId: ROWS_COLUMN, label: 'How many', show: 'net' }],
    total: 'Together',
    csv: false,
  });
  const rows = ['Saw', 'Drill', 'Drill', 'Lathe', 'Press'].map((one) => ({
    [name]: one,
  }));
  const names = (lineId?: string) => {
    const report = openedSourceReport(sources, choices, lineId);
    assert.ok(report, lineId);
    const [part] = composeSourceReport({
      choices: report.choices,
      source: report.source,
      hidden: new Set(),
      readings: [
        {
          sorted: sortSourceRows({
            choices: report.choices,
            source: report.source,
            rows,
            today: '2026-12-30',
          }),
        },
      ],
    });
    return part!.rows.map((row) => [
      row.keys.find((key) => rows.some((one) => one[name] === key)) ??
        row.keys.join(),
      row.cells[0]!.flatMap((cell) => cell.amounts.map((a) => a.value)).join(),
    ]);
  };
  const total = (lineId: string) =>
    names(lineId).find(([key]) => !rows.some((one) => one[name] === key))?.[1];
  assert.deepEqual(names('one').slice(0, 2).sort(), [
    ['Drill', '2'],
    ['Saw', '1'],
  ]);
  assert.deepEqual(names('two')[0], ['Lathe', '1']);
  assert.deepEqual(names(REST_LINE)[0], ['Press', '1']);
  assert.deepEqual(['one', 'two', 'both', REST_LINE].map(total), [
    '3',
    '1',
    '4',
    '1',
  ]);
  // A line that is not there opens the report itself, never other rows.
  assert.equal(openedSourceReport(sources, choices, 'gone')!.behind, undefined);
});
