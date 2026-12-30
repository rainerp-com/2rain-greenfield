/**
 * STEPS-1, review round 1: one installed release with the lists of steps the
 * review found at the edges. Every piece goes through the Customize members;
 * the words are of the tests only.
 *   Trip        End      1. Return the unit on the Visit, 2. Close the Visit,
 *                        3. clock out of the Job
 *   Trip        Leave    clock in on the Job
 *   Work order  Finish   1. Start the Job, if it can, 2. bill the lines
 *   Work order  Close    1. Make order docket, 2. Make job docket on the Job
 *   Request     Forward  1. Raise purchase, 2. Raise sale (two number
 *               Reverse  1. Raise sale, 2. Raise purchase   sequences)
 *   Round       Complete 1. Start the First job, 2. Start the Second job
 *   Swap        Complete 1. Start the First job, 2. Pause the Second job
 *   Load        Post     1. Start the Job, if it can, 2. make a Docket; Post
 *                        counts its lines against the Plan's
 *   Errand      Complete 1. Finish the Call, 2. make a Docket from its Tour,
 *                        which stores the hours of its finished Calls
 *   Handoff     Complete 1. Approve the Order, 2. bill the Order's lines
 */
import assert from 'node:assert/strict';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  draftTimeEntries,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { visitId } from './booking-rule-fixture.js';
import {
  DOCGEN_BILL,
  billWorkOrder,
  docgenBillTypes,
} from './docgen-fixture.js';
import {
  linkedStepBase,
  linkedStepChain,
  returnOp,
} from './linked-step-fixture.js';

type Row = Record<string, unknown>;
const id = (kind: string, local: string) =>
  `northstar.app:${kind}.custom_${local}`;
export const edge = {
  entity: (local: string) => id('entity', local),
  op: (local: string) => id('operation', local),
  rel: (local: string) => id('relation', local),
  field: (local: string) => id('field', local),
};
const { entity, op, rel, field } = edge;
export const JOB = entity('job');
export const jobMessage = 'Name a crew before the job starts.';
export const ORDER = DOCGEN_BILL.order;

const type = (label: string, ...more: Row[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text' }, ...more],
});
const link = (from: string, label: string, target: string, more: Row = {}) => ({
  kind: 'addLink',
  entity: from,
  label,
  target,
  ...more,
});
const open = (host: string) => ({
  kind: 'declareLifecycle',
  entity: host,
  initial: 'Open',
  states: [{ label: 'Open' }, { label: 'Completed', role: 'success' }],
  transitions: [{ from: 'Open', to: 'Completed', label: 'Complete' }],
});
export const step = (
  host: string,
  action: string,
  operation: string,
  through?: string,
  whenRefused?: 'goOn',
) =>
  ({
    kind: 'addLinkedStep',
    entity: host,
    action,
    operation,
    ...(through ? { link: through } : {}),
    ...(whenRefused ? { whenRefused } : {}),
  }) as unknown as CustomizationPatch;

const docket = (
  label: string,
  source: string,
  name: string,
  backLink: string,
): Row => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label,
  source,
  target: {
    kind: 'create',
    entity: entity('docket'),
    backLink,
    header: [{ from: field(name), to: field('docket_name') }],
    repeat: 'eachPress',
  },
});
/** Only the frozen design has numbered orders of the application's own. */
const raisesOrders = (design: Row) =>
  (design.entities as Row[]).some(
    ({ entityId }) => entityId === 'northstar.app:entity.purchase_order',
  );
/** One of those, from a Request. */
const raise = (label: string, order: string, party: string): Row => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label,
  source: entity('request'),
  target: {
    kind: 'create',
    entity: `northstar.app:entity.${order}`,
    header: [
      {
        from: field(`request_${party}`),
        to: `northstar.app:field.${order}_${party}_party_id`,
      },
      {
        from: field('request_currency'),
        to: `northstar.app:field.${order}_currency`,
      },
    ],
    repeat: 'once',
  },
});
/** The operation a drafted button got, by its label. */
export function buttonOf(authored: Row, label: string): string {
  const found = (authored.operations as Row[]).find(
    (operation) => operation.label === label,
  );
  assert.ok(found, `there is no button ${label}`);
  return String(found.operationId);
}

/** Everything but the steps. */
export function edgesBefore(base: Row): Row {
  const apply = (from: Row, patches: readonly unknown[]): Row => {
    const result = applyCustomizationPatches(
      from,
      patches as readonly CustomizationPatch[],
    );
    assert.equal(
      result.status,
      'applied',
      JSON.stringify(result).slice(0, 900),
    );
    return (result as { authored: Row }).authored;
  };
  const bill = billWorkOrder();
  const target = bill.target as Row;
  const { role, taxCode, ...billed } = target.lines as Row;
  void role;
  void taxCode;
  const types = apply(base, [
    ...linkedStepChain(base).before,
    {
      kind: 'declareLifecycle',
      entity: visitId,
      initial: 'Reserved',
      states: [{ label: 'Reserved' }, { label: 'Closed', role: 'success' }],
      transitions: [
        { from: 'Reserved', to: 'Closed', label: 'Close', cancels: true },
      ],
    },
    type('Job', { label: 'Crew', type: 'text' }),
    {
      kind: 'declareLifecycle',
      entity: JOB,
      initial: 'Waiting',
      states: [{ label: 'Waiting' }, { label: 'Started' }],
      transitions: [
        { from: 'Waiting', to: 'Started', label: 'Start' },
        { from: 'Started', to: 'Waiting', label: 'Pause' },
      ],
    },
    {
      kind: 'addValidation',
      rule: {
        kind: 'validationRule',
        schemaVersion: 'v6',
        ruleId: 'northstar.app:rule.custom_job_start_crew',
        targetId: JOB,
        boundOperationIds: [op('job_action_start')],
        trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
        absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
        effect: 'refuse',
        existingRecords: 'grandfather',
        message: jobMessage,
        fieldAnchors: [field('job_crew')],
        predicate: {
          schemaVersion: 'v6',
          kind: 'required',
          operand: {
            schemaVersion: 'v6',
            kind: 'field',
            fieldId: field('job_crew'),
            select: 'value',
          },
        },
      },
    },
    type('Docket'),
    type('Follow up'),
    // An order may also be approved, which does no step of its own.
    ...docgenBillTypes().patches.map((patch) =>
      patch.kind === 'declareLifecycle' && patch.entity === ORDER
        ? {
            ...patch,
            transitions: [
              ...((patch as { transitions?: readonly Row[] }).transitions ??
                []),
              { from: 'Open', to: 'Done', label: 'Approve' },
            ],
          }
        : patch,
    ),
    type(
      'Tour',
      { label: 'Note', type: 'text' },
      { label: 'Hours done', type: 'decimal', scale: 2 },
    ),
    {
      kind: 'addLineTable',
      entity: entity('tour'),
      label: 'Calls',
      fields: [
        { label: 'Address', type: 'text' },
        { label: 'Hours', type: 'decimal', scale: 2, required: true },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: entity('tour_lines'),
      initial: 'Planned',
      states: [{ label: 'Planned' }, { label: 'Done' }],
      transitions: [{ from: 'Planned', to: 'Done', label: 'Finish' }],
    },
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity('tour'),
      value: {
        kind: 'total',
        label: 'Hours of calls done',
        relationId: rel('tour_lines_parent'),
        operator: 'sum',
        aggregandFieldId: field('tour_lines_hours'),
        stages: ['Done'],
      },
    },
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity('tour'),
      value: {
        kind: 'derived',
        fieldId: field('tour_hours_done'),
        expression: { kind: 'value', label: 'Hours of calls done' },
      },
    },
    type('Errand'),
    link(entity('errand'), 'Call', entity('tour_lines')),
    link(entity('errand'), 'Tour', entity('tour')),
    open(entity('errand')),
    type('Handoff'),
    link(entity('handoff'), 'Order', ORDER),
    open(entity('handoff')),
    link(ORDER, 'Job', JOB),
    type('Trip'),
    link(entity('trip'), 'Visit', visitId),
    link(entity('trip'), 'Job', JOB),
    {
      kind: 'declareLifecycle',
      entity: entity('trip'),
      initial: 'Planned',
      states: [
        { label: 'Planned' },
        { label: 'Away' },
        { label: 'Ended', role: 'success' },
      ],
      transitions: [
        { from: 'Planned', to: 'Away', label: 'Leave' },
        { from: 'Away', to: 'Ended', label: 'End' },
      ],
    },
    ...['Round', 'Swap'].flatMap((label) => {
      const host = entity(label.toLowerCase());
      return [
        type(label),
        link(host, 'First job', JOB),
        link(host, 'Second job', JOB),
        open(host),
      ];
    }),
    ...['Plan', 'Load'].flatMap((label) => [
      type(label),
      {
        kind: 'addLineTable',
        entity: entity(label.toLowerCase()),
        label: 'Lines',
        fields: [
          { label: 'Pieces', type: 'decimal', scale: 2, required: true },
          { label: 'Unit', type: 'text', required: true },
        ],
      },
    ]),
    link(entity('load_lines'), 'Ordered', entity('plan_lines'), {
      required: true,
    }),
    link(entity('load'), 'Job', JOB),
    link(entity('docket'), 'Order', ORDER),
    link(entity('docket'), 'Load', entity('load')),
    link(entity('docket'), 'Job', JOB),
    link(entity('docket'), 'Tour', entity('tour')),
    type(
      'Request',
      { label: 'Supplier', type: 'text', required: true },
      { label: 'Customer', type: 'text', required: true },
      { label: 'Currency', type: 'text', required: true },
    ),
    {
      kind: 'declareLifecycle',
      entity: entity('request'),
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Onward' }, { label: 'Back' }],
      transitions: [
        { from: 'Open', to: 'Onward', label: 'Forward' },
        { from: 'Open', to: 'Back', label: 'Reverse' },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: entity('load'),
      initial: 'Draft',
      states: [{ label: 'Draft' }, { label: 'Counted' }],
      transitions: [
        { label: 'Post', from: 'Draft', to: 'Counted' },
        { label: 'Reopen', from: 'Counted', to: 'Draft' },
      ],
      progress: {
        sourceLink: rel('load_lines_ordered'),
        quantity: field('load_lines_pieces'),
        unit: field('load_lines_unit'),
        apply: 'Post',
        undo: 'Reopen',
        cap: {
          kind: 'stored',
          quantity: field('plan_lines_pieces'),
          unit: field('plan_lines_unit'),
        },
      },
    },
  ]);
  const timed = apply(
    types,
    draftTimeEntries(types as never, { entityId: JOB }) as unknown as Row[],
  );
  return apply(timed, [
    { ...bill, target: { ...target, lines: billed } },
    docket('Make order docket', ORDER, 'work_order_name', rel('docket_order')),
    docket('Make job docket', JOB, 'job_name', rel('docket_job')),
    docket('Make tour docket', entity('tour'), 'tour_name', rel('docket_tour')),
    ...(raisesOrders(base)
      ? [
          raise('Raise purchase', 'purchase_order', 'supplier'),
          raise('Raise sale', 'sales_order', 'customer'),
        ]
      : []),
    docket('Make load docket', entity('load'), 'load_name', rel('docket_load')),
  ]);
}

export function edgeSteps(before: Row): CustomizationPatch[] {
  const clock = (verb: 'clockIn' | 'clockOut') =>
    String(
      (before.operations as Row[]).find(
        (operation) =>
          (operation.timeClock as Row | undefined)?.operation === verb,
      )!.operationId,
    );
  const start = op('job_action_start');
  const [trip, round, swap, load] = ['trip', 'round', 'swap', 'load'].map(
    entity,
  ) as [string, string, string, string];
  return [
    step(trip, 'Leave', clock('clockIn'), rel('trip_job')),
    step(trip, 'End', returnOp, rel('trip_visit')),
    step(trip, 'End', op('visit_action_close'), rel('trip_visit')),
    step(trip, 'End', clock('clockOut'), rel('trip_job')),
    step(ORDER, 'Finish', start, rel('work_order_job'), 'goOn'),
    step(ORDER, 'Finish', DOCGEN_BILL.operation),
    step(ORDER, 'Close', buttonOf(before, 'Make order docket')),
    step(
      ORDER,
      'Close',
      buttonOf(before, 'Make job docket'),
      rel('work_order_job'),
    ),
    ...(raisesOrders(before) ? ['Forward', 'Reverse'] : []).flatMap(
      (action) => {
        const both = ['Raise purchase', 'Raise sale'].map((label) =>
          step(entity('request'), action, buttonOf(before, label)),
        );
        return action === 'Forward' ? both : both.reverse();
      },
    ),
    step(round, 'Complete', start, rel('round_first_job')),
    step(round, 'Complete', start, rel('round_second_job')),
    step(swap, 'Complete', start, rel('swap_first_job')),
    step(swap, 'Complete', op('job_action_pause'), rel('swap_second_job')),
    step(load, 'Post', start, rel('load_job'), 'goOn'),
    step(load, 'Post', buttonOf(before, 'Make load docket')),
    step(
      entity('errand'),
      'Complete',
      op('tour_lines_action_finish'),
      rel('errand_call'),
    ),
    step(
      entity('errand'),
      'Complete',
      buttonOf(before, 'Make tour docket'),
      rel('errand_tour'),
    ),
    step(
      entity('handoff'),
      'Complete',
      op('work_order_action_approve'),
      rel('handoff_order'),
    ),
    step(
      entity('handoff'),
      'Complete',
      DOCGEN_BILL.operation,
      rel('handoff_order'),
    ),
  ];
}

let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
/** The compiled release (cached per process). */
export function stepEdgesRelease() {
  if (fixture) return fixture;
  const base = linkedStepBase();
  const before = edgesBefore(base);
  const result = applyCustomizationPatches(before, edgeSteps(before));
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
  const authored = (result as { authored: Row }).authored;
  authored.package = base.package;
  return (fixture = nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  ));
}
