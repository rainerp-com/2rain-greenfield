/**
 * BLOCKS-PROOF-1 (f): a company that looks after lifts. A lift is due again so
 * many days after its last visit; a workflow of the company's own, started by
 * the clock, opens the visit. Test cases only (rule 17); no database.
 */
import { randomUUID } from 'node:crypto';

import {
  DUE,
  DUE_SOURCE,
  DUE_STATUS_OPTIONS,
} from '../../packages/canonical-model/src/due-again-source.js';
import { COMPANY } from './workflow-clock-designs.js';
import {
  entity,
  field,
  operation,
  query,
  relation,
  state,
  type FlowMade,
} from './workflow-flow-world.js';

const J = JSON.stringify;
const type = (label: string, fields: readonly object[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
export const MORNING_DESIGN: readonly unknown[] = [
  type('Lift', [
    { label: 'Every days', type: 'number' },
    { label: 'Last visit', type: 'date' },
  ]),
  type('Visit', [
    { label: 'Opened on', type: 'date' },
    { label: 'Done on', type: 'date' },
  ]),
  {
    kind: 'addLink',
    entity: entity('visit'),
    label: 'Lift',
    target: entity('lift'),
    required: false,
  },
  {
    kind: 'declareLifecycle',
    entity: entity('visit'),
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Done', role: 'success' }],
    transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
  },
  {
    kind: 'declareDue',
    entity: entity('lift'),
    followUp: relation('visit_lift'),
    label: 'Service',
    everyField: field('lift_every_days'),
    unit: 'day',
    soonDays: '0',
    doneStates: [state('visit_done')],
    doneDay: field('visit_done_on'),
    startDay: field('lift_last_visit'),
  },
  {
    kind: 'saveListView',
    surface: 'northstar.app:surface.custom_lift_list',
    label: 'Every lift',
    columns: ['northstar.app:list_column.custom_lift_list_name'],
    sort: [],
    filters: [],
  },
];

const OPEN = operation('visit_create');
const LIFTS = {
  recordTypeId: entity('lift'),
  viewId: 'northstar.app:list_view.custom_custom_lift_list_every_lift',
  again: 'eachTime',
} as const;
/** Each morning, of each lift: a visit where it is due and none is open.
 * `each` absent: one run a morning for all of them, which is refused. */
export function opensVisits(each: typeof LIFTS | null = LIFTS): FlowMade {
  const [eventId, lift] = [randomUUID(), randomUUID()];
  const day = '2027-01-04';
  const row = (id: string, status: string, open: string | null) => ({
    recordId: id,
    values: {
      [DUE.record]: `${entity('lift')} ${id}`,
      [DUE.title]: 'Mill Lane 2',
      [DUE.status]: status,
      [DUE.openRecord]: open && `${entity('visit')} ${open}`,
    },
  });
  const now = [DUE_STATUS_OPTIONS.overdue, DUE_STATUS_OPTIONS.soon];
  return {
    workflowId: 'opens-visits',
    trigger: {
      kind: 'clock',
      triggerVersion: 'v1',
      ...(each && { each }),
    },
    grants: {
      operations: [OPEN],
      // The list of the view, too: without it the clock starts nothing and says
      // that its person may not see all of the list.
      queries: each ? [query('lift_list')] : [],
      reads: [DUE_SOURCE],
    },
    body: `
      const due = sdk.query(${J(DUE_SOURCE)}, {});
      if (due.outcome !== 'exact') return;
      const one = due.records.find(({ values }) => ${each ? `String(values[${J(DUE.record)}]).split(' ')[1] === event.recordId` : `${J(now)}.includes(String(values[${J(DUE.status)}]))`});
      if (!one || !${J(now)}.includes(String(one.values[${J(DUE.status)}])) || one.values[${J(DUE.openRecord)}]) return;
      sdk.operation(${J(OPEN)}, { recordId: event.eventId, legalEntityId: event.legalEntityId, values: { ${J(field('visit_name'))}: String(one.values[${J(DUE.title)}]), ${J(field('visit_opened_on'))}: event.day }, relations: { ${J(relation('visit_lift'))}: String(one.values[${J(DUE.record)}]).split(' ')[1]! } });
    `,
    fixtures: [
      {
        event: {
          type: 'clock',
          eventId,
          clockId: randomUUID(),
          day,
          dueAt: '2027-01-04T13:00:00.000Z',
          late: 'false',
          recordTypeId: each ? each.recordTypeId : '',
          recordId: each ? lift : '',
          legalEntityId: COMPANY,
        },
        effects: [
          {
            call: { kind: 'query', id: DUE_SOURCE, input: {} },
            result: {
              outcome: 'exact',
              records: [
                row(randomUUID(), DUE_STATUS_OPTIONS.later, null),
                row(lift, DUE_STATUS_OPTIONS.overdue, null),
              ],
            },
          },
          {
            call: {
              kind: 'operation',
              id: OPEN,
              input: {
                recordId: eventId,
                legalEntityId: COMPANY,
                values: {
                  [field('visit_name')]: 'Mill Lane 2',
                  [field('visit_opened_on')]: day,
                },
                relations: { [relation('visit_lift')]: lift },
              },
            },
            result: { outcome: 'succeeded', readBack: null },
          },
        ],
      },
    ],
  };
}
