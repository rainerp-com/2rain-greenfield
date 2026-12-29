/** CODE-FLOW-1: the company's own workflow of the brief's example, as written
 * and with its example. No database is stood up here, so that a unit test may load it. */
import { randomUUID } from 'node:crypto';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import {
  companyOf,
  entity,
  field,
  operation,
  query,
  relation,
  state,
} from './workflow-flow-world.js';

const COMPANY = COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
export const DAY = 86_400_000;
export const NEEDS_SERVICE = operation('zibbet_action_needs_service');
export const RAISE = operation('outing_levy_generate');
export const J = JSON.stringify;
const trigger = {
  kind: 'recordTransitioned',
  triggerVersion: 'v1',
  recordTypeId: entity('outing'),
  toStateId: state('outing_back'),
};
const grants = {
  operations: [],
  queries: [query('outing_get')],
  proposes: [NEEDS_SERVICE, RAISE],
};
export const SAYS = 'It ran more than 250 hours.';
const body = `
  const outing = sdk.query(${J(query('outing_get'))}, { recordId: event.recordId, ${J(companyOf('outing_get'))}: event.legalEntityId, relationTargets: [${J(relation('outing_zibbet'))}] }).records[0];
  if (!outing || Number(outing.values[${J(field('outing_hours_used'))}]) <= 250) return;
  const zibbet = outing.relationLabels?.[${J(relation('outing_zibbet'))}]?.recordId;
  if (!zibbet) return;
  const service = sdk.propose(${J(NEEDS_SERVICE)}, { recordId: zibbet }, ${J(SAYS)});
  const levy = sdk.propose(${J(RAISE)}, { recordId: outing.recordId }, ${J(SAYS)});
  const open = [service, levy];
  while (open.length) {
    const met = sdk.waitFor([{ milliseconds: ${String(3 * DAY)} }, ...open.map((ticket) => ({ ticket }))]);
    if (met.branch === 0) { for (const ticket of open) sdk.withdraw(ticket); return; }
    for (const { ticket, answer } of met.tickets) if (answer !== 'open') open.splice(open.indexOf(ticket), 1);
  }
`;
/** The example the approver reads: both are answered no. */
function example() {
  const [recordId, zibbet] = [randomUUID(), randomUUID()];
  const propose = (act: string, of: string, cursor: number) => ({
    call: { kind: 'propose', act, input: { recordId: of }, says: SAYS },
    result: cursor,
  });
  const wait = (...tickets: [number, string][]) => ({
    call: {
      kind: 'waitFor',
      branches: [
        { milliseconds: 3 * DAY },
        ...tickets.map(([ticket]) => ({ ticket })),
      ],
    },
    result: {
      branch: 1 + tickets.findIndex(([, answer]) => answer !== 'open'),
      tickets: tickets.map(([ticket, answer]) => ({
        ticket,
        answer,
        recordId: null,
      })),
    },
  });
  return {
    event: {
      type: 'recordTransitioned',
      eventId: randomUUID(),
      recordTypeId: entity('outing'),
      recordId,
      fromStateId: state('outing_out'),
      toStateId: state('outing_back'),
      legalEntityId: COMPANY,
    },
    effects: [
      {
        call: {
          kind: 'query',
          id: query('outing_get'),
          input: {
            recordId,
            [companyOf('outing_get')]: COMPANY,
            relationTargets: [relation('outing_zibbet')],
          },
        },
        result: {
          outcome: 'exact',
          records: [
            {
              recordId,
              revision: 2,
              values: { [field('outing_hours_used')]: '260' },
              relationLabels: {
                [relation('outing_zibbet')]: { recordId: zibbet, label: null },
              },
            },
          ],
        },
      },
      propose(NEEDS_SERVICE, zibbet, 1),
      propose(RAISE, recordId, 2),
      wait([1, 'declined'], [2, 'open']),
      wait([2, 'declined']),
    ],
  };
}

/** Two proposals and a wait of three days, as the assistant writes it. */
export const levyOver250 = () => ({
  workflowId: 'levy-over-250',
  trigger,
  grants,
  body,
  fixtures: [example()],
});
