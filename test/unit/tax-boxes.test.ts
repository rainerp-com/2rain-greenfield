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
import { STEP_CATALOG } from '../../packages/canonical-model/src/step-catalog.js';
import {
  TAX_RETURN_BOXES_SOURCE,
  TAX_RETURNS_SOURCE,
  TAX_ROWS_SOURCE,
  TAX_WEAR_SOURCE,
  taxSources,
} from '../../packages/canonical-model/src/tax-sources.js';
import { customizationTargets } from '../../packages/customization/src/index.js';
import {
  STAFF_PARTS_CLOSED,
  staffMakesLists,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import type { TaxSettings } from '../../packages/postgres-provider/src/tax-catalog.js';
import { sourceReportPatch } from '../helpers/source-report-designs.js';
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
    assert.equal(entry.button.keys, 'derived');
    assert.equal(entry.button.compared, 'underLocks');
  }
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
