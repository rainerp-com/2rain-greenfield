import { performance } from 'node:perf_hooks';

import type { Pool, PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { fieldsWithheldFrom } from '../../runtime/src/agreed-prices.js';
import {
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { ownRecordsFor } from '../../runtime/src/role-reads.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationPolicyDeniedError,
  parsePinnedOperationCatalog,
  type RegisteredOperationAssignedField,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import { runNumbering } from './active-numbering.js';
import type { StepEngine, StepThing } from './step-engines.js';
import {
  withRecordWriterChildRequest,
  writeTogether,
} from './record-writer-transaction.js';
import { uuidV5 } from './linked-step-runner.js';
import {
  lockSeries,
  ModuleRuntimeInterpreterError,
  nextNumberNow,
  numberText,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { withTrustedRequestTransaction } from './request-context.js';

/**
 * NUMBER-OWN-1: "Give numbers to the records without one". A person who may
 * edit the records of a type presses it; each record is saved by the type's
 * own update, oldest first, so the right, the stage, an approval and the
 * checks of the type hold and its history says who gave the number. A press
 * works in short transactions of `TOGETHER` records: each takes the series'
 * lock once and reads the highest number once, and a refused record goes back
 * alone and uses no number up. What one press does not reach the next one
 * does: a record that has a number is never asked again.
 */
export const NUMBERS_PER_PRESS = 1_000;
/** Whoever saves a new record of the type waits for one of these at most. */
const TOGETHER = 25;
/** A press ends with the transaction that passes this, and its page goes on. */
const PRESS_MILLISECONDS = 3_500;

/** Where the next press goes on: after the last record this one tried. */
interface NumberingPlace {
  readonly made: string;
  readonly recordId: string;
}
interface NumberingOfferNow {
  readonly typeLabel: string;
  /** Live records of the company without a number. */
  readonly count: number;
  /** Null for who may not see the number. */
  readonly first: string | null;
  readonly last: string | null;
}
type LeftOutReason = 'stage' | 'approval' | 'changed' | 'refused';
interface NumberingDone {
  readonly given: number;
  readonly first: string | null;
  readonly last: string | null;
  readonly leftOut: Readonly<Partial<Record<LeftOutReason, number>>>;
  /** Absent when every record was tried. */
  readonly next?: NumberingPlace;
  /** A fault ended the press; what was given before it stays. */
  readonly stopped?: true;
}
interface RecordNumbering {
  /** Whether this person may give every record of the type its number. */
  may(
    view: RequestRuntimeView,
    entityId: string,
    company: string | null,
  ): Promise<boolean>;
  /** Null where nothing is to be numbered, or the type is not. Whoever may
   * not edit these records, or sees only their own of them, is told so before
   * anything is counted: the numbers are given to every record there is. */
  offer(
    view: RequestRuntimeView,
    entityId: string,
    company: string | null,
  ): Promise<NumberingOfferNow | 'notAllowed' | null>;
  give(
    view: RequestRuntimeView,
    ask: {
      readonly entityId: string;
      readonly company: string | null;
      readonly requestKey: string;
      readonly after?: NumberingPlace;
    },
  ): Promise<NumberingDone | 'notAllowed' | 'unavailable'>;
}

type Entity = StorageTargetPayloadV1['entities'][number];
const quoted = (name: string) => `"${name.replace(/"/gu, '""')}"`;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;

const reasonOf = (error: unknown): LeftOutReason | null => {
  for (let e: unknown = error, depth = 0; e && depth < 4; depth += 1) {
    // The database failed: a fault, and nothing about this record.
    if (
      e instanceof ModuleRuntimeInterpreterError &&
      e.code === 'MODULE_PROVIDER_FAILURE'
    )
      return null;
    if (e instanceof ModuleRuntimeInterpreterError)
      return e.code === 'MODULE_REVISION_CONFLICT'
        ? 'changed'
        : e.code === 'MODULE_OPERATION_PRECONDITION_REFUSED' ||
            e.code === 'MODULE_RECORD_KEPT'
          ? 'stage'
          : 'refused';
    // No right to this one record: it is left out, and the press goes on.
    if (e instanceof SemanticOperationPolicyDeniedError) return 'refused';
    e = (e as { cause?: unknown }).cause;
  }
  return null;
};

/** The engine itself: what is without a number, and the press. */
export function recordNumbering(options: {
  readonly pool: Pool;
  readonly policy: CurrentPolicyGateway;
  readonly operationGateway: SemanticOperationGateway;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly release: (releaseId: string) => Promise<{
    readonly storage: StorageTargetPayloadV1;
    readonly definition: unknown;
  }>;
}): RecordNumbering {
  const { pool, policy, operationGateway, mediation } = options;

  /**
   * The type, and two companies that are not the same question: `company`, whose
   * records are listed and whose right is asked (null for a shared type), and
   * `series`, whose numbers are counted (null where one series counts all).
   */
  const typeOf = async (
    view: RequestRuntimeView,
    entityId: string,
    asked: string | null,
  ) => {
    const catalog = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    );
    const operation = (kind: 'createRecordEffect' | 'updateRecordEffect') =>
      catalog.find(
        (op) =>
          op.lifecycle === 'active' &&
          op.effect.kind === kind &&
          op.effect.entity.targetId === entityId,
      );
    const field = operation(
      'createRecordEffect',
    )?.inputContract?.assignedFields?.find((one) => one.earlier === 'inOrder');
    const update = operation('updateRecordEffect');
    // Asked of the catalog alone: a type that is not numbered reads nothing.
    if (!field || !update) return null;
    const { storage, definition } = await options.release(
      view.release.releaseId,
    );
    const entity = storage.entities.find((one) => one.entityId === entityId);
    if (!entity) return null;
    const company = entity.legalEntity ? asked : null;
    if (entity.legalEntity && !UUID.test(company ?? '')) return null;
    const series = field.scope === 'legalEntity' ? company : null;
    const label = (
      definition as { entities: readonly { entityId: string; label: string }[] }
    ).entities.find((one) => one.entityId === entityId)!.label;
    return { field, update, entity, label, company, series };
  };

  const read = <T>(
    view: RequestRuntimeView,
    run: (client: PoolClient) => Promise<T>,
  ) =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      run,
      'read committed',
    );

  /** Live records without a number; their company, if any, $1. */
  const bare = (
    entity: Entity,
    field: RegisteredOperationAssignedField,
    company: string | null,
  ) => {
    const column = quoted(
      entity.columns.find((one) => one.canonicalFieldId === field.fieldId)!
        .physicalName,
    );
    return `FROM north_star_module.${quoted(entity.physicalTableName)} AS r
      WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
        AND r.environment_id = north_star_internal.trusted_environment_id()
        ${company === null ? '' : `AND r.${quoted(entity.legalEntity!.column)} = $1::uuid`}
        AND r.archived_at IS NULL
        AND (r.${column} IS NULL OR btrim(r.${column}) = '')`;
  };

  const mayGive = async (
    view: RequestRuntimeView,
    entityId: string,
    operationId: string,
    company: string | null,
  ) =>
    (await operationGateway.previewTaskEligibility(
      view,
      [operationId],
      company,
    )) === 'eligible' &&
    // READ-SCOPE-1: the press goes over everybody's records.
    !(await ownRecordsFor(policy, view, company ? [company] : [])).has(
      entityId,
    );

  /**
   * The next records to try, oldest first by the time of their first history
   * line (the table keeps none of its own), then by ID; one without a line
   * comes last. Only the runtime login may read the history.
   */
  const following = async (
    view: RequestRuntimeView,
    entity: Entity,
    field: RegisteredOperationAssignedField,
    company: string | null,
    after: NumberingPlace | undefined,
  ) =>
    read(view, async (client) => {
      const { rows: found } = await withModuleRuntimeRole(client, () =>
        client.query<{ id: string; revision: string }>(
          `SELECT r.${quoted(entity.recordIdentity.column)}::text AS id,
                  r.${quoted(entity.optimisticRevision.column)}::text AS revision
             ${bare(entity, field, company)}`,
          company === null ? [] : [company],
        ),
      );
      if (found.length === 0) return [];
      const { rows } = await client.query<{
        id: string;
        revision: string;
        made: string;
      }>(
        `SELECT * FROM (
           SELECT asked.id, asked.revision,
                  coalesce(to_char(first.made AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'), '9999') AS made
             FROM unnest($2::text[], $3::text[]) AS asked(id, revision)
             LEFT JOIN LATERAL (
               SELECT min(d.recorded_at) AS made
                 FROM platform.trust_business_change_documents d
                WHERE d.tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
                  AND d.environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid
                  AND d.record_type = $1 AND d.record_id = asked.id
             ) first ON true
         ) placed
         WHERE $4::text IS NULL OR (made COLLATE "C", id COLLATE "C") > ($4::text COLLATE "C", $5::text COLLATE "C")
         ORDER BY made COLLATE "C", id COLLATE "C"
         LIMIT $6`,
        [
          entity.entityId,
          found.map((row) => row.id),
          found.map((row) => row.revision),
          after?.made ?? null,
          after?.recordId ?? null,
          NUMBERS_PER_PRESS + 1,
        ],
      );
      return rows;
    });

  /** The rows of one transaction, all of them before the series' lock: who
   * holds one and waits for a number is not waited for, but left out. */
  const lockRows = async (
    client: PoolClient,
    entity: Entity,
    part: readonly { readonly id: string }[],
  ) => {
    const id = quoted(entity.recordIdentity.column);
    const { rows } = await client.query<{ id: string; revision: string }>(
      `SELECT ${id}::text AS id, ${quoted(entity.optimisticRevision.column)}::text AS revision
         FROM north_star_module.${quoted(entity.physicalTableName)}
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND ${id} = ANY($1::uuid[]) AND archived_at IS NULL
        FOR NO KEY UPDATE SKIP LOCKED`,
      [part.map((row) => row.id)],
    );
    return new Map(rows.map((row) => [row.id, row.revision]));
  };

  /** One record's own update, as a request of its own beside the others. */
  const save = (
    view: RequestRuntimeView,
    type: NonNullable<Awaited<ReturnType<typeof typeOf>>>,
    recordId: string,
    revision: string,
    ask: {
      readonly number: bigint;
      readonly company: string | null;
      readonly requestKey: string;
    },
  ): Promise<{ readonly number: string | null } | null> =>
    withRecordWriterChildRequest(view, async (row) => {
      const { field, update, entity } = type;
      const input = {
        recordId,
        expectedRevision: Number(revision),
        patch: {},
      };
      const done = await runNumbering(
        { entityId: entity.entityId, recordId, field, number: ask.number },
        () =>
          operationGateway.invoke(
            row,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId: update.operationId,
              input,
              confirmationGrant:
                update.confirmation === 'humanRequired'
                  ? mediation.issueOrdinaryGrant(row, update.operationId, input)
                  : null,
              idempotencyKey: uuidV5(ask.requestKey, recordId),
            },
            mediation.issueInvocation(row, 'UI', ask.company),
          ),
      );
      const number = done.readBack?.values[field.fieldId];
      return done.outcome === 'succeeded'
        ? { number: typeof number === 'string' ? number : null }
        : null;
    });

  /** Before a part is kept: every record it counts carries its own number, and
   * no two the same. If not, the part goes back and the press ends as a fault. */
  const assertGiven = async (
    client: PoolClient,
    entity: Entity,
    field: RegisteredOperationAssignedField,
    given: ReadonlyMap<string, string>,
  ) => {
    const column = quoted(
      entity.columns.find((one) => one.canonicalFieldId === field.fieldId)!
        .physicalName,
    );
    const { rows } = await client.query<{ id: string; number: string | null }>(
      `SELECT ${quoted(entity.recordIdentity.column)}::text AS id, ${column} AS number
         FROM north_star_module.${quoted(entity.physicalTableName)}
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND ${quoted(entity.recordIdentity.column)} = ANY($1::uuid[])`,
      [[...given.keys()]],
    );
    if (
      new Set(given.values()).size !== given.size ||
      rows.length !== given.size ||
      rows.some((row) => given.get(row.id) !== row.number)
    )
      throw new Error('GIVE_NUMBERS_NOT_AS_GIVEN');
  };

  return Object.freeze({
    async may(
      view: RequestRuntimeView,
      entityId: string,
      asked: string | null,
    ) {
      const type = await typeOf(view, entityId, asked);
      return (
        type !== null &&
        (await mayGive(view, entityId, type.update.operationId, type.company))
      );
    },
    async offer(
      view: RequestRuntimeView,
      entityId: string,
      asked: string | null,
    ) {
      const type = await typeOf(view, entityId, asked);
      if (!type) return null;
      const { field, update, entity, label, company, series } = type;
      if (!(await mayGive(view, entityId, update.operationId, company)))
        return 'notAllowed';
      const unseen = await fieldsWithheldFrom(
        policy,
        view,
        [field.fieldId],
        undefined,
        company ? [company] : [],
      );
      const told = (number: bigint) =>
        unseen.has(field.fieldId) ? null : numberText(field, number);
      const { count, next } = await read(view, (client) =>
        withModuleRuntimeRole(client, async () => {
          const { rows } = await client.query<{ n: string }>(
            `SELECT count(*)::text AS n ${bare(entity, field, company)}`,
            company === null ? [] : [company],
          );
          const count = Number(rows[0]!.n);
          return {
            count,
            next:
              count === 0
                ? 0n
                : await nextNumberNow(client, entity, field, series),
          };
        }),
      );
      return count === 0
        ? null
        : {
            typeLabel: label,
            count,
            first: told(next),
            last: told(next + BigInt(count) - 1n),
          };
    },
    async give(
      view: RequestRuntimeView,
      ask: Parameters<RecordNumbering['give']>[1],
    ) {
      const type = UUID.test(ask.requestKey)
        ? await typeOf(view, ask.entityId, ask.company)
        : null;
      if (!type) return 'unavailable';
      const { field, update, entity, company } = type;
      if (!(await mayGive(view, ask.entityId, update.operationId, company)))
        return 'notAllowed';
      const { series } = type;
      const rows = await following(view, entity, field, company, ask.after);
      // Asked after the reading and never before the first part, so that every
      // press does one, however many old records there are.
      const began = performance.now();
      const leftOut: Partial<Record<LeftOutReason, number>> = {};
      let given = 0;
      // As the answers tell them: who may not see the field is told how many.
      const told: string[] = [];
      const reachable = rows.slice(0, NUMBERS_PER_PRESS);
      const context = trustedContextForRequestRuntimeView(view);
      let tried = 0;
      let stopped = false as boolean;
      const fault = (error: unknown) => {
        stopped = true;
        console.error('GIVE_NUMBERS_STOPPED', {
          entityId: entity.entityId,
          given,
          error: error instanceof Error ? error.name : typeof error,
          code: (error as { code?: unknown } | null)?.code,
        });
      };
      while (
        tried < reachable.length &&
        !stopped &&
        (tried === 0 || performance.now() - began < PRESS_MILLISECONDS)
      ) {
        const part = reachable.slice(tried, tried + TOGETHER);
        // Tried again as a whole after a deadlock, so it counts from nothing.
        const once = () => ({
          given: new Map<string, string>(),
          told: [] as string[],
          left: [] as LeftOutReason[],
          tried: 0,
          error: undefined as unknown,
        });
        let result = once();
        try {
          await writeTogether(pool, context, async (client) => {
            result = once();
            const free = await withModuleRuntimeRole(client, () =>
              lockRows(client, entity, part),
            );
            let next = await withModuleRuntimeRole(client, async () => {
              await lockSeries(client, field);
              return nextNumberNow(client, entity, field, series);
            });
            for (const { id, revision } of part) {
              if (free.get(id) !== revision) {
                result.left.push('changed');
                result.tried += 1;
                continue;
              }
              try {
                const saved = await save(view, type, id, revision, {
                  number: next,
                  company,
                  requestKey: ask.requestKey,
                });
                if (!saved) result.left.push('approval');
                else {
                  // What was given is the allocator's to say, never the
                  // answer's: it can hide the field from this person.
                  result.given.set(id, numberText(field, next));
                  if (saved.number !== null) result.told.push(saved.number);
                  next += 1n;
                }
              } catch (error) {
                const reason = reasonOf(error);
                if (!reason) {
                  // Its own part went back; what was saved before it stays.
                  result.error = error;
                  break;
                }
                result.left.push(reason);
              }
              result.tried += 1;
            }
            await withModuleRuntimeRole(client, () =>
              assertGiven(client, entity, field, result.given),
            );
          });
        } catch (error) {
          fault(error);
          break;
        }
        tried += result.tried;
        given += result.given.size;
        told.push(...result.told);
        for (const reason of result.left)
          leftOut[reason] = (leftOut[reason] ?? 0) + 1;
        if (result.error !== undefined) fault(result.error);
      }
      const last = reachable[tried - 1];
      return {
        given,
        first: (told.length === given && told[0]) || null,
        last: (told.length === given && told.at(-1)) || null,
        leftOut,
        ...(stopped && { stopped: true as const }),
        ...(last &&
          rows.length > tried && {
            next: { made: last.made, recordId: last.id },
          }),
      };
    },
  });
}

const REASONS = ['stage', 'approval', 'changed', 'refused'] as const;
/** What the parts of one yes did together, for the last page to say. */
interface NumberingSum {
  readonly given: number;
  readonly first: string | null;
  readonly last: string | null;
  readonly leftOut: Readonly<Partial<Record<LeftOutReason, number>>>;
}
const NOTHING_YET: NumberingSum = {
  given: 0,
  first: null,
  last: null,
  leftOut: {},
};
const NUMBER = /^[A-Z][A-Z0-9]{0,7}-\d{1,20}$/u;
const counted = (value: string | undefined) =>
  /^\d{1,9}$/u.test(value ?? '') ? Number(value) : 0;

/** What a part hands to the next one; nothing is decided by the sum. */
const toCarry = (
  sum: NumberingSum,
  next: NumberingPlace,
): Readonly<Record<string, string>> => ({
  made: next.made,
  after: next.recordId,
  given: String(sum.given),
  first: sum.first ?? '',
  last: sum.last ?? '',
  ...Object.fromEntries(
    REASONS.map((reason) => [
      `left_${reason}`,
      String(sum.leftOut[reason] ?? 0),
    ]),
  ),
});
const fromCarry = (
  carry: Readonly<Record<string, string>> | null,
): { readonly sum: NumberingSum; readonly after?: NumberingPlace } | null => {
  if (!carry) return { sum: NOTHING_YET };
  const { made = '', after = '' } = carry;
  if (!/^[0-9T:.-]{4,32}$/u.test(made) || !UUID.test(after)) return null;
  const number = (value: string | undefined) =>
    NUMBER.test(value ?? '') ? value! : null;
  return {
    after: { made, recordId: after },
    sum: {
      given: counted(carry.given),
      first: number(carry.first),
      last: number(carry.last),
      leftOut: Object.fromEntries(
        REASONS.map((reason) => [reason, counted(carry[`left_${reason}`])]),
      ),
    },
  };
};

/** The sum of the parts before and this one. */
export function addNumbering(
  sum: NumberingSum,
  done: NumberingSum,
): NumberingSum {
  const told = (end: 'first' | 'last') =>
    done.given === 0
      ? sum[end]
      : sum.given === 0
        ? done[end]
        : sum[end] === null || done[end] === null
          ? null
          : end === 'first'
            ? sum.first
            : done.last;
  return {
    given: sum.given + done.given,
    first: told('first'),
    last: told('last'),
    leftOut: Object.fromEntries(
      REASONS.map((reason) => [
        reason,
        (sum.leftOut[reason] ?? 0) + (done.leftOut[reason] ?? 0),
      ]),
    ),
  };
}

const records = (count: number): string =>
  count === 1 ? '1 record' : `${String(count)} records`;

/** How many got a number, and which where that may be told. */
const givenWords = ({ given, first, last }: NumberingSum): string =>
  given === 0
    ? 'No record got a number.'
    : `${records(given)} got ${given === 1 ? 'its' : 'their'} number${
        first === null || last === null
          ? ''
          : given === 1
            ? `: ${first}`
            : `: ${first} to ${last}`
      }.`;

const LEFT_OUT: Readonly<Record<LeftOutReason, string>> = {
  stage:
    'because records in their stage cannot be changed. Take them back to a stage where they can, if you want them numbered.',
  approval:
    'because a change to them waits for somebody’s approval, or is not possible now.',
  changed:
    'because somebody changed them at the same moment. Press again for those.',
  refused:
    'because they cannot be saved as they are. Open one and save it: the page says what is missing.',
};
/** One sentence for each reason a record has no number still. */
const leftOutWords = (leftOut: NumberingSum['leftOut']): string[] =>
  REASONS.flatMap((reason) => {
    const count = leftOut[reason];
    return count
      ? [
          `${records(count)} ${count === 1 ? 'was' : 'were'} left out ${LEFT_OUT[reason]}`,
        ]
      : [];
  });

/**
 * NUMBER-OWN-1 behind the catalogue (BUTTON-ACTS-1): how many wait and which
 * numbers they get, one yes, and the parts it goes on in.
 */
export function giveNumbersEngine(
  options: Parameters<typeof recordNumbering>[0],
): StepEngine {
  const numbers = recordNumbering(options);
  return Object.freeze({
    kind: 'giveNumbers',
    // Every record there is: who sees only their own of them may not.
    may: (view: RequestRuntimeView, thing: StepThing) =>
      numbers.may(view, thing.entityId, thing.company),
    soFar: (carry: Readonly<Record<string, string>>) => {
      const sum = fromCarry(carry)?.sum;
      return sum?.given ? [givenWords(sum)] : [];
    },
    async there(view: RequestRuntimeView, thing: StepThing) {
      const offer = await numbers.offer(view, thing.entityId, thing.company);
      return offer && offer !== 'notAllowed' ? { count: offer.count } : null;
    },
    async read(
      view: RequestRuntimeView,
      { entityId, company }: StepThing,
    ): ReturnType<StepEngine['read']> {
      const offer = await numbers.offer(view, entityId, company);
      if (offer === 'notAllowed')
        return { kind: 'refused', reason: 'notAllowed' };
      if (!offer) return { kind: 'nothing', says: EVERY_ONE };
      const { typeLabel, count, first, last } = offer;
      return {
        kind: 'review',
        parts: [
          {
            kind: 'facts',
            rows: [
              {
                label: 'Records',
                value: `${records(count)} of “${typeLabel}”`,
              },
            ],
          },
          {
            kind: 'changes',
            rows: [
              {
                label: 'Number',
                now: 'none',
                becomes:
                  first === null || last === null
                    ? count === 1
                      ? 'the next one'
                      : 'the next ones, the oldest record first'
                    : count === 1
                      ? first
                      : `${first} to ${last}, the oldest record first`,
              },
            ],
          },
          {
            kind: 'follows',
            sentences: [
              'Nothing else on them changes, and the history of each says who gave it.',
              // The old ones go on after what is given already.
              'Numbers go on after the highest one there is. If newer records have theirs already, an older record gets a higher number than they have. If somebody adds a record meanwhile, the numbers move up by one.',
              ...(count > 100
                ? [
                    'This takes a while. After your press the page goes on by itself, a part at a time; leave it to stop.',
                  ]
                : []),
            ],
          },
        ],
        // Neither how many nor the first number: other people's new records and
        // the parts of this very yes move both, and the page says so.
        agreed: { entityId, company },
        // Each part takes the rows it gets and then the series, by itself.
        locks: null,
        run: async ({ requestKey, carry }) => {
          const before = fromCarry(carry);
          if (!before) return { kind: 'refused', reason: 'changed' };
          const done = await numbers.give(view, {
            entityId,
            company,
            requestKey,
            ...(before.after && { after: before.after }),
          });
          if (done === 'notAllowed' || done === 'unavailable')
            return { kind: 'refused', reason: done };
          const sum = addNumbering(before.sum, done);
          const told = {
            kind: 'done' as const,
            says: [givenWords(sum)],
            left: leftOutWords(sum.leftOut),
          };
          if (done.stopped)
            return {
              ...told,
              stopped:
                'It stopped there because of a fault. What was given stays; press again to go on.',
              more: true,
            };
          if (done.next) return { ...told, carry: toCarry(sum, done.next) };
          const left = await numbers.offer(view, entityId, company);
          return left && left !== 'notAllowed'
            ? {
                ...told,
                says: [...told.says, stillWithout(left)],
                more: true,
              }
            : { ...told, says: [...told.says, EVERY_ONE] };
        },
      };
    },
  });
}

const EVERY_ONE = 'Every record has its number.';
const stillWithout = ({ typeLabel, count }: NumberingOfferNow): string =>
  `${records(count)} of “${typeLabel}” still ${count === 1 ? 'has' : 'have'} no number.`;
