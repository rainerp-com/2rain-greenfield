/**
 * MAIL-2 and BILL-IN-1: the emails and the handed-in files that start a workflow.
 * Which ones do was decided by the database when they came (0462,
 * `mail_starts_decide`; 0464, `file_starts_decide`); here each becomes one run, in
 * one transaction with its mark, so a worker that dies at any moment made it or
 * did not. The database asks every limit before it hands a start out, so neither
 * stands in the way of what records and clocks start.
 *
 * This process is told IDs and never a word of an email or a file.
 */
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import {
  lockWorkflowPointer,
  startRun,
  verifiedWorkflowWatermark,
  withWorkflowTransaction,
  type WorkflowScope,
} from './workflow-consumer.js';

/** So many in one pass of a customer; the others then have a turn. */
const STARTS_A_PASS = 50;

interface Start {
  /** The email, or the file. */
  readonly came: string;
  readonly workflow_id: string;
  readonly schedule_id: string;
  readonly company_id: string;
}
/** What hands a start out, what takes one back that failed, and where the run
 * names it. */
interface Way {
  readonly what: string;
  readonly next: string;
  readonly failed: string;
  readonly column: 'mail_id' | 'file_id';
}
const MAIL: Way = {
  what: 'an email',
  next: 'SELECT message_id AS came, workflow_id, schedule_id, company_id FROM platform.mail_start_next()',
  failed: 'SELECT platform.mail_start_failed($1, $2)',
  column: 'mail_id',
};
const FILE: Way = {
  what: 'a file',
  next: 'SELECT file_id AS came, workflow_id, schedule_id, company_id FROM platform.file_start_next()',
  failed: 'SELECT platform.file_start_failed($1, $2)',
  column: 'file_id',
};

export const startByMail = (pool: Pool, scope: WorkflowScope) =>
  startBy(MAIL, pool, scope);
export const startByFile = (pool: Pool, scope: WorkflowScope) =>
  startBy(FILE, pool, scope);

async function startBy(
  way: Way,
  workerPool: Pool,
  scope: WorkflowScope,
): Promise<number> {
  const failures: unknown[] = [];
  let started = 0;
  for (let count = 0; count < STARTS_A_PASS; count += 1) {
    let next: Start | undefined;
    try {
      const more = await withWorkflowTransaction(
        workerPool,
        scope,
        async (client) => {
          const pointer = await lockWorkflowPointer(client);
          if (!pointer?.release_id) return false;
          const watermark = await verifiedWorkflowWatermark(
            client,
            scope,
            pointer,
          );
          if (!watermark) return false;
          next = (await client.query<Start>(way.next)).rows[0];
          if (!next) return false;
          const instanceId = randomUUID();
          await client.query(
            `INSERT INTO platform.workflow_instances (tenant_id, environment_id, instance_id, workflow_id, legal_entity_id, schedule_id, ${way.column}, trigger_principal_id)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
              scope.tenant_id,
              scope.environment_id,
              instanceId,
              next.workflow_id,
              next.company_id,
              next.schedule_id,
              next.came,
              // The database puts in whose start it is.
              randomUUID(),
            ],
          );
          const runs = await startRun(
            client,
            scope,
            pointer,
            watermark,
            instanceId,
            next.workflow_id,
          );
          // It was handed out under every limit, so nothing puts it off. If
          // something did, it stays in its own row and is tried again.
          if (runs !== 1)
            throw new Error(`the start of ${way.what} was put off`);
          return true;
        },
      );
      if (!more) break;
      started += 1;
    } catch (error) {
      failures.push(error);
      if (!next) break;
      const { came, workflow_id: workflow } = next;
      await withWorkflowTransaction(workerPool, scope, (client) =>
        client.query(way.failed, [came, workflow]),
      );
    }
  }
  if (failures.length)
    throw new AggregateError(failures, `Starts by ${way.what} failed`);
  return started;
}
