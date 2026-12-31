/**
 * TICK-ACT-1: one action on several ticked rows of a list, read once and
 * confirmed once. What a person reads is a rehearsal of the very press, undone
 * at its end (`rehearseConfirmedSteps`); the press works everything out again
 * and commits only what was read.
 *
 * `all` is one transaction: every row or none. `each` is one transaction for a
 * row: a refused one is named and the others stand.
 *
 * Rows go through the ordinary doors, with the person's own rights: this file
 * gives none, and it knows no engine by name. One that puts rows together
 * brings that part of its engine half (`StepEngine.ticked`); every other entry of the catalogue is done row
 * by row here (`rowEngine`).
 */
import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import {
  buttonEntry,
  STEP_CATALOG,
} from '../../canonical-model/src/step-catalog.js';
import { RULE_WORTH_SEEN } from '../../canonical-model/src/currency-words.js';
import { type CompiledTickAction } from '../../canonical-model/src/tick-actions.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationPolicyDeniedError,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
  type StepAnswersGiven,
} from '../../runtime/src/semantic-operation-gateway.js';
import { figuresDigest } from '../../runtime/src/step-actions.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import {
  operationOf,
  standsForRow,
  TickFiguresChanged,
  TickRefusal,
  TickRowsLeft,
  TickStopped,
  type TickAnswers,
  type TickedRow,
  type TickedHalf,
  type TickQuestion,
  type TickResult,
  type TickRun,
  type TickStart,
} from '../../runtime/src/tick-engine.js';
import { storageOf } from './charge-so-far.js';
import { LineStockStorage } from './line-stock-guard.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  commitConfirmedSteps,
  rehearseConfirmedSteps,
  withConfirmedStepRequest,
  withRecordWrite,
} from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';
import type { StepEngines } from './step-engines.js';
import { tickedEngineRow } from './tick-engine-rows.js';
import { lockStepKeys, lockStepRecords } from './step-locks.js';

type Operations = Pick<
  SemanticOperationGateway,
  | 'invoke'
  | 'prepareIssueConfirmation'
  | 'previewFollows'
  | 'previewRuleWorth'
  | 'previewTaskEligibility'
  | 'mayTouchRecord'
>;
type Mediation = Pick<
  SemanticOperationMediationAuthority,
  'issueInvocation' | 'issueConfirmationGrant'
>;
type OperationView = Parameters<Operations['invoke']>[0];

export interface TickPressed extends TickedRow {
  /** Of the review of this row alone (`each`). */
  readonly digest?: string;
}
export interface TickRequest {
  readonly view: RequestRuntimeView;
  readonly company: string | null;
  readonly action: CompiledTickAction;
  readonly rows: readonly TickPressed[];
  readonly answers: TickAnswers;
  /** What the page of a record says before this very move of it: the owner's
   * warnings, money still held, what is not billed. The one function of every
   * page that asks for a yes; no move of a ticked row is done without it. */
  readonly beforeMove: (
    operationId: string,
    row: TickedRow,
    /** CURRENCY-1: what the step fills in for this row. */
    answers?: StepAnswersGiven,
  ) => Promise<readonly string[]>;
}

/** What stands in the way of a row, and which one it is. */
export type TickRefused = {
  readonly at:
    | { readonly recordId: string }
    | { readonly of: NonNullable<TickResult['of']> }
    | null;
  readonly error: unknown;
};
export type TickReview =
  | {
      readonly status: 'ready';
      readonly results: readonly (TickResult & { readonly digest: string })[];
      /** `each`: rows that would be refused now. They are not in the yes. */
      readonly refused: readonly TickRefused[];
      /** Rows that are not as they were read. */
      readonly left: readonly string[];
      /** Of everything read: the press of `all` compares it. */
      readonly digest: string;
    }
  | { readonly status: 'question'; readonly question: TickQuestion }
  /** `all`: rows changed meanwhile; the others wait for a new yes. */
  | { readonly status: 'left'; readonly left: readonly string[] }
  | ({ readonly status: 'refused' } & TickRefused)
  | { readonly status: 'withheld' };
export type TickOutcome =
  | {
      readonly status: 'done';
      readonly results: readonly TickResult[];
      readonly refused: readonly TickRefused[];
      readonly left: readonly string[];
      /** `each`: what would happen is no longer what was read. Not done. */
      readonly changed: readonly string[];
      /** `each`: done by an earlier press of this very form. */
      readonly before: readonly string[];
      /** `each`: a wait ran out or an answer was lost. Only the same yes under
       * the same key finds out; it is done once at most. */
      readonly unknown: readonly string[];
      /** `each`: not begun, because one answer of the server may not last longer.
       * The same yes under the same key goes on with them. */
      readonly waiting: readonly string[];
    }
  /** `all`: the same, of all rows. */
  | { readonly status: 'unknown' }
  /** This very form was sent before: nothing was done again. */
  | {
      readonly status: 'before';
      readonly made: readonly NonNullable<TickResult['made']>[];
    }
  | { readonly status: 'changed' }
  | Exclude<TickReview, { readonly status: 'ready' }>;

/** How long one press of `each` begins another row. A row that is begun has the
 * time of a press of its own; the first one is always begun. */
const EACH_GOES_ON_FOR = 20_000;

/** Everything a person read of one result, but not what no one can know
 * before: the moment, and the numbers the press gives. */
const digestOf = (
  request: Pick<TickRequest, 'company' | 'action' | 'answers'>,
  results: readonly TickResult[],
  rows: readonly TickedRow[],
  follows: ReadonlyMap<string, string>,
): string =>
  createHash('sha256')
    .update(
      JSON.stringify([
        request.company,
        // The button as it was agreed to: another version of it asks again.
        request.action.surfaceId,
        request.action.actionId,
        request.action.revisionId,
        request.action.operationId,
        request.action.contractVersion,
        request.action.together,
        request.action.on,
        sorted(request.answers.once),
        results.map((result) => [
          result.of ?? null,
          result.money ?? null,
          sorted(result.parts ?? {}),
          figuresDigest(result, null, ''),
          result.first ?? [],
          result.read ?? null,
          result.recordIds.map((id) => {
            const row = rows.find((one) => one.recordId === id);
            return [
              id,
              row?.entityId ?? null,
              row?.revision ?? null,
              ...(row?.rowId === undefined ? [] : [row.rowId]),
              sorted(row?.answers ?? {}),
              follows.get(id) ?? null,
            ];
          }),
        ]),
      ]),
    )
    .digest('hex');
const sorted = (values: Readonly<Record<string, unknown>>) =>
  Object.entries(values).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

const WAITS =
  'An earlier row of the same record was not done, so this one waits for it.';
/** The rows whose turn has not come: one before them was not done. */
function turns() {
  const stopped = new Set<string>();
  return {
    stop: ({ turn }: TickedRow) => {
      if (turn !== undefined) stopped.add(turn);
    },
    waits: ({ recordId, turn }: TickedRow): TickRefused | null =>
      turn !== undefined && stopped.has(turn)
        ? { at: { recordId }, error: new TickRefusal(WAITS) }
        : null,
  };
}

const refusedAt = (error: unknown): TickRefused => {
  return error instanceof TickStopped
    ? { at: error.at, error: error.cause }
    : { at: null, error };
};

export function tickRun(
  pool: Pool,
  operations: Operations,
  mediation: Mediation,
  engines: StepEngines,
) {
  const rowKey = (key: string, recordId: string) =>
    openedRecordKey(key, `row ${recordId}`);
  const definitionOf = (view: RequestRuntimeView, operationId: string) =>
    parsePinnedOperationCatalog(view.projections.operation.payload).find(
      (op) => op.operationId === operationId && op.lifecycle === 'active',
    );

  /** What the action asks, as it was answered for this row. */
  const askedOf = (
    action: CompiledTickAction,
    row: TickedRow,
    answers: TickAnswers,
  ): Record<string, ImmutableJsonValue> =>
    Object.fromEntries(
      action.asks.flatMap(({ fieldId, per }) => {
        const from = per === 'row' ? row.answers : answers.once;
        return Object.hasOwn(from, fieldId) ? [[fieldId, from[fieldId]!]] : [];
      }),
    );
  /** The input the row's own button sends; an issue sends its review's. */
  const inputOf = (
    action: CompiledTickAction,
    row: TickedRow,
    answers: TickAnswers,
    /** CURRENCY-1: what a posting rule books at home, as `first` says it. */
    worth: string | null = null,
  ): Record<string, ImmutableJsonValue> => {
    const asked = askedOf(action, row, answers);
    const entry = STEP_CATALOG[action.kind];
    return {
      recordId: row.recordId,
      ...(entry.family === 'move' || entry.takesRevision
        ? { expectedRevision: row.revision }
        : {}),
      ...(action.kind === 'setField'
        ? { patch: asked }
        : Object.keys(asked).length
          ? { arguments: asked }
          : {}),
      ...(worth !== null && { [RULE_WORTH_SEEN]: worth }),
    };
  };
  const requestOf = (
    view: OperationView,
    operationId: string,
    input: ImmutableJsonValue,
    idempotencyKey: string,
    grant: boolean,
  ) => ({
    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
    operationId,
    input,
    idempotencyKey,
    confirmationGrant: grant
      ? mediation.issueConfirmationGrant(view, operationId, input)
      : null,
  });

  /** What follows a row once it is done, read apart from the press. */
  const followsOf = async ({
    view,
    company,
    action,
    rows,
    answers,
    beforeMove,
  }: TickRequest) => {
    const found = new Map<
      string,
      {
        readonly digest?: string;
        readonly sentences: readonly string[];
        /** Of the move itself; an error stands for what could not be read. */
        readonly first?: readonly string[] | Error;
        /** CURRENCY-1: of it, what the writer compares with what it books. */
        readonly worth?: string;
      }
    >();
    if (STEP_CATALOG[action.kind].posts) return found;
    const own = view as OperationView;
    for (const row of rows) {
      const operationId = operationOf(action, row.entityId);
      const definition = operationId && definitionOf(view, operationId);
      if (!definition) continue;
      const asked = askedOf(action, row, answers);
      const worth =
        action.kind === 'move'
          ? await operations.previewRuleWorth(
              own,
              operationId,
              row.recordId,
              company,
              asked,
            )
          : null;
      const told = await operations
        .previewFollows(
          own,
          requestOf(
            own,
            operationId,
            inputOf(action, row, answers, worth),
            randomUUID(),
            definition.confirmation === 'humanRequired',
          ),
          mediation.issueInvocation(own, 'UI', company),
        )
        // It cannot be done: the row itself then says why.
        .catch(() => null);
      const words =
        action.kind === 'move'
          ? await beforeMove(operationId, row, asked).catch((error: unknown) =>
              error instanceof Error ? error : new Error(String(error)),
            )
          : undefined;
      // What the yes is bound to is said, also where it changed in between.
      const first =
        worth === null || !words || words instanceof Error
          ? words
          : [...new Set([...words, worth])];
      if (told || first)
        found.set(row.recordId, {
          ...(told ?? { sentences: [] }),
          ...(first && { first }),
          ...(worth !== null && { worth }),
        });
    }
    return found;
  };
  type Follows = Awaited<ReturnType<typeof followsOf>>;
  const followDigests = (follows: Follows) =>
    new Map(
      [...follows].flatMap(([id, { digest }]) =>
        digest === undefined ? [] : [[id, digest] as const],
      ),
    );

  /** Every entry whose rows are not put together: each through its own door. */
  const rowEngine = (follows: Follows) => ({
    async run(run: TickRun): Promise<readonly TickResult[]> {
      const { view, company, action, key, rows, answers } = run;
      // All of them in one transaction: every lock first, in the order one press
      // takes them. A row by itself is that press, and takes its own.
      if (rows.length > 1) await holdRows(view, company, action, rows);
      else await unchanged(view, company, rows, null);
      const results: TickResult[] = [];
      for (const row of rows)
        try {
          const operationId =
            operationOf(action, row.entityId) ?? action.operationId;
          const definition = definitionOf(view, operationId);
          // Nothing is agreed to beside a warning that could not be read.
          const first = follows.get(row.recordId)?.first;
          if (first instanceof Error) throw first;
          if (!definition)
            throw new SemanticOperationPolicyDeniedError(
              operationId,
              view as OperationView,
            );
          results.push(
            await withConfirmedStepRequest(
              view,
              openedRecordKey(key, `row ${row.recordId} request`),
              async (step) => {
                const own = step as OperationView;
                const review = requiresIssueReview(own, operationId)
                  ? (
                      await operations.prepareIssueConfirmation(
                        own,
                        operationId,
                        row.recordId,
                        company ?? '',
                        undefined,
                        undefined,
                        // The one yes of this press covers it.
                        false,
                      )
                    ).review
                  : null;
                const input =
                  review?.input ??
                  inputOf(
                    action,
                    row,
                    answers,
                    follows.get(row.recordId)?.worth,
                  );
                // What the review was made of is what the person read, or it is
                // read again: nothing held the row between the two.
                if (
                  review &&
                  (review.input as { readonly expectedRevision?: unknown })
                    .expectedRevision !== row.revision
                )
                  throw new TickRowsLeft([row.recordId]);
                const done = await operations.invoke(
                  own,
                  requestOf(
                    own,
                    operationId,
                    input,
                    rowKey(key, row.recordId),
                    definition.confirmation === 'humanRequired',
                  ),
                  mediation.issueInvocation(
                    own,
                    'UI',
                    company,
                    undefined,
                    follows.get(row.recordId)?.digest,
                  ),
                );
                if (done.outcome !== 'succeeded')
                  throw new SemanticOperationPolicyDeniedError(
                    operationId,
                    own,
                  );
                return {
                  recordIds: [row.recordId],
                  summary: review?.summary ?? '',
                  columns: review?.columns ?? [],
                  rows: review?.rows ?? [],
                  said: [
                    ...notesOf(done.capabilityResult),
                    ...(follows.get(row.recordId)?.sentences ?? []),
                  ],
                  ...(first?.length && { first }),
                  // An issued document is what it was made into: it has a
                  // number now.
                  ...((done.opened ?? review) && {
                    made: done.opened ?? {
                      entityId: row.entityId,
                      recordId: row.recordId,
                    },
                  }),
                  ...(review?.money && {
                    money: {
                      currency: review.money.currency,
                      amount: review.money.total,
                    },
                  }),
                };
              },
            ),
          );
        } catch (error) {
          if (error instanceof TickRowsLeft) throw error;
          throw new TickStopped({ recordId: row.recordId }, error);
        }
      return results;
    },
  });

  /** What of these rows is no longer as the person read it: its revision, its
   * company, and that it still stands. `hold`, under the module role, comes
   * first. */
  const unchanged = async (
    view: RequestRuntimeView,
    company: string | null,
    rows: readonly TickedRow[],
    hold:
      | ((
          client: PoolClient,
          target: Awaited<ReturnType<typeof storageOf>>,
        ) => Promise<void>)
      | null,
  ) => {
    const target = await storageOf(pool, view);
    const storage = new LineStockStorage(target);
    const types = [
      ...Map.groupBy(rows, ({ entityId }) => entityId).entries(),
    ].map(
      ([entityId, own]) =>
        [
          target.entities.find((one) => one.entityId === entityId),
          own,
        ] as const,
    );
    if (types.some(([entity]) => !entity))
      throw new TickRowsLeft(rows.map((row) => row.recordId));
    const now = await withRecordWrite(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => {
        await hold?.(client, target);
        return withModuleRuntimeRole(client, async () => {
          const found = new Map<string, number>();
          for (const [entity, own] of types) {
            const { rows: read } = await client.query<{
              id: string;
              revision: number;
            }>(
              `SELECT x.${storage.id(entity!)}::text AS id, x.${storage.revision(entity!)}::int AS revision
                 FROM ${storage.table(entity!)} x
                WHERE x.tenant_id = north_star_internal.trusted_tenant_id()
                  AND x.environment_id = north_star_internal.trusted_environment_id()
                  AND ${entity!.legalEntity ? `x.${storage.company(entity!)} = $1::uuid` : '$1::uuid IS NOT DISTINCT FROM $1::uuid'}
                  AND x.${storage.archived(entity!)} IS NULL
                  AND x.${storage.id(entity!)} = ANY($2::uuid[])`,
              [company, [...new Set(own.map(standsForRow))]],
            );
            for (const { id, revision } of read)
              found.set(`${entity!.entityId} ${id}`, revision);
          }
          return found;
        });
      },
    );
    const left = rows.filter(
      ({ entityId, revision, ...row }) =>
        now.get(`${entityId} ${standsForRow(row)}`) !== revision,
    );
    if (left.length) throw new TickRowsLeft(left.map((row) => row.recordId));
  };

  /** Every lock of several rows, in the order one press takes them: the keys of
   * what the action gives (a number series), then the rows in the one order of a
   * list (`lockStepRecords`). */
  const holdRows = (
    view: RequestRuntimeView,
    company: string | null,
    action: CompiledTickAction,
    rows: readonly TickedRow[],
  ) =>
    unchanged(view, company, rows, async (client, target) => {
      const scope = {
        tenantId: view.tenantId,
        environmentId: view.environmentId,
      };
      for (const operationId of [
        ...new Set(rows.map((row) => operationOf(action, row.entityId) ?? '')),
      ].sort())
        await lockStepKeys(
          client,
          target,
          view,
          scope,
          company ?? '',
          [],
          operationId,
          // An action on ticked rows that makes a record of its own is not done
          // for all of them in one: `each` is its only way.
          () => Promise.reject(new Error('a company is not locked here')),
        );
      await withModuleRuntimeRole(client, () =>
        lockStepRecords(
          client,
          target,
          scope,
          rows.map(({ entityId, recordId }) => ({ entityId, recordId })),
        ),
      );
    });

  const engineOf = (action: CompiledTickAction): TickedHalf | undefined =>
    engines.of(action.kind)?.ticked;
  /** The half of an act that opens a paper and does nothing else. */
  const papersOf = (action: CompiledTickAction) =>
    action.opens && engines.of(action.kind)?.papers;
  /** An act of an engine that takes each row by itself, as its button does. */
  const engineRow = (action: CompiledTickAction) => {
    const engine = engines.of(action.kind);
    const entry = buttonEntry(action.kind);
    return entry?.family === 'engine' &&
      engine &&
      !engine.ticked &&
      !engine.papers
      ? tickedEngineRow(engine, entry)
      : null;
  };
  const operationIds = async (
    view: RequestRuntimeView,
    action: CompiledTickAction,
    entityId: string,
  ): Promise<readonly string[] | null> => {
    const engine = engineOf(action);
    if (engine) return engine.operationIds(view, action, entityId);
    const operationId = operationOf(action, entityId);
    if (STEP_CATALOG[action.kind].family === 'engine')
      return (
        (engineRow(action) &&
          action.on.find((one) => one.entityId === entityId)?.operationIds) ??
        null
      );
    // An entry that puts rows together does nothing without its engine.
    return STEP_CATALOG[action.kind].ticked?.by === 'row' &&
      operationId !== undefined &&
      definitionOf(view, operationId)
      ? [operationId]
      : null;
  };
  /** The record types whose rows this person may do it on: exactly the action's
   * own right, in the company of the rows. */
  const mayOn = async (
    view: RequestRuntimeView,
    company: string | null,
    action: CompiledTickAction,
  ): Promise<ReadonlySet<string>> => {
    const allowed = new Set<string>();
    const half = engineOf(action);
    const papers = papersOf(action);
    for (const { entityId } of action.on) {
      if (action.opens) {
        if (await papers?.may({ view, company }, entityId))
          allowed.add(entityId);
        continue;
      }
      if (half?.may) {
        if (await half.may({ view, company, action })) allowed.add(entityId);
        continue;
      }
      const ids = await operationIds(view, action, entityId);
      // Its engine alone says who may.
      if (ids?.length === 0) {
        if (
          await engineRow(action)!.may(
            { view, company },
            { entityId, recordId: null },
          )
        )
          allowed.add(entityId);
        continue;
      }
      if (
        ids !== null &&
        (await operations.previewTaskEligibility(
          view as OperationView,
          ids,
          company,
        )) === 'eligible'
      )
        allowed.add(entityId);
    }
    return allowed;
  };
  const may = async (
    view: RequestRuntimeView,
    company: string | null,
    action: CompiledTickAction,
  ): Promise<boolean> => (await mayOn(view, company, action)).size > 0;
  /** Rows this person may do something about. The others are not told of. */
  const own = async (
    { view, company, action }: Pick<TickRequest, 'view' | 'company' | 'action'>,
    rows: readonly Pick<
      TickedRow,
      'entityId' | 'recordId' | 'rowId' | 'stands'
    >[],
  ): Promise<ReadonlySet<string>> => {
    const allowed = await mayOn(view, company, action);
    const found = new Set<string>();
    const engine = engineRow(action);
    const half = engineOf(action);
    if (half?.mine) {
      const types = rows.filter(({ entityId }) => allowed.has(entityId));
      return types.length
        ? half.mine({ view, company, action }, types)
        : new Set();
    }
    for (const row of rows) {
      const { entityId, recordId } = row;
      if (
        allowed.has(entityId) &&
        (!engine || (await engine.may({ view, company }, row))) &&
        (await operations.mayTouchRecord(
          view as OperationView,
          entityId,
          standsForRow(row),
        ))
      )
        found.add(recordId);
    }
    return found;
  };
  const admitted = async (
    request: Pick<TickRequest, 'view' | 'company' | 'action' | 'rows'>,
  ) => {
    if (
      !request.rows.length ||
      request.rows.length > request.action.most ||
      new Set(request.rows.map((row) => row.recordId)).size !==
        request.rows.length
    )
      return false;
    const touched = await own(request, request.rows);
    return request.rows.every((row) => touched.has(row.recordId));
  };

  /** One press of these rows, inside the transaction of its caller. */
  const pressed = async (
    request: TickRequest,
    key: string,
    rows: readonly TickPressed[],
    follows: Follows,
    prepared: unknown,
  ) => {
    const half = engineOf(request.action);
    const results = await (half
      ? half.run({ ...request, key, rows }, prepared)
      : rowEngine(follows).run({ ...request, key, rows }));
    const digests = followDigests(follows);
    return {
      results: results.map((result) => ({
        ...result,
        digest: digestOf(request, [result], rows, digests),
      })),
      digest: digestOf(request, results, rows, digests),
    };
  };
  const rehearsed = async (
    request: TickRequest,
    rows: readonly TickPressed[],
    follows: Follows,
  ) => {
    const key = randomUUID();
    const prepared = await engineOf(request.action)?.prepare?.({
      ...request,
      key,
      rows,
    });
    return rehearseConfirmedSteps(
      pool,
      trustedContextForRequestRuntimeView(request.view),
      randomUUID(),
      () => pressed(request, key, rows, follows, prepared),
    );
  };

  /** SCAN-1: the papers of these rows, for an act that writes nothing; null for
   * who may not, and for any act that does more. */
  const open = async (
    request: Pick<TickRequest, 'view' | 'company' | 'action' | 'rows'>,
  ) => {
    const papers = papersOf(request.action);
    return papers && (await admitted(request)) ? papers.open(request) : null;
  };

  const review = async (request: TickRequest): Promise<TickReview> => {
    if (request.action.opens) return { status: 'withheld' };
    if (!(await admitted(request))) return { status: 'withheld' };
    const { action, rows } = request;
    const engine = engineRow(action);
    // An engine reads by itself, and writes nothing until the yes.
    const lookAt = engine
      ? async (row: TickPressed) => {
          await unchanged(request.view, request.company, [row], null);
          const result = engine.result(row, await engine.read(request, row));
          return [
            {
              ...result,
              digest: digestOf(request, [result], [row], new Map()),
            },
          ];
        }
      : async (row: TickPressed) =>
          (await rehearsed(request, [row], follows)).results;
    const follows: Follows = engine ? new Map() : await followsOf(request);
    if (action.together === 'all')
      try {
        const { results, digest } = await rehearsed(request, rows, follows);
        return { status: 'ready', results, refused: [], left: [], digest };
      } catch (error) {
        if (error instanceof TickRowsLeft)
          return { status: 'left', left: error.recordIds };
        if (error instanceof TickFiguresChanged)
          return {
            status: 'refused',
            at: null,
            error: new TickRefusal(
              'Something changed while this was worked out. Look again.',
            ),
          };
        const refused = refusedAt(error);
        const question = await engineOf(action)?.questionOf?.(
          { ...request, key: randomUUID() },
          refused.error,
        );
        return question
          ? { status: 'question', question }
          : { status: 'refused', ...refused };
      }
    const results: (TickResult & { digest: string })[] = [];
    const refused: TickRefused[] = [];
    const left: string[] = [];
    const { stop, waits } = turns();
    for (const row of rows) {
      const wait = waits(row);
      if (wait) {
        refused.push(wait);
        continue;
      }
      try {
        results.push(...(await lookAt(row)));
      } catch (error) {
        stop(row);
        if (error instanceof TickRowsLeft) left.push(row.recordId);
        else
          refused.push({
            at: { recordId: row.recordId },
            error: refusedAt(error).error,
          });
      }
    }
    return {
      status: 'ready',
      results,
      refused,
      left,
      digest: digestOf(request, results, rows, followDigests(follows)),
    };
  };

  /** Which of these keys an accepted press wrote under, for this person. */
  const standing = async (
    view: RequestRuntimeView,
    keys: readonly string[],
  ): Promise<ReadonlySet<string>> =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        new Set(
          (
            await client.query<{ key: string }>(
              `SELECT idempotency_key::text AS key
                 FROM platform.semantic_operation_receipts
                WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3)
                  AND idempotency_key = ANY($4::uuid[])`,
              [
                view.tenantId,
                view.environmentId,
                view.principalId,
                keys as string[],
              ],
            )
          ).rows.map((row) => row.key),
        ),
    );

  /** What this very form of this person did already, asked first of all: also
   * when the button or a right went away since. Of a button that puts rows
   * together, what it made; of any other, which rows it did. */
  const did = async (
    {
      view,
      company,
      action,
      rows,
    }: Pick<TickRequest, 'view' | 'company' | 'rows'> & {
      readonly action: CompiledTickAction | null;
    },
    key: string,
  ): Promise<{
    readonly rows: ReadonlySet<string>;
    readonly made: readonly NonNullable<TickResult['made']>[];
  }> => {
    const engine = action && engineOf(action);
    if (engine) {
      const made = await engine.before(
        { view, company, action, rows, key },
        (keys) => standing(view, keys),
      );
      return {
        rows: new Set(made ? rows.map(({ recordId }) => recordId) : []),
        made: made ?? [],
      };
    }
    const found = await standing(
      view,
      rows.map(({ recordId }) => rowKey(key, recordId)),
    );
    const done = new Set(
      rows
        .filter(({ recordId }) => found.has(rowKey(key, recordId)))
        .map(({ recordId }) => recordId),
    );
    const byItself = action && engineRow(action);
    if (byItself)
      for (const row of rows)
        if (
          !done.has(row.recordId) &&
          (await byItself.did(
            { view, company },
            row,
            rowKey(key, row.recordId),
          ))
        )
          done.add(row.recordId);
    return { rows: done, made: [] };
  };

  const press = async (
    request: TickRequest,
    key: string,
    digest: string,
  ): Promise<TickOutcome> => {
    const { action, rows, view } = request;
    if (action.opens) return { status: 'withheld' };
    const context = trustedContextForRequestRuntimeView(view);
    const commit = async (
      attempt: string,
      own: readonly TickPressed[],
      follows: Follows,
      read: string | undefined,
    ) => {
      const prepared = await engineOf(action)?.prepare?.({
        ...request,
        key,
        rows: own,
      });
      return commitConfirmedSteps(pool, context, attempt, async () => {
        const done = await pressed(request, key, own, follows, prepared);
        // `each` has one result for its one row.
        const now =
          action.together === 'all' ? done.digest : done.results[0]?.digest;
        if (now !== read) throw new TickFiguresChanged();
        return done.results;
      });
    };
    if (action.together === 'all') {
      const before = async (): Promise<TickOutcome | null> => {
        const { rows: done, made } = await did(request, key);
        return done.size ? { status: 'before', made } : null;
      };
      try {
        const earlier = await before();
        if (earlier) return earlier;
        if (!(await admitted(request))) return { status: 'withheld' };
        try {
          return {
            status: 'done',
            results: await commit(key, rows, await followsOf(request), digest),
            refused: [],
            left: [],
            changed: [],
            before: [],
            unknown: [],
            waiting: [],
          };
        } catch (error) {
          // The same form sent twice at one moment: the first one stands.
          const first = await before();
          if (first) return first;
          if (error instanceof TickRowsLeft)
            return { status: 'left', left: error.recordIds };
          if (error instanceof TickFiguresChanged) return { status: 'changed' };
          const refused = refusedAt(error);
          if (uncertainFailure(refused.error)) return { status: 'unknown' };
          return { status: 'refused', ...refused };
        }
      } catch (error) {
        // Not even whether it was done can be asked now.
        if (uncertainFailure(error)) return { status: 'unknown' };
        throw error;
      }
    }
    const done: TickResult[] = [];
    const refused: TickRefused[] = [];
    const left: string[] = [];
    const changed: string[] = [];
    const before: string[] = [];
    const unknown: string[] = [];
    const waiting: string[] = [];
    const began = performance.now();
    let begun = false;
    const byItself = engineRow(action);
    const stands = async (row: TickPressed) =>
      (await did({ ...request, rows: [row] }, key)).rows.size > 0;
    /** One row of an engine: read again, compared, and then done by it. */
    const engineRun = async (row: TickPressed) => {
      await unchanged(view, request.company, [row], null);
      const again = await byItself!.read(request, row);
      const read = digestOf(
        request,
        [byItself!.result(row, again)],
        [row],
        new Map(),
      );
      if (read !== row.digest) throw new TickFiguresChanged();
      return byItself!.run(row, again, rowKey(key, row.recordId));
    };
    const open: TickPressed[] = [];
    for (const row of rows)
      try {
        if (await stands(row)) before.push(row.recordId);
        else open.push(row);
      } catch (error) {
        if (!uncertainFailure(error)) throw error;
        unknown.push(row.recordId);
      }
    if (open.length && !(await admitted({ ...request, rows: open }))) {
      if (!before.length && !unknown.length) return { status: 'withheld' };
      for (const { entityId, recordId } of open.splice(0))
        refused.push({
          at: { recordId },
          error: new SemanticOperationPolicyDeniedError(
            operationOf(action, entityId) ?? action.operationId,
            view as OperationView,
          ),
        });
    }
    const { stop, waits } = turns();
    for (const row of rows) {
      const { recordId } = row;
      if (unknown.includes(recordId)) stop(row);
      if (!open.includes(row)) continue;
      const wait = waits(row);
      if (wait) {
        refused.push(wait);
        continue;
      }
      if (begun && performance.now() - began > EACH_GOES_ON_FOR) {
        waiting.push(recordId);
        continue;
      }
      begun = true;
      try {
        if (byItself) {
          done.push(await engineRun(row));
          continue;
        }
        const follows = await followsOf({ ...request, rows: [row] });
        done.push(
          ...(await commit(rowKey(key, recordId), [row], follows, row.digest)),
        );
      } catch (error) {
        // What a later press finds changed may be the work of the same form.
        const now = await stands(row).catch((fault: unknown) => {
          if (!uncertainFailure(fault)) throw fault;
          return null;
        });
        if (now) {
          before.push(recordId);
          continue;
        }
        stop(row);
        const { error: why } = refusedAt(error);
        if (now === null || uncertainFailure(why)) unknown.push(recordId);
        else if (error instanceof TickRowsLeft) left.push(recordId);
        else if (error instanceof TickFiguresChanged) changed.push(recordId);
        else refused.push({ at: { recordId }, error: why });
      }
    }
    return {
      status: 'done',
      results: done,
      refused,
      left,
      changed,
      before,
      unknown,
      waiting,
    };
  };

  return {
    may,
    own,
    /** What the engine of an act calls a row, where it has a name for it. */
    called: async (
      {
        view,
        company,
        action,
      }: Pick<TickRequest, 'view' | 'company' | 'action'>,
      row: Pick<TickedRow, 'entityId' | 'recordId' | 'rowId' | 'stands'>,
    ): Promise<string | null> => {
      const papers = papersOf(action);
      if (papers) return papers.called?.({ view, company }, row) ?? null;
      return (
        engines.of(action.kind)?.called?.(view, {
          entityId: row.entityId,
          recordId: standsForRow(row),
          company,
          // Only a row that is itself the thing: the others are known by their record.
          rowId: row.stands === undefined ? null : row.recordId,
        }) ?? null
      );
    },
    /** The record type a link names, for a row that is known by it. */
    linkTarget: async (
      view: RequestRuntimeView,
      relationId: string,
    ): Promise<string | null> =>
      (await storageOf(pool, view)).relations.find(
        (relation) => relation.relationId === relationId,
      )?.targetEntityId ?? null,
    questions: (action: CompiledTickAction): readonly TickQuestion[] =>
      engineOf(action)?.questions?.(action) ?? [],
    /** What each row starts with, where an engine asks; or why it cannot be. */
    starts: async (
      view: RequestRuntimeView,
      company: string | null,
      action: CompiledTickAction,
      rows: readonly Pick<
        TickedRow,
        'entityId' | 'recordId' | 'rowId' | 'stands'
      >[],
    ): Promise<ReadonlyMap<string, TickStart | TickRefused>> => {
      const found = new Map<string, TickStart | TickRefused>();
      if (!action.asks.some(({ own }) => own)) return found;
      const engine = engineRow(action);
      const touched = await own({ view, company, action }, rows);
      const half = engineOf(action);
      if (half?.starts) {
        const given = await half.starts(
          { view, company, action },
          rows.filter(({ recordId }) => touched.has(recordId)),
        );
        for (const [recordId, start] of given)
          found.set(
            recordId,
            start instanceof TickRefusal
              ? { at: { recordId }, error: start }
              : start,
          );
      }
      if (!engine) return found;
      for (const row of rows)
        if (touched.has(row.recordId))
          found.set(
            row.recordId,
            await engine
              .start({ view, company }, row)
              .catch((error: unknown): TickRefused => {
                if (!(error instanceof TickRefusal)) throw error;
                return { at: { recordId: row.recordId }, error };
              }),
          );
      return found;
    },
    open,
    review,
    did,
    press,
  };
}
export type TickRunGateway = ReturnType<typeof tickRun>;

/** The sentences of an engine about what it did, as anybody may read them. */
function notesOf(result: unknown): readonly string[] {
  const { notes, noteReads } = (result ?? {}) as {
    readonly notes?: unknown;
    readonly noteReads?: readonly { readonly plain?: unknown }[];
  };
  return Array.isArray(notes)
    ? notes.map((note, at) => String(noteReads?.[at]?.plain ?? note))
    : [];
}
