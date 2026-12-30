/**
 * HOURS-TO-BILL-1: the application two buttons that bill clocked time are
 * tested on, every change drafted by the function the Builder's form or the
 * assistant calls.
 *
 * - "Jobs" (lines, clocked time, pay rates, a customer invoice): time is sold
 *   at a rate per person from a table, each entry up to the next quarter
 *   hour, one line per entry, only once the job is "Time approved".
 * - "Visits" (no lines): time is sold at the visit's own rate, exactly, as
 *   one line without names, approved by nobody.
 * - "Calls" (no lines): time is sold at the customer's own rate, exactly, one
 *   line per person.
 *
 * Jobs and visits are test words only.
 */
import assert from 'node:assert/strict';

import {
  applyCustomizationPatches,
  createChainApplier,
  customPermissionBindings,
  draftLinkedDocument,
  draftTimeBilling,
  draftTimeEntries,
  parseCustomizationPatch,
  preparePatchForRecording,
  withEngineButtons,
  timeBillingTargets,
  type CustomizationPatch,
  type TimeBillingDraftInput,
} from '../../packages/customization/src/index.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { takesAtCost } from '../../packages/customization/src/line-stock.js';
import { deliveriesChange, purchasesChange } from './cost-home-designs.js';
import { readApp } from './labour-cost-fixture.js';
import { rentalApplication } from './line-totals-fixture.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const entity = (local: string) => `${NS}:entity.${local}`;
const relation = (local: string) => `${NS}:relation.${local}`;
const field = (local: string) => `${NS}:field.${local}`;
export const JOB = 'custom_jobs';
export const VISIT = 'custom_visits';
export const CALL = 'custom_calls';
export const BILL = 'custom_customer_bill';
export const SERVICE_INVOICE = 'custom_service_invoice';
export const RATES = 'custom_billing_rates';
export const APPROVED = `${NS}:state.${JOB}_time_approved`;

const PERSON_RATE = JSON.stringify({
  table: entity(RATES),
  value: field(`${RATES}_rate`),
  person: relation(`${RATES}_person`),
});
export const VISIT_RATE = JSON.stringify({ fieldId: field(`${VISIT}_rate`) });

export function timeButton(
  authored: unknown,
  source: string,
  choice: Partial<TimeBillingDraftInput> = {},
  document = BILL,
) {
  const targets = timeBillingTargets(authored).filter((t) =>
    t.mapping.startsWith(`["${entity(source)}","${entity(document)}"`),
  );
  assert.equal(targets.length, 1, `one way to bill the time of ${source}`);
  return draftTimeBilling(targets, 'Bill time', {
    mapping: targets[0]!.mapping,
    ...(source === JOB
      ? {
          rate: PERSON_RATE,
          rounding: 'quarterHourUp',
          detail: 'entry',
          approvedStates: [APPROVED],
        }
      : source === VISIT
        ? { rate: VISIT_RATE, rounding: 'exact', detail: 'total' }
        : {
            rate: targets[0]!.rates.find(
              (r) => r.label === 'Hourly rate of its Customer',
            )!.id,
            rounding: 'exact',
            detail: 'person',
          }),
    ...choice,
  });
}

const link = (from: string, label: string, target: string) => ({
  kind: 'addLink',
  entity: entity(from),
  label,
  target: entity(target),
  required: true,
});
const recordType = (label: string, fields: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields,
});
const set = (patches: readonly unknown[]) => ({ kind: 'changeSet', patches });

/** Jobs take stock at cost, so the company first says how goods come in. */
const ARRIVALS: readonly ((authored: Row) => unknown)[] = [
  (authored) => purchasesChange(authored as never),
  (authored) => deliveriesChange(authored as never),
];

const STEPS: readonly ((authored: Row) => unknown)[] = [
  (authored) =>
    draftLinkedDocument(authored, entity('location'), 'Jobs', 'exactDecimal', {
      linesLabel: 'Work lines',
      valueLabel: 'Quantity',
      columns: [{ label: 'Charge', format: 'money' }],
      headerReference: { label: 'Customer', target: entity('party') },
      reference: { label: 'Product', target: entity('item') },
      stock: 'demandAndTakeWithCost',
      recordCost: true,
      timeEntries: true,
      invoice: { label: 'Customer bill', amountLabel: 'Charge', prefix: 'CB' },
    }),
  () => ({
    kind: 'declareLabourCost',
    entity: entity(JOB),
    worker: entity('party'),
  }),
  () => ({
    kind: 'extendLifecycle',
    entity: entity(JOB),
    states: [{ label: 'Time approved', role: 'inProgress' }],
    transitions: [
      { label: 'Approve time', from: 'Open', to: 'Time approved' },
      { label: 'Close approved', from: 'Time approved', to: 'Closed' },
      { label: 'Withdraw approval', from: 'Time approved', to: 'Open' },
    ],
  }),
  () =>
    set([
      recordType('Billing rates', [
        { label: 'Name', type: 'text', required: true },
        { label: 'Rate', type: 'decimal', scale: 4, required: true },
      ]),
      link(RATES, 'Person', 'party'),
      recordType('Visits', [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
        { label: 'Rate', type: 'decimal', scale: 4 },
      ]),
      link(VISIT, 'Customer', 'party'),
      recordType('Calls', [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
      ]),
      link(CALL, 'Customer', 'party'),
      {
        kind: 'addField',
        entity: entity('party'),
        field: { label: 'Hourly rate', type: 'number' },
      },
    ]),
  ...[VISIT, CALL].map((local) => (authored: Row) => {
    const drafted = draftTimeEntries(authored as never, {
      entityId: entity(local),
    });
    return drafted.length === 1 ? drafted[0] : set(drafted);
  }),
  (authored) => timeButton(authored, JOB),
  (authored) => timeButton(authored, VISIT),
  (authored) => timeButton(authored, CALL),
];

/** A second invoice type a button that bills time can be moved to. */
const SECOND_INVOICE = (authored: Row) =>
  draftLinkedDocument(authored, entity('location'), 'Works', 'exactDecimal', {
    linesLabel: 'Work items',
    valueLabel: 'Quantity',
    columns: [{ label: 'Charge', format: 'money' }],
    headerReference: { label: 'Customer', target: entity('party') },
    reference: { label: 'Product', target: entity('item') },
    stock: 'demandAndTake',
    invoice: { label: 'Service invoice', amountLabel: 'Charge', prefix: 'SI' },
  });

/** The authored application after the first `count` changes (all by default). */
export function timeBillingAuthored(
  count = STEPS.length,
  more: readonly ((authored: Row) => unknown)[] = [],
): {
  base: Row;
  authored: Row;
  patches: readonly CustomizationPatch[];
} {
  const base = readApp();
  const applier = createChainApplier();
  const patches: CustomizationPatch[] = [];
  let authored = base;
  for (const [at, step] of [
    ...(takesAtCost(base) ? [] : ARRIVALS),
    ...STEPS.slice(0, count),
    ...more,
  ].entries()) {
    const parsed = parseCustomizationPatch(step(authored));
    assert.ok(
      parsed.status === 'parsed',
      `change ${String(at)}: ${JSON.stringify(parsed).slice(0, 1500)}`,
    );
    const attempt = (patch: CustomizationPatch) => {
      const applied = applyCustomizationPatches(
        base,
        [...patches, patch],
        undefined,
        true,
        undefined,
        applier,
      );
      assert.ok(
        applied.status === 'applied',
        `change ${String(at)}: ${JSON.stringify(applied).slice(0, 1500)}`,
      );
      return applied.authored as Row;
    };
    const recorded = preparePatchForRecording(parsed.patch);
    const next = attempt(recorded);
    // As Save does: the buttons an engine brings are written into the change.
    const patch = withEngineButtons(recorded, authored, next);
    authored = patch === recorded ? next : attempt(patch);
    patches.push(patch);
  }
  authored.package = base.package;
  return { base, authored, patches };
}
export const BEFORE_BUTTONS = STEPS.length - 3;

export const releaseOf = (authored: Row) =>
  nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled') as Row,
    authored,
    customPermissionBindings(authored),
  );
let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
export const timeBillingRelease = () =>
  (fixture ??= releaseOf(timeBillingAuthored().authored));

/** Two invoice types and no button that bills time: a test publishes them. */
export function twoInvoiceTypes(
  more: readonly ((authored: Row) => unknown)[] = [],
) {
  const { authored } = timeBillingAuthored(BEFORE_BUTTONS, [
    SECOND_INVOICE,
    ...more,
  ]);
  return {
    release: rentalApplication(
      authored as never,
      customPermissionBindings(authored),
    ),
    button: (document: string) => timeButton(authored, VISIT, {}, document),
  };
}
