/**
 * CODE-FLOW-1: the company's own workflow of the brief's example, and what its
 * trade and its people do: the two PostgreSQL files share it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { COMPANY } from '../agent/agent-world.js';
import type { FlowDesk } from './workflow-flow-desk.js';
import {
  companyOf,
  entity,
  field,
  operation,
  query,
  relation,
  state,
} from './workflow-flow-world.js';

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

export function trade(desk: FlowDesk) {
  const { world, pool, tenantId } = desk;
  const zibbet = async (name: string) =>
    (await world.create('custom_zibbet', { name })).recordId;
  return {
    zibbet,
    /** An outing that came back with these hours, and the runs it started. */
    async back(name: string, hours: string) {
      const unit = await zibbet(`Zibbet of ${name}`);
      const { recordId } = await world.create(
        'custom_outing',
        {
          name,
          hours_used: hours,
          levy_quantity: '1',
          levy_price: '150',
          back_on: '2026-12-23',
        },
        { zibbet: unit },
      );
      await world.invoke('custom_outing_action_came_back', {
        recordId,
        expectedRevision: 1,
      });
      await desk.work();
      return { outing: recordId, zibbet: unit };
    },
    stage: async (recordId: string) =>
      String(
        (await world.read('custom_zibbet', recordId)).values[
          'northstar.app:derived_state_field.machine.custom_zibbet'
        ],
      )
        .split('.state.')[0]!
        .replace(/^.*custom_zibbet_/u, ''),
    levies: async (outing: string) =>
      (
        await pool.query<{ amount: string }>(
          `SELECT c.record_id AS amount FROM platform.trust_business_change_documents c
            WHERE c.tenant_id=$1 AND c.record_type=$2 AND c.revision=1 AND EXISTS (
              SELECT FROM jsonb_array_elements(c.changes) x WHERE x::text LIKE '%'||$3||'%')`,
          [tenantId, entity('levy'), outing],
        )
      ).rows.length,
    /** How often the move was really made. */
    moves: async (recordId: string) =>
      (
        await pool.query(
          `SELECT 1 FROM platform.trust_business_change_documents
            WHERE tenant_id=$1 AND record_id=$2 AND action_id=$3`,
          [tenantId, recordId, NEEDS_SERVICE],
        )
      ).rows.length,
    /** The open proposals about one record, by act. */
    open: async (record: string, actor: 'manager' | 'buyer' = 'manager') =>
      (await desk.as(actor, (answers, view) => answers.open(view, { record })))
        .rows,
  };
}

export const read = (
  desk: FlowDesk,
  id: string,
  actor: 'manager' | 'buyer' = 'manager',
) => desk.as(actor, (answers, view) => answers.read(view, id));
export const yes = async (desk: FlowDesk, id: string) => {
  const review = await read(desk, id);
  assert.equal(
    review?.status,
    'review',
    J(
      review,
      Object.getOwnPropertyNames((review as { error?: object })?.error ?? {}),
    ),
  );
  return desk.as('manager', (answers, view) =>
    answers.yes(view, id, (review as { digest: string }).digest),
  );
};

/** Two proposals and a wait of three days, as the assistant writes it. */
export const levyOver250 = () => ({
  workflowId: 'levy-over-250',
  trigger,
  grants,
  body,
  fixtures: [example()],
});
