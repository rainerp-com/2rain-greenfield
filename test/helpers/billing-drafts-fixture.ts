/**
 * BILLING-1 s3b: a tenant-built agreement (the G1 fixture's) billed weekly in
 * advance, whose charges are drafted as lines of a tenant-declared receivable
 * "fee note" (the OPEN-ITEM fixture's), through Generate charges. Both record
 * types are built by Customize patches; the drafts binding and the Generate
 * operation are given as data, and are the byte oracle of the Customize
 * member bindRatePlan (BILLING-BINDINGS 1a); `member: true` builds the same
 * package through the member instead.
 *
 * Agreements and fee notes are a test case only: every block is general
 * (rule 17), and nothing here is code under packages/.
 */
import assert from 'node:assert/strict';

import { BILLING_GENERATE_CAPABILITY } from '../../packages/canonical-model/src/billing.js';
import {
  BOOKING_CAPABILITY,
  BOOKING_USAGE_BINDING,
  BOOKING_USAGE_CAPABILITY,
} from '../../packages/canonical-model/src/booking.js';
import { SERVICE_USE_PROTOCOL } from '../../packages/canonical-model/src/service-evidence.js';
import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { slotMomentsMember } from '../../packages/customization/src/booking-slot-moments.js';
import { slotStopMember } from '../../packages/customization/src/booking-slot-stop.js';
import { slotPauseMember } from '../../packages/customization/src/booking-slot-pause.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  compileOpenItems,
  line,
  note,
  NOTE,
  openItemAuthored,
  type Authored,
} from './open-item-fixture.js';
import {
  AGREEMENT,
  bindPlan,
  headerInterval,
  NS,
  operation,
  patches as roleBindingPatches,
  query,
  ZONE,
} from './role-binding-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

export const WEEKLY_PLAN = 'agreement-weekly';
export const GENERATE = operation('agreement_billing_generate');
const permission = (local: string) => `${NS}:permission.custom_${local}`;
const ref = (kind: string, targetId: string) => ({
  kind,
  schemaVersion: 'v6',
  targetId,
});

/** CAD 30 a day, invoiced every seven days; time in advance (set below). */
export const weeklyPlan = {
  schemaVersion: 'v6',
  id: WEEKLY_PLAN,
  version: '1',
  currency: 'CAD',
  serviceUnit: 'agreement',
  schedule: { kind: 'fixedDays', days: 7 },
  slots: [{ kind: 'money', id: 'daily', currency: 'CAD', scale: 2 }],
  components: [
    {
      id: 'time',
      kind: 'time',
      base: 'serviceInterval',
      stage: 'beforeMinimum',
      taxClassification: 'standard',
      rates: { day: 'daily' },
    },
  ],
};

/** CUSTOMIZE-FORMS-2: the weekly plan as the member that declares it. */
export const weeklyPlanMember = () => ({
  kind: 'addRatePlanVersion',
  schemaVersion: 'v6',
  ratePlan: weeklyPlan,
});

/**
 * BILLING-MANY-1: a second plan on the agreement, bound under the name
 * "fees": a one-off cleaning fee at the agreed start, drafted onto the same
 * fee note as the time charges.
 */
export const FEES_PLAN = 'agreement-fees';
export const feesPlan = {
  schemaVersion: 'v6',
  id: FEES_PLAN,
  version: '1',
  currency: 'CAD',
  serviceUnit: 'agreement',
  schedule: { kind: 'fixedDays', days: 7 },
  slots: [{ kind: 'money', id: 'cleaning', currency: 'CAD', scale: 2 }],
  components: [
    {
      id: 'cleaning',
      kind: 'fixed',
      base: 'enrollment',
      stage: 'afterCapBeforeTax',
      taxClassification: 'standard',
      amount: 'cleaning',
      occurrence: { kind: 'oneOff', at: 'serviceStart' },
    },
  ],
};
/** The fees binding: the agreement's customer and dates, named "fees". */
export function bindFeesMember(options: BillingDraftsOptions = {}) {
  const first = bindRatePlanMember(options);
  return {
    kind: 'bindRatePlan',
    schemaVersion: 'v6',
    binding: 'fees',
    plan: { id: FEES_PLAN, version: '1' },
    billedType: first.billedType,
    roles: first.roles,
    source: { kind: 'agreedInterval' },
    drafts: {
      documentType: NOTE,
      ...(options.fees?.lines && { lines: options.fees.lines }),
    },
  };
}

/** BILLING-SUPPLY-SEAM: a damage waiver, 10 percent of the time line. */
export const WAIVER = 'waiver';
// A percentage is a calculation v5 key, which states timing on time; the
// patch validates the plan alone, so time is advance only with its binding.
const waiverPlan = {
  ...weeklyPlan,
  slots: [
    ...weeklyPlan.slots,
    { kind: 'percentage', id: 'waiver_rate', scale: 0 },
  ],
  components: [
    { ...weeklyPlan.components[0]!, timing: { when: 'arrears' } },
    {
      id: WAIVER,
      kind: 'percentage',
      stage: 'afterCapBeforeTax',
      taxClassification: 'standard',
      rate: 'waiver_rate',
      base: { componentId: 'time', stage: 'net' },
    },
  ],
};

/** BILLING-BINDINGS 1b: the unit a booking counts (a named-unit slot books
 * one each). */
export const POSSESSION_UNIT = 'each';
/** The equipment a rental agreement books (BILLING-BINDINGS 1b). */
export const EQUIPMENT = `${NS}:entity.custom_equipment`;
const equipmentType = {
  kind: 'addRecordType',
  label: 'Equipment',
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text' }],
};
/** BILLING-BINDINGS-1B2 fix round 3 (D2): a second owner type, a Job, with
 * its own Equipment role, whose hand-built kit Hold takes members of both. */
export const JOB = `${NS}:entity.custom_job`;
const jobType = {
  kind: 'addRecordType',
  label: 'Job',
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text' }],
};
/** The hand-built operations (`possession.handBuilt`): a kit Hold from a Job
 * whose members are the Job's and the agreement's Equipment Holds, and the
 * agreement role's recordExisting (an import), as a hand-built release has. */
export const KIT_HOLD = operation('job_equipment_kit_hold');
export const RECORD_EXISTING = operation('agreement_equipment_record_existing');

/** The agreement patches (the account is the open-item fixture's own). */
const agreementPatches = (
  waiver: boolean,
  possession = false,
  handBuilt = false,
  atEnd = false,
  meter = false,
  terms: BillingDraftsOptions['terms'] = {},
) => [
  ...roleBindingPatches.filter(
    (patch) =>
      !(patch.kind === 'addRecordType' && patch.label === 'Account') &&
      patch.kind !== 'addRatePlanVersion',
  ),
  {
    kind: 'addRatePlanVersion',
    schemaVersion: 'v6',
    ratePlan: {
      ...(waiver ? waiverPlan : weeklyPlan),
      ...(possession && { serviceUnit: POSSESSION_UNIT }),
      ...(atEnd && { schedule: { kind: 'onServiceEnd' } }),
      ...terms.plan,
      ...(terms.time && {
        components: [{ ...weeklyPlan.components[0], ...terms.time }],
      }),
    },
  },
  ...(possession ? [equipmentType] : []),
  ...(handBuilt ? [jobType] : []),
  ...(meter ? meterFieldPatches() : []),
];

export interface BillingDraftsOptions {
  /** PARTS-1: what the company changed of it last, before it is compiled. */
  readonly change?: (authored: Authored) => Authored;
  /** The open-item fixture's document tax (fee note and credit note). */
  readonly tax?: 'receivable';
  /** BATCH-272: the note's lines take their code from the company's rules. */
  readonly taxRules?: true;
  /** The open-item fixture's posting (the fee note's line role is its item). */
  readonly posting?: boolean;
  /** A second component: the waiver, 10 percent of time. */
  readonly waiver?: boolean;
  /**
   * RENTAL-INVOICE-JOURNEY-1: the agreement is also a tracked Booking slot
   * (hold, confirm, start, return) and its plan bills the possession through
   * the service-use evidence query, with this early-return rule.
   */
  readonly booking?: {
    /**
     * `legs` rates the possessed time (the fixture's time component). `daily`
     * bills a fixed daily rent, in advance, from the agreed start to the
     * service end (the billing-terms fixture's advance plan).
     */
    readonly shape?: 'legs' | 'daily';
    readonly earlyReturn?: {
      readonly bill: 'agreedEnd' | 'actualEnd';
      readonly minimumTerm?: {
        readonly period: string;
        readonly count: number;
      };
    };
  };
  /** The plan's `bindings.drafts.lines`, as declared. */
  readonly lines?: readonly unknown[];
  /** BILLING-BINDINGS 1a: bind through the Customize member bindRatePlan. */
  readonly member?: boolean;
  /**
   * BILLING-MANY-1: also bind the fees plan as a second, named binding
   * (`member` implied), with these drafted lines.
   */
  readonly fees?: {
    readonly lines?: readonly unknown[];
    /** The fees plan's published rate table values (published at install). */
    readonly rates?: Readonly<Record<string, string>>;
    /** Leave them unpublished until the case calls `publishFees`. */
    readonly publishLater?: boolean;
  };
  /** BILLING-BINDINGS 1a: the package before any binding (plan unbound). */
  readonly unbound?: boolean;
  /**
   * RUNNING-CHARGE-2: the member-bound agreement list also gets a saved view,
   * CHARGE_VIEW, showing each row's charge so far (`member` implied).
   */
  readonly chargeColumn?: boolean;
  /** RUNNING-CHARGE-2: the time plan bills once, when the service ends. */
  readonly atEnd?: boolean;
  /** PRICE-DAYS-1: other terms of the weekly plan and of its time, compiled
   * into the release as one recorded earlier is: no change is saved. */
  readonly terms?: { readonly plan?: object; readonly time?: object };
  /**
   * BILLING-BINDINGS 1b: every member through Customize. The agreement books
   * an Equipment unit on a role made by declareBookingSlot (tracked unless
   * stated), and bindRatePlan bills its possession (`member` implied).
   */
  readonly possession?: {
    readonly fulfilment?: 'tracked' | 'scheduled';
    readonly maxBackdateDays?: number;
    /** Fix round 3: a Job type with its own Equipment role, a kit Hold from
     * a Job over both roles, and the agreement role's recordExisting. */
    readonly handBuilt?: boolean;
    /** BOOKED-STOCK-1: the role's exchange (the engine's `swap`), which no
     * Customize member makes yet, as a hand-built release has it. */
    readonly exchange?: boolean;
    /** PAUSE-RENT-1: the role records down time, by the product's own member. */
    readonly pause?: boolean;
    /** RENT-STOPS-1: and its charge can stop, and it is collected. */
    readonly stops?: boolean;
    /** PAUSE-RENT-1: its hours are billed too, by readings on the agreement:
     * `included` a week, `hourly` for each one over (METER_READINGS). */
    readonly meter?: boolean;
    /** BILLING-MANY-1: a second tracked role on the agreement, Attachment. */
    readonly attachment?: boolean;
    /** LINKED-STEP-S2: a Pickup linked to its agreement, whose Complete also
     * does Return on the agreement's Equipment booking (addLinkedStep). */
    readonly pickup?: boolean;
    readonly earlyReturn?: {
      readonly bill: 'agreedEnd' | 'actualEnd';
      readonly minimumTerm?: {
        readonly period: 'day' | 'week';
        readonly count: number;
      };
    };
  };
}

/** BILLING-BINDINGS 1b: the agreement's Equipment role, as the member names it. */
export const POSSESSION_SLOT = `${NS}:slot.custom_agreement_equipment`;
export const ATTACHMENT_SLOT = `${NS}:slot.custom_agreement_attachment`;
export const possessionOperation = (verb: string) =>
  operation(`agreement_equipment_${verb}`);

/** The Equipment resource and the agreement's role, drafted by the members. */
export function possessionSlotPatches(
  authored: Authored,
  options: NonNullable<BillingDraftsOptions['possession']>,
) {
  const resources = customization.bookableResourceTargets(authored as never);
  const resource = customization.draftBookableResource(resources, {
    kind: 'declareBookableResource',
    bookableResource: { action: 'declare', entityId: EQUIPMENT },
  });
  const slot = customization.draftBookingSlot(
    resources,
    customization.bookingOwnerTargets(authored as never),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: AGREEMENT,
        resourceEntityId: EQUIPMENT,
        role: 'equipment',
        roleLabel: 'Equipment',
        fulfilment: options.fulfilment ?? 'tracked',
        ...((options.fulfilment ?? 'tracked') === 'tracked' && {
          maxBackdateDays: options.maxBackdateDays ?? 2,
        }),
      },
    },
    [resource],
  );
  assert.equal(slot.slotId, POSSESSION_SLOT);
  const another = (ownerEntityId: string, role: string, roleLabel: string) =>
    customization.draftBookingSlot(
      resources,
      customization.bookingOwnerTargets(authored as never),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId,
          resourceEntityId: EQUIPMENT,
          role,
          roleLabel,
          fulfilment: 'tracked',
          maxBackdateDays: options.maxBackdateDays ?? 2,
        },
      },
      [resource],
    );
  return [
    resource,
    slot,
    ...(options.handBuilt ? [another(JOB, 'equipment', 'Equipment')] : []),
    ...(options.attachment
      ? [another(AGREEMENT, 'attachment', 'Attachment')]
      : []),
    ...(options.pause ? [slotPauseMember(POSSESSION_SLOT, true)] : []),
    ...(options.stops
      ? [
          slotStopMember(POSSESSION_SLOT, true),
          slotMomentsMember(POSSESSION_SLOT, true),
        ]
      : []),
  ];
}

/** LINKED-STEP-S2: the pickup's record type, link, lifecycle and step. */
export const PICKUP = `${NS}:entity.custom_pickup`;
export const PICKUP_COMPLETE = operation('pickup_action_complete');
export const pickupPatches = () => [
  {
    kind: 'addRecordType',
    label: 'Pickup',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
  },
  { kind: 'addLink', entity: PICKUP, label: 'Agreement', target: AGREEMENT_ID },
  {
    kind: 'declareLifecycle',
    entity: PICKUP,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Completed', role: 'success' }],
    transitions: [{ from: 'Open', to: 'Completed', label: 'Complete' }],
  },
  {
    kind: 'addLinkedStep',
    entity: PICKUP,
    action: 'Complete',
    link: `${NS}:relation.custom_pickup_agreement`,
    operation: possessionOperation('return'),
  },
];
const AGREEMENT_ID = `${NS}:entity.custom_agreement`;

/** BOOKED-STOCK-1: the engine's exchange, cloned from the role's hand-over. */
export const EXCHANGE = operation('agreement_equipment_exchange');
function addExchangeOperation(authored: Authored) {
  const operations = authored.operations as Authored[];
  const start = operations.find(
    (o) => o.operationId === operation('agreement_equipment_start'),
  );
  assert.ok(start, 'missing the hand-over');
  operations.push({
    ...start,
    operationId: EXCHANGE,
    label: 'Exchange equipment',
    booking: { ...start.booking, operation: 'swap' },
  });
}

/** The hand-built kit Hold and recordExisting, cloned from the members' own
 * operations (the dispatch-definition precedent). */
function addHandBuiltOperations(authored: Authored) {
  const operations = authored.operations as Authored[];
  const find = (id: string) => {
    const found = operations.find((o) => o.operationId === id);
    assert.ok(found, 'missing operation ' + id);
    return found;
  };
  const jobHold = find(operation('job_equipment_hold'));
  const agreementHold = find(operation('agreement_equipment_hold'));
  const start = find(operation('agreement_equipment_start'));
  operations.push(
    {
      ...jobHold,
      operationId: KIT_HOLD,
      label: 'Hold equipment for the job',
      booking: {
        ...jobHold.booking,
        bindingVersion: 'booking.kit/v1',
        memberOperations: [jobHold.operationId, agreementHold.operationId],
      },
    },
    {
      ...start,
      operationId: RECORD_EXISTING,
      label: 'Record existing equipment use',
      permission: ref(
        'permissionReference',
        start.booking.stewardPermission as string,
      ),
      booking: { ...start.booking, operation: 'recordExisting' },
    },
  );
}

/** RUNNING-CHARGE-2: the agreement list's surface and its charge view. */
export const AGREEMENT_LIST = `${NS}:surface.custom_agreement_list`;
export const CHARGE_VIEW = `${NS}:list_view.custom_custom_agreement_list_charges`;

/** The saveListView that shows each agreement's charge so far. */
export function chargeSoFarView(authored: Authored) {
  const list = customization
    .customizationTargets(authored as never)
    .lists.find((candidate) => candidate.surfaceId === AGREEMENT_LIST);
  assert.ok(list?.savedView, 'the agreement list takes a saved view');
  return {
    kind: 'saveListView',
    surface: AGREEMENT_LIST,
    label: 'Charges',
    columns: list.savedView.columns.flatMap(({ columnId, extra }) =>
      extra ? [] : [columnId],
    ),
    sort: [],
    filters: [],
    chargeSoFar: true,
  };
}

/** The bindRatePlan member that binds the weekly plan as this fixture does. */
export function bindRatePlanMember(options: BillingDraftsOptions = {}) {
  return {
    kind: 'bindRatePlan',
    schemaVersion: 'v6',
    plan: { id: WEEKLY_PLAN, version: '1' },
    billedType: `${NS}:entity.custom_agreement`,
    roles: {
      customer: headerInterval.customerFieldId,
      currency: headerInterval.currencyFieldId,
      start: headerInterval.startFieldId,
      end: headerInterval.endFieldId,
      zone: ZONE,
    },
    source: options.possession
      ? {
          kind: 'bookingPossession',
          slotId: POSSESSION_SLOT,
          ...(options.possession.earlyReturn && {
            earlyReturn: options.possession.earlyReturn,
          }),
        }
      : { kind: 'agreedInterval' },
    timing: {
      time: {
        when: options.posting || options.possession ? 'arrears' : 'advance',
      },
    },
    drafts: {
      documentType: NOTE,
      ...(options.lines && { lines: options.lines }),
    },
  };
}

/** PAUSE-RENT-1: the readings an agreement has room for, each a figure and the
 * moment it was taken. */
export const METER_READINGS = [1, 2, 3, 4, 5].map((n) => ({
  readingFieldId: `${NS}:field.custom_agreement_hours_${String(n)}`,
  instantFieldId: `${NS}:field.custom_agreement_hours_${String(n)}_at`,
}));
const meterFieldPatches = () =>
  METER_READINGS.flatMap((_, n) =>
    [
      { label: '', type: 'quantity', unit: 'h', scale: 1 },
      { label: ' at', type: 'date' },
    ].map(({ label, ...type }) => ({
      kind: 'addField',
      entity: AGREEMENT,
      field: { label: `Hours ${String(n + 1)}${label}`, ...type },
      screens: 'record',
    })),
  );
/** The weekly plan with a meter beside its time, as an authored release has
 * it: no Customize member binds readings yet. */
function addMeter(authored: Authored) {
  const plan = (authored.billingPlans as Authored[]).find(
    (p) => p.id === WEEKLY_PLAN,
  )!;
  const fieldOf = (id: string) =>
    (authored.fields as Authored[]).find((f) => f.fieldId === id)!;
  const unit = fieldOf(METER_READINGS[0]!.readingFieldId).fieldType.baseUnit
    .targetId as string;
  // The moment of a reading is a stored instant, which no Customize field is.
  const instant = fieldOf(`${NS}:field.inventory_movement_effective_at`);
  for (const { instantFieldId } of METER_READINGS)
    fieldOf(instantFieldId).fieldType = structuredClone(instant.fieldType);
  plan.slots.push(
    { kind: 'money', id: 'hourly', currency: 'CAD', scale: 2 },
    { kind: 'quantity', id: 'included', unit, scale: 1 },
  );
  plan.components.push({
    id: 'hours',
    kind: 'meter',
    stage: 'afterCapBeforeTax',
    taxClassification: 'standard',
    streamId: 'hours',
    unit,
    overageRate: 'hourly',
    allowanceProration: 'none',
    allowanceBasis: { kind: 'perCycle', quantity: 'included' },
  });
  plan.bindings.meterReadings = [
    { streamId: 'hours', unit, readings: METER_READINGS },
  ];
}

export function billingDraftsAuthored(options: BillingDraftsOptions = {}): {
  authored: Authored;
  bindings: { action: string; permissionId: string; resource: string }[];
} {
  const opened = openItemAuthored({
    extraPatches: agreementPatches(
      options.waiver ?? false,
      options.possession !== undefined,
      options.possession?.handBuilt ?? false,
      options.atEnd ?? false,
      options.possession?.meter ?? false,
      options.terms,
    ),
    ...(options.tax && { tax: options.tax }),
    ...(options.taxRules && { taxRules: true }),
    ...(options.posting && { posting: true }),
  });
  let authored = opened.authored;
  let bindings = [...opened.bindings] as {
    action: string;
    permissionId: string;
    resource: string;
  }[];
  if (options.possession) {
    const slotted = customization.applyCustomizationPatches(
      authored,
      possessionSlotPatches(authored, options.possession).map((patch) =>
        customization.CustomizationPatchSchema.parse(patch),
      ),
    );
    assert.ok(slotted.status === 'applied', JSON.stringify(slotted));
    authored = slotted.authored as Authored;
    bindings = [...slotted.permissionBindings];
  }
  if (options.unbound) return withPostingMap(authored, bindings, options);
  if (
    options.member ||
    options.possession ||
    options.fees ||
    options.chargeColumn
  ) {
    const bound = customization.applyCustomizationPatches(authored, [
      customization.CustomizationPatchSchema.parse(bindRatePlanMember(options)),
      ...(options.fees
        ? [
            {
              kind: 'addRatePlanVersion',
              schemaVersion: 'v6',
              ratePlan: feesPlan,
            },
            bindFeesMember(options),
          ]
        : []
      ).map((patch) => customization.CustomizationPatchSchema.parse(patch)),
      ...(options.chargeColumn ? [chargeSoFarView(authored)] : []).map(
        (patch) => customization.CustomizationPatchSchema.parse(patch),
      ),
      ...(options.possession?.pickup ? pickupPatches() : []).map((patch) =>
        customization.CustomizationPatchSchema.parse(patch),
      ),
    ]);
    assert.ok(bound.status === 'applied', JSON.stringify(bound));
    bindings = [...bound.permissionBindings];
    if (options.possession?.handBuilt)
      addHandBuiltOperations(bound.authored as Authored);
    if (options.possession?.exchange)
      addExchangeOperation(bound.authored as Authored);
    if (options.possession?.meter) addMeter(bound.authored as Authored);
    return withPostingMap(bound.authored as Authored, bindings, options);
  }
  bindPlan(authored, bindings, WEEKLY_PLAN, 'agreement', headerInterval);
  // The supplier writes the fee note's company, account, currency and state,
  // and a line's parent and amount (and its tax code on a taxed type). Every
  // other field of a Customize-built invoice is already optional except its
  // name and its lines' line number, which the binding relaxes (design §1.1).
  for (const entry of authored.fields as Authored[])
    if (
      [note('name'), line('line_number')].includes(entry.fieldId) &&
      entry.presence === 'required'
    )
      entry.presence = 'optional';
  // Generate: a dedicated create grant on the fee note, reading back the quote.
  const create = (authored.permissions as Authored[]).find(
    (p) => p.permissionId === permission('fee_note_create'),
  );
  assert.ok(create, 'missing the fee note create permission');
  const generateP = permission('agreement_billing_generate');
  authored.permissions.push({ ...create, permissionId: generateP });
  bindings.push({ action: 'create', permissionId: generateP, resource: NOTE });
  const update = (authored.operations as Authored[]).find(
    (o) => o.operationId === operation('agreement_update'),
  );
  assert.ok(update, 'missing the agreement update operation');
  authored.operations.push({
    ...update,
    operationId: GENERATE,
    label: 'Generate charges',
    tier: 'o1',
    confirmation: 'humanRequired',
    permission: ref('permissionReference', generateP),
    readBack: ref('queryReference', query('agreement_billing_quote')),
    effect: {
      kind: 'registeredCapabilityEffect',
      schemaVersion: 'v6',
      capability: ref('capabilityReference', BILLING_GENERATE_CAPABILITY),
    },
  });
  delete authored.operations.at(-1).precondition;
  // The agreement page's Generate charges Task (fix round 1): one step bound
  // to the record and its revision, so the owner can put it on the command
  // bar as a pop-up action.
  const page = (authored.surfaces as Authored[]).find(
    (s) => s.surfaceId === `${NS}:surface.custom_agreement_detail`,
  );
  assert.ok(page?.composition, 'missing the agreement record page');
  page.composition.actions.push({
    actionId: `${NS}:action.custom_agreement_billing_generate`,
    label: 'Generate charges',
    description: "Draft this Agreement's charges onto a draft Fee note.",
    orderKey: 20,
    conditions: [],
    inputs: [],
    steps: [
      {
        stepId: `${NS}:step.custom_agreement_billing_generate`,
        operation: ref('operationReference', GENERATE),
        bindings: [
          {
            path: ['recordId'],
            value: { source: 'record', field: 'recordId' },
          },
          {
            path: ['expectedRevision'],
            value: { source: 'record', field: 'revision' },
          },
        ],
      },
    ],
  });
  authored.capabilityRequirements.push({
    capabilityId: BILLING_GENERATE_CAPABILITY,
    capabilityVersion: 1,
    declaredEffects: ['recordMutation'],
    kind: 'capabilityRequirement',
    requiredProjections: [
      'storage',
      'policy',
      'query',
      'operation',
      'surface',
      'agent',
      'reporting',
      'verification',
    ],
    schemaVersion: 'v6',
    supportStatus: 'supported',
  });
  const plan = (authored.billingPlans as Authored[]).find(
    (p) => p.id === WEEKLY_PLAN,
  )!;
  // Advance time needs its interval source, so it is declared with the
  // binding (the patch validates the plan alone).
  plan.components[0].timing = { when: options.posting ? 'arrears' : 'advance' };
  plan.bindings = {
    ...plan.bindings,
    arrearsSource: { kind: 'agreedInterval' },
    drafts: {
      generateOperationId: GENERATE,
      documentEntityId: NOTE,
      ...(options.lines && { lines: options.lines }),
    },
  };
  if (options.booking)
    addBooking(authored, bindings, plan, update, options.booking);
  return withPostingMap(authored, bindings, options);
}

/** The posted fixture's ledger map operation (outside the binding). */
function withPostingMap(
  authored: Authored,
  bindings: { action: string; permissionId: string; resource: string }[],
  options: BillingDraftsOptions,
) {
  if (options.tax && options.posting) {
    const base = authored.operations.find((op: Authored) =>
      op.operationId.endsWith(':operation.bookkeeping_account_put'),
    );
    assert.ok(base);
    const capability = 'northstar.ledger:capability.ledger_map_put';
    authored.capabilityRequirements.push({
      ...authored.capabilityRequirements.find(
        (c: Authored) => c.capabilityId === base.effect.capability.targetId,
      ),
      capabilityId: capability,
    });
    authored.operations.push({
      ...base,
      operationId: NS + ':operation.bookkeeping_map_put',
      label: 'Bind account',
      effect: {
        ...base.effect,
        capability: ref('capabilityReference', capability),
      },
    });
  }
  return { authored, bindings };
}

/** The installable compiled application for the fixture package. */
export function billingDraftsApplication(
  options: BillingDraftsOptions = {},
  previous?: ReturnType<typeof parseCompiledApplication>,
) {
  const bootstrap =
    previous?.bootstrap ??
    parseCompiledApplication(
      readCompiledRelease('apps/web/release/app.compiled'),
    ).bootstrap;
  const made = billingDraftsAuthored(options);
  const { bindings } = made;
  const authored = options.change?.(made.authored) ?? made.authored;
  const compiled = compileOpenItems(
    authored,
    bindings,
    previous?.application.compiled ?? bootstrap.compiled,
  );
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics),
  );
  return {
    schemaVersion: 'northstar.web:compiled-application-release/v2',
    applications: [
      ...(previous?.applications.map(customization.serializeRelease) ?? []),
      customization.serializeRelease({
        compiled,
        normalizedDefinitionBytes: new TextEncoder().encode(
          canonicalize(
            normalizeApplicationPackage({
              ...authored,
              package: { ...authored.package, provenance: 'firstParty' },
            }),
          ),
        ),
      }),
    ],
    bootstrap: customization.serializeRelease(bootstrap),
  };
}

export const USAGE_QUERY = query('agreement_billing_usage');
export const TRACKED_SLOT = `${NS}:slot.custom_agreement_equipment`;
export const bookingOperation = (verb: string) =>
  operation(`agreement_${verb}_service`);

/**
 * The agreement as a tracked Booking slot, declared as data the way the
 * billing-terms fixture does for a sales order: a usage query over the owner
 * query, the four lifecycle operations, and the plan's evidence source.
 */
function addBooking(
  authored: Authored,
  bindings: { action: string; permissionId: string; resource: string }[],
  plan: Authored,
  update: Authored,
  booking: NonNullable<BillingDraftsOptions['booking']>,
): void {
  const get = (authored.queries as Authored[]).find(
    (q) => q.queryId === query('agreement_get'),
  )!;
  const readPermission = (authored.permissions as Authored[]).find(
    (p) => p.permissionId === get.permission.targetId,
  )!;
  const usageP = permission('agreement_read_service_usage');
  const stewardP = permission('agreement_service_booking_steward');
  authored.permissions.push(
    { ...readPermission, permissionId: usageP },
    {
      ...updatePermission(authored, update),
      permissionId: stewardP,
      action: 'transition',
    },
  );
  bindings.push(
    { action: 'read', permissionId: usageP, resource: AGREEMENT },
    { action: 'transition', permissionId: stewardP, resource: AGREEMENT },
  );
  authored.queries.push({
    ...get,
    tier: 'q2',
    queryId: USAGE_QUERY,
    permission: ref('permissionReference', usageP),
    selections: get.selections.map((s: Authored, i: number) => ({
      ...s,
      selectionId: `${NS}:selection.custom_agreement_service_usage_${String(i)}`,
    })),
    readModel: {
      capability: ref('capabilityReference', BOOKING_USAGE_CAPABILITY),
      binding: BOOKING_USAGE_BINDING,
      queries: { owner: ref('queryReference', get.queryId) },
      resultFields: { usage: `${NS}:metric.custom_agreement_service_usage` },
    },
  });
  const hold = {
    ...update,
    operationId: bookingOperation('hold'),
    tier: 'o1',
    readBack: ref('queryReference', get.queryId),
    precondition: {
      kind: 'booleanPredicate',
      schemaVersion: 'v6',
      value: true,
    },
    effect: {
      kind: 'registeredCapabilityEffect',
      schemaVersion: 'v6',
      capability: ref('capabilityReference', BOOKING_CAPABILITY),
    },
    booking: {
      bindingVersion: 'booking.commitment/v1',
      declarationRevision: `${NS}:revision.custom_agreement_service`,
      slotRevision: `${NS}:revision.custom_agreement_equipment`,
      slotId: TRACKED_SLOT,
      ownerEntity: AGREEMENT,
      resourceEntity: AGREEMENT,
      resourceReadPermission: readPermission.permissionId,
      ownerReadPermission: readPermission.permissionId,
      operation: 'hold',
      kind: 'unit',
      fulfilmentMode: 'tracked',
      unit: plan.serviceUnit,
      scale: 0,
      maxBackdateDays: 30,
      holdSeconds: 900,
    },
  };
  authored.operations.push(hold);
  for (const verb of ['confirm', 'start', 'return', 'correctActuals'] as const)
    authored.operations.push({
      ...hold,
      operationId: bookingOperation(
        verb === 'correctActuals' ? 'correct_actuals' : verb,
      ),
      confirmation: 'humanRequired',
      ...(verb === 'correctActuals' && {
        permission: ref('permissionReference', stewardP),
      }),
      booking: {
        ...hold.booking,
        operation: verb,
        ...(verb === 'confirm'
          ? {}
          : {
              bindingVersion: 'booking.fulfilment/v1',
              stewardPermission: stewardP,
              maxCorrectionAgeDays: 90,
            }),
      },
    });
  for (const [capabilityId, effect] of [
    [BOOKING_USAGE_CAPABILITY, 'read'],
    [BOOKING_CAPABILITY, 'appendFact'],
  ] as const)
    authored.capabilityRequirements.push({
      ...authored.capabilityRequirements[0],
      capabilityId,
      declaredEffects: [effect],
    });
  if (booking.shape === 'daily') {
    plan.schedule = { kind: 'fixedDays', days: 1 };
    plan.components = [
      {
        id: 'rent',
        kind: 'fixed',
        base: 'enrollment',
        stage: 'afterCapBeforeTax',
        taxClassification: 'standard',
        amount: 'daily',
        timing: { when: 'advance' },
        occurrence: {
          kind: 'recurring',
          cadence: { kind: 'fixedDays', days: 1 },
          fixedFeeDuringPause: 'continue',
        },
      },
    ];
  }
  plan.bindings = {
    ...plan.bindings,
    arrearsSource: {
      kind: 'evidenceQuery',
      queryId: USAGE_QUERY,
      protocol: SERVICE_USE_PROTOCOL,
      subjectId: TRACKED_SLOT,
      ...(booking.earlyReturn && { earlyReturn: booking.earlyReturn }),
    },
  };
}

const updatePermission = (authored: Authored, update: Authored) =>
  (authored.permissions as Authored[]).find(
    (p) => p.permissionId === update.permission.targetId,
  )!;
