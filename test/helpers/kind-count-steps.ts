/**
 * KIND-COUNT-1: the order of SEVERAL-UNITS-1, whose lines book a thing that is
 * stock by its name, and which can ask for some of a kind as well. Drafts only,
 * by the functions of Customize's forms. A second design does the same with
 * things that are no stock and are only kept (a workshop's jigs). Machines and
 * jigs are test cases only (rule 17).
 */
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import { popupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import {
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookableResource,
  draftBookingSlot,
  draftSlotKind,
  slotKindTargets,
} from '../../packages/customization/src/index.js';
import {
  bookingRuleTargets,
  draftResourceBlock,
  draftResourceEligibility,
  lifecycleStateField,
} from '../../packages/customization/src/booking-rules.js';
import { entity, field, N, relation, type Json } from './proof-names.js';
import {
  KIND,
  OPEN_STEPS,
  PUMP,
  SLOT,
  UNIT,
  UNIT_STEPS,
} from './several-units-steps.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const BY_KIND = `${SLOT}_kind`;
/** What a machine counts from, where the company says so. */
export const EXPECTED = field(`${PUMP}_expected`);

const named = { label: 'Name', type: 'text', required: true };
const kindRecords: Step = {
  name: 'Kinds',
  draft: () => recordType('Kinds', [named]),
};
const expected: Step = {
  name: 'The day a machine is expected',
  draft: () => ({
    kind: 'addField',
    entity: entity(PUMP),
    field: { label: 'Expected', type: 'date' },
  }),
};
const lifecycle: Step = {
  name: 'A machine can be down, lost or sold',
  draft: () => ({
    kind: 'declareLifecycle',
    entity: entity(PUMP),
    initial: 'Ready',
    states: [
      { label: 'Ready' },
      { label: 'Down', role: 'attention' },
      { label: 'Checking', role: 'attention' },
      { label: 'Lost', role: 'blocked' },
    ],
    transitions: [
      { label: 'Break', from: 'Ready', to: 'Down' },
      { label: 'Mend', from: 'Down', to: 'Ready' },
      { label: 'Check', from: 'Ready', to: 'Checking' },
      { label: 'Pass', from: 'Checking', to: 'Ready' },
      { label: 'Report lost', from: 'Ready', to: 'Lost' },
      { label: 'Find', from: 'Lost', to: 'Ready' },
    ],
  }),
};
export const SERVICE = 'custom_services';
const services: Step = {
  name: 'Days on which a machine is in service',
  draft: () =>
    set([
      recordType('Services', [
        named,
        { label: 'From', type: 'date', required: true },
        { label: 'To', type: 'date', required: true },
      ]),
      link(entity(SERVICE), 'Machine', entity(PUMP)),
    ]),
};
/** Checking passes by itself: it can be booked for a later day. */
const blocks: Step = {
  name: 'A machine that is down, lost, in service or being checked is not booked',
  draft: (authored) => {
    const machine = (authored.stateMachines as Json[]).find(
      (one) => (one.entity as Json).targetId === entity(PUMP),
    )!;
    return draftResourceBlock(bookingRuleTargets(authored as never), {
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: entity(PUMP),
        fieldId: lifecycleStateField(String(machine.machineId)),
        values: ['checking', 'down', 'lost'].map(
          (state) => `${N}state.${PUMP}_${state}`,
        ),
        later: [`${N}state.${PUMP}_checking`],
        plan: {
          timeOff: {
            entityId: entity(SERVICE),
            relationId: relation(`${SERVICE}_machine`),
            fromFieldId: field(`${SERVICE}_from`),
            toFieldId: field(`${SERVICE}_to`),
          },
        },
      },
    });
  },
};
/** From here on nothing more is asked for by kind. */
export const NO_MORE_BY_KIND: Step = {
  name: 'No more by kind',
  draft: (authored) =>
    draftSlotKind(slotKindTargets(authored), {
      action: 'stopByKind',
      slotId: SLOT,
    }),
};
export const askByKind = (short: 'stop' | 'warn', from = true): Step => ({
  name: `A line asks for a machine by kind (${short})`,
  draft: (authored) =>
    draftSlotKind(slotKindTargets(authored), {
      action: 'askByKind',
      slotId: SLOT,
      kind: entity(KIND),
      short,
      ...(from ? { countsFrom: EXPECTED } : {}),
    }),
});
const machines: readonly Step[] = [
  kindRecords,
  expected,
  lifecycle,
  services,
  blocks,
];
/** Everything but the asking: the design before this packet. */
export const BEFORE_KINDS: readonly Step[] = [...UNIT_STEPS, ...machines];
export const KIND_STEPS = (short: 'stop' | 'warn'): readonly Step[] => [
  ...BEFORE_KINDS,
  askByKind(short),
];

/** A line takes only a machine of its own shop. */
export const SHOPS: readonly Step[] = [
  {
    name: 'Machines and lines have a shop',
    draft: () =>
      set(
        [PUMP, UNIT].map((type) => ({
          kind: 'addField',
          entity: entity(type),
          field: { label: 'Shop', type: 'text' },
        })),
      ),
  },
  {
    name: 'What a line books is of its own shop',
    draft: (authored) =>
      draftResourceEligibility(bookingRuleTargets(authored as never), {
        kind: 'declareResourceEligibility',
        eligibility: {
          action: 'declare',
          holdOperationId: `${N}operation.${UNIT}_pump_hold`,
          condition: {
            source: 'candidate',
            required: true,
            workFields: [field(`${UNIT}_shop`)],
            fieldId: field(`${PUMP}_shop`),
          },
        },
      }),
  },
];
/** The same on an order without stages, with a price, a sum of its lines and
 * a hand-over that can be put right. */
export const PRICED_KIND_STEPS: readonly Step[] = [
  ...OPEN_STEPS,
  ...machines,
  askByKind('stop'),
];

/** The other trade: a job takes a jig from the tool store. No stock, no price. */
export const JIG = 'custom_jigs';
export const JIG_KIND = 'custom_jig_kinds';
export const JOB = 'custom_jobs';
export const JIG_SLOT = `${N}slot.${JOB}_jig`;
const shop = { label: 'Shop', type: 'text', required: true };
/** `shared`: every company uses the same jigs and kinds; `shops`: a job takes
 * only what stands in its own shop. */
export const jigSteps = ({
  shared = false,
  shops = false,
} = {}): readonly Step[] => [
  {
    name: 'Jigs, their kinds, and jobs',
    draft: () =>
      set([
        ...(['Jigs', 'Jig kinds'] as const).map((label) => {
          const fields = [named, ...(shops && label === 'Jigs' ? [shop] : [])];
          return shared
            ? {
                kind: 'addRecordType',
                label,
                companyOwnership: 'tenantShared',
                fields,
              }
            : recordType(label, fields);
        }),
        recordType('Jobs', [named, ...(shops ? [shop] : [])]),
      ]),
  },
  {
    name: 'A job books one jig, taken and brought back',
    draft: (authored) => {
      const resources = bookableResourceTargets(authored as never);
      const jig = draftBookableResource(resources, {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: entity(JIG) },
      });
      return set([
        jig,
        draftBookingSlot(
          resources,
          bookingOwnerTargets(authored as never),
          {
            kind: 'declareBookingSlot',
            bookingSlot: {
              action: 'declare',
              ownerEntityId: entity(JOB),
              resourceEntityId: entity(JIG),
              role: 'jig',
              roleLabel: 'Jig',
              fulfilment: 'tracked',
              maxBackdateDays: 1,
            },
          },
          [jig],
        ),
      ]);
    },
  },
  {
    name: 'A job asks for a jig by kind',
    draft: (authored) =>
      draftSlotKind(slotKindTargets(authored), {
        action: 'askByKind',
        slotId: JIG_SLOT,
        kind: entity(JIG_KIND),
        short: 'stop',
      }),
  },
  ...(shops
    ? [
        {
          name: 'A job takes a jig of its own shop',
          draft: (authored: Json) =>
            draftResourceEligibility(bookingRuleTargets(authored as never), {
              kind: 'declareResourceEligibility',
              eligibility: {
                action: 'declare',
                holdOperationId: `${N}operation.${JOB}_jig_hold`,
                condition: {
                  source: 'candidate',
                  required: true,
                  workFields: [field(`${JOB}_shop`)],
                  fieldId: field(`${JIG}_shop`),
                },
              },
            }),
        },
      ]
    : []),
];
export const JIG_STEPS = jigSteps();

/** COUNT-BUTTON-1: the same job gets lines afterwards, and each line books a
 * jig by its name or by kind, like the job itself. */
export const JOB_LINE = `${JOB}_lines`;
export const LINED_JOB_STEPS: readonly Step[] = [
  ...JIG_STEPS,
  {
    name: 'A job gets lines',
    draft: () => ({
      kind: 'addLineTable',
      entity: entity(JOB),
      label: 'Parts',
      fields: [{ label: 'What', type: 'text', required: true }],
    }),
  },
  {
    name: 'A line books one jig',
    draft: (authored) =>
      draftBookingSlot(
        bookableResourceTargets(authored as never),
        bookingOwnerTargets(authored as never),
        {
          kind: 'declareBookingSlot',
          bookingSlot: {
            action: 'declare',
            ownerEntityId: entity(JOB_LINE),
            resourceEntityId: entity(JIG),
            role: 'jig',
            roleLabel: 'Jig',
            fulfilment: 'tracked',
            maxBackdateDays: 1,
          },
        },
      ),
  },
  {
    name: 'A line asks for a jig by kind',
    draft: (authored) =>
      draftSlotKind(slotKindTargets(authored), {
        action: 'askByKind',
        slotId: `${N}slot.${JOB_LINE}_jig`,
        kind: entity(JIG_KIND),
        short: 'stop',
      }),
  },
];

/** COUNT-BUTTON-2: a button of the company's own that starts a Task of the job's
 * page. Read with what binds a stored button, as a company made it before
 * Customize left the Task out. */
const ownButton = (label: string, task: string, scan = false): Step => ({
  name: `The company’s own button “${label}”`,
  draft: (authored) => {
    const def = normalizeApplicationPackage(
      authored,
    ) as unknown as LayoutDefinition;
    const options = popupOptions(
      def,
      def.surfaces.find((s) => s.surfaceId === `${N}surface.${JOB}_detail`)!,
    );
    const option = options.find((o) => o.task && o.label === task);
    if (!option) throw new Error(`the page of the job has no Task “${task}”`);
    return popupCommand(options, {
      option: popupOptionId(option),
      label,
      inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
      ...(scan && { scan: { on: 'record', at: ['link'] } }),
    });
  },
});
export const COUNT_TASK = 'Change how many Jig by kind';
export const OWN = {
  cancel: 'We do not need it',
  later: 'Keep a spare',
  count: 'How many jigs now',
} as const;
/** One on a Task that works, one on a Task that came to the page later, and one
 * on the Task that refuses every answer. */
export const OWN_BUTTON_STEPS: readonly Step[] = [
  ...LINED_JOB_STEPS,
  {
    name: 'A job books a spare jig too',
    draft: (authored) =>
      draftBookingSlot(
        bookableResourceTargets(authored as never),
        bookingOwnerTargets(authored as never),
        {
          kind: 'declareBookingSlot',
          bookingSlot: {
            action: 'declare',
            ownerEntityId: entity(JOB),
            resourceEntityId: entity(JIG),
            role: 'spare',
            roleLabel: 'Spare',
            fulfilment: 'tracked',
            maxBackdateDays: 1,
          },
        },
      ),
  },
  ownButton(OWN.cancel, 'Cancel Jig by kind'),
  ownButton(OWN.later, 'Hold Spare'),
  ownButton(OWN.count, COUNT_TASK, true),
];
