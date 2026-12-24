/**
 * PROOF-1, SCENARIOS-HIRE.md: the company whose pumps are stock. A pump has
 * stages of its own, a return opens a check, a check opens a repair, and a
 * hire has a delivery and a collection job. Drafts only, by the functions of
 * Customize's forms; `proof-world.ts` makes them live.
 */
import {
  bookableResourceTargets,
  bookingOwnerTargets,
  bookingStatesTargets,
  draftBookableResource,
  draftBookingSlot,
  draftBookingStates,
  draftPriceRule,
  draftSlotStock,
  slotStockTargets,
} from '../../packages/customization/src/index.js';
import {
  bookingRuleTargets,
  draftResourceBlock,
  lifecycleStateField,
} from '../../packages/customization/src/booking-rules.js';
import {
  draftSlotExchange,
  slotExchangeTargets,
} from '../../packages/customization/src/booking-slot-exchange.js';
import {
  draftSlotPeriod,
  slotPeriodTargets,
} from '../../packages/customization/src/booking-slot-period.js';
import { COMPANY } from '../agent/agent-world.js';
import { openingStock } from '../agent/arrange.js';
import {
  N,
  ZONE,
  entity,
  field,
  relation,
  when,
  type Booked,
  type Json,
  type ProofWorld,
} from './proof-world.js';
import { opening } from './returned-unit-setup.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const PUMP = 'custom_pumps';
export const HIRE = 'custom_hires';
export const CHECK = 'custom_checks';
export const REPAIR = 'custom_repairs';
export const JOB = 'custom_delivery_jobs';
export const INVOICE = 'custom_hire_invoice';
export const SLOT = `${N}slot.${HIRE}_pump`;
const op = (local: string) => `${N}operation.${local}`;
const named = { label: 'Name', type: 'text', required: true };

const lifecycle = (
  type: string,
  states: readonly (readonly [string, string?])[],
  moves: readonly (readonly [string, string, string, true?])[],
) => ({
  kind: 'declareLifecycle',
  entity: entity(type),
  initial: states[0]![0],
  states: states.map(([label, role]) => ({ label, ...(role && { role }) })),
  transitions: moves.map(([label, from, to, cancels]) => ({
    label,
    from,
    to,
    ...(cancels && { cancels }),
  })),
});
const alsoMoves = (
  from: string,
  action: string,
  to: string,
  operation: string,
) => ({
  kind: 'addLinkedStep',
  entity: entity(from),
  action,
  link: relation(`${from}_${to}`),
  operation: op(operation),
});

const pumps: Step = {
  name: 'Pumps, with their stages',
  draft: () =>
    set([
      recordType('Pumps', [named]),
      link(entity(PUMP), 'Stock item', entity('item')),
      link(entity(PUMP), 'Kept at', entity('location')),
      link(entity(PUMP), 'Out at', entity('location')),
      lifecycle(
        PUMP,
        [
          ['Available', 'success'],
          ['In check', 'attention'],
          ['In repair', 'blocked'],
          ['Small remark', 'attention'],
          ['Lost', 'blocked'],
          ['Written off', 'blocked'],
          ['On its way', 'inProgress'],
        ],
        [
          ['Take to check', 'Available', 'In check'],
          ['Release', 'In check', 'Available'],
          ['Check to repair', 'In check', 'In repair'],
          ['Send to repair', 'Available', 'In repair'],
          ['Back in service', 'In repair', 'Available'],
          ['Note a remark', 'Available', 'Small remark'],
          ['Clear the remark', 'Small remark', 'Available'],
          ['Report lost', 'Available', 'Lost'],
          ['Found again', 'Lost', 'Available'],
          ['Write off', 'Lost', 'Written off'],
          ['Move to another depot', 'Available', 'On its way'],
          ['Arrive', 'On its way', 'Available'],
        ],
      ),
    ]),
};
const hires: Step = {
  name: 'Hires',
  draft: () =>
    set([
      recordType('Hires', [
        named,
        { label: 'Currency', type: 'currency', required: true },
        { label: 'Meter reading', type: 'decimal', scale: 1 },
        { label: 'Fuel level', type: 'decimal', scale: 0 },
      ]),
      link(entity(HIRE), 'Customer', entity('party')),
      ...(['Starts at', 'Ends at'] as const).map((label) => ({
        kind: 'addDateTimeField',
        schemaVersion: 'northstar.date-time-field/v1',
        target: { kind: 'tenantRecordType', recordTypeId: entity(HIRE) },
        fieldId: field(`${HIRE}_${label.toLowerCase().replace(' ', '_')}`),
        label,
        required: true,
        zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
      })),
      lifecycle(
        HIRE,
        [
          ['Draft'],
          ['Agreed', 'inProgress'],
          ['Closed', 'success'],
          ['Called off', 'blocked'],
        ],
        [
          ['Agree', 'Draft', 'Agreed'],
          ['Back to draft', 'Agreed', 'Draft'],
          ['Close', 'Agreed', 'Closed'],
          ['Reopen', 'Closed', 'Agreed'],
          ['Call off', 'Draft', 'Called off', true],
        ],
      ),
    ]),
};
const booking: Step = {
  name: 'A hire books one pump, which is handed over and returned',
  draft: (authored) => {
    const resources = bookableResourceTargets(authored as never);
    const resource = draftBookableResource(resources, {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: entity(PUMP) },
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
            ownerEntityId: entity(HIRE),
            resourceEntityId: entity(PUMP),
            role: 'pump',
            roleLabel: 'Pump',
            fulfilment: 'tracked',
            maxBackdateDays: 31,
          },
        },
        [resource],
      ),
    ]);
  },
};
const stock: Step = {
  name: 'Hand over, Return and Exchange move the pump in stock',
  draft: (authored) =>
    draftSlotStock(slotStockTargets(authored), {
      action: 'linkStock',
      slotId: SLOT,
      item: relation(`${PUMP}_stock_item`),
      location: relation(`${PUMP}_kept_at`),
      outLocation: relation(`${PUMP}_out_at`),
    })[0],
};
const exchange: Step = {
  name: 'The pump of a hire can be exchanged',
  draft: (authored) =>
    draftSlotExchange(slotExchangeTargets(authored), {
      action: 'allowExchange',
      slotId: SLOT,
    }),
};
const blocked: Step = {
  name: 'Stages in which a pump cannot be booked',
  draft: (authored) => {
    const machine = (authored.stateMachines as Json[]).find(
      (m) => (m.entity as Json).targetId === entity(PUMP),
    )!;
    return draftResourceBlock(bookingRuleTargets(authored as never), {
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: entity(PUMP),
        fieldId: lifecycleStateField(String(machine.machineId)),
        values: [
          'in_check',
          'in_repair',
          'lost',
          'written_off',
          'on_its_way',
        ].map((state) => `${N}state.${PUMP}_${state}`),
        // HIRE-RIGHT-1: a repair ends; what is lost may stay lost.
        later: [`${N}state.${PUMP}_in_repair`],
      },
    });
  },
};
/** HIRE-RIGHT-1: the hire's two dates are the hours it books. */
const itsDates: Step = {
  name: 'Hold takes its hours from the dates of the hire',
  draft: (authored) =>
    draftSlotPeriod(slotPeriodTargets(authored), {
      action: 'takePeriod',
      slotId: SLOT,
      start: field(`${HIRE}_starts_at`),
      end: field(`${HIRE}_ends_at`),
    }),
};
const onlyAgreed: Step = {
  name: 'Only an agreed hire books',
  draft: (authored) =>
    draftBookingStates(bookingStatesTargets(authored), {
      kind: 'limitBookingStates',
      bookingStates: {
        action: 'limit',
        slotId: SLOT,
        states: ['Agreed'],
        release: true,
      },
    })[0],
};
const repairs: Step = {
  name: 'Repairs',
  draft: () =>
    set([
      recordType('Repairs', [named]),
      link(entity(REPAIR), 'Pump', entity(PUMP), false),
      link(entity(REPAIR), 'Hire', entity(HIRE), false),
      link(entity(REPAIR), 'Check', entity(CHECK), false),
      {
        kind: 'addLineTable',
        entity: entity(REPAIR),
        label: 'Findings',
        fields: [{ label: 'Finding', type: 'text', required: true }],
      },
      lifecycle(
        REPAIR,
        [['New'], ['Pump is in', 'inProgress'], ['Finished', 'success']],
        [
          ['Take the pump in', 'New', 'Pump is in'],
          ['Take from check', 'New', 'Pump is in'],
          ['Finish', 'Pump is in', 'Finished'],
        ],
      ),
      alsoMoves(
        REPAIR,
        'Take the pump in',
        'pump',
        `${PUMP}_action_send_to_repair`,
      ),
      alsoMoves(REPAIR, 'Finish', 'pump', `${PUMP}_action_back_in_service`),
    ]),
};
const checks: Step = {
  name: 'Checks',
  draft: () =>
    set([
      recordType('Checks', [
        named,
        { label: 'Hours on the meter', type: 'decimal', scale: 1 },
        { label: 'Why no meter reading', type: 'text' },
        { label: 'Fuel', type: 'decimal', scale: 0 },
        { label: 'Damage', type: 'yesNo' },
        { label: 'Note', type: 'text' },
      ]),
      link(entity(CHECK), 'Pump', entity(PUMP), false),
      link(entity(CHECK), 'Hire', entity(HIRE), false),
      {
        kind: 'addLineTable',
        entity: entity(CHECK),
        label: 'Points',
        fields: [{ label: 'Point', type: 'text', required: true }],
      },
      lifecycle(
        `${CHECK}_lines`,
        [['Open'], ['Good', 'success'], ['Failed', 'blocked']],
        [
          ['Good', 'Open', 'Good'],
          ['Failed', 'Open', 'Failed'],
          ['Good after all', 'Failed', 'Good'],
          ['Failed after all', 'Good', 'Failed'],
        ],
      ),
      lifecycle(
        CHECK,
        [
          ['New'],
          ['Being checked', 'inProgress'],
          ['In order', 'success'],
          ['Damaged', 'blocked'],
        ],
        [
          ['Start check', 'New', 'Being checked'],
          ['In order', 'Being checked', 'In order'],
          ['Damaged', 'Being checked', 'Damaged'],
        ],
      ),
      // What is found is written down while the check goes on.
      {
        kind: 'extendLifecycle',
        entity: entity(CHECK),
        states: [],
        transitions: [],
        editableIn: ['Being checked'],
      },
      alsoMoves(CHECK, 'Start check', 'pump', `${PUMP}_action_take_to_check`),
      alsoMoves(CHECK, 'In order', 'pump', `${PUMP}_action_release`),
    ]),
};
const jobs: Step = {
  name: 'Delivery and collection jobs',
  draft: () =>
    set([
      recordType('Delivery jobs', [
        named,
        { label: 'Hours worked', type: 'decimal', scale: 2 },
      ]),
      link(entity(JOB), 'Hire', entity(HIRE), false),
      lifecycle(
        JOB,
        [['Planned'], ['Done', 'success'], ['Called off', 'blocked']],
        [
          ['Delivered', 'Planned', 'Done'],
          ['Call off', 'Planned', 'Called off', true],
        ],
      ),
    ]),
};
const V = 'v6';
const stored = (fieldId: string) => ({
  schemaVersion: V,
  kind: 'field',
  fieldId,
  select: 'value',
});
export const required = (fieldId: string) => ({
  schemaVersion: V,
  kind: 'required',
  operand: stored(fieldId),
});
/** A rule of the owner's: what must be true, and the sentence otherwise. */
export const rule = (
  name: string,
  type: string,
  operations: readonly string[],
  anchor: string,
  message: string,
  predicate: Json,
): Step => ({
  name: `Rule: ${message}`,
  draft: () => ({
    kind: 'addValidation',
    rule: {
      kind: 'validationRule',
      schemaVersion: V,
      ruleId: `${N}rule.custom_${name}`,
      targetId: entity(type),
      boundOperationIds: operations.map((local) => op(`${type}_${local}`)),
      trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: V },
      absence: { kind: 'validationThreeValued', schemaVersion: V },
      effect: 'refuse',
      existingRecords: 'grandfather',
      message,
      fieldAnchors: [field(`${type}_${anchor}`)],
      predicate,
    },
  }),
});
/** What a return, an exchange, a check and an agreed hire lead to. */
const circle: readonly Step[] = [
  ...[/^Return/u, /^Exchange/u].map((action) =>
    opening({
      from: HIRE,
      action,
      opens: CHECK,
      copies: { Name: 'Name' },
      moves: ['Start check'],
    }),
  ),
  opening({
    from: CHECK,
    action: 'Damaged',
    opens: REPAIR,
    copies: { Name: 'Name', Pump: 'Pump' },
    lines: {
      table: /^Points/u,
      copies: { Finding: 'Point' },
      only: ['Stage', 'Failed'],
    },
    moves: ['Take from check'],
  }),
];
/** S21: since DELIVER-UNIT-1 also for a pump that is stock. */
export const deliveredHandsOver: Step = {
  name: 'Delivered hands the pump over',
  draft: () => ({
    kind: 'addLinkedStep',
    entity: entity(JOB),
    action: 'Delivered',
    link: relation(`${JOB}_hire`),
    operation: op(`${HIRE}_pump_start`),
  }),
};
const both = (...terms: readonly Json[]) => ({
  schemaVersion: V,
  kind: 'all',
  terms,
});
const meterOrWhy = {
  schemaVersion: V,
  kind: 'any',
  terms: [
    required(field(`${CHECK}_hours_on_the_meter`)),
    required(field(`${CHECK}_why_no_meter_reading`)),
  ],
};
const onHold = {
  schemaVersion: V,
  kind: 'path',
  relationIds: [relation(`${HIRE}_customer`)],
  fieldId: field('custom_party_on_hold'),
};
const rules: readonly Step[] = [
  {
    name: 'A customer can be on hold',
    draft: () => ({
      kind: 'addField',
      entity: entity('party'),
      field: { label: 'On hold', type: 'yesNo' },
    }),
  },
  rule(
    'hire_ends_after_start',
    HIRE,
    ['create', 'update'],
    'ends_at',
    'A hire ends after it starts.',
    {
      schemaVersion: V,
      kind: 'comparison',
      operator: 'greaterThan',
      left: stored(field(`${HIRE}_ends_at`)),
      right: stored(field(`${HIRE}_starts_at`)),
    },
  ),
  rule(
    'check_damaged',
    CHECK,
    ['action_damaged'],
    'note',
    'Write down what is damaged, and the hours on the meter or why there are none.',
    both(required(field(`${CHECK}_note`)), meterOrWhy),
  ),
  rule(
    'check_in_order',
    CHECK,
    ['action_in_order'],
    'hours_on_the_meter',
    'Type the hours on the meter, or why there are none.',
    meterOrWhy,
  ),
  rule(
    'hire_close_readings',
    HIRE,
    ['action_close'],
    'meter_reading',
    'Type the meter reading and the fuel level before closing.',
    both(
      required(field(`${HIRE}_meter_reading`)),
      required(field(`${HIRE}_fuel_level`)),
    ),
  ),
  rule(
    'hire_customer_on_hold',
    HIRE,
    ['action_agree', 'action_reopen'],
    'name',
    'This customer is on hold.',
    both(required(field(`${HIRE}_name`)), {
      schemaVersion: V,
      // HIRE-RIGHT-1: a box nobody answered counts as no.
      kind: 'comparison',
      operator: 'equal',
      left: onHold,
      right: {
        schemaVersion: V,
        kind: 'literal',
        scalar: { kind: 'boolean', value: false },
      },
    }),
  ),
];
export const guard = (
  type: string,
  action: string,
  requires: Json,
  otherwise?: 'warn',
): Step => ({
  name: `${type} ${action} waits: ${String(requires.kind)}`,
  draft: () => ({
    kind: 'guardMove',
    entity: entity(type),
    action,
    requires,
    ...(otherwise && { otherwise }),
  }),
});
const price: Step = {
  name: 'The price rule',
  draft: (authored) =>
    draftPriceRule(authored, {
      record: entity(HIRE),
      name: 'Hire rate',
      unit: 'day',
      also: ['week', 'fourWeek'],
      schedule: 'end',
      currency: 'CAD',
      customer: relation(`${HIRE}_customer`),
      currencyField: field(`${HIRE}_currency`),
      start: field(`${HIRE}_starts_at`),
      end: field(`${HIRE}_ends_at`),
      zone: ZONE,
      slot: SLOT,
      early: 'actualEnd',
      invoice: { newLabel: 'Hire invoice', prefix: 'HI' },
    }),
};
export const STOCK_STEPS: readonly Step[] = [
  pumps,
  hires,
  booking,
  itsDates,
  stock,
  exchange,
  blocked,
  onlyAgreed,
  checks,
  repairs,
  jobs,
  price,
];
export const CHECK_STEPS: readonly Step[] = [...STOCK_STEPS, ...circle];
/** The same with the owner's rules of what must be true. */
export const RULE_STEPS: readonly Step[] = [...CHECK_STEPS, ...rules];

/** The depot, the place "With customers" and three pumps in stock. */
export async function stocked(
  w: ProofWorld,
  /** Another set of three beside the first, and since when it is in stock. */
  {
    code = '',
    since,
  }: { readonly code?: string; readonly since?: string } = {},
) {
  const item = await w.create('item', {
    sku: `PUMP${code}`,
    name: `Pump${code}`,
    base_unit: 'EA',
  });
  const place = (code: string, name: string) =>
    w.create('location', { code, name, type: `${N}option.warehouse` });
  const depot = await place(`DEPOT${code}`, `Depot${code}`);
  const out = await place(`OUT${code}`, `With customers${code}`);
  await openingStock(w.world, item, depot, '3', since);
  const pump = (name: string) =>
    w.create(
      PUMP,
      { name: name + code },
      { stock_item: item, kept_at: depot, out_at: out },
    );
  const [p1, p2, p3] = [
    await pump('P-1'),
    await pump('P-2'),
    await pump('P-3'),
  ];
  /** Pieces at the Depot / pieces with customers, by the stock's own page. */
  const pieces = async () => {
    const rows = await w.world.list(`${N}query.posted_stock_balance_list`);
    const at = (place: string) =>
      rows
        .filter((r) =>
          [item, place].every((id) => Object.values(r.values).includes(id)),
        )
        .reduce(
          (sum, r) =>
            sum +
            Number(
              Object.entries(r.values).find(([k]) => /quantity/u.test(k))?.[1],
            ),
          0,
        );
    return `${String(at(depot))}/${String(at(out))}`;
  };

  const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
  const hire = async (
    customer: string,
    starts: string,
    ends: string,
    name = `Hire from ${starts}`,
  ) => {
    const id = await w.create(
      HIRE,
      {
        name,
        currency: 'CAD',
        starts_at: when(starts),
        ends_at: when(ends),
      },
      { customer },
    );
    let booking: Booked | undefined;
    const step = async (verb: string, args: Json, other?: string) => {
      // What moves in stock is reviewed first, as the page does it.
      const moves = ['start', 'return', 'exchange'].includes(verb)
        ? await w.world.runtime.entry.run(manager, (view) =>
            w.world.runtime.operationGateway.previewUnitStock(
              view,
              op(`${HIRE}_pump_${verb}`),
              id,
              booking!.bookingId,
              COMPANY,
              ...(other ? ([other] as const) : []),
            ),
          )
        : null;
      const done = await w.press(
        `${HIRE}_pump_${verb}`,
        await w.onRecord(HIRE, id, { ...args, ...moves?.arguments }),
      );
      if (verb !== 'changeInterval' && verb !== 'cancel')
        booking = done.capabilityResult as unknown as Booked;
      return done;
    };
    const now = () => ({
      bookingId: booking!.bookingId,
      bookingRevision: booking!.revision,
    });
    /** When it happened, where the person types an earlier time. */
    const happened = (at?: string) =>
      at ? { effectiveAt: at, reason: 'Written down later' } : { reason: null };
    return {
      id,
      booking: () => booking,
      move: (action: string) => w.move(HIRE, id, action),
      hold: (unit: string, from = starts, to = ends) =>
        step('hold', {
          resourceId: unit,
          quantity: '1',
          interval: { kind: 'time', start: from, end: to },
        }),
      confirm: () => step('confirm', now()),
      cancel: () => step('cancel', { ...now(), reason: null }),
      out: (at?: string) => step('start', { ...now(), ...happened(at) }),
      back: (at?: string) => step('return', { ...now(), ...happened(at) }),
      exchange: (other: string, at?: string) =>
        step(
          'exchange',
          { ...now(), replacementResourceId: other, ...happened(at) },
          other,
        ),
      step,
      now,
      amounts: () => w.amounts(id),
      generate: () => w.generate(HIRE, id),
      page: () => w.page(HIRE, id),
    };
  };
  /** Agreed and booked. */
  const booked = async (
    customer: string,
    unit: string,
    starts: string,
    ends: string,
  ) => {
    const one = await hire(customer, starts, ends);
    await one.move('agree');
    await one.hold(unit);
    await one.confirm();
    return one;
  };
  return { item, depot, out, pump, p1, p2, p3, pieces, hire, booked };
}
/** The code and sentence a press is refused with, or 'done'. */
export const refusal = (run: Promise<unknown>) =>
  run.then(
    () => 'done',
    (error: Error & { code?: string }) =>
      `${String(error.code)} ${error.message}`,
  );
