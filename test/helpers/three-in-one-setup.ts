/**
 * THREE-IN-ONE-1: one company that sells from stock, repairs and rents, set up
 * by us as design data. Most changes below are drafted by the function the
 * Builder's own form or the assistant calls, over existing change kinds; five
 * are change data written by hand (the record names them). All go through the
 * same parser and apply path. Goods, jobs and rentals are words of this test only:
 * no runtime code knows them.
 *
 * One item master (Items), one stock, one set of books, ONE customer invoice
 * and ONE customer payment type for all three businesses.
 */
import assert from 'node:assert/strict';
import type { RoleChoice } from '../../packages/canonical-model/src/index.js';
import { readFileSync } from 'node:fs';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  builderStarter,
  bookableResourceTargets,
  bookingOwnerTargets,
  bookingStatesTargets,
  clockedLines,
  composeStaffRole,
  createChainApplier,
  createdRecordTypes,
  draftBookableResource,
  draftBookingSlot,
  draftBookingStates,
  draftLineBilling,
  draftLineHours,
  draftLinkedDocument,
  draftLinkedStep,
  draftPriceRule,
  draftReceiptPayable,
  draftResourceBlock,
  draftSettlement,
  draftSlotPeriod,
  draftSlotStock,
  draftTimeBilling,
  lineBillingKey,
  lineBillingTargets,
  linkedStepTargets,
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
  slotPeriodTargets,
  slotStockTargets,
  staffRoleChoices,
  starterChoices,
  starterNames,
  timeBillingTargets,
  withEngineButtons,
  timeEntriesChange,
  type ChainApplier,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  bookingRuleTargets,
  lifecycleStateField,
} from '../../packages/customization/src/booking-rules.js';
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import { draftCustomerCreditRefund } from '../../packages/customization/src/customer-credit-refund.js';
import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import { COMPANY_ACCESS_INDEX } from '@north-star/canonical-model';
import { ownCostSources } from '../../packages/compiler/src/document-stock-dependencies.js';
import { installableRelease } from './combined-business.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
export const entity = (local: string) => `${NS}:entity.${local}`;
export const relation = (local: string) => `${NS}:relation.${local}`;
export const field = (local: string) => `${NS}:field.${local}`;

/** The record types people use, by the name shown in the menu. */
export const TYPES = {
  invoice: 'custom_customer_invoices',
  payment: 'custom_customer_payments',
  refund: 'custom_customer_refunds',
  credit: 'custom_credit_notes',
  creditRefund: 'custom_credit_refunds',
  deposit: 'custom_deposits_held',
  order: 'custom_sales_orders',
  job: 'custom_jobs',
  unit: 'custom_fleet_units',
  rental: 'custom_rental_orders',
  billingRate: 'custom_billing_rates',
} as const;

/** The people's roles, by the words the role screen shows. */
export const TECHNICIAN_ROLE = {
  name: 'Technician',
  permissions: [
    'Jobs read',
    'Work lines read',
    'Clock in on Jobs',
    'See Jobs time',
    'Take work lines from stock on Jobs',
    'Take and put back work lines on Jobs',
    'Jobs work lines slip read',
    'Lines read (Jobs work lines slip)',
    'legal_entity read',
    'item read',
    'location read',
    'inventory_movement read',
    'goods_receipt read',
    'goods_receipt_line read',
    'purchase_order read',
    'purchase_order_line read',
    'vendor_bill read',
    'vendor_bill_line read',
  ],
} as const;
export const APPROVER_ROLE = {
  name: 'Rental approver',
  permissions: [
    // By its ID: its words change with whether the built-in orders are there.
    `${NS}:permission.custom_rental_orders_read`,
    'legal_entity read',
    'Approve Agree',
  ],
} as const;
/** The same rights as the approver, but not the role the approval names. */
export const CLERK_ROLE = {
  name: 'Rental clerk',
  permissions: APPROVER_ROLE.permissions,
} as const;

export interface Step {
  readonly name: string;
  readonly draft: (authored: Row) => unknown;
}
export const set = (patches: readonly unknown[]) => ({
  kind: 'changeSet',
  patches,
});
export const normalized = (authored: Row) =>
  normalizeApplicationPackage(structuredClone(authored) as never);

/** Purchases and sales: the shipped starter, step by step. */
function goodsSteps(): Step[] {
  const live = new Map<string, readonly string[]>();
  const starter = builderStarter(DISTRIBUTION_STARTER).steps.map(
    (step): Step => ({
      name: step.name,
      draft(authored) {
        const choice = starterChoices(NS, step, starterNames(step), live);
        assert.ok(choice, step.id);
        const { document, charge, receipt } = choice;
        const change = receipt
          ? draftSettlement(authored, choice.label, receipt)
          : charge
            ? draftReceiptPayable(authored, choice.label, {
                ...charge,
                prefix: charge.prefix!,
                product: charge.product!,
              })
            : draftLinkedDocument(
                authored,
                entity('location'),
                choice.label,
                choice.fieldType,
                document!,
              );
        live.set(
          step.id,
          createdRecordTypes(NS, change).map((one) => one.entityId),
        );
        return change;
      },
    }),
  );
  return [
    ...starter,
    {
      name: 'Customer refunds',
      draft: (authored) =>
        creditUse(authored, 'Customer refunds', 'Refund uses', 'RF'),
    },
    // CREDIT-PART-1: a credit takes back chosen lines of one invoice, and
    // what a paid invoice no longer owes is paid back from it.
    {
      name: 'Credit notes',
      draft: (authored) =>
        draftSettlement(authored, 'Credit notes', {
          target: entity(TYPES.invoice),
          applicationLabel: 'Credit uses',
          prefix: 'CN',
          creditRole: CREDIT_INVOICE_LINES,
        }),
    },
    {
      name: 'Credit refunds',
      draft: (authored) =>
        creditUse(
          authored,
          'Credit refunds',
          'Credit refund uses',
          'CRF',
          undefined,
          TYPES.credit,
        ),
    },
  ];
}

function creditUse(
  authored: Row,
  label: string,
  applicationLabel: string,
  prefix: string,
  heldFor?: string,
  credit: string = TYPES.payment,
) {
  const drafted = draftCustomerCreditRefund(authored, label, {
    credit: entity(credit),
    applicationLabel,
    prefix,
    ...(heldFor && { heldFor }),
  });
  assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
  return (drafted as { change: unknown }).change;
}

export const recordType = (label: string, fields: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  companyAccessIndex: COMPANY_ACCESS_INDEX,
  fields,
});
export const link = (
  from: string,
  label: string,
  target: string,
  required = true,
) => ({
  kind: 'addLink',
  entity: from,
  label,
  target,
  required,
});

/** The fleet: each unit is a record, is stock from the start, and says
 * whether it is available or in repair. */
const fleetStep: Step = {
  name: 'Fleet units',
  draft: () =>
    set([
      recordType('Fleet units', [
        { label: 'Name', type: 'text', required: true },
      ]),
      link(entity(TYPES.unit), 'Stock item', entity('item')),
      link(entity(TYPES.unit), 'Kept at', entity('location')),
      link(entity(TYPES.unit), 'Out at', entity('location')),
      {
        kind: 'declareLifecycle',
        entity: entity(TYPES.unit),
        initial: 'Available',
        states: [
          { label: 'Available', role: 'success' },
          { label: 'In repair', role: 'blocked' },
        ],
        transitions: [
          { label: 'Send to repair', from: 'Available', to: 'In repair' },
          { label: 'Back in service', from: 'In repair', to: 'Available' },
        ],
      },
    ]),
};

/** Repair: the job, its parts at cost, its clocked time at pay rates, billed
 * onto the same customer invoice as a sale. */
const repairSteps: Step[] = [
  {
    name: 'Jobs',
    draft: (authored) =>
      draftLinkedDocument(
        authored,
        entity('location'),
        'Jobs',
        'exactDecimal',
        {
          linesLabel: 'Work lines',
          valueLabel: 'Quantity',
          columns: [{ label: 'Charge', format: 'money' }],
          headerReference: { target: entity('party'), label: 'Customer' },
          reference: { target: entity('item'), label: 'Product' },
          stock: 'demandAndTakeWithCost',
          recordCost: true,
          timeEntries: true,
        },
      ),
  },
  {
    name: 'Jobs bill onto the customer invoice',
    draft: (authored) => {
      const offers = lineBillingTargets(authored).filter(
        (t) =>
          t.source === entity(TYPES.job) &&
          t.document === entity(TYPES.invoice),
      );
      assert.equal(offers.length, 1, 'one way to bill a job');
      return draftLineBilling(offers, lineBillingKey(offers[0]!), 'Bill lines')
        .member;
    },
  },
  {
    name: 'Pay rates on Jobs',
    draft: () => ({
      kind: 'declareLabourCost',
      entity: entity(TYPES.job),
      worker: entity('party'),
    }),
  },
  {
    // What an hour of each person is sold at; the pay rate stays apart.
    name: 'Billing rates per person',
    draft: () =>
      set([
        recordType('Billing rates', [
          { label: 'Name', type: 'text', required: true },
          { label: 'Rate per hour', type: 'decimal', scale: 2, required: true },
        ]),
        link(entity(TYPES.billingRate), 'Person', entity('party')),
      ]),
  },
  {
    name: 'Jobs bill their clocked time',
    draft: (authored) => {
      const offers = timeBillingTargets(authored);
      assert.equal(offers.length, 1, 'one way to bill the time of a job');
      const rate = offers[0]!.rates.filter(
        ({ id }) =>
          (JSON.parse(id) as Row).person ===
          relation(`${TYPES.billingRate}_person`),
      );
      assert.equal(rate.length, 1);
      return draftTimeBilling(offers, 'Bill time', {
        mapping: offers[0]!.mapping,
        rate: rate[0]!.id,
        rounding: 'quarterHourUp',
        detail: 'entry',
      });
    },
  },
  {
    // A job on one of our own units: two more moves beside Open and Close,
    // which a job without a unit keeps using.
    name: 'A job may take a fleet unit out of service',
    draft: () =>
      set([
        link(entity(TYPES.job), 'Fleet unit', entity(TYPES.unit), false),
        {
          kind: 'extendLifecycle',
          entity: entity(TYPES.job),
          states: [{ label: 'Unit in repair', role: 'inProgress' }],
          transitions: [
            {
              label: 'Take unit in',
              from: 'Open',
              to: 'Unit in repair',
            },
            {
              label: 'Return unit to service',
              from: 'Unit in repair',
              to: 'Closed',
            },
          ],
        },
      ]),
  },
  ...(
    [
      ['Take unit in', 'send_to_repair'],
      ['Return unit to service', 'back_in_service'],
    ] as const
  ).map(([action, move]): Step => ({
    name: `${action} moves the unit too`,
    draft: (authored) =>
      draftLinkedStep(linkedStepTargets(authored), {
        kind: 'addLinkedStep',
        entity: entity(TYPES.job),
        action,
        link: relation(`${TYPES.job}_fleet_unit`),
        operation: `${NS}:operation.${TYPES.unit}_action_${move}`,
      }),
  })),
];

/** Rental: a quote a named role approves, then a unit booked, out and back. */
const rentalSteps: Step[] = [
  {
    name: 'Rental orders',
    draft: () => {
      const order = entity(TYPES.rental);
      return set([
        recordType('Rental orders', [
          { label: 'Name', type: 'text', required: true },
          { label: 'Currency', type: 'currency', required: true },
        ]),
        link(order, 'Customer', entity('party')),
        ...(['Starts at', 'Ends at'] as const).map((label) => ({
          kind: 'addDateTimeField',
          schemaVersion: 'northstar.date-time-field/v1',
          target: { kind: 'tenantRecordType', recordTypeId: order },
          fieldId: field(
            `${TYPES.rental}_${label.toLowerCase().replace(' ', '_')}`,
          ),
          label,
          required: true,
          zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
        })),
        {
          kind: 'declareLifecycle',
          entity: order,
          initial: 'Quote',
          states: [
            { label: 'Quote' },
            { label: 'Agreed', role: 'inProgress' },
            { label: 'Closed', role: 'success' },
            { label: 'Cancelled', role: 'blocked' },
          ],
          transitions: [
            { label: 'Agree', from: 'Quote', to: 'Agreed' },
            { label: 'Close', from: 'Agreed', to: 'Closed' },
            { label: 'Cancel', from: 'Quote', to: 'Cancelled', cancels: true },
          ],
        },
        { kind: 'requireApproval', entity: order, action: 'Agree' },
      ]);
    },
  },
  {
    name: 'A rental order books a fleet unit',
    draft: (authored) => {
      const resources = bookableResourceTargets(authored as never);
      const resource = draftBookableResource(resources, {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: entity(TYPES.unit) },
      });
      return set([
        resource,
        draftBookingSlot(
          resources,
          bookingOwnerTargets(authored as never),
          {
            kind: 'declareBookingSlot',
            bookingSlot: {
              action: 'declare',
              ownerEntityId: entity(TYPES.rental),
              resourceEntityId: entity(TYPES.unit),
              role: 'unit',
              roleLabel: 'Fleet unit',
              fulfilment: 'tracked',
              maxBackdateDays: 31,
            },
          },
          [resource],
        ),
      ]);
    },
  },
  {
    name: 'Hand over and Return move the unit in stock',
    draft: (authored) => {
      const targets = slotStockTargets(authored);
      assert.equal(targets.length, 1);
      const [member] = draftSlotStock(targets, {
        action: 'linkStock',
        slotId: targets[0]!.slotId,
        item: relation(`${TYPES.unit}_stock_item`),
        location: relation(`${TYPES.unit}_kept_at`),
        outLocation: relation(`${TYPES.unit}_out_at`),
      });
      return member;
    },
  },
  {
    // BOOKING-EDGES-1 (N3): the hours come from the order's own dates.
    name: 'Hold takes the hours of the rental order',
    draft: (authored) => {
      const targets = slotPeriodTargets(authored);
      assert.equal(targets.length, 1);
      return draftSlotPeriod(targets, {
        action: 'takePeriod',
        slotId: targets[0]!.slotId,
        start: field(`${TYPES.rental}_starts_at`),
        end: field(`${TYPES.rental}_ends_at`),
      });
    },
  },
  {
    name: 'A unit in repair cannot be booked',
    draft: (authored) => {
      const machine = (authored.stateMachines as Row[]).find(
        (m) => (m.entity as Row).targetId === entity(TYPES.unit),
      )!;
      return draftResourceBlock(bookingRuleTargets(authored as never), {
        kind: 'declareResourceBlock',
        resourceBlock: {
          action: 'declare',
          resourceEntity: entity(TYPES.unit),
          fieldId: lifecycleStateField(String(machine.machineId)),
          values: [`${NS}:state.${TYPES.unit}_in_repair`],
        },
      });
    },
  },
  {
    name: 'Only an agreed rental books',
    draft: (authored) => {
      const targets = bookingStatesTargets(authored);
      assert.equal(targets.length, 1);
      const [member] = draftBookingStates(targets, {
        kind: 'limitBookingStates',
        bookingStates: {
          action: 'limit',
          slotId: targets[0]!.slotId,
          states: ['Agreed'],
          release: true,
        },
      });
      return member;
    },
  },
  ...(
    [
      // Four time prices in one rule: the cheapest combination is charged.
      ['Time rates', 'hour', ['day', 'week', 'month']],
      ['Delivery fee', 'atStart', []],
    ] as const
  ).map(([name, unit, also]): Step => ({
    name,
    draft: (authored) =>
      draftPriceRule(authored, {
        record: entity(TYPES.rental),
        name,
        unit,
        ...(also.length && { also }),
        schedule: 'end',
        currency: 'CAD',
        customer: relation(`${TYPES.rental}_customer`),
        currencyField: field(`${TYPES.rental}_currency`),
        start: field(`${TYPES.rental}_starts_at`),
        end: field(`${TYPES.rental}_ends_at`),
        zone: 'America/Edmonton',
        slot: slotStockTargets(authored)[0]!.slotId,
        early: 'actualEnd',
        invoice: {
          target: entity(TYPES.invoice),
        },
      }),
  })),
  {
    name: 'Deposits held',
    draft: (authored) =>
      creditUse(
        authored,
        'Deposits held',
        'Deposit uses',
        'DEP',
        entity(TYPES.rental),
      ),
  },
];

/** BOOKING-EDGES-1 (N8): what is looked at before a unit goes to repair, and
 * before a job that has one closes. */
const ruleSteps: Step[] = [
  {
    name: 'Sending a booked unit to repair warns',
    draft: () => ({
      kind: 'guardMove',
      entity: entity(TYPES.unit),
      action: 'Send to repair',
      requires: { kind: 'notBooked' },
      otherwise: 'warn',
    }),
  },
  {
    name: 'A job does not close while its unit is in repair',
    draft: () => ({
      kind: 'guardMove',
      entity: entity(TYPES.job),
      action: 'Close',
      requires: {
        kind: 'linkedIn',
        link: relation(`${TYPES.job}_fleet_unit`),
        states: ['Available'],
        whenEmpty: 'allow',
      },
    }),
  },
];

const BUILT_IN_COSTS =
  /(?:^|\.)(?:goods_receipt|purchase_order|vendor_bill)(?:_line)?[ _]read$/u;
export const role = (given: {
  readonly name: string;
  readonly permissions: readonly string[];
  /** ROLE-CHOICES-1: the boxes ticked for it. */
  readonly ticks?: readonly RoleChoice[];
  /** SHARED-NAMES-1: it sees the names of what every company shares. */
  readonly sharedNames?: true;
}): Step => ({
  name: `Staff role ${given.name}`,
  draft: (authored) => {
    const definition = normalized(authored);
    const all = new Set<string>(
      definition.permissions.map((p) => String(p.permissionId)),
    );
    const offered = staffRoleChoices(definition as never, all);
    // COST-HOME-1: who takes parts at cost reads what brought them in. Without
    // the built-in receipts, bills and orders those are the owner's own.
    const own = ownCostSources(definition as never);
    const permissions = own
      ? [
          ...given.permissions.filter((label) => !BUILT_IN_COSTS.test(label)),
          ...(given.permissions.some((label) => BUILT_IN_COSTS.test(label))
            ? own.map((read) => read.permissionId!)
            : []),
        ]
      : given.permissions;
    const named = permissions.map((label) => {
      const found = offered.filter(
        (one) => one.label === label || one.permissionId === label,
      );
      assert.equal(
        found.length,
        1,
        `${given.name}: ${label}; near: ${offered
          .filter((o) => o.label.includes(label.split(' ')[0]!))
          .map((o) => o.label)
          .join(' | ')}`,
      );
      return found[0]!.permissionId;
    });
    // A role may name one of the owner's own reads itself.
    const permissionIds = [...new Set(named)];
    const composed = composeStaffRole(definition as never, all, {
      label: given.name,
      permissionIds,
      ...(given.ticks && { ticks: given.ticks }),
      ...(given.sharedNames && { sharedNames: true }),
    });
    assert.equal(composed.status, 'proposed', JSON.stringify(composed));
    return (composed as { change: unknown }).change;
  },
});

const APPROVER_STEP = 'The named role approves a rental quote';
export const STEPS: readonly Step[] = [
  ...goodsSteps(),
  fleetStep,
  ...repairSteps,
  ...rentalSteps,
  ...ruleSteps,
  role(TECHNICIAN_ROLE),
  role(APPROVER_ROLE),
  role(CLERK_ROLE),
  {
    name: APPROVER_STEP,
    draft: () => ({
      kind: 'requireApproval',
      entity: entity(TYPES.rental),
      action: 'Agree',
      approver: { kind: 'role', roleKey: 'rental-approver' },
    }),
  },
];

/**
 * LINE-HOST-1, the steps above and, before the roles, what a crew needs to
 * work on one line of a job: a clock on the work lines (which take stock and
 * stand beside the job's own clock), a fleet unit booked on a line, and the
 * hours of the lines on the job. The technician may clock there and see it.
 */
const workLines = entity(`${TYPES.job}_lines`);
const LINE_TECHNICIAN = {
  name: TECHNICIAN_ROLE.name,
  permissions: [
    ...TECHNICIAN_ROLE.permissions,
    'Clock in on Work lines',
    'See Work lines time',
  ],
} as const;
const lineSteps: readonly Step[] = [
  {
    name: 'People clock in on a work line',
    draft: (authored) =>
      timeEntriesChange(authored as never, { entityId: workLines }),
  },
  {
    name: 'A job shows the hours of its work lines',
    draft: (authored) =>
      draftLineHours(
        clockedLines(authored as never).find((l) => l.entityId === workLines)!,
        'Hours on work lines',
        { showOn: ['page'] },
      ),
  },
  {
    name: 'A work line books a fleet unit',
    draft: (authored) =>
      draftBookingSlot(
        bookableResourceTargets(authored as never),
        bookingOwnerTargets(authored as never),
        {
          kind: 'declareBookingSlot',
          bookingSlot: {
            action: 'declare',
            ownerEntityId: workLines,
            resourceEntityId: entity(TYPES.unit),
            role: 'spare',
            roleLabel: 'Spare unit',
            fulfilment: 'scheduled',
            writePermission: `${NS}:permission.${TYPES.job}_lines_update`,
          },
        },
      ),
  },
];
const technicianAt = STEPS.findIndex(
  (step) => step.name === `Staff role ${TECHNICIAN_ROLE.name}`,
);
export const LINE_STEPS: readonly Step[] = [
  ...STEPS.slice(0, technicianAt),
  ...lineSteps,
  role(LINE_TECHNICIAN),
  ...STEPS.slice(technicianAt + 1),
];

/**
 * COST-MANY-1, the steps above and one more, only where a journey asks for
 * it: rentals and units collect cost beside the jobs. A rental takes supplies
 * from stock at cost and names the unit it is for. That link is required, so
 * no rental is missing from its unit's figures; a required link can only come
 * with the type itself. The quote's approval, which `three-in-one-rental`
 * proves, is left out with the two roles that need it: the owner agrees.
 * BATCH-256: so are billed time and credit notes, which no such journey
 * presses, because each step makes the install longer.
 */
const supplies = `${TYPES.rental}_lines`;
export const COST_STEPS: readonly Step[] = [
  ...STEPS.filter(
    (step) =>
      ![
        `Staff role ${APPROVER_ROLE.name}`,
        `Staff role ${CLERK_ROLE.name}`,
        APPROVER_STEP,
        'Billing rates per person',
        'Jobs bill their clocked time',
        'Credit notes',
        'Credit refunds',
      ].includes(step.name),
  ).map((step) =>
    step.name === 'Rental orders'
      ? {
          name: step.name,
          draft: (authored: Row) => {
            const made = step.draft(authored) as { patches: Row[] };
            return set([
              ...made.patches.filter((p) => p.kind !== 'requireApproval'),
              link(entity(TYPES.rental), 'Rented unit', entity(TYPES.unit)),
            ]);
          },
        }
      : step,
  ),
  {
    name: 'Rentals and units collect cost too',
    draft: () =>
      set([
        {
          kind: 'addLineTable',
          entity: entity(TYPES.rental),
          label: 'Supplies',
          fields: [
            {
              label: 'Quantity',
              type: 'exactDecimal',
              precision: 20,
              scale: 2,
              required: true,
            },
            { label: 'Unit', type: 'text', required: true },
          ],
        },
        link(entity(supplies), 'Product', entity('item')),
        link(entity(supplies), 'Location', entity('location')),
        ...[TYPES.rental, TYPES.unit].map((type) => ({
          kind: 'declareJournalCostObject',
          entityId: entity(type),
        })),
        {
          kind: 'declareLineStock',
          schemaVersion: 'v6',
          recordType: entity(TYPES.rental),
          lines: relation(`${supplies}_parent`),
          item: relation(`${supplies}_product`),
          quantity: field(`${supplies}_quantity`),
          unit: field(`${supplies}_unit`),
          location: { on: 'line', link: relation(`${supplies}_location`) },
          take: {
            when: 'button',
            inStates: [`${NS}:state.${TYPES.rental}_agreed`],
          },
          costing: 'withCost',
          costObjectLink: 'record',
        },
      ]),
  },
];

/** Draft, parse and apply one step after the changes made so far. */
function applyStep(
  base: Row,
  authored: Row,
  chain: readonly CustomizationPatch[],
  step: Step,
  applier: ChainApplier,
) {
  const parsed = parseCustomizationPatch(step.draft(authored));
  assert.equal(
    parsed.status,
    'parsed',
    `${step.name}: ${JSON.stringify(parsed).slice(0, 1200)}`,
  );
  const attempt = (patch: CustomizationPatch) => {
    const result = applyCustomizationPatches(
      base,
      [...chain, patch],
      undefined,
      true,
      undefined,
      applier,
    );
    assert.equal(
      result.status,
      'applied',
      `${step.name}: ${JSON.stringify(result).slice(0, 1200)}`,
    );
    return (result as { authored: Row }).authored;
  };
  const recorded = preparePatchForRecording(
    (parsed as { patch: CustomizationPatch }).patch,
  );
  const members = recorded.kind === 'changeSet' ? recorded.patches : [recorded];
  // As Save does: a posting is pinned to the application it was reviewed on.
  const patch = members.some((m) => m.kind === 'declareOpenItemPosting')
    ? pinCompiledPostings(recorded, normalized(attempt(recorded)) as never)
    : recorded;
  assert.ok(patch, `${step.name}: posting not pinned`);
  const next = attempt(patch);
  // And the buttons an engine brings are written into the change.
  const written = withEngineButtons(patch, authored, next);
  return written === patch
    ? { authored: next, patch }
    : { authored: attempt(written), patch: written };
}

export interface ThreeInOne {
  readonly base: Row;
  readonly authored: Row;
  readonly changes: readonly {
    readonly name: string;
    readonly patch: CustomizationPatch;
  }[];
}

/** The shipped application with each step drafted and applied in turn. */
export function composeSteps(steps: readonly Step[]): ThreeInOne {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const applier = createChainApplier();
  let authored = base;
  const changes: { name: string; patch: CustomizationPatch }[] = [];
  for (const step of steps) {
    const next = applyStep(
      base,
      authored,
      changes.map((c) => c.patch),
      step,
      applier,
    );
    authored = next.authored;
    changes.push({ name: step.name, patch: next.patch });
  }
  authored.package = base.package;
  return { base, authored, changes };
}

/**
 * HOLDS-HOME-1: the same steps on another application, each one tried. A step
 * the application cannot take is named with what the platform said, and the
 * next is tried without it.
 */
export function tryStepsOn(base: Row, steps: readonly Step[] = STEPS) {
  const applier = createChainApplier();
  const changes: { name: string; patch: CustomizationPatch }[] = [];
  const failed: { name: string; why: string }[] = [];
  let authored = base;
  for (const step of steps)
    try {
      const next = applyStep(
        base,
        authored,
        changes.map((c) => c.patch),
        step,
        applier,
      );
      authored = next.authored;
      changes.push({ name: step.name, patch: next.patch });
    } catch (error) {
      failed.push({ name: step.name, why: (error as Error).message });
    }
  return { base, authored, changes, failed };
}

const composed = new Map<readonly Step[], ThreeInOne>();
export function composeThreeInOne(steps: readonly Step[] = STEPS): ThreeInOne {
  const ready = composed.get(steps);
  if (ready) return ready;
  const made = composeSteps(steps);
  composed.set(steps, made);
  return made;
}

/** The compiled application, for `withStaffBrowser({ initial })`. */
export function threeInOneInitial(
  steps: readonly Step[] = STEPS,
  place?: (authored: Row) => void,
) {
  const made = composeThreeInOne(steps);
  if (!place) return initialOf(made);
  const authored = structuredClone(made.authored);
  place(authored);
  return initialOf({ ...made, authored }, place);
}
export function initialOf(
  { authored, changes }: ThreeInOne,
  place?: (authored: Row) => void,
) {
  return {
    authored,
    compiled: installableRelease(
      changes.map((change) => change.patch),
      place,
    ),
  };
}
/** The names FACTS-1 uses for the same two steps. */
export const composeCompany = composeSteps;
export const companyInitial = (company: ThreeInOne) => initialOf(company);
