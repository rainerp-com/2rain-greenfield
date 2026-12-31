import { askAhead, settlePress } from './ready-before.js';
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
  {
    said,
    missing,
    tied,
  }: Partial<Pick<WriterResult, 'said' | 'missing' | 'tied'>> = {},
): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
    ...(said !== undefined && { said }),
    ...(missing !== undefined && { missing }),
    ...(tied !== undefined && { tied }),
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
  /** COST-RATE-1: the rate a new one would be as close as; never its amount. */
  readonly tied?: unknown;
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
    await askAhead(
      this.service.pool,
      request.context,
      request.view,
      request.definition.operationId,
      command.recordId,
      request.idempotencyKey,
    );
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
        const { rows } = await client.query<{ result: WriterResult }>(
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
        );
        const written = rows[0]!.result;
        // CLOSE-LIST-1: the lists this press waits for, before it counts.
        await settlePress(this.service.pool, request.context, client, {
          operationId: request.definition.operationId,
          recordId: String(command.recordId),
          invocationId: written.refused ? undefined : written.invocationId,
        });
        return written;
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

export type TimeClockOwnClockOutResult =
  | { readonly refused: string }
  | (TimeClockDecision & { readonly invocationId: string });

/** One pay-rate line of the rate list, as SQL answers it to a holder. */
export interface PayRateRow {
  readonly lineId: string;
  readonly workerEntityId: string;
  /** MADE-COST-1: null, whoever does the work. */
  readonly workerRecordId: string | null;
  /** What it is for beside the person: a value or a record, by its field, or
   * `link/field` one link away; null when this reader may not read it. */
  readonly matches?: Readonly<Record<string, string | null>>;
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
