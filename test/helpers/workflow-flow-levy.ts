/** CODE-FLOW-1: what the trade and the people of the brief's example do: the
 * PostgreSQL files share it. */
import assert from 'node:assert/strict';

import type { FlowDesk } from './workflow-flow-desk.js';
import { J, NEEDS_SERVICE } from './workflow-flow-text.js';
import { entity } from './workflow-flow-world.js';

export {
  DAY,
  J,
  levyOver250,
  NEEDS_SERVICE,
  RAISE,
  SAYS,
} from './workflow-flow-text.js';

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
