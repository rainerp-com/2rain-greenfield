import { randomUUID } from 'node:crypto';

import type { Pool, PoolClient } from 'pg';

import { RECEIPT_POSTED_EVENT } from '../../domain/src/retired-order-bindings.js';
import {
  ScheduledOnFieldTriggerSchema,
  type WorkflowTrigger,
} from '../../canonical-model/src/schemas.js';
import { processTzdbVersion } from '../../canonical-model/src/date-time-field.js';
import {
  deriveScheduleRegistration,
  SCHEDULE_BOUNDARY_RULE,
  scheduleDigest,
  type ScheduleDerivation,
  type ScheduledOnFieldTrigger,
} from '../../canonical-model/src/workflow-schedule.js';
import {
  conditionDocumentState,
  conditionFieldIds,
  conditionOperandKind,
  replayCondition,
  type ConditionDocument,
  type ConditionKinds,
  type ConditionValues,
} from '../../canonical-model/src/workflow-condition.js';
import { ConditionOnRecordTriggerSchema } from '../../canonical-model/src/schemas.js';
import {
  CLOCK_DUE_EVENT_TYPE,
  FILE_HANDED_IN_EVENT_TYPE,
  MAIL_RECEIVED_EVENT_TYPE,
  CONDITION_TRUE_EVENT_TYPE,
  ENGINE_FACT_CHANGED_EVENT_TYPE,
  RECORD_CREATED_EVENT_TYPE,
  RECORD_TRANSITIONED_EVENT_TYPE,
  SCHEDULED_FIELD_EVENT_TYPE,
} from '../../canonical-model/src/workflows.js';

export const RECEIPT_POSTED_TYPE = RECEIPT_POSTED_EVENT.eventType;
/** ADR-0073 A1: a run started by a run of depth 3 starts nothing. */
export const WORKFLOW_MAX_CAUSATION_DEPTH = 3;

/**
 * The persisted source of a trigger member. The receipt member keeps its
 * event type and no record type, a recordCreated member no states and a
 * record member no fact, so their definitions and digests are unchanged. An
 * engine fact's values are stored in the state columns.
 */
export function workflowTriggerSource(trigger: WorkflowTrigger): {
  readonly eventType: string;
  readonly recordType: string | null;
  readonly toState: string | null;
  readonly fromState: string | null;
  readonly factId: string | null;
  /** scheduledOnField: the anchor field and what its instant is derived from. */
  readonly fieldId: string | null;
  readonly schedule: {
    readonly fieldContract: unknown;
    readonly offset: unknown;
  } | null;
  /**
   * conditionOnRecord (X4-CONDITION-TRIGGERS): the predicate, its re-arm rule
   * and the record's own fields it reads (sorted), as persisted in
   * `workflow_definitions.condition`.
   */
  readonly condition?: {
    readonly condition: unknown;
    readonly rearm: string;
    readonly fieldIds: readonly string[];
  };
  /** START-1: what a clock looks for, `{}` for nothing. */
  readonly clock?: { readonly each?: unknown };
  /** MAIL-2: which emails start it. */
  readonly mail?: { readonly where?: unknown; readonly takes?: unknown };
} {
  const none = { fieldId: null, schedule: null } as const;
  if (typeof trigger === 'string')
    return {
      eventType: RECEIPT_POSTED_TYPE,
      recordType: null,
      toState: null,
      fromState: null,
      factId: null,
      ...none,
    };
  if (trigger.kind === 'clock')
    return {
      eventType: CLOCK_DUE_EVENT_TYPE,
      recordType: null,
      toState: null,
      fromState: null,
      factId: null,
      ...none,
      clock: trigger.each ? { each: trigger.each } : {},
    };
  if (trigger.kind === 'mail')
    return {
      eventType: MAIL_RECEIVED_EVENT_TYPE,
      recordType: null,
      toState: null,
      fromState: null,
      factId: null,
      ...none,
      mail: {
        ...(trigger.where && { where: trigger.where }),
        ...(trigger.takes && { takes: trigger.takes }),
      },
    };
  if (trigger.kind === 'file')
    return {
      eventType: FILE_HANDED_IN_EVENT_TYPE,
      recordType: trigger.recordTypeId,
      toState: null,
      fromState: null,
      factId: null,
      fieldId: trigger.fieldId,
      schedule: null,
    };
  if (trigger.kind === 'recordCreated')
    return {
      eventType: RECORD_CREATED_EVENT_TYPE,
      recordType: trigger.recordTypeId,
      toState: null,
      fromState: null,
      factId: null,
      ...none,
    };
  if (trigger.kind === 'scheduledOnField')
    return {
      eventType: SCHEDULED_FIELD_EVENT_TYPE,
      recordType: trigger.recordTypeId,
      toState: null,
      fromState: null,
      factId: null,
      fieldId: trigger.fieldId,
      schedule: {
        fieldContract: trigger.fieldContract,
        offset: trigger.offset,
      },
    };
  if (trigger.kind === 'conditionOnRecord')
    return {
      eventType: CONDITION_TRUE_EVENT_TYPE,
      recordType: trigger.recordTypeId,
      toState: null,
      fromState: null,
      factId: null,
      fieldId: null,
      schedule: null,
      condition: {
        condition: trigger.condition,
        rearm: trigger.rearm,
        fieldIds: conditionFieldIds(trigger.condition),
      },
    };
  if (trigger.kind === 'engineFactChanged')
    return {
      eventType: ENGINE_FACT_CHANGED_EVENT_TYPE,
      recordType: trigger.recordTypeId,
      toState: trigger.toValueId,
      fromState: trigger.fromValueId ?? null,
      factId: trigger.factId,
      ...none,
    };
  return {
    eventType: RECORD_TRANSITIONED_EVENT_TYPE,
    recordType: trigger.recordTypeId,
    toState: trigger.toStateId,
    fromState: trigger.fromStateId ?? null,
    factId: null,
    ...none,
  };
}

/** The occurrence kind each record event type starts on (E4: by event type,
 * never by whether the definition has a target state). */
export const OCCURRENCE_KIND_BY_EVENT_TYPE: Readonly<Record<string, string>> =
  Object.freeze({
    [RECORD_CREATED_EVENT_TYPE]: 'created',
    [RECORD_TRANSITIONED_EVENT_TYPE]: 'transitioned',
    [ENGINE_FACT_CHANGED_EVENT_TYPE]: 'engineFact',
  });

/**
 * B5: an occurrence starts a definition only when its record type, kind,
 * fact and states match; the page is keyed by type alone, so any other
 * occurrence of a subscribed type is resolved INELIGIBLE instead of rescanned.
 */
export function occurrenceMatchesDefinition(
  occurrence: {
    readonly record_type: string;
    readonly kind: string;
    readonly from_state: string | null;
    readonly to_state: string | null;
    readonly fact_id?: string | null;
  },
  definition: {
    readonly event_type: string;
    readonly record_type: string;
    readonly to_state: string | null;
    readonly from_state: string | null;
    readonly fact_id: string | null;
  },
): boolean {
  return (
    definition.record_type === occurrence.record_type &&
    occurrence.kind === OCCURRENCE_KIND_BY_EVENT_TYPE[definition.event_type] &&
    (occurrence.fact_id ?? null) === definition.fact_id &&
    occurrence.to_state === definition.to_state &&
    (definition.from_state === null ||
      occurrence.from_state === definition.from_state)
  );
}

interface RecordCreationCandidate {
  readonly occurrence_id: string;
  readonly record_type: string;
  readonly record_id: string;
  readonly company_id: string;
  readonly event_id: string | null;
  readonly release_id: string | null;
  readonly release_content_hash: string | null;
  readonly trigger_principal_id: string | null;
  readonly cause_workflow_id: string | null;
  readonly cause_depth: number | null;
  readonly kind: string;
  readonly from_state: string | null;
  readonly to_state: string | null;
  readonly fact_id: string | null;
}
const FIRST_UUID = '00000000-0000-0000-0000-000000000000';
export const WORKFLOW_POLL_BATCH_SIZE = 64;

export interface WorkflowScope {
  readonly tenant_id: string;
  readonly environment_id: string;
}

export interface WorkflowPointer {
  readonly pointer_id: string;
  readonly fence: string;
  readonly release_id: string | null;
}

export interface Watermark {
  readonly release_root: string;
  /** When the activation captured this watermark (ADR-0073 A1 pre-activation). */
  readonly captured_at: Date;
  readonly definition_bindings: Readonly<
    Record<
      string,
      { readonly digest: string; readonly unattendedOperations: unknown }
    >
  >;
}

interface ReceiptCandidate {
  readonly outbox_id: string;
  readonly release_id: string;
  readonly release_content_hash: string;
  readonly event_id: string | null;
  readonly receipt_id: string | null;
  readonly legal_entity_id: string | null;
  readonly trigger_principal_id: string | null;
}

// Bound the unresolved source page before validating the linked trust rows.
export const WORKFLOW_RECEIPT_PAGE_SQL = `
  WITH page AS MATERIALIZED (
    SELECT tenant_id, environment_id, outbox_id
      FROM platform.workflow_event_sources
     WHERE tenant_id = $1 AND environment_id = $2 AND outbox_id >= $3
       AND event_type = $8 AND NOT resolved
     ORDER BY outbox_id
     LIMIT $4
  )
  SELECT o.outbox_id, o.release_id, o.release_content_hash,
         event.domain_event_id AS event_id, change.record_id AS receipt_id,
         invocation.policy_inputs #>> '{legalEntityId,value}' AS legal_entity_id,
         change.execution_principal_id AS trigger_principal_id
    FROM page
    JOIN platform.trust_outbox AS o USING (tenant_id, environment_id, outbox_id)
    LEFT JOIN platform.trust_domain_events AS event
      ON event.tenant_id = o.tenant_id AND event.environment_id = o.environment_id
     AND event.domain_event_id = o.domain_event_id AND event.outbox_id = o.outbox_id
     AND event.invocation_id = o.invocation_id AND event.change_document_id = o.change_document_id
     AND event.release_id = o.release_id AND event.release_content_hash = o.release_content_hash
     AND event.event_type = o.event_type AND event.event_schema_version = o.event_schema_version
     AND event.action_id = o.action_id AND o.action_id = $5 AND o.event_schema_version = $6
     AND event.payload #>> '{legalEntityId,representation}' = 'VALUE'
    LEFT JOIN platform.trust_action_invocations AS invocation
      ON invocation.tenant_id = event.tenant_id AND invocation.environment_id = event.environment_id
     AND invocation.invocation_id = event.invocation_id AND invocation.action_id = event.action_id
     AND invocation.outcome = 'SUCCEEDED'
     AND invocation.policy_inputs #>> '{legalEntityId,representation}' = 'VALUE'
     AND invocation.policy_inputs #>> '{legalEntityId,value}' = event.payload #>> '{legalEntityId,value}'
    LEFT JOIN platform.trust_business_change_documents AS change
      ON change.tenant_id = o.tenant_id AND change.environment_id = o.environment_id
     AND change.change_document_id = event.change_document_id AND change.invocation_id = event.invocation_id
     AND change.release_id = event.release_id AND change.release_content_hash = event.release_content_hash
     AND change.domain_event_id = event.domain_event_id AND change.outbox_id = o.outbox_id
     AND change.action_id = event.action_id AND change.record_type = $7
   WHERE o.event_type = $8
   ORDER BY o.outbox_id`;

export async function workerScopes(
  pool: Pool,
): Promise<readonly WorkflowScope[]> {
  const client = await pool.connect();
  try {
    await assertWorkerRole(client);
    return (
      await client.query<WorkflowScope>(
        'SELECT * FROM platform.workflow_environment_ids()',
      )
    ).rows;
  } finally {
    client.release();
  }
}

export class PostgresWorkflowConsumer {
  /** `now` is the schedule clock (injected by timing tests, rule §5). */
  constructor(
    private readonly pool: Pool,
    private readonly now: () => Date = () => new Date(),
  ) {}

  scopes() {
    return workerScopes(this.pool);
  }

  async claim(scope: WorkflowScope): Promise<number> {
    const deferred: WorkflowDateRowDeferred[] = [];
    const count = await this.#claim(scope, deferred);
    // X4-check 5: rows an operational failure deferred stay retry-eligible;
    // the rest of the claim committed, and the failures are surfaced.
    if (deferred.length) throw new WorkflowDateRowsDeferred(deferred, count);
    return count;
  }

  #claim(
    scope: WorkflowScope,
    deferred: WorkflowDateRowDeferred[],
  ): Promise<number> {
    const key = `${scope.tenant_id}/${scope.environment_id}`;
    return withWorkflowTransaction(this.pool, scope, async (client) => {
      const lock = await client.query<{ acquired: boolean }>(
        'SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS acquired',
        [`northstar.workflow-consume/v1:${key}`],
      );
      if (!lock.rows[0]?.acquired) return 0;
      const pointer = await lockWorkflowPointer(client);
      if (!pointer?.release_id) return 0;
      const resumed = await client.query<{ started: number }>(
        'SELECT platform.workflow_resume_capacity() AS started',
      );
      let count = resumed.rows[0]!.started;
      const watermark = await verifiedWorkflowWatermark(client, scope, pointer);
      if (!watermark) return count;
      const scopeKeys = [scope.tenant_id, scope.environment_id];
      count += await claimRecordCreations(client, scope, pointer, watermark);
      count += await claimDateRegistrations(
        client,
        scope,
        pointer,
        watermark,
        this.now(),
        deferred,
      );
      count += await claimConditionStates(
        client,
        scope,
        pointer,
        watermark,
        deferred,
      );
      const definitions = await client.query<{ workflow_id: string }>(
        `SELECT d.workflow_id
            FROM platform.workflow_definitions AS d
            JOIN platform.workflow_activation_watermarks AS w USING (tenant_id, environment_id, release_id)
           WHERE d.tenant_id = $1 AND d.environment_id = $2 AND d.release_id = $3 AND d.event_type = $4
             AND w.pointer_id = $5 AND w.fence = $6
             AND w.definition_bindings->d.workflow_id->>'digest' = platform.workflow_definition_digest(d)
           ORDER BY d.workflow_id`,
        [
          ...scopeKeys,
          pointer.release_id,
          RECEIPT_POSTED_TYPE,
          pointer.pointer_id,
          pointer.fence,
        ],
      );
      if (!definitions.rows.length) return count;
      const position = await client.query<{ next_outbox_id: string }>(
        `SELECT next_outbox_id FROM platform.workflow_receipt_scan_positions
           WHERE tenant_id = $1 AND environment_id = $2 AND pointer_id = $3 AND fence = $4`,
        [...scopeKeys, pointer.pointer_id, pointer.fence],
      );
      const after = position.rows[0]?.next_outbox_id ?? FIRST_UUID;
      const candidates = await client.query<ReceiptCandidate>(
        WORKFLOW_RECEIPT_PAGE_SQL,
        [
          ...scopeKeys,
          after,
          WORKFLOW_POLL_BATCH_SIZE + 1,
          RECEIPT_POSTED_EVENT.postingAction,
          RECEIPT_POSTED_EVENT.schemaVersion,
          RECEIPT_POSTED_EVENT.recordType,
          RECEIPT_POSTED_TYPE,
        ],
      );
      for (const event of candidates.rows.slice(0, WORKFLOW_POLL_BATCH_SIZE)) {
        const eligible =
          event.release_id === pointer.release_id &&
          event.release_content_hash === watermark.release_root &&
          validReceipt(event);
        await client.query(
          `INSERT INTO platform.workflow_event_occurrences (
             tenant_id, environment_id, outbox_id, pointer_id, fence, disposition
           ) VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            ...scopeKeys,
            event.outbox_id,
            pointer.pointer_id,
            pointer.fence,
            eligible ? 'CLAIMED' : 'INELIGIBLE',
          ],
        );
        if (!eligible) continue;
        for (const { workflow_id } of definitions.rows) {
          const instance = await client.query<{ instance_id: string }>(
            `INSERT INTO platform.workflow_instances (
               tenant_id, environment_id, instance_id, outbox_id, event_id,
               workflow_id, legal_entity_id, receipt_id, trigger_principal_id,
               trigger_record_id
             )
             SELECT $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid,
                    $6::text, $7::uuid, $8::uuid, $9::uuid, $8::uuid
             WHERE NOT EXISTS (
               SELECT 1 FROM platform.workflow_instances
                WHERE tenant_id = $1 AND environment_id = $2
                  AND event_id = $5 AND workflow_id = $6
                  AND creation_occurrence_id IS NULL
             )
             RETURNING instance_id`,
            [
              ...scopeKeys,
              randomUUID(),
              event.outbox_id,
              event.event_id,
              workflow_id,
              event.legal_entity_id,
              event.receipt_id,
              event.trigger_principal_id,
            ],
          );
          if (!instance.rows[0]) continue;
          count += await startRun(
            client,
            scope,
            pointer,
            watermark,
            instance.rows[0].instance_id,
            workflow_id,
          );
        }
      }
      const next = candidates.rows[WORKFLOW_POLL_BATCH_SIZE];
      await client.query(
        `INSERT INTO platform.workflow_receipt_scan_positions (
             tenant_id, environment_id, pointer_id, fence, next_outbox_id
           ) VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (tenant_id, environment_id) DO UPDATE
           SET pointer_id = EXCLUDED.pointer_id, fence = EXCLUDED.fence,
               next_outbox_id = EXCLUDED.next_outbox_id`,
        [
          ...scopeKeys,
          pointer.pointer_id,
          pointer.fence,
          next?.outbox_id ?? FIRST_UUID,
        ],
      );
      return count;
    });
  }
}

export async function startRun(
  client: PoolClient,
  scope: WorkflowScope,
  pointer: WorkflowPointer,
  watermark: Watermark,
  instanceId: string,
  workflowId: string,
): Promise<number> {
  const started = await client.query(
    `INSERT INTO platform.workflow_runs (
       tenant_id, environment_id, run_id, instance_id, workflow_id, pointer_id,
       release_id, release_root, initial_fence, execution_fence
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)`,
    [
      scope.tenant_id,
      scope.environment_id,
      randomUUID(),
      instanceId,
      workflowId,
      pointer.pointer_id,
      pointer.release_id,
      watermark.release_root,
      pointer.fence,
    ],
  );
  return started.rowCount ?? 0;
}

/**
 * ADR-0073 A1 recordCreated and recordTransitioned. Each occurrence of a
 * subscribed record type gets one disposition and, when eligible, one start
 * per matching definition (record type, kind and states), all
 * in the claim transaction. The start key is the occurrence, so a command that
 * creates N records starts N runs. Company and record come from the verified
 * source chain, never from the script or the worker.
 */
async function claimRecordCreations(
  client: PoolClient,
  scope: WorkflowScope,
  pointer: WorkflowPointer,
  watermark: Watermark,
): Promise<number> {
  const scopeKeys = [scope.tenant_id, scope.environment_id];
  const definitions = await client.query<{
    workflow_id: string;
    event_type: string;
    record_type: string;
    to_state: string | null;
    from_state: string | null;
    fact_id: string | null;
  }>(
    `SELECT d.workflow_id, d.event_type, d.record_type, d.to_state, d.from_state, d.fact_id
        FROM platform.workflow_definitions AS d
        JOIN platform.workflow_activation_watermarks AS w USING (tenant_id, environment_id, release_id)
       WHERE d.tenant_id = $1 AND d.environment_id = $2 AND d.release_id = $3 AND d.event_type = ANY($4::text[])
         AND w.pointer_id = $5 AND w.fence = $6
         AND w.definition_bindings->d.workflow_id->>'digest' = platform.workflow_definition_digest(d)
         AND w.definition_bindings->d.workflow_id->>'recordType' = d.record_type
         AND w.definition_bindings->d.workflow_id->>'toState' IS NOT DISTINCT FROM d.to_state
         AND w.definition_bindings->d.workflow_id->>'fromState' IS NOT DISTINCT FROM d.from_state
         AND w.definition_bindings->d.workflow_id->>'factId' IS NOT DISTINCT FROM d.fact_id
       ORDER BY d.workflow_id`,
    [
      ...scopeKeys,
      pointer.release_id,
      Object.keys(OCCURRENCE_KIND_BY_EVENT_TYPE),
      pointer.pointer_id,
      pointer.fence,
    ],
  );
  if (!definitions.rows.length) return 0;
  const candidates = await client.query<RecordCreationCandidate>(
    'SELECT * FROM platform.workflow_record_creation_page($1)',
    [WORKFLOW_POLL_BATCH_SIZE],
  );
  let count = 0;
  for (const occurrence of candidates.rows) {
    const matching = definitions.rows.filter((definition) =>
      occurrenceMatchesDefinition(occurrence, definition),
    );
    const eligible =
      matching.length > 0 &&
      occurrence.release_id === pointer.release_id &&
      occurrence.release_content_hash === watermark.release_root &&
      [
        occurrence.event_id,
        occurrence.record_id,
        occurrence.company_id,
        occurrence.trigger_principal_id,
      ].every((id) => id !== null && UUID.test(id));
    await client.query(
      `INSERT INTO platform.workflow_record_dispositions (
         tenant_id, environment_id, occurrence_id, pointer_id, fence, disposition
       ) VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        ...scopeKeys,
        occurrence.occurrence_id,
        pointer.pointer_id,
        pointer.fence,
        eligible ? 'CLAIMED' : 'INELIGIBLE',
      ],
    );
    if (!eligible) continue;
    const depth =
      occurrence.cause_depth === null ? 0 : occurrence.cause_depth + 1;
    for (const { workflow_id } of matching) {
      const skip = recordStartSkip(occurrence, workflow_id);
      if (skip) {
        await client.query(
          `INSERT INTO platform.workflow_record_start_skips (
             tenant_id, environment_id, occurrence_id, workflow_id, reason
           ) VALUES ($1, $2, $3, $4, $5)`,
          [...scopeKeys, occurrence.occurrence_id, workflow_id, skip],
        );
        continue;
      }
      const instance = await client.query<{ instance_id: string }>(
        `INSERT INTO platform.workflow_instances (
           tenant_id, environment_id, instance_id, event_id, workflow_id,
           legal_entity_id, trigger_principal_id, trigger_record_id, record_type,
           creation_occurrence_id, causation_depth
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING instance_id`,
        [
          ...scopeKeys,
          randomUUID(),
          occurrence.event_id,
          workflow_id,
          occurrence.company_id,
          occurrence.trigger_principal_id,
          occurrence.record_id,
          occurrence.record_type,
          occurrence.occurrence_id,
          depth,
        ],
      );
      count += await startRun(
        client,
        scope,
        pointer,
        watermark,
        instance.rows[0]!.instance_id,
        workflow_id,
      );
    }
  }
  return count;
}

interface DateAnchorRow {
  readonly record_id: string;
  readonly company_id: string;
  readonly anchor: string | null;
  /** False when the stored value is outside years 1-9999 (X4-check 4). */
  readonly anchor_in_range: boolean;
  readonly archived: boolean;
  readonly record_revision: string;
  /** The revision of the write that set the anchor (fix round 3, R3). */
  readonly anchor_revision: string;
  /**
   * When the identified write that changed the anchor committed (fix round
   * 3, R1): the source document's time; NULL for an engine write.
   */
  readonly entered_at: Date | null;
  readonly source_change_document_id: string | null;
  readonly cause_workflow_id: string | null;
  readonly cause_depth: number | null;
  readonly time_zone: string | null;
  readonly day_boundary: string | null;
  readonly calendar_id: string | null;
  readonly calendar_version: number | null;
  /** The first derivation under this activation's schedule (R1). */
  readonly backfill: boolean;
}

/**
 * ADR-0073 A1 scheduledOnField (X4-DATE-TRIGGERS), in the claim transaction.
 *
 * 1. Each active, verified schedule definition re-derives, from the stored
 *    values (the definer page), the registrations whose value, archive state
 *    or schedule changed: an edited date reschedules, an archive or a cleared
 *    date cancels, a date already past is recorded and starts nothing.
 * 2. Registrations of a trigger the active release no longer declares close.
 * 3. Each armed registration whose instant has arrived fires through the
 *    definer, which re-reads the stored value under lock and names one
 *    occurrence; its disposition, start skip or run start commit with it.
 *    The start key is the occurrence, and one occurrence exists per
 *    registration, so a record fires once per field.
 */
async function claimDateRegistrations(
  client: PoolClient,
  scope: WorkflowScope,
  pointer: WorkflowPointer,
  watermark: Watermark,
  now: Date,
  deferred: WorkflowDateRowDeferred[],
): Promise<number> {
  const scopeKeys = [scope.tenant_id, scope.environment_id];
  const definitions = (
    await client.query<{
      workflow_id: string;
      record_type: string;
      field_id: string;
      schedule: { fieldContract: unknown; offset: unknown };
    }>(
      `SELECT d.workflow_id, d.record_type, d.field_id, d.schedule
         FROM platform.workflow_definitions AS d
         JOIN platform.workflow_activation_watermarks AS w USING (tenant_id, environment_id, release_id)
        WHERE d.tenant_id = $1 AND d.environment_id = $2 AND d.release_id = $3 AND d.event_type = $4
          AND w.pointer_id = $5 AND w.fence = $6
          AND w.definition_bindings->d.workflow_id->>'digest' = platform.workflow_definition_digest(d)
          AND w.definition_bindings->d.workflow_id->>'recordType' = d.record_type
          AND w.definition_bindings->d.workflow_id->>'fieldId' = d.field_id
        ORDER BY d.workflow_id`,
      [
        ...scopeKeys,
        pointer.release_id,
        SCHEDULED_FIELD_EVENT_TYPE,
        pointer.pointer_id,
        pointer.fence,
      ],
    )
  ).rows.map((row) => {
    const trigger = ScheduledOnFieldTriggerSchema.parse({
      kind: 'scheduledOnField',
      triggerVersion: 'v1',
      recordTypeId: row.record_type,
      fieldId: row.field_id,
      fieldContract: row.schedule.fieldContract,
      offset: row.schedule.offset,
    });
    return {
      workflowId: row.workflow_id,
      trigger,
      digest: scheduleDigest(trigger),
    };
  });
  await client.query(
    `UPDATE platform.workflow_date_registrations
        SET status = 'closed', reason = 'trigger-removed', derived_at = $4
      WHERE tenant_id = $1 AND environment_id = $2 AND status = 'armed'
        AND NOT ((workflow_id || ' ' || field_id || ' ' || schedule_digest) = ANY($3::text[]))`,
    [
      ...scopeKeys,
      definitions.map(
        ({ workflowId, trigger, digest }) =>
          `${workflowId} ${trigger.fieldId} ${digest}`,
      ),
      now,
    ],
  );
  if (!definitions.length) return 0;
  const tzdb = processTzdbVersion();
  for (const { workflowId, trigger, digest } of definitions) {
    const page = await client.query<DateAnchorRow>(
      'SELECT * FROM platform.workflow_date_anchor_page($1, $2, $3)',
      [workflowId, digest, WORKFLOW_POLL_BATCH_SIZE],
    );
    for (const row of page.rows) {
      // Fix round F2: one row's failure never aborts the claim transaction.
      // The row is validated in derivation (an out-of-range or unconvertible
      // instant is 'invalid' by name). X4-check 5: a value the database still
      // refuses rolls back to this row's savepoint and is recorded 'invalid';
      // any other failure (a lock timeout, a serialization failure) leaves
      // the row retry-eligible and is surfaced with its SQLSTATE.
      await client.query('SAVEPOINT date_registration');
      try {
        await upsertDateRegistration(
          client,
          scope,
          pointer,
          watermark,
          now,
          workflowId,
          trigger,
          digest,
          tzdb,
          row,
          null,
        );
      } catch (error) {
        await client.query('ROLLBACK TO SAVEPOINT date_registration');
        if (!isValueRefusal(error)) {
          deferred.push(
            dateRowDeferred('derive', workflowId, row.record_id, error),
          );
        } else {
          try {
            await upsertDateRegistration(
              client,
              scope,
              pointer,
              watermark,
              now,
              workflowId,
              trigger,
              digest,
              tzdb,
              row,
              'derive.refused',
            );
          } catch (recording) {
            // Fix round 3 (R5): not even the refusal could be stored. The row
            // rolls back to its savepoint again and stays retry-eligible; the
            // healthy rows are kept and both errors surface after commit.
            await client.query('ROLLBACK TO SAVEPOINT date_registration');
            deferred.push(
              dateRowDeferred(
                'derive',
                workflowId,
                row.record_id,
                recording,
                error,
              ),
            );
          }
        }
      }
      await client.query('RELEASE SAVEPOINT date_registration');
    }
  }
  return fireDateRegistrations(
    client,
    scope,
    pointer,
    watermark,
    now,
    definitions,
    deferred,
  );
}

/**
 * X4-check 5: 'invalid' is reserved for a value the database refuses (class
 * 22, data exception: a value out of range, an unconvertible instant).
 */
function isValueRefusal(error: unknown): boolean {
  return sqlState(error)?.startsWith('22') === true;
}

function sqlState(error: unknown): string | undefined {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? (error as { code: unknown }).code
      : undefined;
  return typeof code === 'string' && /^[0-9A-Z]{5}$/u.test(code)
    ? code
    : undefined;
}

/**
 * One date row an operational failure deferred (it is retried next poll).
 * When storing a value refusal itself failed (fix round 3, R5), `sqlState` is
 * that failure's and `refusalSqlState` the refused value's; `cause` holds both.
 */
export class WorkflowDateRowDeferred extends Error {
  constructor(
    readonly phase: 'derive' | 'fire' | 'condition',
    readonly workflowId: string,
    readonly subjectId: string,
    readonly sqlState: string | undefined,
    cause: unknown,
    readonly refusalSqlState: string | undefined = undefined,
  ) {
    super(
      `workflow date ${phase} deferred for ${workflowId} ${subjectId}: SQLSTATE ${sqlState ?? 'none'}${
        refusalSqlState === undefined
          ? ''
          : ` recording refusal ${refusalSqlState}`
      }`,
      { cause },
    );
    this.name = 'WorkflowDateRowDeferred';
  }
}

/**
 * The claim committed, but these rows were deferred; `started` is what the
 * committed claim started.
 */
export class WorkflowDateRowsDeferred extends AggregateError {
  constructor(
    readonly rows: readonly WorkflowDateRowDeferred[],
    readonly started: number,
  ) {
    super(
      rows,
      `workflow date rows deferred: ${rows.map((row) => row.sqlState ?? 'none').join(', ')}`,
    );
    this.name = 'WorkflowDateRowsDeferred';
  }
}

function dateRowDeferred(
  phase: 'derive' | 'fire',
  workflowId: string,
  subjectId: string,
  error: unknown,
  refused?: unknown,
): WorkflowDateRowDeferred {
  const row =
    refused === undefined
      ? new WorkflowDateRowDeferred(
          phase,
          workflowId,
          subjectId,
          sqlState(error),
          error,
        )
      : new WorkflowDateRowDeferred(
          phase,
          workflowId,
          subjectId,
          sqlState(error),
          new AggregateError([refused, error], 'recording a refusal failed'),
          sqlState(refused),
        );
  // Surfaced with its SQLSTATE and ids only (never the value or the message).
  console.error('WORKFLOW_DATE_ROW_DEFERRED', {
    phase,
    workflowId,
    subjectId,
    sqlState: row.sqlState ?? null,
    refusalSqlState: row.refusalSqlState ?? null,
  });
  return row;
}

/**
 * One registration from one stored row. `refusal` records the row 'invalid'
 * with that reason and no instants (a value the database refused to store).
 * Attribution (fix round F1): the page's change document when one names the
 * record in its company; otherwise the value is an engine write, which still
 * arms, attributed to the workflow's own automation principal at firing.
 */
async function upsertDateRegistration(
  client: PoolClient,
  scope: WorkflowScope,
  pointer: WorkflowPointer,
  watermark: Watermark,
  now: Date,
  workflowId: string,
  trigger: ScheduledOnFieldTrigger,
  digest: string,
  tzdb: string,
  row: DateAnchorRow,
  refusal: string | null,
): Promise<void> {
  const scopeKeys = [scope.tenant_id, scope.environment_id];
  const derived: ScheduleDerivation =
    refusal !== null
      ? { status: 'invalid', reason: refusal }
      : !row.archived && !row.anchor_in_range
        ? { status: 'invalid', reason: 'anchor.out-of-range' }
        : deriveScheduleRegistration({
            anchor: row.anchor,
            archived: row.archived,
            fieldContract: trigger.fieldContract,
            offset: trigger.offset,
            zone: row.time_zone,
            dayBoundary: row.day_boundary,
            // Fix round 3 (R1): judged against the identified write that
            // changed the anchor; with none, the registration arms.
            enteredAt: row.entered_at,
            activatedAt: watermark.captured_at,
            backfill: row.backfill,
          });
  const source = row.source_change_document_id
    ? 'change document'
    : 'engine write';
  const instants =
    derived.status === 'armed' || derived.status === 'past'
      ? derived
      : { anchorAt: null, dueAt: null };
  await client.query(
    `INSERT INTO platform.workflow_date_registrations (
           tenant_id, environment_id, company_id, workflow_id, record_type, record_id, field_id,
           status, reason, anchor, archived, record_revision, schedule_digest, anchor_at, due_at,
           time_zone, day_boundary, calendar_id, calendar_version, tzdb_version, boundary_rule,
           entered_at, source_change_document_id, source, cause_workflow_id, cause_depth,
           release_id, fence, derived_at, anchor_revision
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
                   $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30)
         ON CONFLICT (tenant_id, environment_id, company_id, workflow_id, record_id, field_id, anchor_generation)
         DO UPDATE SET status = EXCLUDED.status, reason = EXCLUDED.reason, anchor = EXCLUDED.anchor,
           archived = EXCLUDED.archived, record_revision = EXCLUDED.record_revision,
           schedule_digest = EXCLUDED.schedule_digest, anchor_at = EXCLUDED.anchor_at,
           due_at = EXCLUDED.due_at, time_zone = EXCLUDED.time_zone, day_boundary = EXCLUDED.day_boundary,
           calendar_id = EXCLUDED.calendar_id, calendar_version = EXCLUDED.calendar_version,
           tzdb_version = EXCLUDED.tzdb_version, boundary_rule = EXCLUDED.boundary_rule,
           entered_at = EXCLUDED.entered_at, anchor_revision = EXCLUDED.anchor_revision,
           source_change_document_id = EXCLUDED.source_change_document_id,
           source = EXCLUDED.source,
           cause_workflow_id = EXCLUDED.cause_workflow_id, cause_depth = EXCLUDED.cause_depth,
           release_id = EXCLUDED.release_id, fence = EXCLUDED.fence, derived_at = EXCLUDED.derived_at
         WHERE workflow_date_registrations.status <> 'fired'`,
    [
      ...scopeKeys,
      row.company_id,
      workflowId,
      trigger.recordTypeId,
      row.record_id,
      trigger.fieldId,
      derived.status,
      derived.status === 'armed' ? null : derived.reason,
      row.anchor,
      row.archived,
      row.record_revision,
      digest,
      instants.anchorAt,
      instants.dueAt,
      row.time_zone,
      row.day_boundary,
      row.calendar_id,
      row.calendar_version,
      tzdb,
      SCHEDULE_BOUNDARY_RULE,
      row.entered_at,
      row.source_change_document_id,
      source,
      row.cause_workflow_id,
      row.cause_depth,
      pointer.release_id,
      pointer.fence,
      now,
      row.anchor_revision,
    ],
  );
}

/**
 * Each armed registration whose instant has arrived fires through the definer.
 * A registration whose firing the database refuses rolls back to its own
 * savepoint and is recorded 'invalid' (fix round F2): it never stops the rest.
 */
async function fireDateRegistrations(
  client: PoolClient,
  scope: WorkflowScope,
  pointer: WorkflowPointer,
  watermark: Watermark,
  now: Date,
  definitions: readonly {
    readonly workflowId: string;
    readonly trigger: ScheduledOnFieldTrigger;
    readonly digest: string;
  }[],
  deferred: WorkflowDateRowDeferred[],
): Promise<number> {
  const scopeKeys = [scope.tenant_id, scope.environment_id];
  const due = await client.query<{
    registration_id: string;
    workflow_id: string;
    record_type: string;
    record_id: string;
    company_id: string;
    cause_workflow_id: string | null;
    cause_depth: number | null;
    late: boolean;
  }>(
    `SELECT registration_id, workflow_id, record_type, record_id, company_id, cause_workflow_id, cause_depth,
            -- Fix round 3 (R1): armed only after its instant had passed, and
            -- not because the identified write itself came after it.
            due_at < derived_at AND (entered_at IS NULL OR entered_at < due_at) AS late
       FROM platform.workflow_date_registrations
      WHERE tenant_id = $1 AND environment_id = $2 AND status = 'armed' AND due_at <= $3
        AND (workflow_id || ' ' || field_id || ' ' || schedule_digest) = ANY($4::text[])
      ORDER BY due_at, registration_id
      LIMIT $5
      FOR UPDATE SKIP LOCKED`,
    [
      ...scopeKeys,
      now,
      definitions.map(
        ({ workflowId, trigger, digest }) =>
          `${workflowId} ${trigger.fieldId} ${digest}`,
      ),
      WORKFLOW_POLL_BATCH_SIZE,
    ],
  );
  let count = 0;
  for (const registration of due.rows) {
    await client.query('SAVEPOINT date_firing');
    try {
      count += await fireDateRegistration(
        client,
        scope,
        pointer,
        watermark,
        now,
        registration,
      );
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT date_firing');
      // X4-check 5: only a value the database refuses is terminal; a lock
      // timeout or any other failure stays armed and is surfaced.
      if (isValueRefusal(error)) {
        try {
          await client.query(
            `UPDATE platform.workflow_date_registrations
                SET status = 'invalid', reason = 'fire.refused', derived_at = $4
              WHERE tenant_id = $1 AND environment_id = $2 AND registration_id = $3
                AND status = 'armed'`,
            [...scopeKeys, registration.registration_id, now],
          );
        } catch (recording) {
          // Fix round 3 (R5): as in derivation, both errors are surfaced.
          await client.query('ROLLBACK TO SAVEPOINT date_firing');
          deferred.push(
            dateRowDeferred(
              'fire',
              registration.workflow_id,
              registration.registration_id,
              recording,
              error,
            ),
          );
        }
      } else {
        deferred.push(
          dateRowDeferred(
            'fire',
            registration.workflow_id,
            registration.registration_id,
            error,
          ),
        );
      }
    }
    await client.query('RELEASE SAVEPOINT date_firing');
  }
  return count;
}

async function fireDateRegistration(
  client: PoolClient,
  scope: WorkflowScope,
  pointer: WorkflowPointer,
  watermark: Watermark,
  now: Date,
  registration: {
    readonly registration_id: string;
    readonly workflow_id: string;
    readonly record_type: string;
    readonly record_id: string;
    readonly company_id: string;
    readonly cause_workflow_id: string | null;
    readonly cause_depth: number | null;
    /** Armed after its instant had passed (R1): marked on the registration. */
    readonly late: boolean;
  },
): Promise<number> {
  const scopeKeys = [scope.tenant_id, scope.environment_id];
  const named = (
    await client.query<{
      occurrence_id: string;
      /** NULL for an engine-written value (fix round F1). */
      event_id: string | null;
      trigger_principal_id: string;
    }>('SELECT * FROM platform.workflow_date_occurrence($1)', [
      registration.registration_id,
    ])
  ).rows[0];
  // The stored value moved or the record left: the next page re-derives it.
  if (!named) return 0;
  await client.query(
    `INSERT INTO platform.workflow_record_dispositions (
         tenant_id, environment_id, occurrence_id, pointer_id, fence, disposition
       ) VALUES ($1, $2, $3, $4, $5, 'CLAIMED')`,
    [...scopeKeys, named.occurrence_id, pointer.pointer_id, pointer.fence],
  );
  const skip = recordStartSkip(registration, registration.workflow_id);
  await client.query(
    `UPDATE platform.workflow_date_registrations
          SET status = 'fired', reason = $4, fired_at = $5
        WHERE tenant_id = $1 AND environment_id = $2 AND registration_id = $3`,
    [
      ...scopeKeys,
      registration.registration_id,
      `${skip ?? 'started'}${registration.late ? '.late' : ''}`,
      now,
    ],
  );
  if (skip) {
    await client.query(
      `INSERT INTO platform.workflow_record_start_skips (
           tenant_id, environment_id, occurrence_id, workflow_id, reason
         ) VALUES ($1, $2, $3, $4, $5)`,
      [...scopeKeys, named.occurrence_id, registration.workflow_id, skip],
    );
    return 0;
  }
  const instance = await client.query<{ instance_id: string }>(
    `INSERT INTO platform.workflow_instances (
         tenant_id, environment_id, instance_id, event_id, workflow_id,
         legal_entity_id, trigger_principal_id, trigger_record_id, record_type,
         creation_occurrence_id, causation_depth
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING instance_id`,
    [
      ...scopeKeys,
      randomUUID(),
      named.event_id,
      registration.workflow_id,
      registration.company_id,
      named.trigger_principal_id,
      registration.record_id,
      registration.record_type,
      named.occurrence_id,
      registration.cause_depth === null ? 0 : registration.cause_depth + 1,
    ],
  );
  return startRun(
    client,
    scope,
    pointer,
    watermark,
    instance.rows[0]!.instance_id,
    registration.workflow_id,
  );
}

interface ConditionPageRow {
  readonly record_id: string;
  readonly company_id: string;
  readonly record_revision: string;
  readonly archived: boolean;
  readonly operands: ConditionValues;
  readonly state_id: string | null;
  readonly status: string | null;
  readonly cursor_revision: string | null;
  readonly cursor_operands: ConditionValues | null;
  readonly cursor_archived: boolean | null;
  readonly next_generation: number | null;
  readonly state_digest: string | null;
  readonly condition_digest: string;
  readonly rearm: string;
  readonly baseline: boolean;
  /** Where the trigger's unbroken activation run began (A7, F10). */
  readonly anchor_at: Date;
}

interface ConditionOccurrence {
  readonly occurrenceId: string;
  readonly generation: number;
  readonly revision: number;
  /** The edge's own committed write (A5): every condition edge has one. */
  readonly eventId: string;
  readonly principalId: string;
  readonly causeWorkflowId: string | null;
  readonly causeDepth: number | null;
}

/** One page of a record's change documents; the replay reads every page (F5). */
const CONDITION_DOCUMENT_PAGE = 512;

/**
 * ADR-0073 A1 conditionOnRecord (X4-CONDITION-TRIGGERS), in the claim
 * transaction (READ COMMITTED: only committed rows and documents are ever
 * read, A1).
 *
 * 1. States of a trigger the active release no longer declares close.
 * 2. For each active, verified condition definition, the definer page returns
 *    the records whose revision, stored operand values or archive state moved
 *    past their state's cursor, or that need a baseline. Each is replayed
 *    forward over every committed change document (`replayCondition`; what no
 *    document explains is a visible gap that never fires) and committed
 *    through `workflow_condition_commit`, which locks the state and the
 *    record, re-checks both, attributes every edge to its own document and
 *    names one occurrence per owed edge.
 * 3. Each occurrence gets its disposition, start skip or run start in the
 *    same transaction: one run per edge.
 */
async function claimConditionStates(
  client: PoolClient,
  scope: WorkflowScope,
  pointer: WorkflowPointer,
  watermark: Watermark,
  deferred: WorkflowDateRowDeferred[],
): Promise<number> {
  const active = (
    await client.query<{
      workflow_id: string;
      condition_digest: string;
      operand_types: Readonly<Record<string, string>>;
    }>('SELECT * FROM platform.workflow_condition_definitions()')
  ).rows;
  await client.query('SELECT platform.workflow_condition_close($1::text[])', [
    active.map(
      ({ workflow_id, condition_digest }) =>
        `${workflow_id} ${condition_digest}`,
    ),
  ]);
  if (!active.length) return 0;
  const definitions = (
    await client.query<{
      workflow_id: string;
      record_type: string;
      condition: { condition: unknown; rearm: unknown };
    }>(
      `SELECT d.workflow_id, d.record_type, d.condition
         FROM platform.workflow_definitions AS d
         JOIN platform.workflow_activation_watermarks AS w USING (tenant_id, environment_id, release_id)
        WHERE d.tenant_id = $1 AND d.environment_id = $2 AND d.release_id = $3 AND d.event_type = $4
          AND w.pointer_id = $5 AND w.fence = $6
          AND w.definition_bindings->d.workflow_id->>'digest' = platform.workflow_definition_digest(d)
          AND w.definition_bindings->d.workflow_id->>'recordType' = d.record_type
          AND w.definition_bindings->d.workflow_id->'condition' = d.condition
        ORDER BY d.workflow_id`,
      [
        scope.tenant_id,
        scope.environment_id,
        pointer.release_id,
        CONDITION_TRUE_EVENT_TYPE,
        pointer.pointer_id,
        pointer.fence,
      ],
    )
  ).rows;
  let count = 0;
  for (const definition of definitions) {
    const types = active.find(
      ({ workflow_id }) => workflow_id === definition.workflow_id,
    )?.operand_types;
    if (!types) continue;
    const trigger = ConditionOnRecordTriggerSchema.parse({
      kind: 'conditionOnRecord',
      triggerVersion: 'v1',
      recordTypeId: definition.record_type,
      condition: definition.condition.condition,
      rearm: definition.condition.rearm,
    });
    const kinds: Record<
      string,
      NonNullable<ReturnType<typeof conditionOperandKind>>
    > = {};
    for (const [fieldId, type] of Object.entries(types)) {
      const kind = conditionOperandKind(type);
      if (kind) kinds[fieldId] = kind;
    }
    const page = await client.query<ConditionPageRow>(
      'SELECT * FROM platform.workflow_condition_page($1, $2)',
      [definition.workflow_id, WORKFLOW_POLL_BATCH_SIZE],
    );
    for (const row of page.rows) {
      // F2/R5 as X4-date: one row's failure never aborts the claim.
      await client.query('SAVEPOINT condition_row');
      try {
        count += await commitConditionRow(
          client,
          scope,
          pointer,
          watermark,
          definition.workflow_id,
          trigger,
          kinds,
          row,
          null,
        );
      } catch (error) {
        await client.query('ROLLBACK TO SAVEPOINT condition_row');
        if (!isValueRefusal(error)) {
          deferred.push(
            conditionRowDeferred(definition.workflow_id, row.record_id, error),
          );
        } else {
          try {
            await commitConditionRow(
              client,
              scope,
              pointer,
              watermark,
              definition.workflow_id,
              trigger,
              kinds,
              row,
              'condition.value-refused',
            );
          } catch (recording) {
            await client.query('ROLLBACK TO SAVEPOINT condition_row');
            deferred.push(
              conditionRowDeferred(
                definition.workflow_id,
                row.record_id,
                recording,
                error,
              ),
            );
          }
        }
      }
      await client.query('RELEASE SAVEPOINT condition_row');
    }
  }
  return count;
}

/**
 * One record: read its committed documents, replay, commit under lock, then
 * dispose of each named occurrence. `refusal` commits the row as 'invalid'
 * with no edge (a value the database refused).
 */
async function commitConditionRow(
  client: PoolClient,
  scope: WorkflowScope,
  pointer: WorkflowPointer,
  watermark: Watermark,
  workflowId: string,
  trigger: ReturnType<typeof ConditionOnRecordTriggerSchema.parse>,
  kinds: ConditionKinds,
  row: ConditionPageRow,
  refusal: string | null,
): Promise<number> {
  const scopeKeys = [scope.tenant_id, scope.environment_id];
  const revision = Number(row.record_revision);
  const cursor =
    row.baseline ||
    row.cursor_revision === null ||
    row.cursor_operands === null ||
    row.cursor_archived === null
      ? null
      : {
          revision: Number(row.cursor_revision),
          values: row.cursor_operands,
          archived: row.cursor_archived,
        };
  let outcome: unknown;
  if (refusal !== null) {
    outcome = {
      edges: [],
      gaps: [],
      truth: null,
      status: 'invalid',
      reason: refusal,
    };
  } else {
    // F5: every page, forward from the cursor (a baseline: from revision 0).
    const documents: ConditionDocument[] = [];
    let after: { revision: string; id: string } | null = null;
    for (;;) {
      const page: readonly {
        revision: string;
        change_document_id: string;
        recorded_at: Date;
        writer_xid: string | null;
        creation: boolean;
        changes: Readonly<Record<string, { old: unknown; new: unknown }>>;
      }[] = (
        await client.query(
          'SELECT * FROM platform.workflow_condition_documents($1, $2, $3, $4, $5, $6)',
          [
            workflowId,
            row.record_id,
            row.company_id,
            after ? after.revision : cursor ? cursor.revision : 0,
            after ? after.id : null,
            revision,
          ],
        )
      ).rows;
      for (const document of page)
        documents.push({
          revision: Number(document.revision),
          changeDocumentId: document.change_document_id,
          recordedAt: document.recorded_at,
          writerXid: document.writer_xid,
          creation: document.creation,
          changes: Object.fromEntries(
            Object.entries(document.changes).map(([fieldId, change]) => [
              fieldId,
              {
                old: conditionDocumentState(change.old),
                new: conditionDocumentState(change.new),
              },
            ]),
          ),
        });
      const last = page.at(-1);
      if (!last || page.length < CONDITION_DOCUMENT_PAGE) break;
      after = { revision: last.revision, id: last.change_document_id };
    }
    const replay = replayCondition({
      predicate: trigger.condition,
      kinds,
      rearm: trigger.rearm,
      cursor,
      current: { revision, values: row.operands, archived: row.archived },
      documents,
      activatedAt: row.anchor_at,
      nextGeneration: row.next_generation ?? 0,
    });
    outcome = {
      edges: replay.edges,
      gaps: replay.gaps,
      truth: replay.truth,
      status: replay.refused ? 'invalid' : 'watching',
      reason: replay.refused ? 'condition.value-refused' : null,
    };
  }
  const prior =
    row.state_id === null
      ? null
      : {
          stateId: row.state_id,
          cursorRevision: Number(row.cursor_revision),
          cursorOperands: row.cursor_operands,
          nextGeneration: row.next_generation,
          conditionDigest: row.state_digest,
          status: row.status,
        };
  const committed = (
    await client.query<{
      result: {
        committed: boolean;
        occurrences?: readonly ConditionOccurrence[];
      };
    }>(
      'SELECT platform.workflow_condition_commit($1, $2, $3, $4, $5, $6) AS result',
      [
        workflowId,
        row.record_id,
        row.company_id,
        prior && JSON.stringify(prior),
        JSON.stringify({
          conditionDigest: row.condition_digest,
          revision,
          operands: row.operands,
          archived: row.archived,
          baseline: row.baseline,
        }),
        JSON.stringify(outcome),
      ],
    )
  ).rows[0]!.result;
  // A newer write won the lock: the next poll replays from the same cursor.
  if (!committed.committed) return 0;
  let count = 0;
  for (const occurrence of committed.occurrences ?? []) {
    await client.query(
      `INSERT INTO platform.workflow_record_dispositions (
           tenant_id, environment_id, occurrence_id, pointer_id, fence, disposition
         ) VALUES ($1, $2, $3, $4, $5, 'CLAIMED')`,
      [
        ...scopeKeys,
        occurrence.occurrenceId,
        pointer.pointer_id,
        pointer.fence,
      ],
    );
    const cause = {
      cause_workflow_id: occurrence.causeWorkflowId,
      cause_depth: occurrence.causeDepth,
    };
    // F6: the live-record check before a run starts (the record is locked
    // FOR SHARE by the commit, at the archive state it re-checked); A6: the
    // existing loop bound for the write's own cause.
    const skip = row.archived
      ? 'record-archived'
      : recordStartSkip(cause, workflowId);
    if (skip) {
      await client.query(
        `INSERT INTO platform.workflow_record_start_skips (
             tenant_id, environment_id, occurrence_id, workflow_id, reason
           ) VALUES ($1, $2, $3, $4, $5)`,
        [...scopeKeys, occurrence.occurrenceId, workflowId, skip],
      );
      continue;
    }
    const instance = await client.query<{ instance_id: string }>(
      `INSERT INTO platform.workflow_instances (
           tenant_id, environment_id, instance_id, event_id, workflow_id,
           legal_entity_id, trigger_principal_id, trigger_record_id, record_type,
           creation_occurrence_id, causation_depth
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING instance_id`,
      [
        ...scopeKeys,
        randomUUID(),
        occurrence.eventId,
        workflowId,
        row.company_id,
        occurrence.principalId,
        row.record_id,
        trigger.recordTypeId,
        occurrence.occurrenceId,
        occurrence.causeDepth === null ? 0 : occurrence.causeDepth + 1,
      ],
    );
    count += await startRun(
      client,
      scope,
      pointer,
      watermark,
      instance.rows[0]!.instance_id,
      workflowId,
    );
  }
  return count;
}

/** One condition row an operational failure deferred (retried next poll). */
export class WorkflowConditionRowDeferred extends WorkflowDateRowDeferred {
  constructor(
    workflowId: string,
    recordId: string,
    sqlState: string | undefined,
    cause: unknown,
    refusalSqlState: string | undefined = undefined,
  ) {
    super('condition', workflowId, recordId, sqlState, cause, refusalSqlState);
    this.message = `workflow condition deferred for ${workflowId} ${recordId}: SQLSTATE ${sqlState ?? 'none'}${
      refusalSqlState === undefined
        ? ''
        : ` recording refusal ${refusalSqlState}`
    }`;
    this.name = 'WorkflowConditionRowDeferred';
  }
}

function conditionRowDeferred(
  workflowId: string,
  recordId: string,
  error: unknown,
  refused?: unknown,
): WorkflowConditionRowDeferred {
  const row =
    refused === undefined
      ? new WorkflowConditionRowDeferred(
          workflowId,
          recordId,
          sqlState(error),
          error,
        )
      : new WorkflowConditionRowDeferred(
          workflowId,
          recordId,
          sqlState(error),
          new AggregateError([refused, error], 'recording a refusal failed'),
          sqlState(refused),
        );
  // Surfaced with its SQLSTATE and ids only (never a value or a message).
  console.error('WORKFLOW_CONDITION_ROW_DEFERRED', {
    workflowId,
    recordId,
    sqlState: row.sqlState ?? null,
    refusalSqlState: row.refusalSqlState ?? null,
  });
  return row;
}

/**
 * ADR-0073 A1 "Loops": a creation that a run of the same workflow caused
 * starts nothing, and a chain deeper than three starts nothing. A write by a
 * person has no cause and starts at depth 0.
 */
export function recordStartSkip(
  cause: {
    readonly cause_workflow_id: string | null;
    readonly cause_depth: number | null;
  },
  workflowId: string,
): 'self-caused' | 'depth-exceeded' | null {
  const depth = cause.cause_depth === null ? 0 : cause.cause_depth + 1;
  return cause.cause_workflow_id === workflowId
    ? 'self-caused'
    : depth > WORKFLOW_MAX_CAUSATION_DEPTH
      ? 'depth-exceeded'
      : null;
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validReceipt(event: ReceiptCandidate): boolean {
  const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return [
    event.event_id,
    event.receipt_id,
    event.legal_entity_id,
    event.trigger_principal_id,
  ].every((id) => id !== null && uuid.test(id));
}

export async function withWorkflowTransaction<T>(
  pool: Pool,
  scope: WorkflowScope,
  run: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let failure: Error | undefined;
  try {
    await client.query('BEGIN');
    await assertWorkerRole(client);
    await client.query(
      `SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true)`,
      [scope.tenant_id, scope.environment_id],
    );
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollback) {
      failure = new AggregateError(
        [error, rollback],
        'workflow rollback failed',
      );
      throw failure;
    }
    throw error;
  } finally {
    client.release(failure);
  }
}

async function assertWorkerRole(client: PoolClient): Promise<void> {
  const role = await client.query<{ safe: boolean }>(
    `SELECT session_user = 'north_star_workflow_worker'
        AND current_user = session_user AND NOT (rolsuper OR rolbypassrls) AS safe
       FROM pg_roles WHERE rolname = current_user`,
  );
  if (!role.rows[0]?.safe)
    throw new Error('Workflow scheduler requires the scoped worker login');
}

export async function lockWorkflowPointer(
  client: PoolClient,
): Promise<WorkflowPointer | null> {
  return (
    (
      await client.query<WorkflowPointer>(
        'SELECT * FROM platform.workflow_lock_pointer()',
      )
    ).rows[0] ?? null
  );
}

export async function verifiedWorkflowWatermark(
  client: PoolClient,
  scope: WorkflowScope,
  pointer: WorkflowPointer,
): Promise<Watermark | null> {
  return (
    (
      await client.query<Watermark>(
        `SELECT release_root, definition_bindings, captured_at FROM platform.workflow_activation_watermarks
      WHERE tenant_id = $1 AND environment_id = $2 AND pointer_id = $3 AND fence = $4 AND release_id = $5
        AND verified_approval_binding`,
        [
          scope.tenant_id,
          scope.environment_id,
          pointer.pointer_id,
          pointer.fence,
          pointer.release_id,
        ],
      )
    ).rows[0] ?? null
  );
}
