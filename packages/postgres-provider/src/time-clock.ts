/**
 * TIME-CLOCK slice 1: the provider half of `time.entry/v1`.
 *
 * - The record-page Task path: a registered capability executor behind the
 *   operation gateway (the gateway checks the operation, read-back and company
 *   permissions first; `platform.time_apply` checks clock in's again in SQL).
 * - The Time list: a read model over `platform.time_entries_for_record`.
 * - The person's own clock (A1): `myOpenEntries` and `ownClockOut`, a platform
 *   call that takes the person from the trusted request context. It never goes
 *   through the record type's operation permission and adds no general skip of
 *   the gateway's authorization: it is its own entry point, with the release,
 *   the fence, a catalogued operation (the clock-out of the entry's own block,
 *   chosen in SQL from the pinned catalog), the actor envelope and the four
 *   trust rows. Its reply carries nothing read from a record the person may no
 *   longer see.
 */
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import {
  TIME_CAPABILITY,
  TIME_ENTRIES_READ_BINDING,
} from '@north-star/canonical-model';

import {
  endedAs,
  RUNNING_CLOCK_MARKS,
} from '../../canonical-model/src/record-fact.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  authorizeCurrentPolicy,
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
} from '../../runtime/src/request-runtime-view.js';
import {
  OPERATION_BOUNDARY_PERMISSION_ID,
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_RESULT_VERSION,
  type RegisteredCapabilityOperationAuthorization as Authorization,
  type RegisteredCapabilityOperationAuthorizationRequest as Preparation,
  type RegisteredCapabilityOperationExecutionRequest as Execution,
  type RegisteredCapabilityOperationExecutor,
  type SemanticOperationResultEnvelope,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
  type SemanticQueryReadModelExecutor,
} from '../../runtime/src/semantic-query-gateway.js';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import { PROJECTION_FAMILY_IDS } from '@north-star/compiler';
import type {
  PostgresCapabilityOperationExecutorContext,
  PostgresCapabilityOperationExecutorFactory,
} from './capability-operation-executor-factory.js';
import { overStagesOf } from '../../canonical-model/src/clock-stages.js';
import { firstStageOf } from './first-stage.js';
import type {
  ClockOpenWork,
  ClockStageRule,
} from '../../canonical-model/src/time-clock.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  withIdempotentRecordWrite,
  withRecordWrite,
} from './record-writer-transaction.js';
import {
  withIdempotentTransaction,
  withTrustedRequestRead,
} from './request-context.js';
import type { TrustedActorEnvelopeIssuer } from './trust/trusted-actor-envelope.js';

const object = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

function refused(
  reason = 'timeClock.endpointUnavailable',
  /** TIME-RULES-1: who approved the hours, and when; what is not answered. */
  { said, missing }: Partial<Pick<WriterResult, 'said' | 'missing'>> = {},
): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
    ...(said !== undefined && { said }),
    ...(missing !== undefined && { missing }),
  });
}

export interface TimeClockDecision {
  readonly entryId: string;
  readonly revision: number;
  readonly state: 'open' | 'closed';
  readonly startedAt: string;
  readonly endedAt: string | null;
  readonly seconds: number | null;
  readonly workDay: string;
  readonly personName: string | null;
  /** TIME-RULES-1: a break that began or ended, or what was filled in. */
  readonly act?: string;
  readonly at?: string;
}

type WriterResult = TimeClockDecision & {
  readonly refused?: string;
  readonly said?: unknown;
  readonly missing?: readonly string[];
  readonly changeDocumentId: string;
  readonly domainEventId: string;
  readonly invocationId: string;
  readonly outboxId: string;
};

export function timeClockDecision(
  result: TimeClockDecision,
): Record<string, ImmutableJsonValue> {
  return {
    entryId: result.entryId,
    revision: result.revision,
    state: result.state,
    startedAt: result.startedAt,
    endedAt: result.endedAt,
    seconds: result.seconds,
    workDay: result.workDay,
    personName: result.personName,
    ...(result.act && { act: result.act }),
    ...(result.at && { at: result.at }),
  };
}

/**
 * The writer's input: the record and the command's arguments, passed through
 * unfiltered. The closed key list per command is the writer's (C1): SQL is the
 * one authority that refuses a client-supplied instant.
 */
export function timeClockCommand(
  input: unknown,
): Record<string, ImmutableJsonValue> | null {
  if (!object(input) || typeof input.recordId !== 'string') return null;
  if (Object.keys(input).some((k) => k !== 'recordId' && k !== 'arguments'))
    return null;
  const args = input.arguments ?? {};
  if (!object(args)) return null;
  return {
    ...(args as Record<string, ImmutableJsonValue>),
    recordId: input.recordId,
  };
}

interface LabourRateResult {
  readonly lineId: string;
  readonly effectiveFrom: string;
}
/** The added line's ID and date only: the rate is never echoed back. */
function labourRateDecision(
  result: LabourRateResult,
): Record<string, ImmutableJsonValue> {
  return { lineId: result.lineId, effectiveFrom: result.effectiveFrom };
}

/** The pressing person's own open entry on this record and block, if any. */
export async function openEntryHere(
  client: PoolClient,
  releaseId: string,
  blockId: string,
  recordId: string,
): Promise<{
  readonly entryId: string;
  readonly revision: number;
  readonly startedAt: string;
} | null> {
  const mine = await client.query<{
    mine: {
      readonly entries: readonly {
        readonly entryId: string;
        readonly revision: number;
        readonly recordId: string;
        readonly blockId: string;
        readonly startedAt: string;
      }[];
    } | null;
  }>('SELECT platform.time_my_open_entries($1) AS mine', [releaseId]);
  return (
    mine.rows[0]?.mine?.entries.find(
      (entry) => entry.recordId === recordId && entry.blockId === blockId,
    ) ?? null
  );
}

class TimeCapabilityExecutor implements RegisteredCapabilityOperationExecutor {
  readonly capabilityId = TIME_CAPABILITY;
  private readonly prepared = new WeakMap<Authorization, Preparation>();
  constructor(
    private readonly service: PostgresCapabilityOperationExecutorContext,
  ) {}

  async prepareAuthorization(request: Preparation): Promise<Authorization> {
    const binding = request.definition.timeClock;
    const input = request.input;
    if (
      !binding ||
      binding.bindingVersion !== 'time.entry/v1' ||
      !object(input) ||
      // No record revision: clocking changes no record field.
      Object.hasOwn(input, 'expectedRevision') ||
      !timeClockCommand(input) ||
      request.readBackDefinition.sourceEntityId !== binding.entityId ||
      request.readBackDefinition.queryType !== 'get'
    )
      return refused('timeClock.inputRefused');
    const storage = this.service.projection(PROJECTION_FAMILY_IDS.storageTarget)
      .payload as StorageTargetPayloadV1;
    const entity = storage.entities.find(
      (entry) =>
        entry.entityId === binding.entityId && entry.lifecycle === 'active',
    );
    if (!entity || !/^[a-z_][a-z0-9_]{0,62}$/u.test(entity.physicalTableName))
      return refused();
    // Discovery of the record's company for the gateway's company checks;
    // the writer reads it again under lock. Archived records are found: clock
    // out still works on them, and clock in refuses them in SQL (C13).
    const scope = await withRecordWrite(
      this.service.pool,
      request.context,
      (client) =>
        withModuleRuntimeRole(client, async () => {
          const owner = await client.query<{ company: string | null }>(
            `SELECT ${entity.legalEntity ? 'legal_entity_id' : 'NULL::uuid'} AS company
           FROM north_star_module."${entity.physicalTableName}" WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
            [
              request.context.tenantId,
              request.context.environmentId,
              input.recordId,
            ],
          );
          return owner.rows[0] ?? refused();
        }),
    );
    const queryScope = request.readBackDefinition.legalEntityScope;
    if (Boolean(scope.company) !== Boolean(queryScope)) return refused();
    const authorization: Authorization = Object.freeze({
      decisionInput: scope.company
        ? { legalEntityId: scope.company }
        : Object.freeze({}),
      legalEntityReadScopeIds: scope.company ? [scope.company] : [],
      readBackArguments: {
        recordId: input.recordId as string,
        ...(queryScope && scope.company
          ? {
              [queryScope.operand.parameterId]:
                queryScope.cardinality === 'exactlyOne'
                  ? scope.company
                  : [scope.company],
            }
          : {}),
      },
    });
    this.prepared.set(authorization, request);
    return authorization;
  }

  /** LOOSE-ENDS-271: the stages of the record, and of the one it is a line of,
   * at which the work is over; the writer asks them under its locks. */
  #over(view: RequestRuntimeView, entityId: string): readonly ClockStageRule[] {
    const { entities, relations } = this.service.projection(
      PROJECTION_FAMILY_IDS.storageTarget,
    ).payload as StorageTargetPayloadV1;
    const parent = relations.find(
      (link) =>
        link.sourceEntityId === entityId &&
        link.ownership === 'parentScopedChild',
    )?.targetEntityId;
    const operations = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    );
    const { surfaces } = view.projections.surface.payload as {
      readonly surfaces?: unknown;
    };
    return [entityId, ...(parent ? [parent] : [])].flatMap(
      (type) =>
        overStagesOf(operations, surfaces, type, (stateFieldId) =>
          firstStageOf(
            entities.find(({ entityId: id }) => id === type),
            stateFieldId,
          ),
        ) ?? [],
    );
  }

  /**
   * OPENED-FILLS-1: whether work that belongs to the record is open, where the
   * owner says that time then goes on it. Read in the clock's own transaction;
   * one opened in that same moment is not waited for.
   */
  async #workOpen(
    client: PoolClient,
    rule: ClockOpenWork,
    recordId: string,
  ): Promise<boolean> {
    const { entities, relations } = this.service.projection(
      PROJECTION_FAMILY_IDS.storageTarget,
    ).payload as StorageTargetPayloadV1;
    const line = entities.find((one) => one.entityId === rule.entityId);
    const link = relations.find(
      (one) =>
        one.sourceEntityId === rule.entityId &&
        one.relationId === rule.relationId,
    );
    const stage =
      line?.columns.find((one) => one.canonicalFieldId === rule.stateFieldId)
        ?.physicalName ??
      line?.derivedStateFields.find((one) => one.fieldId === rule.stateFieldId)
        ?.physicalName;
    const names = [
      line?.physicalTableName,
      link?.relationColumn.physicalName,
      stage,
    ].map((name) =>
      name !== undefined && /^[a-z_][a-z0-9_]{0,62}$/u.test(name)
        ? `"${name}"`
        : refused(),
    );
    const [table, parent, state] = names as [string, string, string];
    const { rowCount } = await withModuleRuntimeRole(client, () =>
      client.query(
        `SELECT 1 FROM north_star_module.${table}
          WHERE tenant_id = north_star_internal.trusted_tenant_id()
            AND environment_id = north_star_internal.trusted_environment_id()
            AND ${parent} = $1::uuid AND archived_at IS NULL
            AND ${state}::text = ANY($2::text[]) LIMIT 1`,
        [recordId, rule.stateIds],
      ),
    );
    return rowCount === 1;
  }

  async execute(request: Execution): Promise<SemanticOperationResultEnvelope> {
    const prepared = this.prepared.get(request.authorization);
    this.prepared.delete(request.authorization);
    const binding = request.definition.timeClock;
    const command = timeClockCommand(request.input);
    if (
      !prepared ||
      !binding ||
      !command ||
      prepared.context !== request.context ||
      prepared.view !== request.view ||
      prepared.definition !== request.definition ||
      prepared.input !== request.input ||
      prepared.inputDigest !== request.inputDigest ||
      prepared.readBackDefinition !== request.readBackDefinition
    )
      return refused();
    const actor = await this.service.actorIssuer.issue(request.context);
    const over =
      binding.operation === 'clockIn'
        ? JSON.stringify(this.#over(request.view, binding.entityId))
        : null;
    const result = await withIdempotentRecordWrite(
      this.service.pool,
      request.context,
      async (client) => {
        if (
          binding.operation === 'clockIn' &&
          binding.openWork &&
          (await this.#workOpen(
            client,
            binding.openWork,
            command.recordId as string,
          )) &&
          // Their clock runs here already: the writer answers, and a press
          // sent twice gets its first answer.
          !(await openEntryHere(
            client,
            request.view.release.releaseId,
            binding.blockId,
            command.recordId as string,
          ))
        )
          return refused('timeClock.workOpen');
        if (over !== null)
          await client.query(
            "SELECT set_config('north_star.clock_over',$1,true)",
            [over],
          );
        return (
          await client.query<{ result: WriterResult }>(
            // LABOUR-COST-2: Add a pay rate appends a rate line; the rate
            // writer checks the add permission and the rate read in SQL.
            binding.operation === 'setRate'
              ? 'SELECT platform.labour_rate_apply($1,$2,$3,$4,$5,$6) AS result'
              : 'SELECT platform.time_apply($1,$2,$3,$4,$5,$6) AS result',
            [
              request.view.release.releaseId,
              request.view.pointer.fence,
              request.definition.operationId,
              request.idempotencyKey,
              command,
              {
                ...actor.actor,
                requestId: actor.requestId,
                channel: request.channel,
                policyVersion: request.policyVersion,
              },
            ],
          )
        ).rows[0]!.result;
      },
    );
    if (result.refused) return refused(result.refused, result);
    let record: SemanticOperationResultEnvelope['readBack'] = null;
    try {
      const read = await this.service.queryGateway.invoke(request.view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: request.readBackDefinition.queryId,
        arguments: request.authorization.readBackArguments,
      });
      if (
        read.outcome === 'exact' &&
        read.records[0]?.recordId === command.recordId
      )
        record = read.records[0]!;
    } catch (error) {
      if (!(error instanceof SemanticQueryPolicyDeniedError)) throw error;
    }
    return {
      kind: 'semanticOperationResult',
      schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
      operationId: request.definition.operationId,
      outcome: 'succeeded',
      readBack: record,
      capabilityResult:
        binding.operation === 'setRate'
          ? labourRateDecision(result as unknown as LabourRateResult)
          : timeClockDecision(result),
      trust: {
        changeDocumentId: result.changeDocumentId,
        domainEventId: result.domainEventId,
        invocationId: result.invocationId,
        outboxId: result.outboxId,
      },
      unsupportedReason: null,
    };
  }
}

export const TIME_CAPABILITY_EXECUTOR_FACTORY: PostgresCapabilityOperationExecutorFactory =
  {
    capabilityId: TIME_CAPABILITY,
    verificationRefusal: {
      code: 'SEMANTIC_OPERATION_INPUT_INVALID',
      reason: 'timeClock.inputRefused',
    },
    create: (service) => new TimeCapabilityExecutor(service),
  };

export interface TimeEntryRow {
  readonly entryId: string;
  readonly revision: number;
  readonly state: 'open' | 'closed';
  readonly principalId: string;
  readonly personName: string;
  readonly workerEntityId: string;
  readonly workerRecordId: string;
  readonly workDay: string;
  readonly zone: string | null;
  readonly startedAt: string;
  readonly endedAt: string | null;
  readonly seconds: number | null;
  /** `stated`: a person's word, not the clock's (CLOCK-FIX-1). */
  readonly startSource: 'clock' | 'stated';
  readonly endSource: 'clock' | 'stated' | null;
  /** When somebody last corrected or added it; absent on clocked time. */
  readonly statedAt?: string;
  /** TIME-NOTES-1: what the person typed at clock out; null when nothing. */
  readonly note: string | null;
  readonly marks: readonly string[];
  /** TIME-RULES-1 (`time_told`): each only where there is something to tell. */
  readonly breakSeconds?: number;
  readonly breaks?: readonly { readonly from: number; readonly to?: number }[];
  readonly onBreakSince?: string;
  readonly breakRule?: {
    readonly afterSeconds: number;
    readonly offSeconds: number;
  };
  readonly breakBack?: boolean;
  readonly said?: Readonly<Record<string, string>>;
  readonly owed?: readonly string[];
  readonly approved?: { readonly by: string; readonly at: string };
}

/**
 * The Time list read: the base get answers the record under the viewer's
 * company scope; the entries are added as one metric value. The company is the
 * scope the gateway already admitted, and SQL filters on it again (C4).
 */
export function timeEntriesReadModel(
  pool: Pool,
): SemanticQueryReadModelExecutor {
  return async ({ view, definition, result, arguments: args }) => {
    if (result.outcome !== 'exact') return result;
    const row = result.records[0];
    const binding = definition.readModel;
    const scope = definition.legalEntityScope;
    const company =
      scope && object(args) ? args[scope.operand.parameterId] : null;
    const companyId = Array.isArray(company) ? company[0] : company;
    if (
      !row ||
      result.records.length !== 1 ||
      binding?.binding !== TIME_ENTRIES_READ_BINDING ||
      !binding.resultFields.entries ||
      definition.queryType !== 'get' ||
      (scope && typeof companyId !== 'string')
    )
      throw new Error('timeClock.invalidEntriesBinding');
    const entries = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<{ entries: ImmutableJsonValue }>(
            'SELECT platform.time_entries_for_record($1,$2,$3,$4,$5) AS entries',
            [
              view.release.releaseId,
              definition.permissionId,
              definition.sourceEntityId,
              row.recordId,
              typeof companyId === 'string' ? companyId : null,
            ],
          )
        ).rows[0]!.entries,
    );
    // FACTS-1: a clock left running on a record that is over is said here, so
    // the record's Time list and the person's own list both show it.
    const ended = endedAs(
      parsePinnedOperationCatalog(view.projections.operation.payload),
      definition.sourceEntityId,
      row.values,
    );
    const said =
      ended && Array.isArray(entries)
        ? (entries as unknown as readonly TimeEntryRow[]).map((entry) =>
            entry.state === 'open'
              ? {
                  ...entry,
                  marks: [...entry.marks, RUNNING_CLOCK_MARKS[ended]],
                }
              : entry,
          )
        : entries;
    return {
      ...result,
      records: [
        {
          ...row,
          values: {
            ...row.values,
            [binding.resultFields.entries]:
              said as unknown as ImmutableJsonValue,
          },
        },
      ],
    };
  };
}

export interface TimeClockOpenEntry {
  readonly entryId: string;
  readonly revision: number;
  readonly entityId: string;
  readonly recordId: string;
  readonly blockId: string;
  /** CLOCK-FIX-1: the clock of the person's whole day, not of a job. */
  readonly day?: boolean;
  readonly companyId: string | null;
  readonly startedAt: string;
  /** TIME-RULES-1: what is still to be filled in on it. */
  readonly owed?: readonly string[];
  /** TIME-RULES-1: since when this person is on a break. */
  readonly onBreakSince?: string;
  /** The zone of the company calendar that dated the entry. */
  readonly zone: string | null;
  readonly stale: boolean;
  /** The record's title when the viewer can still read it; otherwise null. */
  readonly title: string | null;
}

export interface TimeClockMine {
  readonly name: string | null;
  readonly flagOpenAfterHours: number | null;
  readonly entries: readonly TimeClockOpenEntry[];
}

/** One of the viewer's own entries, as its record's Time list answers it. */
export interface MyTimeRow extends TimeEntryRow {
  readonly entityId: string;
  readonly recordId: string;
  readonly companyId: string | null;
  readonly title: string | null;
}

export interface MyTime {
  readonly rows: readonly MyTimeRow[];
  /** Of the latest entries, how many sit on a record that is archived; said
   * only where the same read, archived records included, answers the viewer. */
  readonly archived: number;
  /** Of the latest entries, how many sit where the viewer may not read time. */
  readonly hidden: number;
  /** Older entries exist beyond the latest ones looked at. */
  readonly more: boolean;
  /** CLOCK-FIX-1: the viewer's days, newest first; absent without any. */
  readonly days?: readonly MyDay[];
}

/** CLOCK-FIX-1: one day of the viewer, and how much of it was on jobs. */
export interface MyDay extends MyTimeRow {
  /** Up to now while the day still runs. */
  readonly daySeconds: number;
  /** Null: not worked out, because not every entry of it is known here. */
  readonly jobSeconds: number | null;
}

/** Where one of the viewer's own latest entries sits, and when it ran. */
interface OwnEntry {
  readonly entryId: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly companyId: string | null;
  readonly day: boolean;
  readonly startedAt: string;
  readonly endedAt: string | null;
  readonly breakSeconds?: number;
}

/**
 * CLOCK-FIX-1: the days among a person's latest entries, each with the time of
 * their jobs that falls inside it, so the rest is the day's time on no job. A
 * day is one entry, not a date: a night shift stays whole. It is not worked
 * out where an entry that may lie inside it is not the viewer's to read, or is
 * older than what was looked at; the page says so.
 */
export function daysOf(
  days: readonly MyTimeRow[],
  entries: readonly OwnEntry[],
  read: ReadonlySet<string>,
  more: boolean,
  now: string,
): MyDay[] {
  const jobs = entries
    .filter((entry) => !entry.day)
    .toSorted((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  return days.map((day) => {
    const from = Date.parse(day.startedAt);
    const to = Math.max(from, Date.parse(day.endedAt ?? now));
    let known = !more || jobs.some((job) => Date.parse(job.startedAt) <= from);
    let covered = from;
    let onJobs = 0;
    for (const job of jobs) {
      const start = Math.max(covered, Date.parse(job.startedAt));
      const end = Math.min(to, Date.parse(job.endedAt ?? now));
      if (end <= start) continue;
      if (!read.has(job.entryId)) known = false;
      // TIME-RULES-1: a break is time on no job.
      onJobs += Math.max(0, end - start - (job.breakSeconds ?? 0) * 1000);
      covered = end;
    }
    return {
      ...day,
      daySeconds: Math.floor((to - from) / 1000) - (day.breakSeconds ?? 0),
      jobSeconds: known ? Math.floor(onJobs / 1000) : null,
    };
  });
}
/** One less than the SQL limit: the extra key only says there are more. */
const MY_TIME_ENTRIES = 40;
/** Records read at once, so one page never takes the whole pool. */
const MY_TIME_READS = 4;

export type TimeClockOwnClockOutResult =
  | { readonly refused: string }
  | (TimeClockDecision & { readonly invocationId: string });

/** One pay-rate line of the rate list, as SQL answers it to a holder. */
export interface PayRateRow {
  readonly lineId: string;
  readonly workerEntityId: string;
  readonly workerRecordId: string;
  /** The person's linked sign-in name; null when they never had one. */
  readonly personName: string | null;
  readonly effectiveFrom: string;
  readonly rate: string;
  readonly currency: string;
  readonly addedBy: string;
  readonly state: 'inForce' | 'later' | 'earlier' | 'corrected';
}

/** CLOCK-FIX-1: one entry that was put right, every version of it. */
export interface CorrectedEntry {
  readonly entryId: string;
  readonly removed: boolean;
  readonly personName: string;
  readonly revisions: readonly {
    readonly revision: number;
    readonly cause:
      | 'clockIn'
      | 'clockOut'
      | 'correct'
      | 'add'
      | 'void'
      | 'breakStart'
      | 'breakEnd';
    readonly breakSeconds?: number;
    readonly breakBack?: boolean;
    readonly startedAt: string;
    readonly endedAt: string | null;
    readonly seconds: number | null;
    readonly reason: string | null;
    readonly by: string;
    readonly at: string;
    readonly zone: string | null;
  }[];
}

export interface TimeClockGateway {
  /**
   * CLOCK-FIX-1: what was corrected, added or removed on one record, to
   * whoever may see its time; null when the viewer may not. The permission is
   * the release's own Time list permission, never one a request names.
   */
  corrections(
    view: RequestRuntimeView,
    input: {
      readonly entityId: string;
      readonly recordId: string;
      readonly companyId: string | null;
    },
  ): Promise<{
    /** The zone added time is read in now. */
    readonly zone: string | null;
    readonly corrected: readonly CorrectedEntry[];
  } | null>;
  /**
   * LABOUR-COST-2: the pay rates of the record's company, or null when the
   * viewer may not read them. SQL decides (labour's own gate) and reads the
   * company from the record. A page read of its own: rates never ride a
   * record, a query result, a Task read-back or an AI tool.
   */
  payRates(
    view: RequestRuntimeView,
    input: { readonly entityId: string; readonly recordId: string },
  ): Promise<readonly PayRateRow[] | null>;
  /** The viewer's own open entries; the person comes from the request context. */
  myOpenEntries(view: RequestRuntimeView): Promise<TimeClockMine>;
  /**
   * TIME-NOTES-1: the viewer's own latest entries, newest first. Every row
   * comes from its record's own Time list read through the query gateway, so
   * it shows only what that list would show this viewer.
   */
  myTime(view: RequestRuntimeView): Promise<MyTime>;
  /** A1: close the viewer's own open entry, whatever they can read now. */
  ownClockOut(
    view: RequestRuntimeView,
    input: {
      readonly entryId: string;
      readonly entryRevision: number;
      readonly note?: string | null;
      /** CLOCKS-1: ending the day, yes, the clock on a job ends with it. */
      readonly jobToo?: boolean;
      /** TIME-RULES-1: only the break ends; the clock runs on. */
      readonly breakOnly?: boolean;
      readonly idempotencyKey?: string;
    },
  ): Promise<TimeClockOwnClockOutResult>;
}

/**
 * The record's own words: a display value, else its first plain text value
 * (never an identifier such as a choice option).
 */
function recordWords(
  record: {
    readonly displayValues?: Readonly<Record<string, unknown>>;
    readonly values: Readonly<Record<string, unknown>>;
  },
  /** The type's own name field: a line is not called by its number. */
  nameField: string | null,
): string | null {
  const words = (value: unknown): value is string =>
    typeof value === 'string' &&
    value.trim().length > 0 &&
    !/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:/u.test(value) &&
    !UUID.test(value);
  const named = nameField
    ? (record.displayValues?.[nameField] ?? record.values[nameField])
    : null;
  if (words(named)) return named;
  return (
    Object.values(record.displayValues ?? {}).find(words) ??
    Object.values(record.values).find(words) ??
    null
  );
}

/**
 * LINE-HOST-1: the field a type's records are found and called by, as its one
 * active lookup declares it (the record page reads the same).
 */
export function nameFieldOf(
  view: RequestRuntimeView,
  entityId: string,
): string | null {
  const lookups = (
    (view.projections.query.payload as { queries?: readonly NameLookup[] })
      .queries ?? []
  ).filter(
    (query) =>
      query.lifecycle === 'active' &&
      query.queryType === 'resolve' &&
      query.tier === 'q0' &&
      query.sourceEntityId === entityId,
  );
  const keys = lookups.length === 1 ? lookups[0]!.resolveMatchKeys : undefined;
  return (
    [...(keys ?? [])].sort(
      (left, right) =>
        Number(right.authority === 'advisory') -
          Number(left.authority === 'advisory') ||
        left.orderKey - right.orderKey,
    )[0]?.fieldId ?? null
  );
}
interface NameLookup {
  readonly lifecycle?: string;
  readonly queryType?: string;
  readonly tier?: string;
  readonly sourceEntityId?: string;
  readonly resolveMatchKeys?: readonly {
    readonly fieldId: string;
    readonly authority: string;
    readonly orderKey: number;
  }[];
}

interface TimeListQuery {
  readonly queryId: string;
  readonly sourceEntityId: string;
  readonly lifecycle?: string;
  readonly readModel?: {
    readonly binding: string;
    readonly resultFields: { readonly entries?: string };
  };
  readonly legalEntityScope?: {
    readonly cardinality: string;
    readonly operand: { readonly parameterId: string };
  };
}

export function createTimeClockGateway(options: {
  readonly pool: Pool;
  readonly actorIssuer: TrustedActorEnvelopeIssuer;
  readonly policy: (view: RequestRuntimeView) => Promise<CurrentPolicyGateway>;
  readonly queryGateway: SemanticQueryGateway;
}): TimeClockGateway {
  const { pool, actorIssuer, policy, queryGateway } = options;
  /** A title only through the ordinary read, so a lost grant shows none. */
  const titleOf = async (
    view: RequestRuntimeView,
    entry: Omit<TimeClockOpenEntry, 'title'>,
  ): Promise<string | null> => {
    const operation = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find(
      (op) =>
        op.lifecycle === 'active' &&
        'timeClock' in op &&
        op.timeClock?.blockId === entry.blockId &&
        op.timeClock.operation === 'clockOut',
    );
    if (!operation) return null;
    const queries = (
      view.projections.query.payload as {
        queries?: readonly {
          queryId: string;
          legalEntityScope?: {
            cardinality: string;
            operand: { parameterId: string };
          };
        }[];
      }
    ).queries;
    const query = queries?.find((q) => q.queryId === operation.readBackQueryId);
    if (!query) return null;
    const scope = query.legalEntityScope;
    if (scope && !entry.companyId) return null;
    try {
      const read = await queryGateway.invoke(view as never, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
          recordId: entry.recordId,
          ...(scope && entry.companyId
            ? {
                [scope.operand.parameterId]:
                  scope.cardinality === 'exactlyOne'
                    ? entry.companyId
                    : [entry.companyId],
              }
            : {}),
        },
      });
      const record = read.records[0];
      if (read.outcome !== 'exact' || record?.recordId !== entry.recordId)
        return null;
      return recordWords(record, nameFieldOf(view, entry.entityId));
    } catch {
      return null;
    }
  };
  return {
    async corrections(view, input) {
      const permissionId = (
        view.projections.query.payload as {
          queries?: readonly (TimeListQuery & {
            readonly permissionId?: string;
          })[];
        }
      ).queries?.find(
        (query) =>
          query.lifecycle !== 'retired' &&
          query.sourceEntityId === input.entityId &&
          query.readModel?.binding === TIME_ENTRIES_READ_BINDING,
      )?.permissionId;
      if (!permissionId) return null;
      return withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{
              answer: { zone: string | null; corrected: CorrectedEntry[] };
            }>(
              'SELECT platform.time_corrections_for_record($1,$2,$3,$4,$5) AS answer',
              [
                view.release.releaseId,
                permissionId,
                input.entityId,
                input.recordId,
                input.companyId,
              ],
            )
          ).rows[0]!.answer,
      ).catch((error: unknown) => {
        if (error instanceof Error && error.message === 'timeClock.readRefused')
          return null;
        throw error;
      });
    },
    async payRates(view, input) {
      return withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{ rates: PayRateRow[] | null }>(
              'SELECT platform.labour_rates_for_record($1,$2,$3) AS rates',
              [view.release.releaseId, input.entityId, input.recordId],
            )
          ).rows[0]!.rates,
      );
    },
    async myOpenEntries(view) {
      const answer = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{
              mine: {
                name: string | null;
                flagOpenAfterHours: number | null;
                entries: Omit<TimeClockOpenEntry, 'title'>[];
              } | null;
            }>('SELECT platform.time_my_open_entries($1) AS mine', [
              view.release.releaseId,
            ])
          ).rows[0]!.mine,
      );
      const entries = answer?.entries ?? [];
      return {
        name: answer?.name ?? null,
        flagOpenAfterHours: answer?.flagOpenAfterHours ?? null,
        entries: await Promise.all(
          entries.map(async (entry) => ({
            ...entry,
            title: await titleOf(view, entry),
          })),
        ),
      };
    },
    async myTime(view) {
      const own = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{
              mine: { recent: OwnEntry[]; now: string } | null;
            }>('SELECT platform.time_my_open_entries($1) AS mine', [
              view.release.releaseId,
            ])
          ).rows[0]!.mine,
      );
      const recent = own?.recent ?? [];
      const latest = recent.slice(0, MY_TIME_ENTRIES);
      const places = new Map<
        string,
        { place: (typeof latest)[number]; entryIds: Set<string> }
      >();
      for (const entry of latest) {
        const key = JSON.stringify([
          entry.entityId,
          entry.recordId,
          entry.companyId,
        ]);
        const known = places.get(key);
        if (known) known.entryIds.add(entry.entryId);
        else
          places.set(key, {
            place: entry,
            entryIds: new Set([entry.entryId]),
          });
      }
      const queries =
        (view.projections.query.payload as { queries?: TimeListQuery[] })
          .queries ?? [];
      let archived = 0;
      const kept = new Set<string>();
      const rowsOf = async ({
        place,
        entryIds,
      }: {
        place: (typeof latest)[number];
        entryIds: ReadonlySet<string>;
      }): Promise<MyTimeRow[]> => {
        const query = queries.find(
          (q) =>
            q.lifecycle !== 'retired' &&
            q.sourceEntityId === place.entityId &&
            q.readModel?.binding === TIME_ENTRIES_READ_BINDING,
        );
        const metric = query?.readModel?.resultFields.entries;
        const scope = query?.legalEntityScope;
        if (!query || !metric || Boolean(scope) !== Boolean(place.companyId))
          return [];
        const ask = (includeArchived: boolean) =>
          queryGateway.invoke(view as never, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: query.queryId,
            arguments: {
              recordId: place.recordId,
              ...(includeArchived ? { includeArchived } : {}),
              ...(scope && place.companyId
                ? {
                    [scope.operand.parameterId]:
                      scope.cardinality === 'exactlyOne'
                        ? place.companyId
                        : [place.companyId],
                  }
                : {}),
            },
          });
        try {
          const read = await ask(false);
          const record = read.records[0];
          if (read.outcome !== 'exact' || record?.recordId !== place.recordId) {
            const old = await ask(true);
            if (
              old.outcome === 'exact' &&
              old.records[0]?.recordId === place.recordId
            ) {
              archived += entryIds.size;
              for (const entryId of entryIds) kept.add(entryId);
            }
            return [];
          }
          const listed = record.values[metric] as unknown as TimeEntryRow[];
          const title = recordWords(
            {
              ...(record.displayValues
                ? { displayValues: record.displayValues }
                : {}),
              values: record.values,
            },
            nameFieldOf(view, place.entityId),
          );
          return listed
            .filter(
              (row) =>
                row.principalId === view.principalId &&
                entryIds.has(row.entryId),
            )
            .map((row) => ({
              ...row,
              entityId: place.entityId,
              recordId: place.recordId,
              companyId: place.companyId,
              title,
            }));
        } catch (error) {
          // Counted as hidden; any other failure fails the page instead.
          if (error instanceof SemanticQueryPolicyDeniedError) return [];
          throw error;
        }
      };
      const rows: MyTimeRow[] = [];
      const pending = [...places.values()];
      for (let at = 0; at < pending.length; at += MY_TIME_READS)
        for (const found of await Promise.all(
          pending.slice(at, at + MY_TIME_READS).map(rowsOf),
        ))
          rows.push(...found);
      const order = new Map(latest.map((entry, at) => [entry.entryId, at]));
      rows.sort((a, b) => order.get(a.entryId)! - order.get(b.entryId)!);
      const more = recent.length > MY_TIME_ENTRIES;
      const dayEntries = new Set(
        latest.filter((entry) => entry.day).map((entry) => entry.entryId),
      );
      const days = daysOf(
        rows.filter((row) => dayEntries.has(row.entryId)),
        latest,
        new Set([...rows.map((row) => row.entryId), ...kept]),
        more,
        own?.now ?? new Date().toISOString(),
      );
      return {
        rows: rows.filter((row) => !dayEntries.has(row.entryId)),
        archived,
        hidden: latest.length - rows.length - archived,
        more,
        ...(days.length > 0 && { days }),
      };
    },
    async ownClockOut(view, input) {
      if (
        typeof input.entryId !== 'string' ||
        !UUID.test(input.entryId) ||
        !Number.isSafeInteger(input.entryRevision) ||
        input.entryRevision < 1
      )
        return { refused: 'timeClock.inputRefused' };
      const command = {
        entryId: input.entryId,
        entryRevision: input.entryRevision,
        ...(typeof input.note === 'string' && input.note.length > 0
          ? { note: input.note }
          : {}),
        ...(input.jobToo && { jobToo: true }),
        ...(input.breakOnly && { act: 'breakEnd' }),
      };
      // The platform boundary every operation passes; NOT the record type's
      // operation permission, and NOT the record's read permission (§6.4).
      const decision = await authorizeCurrentPolicy(
        await policy(view),
        view,
        OPERATION_BOUNDARY_PERMISSION_ID,
        Object.freeze({
          input: command,
          kind: 'semanticOperationPolicyInput',
          operationId: 'northstar.time:operation.own_clock_out',
          requestId: view.requestId,
          schemaVersion: 'northstar.semantic-operation-policy-input/v1',
        }),
      );
      if (decision.decision !== 'ALLOW')
        return { refused: 'timeClock.endpointUnavailable' };
      const context = trustedContextForRequestRuntimeView(view);
      const actor = await actorIssuer.issue(context);
      const result = await withIdempotentTransaction(
        pool,
        context,
        async (client) =>
          (
            await client.query<{ result: WriterResult }>(
              'SELECT platform.time_own_clock_out($1,$2,$3,$4,$5) AS result',
              [
                view.release.releaseId,
                view.pointer.fence,
                input.idempotencyKey ?? randomUUID(),
                command,
                {
                  ...actor.actor,
                  requestId: actor.requestId,
                  channel: 'UI',
                  policyVersion: decision.policyVersion,
                },
              ],
            )
          ).rows[0]!.result,
      );
      if (result.refused) return { refused: result.refused };
      return {
        ...timeClockDecision(result),
        invocationId: result.invocationId,
      } as TimeClockOwnClockOutResult;
    },
  };
}
