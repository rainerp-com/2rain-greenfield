/**
 * PAIRS-1: the parts an owner adds through Customize, one entry for each
 * change kind and for each option of one that changes what happens. A part is
 * drafted by the product's own drafting function where there is one, so a
 * choice the form would not offer is seen as such.
 *
 * `slot`: parts with one slot are choices of the same thing (a booking that is
 * tracked, or only scheduled). `needs` names slots: the pair's other part
 * fills one when it can, the slot's first part fills it otherwise. A need
 * with a dot names one part, where only that choice will do.
 */
import { orderTypesOf } from '../../packages/canonical-model/src/expected-design.js';
import { EXPECTED, KILN_LISTS } from './expected.js';
import { listChange, structureMember } from './structure-fixture.js';
import assert from 'node:assert/strict';

import {
  normalizeApplicationPackage,
  outsideViewsOf,
  ROLE_CHOICES,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  bookingStatesTargets,
  boardTargets,
  calendarTargets,
  composeStaffRole,
  customizationTargets,
  draftReport,
  draftMeasure,
  draftBoardRevision,
  draftBookableResource,
  draftBookingClass,
  draftBookingSet,
  draftBookingSlot,
  draftBookingStates,
  draftCalendarRevision,
  draftEditStages,
  draftLineBilling,
  draftLinkedDocument,
  draftLinkedStep,
  draftMapRevision,
  draftOpenedRecord,
  draftPriceRule,
  priceRuleTargets,
  draftResourceEligibility,
  draftResourceRowsRevision,
  draftResourceStatusChange,
  draftSettlement,
  draftSupplierSettlement,
  LINE_CREDIT_LEFT_OUT,
  draftSlotDates,
  draftSlotExchange,
  draftSlotLate,
  draftSlotPeriod,
  draftSlotStock,
  draftTimeBilling,
  draftTimelineViewFromInput,
  draftWorkLog,
  draftWorkPlan,
  editStageTargets,
  lineBillingKey,
  lineBillingTargets,
  type LineBillingTarget,
  linkedStepTargets,
  mapTargets,
  openedRecordTargets,
  slotDatesTargets,
  slotExchangeTargets,
  slotLateTargets,
  slotPeriodTargets,
  slotStockTargets,
  takenBillingTargets,
  timeBillingTargets,
  timeEntriesChange,
  workPlanOffers,
  CustomizationPatchSchema,
  preparePatchForRecording,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { recordCopyOffers } from '../../packages/customization/src/change-kinds/declare-record-copy.js';
import { calculatedDisplayDraft } from '../../packages/customization/src/calculated-display-draft.js';
import {
  collectTargets,
  draftCollect,
} from '../../packages/customization/src/collect-draft.js';
import {
  bookingRuleTargets,
  draftResourcePlanChange,
  lifecycleStateField,
} from '../../packages/customization/src/booking-rules.js';
import { draftCustomerCreditRefund } from '../../packages/customization/src/customer-credit-refund.js';
import { bookingClassTargets } from '../../packages/customization/src/booking-class.js';
import { reportTargets } from '../../packages/customization/src/report-revision.js';
import { returnCreditMembers } from '../../packages/customization/src/return-credit-draft.js';
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import { RENTAL_CHARGE } from './logic-block-fixture.js';
import {
  BILL,
  companyAuthored,
  entity,
  field,
  ITEM,
  JOB,
  link,
  listOf,
  moment,
  money,
  NS,
  operation,
  ORDER,
  PARTY,
  recordType,
  relation,
  set,
  state,
  transition,
  UNIT,
  type Row,
} from './part-pairs-company.js';

type Chain = readonly CustomizationPatch[];
export interface Part {
  readonly id: string;
  /** What an owner calls it. */
  readonly label: string;
  /** The block of `block-pairs.ts` it belongs to. */
  readonly block: string;
  readonly kinds: readonly string[];
  readonly slot?: string;
  readonly needs?: readonly string[];
  readonly draft: (authored: Row, chain: Chain) => unknown;
}

const v = 'v6';
const LINES = `${ORDER}_lines`;
const TASKS = `${JOB}_lines`;
const DELIVERY = 'custom_deliveries';
const ROLE = 'second-person';
const normal = (authored: Row) =>
  normalizeApplicationPackage(structuredClone(authored) as never);
const rowsOf = (authored: Row, key: string) => (authored[key] ?? []) as Row[];
const targetOf = (value: unknown) => String((value as Row).targetId);
const only = <T>(found: readonly T[], what: string): T => {
  if (found.length < 1) throw new Error(`NOT OFFERED: ${what}`);
  return found[0]!;
};
const action = (type: string, name: string) =>
  operation(`${type}_action_${name}`);
const stateField = (authored: Row, type: string) =>
  lifecycleStateField(
    String(
      only(
        rowsOf(authored, 'stateMachines').filter(
          (m) => targetOf(m.entity) === entity(type),
        ),
        `the stages of ${type}`,
      ).machineId,
    ),
  );
const role = (name: string) => `northstar.ledger:role.${name}`;

/** The package after more changes, for a drafting function's next step. */
const after = (chain: Chain, changes: readonly unknown[]): Row => {
  const result = applyCustomizationPatches(companyAuthored(), [
    ...chain,
    ...changes.map((one) =>
      preparePatchForRecording(CustomizationPatchSchema.parse(one)),
    ),
  ]);
  if (result.status !== 'applied') throw new Error(result.message);
  return result.authored as Row;
};
/** A bill of a supplier for freight, posted to an expense account. */
function supplierBill(): unknown[] {
  const own = 'custom_supplier_bills';
  return [
    recordType('Supplier bills', [
      { label: 'Currency', type: 'currency', required: true },
      { label: 'Number', type: 'text' },
      { label: 'Document date', type: 'date' },
      money('Asked', true),
      ...['Subtotal', 'Total', 'Applied', 'Balance'].map((one) => money(one)),
    ]),
    link(own, 'Supplier', PARTY, true),
    {
      kind: 'declareLifecycle',
      entity: entity(own),
      initial: 'Draft',
      states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map(
        (label) => ({ label }),
      ),
      transitions: [
        { label: 'Issue', from: 'Draft', to: 'Open' },
        { label: 'Void', from: 'Open', to: 'Void' },
      ],
    },
    {
      kind: 'declareOpenItem',
      entity: entity(own),
      direction: 'payable',
      side: 'debit',
      counterparty: relation(`${own}_supplier`),
      currencyField: field(`${own}_currency`),
      numberField: field(`${own}_number`),
      documentDateField: field(`${own}_document_date`),
      subtotalField: field(`${own}_subtotal`),
      totalField: field(`${own}_total`),
      appliedField: field(`${own}_applied`),
      balanceField: field(`${own}_balance`),
      amountField: field(`${own}_asked`),
      states: {
        draft: state(`${own}_draft`),
        open: state(`${own}_open`),
        partiallySettled: state(`${own}_partially_settled`),
        settled: state(`${own}_settled`),
        void: state(`${own}_void`),
      },
      issue: transition(`${own}_issue`),
      void: transition(`${own}_void`),
      numbering: { prefix: 'SB' },
    },
    {
      kind: 'declareOpenItemPosting',
      entity: entity(own),
      defaultRoleId: role('expense'),
      allowedRoleIds: [role('expense')],
    },
  ];
}

const parts: Part[] = [];
const part = (
  id: string,
  label: string,
  kinds: string | readonly string[],
  draft: Part['draft'] | object,
  more: { slot?: string; needs?: readonly string[] } = {},
) =>
  parts.push({
    id,
    label,
    block: id.split('.')[0]!,
    kinds: typeof kinds === 'string' ? [kinds] : kinds,
    draft: typeof draft === 'function' ? (draft as Part['draft']) : () => draft,
    ...more,
  });

// ---- Stages of the order: one choice, made when the stages are made -------
const orderStages = (more: Row = {}, agreed: Row = {}) => ({
  kind: 'declareLifecycle',
  entity: entity(ORDER),
  initial: 'Draft',
  states: [
    { label: 'Draft' },
    { label: 'Agreed', role: 'inProgress', ...agreed },
    { label: 'Done', role: 'success' },
    { label: 'Cancelled', role: 'blocked' },
  ],
  transitions: [
    { label: 'Agree', from: 'Draft', to: 'Agreed' },
    { label: 'Finish', from: 'Agreed', to: 'Done' },
    { label: 'Reopen', from: 'Agreed', to: 'Draft' },
    { label: 'Cancel', from: 'Draft', to: 'Cancelled', cancels: true },
  ],
  ...more,
});
part('stage.plain', 'Stages on orders', 'declareLifecycle', orderStages(), {
  slot: 'stages',
});
part(
  'stage.locked',
  'Stages on orders, not edited once agreed',
  'declareLifecycle',
  orderStages({}, { locked: true }),
  { slot: 'stages' },
);

// ---- Records, fields, links -----------------------------------------------
part('record.field', 'One more field on orders', 'addField', {
  kind: 'addField',
  entity: entity(ORDER),
  field: { label: 'Reference', type: 'text' },
});
part('record.lineField', 'One more amount on order lines', 'addField', {
  kind: 'addField',
  entity: entity(LINES),
  field: { label: 'Surcharge', type: 'decimal', scale: 2 },
});
part('record.billField', 'One more field on bills', 'addField', {
  kind: 'addField',
  entity: entity(BILL),
  field: { label: 'Reference', type: 'text' },
});
part('record.itemField', 'One more field on items', 'addField', {
  kind: 'addField',
  entity: ITEM,
  field: { label: 'Brand', type: 'text' },
});
part('record.choice', 'One more choice', 'addChoice', {
  kind: 'addChoice',
  enumField: field(`${ORDER}_priority`),
  option: 'Low',
});
part('record.moment', 'A date and time on jobs', 'addDateTimeField', {
  kind: 'addDateTimeField',
  schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId: entity(JOB) },
  fieldId: field(`${JOB}_expected_at`),
  label: 'Expected at',
  required: false,
  zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});
part(
  'record.address',
  'An address on orders',
  'addAddressField',
  {
    kind: 'addAddressField',
    schemaVersion: v,
    entity: entity(ORDER),
    fieldId: field(`${ORDER}_site`),
    label: 'Site',
    required: false,
  },
  { slot: 'address' },
);
part(
  'link.later',
  'A link from orders to a unit',
  'addLink',
  link(ORDER, 'Unit wanted', entity(UNIT)),
);
part(
  'link.line',
  'A link from order lines to a unit',
  'addLink',
  link(LINES, 'For unit', entity(UNIT)),
);
part('line.second', 'A second list of lines on orders', 'addLineTable', {
  kind: 'addLineTable',
  entity: entity(ORDER),
  label: 'Extras',
  fields: [
    { label: 'What', type: 'text', required: true },
    { label: 'Charge', type: 'decimal', scale: 2 },
  ],
});
part('line.fill', 'Job tasks filled from the order', 'declareLineFill', {
  kind: 'declareLineFill',
  schemaVersion: v,
  recordType: entity(JOB),
  lines: relation(`${TASKS}_parent`),
  sourceLink: relation(`${JOB}_order`),
  sourceLines: relation(`${LINES}_parent`),
  quantity: field(`${JOB}_count`),
  map: [
    {
      from: field(`${LINES}_description`),
      to: field(`${TASKS}_what`),
      scaled: false,
    },
    {
      from: field(`${LINES}_quantity`),
      to: field(`${TASKS}_hours`),
      scaled: true,
    },
  ],
  states: [state(`${JOB}_open`)],
});
// Everything that may go along does: an order cannot be saved without most.
part(
  'line.copy',
  'A copy of an order with its lines',
  'declareRecordCopy',
  (authored: Row) =>
    ({
      kind: 'declareRecordCopy',
      entity: entity(ORDER),
      name: 'Again',
      along: recordCopyOffers(authored as never)
        .find((one) => one.entityId === entity(ORDER))!
        .parts.map(({ value }) => value),
      starts: 'asTheyWere',
    }) as never,
);
part(
  'line.structure',
  'An order line can be another order',
  ['addLink', 'declareStructure'],
  set([
    link(LINES, 'Inner order', entity(ORDER)),
    {
      kind: 'declareStructure',
      schemaVersion: v,
      recordType: entity(ORDER),
      lines: relation(`${LINES}_parent`),
      child: relation(`${LINES}_inner_order`),
      quantity: field(`${LINES}_quantity`),
      item: relation(`${LINES}_product`),
    },
  ]),
);

// ---- Stages changed later --------------------------------------------------
part(
  'stage.more',
  'A further stage on orders',
  'extendLifecycle',
  {
    kind: 'extendLifecycle',
    entity: entity(ORDER),
    states: [{ label: 'Paused' }],
    transitions: [
      { label: 'Pause', from: 'Agreed', to: 'Paused' },
      { label: 'Resume', from: 'Paused', to: 'Agreed' },
    ],
  },
  { needs: ['stages'] },
);
part(
  'stage.second',
  'A second action that agrees an order',
  'extendLifecycle',
  {
    kind: 'extendLifecycle',
    entity: entity(ORDER),
    states: [],
    transitions: [{ label: 'Agree by phone', from: 'Draft', to: 'Agreed' }],
  },
  { needs: ['stages'] },
);
part(
  'stage.cancels',
  'An action means cancelling (jobs: Put back)',
  'extendLifecycle',
  {
    kind: 'extendLifecycle',
    entity: entity(JOB),
    states: [{ label: 'Dropped', role: 'blocked' }],
    transitions: [
      { label: 'Drop', from: 'Under way', to: 'Dropped', cancels: true },
    ],
  },
);
const editable = (type: string, stage: string) => (authored: Row) =>
  draftEditStages(editStageTargets(normal(authored)), entity(type), [stage]);
part(
  'stage.editable',
  'Orders can be edited once agreed',
  'extendLifecycle',
  editable(ORDER, 'Agreed'),
  { needs: ['stages'] },
);
part(
  'stage.editableJob',
  'Jobs can be edited while under way',
  'extendLifecycle',
  editable(JOB, 'Under way'),
);
part(
  'stage.lines',
  'Stages on each task',
  'declareLifecycle',
  {
    kind: 'declareLifecycle',
    entity: entity(TASKS),
    initial: 'To do',
    states: [{ label: 'To do' }, { label: 'Ready', role: 'success' }],
    transitions: [
      { label: 'Mark ready', from: 'To do', to: 'Ready' },
      { label: 'Not ready', from: 'Ready', to: 'To do' },
    ],
  },
  { slot: 'taskStages' },
);

// ---- Rules -----------------------------------------------------------------
part('rule.value', 'A job without a note is refused', 'addValidation', {
  kind: 'addValidation',
  rule: {
    kind: 'validationRule',
    schemaVersion: v,
    ruleId: `${NS}:rule.custom_jobs_note`,
    targetId: entity(JOB),
    boundOperationIds: [action(JOB, 'start')],
    trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: v },
    absence: { kind: 'validationThreeValued', schemaVersion: v },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: 'Write a note before the job starts.',
    fieldAnchors: [field(`${JOB}_note`)],
    predicate: {
      schemaVersion: v,
      kind: 'required',
      operand: {
        schemaVersion: v,
        kind: 'field',
        fieldId: field(`${JOB}_note`),
        select: 'value',
      },
    },
  },
});
const waits = (type: string, move: string, requires: Row, more: Row = {}) => ({
  kind: 'guardMove',
  entity: entity(type),
  action: move,
  requires,
  ...more,
});
part(
  'rule.linked',
  'A job starts only when its order is agreed',
  'guardMove',
  waits(JOB, 'Start', {
    kind: 'linkedIn',
    link: relation(`${JOB}_order`),
    states: ['Agreed'],
  }),
  { needs: ['stages'] },
);
part(
  'rule.linkedWarns',
  'Starting a job warns when its unit is in repair',
  'guardMove',
  waits(
    JOB,
    'Start',
    {
      kind: 'linkedIn',
      link: relation(`${JOB}_unit`),
      states: ['Available'],
      whenEmpty: 'allow',
    },
    { otherwise: 'warn' },
  ),
);
part(
  'rule.notBooked',
  'A booked unit is not sent to repair',
  'guardMove',
  waits(UNIT, 'Send to repair', { kind: 'notBooked' }),
  { needs: ['booking'] },
);
part(
  'rule.lineAnswers',
  'A job finishes when its tasks are good',
  'guardMove',
  waits(JOB, 'Finish', {
    kind: 'linesIn',
    lines: relation(`${TASKS}_parent`),
    field: field(`${TASKS}_result`),
    answers: ['Good'],
  }),
);
part(
  'rule.partsTaken',
  'An order finishes when everything was taken',
  'guardMove',
  waits(ORDER, 'Finish', { kind: 'partsTaken' }),
  { needs: ['stages', 'stock'] },
);
part(
  'rule.partsBack',
  'An order is cancelled when nothing taken is still out',
  'guardMove',
  waits(ORDER, 'Cancel', { kind: 'partsBack' }),
  { needs: ['stages', 'stock'] },
);
part(
  'rule.partsBilled',
  'An order finishes when what was taken is billed',
  'guardMove',
  waits(ORDER, 'Finish', { kind: 'partsBilled' }),
  { needs: ['stages', 'raise.billTaken'] },
);
part(
  'rule.billsPaid',
  'An order finishes, and lets go of what it books, when its bills are paid',
  'guardMove',
  waits(ORDER, 'Finish', { kind: 'billsPaid', atOut: true }),
  { needs: ['stages', 'raise.billTaken', 'books.bill'] },
);
part(
  'rule.creditLimit',
  "An order is agreed only within its customer's credit limit",
  'guardMove',
  waits(ORDER, 'Agree', {
    kind: 'creditLimit',
    customer: relation(`${ORDER}_customer`),
    limit: field('party_credit_limit'),
    amount: {
      field: field(`${LINES}_amount`),
      lines: relation(`${LINES}_parent`),
    },
    agreed: ['Agreed'],
  }),
  { needs: ['stages'] },
);
part(
  'kept.while',
  'A started job stays as it is while its order is agreed',
  'declareKeptWhile',
  {
    kind: 'declareKeptWhile',
    entity: entity(JOB),
    link: relation(`${JOB}_order`),
    linkedStates: [`${NS}:state.${ORDER}_agreed`],
    states: ['under_way', 'finished'].map((one) => `${NS}:state.${JOB}_${one}`),
    actions: ['start', 'put_back'].map(
      (one) => `${NS}:transition.${JOB}_${one}`,
    ),
  },
  { needs: ['stages'] },
);
part(
  'kept.links',
  'A job can be archived while bills name it',
  'declareKeptLinks',
  {
    kind: 'declareKeptLinks',
    entity: entity(JOB),
    links: [relation(`${BILL}_lines_job`)],
  },
);
part(
  'link.changes',
  'The customer of a job may be changed later',
  'declareLinkLater',
  {
    kind: 'declareLinkLater',
    entity: entity(JOB),
    links: [relation(`${JOB}_customer`)],
    change: 'yes',
  },
);
part(
  'rule.clocksStopped',
  'A job finishes when nobody is clocked in',
  'guardMove',
  waits(JOB, 'Finish', { kind: 'clocksStopped' }),
  { needs: ['clock'] },
);
part(
  'rule.linkedHere',
  'An order finishes when its jobs are finished',
  'guardMove',
  waits(ORDER, 'Finish', {
    kind: 'linkedHereIn',
    link: relation(`${JOB}_order`),
    states: ['Finished'],
    whenNone: 'allow',
  }),
  { needs: ['stages'] },
);
part(
  'rule.counted',
  'An order finishes when all is delivered',
  'guardMove',
  (authored) =>
    waits(ORDER, 'Finish', {
      kind: 'countedInFull',
      count: String(
        only(
          rowsOf(authored, 'progressMeasures').filter(
            (m) => m.sourceLineType === entity(LINES),
          ),
          'a count of the order lines',
        ).id,
      ),
    }),
  { needs: ['stages', 'count'] },
);
part(
  'rule.signed',
  'An order is agreed when the customer signed',
  'guardMove',
  waits(ORDER, 'Agree', {
    kind: 'signed',
    field: field(`${ORDER}_signature`),
  }),
  { needs: ['stages', 'signature'] },
);

// ---- Approvals -------------------------------------------------------------
const approve = (type: string, move: string, more: Row = {}) => ({
  kind: 'requireApproval',
  entity: entity(type),
  action: move,
  ...more,
});
part(
  'approval.order',
  'Agreeing an order needs approval',
  'requireApproval',
  approve(ORDER, 'Agree'),
  { needs: ['stages'], slot: 'approval' },
);
part(
  'approval.role',
  'The same, by a named role',
  'requireApproval',
  approve(ORDER, 'Agree', { approver: { kind: 'role', roleKey: ROLE } }),
  { needs: ['stages', 'role'], slot: 'approvalRole' },
);
part(
  'approval.values',
  'The approver sees values entered for it',
  'requireApproval',
  approve(ORDER, 'Agree', { argumentFields: [field(`${ORDER}_note`)] }),
  { needs: ['stages'], slot: 'approval' },
);
part(
  'approval.edits',
  'Edits of an agreed order need approval',
  'requireApproval',
  {
    kind: 'requireApproval',
    entity: entity(ORDER),
    changes: true,
    whileIn: ['Agreed'],
  },
  { needs: ['stages'] },
);
part(
  'approval.job',
  'Finishing a job needs approval',
  'requireApproval',
  approve(JOB, 'Finish'),
);
part(
  'approval.unit',
  'Sending a unit to repair needs approval',
  'requireApproval',
  approve(UNIT, 'Send to repair'),
);
part(
  'approval.lines',
  'Marking a task ready needs approval',
  'requireApproval',
  approve(TASKS, 'Mark ready'),
  { needs: ['taskStages'] },
);

// ---- Bookings ---------------------------------------------------------------
const books =
  (
    owner: string,
    name: string,
    label: string,
    more: Row = {
      fulfilment: 'tracked',
      maxBackdateDays: 31,
    },
  ) =>
  (authored: Row) => {
    const resources = bookableResourceTargets(authored as never);
    const bookable = rowsOf(authored, 'operations').some(
      (op) =>
        (op.booking as Row | undefined)?.resourceEntity === entity(UNIT) &&
        op.lifecycle !== 'retired',
    );
    const resource = bookable
      ? []
      : [
          draftBookableResource(resources, {
            kind: 'declareBookableResource',
            bookableResource: { action: 'declare', entityId: entity(UNIT) },
          }),
        ];
    const slot = draftBookingSlot(
      resources,
      bookingOwnerTargets(authored as never),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId: entity(owner),
          resourceEntityId: entity(UNIT),
          role: name,
          roleLabel: label,
          // Where a type has more than one right to change it, the form asks.
          writePermission: `${NS}:permission.${owner}_update`,
          ...more,
        },
      },
      resource,
    );
    return resource.length ? set([...resource, slot]) : slot;
  };
const BOOKING = ['declareBookableResource', 'declareBookingSlot'];
part(
  'booking.tracked',
  'An order books a unit, handed over and returned',
  BOOKING,
  books(ORDER, 'unit', 'Unit'),
  { slot: 'booking' },
);
part(
  'booking.scheduled',
  'An order books a unit, hours only',
  BOOKING,
  books(ORDER, 'unit', 'Unit', { fulfilment: 'scheduled' }),
  { slot: 'booking' },
);
part(
  'booking.line',
  'A task books a unit',
  BOOKING,
  books(TASKS, 'tool', 'Tool', {
    fulfilment: 'tracked',
    maxBackdateDays: 31,
  }),
);
part(
  'booking.job',
  'A job books a unit, hours only',
  BOOKING,
  books(JOB, 'helper', 'Helper', { fulfilment: 'scheduled' }),
);
const slotOf = <T extends { readonly slotId: string }>(
  targets: readonly T[],
): T =>
  only(
    targets.filter((t) => t.slotId.includes(`${ORDER}_unit`)),
    'the booking of a unit on orders',
  );
part(
  'booking.stages',
  'A unit is booked only on an agreed order',
  'limitBookingStates',
  (authored: Row) => {
    const targets = bookingStatesTargets(authored);
    return draftBookingStates(targets, {
      kind: 'limitBookingStates',
      bookingStates: {
        action: 'limit',
        slotId: slotOf(targets).slotId,
        states: ['Agreed'],
        release: true,
      },
    })[0];
  },
  { needs: ['stages', 'booking'] },
);
part(
  'booking.stock',
  'Hand over and Return move the unit in stock',
  'addBookingSlotTasks',
  (authored: Row) => {
    const targets = slotStockTargets(authored);
    return draftSlotStock(targets, {
      action: 'linkStock',
      slotId: slotOf(targets).slotId,
      item: relation(`${UNIT}_stock_item`),
      location: relation(`${UNIT}_kept_at`),
      outLocation: relation(`${UNIT}_out_at`),
    })[0];
  },
  { needs: ['booking'] },
);
part(
  'booking.exchange',
  'The booked unit can be exchanged',
  'addBookingSlotTasks',
  (authored: Row) => {
    const targets = slotExchangeTargets(authored);
    return draftSlotExchange(targets, {
      action: 'allowExchange',
      slotId: slotOf(targets).slotId,
    });
  },
  { needs: ['booking'] },
);
part(
  'booking.dates',
  'The dates of the booking can be changed',
  'addBookingSlotTasks',
  (authored: Row) => {
    const targets = slotDatesTargets(authored);
    return draftSlotDates(targets, {
      action: 'allowDates',
      slotId: slotOf(targets).slotId,
    });
  },
  { needs: ['booking'] },
);
part(
  'booking.late',
  'The booked unit goes out after its booked end, with a new end',
  'addBookingSlotTasks',
  (authored: Row) => {
    const targets = slotLateTargets(authored);
    return draftSlotLate(targets, {
      action: 'allowLate',
      slotId: slotOf(targets).slotId,
    });
  },
  { needs: ['booking.dates'] },
);
part(
  'booking.period',
  'The booking takes the dates of the order',
  'addBookingSlotTasks',
  (authored: Row) => {
    const targets = slotPeriodTargets(authored);
    return draftSlotPeriod(targets, {
      action: 'takePeriod',
      slotId: slotOf(targets).slotId,
      start: field(`${ORDER}_starts_at`),
      end: field(`${ORDER}_ends_at`),
    });
  },
  { needs: ['booking'] },
);
part(
  'booking.blocked',
  'A unit in repair cannot be booked',
  'declareResourceBlock',
  (authored: Row) =>
    set(
      draftResourceStatusChange(
        bookingRuleTargets(authored as never),
        entity(UNIT),
        {
          fieldId: stateField(authored, UNIT),
          values: [state(`${UNIT}_in_repair`)],
        },
      ),
    ),
  { needs: ['booking'] },
);
part(
  'booking.capacity',
  'A unit holds several bookings at once',
  'declareResourceBlock',
  (authored: Row) =>
    set(
      draftResourcePlanChange(
        bookingRuleTargets(authored as never),
        entity(UNIT),
        { capacityFieldId: field(`${UNIT}_places`) },
      ),
    ),
  { needs: ['booking'] },
);
part(
  'booking.hours',
  'Units are booked in working hours only',
  'declareResourceBlock',
  (authored: Row) =>
    set(
      draftResourcePlanChange(
        bookingRuleTargets(authored as never),
        entity(UNIT),
        { calendar: { days: [1, 2, 3, 4, 5], from: '08:00', to: '17:00' } },
      ),
    ),
  { needs: ['booking'] },
);
part(
  'booking.eligible',
  'Only a unit that fits may be booked',
  'declareResourceEligibility',
  (authored: Row) => {
    const offers = bookingRuleTargets(authored as never);
    const hold = only(
      offers.eligibility.filter((t) =>
        t.anchors.some((a) => a.ownerEntity === entity(ORDER)),
      ),
      'a rule for who may be booked on orders',
    );
    return draftResourceEligibility(offers, {
      kind: 'declareResourceEligibility',
      eligibility: {
        action: 'declare',
        holdOperationId: hold.holdOperationId,
        condition: {
          source: 'candidate',
          required: true,
          workFields: [field(`${ORDER}_note`)],
          fieldId: field(`${UNIT}_name`),
        },
      },
    });
  },
  { needs: ['booking'] },
);

part(
  'booking.set',
  'Two bookings of an order are made together',
  [
    'declareBookingSlot',
    'addCalendarResourceRowsRevision',
    'declareBookingSet',
  ],
  (authored: Row, chain: Chain) => {
    const second = books(ORDER, 'spare', 'Spare', { fulfilment: 'scheduled' })(
      authored,
    );
    const slots = [`${NS}:slot.${ORDER}_unit`, `${NS}:slot.${ORDER}_spare`];
    const rows = draftResourceRowsRevision(after(chain, [second]) as never, {
      kind: 'addCalendarResourceRowsRevision',
      label: 'Both units',
      entity: entity(ORDER),
      slotIds: slots,
    });
    const both = draftBookingSet(after(chain, [second, rows]), {
      kind: 'declareBookingSet',
      bookingSet: {
        action: 'declare',
        ownerEntityId: entity(ORDER),
        setKey: 'pair',
        setLabel: 'Both',
        slotIds: slots,
      },
    });
    return set([second, rows, both]);
  },
  { needs: ['booking.scheduled'] },
);
part(
  'booking.class',
  'Units are booked as a pool',
  'declareBookingClass',
  (authored: Row) =>
    draftBookingClass(bookingClassTargets(authored as never), {
      kind: 'declareBookingClass',
      bookingClass: {
        action: 'declare',
        resource: { entityId: ITEM },
        member: { entityId: entity(UNIT) },
        owner: {
          entityId: entity(ORDER),
          writePermission: `${NS}:permission.${ORDER}_update`,
        },
      },
    }),
);

// ---- Stock by lines ---------------------------------------------------------
const takes = (more: Row = {}) => ({
  kind: 'declareLineStock',
  schemaVersion: v,
  recordType: entity(ORDER),
  lines: relation(`${LINES}_parent`),
  noun: 'goods',
  item: relation(`${LINES}_product`),
  quantity: field(`${LINES}_quantity`),
  unit: field(`${LINES}_unit`),
  location: { on: 'line', link: relation(`${LINES}_take_from`) },
  take: { when: 'button' },
  costing: 'quantityOnly',
  ...more,
});
part('stock.lines', 'Order lines take stock', 'declareLineStock', takes(), {
  slot: 'stock',
});
part(
  'stock.cost',
  'Order lines take stock at cost, on the order',
  'declareLineStock',
  takes({ costing: 'withCost', costObjectLink: 'record' }),
  { slot: 'stock', needs: ['orderCost'] },
);
part(
  'stock.hold',
  'Agreeing an order holds its stock',
  'declareLineStock',
  takes({
    hold: {
      on: [action(ORDER, 'agree')],
      releaseOn: [
        action(ORDER, 'reopen'),
        action(ORDER, 'finish'),
        action(ORDER, 'cancel'),
      ],
    },
  }),
  { slot: 'stock', needs: ['stages'] },
);
part(
  'stock.stage',
  'Stock is taken only once the order is agreed',
  'declareLineStock',
  takes({ take: { when: 'button', inStates: [state(`${ORDER}_agreed`)] } }),
  { slot: 'stock', needs: ['stages'] },
);
part(
  'stock.partBack',
  'A part of what was taken can come back',
  'declareLineStock',
  takes({ partReturns: true, costing: 'withCost' }),
  { slot: 'stock' },
);
const flow = (direction: string, more: Row = {}) => ({
  kind: 'declareItemFlow',
  schemaVersion: v,
  label: 'Orders',
  direction,
  recordType: entity(ORDER),
  lines: relation(`${LINES}_parent`),
  item: relation(`${LINES}_product`),
  quantity: field(`${LINES}_quantity`),
  settled: { kind: 'none' },
  states: [state(`${ORDER}_agreed`)],
  ...more,
});
part(
  'stock.planned',
  'Order lines count as planned demand',
  'declareItemFlow',
  flow('demand'),
  { needs: ['stages'], slot: 'flow' },
);
part(
  'stock.plannedLeft',
  'Only what was not yet taken counts as demand',
  'declareItemFlow',
  flow('demand', { settled: { kind: 'lineStock' } }),
  { needs: ['stages', 'stock'], slot: 'flow' },
);
// BUY-FROM-LIST-1: orders to a supplier as the Builder's form makes them, whose
// lines count as on order, and the buying list that orders into them.
part(
  'stock.bought',
  'Purchases, drafted from the buying list',
  ['declareBuyingOrders', 'addRecordType', 'declareItemFlow'],
  (authored: Row) => {
    const own = 'custom_purchases';
    const made = draftLinkedDocument(
      authored,
      entity('location'),
      'Purchases',
      'exactDecimal',
      {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        columns: [
          { label: 'Unit', format: 'shortCode' },
          { label: 'Unit rate', format: 'exactDecimal' },
          { label: 'Amount', format: 'money' },
        ],
        headerReference: { label: 'Supplier', target: PARTY },
        reference: { label: 'Product', target: ITEM },
        stock: 'supply',
      },
    ) as { readonly patches: readonly Row[] };
    return set([
      ...made.patches,
      {
        kind: 'declareBuyingOrders',
        entity: entity(own),
        ordering: 'fromList',
        supplier: relation(`${own}_supplier`),
        price: field(`${own}_lines_unit_rate`),
        lineAmount: field(`${own}_lines_amount`),
      },
    ]);
  },
);

// MADE-PLAN-1: a record that makes an item from its parts at cost, and keeps
// what they were planned to cost; then the plan that drafts it.
const KITS = 'custom_kit_builds';
const { eats: _eats, eatsNot: _eatsNot, ...withoutOrders } = EXPECTED;
void [_eats, _eatsNot];
part(
  'stock.costPlan',
  'Kits keep what their parts were planned to cost',
  ['declareCostPlan', 'addRecordType', 'declareLineStock', 'declareItemFlow'],
  (authored: Row) => {
    const made = draftLinkedDocument(
      authored,
      entity('location'),
      'Kit builds',
      'exactDecimal',
      {
        linesLabel: 'Contents',
        valueLabel: 'Count',
        reference: { label: 'Product', target: ITEM },
        stock: 'demandAndTakeWithCost',
        recordCost: true,
      },
    ) as { readonly patches: readonly Row[] };
    return set([
      ...made.patches,
      link(KITS, 'Kit', ITEM),
      {
        kind: 'addField',
        entity: entity(KITS),
        field: { label: 'Sets', type: 'number' },
      },
      {
        kind: 'declareCostPlan',
        entity: entity(KITS),
        keeping: 'whenOpened',
        stage: `${NS}:state.${KITS}_open`,
      },
    ]);
  },
);
part(
  'stock.madePlan',
  'Kits and purchases, drafted from what open orders need',
  ['declareMadePlan', 'addRecordType', 'declareStructure'],
  set([
    ...listChange().patches,
    structureMember(),
    {
      kind: 'declareMadePlan',
      entity: entity(KITS),
      planning: 'fromOrders',
      makes: relation(`${KITS}_kit`),
      quantity: field(`${KITS}_sets`),
    },
  ]),
  { needs: ['stock.bought', 'stock.costPlan'] },
);

part(
  'stock.expected',
  'What is likely to come of each product, from a list of the past',
  ['declareExpectedNeed', 'addRecordType', 'addLink'],
  (authored: Row) => {
    // The orders its numbers stand for, where the design has any.
    const eats = orderTypesOf(authored, ITEM).map(({ entityId }) => entityId);
    return set([
      ...KILN_LISTS.patches,
      { ...withoutOrders, ...(eats.length && { eats }) },
    ]);
  },
);

// ---- Counting ----------------------------------------------------------------
part(
  'count.delivered',
  'Deliveries count what was ordered',
  ['addRecordType', 'addLink', 'addLineTable', 'declareLifecycle'],
  set([
    recordType('Deliveries', []),
    link(DELIVERY, 'Order', entity(ORDER)),
    {
      kind: 'addLineTable',
      entity: entity(DELIVERY),
      label: 'Lines',
      fields: [
        {
          label: 'Delivered',
          type: 'exactDecimal',
          precision: 29,
          scale: 9,
          required: true,
        },
        { label: 'Unit', type: 'text', required: true },
      ],
    },
    link(`${DELIVERY}_lines`, 'Ordered', entity(LINES), true),
    {
      kind: 'declareLifecycle',
      entity: entity(DELIVERY),
      initial: 'Draft',
      states: [{ label: 'Draft' }, { label: 'Counted' }],
      transitions: [
        { label: 'Confirm', from: 'Draft', to: 'Counted' },
        { label: 'Take back', from: 'Counted', to: 'Draft' },
      ],
      progress: {
        sourceLink: relation(`${DELIVERY}_lines_ordered`),
        quantity: field(`${DELIVERY}_lines_delivered`),
        unit: field(`${DELIVERY}_lines_unit`),
        apply: 'Confirm',
        undo: 'Take back',
        cap: {
          kind: 'stored',
          quantity: field(`${LINES}_quantity`),
          unit: field(`${LINES}_unit`),
        },
      },
    },
  ]),
  { slot: 'count' },
);

// ---- Clocked time, work log ---------------------------------------------------
const clock = (type: string) => (authored: Row, chain: Chain) =>
  timeEntriesChange(authored as never, { entityId: entity(type) }, chain);
const TIME = ['addTimeEntries', 'setTimeClockRules'];
part('time.job', 'People clock in on jobs', TIME, clock(JOB), {
  slot: 'clock',
});
part(
  'time.jobStages',
  'People clock in on a job only while it is under way',
  'declareClockStages',
  {
    kind: 'declareClockStages',
    entity: entity(JOB),
    of: entity(JOB),
    states: [`${NS}:state.${JOB}_under_way`],
  },
  { needs: ['clock', 'stages'] },
);
part(
  'time.jobCorrect',
  'Named people correct the time of a job',
  'declareTimeCorrections',
  { kind: 'declareTimeCorrections', entity: entity(JOB) },
  { needs: ['clock'] },
);
part(
  'time.day',
  'People clock their whole day, beside the time on jobs',
  'declareDayClock',
  set([
    recordType('Work days', []),
    { kind: 'declareDayClock', entity: entity('custom_work_days') },
  ]),
  { needs: ['clock'] },
);
part(
  'time.dayStart',
  'The day starts with the first clock on a job',
  'declareClockStart',
  {
    kind: 'declareClockStart',
    entity: entity('custom_work_days'),
    wordsField: field('custom_work_days_name'),
    jobAtEnd: 'asks',
  },
  { needs: ['time.day'] },
);
part(
  'time.asks',
  'The clock asks, takes a break off and wants a reason',
  'declareClockAsks',
  {
    kind: 'declareClockAsks',
    entity: entity('custom_work_days'),
    atEnd: [field('custom_work_days_name')],
    breakPressed: 'yes',
    breakAfter: '5.00',
    breakOff: '0.50',
    lateAfter: '07:00',
  },
  { needs: ['time.day'] },
);
part('time.order', 'People clock in on orders', TIME, clock(ORDER));
part('time.task', 'People clock in on a task', TIME, clock(TASKS));
part(
  'time.taskNamed',
  'A person names a task while clocking in on the job',
  'declareClockStart',
  {
    kind: 'declareClockStart',
    entity: entity(TASKS),
    wordsField: field(`${TASKS}_what`),
  },
  { needs: ['time.task'] },
);
part(
  'time.log',
  'A work log on orders',
  'addWorkLog',
  (authored: Row, chain: Chain) =>
    draftWorkLog(
      authored as never,
      { entityId: entity(ORDER), categories: null, writers: 'permitted' },
      chain,
    ),
);

// ---- Buttons that make or bill a record ----------------------------------------
const makesJob = (more: Row = {}) => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: v,
  label: 'Make job',
  source: entity(ORDER),
  target: {
    kind: 'create',
    entity: entity(JOB),
    backLink: relation(`${JOB}_order`),
    header: [
      { from: field(`${ORDER}_name`), to: field(`${JOB}_name`) },
      { from: field(`${ORDER}_currency`), to: field(`${JOB}_currency`) },
      { from: relation(`${ORDER}_customer`), to: relation(`${JOB}_customer`) },
    ],
    repeat: 'once',
    ...more,
  },
});
part(
  'raise.once',
  'An order makes one job',
  'declareDocumentGeneration',
  makesJob(),
  { slot: 'makesJob' },
);
part(
  'raise.lines',
  'An order makes a job with its lines, each press',
  'declareDocumentGeneration',
  makesJob({
    repeat: 'eachPress',
    lines: {
      from: relation(`${LINES}_parent`),
      to: relation(`${TASKS}_parent`),
      map: [
        { from: field(`${LINES}_description`), to: field(`${TASKS}_what`) },
        { from: field(`${LINES}_amount`), to: field(`${TASKS}_amount`) },
      ],
    },
  }),
  { slot: 'makesJob' },
);
part(
  'raise.perLine',
  'An order makes one job for each line',
  'declareDocumentGeneration',
  makesJob({ perLine: { relation: relation(`${LINES}_parent`) } }),
  { slot: 'makesJob' },
);
/** The form asks for the account only where the lines of a bill choose it. */
const accountOf = (offer: LineBillingTarget) =>
  offer.roles?.find((r) => r.id.endsWith('other_income'))?.id;
part(
  'raise.bill',
  'An order bills its lines',
  'declareDocumentGeneration',
  (authored: Row) => {
    const offers = lineBillingTargets(authored).filter(
      (t) =>
        t.source === entity(ORDER) &&
        t.document === entity(BILL) &&
        t.amount === field(`${LINES}_amount`),
    );
    return draftLineBilling(
      offers,
      lineBillingKey(only(offers, 'billing the lines of an order')),
      'Bill lines',
      {},
      undefined,
      undefined,
      undefined,
      accountOf(offers[0]!),
    ).member;
  },
  { needs: ['posting'], slot: 'billsLines' },
);
part(
  'raise.billTaken',
  'An order bills what was taken from stock',
  'declareDocumentGeneration',
  (authored: Row) => {
    const offers = takenBillingTargets(authored).filter(
      (t) => t.source === entity(ORDER) && t.document === entity(BILL),
    );
    return draftLineBilling(
      offers,
      lineBillingKey(only(offers, 'billing what an order took')),
      'Bill what was taken',
      {},
      field(`${LINES}_amount`),
      undefined,
      undefined,
      accountOf(offers[0]!),
    ).member;
  },
  { needs: ['posting', 'stock'], slot: 'billsLines' },
);
part(
  'raise.billTime',
  'A job bills its clocked time',
  'declareDocumentGeneration',
  (authored: Row) => {
    const offers = timeBillingTargets(authored).filter((t) =>
      t.mapping.startsWith(`["${entity(JOB)}","${entity(BILL)}"`),
    );
    const offer = only(offers, 'billing the time of a job');
    return draftTimeBilling(offers, 'Bill time', {
      mapping: offer.mapping,
      rate: only(
        offer.rates.filter((r) => r.id.includes(field(`${JOB}_rate`))),
        'the rate of the job',
      ).id,
      rounding: 'exact',
      detail: 'entry',
      ...(offer.roles && {
        roleId: offer.roles.find((r) => r.id.endsWith('other_income'))!.id,
      }),
    });
  },
  { needs: ['posting', 'clock'] },
);
part(
  'raise.collect',
  'A bill collects finished jobs',
  'declareDocumentGeneration',
  (authored: Row) =>
    draftCollect(collectTargets(authored), 'Collect jobs', {
      invoice: entity(BILL),
      period: {
        from: field(`${BILL}_period_from`),
        to: field(`${BILL}_period_to`),
      },
      sources: [
        {
          entity: entity(JOB),
          counterparty: relation(`${JOB}_customer`),
          currency: { fieldId: field(`${JOB}_currency`) },
          states: [state(`${JOB}_finished`)],
          earned: field(`${JOB}_day`),
          quantity: { fieldId: field(`${JOB}_count`) },
          price: { fieldId: field(`${JOB}_rate`) },
          ...(collectTargets(authored).find((t) => t.invoice === entity(BILL))
            ?.roles && { roleId: role('other_income') }),
        },
      ],
    }),
  { needs: ['posting'] },
);
part(
  'raise.credit',
  'A credit note for what came back',
  ['addField', 'declareDocumentGeneration'],
  (authored: Row) => {
    const members = returnCreditMembers(normal(authored), entity(ORDER));
    if (!members?.length)
      throw new Error('NOT OFFERED: crediting what came back');
    return set(members);
  },
  {
    needs: [
      'stages',
      'posting',
      'stock.partBack',
      'raise.billTaken',
      'owed.credit',
    ],
  },
);

// ---- Price rules ----------------------------------------------------------------
/** As the form does: one entry for each account a bill line may choose. */
const accountAsked = (authored: Row) => {
  const roleId = priceRuleTargets(
    authored,
    new Set(rowsOf(authored, 'entities').map((e) => String(e.entityId))),
  )
    .find((t) => t.record === entity(ORDER))
    ?.invoices.find(
      (i) => i.target === entity(BILL) && i.roleId?.endsWith('other_income'),
    )?.roleId;
  return roleId === undefined ? {} : { roleId };
};
const priced =
  (name: string, unit: string, more: Row = {}, slot = false) =>
  (authored: Row) =>
    draftPriceRule(authored, {
      record: entity(ORDER),
      name,
      unit,
      schedule: 'end',
      currency: 'CAD',
      customer: relation(`${ORDER}_customer`),
      currencyField: field(`${ORDER}_currency`),
      start: field(`${ORDER}_starts_at`),
      end: field(`${ORDER}_ends_at`),
      zone: 'America/Edmonton',
      ...(slot && { slot: slotOf(slotStockTargets(authored)).slotId }),
      invoice: {
        target: entity(BILL),
        ...accountAsked(authored),
      },
      ...more,
    } as never);
const PRICE = ['addRatePlanVersion', 'bindRatePlan'];
part(
  'price.day',
  'A price per day, by the agreed dates',
  PRICE,
  priced('Daily rate', 'day'),
  { needs: ['posting'], slot: 'timePrice' },
);
part(
  'price.booked',
  'A price per day, week and month, by the booking',
  PRICE,
  priced(
    'Time rates',
    'day',
    { also: ['week', 'month'], early: 'actualEnd' },
    true,
  ),
  { needs: ['posting', 'booking'], slot: 'timePrice' },
);
part(
  'price.once',
  'A fee charged once at the start',
  PRICE,
  priced('Delivery fee', 'atStart'),
  { needs: ['posting'] },
);
part(
  'price.prepared',
  'Drafts of the invoices of an order are prepared when they are due',
  'declarePreparedBills',
  {
    kind: 'declarePreparedBills',
    entity: entity(ORDER),
    prepare: 'whenDue',
  },
  { needs: ['timePrice'] },
);

// ---- Money owed, books, tax -------------------------------------------------------
const posts = (more: Row = {}, roles = ['revenue']) => ({
  kind: 'declareOpenItemPosting',
  entity: entity(BILL),
  defaultRoleId: role(roles[0]!),
  allowedRoleIds: roles.map(role),
  ...more,
});
part(
  'books.bill',
  'Bills are posted to revenue',
  'declareOpenItemPosting',
  posts(),
  { slot: 'posting' },
);
part(
  'books.lineAccount',
  'Each bill line chooses its account',
  'declareOpenItemPosting',
  posts({ lineChoosesAccount: true }, ['revenue', 'other_income']),
  { slot: 'posting' },
);
part(
  'books.overTime',
  'Bill lines are recognized over months',
  'declareOpenItemPosting',
  posts({ recognizeOverTime: 'periods' }),
  { slot: 'posting' },
);
part(
  'books.lineJob',
  'Bill lines name the job they belong to',
  'declareOpenItemPosting',
  posts({ costObjectLink: relation(`${BILL}_lines_job`) }),
  { slot: 'posting', needs: ['jobCost'] },
);
part(
  'books.tax',
  'Sales tax on bills',
  'declareDocumentTax',
  {
    kind: 'declareDocumentTax',
    schemaVersion: v,
    entity: entity(BILL),
  },
  { needs: ['posting'] },
);
part(
  'books.handTax',
  'Journal lines name their sales tax',
  'declareJournalTax',
  { kind: 'declareJournalTax', entity: entity('bookkeeping_draft') },
);
// SHOP-RESULT-1A: any list of the company can hold what income is kept apart by.
part(
  'books.resultMark',
  'Income and costs are kept apart by a list',
  'declareResultMark',
  {
    kind: 'declareResultMark',
    entity: entity(JOB),
    name: 'Team',
    sources: [relation(`${BILL}_lines_job`), entity('bookkeeping_draft')],
  },
  { needs: ['posting'] },
);
const orderPosts = {
  kind: 'addPostingRule',
  switchedOn: true,
  schemaVersion: v,
  entity: entity(ORDER),
  postStep: transition(`${ORDER}_agree`),
  reverseStep: transition(`${ORDER}_reopen`),
  dateField: field(`${ORDER}_day`),
  currencyField: field(`${ORDER}_currency`),
  legs: [
    ['fee_out', 'debit', 'expense'],
    ['fee_in', 'credit', 'prepaid_expense'],
  ].map(([legId, side, to]) => ({
    legId,
    side,
    roleId: role(to!),
    scope: 'header',
    amount: { kind: 'field', fieldId: field(`${ORDER}_fee`) },
  })),
};
part(
  'books.order',
  'Agreeing an order posts its fee',
  'addPostingRule',
  orderPosts,
  { needs: ['stages'], slot: 'orderPosting' },
);
part(
  'books.orderEnds',
  'Orders stop posting',
  'endPostingRule',
  { kind: 'endPostingRule', schemaVersion: v, entity: entity(ORDER) },
  { needs: ['orderPosting'] },
);
part(
  'owed.carryIn',
  'Old open bills are brought in',
  'declareOpenItemCarryIn',
  {
    kind: 'declareOpenItemCarryIn',
    entity: entity(BILL),
    dueDateField: 'new',
  },
  { needs: ['posting'] },
);
part(
  'owed.ownCompanies',
  'A bill to one of our own companies is made there',
  'declareOwnCompanyBills',
  {
    kind: 'changeSet',
    patches: [
      ...(draftSupplierSettlement(companyAuthored(), 'Office bill', {
        target: PARTY,
        prefix: 'OB',
        paymentLabel: 'Office payment',
        paymentPrefix: 'OP',
        applicationLabel: 'Office payment use',
      })?.patches ?? []),
      {
        kind: 'declareOwnCompanyBills',
        invoice: entity(BILL),
        bill: entity('custom_office_bill'),
        cells: [],
        show: true,
      },
    ],
  },
  { needs: ['posting'] },
);
part(
  'books.bank',
  'The bank stands on the page of the order',
  'declareEnginePart',
  {
    kind: 'declareEnginePart',
    part: 'northstar.ledger:part.bank',
    page: `northstar.app:surface.${ORDER}_detail`,
    show: true,
  },
);
part(
  'owed.days',
  'Bills are due after the days agreed',
  'declareDueTerms',
  { kind: 'declareDueTerms', entity: entity(BILL), companyDays: '30' },
  { needs: ['posting'] },
);
const settles = (label: string, more: Row) => (authored: Row) => {
  const change = draftSettlement(authored, label, {
    target: entity(BILL),
    ...more,
  } as never);
  // The form offers other accounts, and says why its lines are no choice.
  if (!change)
    throw new Error(
      more.creditRole === CREDIT_INVOICE_LINES
        ? LINE_CREDIT_LEFT_OUT
        : `NOT OFFERED: ${label} for bills`,
    );
  return change;
};
const SETTLE = [
  'addRecordType',
  'declareOpenItem',
  'declareOpenItemApplication',
  'declareOpenItemPosting',
];
part(
  'owed.payment',
  'Payments on bills',
  SETTLE,
  settles('Payments', { applicationLabel: 'Payment uses', prefix: 'PM' }),
  { needs: ['posting'], slot: 'payment' },
);
part(
  'owed.credit',
  'Credit notes on bills',
  SETTLE,
  settles('Credit notes', {
    applicationLabel: 'Credit uses',
    prefix: 'CN',
    creditRole: CREDIT_INVOICE_LINES,
  }),
  { needs: ['posting'], slot: 'creditNote' },
);
part(
  'owed.held',
  'Money held for an order',
  SETTLE,
  (authored: Row) => {
    const drafted = draftCustomerCreditRefund(authored, 'Deposits held', {
      credit: entity('custom_payments'),
      applicationLabel: 'Deposit uses',
      prefix: 'DH',
      heldFor: entity(ORDER),
    }) as { status: string; change?: unknown };
    if (drafted.status !== 'drafted') throw new Error(JSON.stringify(drafted));
    return drafted.change;
  },
  { needs: ['payment'] },
);
part(
  'owed.heldPrice',
  'Money held for an order is a part of its price',
  'declareHeldMoney',
  {
    kind: 'declareHeldMoney',
    entity: entity('custom_deposits_held'),
    partOfPrice: true,
  },
  { needs: ['owed.held'] },
);

// ---- Costs ----------------------------------------------------------------------
const collects = (type: string) => ({
  kind: 'declareJournalCostObject',
  entityId: entity(type),
});
part(
  'cost.order',
  'Orders collect costs',
  'declareJournalCostObject',
  collects(ORDER),
  { slot: 'orderCost' },
);
part(
  'cost.job',
  'Jobs collect costs',
  'declareJournalCostObject',
  collects(JOB),
  { slot: 'jobCost' },
);
part(
  'cost.unit',
  'Units collect costs',
  'declareJournalCostObject',
  collects(UNIT),
);
part(
  'cost.labour',
  'Clocked time is valued at pay rates',
  'declareLabourCost',
  {
    kind: 'declareLabourCost',
    entity: entity(JOB),
    worker: PARTY,
  },
  { needs: ['clock', 'jobCost'] },
);

part(
  'cost.freight',
  'A supplier bill adds its cost to stock',
  [
    ...SETTLE.filter((kind) => kind !== 'declareOpenItemApplication'),
    'declareStockCosts',
  ],
  () =>
    set([
      ...supplierBill(),
      {
        kind: 'declareStockCosts',
        entity: entity('custom_supplier_bills'),
      },
    ]),
);

// ---- Papers, signatures, customer links --------------------------------------------
const TEMPLATE = {
  templateId: `${NS}:template.custom_order_paper`,
  revisionId: `${NS}:revision.custom_order_paper_1`,
};
part(
  'paper.files',
  'Files on orders',
  ['addDocumentField', 'addUploadCategory'],
  set([
    {
      kind: 'addDocumentField',
      schemaVersion: 'northstar.document-field/v1',
      type: 'files',
      entityId: entity(ORDER),
      fieldId: field(`${ORDER}_photos`),
      label: 'Photos',
      maxCount: 10,
      required: false,
      allowedCategoryIds: [`${NS}:category.custom_order_photo`],
    },
    {
      kind: 'addUploadCategory',
      schemaVersion: 'northstar.document-category/v1',
      categoryId: `${NS}:category.custom_order_photo`,
      entityId: entity(ORDER),
      fieldId: field(`${ORDER}_photos`),
      label: 'Photo',
      contentTypes: ['image/jpeg'],
      maxBytes: 5000000,
      maxCount: 5,
      required: false,
      retentionClass: `${NS}:retention.standard`,
      visibility: 'customer',
      documentExpiryDate: null,
    },
  ]),
  { slot: 'files' },
);
part(
  'paper.template',
  'A printed paper of an order',
  'addDocumentTemplateRevision',
  {
    kind: 'addDocumentTemplateRevision',
    schemaVersion: 'northstar.document-template-revision/v1',
    ...TEMPLATE,
    previousRevisionId: null,
    entityId: entity(ORDER),
    label: 'Order paper',
    documentKind: 'quote',
    headerQueryId: `${NS}:query.${ORDER}_get`,
    identityFieldId: field(`${ORDER}_name`),
    currencyFieldId: null,
    format: {
      locale: 'en-CA',
      timeZone: 'America/Edmonton',
      currency: 'CAD',
      dateStyle: 'medium',
      numberGrouping: true,
      pageSize: 'LETTER',
    },
    layout: [
      { kind: 'heading', text: 'Order' },
      { kind: 'field', label: 'Name', fieldId: field(`${ORDER}_name`) },
    ],
    pageNumbers: true,
  },
  { slot: 'paper' },
);
// SEND-MAIL-1: a person reads the email and says yes; nothing goes by itself.
part(
  'paper.email',
  'An agreed order is sent to its customer by email',
  'declareDocumentEmail',
  {
    kind: 'declareDocumentEmail',
    entity: entity(ORDER),
    template: TEMPLATE.templateId,
    customer: relation(`${ORDER}_customer`),
    finalAction: action(ORDER, 'agree'),
    stages: [state(`${ORDER}_agreed`)],
    subject: 'Order {number}',
    words: 'Hello {customer}, your order {number} is attached.',
  },
  { needs: ['stages', 'paper'] },
);
part(
  'paper.signature',
  'The customer signs an order',
  'addDocumentField',
  {
    kind: 'addDocumentField',
    schemaVersion: 'northstar.document-field/v1',
    type: 'signature',
    entityId: entity(ORDER),
    fieldId: field(`${ORDER}_signature`),
    label: 'Customer signature',
    source: { kind: 'template', templateId: TEMPLATE.templateId },
    order: 'sequential',
    completion: { kind: 'none' },
    signers: [
      {
        position: 1,
        roleId: `${NS}:signer.custom_orders`,
        label: 'Customer',
        party: { kind: 'contact', relationId: relation(`${ORDER}_customer`) },
        capacityLabel: 'Authorized representative',
      },
    ],
    consent: {
      consentId: `${NS}:consent.custom_orders`,
      revision: 1,
      locale: 'en-CA',
      title: 'Agreement to sign electronically',
      text: 'By typing my name and pressing Sign I agree to the attached order.',
    },
  },
  { slot: 'signature', needs: ['paper'] },
);
const shares = (local: string, purpose: Row) => ({
  kind: 'declareCustomerLink',
  schemaVersion: 'northstar.customer-link/v1',
  definitionId: `${NS}:customer_link.custom_${local}`,
  label: 'Order for the customer',
  entityId: entity(ORDER),
  contactRelationId: relation(`${ORDER}_customer`),
  maximumLifetimeHours: 24,
  purpose: {
    ...TEMPLATE,
    disclosedFieldIds: [field(`${ORDER}_name`)],
    includeCompanyName: true,
    ...purpose,
  },
});
part(
  'paper.retired',
  'The printed paper is taken away',
  'retireDocumentTemplate',
  {
    kind: 'retireDocumentTemplate',
    schemaVersion: 'northstar.document-template-retire/v1',
    templateId: TEMPLATE.templateId,
    previousRevisionId: TEMPLATE.revisionId,
  },
  { needs: ['paper'] },
);
part(
  'paper.signatureEnds',
  'The customer no longer signs',
  'retireSignatureSlot',
  {
    kind: 'retireSignatureSlot',
    schemaVersion: 'northstar.signature-slot-retire/v1',
    fieldId: field(`${ORDER}_signature`),
  },
  { needs: ['signature'] },
);
part(
  'paper.consent',
  'The words the customer agrees to change',
  'amendSignatureConsent',
  {
    kind: 'amendSignatureConsent',
    schemaVersion: 'northstar.signature-consent-amend/v1',
    fieldId: field(`${ORDER}_signature`),
    fromRevision: 1,
    revision: 2,
    locale: 'en-CA',
    title: 'Agreement to sign electronically',
    text: 'By typing my name and pressing Sign I agree to this order as printed.',
  },
  { needs: ['signature'] },
);
part(
  'paper.view',
  'The customer reads the order by a link',
  'declareCustomerLink',
  shares('order_view', { kind: 'view' }),
  { needs: ['paper'] },
);
part(
  'paper.decide',
  'The customer says yes or no by a link',
  'declareCustomerLink',
  shares('order_decide', {
    kind: 'decide',
    approveOperationId: action(ORDER, 'agree'),
    declineOperationId: action(ORDER, 'cancel'),
  }),
  { needs: ['stages', 'paper'] },
);
part(
  'paper.decideDays',
  'The customer has days to say yes or no by a link',
  'declareCustomerLink',
  {
    ...shares('order_decide_days', {
      kind: 'decide',
      approveOperationId: action(ORDER, 'agree'),
      declineOperationId: action(ORDER, 'cancel'),
    }),
    maximumLifetimeHours: 336,
  },
  { needs: ['stages', 'paper'] },
);
part(
  'paper.readDays',
  'The customer can read a paper for 90 days by a link',
  'declareCustomerLink',
  { ...shares('order_read_days', { kind: 'view' }), readableDays: 90 },
  { needs: ['paper'] },
);
part(
  'paper.sign',
  'The customer signs by a link',
  'declareCustomerLink',
  shares('order_sign', {
    kind: 'sign',
    fieldId: field(`${ORDER}_signature`),
    position: 1,
  }),
  { needs: ['paper', 'signature'] },
);

// ---- Automations --------------------------------------------------------------------
const starts = (id: string, trigger: unknown) => ({
  kind: 'saveWorkflow',
  workflow: {
    schemaVersion: v,
    workflowId: id,
    trigger,
    bodyDigest: 'a'.repeat(64),
    grants: { operations: [operation(`${JOB}_create`)], queries: [] },
  },
});
part(
  'auto.created',
  'A new order makes a job by itself',
  'saveWorkflow',
  starts('order-created', {
    kind: 'recordCreated',
    triggerVersion: 'v1',
    recordTypeId: entity(ORDER),
  }),
);
part(
  'auto.moved',
  'An agreed order makes a job by itself',
  'saveWorkflow',
  starts('order-agreed', {
    kind: 'recordTransitioned',
    triggerVersion: 'v1',
    recordTypeId: entity(ORDER),
    toStateId: state(`${ORDER}_agreed`),
  }),
  { needs: ['stages'] },
);

// ---- Calculations -------------------------------------------------------------------
const derives = (type: string, value: Row) => ({
  kind: 'addDerivedValue',
  schemaVersion: v,
  entity: entity(type),
  value,
});
const times = (left: string, right: string) => ({
  kind: 'arithmetic',
  operator: 'multiply',
  left: { kind: 'field', fieldId: field(left) },
  right: { kind: 'field', fieldId: field(right) },
});
part(
  'calc.total',
  'An order totals its lines',
  'addDerivedValue',
  derives(ORDER, {
    kind: 'total',
    label: 'Lines total',
    showOn: ['page', 'list'],
    relationId: relation(`${LINES}_parent`),
    operator: 'sum',
    aggregandFieldId: field(`${LINES}_amount`),
  }),
  { needs: ['amount'] },
);
part(
  'calc.totalPlain',
  'An order adds up the quantities of its lines',
  'addDerivedValue',
  derives(ORDER, {
    kind: 'total',
    label: 'Quantity in all',
    showOn: ['page'],
    relationId: relation(`${LINES}_parent`),
    operator: 'sum',
    aggregandFieldId: field(`${LINES}_quantity`),
  }),
);
part(
  'calc.totalLinked',
  'An order totals the counts of its jobs',
  'addDerivedValue',
  derives(ORDER, {
    kind: 'total',
    label: 'Counted on jobs',
    showOn: ['page'],
    relationId: relation(`${JOB}_order`),
    operator: 'sum',
    aggregandFieldId: field(`${JOB}_count`),
  }),
  { needs: ['jobCount'] },
);
part(
  'calc.totalTime',
  'A job totals its clocked hours',
  'addDerivedValue',
  derives(JOB, {
    kind: 'total',
    label: 'Clocked hours',
    showOn: ['page'],
    source: { kind: 'timeEntries' },
  }),
  { needs: ['clock'] },
);
part(
  'calc.amount',
  'The amount of a line is worked out',
  'addDerivedValue',
  derives(LINES, {
    kind: 'derived',
    fieldId: field(`${LINES}_amount`),
    expression: times(`${LINES}_quantity`, `${LINES}_price`),
  }),
  { slot: 'amount' },
);
part(
  'calc.jobCount',
  'The count of a job is worked out',
  'addDerivedValue',
  derives(JOB, {
    kind: 'derived',
    fieldId: field(`${JOB}_count`),
    expression: times(`${JOB}_rate`, `${JOB}_reading`),
  }),
  { slot: 'jobCount' },
);
part(
  'calc.display',
  'A page shows price times quantity',
  'addCalculatedDisplayField',
  (authored: Row) =>
    calculatedDisplayDraft(
      only(
        (
          customizationTargets(normal(authored) as never)
            .calculatedDisplayTargets ?? []
        ).filter((t) => t.entityId === entity(JOB)),
        'a calculated figure on jobs',
      ),
      {
        label: 'Shown sum',
        operator: 'add',
        leftFieldId: field(`${JOB}_rate`),
        rightFieldId: field(`${JOB}_reading`),
        listSurfaceId: '',
      },
    ),
);
part('calc.block', 'A calculation of the owner', 'saveLogicBlock', {
  kind: 'saveLogicBlock',
  block: RENTAL_CHARGE,
});

// ---- Due again ------------------------------------------------------------------------
part(
  'due.reading',
  'A job reads the meter of its unit',
  'addMeterReading',
  {
    kind: 'addMeterReading',
    entity: entity(JOB),
    meter: 'Hours',
    link: relation(`${JOB}_unit`),
    dayField: field(`${JOB}_day`),
    readingField: field(`${JOB}_reading`),
    reasonField: field(`${JOB}_reason`),
  },
  { slot: 'reading' },
);
const due = (more: Row) => ({
  kind: 'declareDue',
  entity: entity(UNIT),
  followUp: relation(`${JOB}_unit`),
  doneStates: [state(`${JOB}_finished`)],
  doneDay: field(`${JOB}_day`),
  ...more,
});
part(
  'due.time',
  'A unit is due again after a year',
  'declareDue',
  due({ label: 'Yearly check', every: '12', unit: 'month', soonDays: '30' }),
);
part(
  'due.use',
  'A unit is due again after an amount of use',
  'declareDue',
  due({ label: 'Use check', meter: 'Hours', useAmount: '250' }),
  { needs: ['reading'] },
);

// ---- A record that follows ------------------------------------------------
part(
  'step.follows',
  'An agreed order has one job that follows it',
  'declareFollower',
  {
    kind: 'declareFollower',
    entity: entity(ORDER),
    madeBy: `northstar.app:operation.${ORDER}_${JOB.replace('custom_', '')}_generate`,
    stages: [state(`${ORDER}_agreed`)],
  },
  { needs: ['raise.once', 'stages'] },
);

// ---- Numbers ------------------------------------------------------------------------------
part(
  'number.new',
  'Units number themselves, old ones too',
  'declareNumbering',
  {
    kind: 'declareNumbering',
    entity: entity(UNIT),
    label: 'Unit number',
    prefix: 'U',
    start: '0101',
    earlier: 'inOrder',
  },
);
part(
  'number.name',
  'Jobs are called by a number of their own',
  'declareNumbering',
  {
    kind: 'declareNumbering',
    entity: entity(JOB),
    label: 'Job number',
    prefix: 'J',
    start: '0101',
    earlier: 'inOrder',
    name: 'yes',
  },
);

// ---- Roles --------------------------------------------------------------------------------
part(
  'role.new',
  'A staff role that may approve orders',
  'saveStaffRole',
  (authored: Row) => {
    const definition = normal(authored);
    const all = new Set(
      definition.permissions.map((p) => String(p.permissionId)),
    );
    const composed = composeStaffRole(definition as never, all, {
      label: 'Second person',
      permissionIds: [
        `${NS}:permission.${ORDER}_read`,
        `${NS}:permission.legal_entity_read`,
        ...[...all].filter(
          (id) => id === `${NS}:permission.${ORDER}_approve_agree`,
        ),
      ].filter((id) => all.has(id)),
    });
    assert.equal(composed.status, 'proposed', JSON.stringify(composed));
    return (composed as { change: unknown }).change;
  },
  { slot: 'role', needs: ['approval'] },
);
// ROLE-CHOICES-1: with every box ticked, over a type the owner built.
part(
  'role.ticks',
  'A staff role with every box of what it may see and do',
  'saveStaffRole',
  (authored: Row) => {
    const definition = normal(authored);
    const composed = composeStaffRole(
      definition as never,
      new Set(definition.permissions.map((p) => String(p.permissionId))),
      {
        label: 'Counter',
        permissionIds: [
          `${NS}:permission.${JOB}_read`,
          `${NS}:permission.legal_entity_read`,
        ],
        // The three of a role for an app stand on no role of a person.
        ticks: ROLE_CHOICES.filter((tick) => !tick.startsWith('app')),
      },
    );
    assert.equal(composed.status, 'proposed', JSON.stringify(composed));
    return (composed as { change: unknown }).change;
  },
  { slot: 'role' },
);
part('role.byName', 'Orders are seen by name only', 'declarePermissionByName', {
  kind: 'declarePermissionByName',
  permission: `${NS}:permission.${ORDER}_read`,
  mark: 'byName',
});
// READ-SCOPE-1: of a role the shipped application has.
part(
  'role.hides',
  'A role does not see when a unit was built',
  'declareRoleReads',
  {
    kind: 'declareRoleReads',
    roleKey: 'mechanic-driver',
    entity: entity(UNIT),
    hiddenFields: [field(`${UNIT}_built_on`)],
  },
);
part('role.own', 'A role sees only its own jobs', 'declareRoleReads', {
  kind: 'declareRoleReads',
  roleKey: 'mechanic-driver',
  entity: entity(JOB),
  hiddenFields: [],
  ownBy: relation(`${JOB}_worker`),
});
part('role.narrow', 'One role loses an action', 'narrowPermission', {
  kind: 'narrowPermission',
  roleKey: 'local-demo-full-release',
  target: { kind: 'operation', id: action(JOB, 'finish') },
});

part(
  'role.firstPage',
  'A role has a first page of its own',
  'declareFirstPage',
  {
    kind: 'declareFirstPage',
    roleKey: 'mechanic-driver',
    parts: [
      `card ${NS}:surface.${JOB}_list`,
      `list ${NS}:surface.${JOB}_list`,
      `create ${NS}:surface.${JOB}_form`,
    ],
  },
);
part(
  'role.outside',
  'The customer of a job may be shown its name once it is done',
  'declareOutsideView',
  {
    kind: 'declareOutsideView',
    entity: entity(JOB),
    audience: 'customer',
    ownBy: `${NS}:relation.${JOB}_customer`,
    title: 'Your jobs',
    fields: [`${NS}:field.${JOB}_name`],
    stages: [`${NS}:state.${JOB}_finished`],
  },
  { needs: ['stages'] },
);
part(
  'role.kept',
  'What stands on a finished job is due to go after a time',
  'declareErasing',
  {
    kind: 'declareErasing',
    entity: entity(JOB),
    title: 'Old jobs',
    parts: ['notes', 'workLog'],
    after: `stage ${NS}:state.${JOB}_finished`,
    days: '180',
    stages: [`${NS}:state.${JOB}_finished`],
  },
  { needs: ['stages'] },
);
part(
  'page.outside',
  'A page for outsiders with words on it',
  'declareOutsidePage',
  {
    kind: 'declareOutsidePage',
    audience: 'everyone',
    title: 'How we work',
    opensFirst: 'yes',
    texts: ['# How we work\nAsk us for a day.'],
    parts: ['text 1'],
  },
);
part(
  'form.outside',
  // A job needs a currency and a machine its goods, which nobody outside may say.
  'People outside may ask for something, on a record of its own',
  ['declareOutsideForm', 'addRecordType'],
  set([
    recordType('Wishes', [{ label: 'What', type: 'text' }]),
    {
      kind: 'declareOutsideForm',
      entity: entity('custom_wishes'),
      title: 'Ask us',
      fields: [
        `${NS}:field.custom_wishes_name`,
        `${NS}:field.custom_wishes_what`,
      ],
      must: [`${NS}:field.custom_wishes_name`],
    },
  ]),
);
part(
  'page.outsideJobs',
  'A page where a customer finds their finished jobs',
  'declareOutsidePage',
  (authored: Row) => ({
    kind: 'declareOutsidePage',
    audience: 'customer',
    title: 'Your account',
    parts: [
      `table ${outsideViewsOf(authored).find(({ title }) => title === 'Your jobs')!.viewId}`,
    ],
  }),
  { needs: ['role.outside'] },
);
part('menu.arranged', 'The menu has a group for the jobs', 'declareMenu', {
  kind: 'declareMenu',
  groups: [{ name: 'Workshop', entries: [`${NS}:surface.${JOB}_list`] }],
});
part(
  'menu.count',
  'The menu says how many jobs there are',
  'declareMenuCount',
  {
    kind: 'declareMenuCount',
    entry: `${NS}:surface.${JOB}_list`,
    counts: `card ${NS}:surface.${JOB}_list`,
  },
);
part(
  'stage.late',
  'A job under way is late after two working days',
  'declareStepDeadline',
  {
    kind: 'declareStepDeadline',
    entity: entity(JOB),
    state: `${NS}:state.${JOB}_under_way`,
    days: '2',
    weekdays: ['1', '2', '3', '4', '5'],
  },
  { needs: ['stages'] },
);

// ---- Views ------------------------------------------------------------------------------------
part(
  'view.board',
  'A board of orders',
  'addBoardViewRevision',
  (authored: Row) => {
    const offer = only(
      boardTargets(normal(authored) as never).filter(
        (t) => t.frame.entityId === entity(ORDER),
      ),
      'a board of orders',
    );
    return draftBoardRevision(offer, 'Order board', {
      stateIds: offer.stages.map((s) => s.stateId),
      operationIds: offer.moves.map((m) => m.operationId),
      factFieldIds: offer.defaultFacts,
    });
  },
  { needs: ['stages'] },
);
part(
  'view.calendar',
  'A calendar of orders',
  'addCalendarViewRevision',
  (authored: Row) =>
    draftCalendarRevision(
      only(
        calendarTargets(normal(authored) as never).filter(
          (t) => t.frame.entityId === entity(ORDER),
        ),
        'a calendar of orders',
      ),
      'Order calendar',
      {
        startFieldId: field(`${ORDER}_starts_at`),
        axis: { kind: 'companyBusinessCalendar' },
        factFieldIds: [],
      } as never,
    ),
);
part(
  'view.rows',
  'A calendar with a row for each unit',
  'addCalendarResourceRowsRevision',
  (authored: Row) =>
    draftResourceRowsRevision(authored as never, {
      kind: 'addCalendarResourceRowsRevision',
      label: 'Units day by day',
      entity: entity(ORDER),
    }),
  { needs: ['booking'] },
);
part(
  'view.timeline',
  'A timeline of bills by customer',
  'addTimelineViewRevision',
  (authored: Row) =>
    draftTimelineViewFromInput(normal(authored) as never, {
      kind: 'addTimelineViewRevision',
      label: 'Bills by customer',
      entity: entity(BILL),
      relationId: relation(`${BILL}_customer`),
      startFieldId: field(`${BILL}_period_from`),
      endFieldId: field(`${BILL}_period_to`),
    }),
);
part(
  'view.map',
  'A map of orders',
  'addMapViewRevision',
  (authored: Row) => {
    const target = only(
      mapTargets(normal(authored) as never).filter(
        (t) => t.frame.listSurfaceId === listOf(ORDER),
      ),
      'a map of orders',
    );
    return draftMapRevision(target, {
      kind: 'addMapViewRevision',
      surface: listOf(ORDER),
      label: 'Order map',
      addressFieldId: field(`${ORDER}_site`),
      orderFieldId: field(`${ORDER}_name`),
      direction: 'asc',
    });
  },
  { needs: ['address'] },
);
// SHOP-PLAN-1: jobs on the unit they name, in the unit's working hours.
part(
  'view.plan',
  'Jobs are planned day by day on their unit',
  'addWorkPlan',
  (authored: Row) =>
    draftWorkPlan(workPlanOffers(authored as never), {
      kind: 'addWorkPlan',
      label: 'Job plan',
      entity: entity(JOB),
      relationId: relation(`${JOB}_unit`),
      neededFieldId: field(`${JOB}_rate`),
      dueFieldId: field(`${JOB}_day`),
      stages: {
        agreed: [state(`${JOB}_open`)],
        started: [state(`${JOB}_under_way`)],
        done: [state(`${JOB}_finished`)],
      },
    }),
  { needs: ['booking.hours'] },
);
const reporting = (authored: Row) =>
  only(
    reportTargets(normal(authored) as never).filter(
      (t) => t.source.listSurfaceId === listOf(ORDER),
    ),
    'a report on orders',
  );
part(
  'view.report',
  'A report of orders by priority',
  'addReportRevision',
  (authored: Row) =>
    draftReport(reporting(authored), 'Orders by priority', {
      dimensions: [{ kind: 'direct', fieldId: field(`${ORDER}_priority`) }],
      filters: [],
      measures: [
        {
          kind: 'inline',
          measureId: `${NS}:measure.custom_count`,
          label: 'Count',
          operator: { kind: 'count' },
        },
      ],
      outputs: [{ kind: 'table' }, { kind: 'csv' }],
    } as never),
);
part(
  'view.measure',
  'A named figure for reports',
  'addMeasureRevision',
  (authored: Row) =>
    draftMeasure(reporting(authored), 'Fees', 'trial', {
      kind: 'count',
    } as never),
);
part('view.list', 'A saved list of high priority orders', 'saveListView', {
  kind: 'saveListView',
  surface: listOf(ORDER),
  label: 'High priority',
  columns: [`${NS}:list_column.${ORDER}_list_name`],
  sort: [],
  filters: [
    {
      field: field(`${ORDER}_priority`),
      value: `${NS}:option.${ORDER}_priority_high`,
    },
  ],
});
part(
  'view.charge',
  'A list shows the charge so far',
  'saveListView',
  {
    kind: 'saveListView',
    surface: listOf(ORDER),
    label: 'Charges',
    columns: [`${NS}:list_column.${ORDER}_list_name`],
    sort: [],
    filters: [],
    chargeSoFar: true,
  },
  { needs: ['timePrice'] },
);
part('view.metric', 'A figure above the list', 'addMetricCard', {
  kind: 'addMetricCard',
  surface: listOf(ORDER),
  label: 'Orders',
});
part(
  'view.changes',
  'An order’s page lists its changes',
  'declareChangeHistory',
  { kind: 'declareChangeHistory', entity: entity(ORDER), show: true },
);
part(
  'rule.taken',
  'The jobs of an order do no more than its lines say',
  'declareTakenLimit',
  {
    kind: 'declareTakenLimit',
    entity: entity(ORDER),
    total: field(`${ORDER}_counted_on_jobs`),
    atMost: field(`${ORDER}_quantity_in_all`),
  },
  { needs: ['calc.totalLinked', 'calc.totalPlain'] },
);
part(
  'form.farDates',
  'A date on an order says so when it is far away',
  'declareFarDates',
  { kind: 'declareFarDates', entity: entity(ORDER), days: '90' },
);
// ---- Work at a place (ROUTES-3) ----------------------------------------------------------------
const ROUND = 'custom_rounds';
const place = (type: string, label: string, local: string) => ({
  kind: 'addAddressField',
  schemaVersion: v,
  entity: entity(type),
  fieldId: field(`${type}_${local}`),
  label,
  required: false,
});
part(
  'place.plan',
  'Orders are gone to on a round, in an order and in time',
  'declarePlacePlan',
  set([
    recordType('Rounds', []),
    place(ROUND, 'Starts at', 'starts_at'),
    moment(ROUND, 'Leaves'),
    {
      kind: 'addField',
      entity: entity(ORDER),
      field: { label: 'Turn', type: 'number' },
    },
    place(ORDER, 'Goes to', 'goes_to'),
    link(ORDER, 'Round', entity(ROUND)),
    {
      kind: 'declarePlacePlan',
      entity: entity(ORDER),
      trip: relation(`${ORDER}_round`),
      turn: field(`${ORDER}_turn`),
      place: field(`${ORDER}_goes_to`),
      leaves: field(`${ROUND}_leaves`),
      start: field(`${ROUND}_starts_at`),
      speed: '50',
    },
  ]),
);
part(
  'place.fits',
  'What an order brings has to fit on the van of its round',
  'declareLoadLimits',
  set([
    {
      kind: 'addField',
      entity: entity(ORDER),
      field: { label: 'There', type: 'choice', options: ['Bring', 'Fetch'] },
    },
    {
      kind: 'addField',
      entity: entity(ORDER),
      field: { label: 'Heavy', type: 'decimal', scale: 2 },
    },
    recordType('Vans', [{ label: 'Carries', type: 'decimal', scale: 2 }]),
    link(ROUND, 'Van', entity('custom_vans')),
    {
      kind: 'declareLoadLimits',
      entity: entity(ORDER),
      say: 'does',
      brings: [`${NS}:option.${ORDER}_there_bring`],
      collects: [`${NS}:option.${ORDER}_there_fetch`],
    },
    {
      kind: 'declareLoadLimits',
      entity: entity(ORDER),
      say: 'carrier',
      carrier: relation(`${ROUND}_van`),
      reach: 'anywhere',
    },
    {
      kind: 'declareLoadLimits',
      entity: entity(ORDER),
      say: 'limit',
      limit: 'Weight',
      amount: [field(`${ORDER}_heavy`)],
      over: [relation(`${ROUND}_van`)],
      most: [`${relation(`${ROUND}_van`)} ${field('custom_vans_carries')}`],
    },
  ]),
  { needs: ['place.plan'] },
);
part(
  'step.readyBefore',
  'The books are not closed while an order is open',
  'declareReadyBefore',
  {
    kind: 'declareReadyBefore',
    step: 'northstar.app:operation.bookkeeping_books_close',
    list: listOf(ORDER),
    past: 'yes',
  },
);
part(
  'books.matching',
  'A match with the bank may miss 2.50',
  'declareMatching',
  {
    kind: 'declareMatching',
    days: '5',
    most: '2.50',
    differenceAccount: '6100',
  },
);
part(
  'books.rowRule',
  'A line of the bank with RENT becomes an entry on 6100',
  'declareRowRule',
  {
    kind: 'declareRowRule',
    label: 'Rent',
    source: 'northstar.bank:source.lines',
    make: 'northstar.app:entity.bookkeeping_draft',
    direction: 'out',
    words: 'RENT',
    exactly: '850.00',
    currency: 'CAD',
    once: 'month',
    parts: '6100',
  },
);
part(
  'view.fileImport',
  'The list of places takes a file',
  'declareFileImport',
  {
    kind: 'declareFileImport',
    entity: 'northstar.app:entity.location',
    take: true,
  },
);
part(
  'list.oddRule',
  'An entry booked twice is worth a look',
  'declareOddRule',
  {
    kind: 'declareOddRule',
    source: 'northstar.ledger:source.posted_lines',
    label: 'Booked twice',
    how: 'twice',
    day: 'northstar.ledger:column.day',
    figure: 'northstar.ledger:column.net',
    by: ['northstar.ledger:column.account_number'],
    days: '0',
  },
);
part('record.codes', 'A place has codes to scan', 'declareRecordCodes', {
  kind: 'declareRecordCodes',
  entity: 'northstar.app:entity.location',
  codes: 'addAndMake',
});
// PARTNER-CODES-1: the codes are rows of a type of their own, in the same set.
part(
  'record.partnerCodes',
  'A place is found by what a partner calls it',
  ['addRecordType', 'addLink', 'declarePartnerCodes'],
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Their code',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Code', type: 'text', required: true }],
      },
      ...(['party', 'location'] as const).map((target) => ({
        kind: 'addLink',
        entity: 'northstar.app:entity.custom_their_code',
        target: `northstar.app:entity.${target}`,
        label: target === 'party' ? 'Partner' : 'Place',
        required: true,
      })),
      {
        kind: 'declarePartnerCodes',
        entity: 'northstar.app:entity.custom_their_code',
        codes: 'on',
        partner: 'northstar.app:relation.custom_their_code_partner',
        thing: 'northstar.app:relation.custom_their_code_place',
        code: 'northstar.app:field.custom_their_code_code',
      },
    ],
  },
);
// OTHER-NAMES-1: the names of a type of ours stand in a list it makes.
part(
  'record.otherNames',
  'A place is found by other names',
  'declareOtherNames',
  {
    kind: 'declareOtherNames',
    entity: 'northstar.app:entity.location',
    names: 'on',
  },
);
// RECORD-TREE-1: places stand in places by the link they have.
part(
  'record.tree',
  'A place stands in another place, as a tree',
  'declareRecordTree',
  {
    kind: 'declareRecordTree',
    stands: 'yes',
    name: 'Where it is',
    links: ['northstar.app:relation.location_parent'],
  },
);
part(
  'record.newBeside',
  'A place can be added from a form that links to it',
  'declareNewBeside',
  {
    kind: 'declareNewBeside',
    entity: 'northstar.app:entity.location',
    where: 'everywhere',
    asks: [],
  },
);
// BUDGET-CHARTS-1: the budget is a type of its own, named in the same set.
part(
  'view.budget',
  'The income statement shows a budget',
  ['addRecordType', 'declareBudget'],
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Budget row',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Account', type: 'text', required: true },
          { label: 'Month', type: 'date', required: true },
          {
            label: 'Amount',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
            required: true,
          },
        ],
      },
      {
        kind: 'declareBudget',
        entity: entity('custom_budget_row'),
        account: 'northstar.app:field.custom_budget_row_account',
        month: 'northstar.app:field.custom_budget_row_month',
        amountField: 'northstar.app:field.custom_budget_row_amount',
      },
    ],
  },
);
part('view.books', 'A journal can repeat each month', 'declareMonthlyBooks', {
  kind: 'declareMonthlyBooks',
  part: 'repeatingJournal',
  entity: `${NS}:entity.bookkeeping_draft`,
  show: true,
});
part(
  'view.no_bill_yet',
  'What comes every month is missed',
  'declareNoBillYet',
  {
    kind: 'declareNoBillYet',
    label: 'Monthly journals',
    entity: `${NS}:entity.bookkeeping_draft`,
    day: `${NS}:field.bookkeeping_draft_date`,
  },
);
part('view.arrange', 'The order list is arranged', 'arrangeLayout', {
  kind: 'arrangeLayout',
  surface: listOf(ORDER),
  relabel: [{ field: field(`${ORDER}_name`), label: 'Order' }],
});

// ---- Linked steps: what else an action does ----------------------------------------------------
const step =
  (type: string, move: string, given: Row | ((authored: Row) => Row)) =>
  (authored: Row) =>
    draftLinkedStep(linkedStepTargets(authored), {
      kind: 'addLinkedStep',
      entity: entity(type),
      action: move,
      ...(typeof given === 'function' ? given(authored) : given),
    });
const STEP = 'addLinkedStep';
const operationWhere = (
  authored: Row,
  what: string,
  is: (op: Row) => boolean,
) =>
  String(
    only(
      rowsOf(authored, 'operations').filter(
        (op) => op.lifecycle !== 'retired' && is(op),
      ),
      what,
    ).operationId,
  );
const bookingOp = (authored: Row, verb: string) => {
  // The form lists no such step and says why, for a unit that is only planned.
  const why = linkedStepTargets(authored)
    .find((t) => t.entityId === entity(JOB))
    ?.leftOut?.find((one) => one.booking)?.why;
  if (why) throw new Error(why);
  return operationWhere(authored, `${verb} of the unit`, (op) => {
    const b = op.booking as Row | undefined;
    return b?.operation === verb && b.ownerEntity === entity(ORDER);
  });
};
const clockOp = (authored: Row, verb: string) =>
  operationWhere(authored, `${verb} on jobs`, (op) => {
    const c = op.timeClock as Row | undefined;
    return c?.operation === verb && c.entityId === entity(JOB);
  });
const buttonOp = (authored: Row, label: string) =>
  operationWhere(authored, label, (op) => op.label === label);
part(
  'step.unit',
  'Starting a job sends its unit to repair',
  STEP,
  step(JOB, 'Start', {
    link: relation(`${JOB}_unit`),
    operation: action(UNIT, 'send_to_repair'),
  }),
  { slot: 'unitStep' },
);
part(
  'step.unitIfItCan',
  'The same, and the job starts anyway',
  STEP,
  step(JOB, 'Start', {
    link: relation(`${JOB}_unit`),
    operation: action(UNIT, 'send_to_repair'),
    whenRefused: 'goOn',
  }),
  { slot: 'unitStep' },
);
part(
  'step.order',
  'Finishing a job finishes its order',
  STEP,
  step(JOB, 'Finish', {
    link: relation(`${JOB}_order`),
    operation: action(ORDER, 'finish'),
  }),
  { needs: ['stages'] },
);
part(
  'step.agree',
  'Starting a job agrees its order',
  STEP,
  step(JOB, 'Start', {
    link: relation(`${JOB}_order`),
    operation: action(ORDER, 'agree'),
  }),
  { needs: ['stages'] },
);
part(
  'step.field',
  'Starting a job writes a note on its order',
  STEP,
  step(JOB, 'Start', {
    link: relation(`${JOB}_order`),
    operation: operation(`${ORDER}_update`),
    setField: {
      fieldId: field(`${ORDER}_note`),
      value: { kind: 'fixed', value: 'Work has started' },
    },
  }),
);
part(
  'step.ownField',
  'Agreeing an order dates it',
  STEP,
  step(ORDER, 'Agree', {
    operation: operation(`${ORDER}_update`),
    setField: { fieldId: field(`${ORDER}_day`), value: { kind: 'today' } },
  }),
  { needs: ['stages'] },
);
part(
  'step.handOver',
  'Starting a job hands the unit over',
  STEP,
  step(JOB, 'Start', (authored) => ({
    link: relation(`${JOB}_order`),
    operation: bookingOp(authored, 'start'),
  })),
  { needs: ['booking'] },
);
part(
  'step.return',
  'Finishing a job returns the unit',
  STEP,
  step(JOB, 'Finish', (authored) => ({
    link: relation(`${JOB}_order`),
    operation: bookingOp(authored, 'return'),
  })),
  { needs: ['booking'] },
);
part(
  'step.clock',
  'Starting a job clocks the person in',
  STEP,
  step(JOB, 'Start', (authored) => ({
    operation: clockOp(authored, 'clockIn'),
  })),
  { needs: ['clock'] },
);
part(
  'step.makes',
  'Agreeing an order makes its job',
  STEP,
  step(ORDER, 'Agree', (authored) => ({
    operation: buttonOp(authored, 'Make job'),
  })),
  { needs: ['stages', 'makesJob'] },
);
part(
  'step.bills',
  'Finishing an order bills its lines',
  STEP,
  step(ORDER, 'Finish', (authored) => ({
    operation: operationWhere(authored, 'the billing button', (op) =>
      /^Bill (?:lines|what)/u.test(String(op.label)),
    ),
  })),
  { needs: ['stages', 'billsLines'] },
);
part(
  'step.takes',
  'Agreeing an order prepares its slip',
  STEP,
  step(ORDER, 'Agree', (authored) => ({
    operation: operationWhere(
      authored,
      'taking stock',
      (op) =>
        // Of the orders: kits take their parts from stock too.
        String(op.operationId).includes(`:operation.${ORDER}_`) &&
        String(op.operationId).endsWith('_stock_draft_take'),
    ),
  })),
  { needs: ['stages', 'stock'] },
);
part(
  'step.opens',
  'Finishing an order opens a job',
  STEP,
  (authored: Row) => {
    const targets = openedRecordTargets(normal(authored));
    const target = only(
      targets.filter(
        (t) =>
          t.entityId === entity(ORDER) &&
          t.opens.id === entity(JOB) &&
          t.action === 'Finish',
      ),
      'opening a job when an order finishes',
    );
    return draftOpenedRecord(targets, target.operation, {
      record: target.opens.id,
      link: target.links[0]!.id,
      copies: target.header.flatMap((fill) => {
        const from = fill.from.find((one) => one.label === fill.label);
        return from ? [{ to: fill.id, from: from.id }] : [];
      }),
    });
  },
  { needs: ['stages'] },
);

// LOOKUP-KEEP-1: a job's rate is a plain number, as is an item's lead time.
part(
  'record.starts',
  'A rate of a job starts at the rate of its unit',
  ['addField', 'declareStartingValue'],
  set([
    {
      kind: 'addField',
      entity: entity(UNIT),
      field: { label: 'Usual rate', type: 'decimal', scale: 2 },
    },
    {
      kind: 'declareStartingValue',
      entity: entity(JOB),
      fieldId: field(`${JOB}_rate`),
      from: `${relation(`${JOB}_unit`)} ${field(`${UNIT}_usual_rate`)}`,
    },
  ]),
);

// LINK-START-1: a job's supervisor, a link that is only a name.
part(
  'record.links',
  'A supervisor of a job starts as the one of its unit',
  ['addLink', 'declareStartingValue'],
  set([
    {
      kind: 'addLink',
      entity: entity(UNIT),
      target: entity('party'),
      label: 'Supervisor',
      required: false,
    },
    {
      kind: 'addLink',
      entity: entity(JOB),
      target: entity('party'),
      label: 'Supervisor',
      required: false,
    },
    {
      kind: 'declareStartingValue',
      entity: entity(JOB),
      fieldId: relation(`${JOB}_supervisor`),
      from: `${relation(`${JOB}_unit`)} ${relation(`${UNIT}_supervisor`)}`,
    },
  ]),
);

export const PARTS: readonly Part[] = parts;

/** Change kinds that are no part here, and why. */
export const NO_PART: Readonly<Record<string, string>> = {
  changeSet: 'carries other changes',
  declareLiveChange:
    'ends a change that is live, or gives it another form; tried with every kind in live-changes.json and with chance designs in live-chance-*.test.ts',
  addMapPlacement: 'shows the address of a record; view.map stands for it',
  addLayoutRevision: 'arranges a page; view.arrange stands for it',
  addPopupActionRevision: 'a button of a page for an existing action',
  addPresentationRevision: 'colours and widths of a list',
  addRecordTemplateBindingRevision: 'suggested values of a form',
  declareCompanyLook: 'colours, corners and rows; it names no other part',
  unNarrowPermission: 'takes role.narrow off',
  removeCompanyRule:
    'takes a company rule off, which no owner puts on: only our own setup does',
  declareReadySet:
    'a form of its own that presses the buttons other parts bring; it stops nothing; tried in declare-ready-set-customize.test.ts',
  declareCostLines:
    'needs a type that puts what it makes into stock, which no part here is; it stops nothing; tried in made-cost.test.ts',
  declareDocumentMatch:
    'needs an order, a delivery and a supplier bill of its own; not tried here',
  declareOrderedCost:
    'needs an order and a supplier bill that name each other and the record; it shows a figure and stops nothing; not tried here',
};
