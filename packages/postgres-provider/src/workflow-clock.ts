/**
 * START-1: the one kind of the shared scheduler (`schedule-work.ts`) that starts
 * something a company made: a workflow of the live release whose own start says
 * that a clock may (`clock-start.ts`). The clock is a row; this file reads what it
 * names at the moment it is due, so a changed design is started as it stands then.
 *
 * Once: the instance names the clock and its day, and the database takes one for
 * each (`workflow_clock`), and one for each record where it is once for good. A worker that died after the start finds it there and says that it
 * was started. Whose clock it is, and whether they still belong to the company,
 * the database reads itself.
 */
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import {
  CLOCK_STARTS_WORKFLOW,
  clockPayload,
} from '../../canonical-model/src/clock-start.js';
import { ClockTriggerSchema } from '../../canonical-model/src/schemas.js';
import type {
  ClaimedOccurrence,
  ScheduleKindHandler,
  ScheduleOutcome,
} from '../../runtime/src/schedule-work.js';
import { calendarDays } from './daily-items.js';
import { scheduleLanesRegistration } from './schedules.js';
import type { ClockEach, ClockFinder } from './workflow-clock-found.js';
import type { WorkflowRunPin } from './workflow-execution.js';
import {
  lockWorkflowPointer,
  startRun,
  verifiedWorkflowWatermark,
  withWorkflowTransaction,
  type Watermark,
  type WorkflowPointer,
  type WorkflowScope,
} from './workflow-consumer.js';

interface Standing {
  readonly pointer: WorkflowPointer;
  readonly watermark: Watermark;
  readonly each: ClockEach | undefined;
  /** The pins a run of it would have, for what is asked before there is one. */
  readonly pin: Omit<WorkflowRunPin, 'legal_entity_id'>;
}
/** The workflow as the live release has it, if a clock may start it. */
async function standing(
  client: PoolClient,
  scope: WorkflowScope,
  workflowId: string,
): Promise<Standing | null> {
  const pointer = await lockWorkflowPointer(client);
  if (!pointer?.release_id) return null;
  const watermark = await verifiedWorkflowWatermark(client, scope, pointer);
  if (!watermark) return null;
  const { rows } = await client.query<
    Pick<
      WorkflowRunPin,
      | 'grants'
      | 'automation_principal_id'
      | 'approver_id'
      | 'approver_grants'
      | 'unattended_operations'
    > & { readonly clock: { readonly each?: unknown } }
  >(
    `SELECT d.clock, d.grants, d.automation_principal_id, w.approver_id, w.approver_grants,
            coalesce(w.definition_bindings->d.workflow_id->'unattendedOperations', '{}'::jsonb) AS unattended_operations FROM platform.workflow_definitions AS d
       JOIN platform.workflow_activation_watermarks AS w USING (tenant_id, environment_id, release_id)
      WHERE (d.tenant_id, d.environment_id, d.release_id, d.workflow_id) = ($1, $2, $3, $4)
        AND (w.pointer_id, w.fence) = ($5, $6) AND d.clock IS NOT NULL
        AND w.definition_bindings->d.workflow_id->>'digest' = platform.workflow_definition_digest(d)`,
    [
      scope.tenant_id,
      scope.environment_id,
      pointer.release_id,
      workflowId,
      pointer.pointer_id,
      pointer.fence,
    ],
  );
  if (!rows[0]) return null;
  const { clock, ...definition } = rows[0];
  const { each } = ClockTriggerSchema.parse({
    kind: 'clock',
    triggerVersion: 'v1',
    ...clock,
  });
  return {
    pointer,
    watermark,
    each,
    pin: {
      ...scope,
      ...definition,
      run_id: randomUUID(),
      instance_id: randomUUID(),
      pointer_id: pointer.pointer_id,
      release_id: pointer.release_id,
      release_root: watermark.release_root,
      initial_fence: pointer.fence,
      execution_fence: pointer.fence,
      trigger_principal_id: definition.automation_principal_id,
      trigger_record_id: null,
      record_type: null,
      event_id: '',
      kind: 'clock',
      from_state: null,
      to_state: null,
      fact_id: null,
      subject_id: null,
    },
  };
}

/** What the database says as it is about to start one. Whether a clock whose
 * person is gone stops, it asks itself, whatever came of the look. */
const REFUSED: Readonly<Record<string, string>> = {
  'schedule.holderGone': 'holder',
  'schedule.stillRuns': 'stillRuns',
};

export function workflowClockKind(
  workerPool: Pool,
  find: ClockFinder,
): ScheduleKindHandler {
  const start = async (
    occurrence: ClaimedOccurrence,
  ): Promise<ScheduleOutcome> => {
    const { companyId, scheduleId, occurrenceKey } = occurrence;
    const scope = {
      tenant_id: occurrence.scope.tenantId,
      environment_id: occurrence.scope.environmentId,
    };
    const withheld = (reason: string): ScheduleOutcome => ({
      state: 'withheld',
      outcome: { reason },
    });
    const payload = clockPayload(occurrence.payload);
    if (payload?.starts.kind !== 'workflow' || !payload.owner)
      return withheld('workflowGone');
    const workflowId = payload.starts.id;
    const run = <T>(work: (client: PoolClient) => Promise<T>) =>
      withWorkflowTransaction(workerPool, scope, work);
    const seen = await run((client) => standing(client, scope, workflowId));
    if (!seen) return withheld('workflowGone');
    let started = 0;
    /** One transaction for each page: what was started stays, and is found by a
     * worker that begins again. */
    const startAll = (records: readonly (string | null)[]) =>
      run(async (client) => {
        const now = await standing(client, scope, workflowId);
        if (now?.pointer.fence !== seen.pointer.fence)
          throw new DesignMoved(occurrenceKey);
        // Two that look for the same workflow at once (its clock and a press)
        // take turns here. "Once for a record" the database asks for each: a
        // start that waits its turn stands for its record as a run does, and
        // one that was dropped does not. None is given back for those.
        await turnOf(
          client,
          `northstar.workflow-clock/v1:${scope.tenant_id}/${scope.environment_id}/${companyId}/${workflowId}`,
        );
        const { rows: left } = await client.query<{ record: string | null }>(
          `SELECT asked.record FROM unnest($5::uuid[]) AS asked(record)
            WHERE NOT EXISTS (SELECT FROM platform.workflow_instances AS i
              WHERE (i.tenant_id, i.environment_id, i.schedule_id, i.schedule_day) = ($1, $2, $3, $4::date)
                AND i.trigger_record_id IS NOT DISTINCT FROM asked.record)`,
          [
            scope.tenant_id,
            scope.environment_id,
            scheduleId,
            occurrenceKey,
            records,
          ],
        );
        for (const { record: recordId } of left) {
          const { rows } = await client.query<{ instance_id: string }>(
            `INSERT INTO platform.workflow_instances (tenant_id, environment_id, instance_id, workflow_id, legal_entity_id,
                 schedule_id, schedule_day, trigger_record_id, record_type, trigger_principal_id)
               VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8, $9, $10) RETURNING instance_id`,
            [
              scope.tenant_id,
              scope.environment_id,
              randomUUID(),
              workflowId,
              companyId,
              scheduleId,
              occurrenceKey,
              recordId,
              recordId && now.each!.recordTypeId,
              payload.owner,
            ],
          );
          if (!rows[0]) continue;
          started += 1;
          await startRun(
            client,
            scope,
            now.pointer,
            now.watermark,
            rows[0].instance_id,
            workflowId,
          );
        }
      });
    if (!seen.each) {
      await startAll([null]);
      return { state: 'done', outcome: { started } };
    }
    const found = await find(
      {
        ...seen.pin,
        legal_entity_id: companyId,
        trigger_principal_id: payload.owner,
      },
      seen.each,
      startAll,
    );
    return 'why' in found
      ? withheld(found.why)
      : { state: 'done', outcome: { found: found.found, started } };
  };
  return {
    id: CLOCK_STARTS_WORKFLOW,
    async run(occurrence) {
      try {
        return await start(occurrence);
      } catch (error) {
        const reason = error instanceof Error && REFUSED[error.message];
        if (reason) return { state: 'withheld', outcome: { reason } };
        throw error;
      }
    },
  };
}
/** Its turn, kept to the end of the transaction. The login of this work may ask
 * for a lock and not wait in it (`outside_visitor`), so it asks again, for some
 * ten seconds; after that the time is taken up again like any that was busy. */
async function turnOf(client: PoolClient, name: string): Promise<void> {
  for (let asked = 0; asked < 200; asked += 1) {
    const { rows } = await client.query<{ mine: boolean }>(
      'SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS mine',
      [name],
    );
    if (rows[0]?.mine) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('another start of this workflow is still under way');
}
/** A new version went live between two pages: the time is taken up again, by the
 * version that is live then. What was started is not started twice. */
class DesignMoved extends Error {}

/** So many companies' clocks are gone through side by side, one for each. */
export const CLOCK_LANES = 3;
/** The clocks of every company. One look waits for what it took up only this
 * long: a long view goes on beside the other work and the other companies. */
export const registerWorkflowClocks =
  (find: ClockFinder, waitMs = 2_000) =>
  (workerPool: Pool) =>
    scheduleLanesRegistration(
      {
        kinds: [workflowClockKind(workerPool, find)],
        recurrence: calendarDays,
        ownKindsOnly: true,
        // A long view is gone through in one go, well inside the lease.
        handlerLimitMs: 240_000,
      },
      { lanes: CLOCK_LANES, waitMs },
    )(workerPool);
