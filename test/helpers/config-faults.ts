/**
 * SETUP-CHECK-1: one thing wrong in a copy of the made-up company. Each
 * says which question the check has to answer with "does not hold" (or, for
 * what its code decides, "not known"), of which kind of block, about what.
 */
import type { Person } from '../../packages/canonical-model/src/config-contract.js';
import type { Row } from './company-rule-fixture.js';
import {
  button,
  check,
  code,
  compare,
  designOf,
  entity,
  field,
  id,
  link,
  MADE_UP,
  operation,
  own,
  permission,
  relation,
  role,
  stages,
  type,
  waits,
  whole,
  wickPrice,
} from './config-made-up.js';

export interface Fault {
  readonly name: string;
  readonly expect: {
    readonly question: string;
    readonly block: string;
    readonly subject: string;
    readonly answer?: 'notKnown';
    /** It never gets as far as the check. */
    readonly compiler?: RegExp;
    /** Whoever is refused puts it right there and then: told as a hint. */
    readonly hint?: RegExp;
  };
  readonly people?: readonly Person[];
  readonly design: () => Row;
}
const list = (design: Row, key: string) => design[key] as Row[];
const from = (name: string, ...more: readonly unknown[]) =>
  designOf([
    ...MADE_UP.find((one) => one.name.startsWith(name))!.patches(),
    ...more,
  ]);
const changed = (design: Row, change: (design: Row) => void): Row => {
  const copy = structuredClone(design);
  change(copy);
  return copy;
};
const takeOff = (design: Row, section: string, key: string, value: string) => {
  const row = list(design, section).find((one) => one[key] === value);
  if (!row) throw new Error(`${section} has no ${value}`);
  row.lifecycle = 'retired';
};
/** Leaves a field out of every form of its type. */
const hide = (design: Row, entityId: string, id: string) => {
  const local = entityId.split(':entity.')[1]!;
  const form = list(design, 'surfaces').find((one) =>
    String(one.surfaceId).endsWith(`:surface.${local}_form`),
  )!;
  form.form = {
    kind: 'surfaceForm',
    schemaVersion: 'v6',
    ...(form.form as Row | undefined),
    omit: [id],
  };
};
const move = (design: Row, label: string): Row =>
  list(design, 'stateMachines')
    .flatMap((machine) => machine.transitions as Row[])
    .find((one) => one.label === label)!;
const flow = (
  workflowId: string,
  trigger: Row,
  operations: string[],
  more: Row = {},
) => ({
  schemaVersion: 'v6',
  workflowId,
  trigger,
  bodyDigest: '0'.repeat(64),
  grants: { operations, queries: [], ...more },
});
const created = (recordTypeId: string) => ({
  kind: 'recordCreated',
  triggerVersion: 'v1',
  recordTypeId,
});

export const FAULTS: readonly Fault[] = [
  {
    name: 'a must that no form shows',
    expect: {
      question: 'where',
      block: 'record',
      subject: 'custom_lantern_create',
    },
    design: () =>
      changed(from('a must'), (d) =>
        hide(d, entity('lantern'), field('lantern_height')),
      ),
  },
  {
    name: 'a link that is a must, to a type nobody can make',
    expect: {
      question: 'who',
      block: 'record',
      subject: 'custom_harbour_create',
    },
    design: () =>
      changed(from('a must'), (d) =>
        takeOff(d, 'permissions', 'permissionId', permission('harbour_create')),
      ),
  },
  {
    name: 'a move waits for a stage whose action was taken off',
    expect: {
      question: 'when',
      block: 'condition linkedIn',
      subject: 'voyage_action_sail',
    },
    design: () =>
      changed(from('a move that waits'), (d) =>
        takeOff(
          d,
          'operations',
          'operationId',
          operation('permit_action_give'),
        ),
      ),
  },
  {
    name: 'a move waits for a stage that is not there',
    expect: {
      question: 'what',
      block: 'condition linkedIn',
      subject: 'voyage_action_sail',
    },
    design: () =>
      changed(from('a move that waits'), (d) => {
        ((move(d, 'Sail').conditions as Row[])[0]!.stateIds as string[])[0] =
          id('state.custom_permit_stamped');
      }),
  },
  {
    name: 'two records wait for each other',
    // Customize and the compiler refuse it by themselves.
    expect: {
      compiler: /waits until the linked Voyage is Under way/u,
      ...{ question: '', block: '', subject: '' },
    },
    design: () =>
      changed(
        from('a move that waits', link('permit', 'Voyage', 'voyage')),
        (d) => {
          move(d, 'Give').conditions = [
            {
              kind: 'linkedIn',
              relationId: relation('permit_voyage'),
              stateIds: [id('state.custom_voyage_under_way')],
              otherwise: 'refuse',
            },
          ];
          list(d, 'relations').find(
            (r) => r.relationId === relation('voyage_permit'),
          )!.required = false;
        },
      ),
  },
  {
    name: 'two types that each have to be there first',
    expect: { question: 'order', block: 'record', subject: '_create' },
    design: () =>
      changed(
        from('a must', link('harbour', 'First lantern', 'lantern')),
        (d) => {
          list(d, 'relations').find(
            (r) => r.relationId === relation('harbour_first_lantern'),
          )!.required = true;
        },
      ),
  },
  {
    name: 'a good answer that nobody can choose any more',
    expect: {
      question: 'what',
      block: 'condition linesIn',
      subject: 'inspection_action_finish',
    },
    design: () =>
      changed(from('lines'), (d) => {
        const type = list(d, 'fields').find(
          (f) => f.fieldId === field('inspection_lines_state'),
        )!.fieldType as { options: Row[] };
        type.options = type.options.slice(1);
      }),
  },
  {
    name: 'an answer on the lines that no form of theirs shows',
    expect: {
      question: 'where',
      block: 'condition linesIn',
      subject: 'inspection_action_finish',
    },
    design: () =>
      changed(from('lines'), (d) =>
        hide(d, entity('inspection_lines'), field('inspection_lines_state')),
      ),
  },
  {
    name: 'a line is asked for while lines are still closed',
    expect: {
      question: 'order',
      block: 'condition hasLine',
      subject: 'ledger_page_action_hand_in',
    },
    design: () =>
      changed(from('a stage that locks'), (d) => {
        const update = list(d, 'operations').find(
          (op) => op.operationId === operation('ledger_page_update'),
        )!;
        ((update.precondition as Row).value as { value: string }).value = id(
          'state.custom_ledger_page_kept',
        );
      }),
  },
  {
    name: 'the named approver has no right to approve',
    expect: {
      question: 'who',
      block: 'approval',
      subject: 'oil_order_action_send',
    },
    design: () =>
      from('a yes', role('clerk', 'Clerk', ['oil_order_read']), {
        kind: 'requireApproval',
        entity: entity('oil_order'),
        action: 'Send',
        approver: { kind: 'role', roleKey: 'clerk' },
      }),
  },
  {
    name: 'a company of one person, and an approval by another',
    expect: {
      question: 'who',
      block: 'approval',
      subject: 'oil_order_action_send',
    },
    people: [{ name: 'the owner', seat: 'owner', roles: [] }],
    design: () => from('a yes'),
  },
  {
    name: 'the right to approve was taken off',
    expect: {
      question: 'who',
      block: 'approval',
      subject: 'oil_order_action_send',
    },
    design: () =>
      changed(from('a yes'), (d) =>
        takeOff(
          d,
          'permissions',
          'permissionId',
          permission('oil_order_approve_send'),
        ),
      ),
  },
  {
    name: 'an action also does something that was taken off',
    expect: { question: 'what', block: 'stage', subject: 'trip_action_leave' },
    design: () =>
      changed(from('an action'), (d) =>
        takeOff(
          d,
          'operations',
          'operationId',
          operation('boat_action_cast_off'),
        ),
      ),
  },
  {
    name: 'a step begins where the other record never stands',
    expect: {
      question: 'when',
      block: 'stage',
      subject: 'trip_action_leave',
    },
    design: () =>
      changed(
        designOf([
          type('Boat'),
          stages(
            'boat',
            ['Moored', 'At sea', 'Cast off'],
            ['At sea', 'Hauled out', 'Haul out'],
          ),
          type('Trip'),
          link('trip', 'Boat', 'boat', true),
          stages('trip', ['Planned', 'Out', 'Leave']),
          {
            kind: 'addLinkedStep',
            entity: entity('trip'),
            action: 'Leave',
            link: relation('trip_boat'),
            operation: operation('boat_action_haul_out'),
          },
        ]),
        (d) =>
          takeOff(
            d,
            'operations',
            'operationId',
            operation('boat_action_cast_off'),
          ),
      ),
  },
  {
    name: 'a step over a link that may stay empty',
    expect: {
      question: 'marked',
      block: 'step over a link',
      subject: 'trip_action_leave',
    },
    design: () =>
      changed(from('an action'), (d) => {
        list(d, 'relations').find(
          (r) => r.relationId === relation('trip_boat'),
        )!.required = false;
      }),
  },
  {
    name: 'a button copies what nobody can fill in',
    expect: {
      question: 'where',
      block: 'button',
      subject: 'sighting_report_generate',
    },
    design: () =>
      changed(from('a button'), (d) => {
        list(d, 'fields').find(
          (f) => f.fieldId === field('sighting_seen_on'),
        )!.presence = 'optional';
        hide(d, entity('sighting'), field('sighting_seen_on'));
      }),
  },
  {
    name: 'a button needs what its form does not ask for',
    expect: {
      hint: /“Seen on” may stay empty; whoever/u,
      question: 'marked',
      block: 'button',
      subject: 'sighting_report_generate',
    },
    design: () =>
      changed(from('a button'), (d) => {
        list(d, 'fields').find(
          (f) => f.fieldId === field('sighting_seen_on'),
        )!.presence = 'optional';
      }),
  },
  {
    name: 'an end waits for records that never get there',
    expect: {
      question: 'when',
      block: 'condition linkedHereIn',
      subject: 'season_action_close',
    },
    design: () =>
      changed(from('an end'), (d) =>
        takeOff(
          d,
          'operations',
          'operationId',
          operation('watch_action_stand_down'),
        ),
      ),
  },
  {
    name: 'two checks that can never both pass',
    expect: { question: 'what', block: 'rule', subject: 'barrel_create' },
    design: () =>
      from(
        'two checks',
        check(
          'barrel',
          'other',
          compare(own('barrel_litres'), 'greaterThan', whole(11)),
        ),
      ),
  },
  {
    name: 'one check that never passes',
    expect: { question: 'what', block: 'rule', subject: 'barrel_create' },
    design: () =>
      from(
        'two checks',
        check('barrel', 'never', {
          schemaVersion: 'v6',
          kind: 'all',
          terms: [
            compare(own('barrel_litres'), 'greaterThan', whole(50)),
            compare(own('barrel_litres'), 'lessThan', whole(51)),
          ],
        }),
      ),
  },
  {
    name: 'own code reads a field that may stay empty',
    expect: {
      hint: /“Hours” may stay empty; whoever/u,
      question: 'marked',
      block: 'own code',
      subject: 'wick_create',
    },
    design: () =>
      designOf([
        type('Wick', [
          { label: 'Hours', type: 'number' },
          { label: 'Length', type: 'number' },
        ]),
        code(wickPrice()),
      ]),
  },
  {
    name: 'own code reads a field that was taken off',
    expect: { question: 'what', block: 'own code', subject: 'wick_update' },
    design: () =>
      changed(from('a calculation'), (d) =>
        takeOff(d, 'fields', 'fieldId', field('wick_hours')),
      ),
  },
  {
    name: 'a stage nobody can ever reach',
    expect: {
      question: 'whole',
      block: 'stage',
      subject: 'state.custom_oil_order_here',
    },
    design: () =>
      changed(from('a yes'), (d) =>
        takeOff(
          d,
          'operations',
          'operationId',
          operation('oil_order_action_arrive'),
        ),
      ),
  },
  {
    name: 'an action whose right was taken off',
    expect: {
      question: 'who',
      block: 'stage',
      subject: 'voyage_action_come_home',
    },
    design: () =>
      changed(from('a move that waits'), (d) =>
        takeOff(
          d,
          'permissions',
          'permissionId',
          permission('voyage_action_come_home'),
        ),
      ),
  },
  {
    name: 'an action taken from everybody who had it',
    expect: { question: 'who', block: 'stage', subject: 'permit_action_give' },
    people: [{ name: 'Ada', roles: [{ roleKey: 'admin', companies: 'all' }] }],
    design: () =>
      changed(from('a move that waits'), (d) => {
        d.operationRoleNarrowings = [
          { operationId: operation('permit_action_give'), roleKey: 'admin' },
        ];
      }),
  },
  {
    name: 'two workflows start each other',
    expect: {
      question: 'whole',
      block: 'workflow',
      subject: 'after-harbour',
      answer: 'notKnown',
    },
    design: () =>
      changed(from('a must'), (d) => {
        d.workflows = [
          flow('after-harbour', created(entity('harbour')), [
            operation('lantern_create'),
          ]),
          flow('after-lantern', created(entity('lantern')), [
            operation('harbour_create'),
          ]),
        ];
      }),
  },
  {
    name: 'a workflow waits for the answer to an act that nobody can do',
    expect: { question: 'who', block: 'workflow', subject: 'ask-to-give' },
    design: () =>
      changed(from('a move that waits'), (d) => {
        d.workflows = [
          flow('ask-to-give', created(entity('permit')), [], {
            proposes: [operation('permit_action_give')],
          }),
        ];
        takeOff(
          d,
          'permissions',
          'permissionId',
          permission('permit_action_give'),
        );
      }),
  },
  {
    name: 'a workflow makes a record of a type that was taken off',
    expect: { question: 'what', block: 'workflow', subject: 'after-harbour' },
    design: () =>
      changed(from('a must'), (d) => {
        d.workflows = [
          flow('after-harbour', created(entity('harbour')), [
            operation('lantern_create'),
          ]),
        ];
        takeOff(d, 'operations', 'operationId', operation('lantern_create'));
      }),
  },
  {
    name: 'a paper is sent to a customer who may be missing',
    expect: { question: 'marked', block: 'sent paper', subject: 'send' },
    design: () =>
      changed(
        from('a yes', type('Buyer'), link('oil_order', 'Buyer', 'buyer')),
        (d) => {
          d.documentEmails = [
            {
              entityId: entity('oil_order'),
              templateId: id('template.custom_oil_order'),
              customerRelationId: relation('oil_order_buyer'),
              final: {
                operationId: operation('oil_order_action_send'),
                stateIds: [id('state.custom_oil_order_sent')],
              },
              subject: 'Oil',
              words: 'Here it is.',
            },
          ];
        },
      ),
  },
  {
    name: 'a list is read by a query that was taken off',
    expect: {
      question: 'what',
      block: 'surfaces',
      subject: 'custom_boat_list',
    },
    design: () =>
      changed(from('an action'), (d) =>
        takeOff(d, 'queries', 'queryId', id('query.custom_boat_list')),
      ),
  },
  {
    name: 'a reason that a button leaves out and nobody can add later',
    expect: {
      question: 'marked',
      block: 'condition textGiven',
      subject: 'report_action_file',
    },
    design: () =>
      changed(
        designOf([
          type('Sighting', [
            { label: 'Seen on', type: 'date', required: true },
          ]),
          type('Report', [
            { label: 'About', type: 'date', required: true },
            { label: 'Reason', type: 'text' },
          ]),
          link('report', 'Sighting', 'sighting'),
          stages('report', ['Written', 'Filed', 'File']),
          button('sighting', 'Write a report', 'report', 'sighting', [
            ['name', 'name'],
            ['seen_on', 'about'],
          ]),
          waits('report', 'File', {
            kind: 'textGiven',
            field: field('report_reason'),
          }),
        ]),
        (d) => {
          d.createOnlyFields = [
            ...((d.createOnlyFields as Row[] | undefined) ?? []),
            {
              schemaVersion: 'v6',
              fieldId: field('report_reason'),
              entityId: entity('report'),
            },
          ];
        },
      ),
  },
];
