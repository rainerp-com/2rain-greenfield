/**
 * START-UNDO-1 test fixture (test cases only, no business word in code): three
 * trades on one part.
 *   Workshop: a Quote with Phases (2,400.00, 1,500.00, 700.00); "Start jobs"
 *             makes a Job for each, "Start job" on a Phase one with its tasks.
 *   Hire:     "Start hire" moves the Hire and makes a Delivery and a Pickup; a
 *             Delivery has a Check that follows it.
 *   Repair:   an Intake makes a Fix for each of its Faults (its lines).
 */
import {
  applyFollows,
  followsRelease,
  id,
  type Json,
} from './record-follows-fixture.js';
import { draftTimeEntries } from '../../packages/customization/src/index.js';

const entity = (local: string) => id('entity', local);
export const op = (local: string) => id('operation', local);
export const UNDO = {
  jobs: op('quote_undo_quote_job_generate_generate'),
  job: op('phase_undo_phase_job_generate_generate'),
  hire: op('hire_undo_hire_action_start_hire_generate'),
  delivery: op('hire_undo_hire_delivery_generate_generate'),
  check: op('delivery_undo_delivery_check_generate_generate'),
  fixes: op('intake_undo_intake_fix_generate_generate'),
} as const;

export const type = (label: string, fields: readonly Json[] = []): Json => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const link = (from: string, label: string, to: string): Json => ({
  kind: 'addLink',
  entity: entity(from),
  label,
  target: entity(to),
  required: false,
});
const life = (
  of: string,
  states: readonly Json[],
  moves: readonly (readonly [string, string, string, true?])[],
): Json => ({
  kind: 'declareLifecycle',
  entity: entity(of),
  initial: states[0]!.label,
  states,
  transitions: moves.map(([label, from, to, cancels]) => ({
    label,
    from,
    to,
    ...(cancels && { cancels }),
  })),
});
/** New, under way, done; cancelled from either of the first two. */
const work = (of: string): Json =>
  life(
    of,
    [
      { label: 'New' },
      { label: 'Under way', role: 'inProgress' },
      { label: 'Done', role: 'success' },
      { label: 'Cancelled', role: 'blocked' },
    ],
    [
      ['Start', 'New', 'Under way'],
      ['Finish', 'Under way', 'Done'],
      ['Cancel', 'New', 'Cancelled', true],
      ['Stop', 'Under way', 'Cancelled', true],
    ],
  );
export const button = (
  label: string,
  from: string,
  to: string,
  more: Json = {},
  named = from,
): Json => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label,
  source: entity(from),
  target: {
    kind: 'create',
    entity: entity(to),
    backLink: id('relation', `${to}_${named}`),
    header: [
      { from: id('field', `${named}_name`), to: id('field', `${to}_name`) },
    ],
    repeat: 'once',
    ...more,
  },
});
export const undo = (
  source: string,
  press: string,
  back?: string,
  label = 'Undo this start',
): Json => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label,
  source: entity(source),
  target: {
    kind: 'takeBack',
    press: op(press),
    ...(back && { back: op(back) }),
  },
});
const step = (action: string, press: string): Json => ({
  kind: 'addLinkedStep',
  entity: entity('hire'),
  action,
  operation: op(press),
});

/** Everything but the undo buttons. */
export const starts = (): Json[] => {
  const types: Json[] = [
    type('Quote'),
    life(
      'quote',
      [{ label: 'Draft' }, { label: 'Agreed' }],
      [
        ['Agree', 'Draft', 'Agreed'],
        ['Back to draft', 'Agreed', 'Draft'],
      ],
    ),
    type('Phase', [{ label: 'Price', type: 'decimal', scale: 2 }]),
    link('phase', 'Quote', 'quote'),
    life(
      'phase',
      [{ label: 'New' }, { label: 'Ready' }],
      [['Ready', 'New', 'Ready']],
    ),
    {
      kind: 'addLineTable',
      entity: entity('phase'),
      label: 'Tasks',
      fields: [{ label: 'Task', type: 'text', required: true }],
    },
    type('Job', [{ label: 'Note', type: 'text' }]),
    link('job', 'Phase', 'phase'),
    {
      kind: 'addLineTable',
      entity: entity('job'),
      label: 'Tasks',
      fields: [{ label: 'Task', type: 'text', required: true }],
    },
    work('job'),
    type('Purchase'),
    link('purchase', 'Job', 'job'),
    type('Hire'),
    life(
      'hire',
      [{ label: 'Quote' }, { label: 'On hire' }, { label: 'Over' }],
      [
        ['Start hire', 'Quote', 'On hire'],
        ['Back to quote', 'On hire', 'Quote'],
        ['End', 'On hire', 'Over'],
      ],
    ),
    type('Delivery'),
    link('delivery', 'Hire', 'hire'),
    work('delivery'),
    type('Pickup'),
    link('pickup', 'Hire', 'hire'),
    work('pickup'),
    type('Check'),
    link('check', 'Delivery', 'delivery'),
    work('check'),
    type('Intake'),
    {
      kind: 'addLineTable',
      entity: entity('intake'),
      label: 'Faults',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    type('Fix'),
    link('fix', 'Intake', 'intake'),
    work('fix'),
    button('Start jobs', 'quote', 'job', {
      backLink: id('relation', 'job_phase'),
      header: [
        { from: id('field', 'phase_name'), to: id('field', 'job_name') },
      ],
      perLinked: {
        link: id('relation', 'phase_quote'),
        states: [id('state', 'phase_new'), id('state', 'phase_ready')],
      },
    }),
    button('Start job', 'phase', 'job', {
      lines: {
        from: id('relation', 'phase_lines_parent'),
        to: id('relation', 'job_lines_parent'),
        map: [
          {
            from: id('field', 'phase_lines_task'),
            to: id('field', 'job_lines_task'),
          },
        ],
      },
    }),
    button('Plan delivery', 'hire', 'delivery'),
    button('Plan pickup', 'hire', 'pickup'),
    button('Plan check', 'delivery', 'check'),
    {
      kind: 'declareFollower',
      entity: entity('delivery'),
      madeBy: op('delivery_check_generate'),
      stages: [id('state', 'delivery_new')],
      callOff: [op('check_action_cancel')],
    },
    step('Start hire', 'hire_delivery_generate'),
    step('Start hire', 'hire_pickup_generate'),
    button('Fix each fault', 'intake', 'fix', {
      perLine: { relation: id('relation', 'intake_lines_parent') },
      header: [
        { from: id('field', 'intake_lines_name'), to: id('field', 'fix_name') },
      ],
    }),
  ];
  const drawn = applyFollows(types);
  if (drawn.status !== 'applied') throw new Error(JSON.stringify(drawn));
  return [
    ...types,
    ...(draftTimeEntries(drawn.authored as never, {
      entityId: entity('job'),
    }) as unknown as Json[]),
  ];
};
export const undos = (): Json[] => [
  undo('quote', 'quote_job_generate'),
  undo('phase', 'phase_job_generate'),
  undo('hire', 'hire_action_start_hire', 'hire_action_back_to_quote'),
  undo('intake', 'intake_fix_generate'),
  // Buttons that also run as a step of "Start hire", and as what follows a
  // delivery.
  undo('hire', 'hire_delivery_generate', undefined, 'Undo delivery'),
  undo('delivery', 'delivery_check_generate', undefined, 'Undo check'),
];
export const startUndoRelease = (more: readonly Json[] = []) =>
  followsRelease([...starts(), ...undos(), ...more]);
