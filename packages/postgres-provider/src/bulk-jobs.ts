/**
 * BULK-1: one change to many records, done in pieces (migration 0400).
 *
 * The AI, a button of a list and a step of a workflow hand in the same
 * description (`bulk-change.ts`). It names a declared operation, so this file
 * knows no record type, no page and no trade, and it gives nobody a right:
 *
 * - `prepare` reads the list as the person, writes down each record with the
 *   revision that was seen, its old and its new values, and says how many.
 * - `advance` does the next pieces, as the person who asks, whose rights are
 *   read again for each record by the operation's own door.
 *
 * Ordinary fields go many together: one transaction, in which each record
 * passes the ordinary door as an imported row does (`withRecordWriterChildRequest`)
 * and is marked as done. So a record is changed and marked, or neither. What
 * that transaction does not take goes by itself, as all other operations do:
 * written down first, then sent under a key of its own, which the door takes
 * once. A record that anyone changed after it was seen is left as it is.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import {
  BulkDescriptionSchema,
  bulkReads,
  bulkValueOf,
  bulkValueRefusal,
  sameBulkValue,
  writableBulkValue,
  type BulkDescription,
} from '../../canonical-model/src/bulk-change.js';
import {
  localName,
  pinnedCatalog,
  warnsBeforeMove,
  type PinnedCatalog,
  type QueryCatalogEntry,
} from '../../operations-agent/src/catalog.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { SHARED_LIST_QUERY_VERSION } from '../../runtime/src/list-behavior/index.js';
import { personFacingRefusal } from '../../runtime/src/refusal-sentences.js';
import {
  moveDeclaresLinkedStep,
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationPolicyDeniedError,
  evaluateRegisteredOperationPrecondition,
  type RegisteredOperationDefinition,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  aiMay,
  deedAmount,
  type AiDeed,
  type AiLimit,
} from '../../operations-agent/src/run-rights.js';
import {
  commitRecordWrites,
  recordWriterRequestKey,
  withRecordWriterChildRequest,
} from './record-writer-transaction.js';
import { withTrustedRequestTransaction } from './request-context.js';
import {
  withWorkflowTransaction,
  type WorkflowScope,
} from './workflow-consumer.js';

export type BulkState =
  'gathering' | 'shown' | 'running' | 'paused' | 'stopped' | 'done';

export interface BulkJob {
  readonly jobId: string;
  readonly companyId: string;
  readonly description: BulkDescription;
  readonly contract: string;
  readonly together: boolean;
  readonly undoOf: string | null;
  /** An AI began it, and what it said of it; `null`: a person did. */
  readonly deed: BulkDeed | null;
  readonly state: BulkState;
  /** Why it waits, when nobody paused it. */
  readonly why: string | null;
  readonly total: number;
  readonly done: number;
  readonly skipped: number;
  readonly failed: number;
  readonly madeAt: string;
  readonly beganAt: string | null;
  readonly endedAt: string | null;
}
/** What the AI does with a job, in the words its limits are asked in. All
 * records together count as one amount: never less than the largest of them. */
export interface BulkDeed {
  readonly kinds: AiDeed['kinds'];
  readonly recordTypeIds: readonly string[];
  readonly amount: { readonly currency: string; readonly total: string } | null;
  /** A person said yes to it, so a limit that only asks has its answer. */
  readonly byPerson: boolean;
}
export type BulkRecordState =
  'open' | 'alone' | 'begun' | 'done' | 'skipped' | 'failed';
export interface BulkRecord {
  readonly ordinal: number;
  readonly recordId: string;
  readonly label: string | null;
  readonly before: Readonly<Record<string, ImmutableJsonValue>>;
  readonly after: Readonly<Record<string, ImmutableJsonValue>>;
  readonly state: BulkRecordState;
  readonly why: string | null;
}
export interface BulkReason {
  readonly state: 'skipped' | 'failed';
  readonly why: string | null;
  readonly count: number;
}
export interface BulkPreview {
  readonly job: BulkJob;
  /** A few records that will change, with their old and new values. */
  readonly examples: readonly BulkRecord[];
  /** Of those that will not: how many, and why. */
  readonly left: readonly BulkReason[];
  /** What the operation moves, added up; `null`: it cannot be told. */
  readonly amounts: Readonly<Record<string, string>> | null;
}
interface Taken {
  readonly ordinal: number;
  readonly recordId: string;
  readonly revision: number;
  readonly before: Readonly<Record<string, ImmutableJsonValue>>;
  readonly after: Readonly<Record<string, ImmutableJsonValue>>;
  readonly again: boolean;
}
interface Mark {
  readonly ordinal: number;
  readonly state: Exclude<BulkRecordState, 'begun'>;
  readonly why?: string;
  readonly revision?: number | null;
}

/** The job as described cannot be done; nothing was written. */
export class BulkRefusal extends Error {
  override readonly name = 'BulkRefusal';
}
/** It is not there, not theirs, or not in a state for this. */
export class BulkNotNow extends Error {
  override readonly name = 'BulkNotNow';
}

/** No record has this id: a list is read from its beginning. */
const NOBODY = '00000000-0000-0000-0000-000000000000';
/** Rows of one read of a list, and of one write into the job. */
const PAGE = 100;
/** One transaction takes this many records at most, and begins no other one
 * after this long: people who work beside it wait for no more than a piece. */
const TOGETHER = { most: 50, milliseconds: 1_000 } as const;
const TOGETHER_LIMITS = {
  statementMs: 10_000,
  lockMs: 2_000,
  totalMs: 30_000,
} as const;
/** Pieces of one job beside each other: a server mostly waits for its database. */
const PIECES_BESIDE = 2;
/** By themselves: beside each other, and how long one that was sent is not
 * sent again by anybody else. */
const ALONE = { beside: 3, most: 12, holdSeconds: 120 } as const;
/** So many in a row that the person has no right to: the right is gone, and
 * trying the rest would only fill the log. */
const NO_RIGHT_AFTER = 10;
const EXAMPLES = 5;

export const BULK_SAYS = {
  already: 'It has this value already.',
  empty: 'A field that the new value is worked out from is empty.',
  tooLarge: 'The new value does not fit the field.',
  notReadable: 'The new value cannot be worked out for this record.',
  notInState: 'It is not in a state in which this can be done.',
  changed:
    'It was changed after the preview was made, so it was left as it is.',
  noRight: 'You may not do this to this record.',
  needsAPerson: 'A person has to read a warning first, on its own page.',
  unread:
    'Its old value was not shown to you, so it cannot be put back from here.',
} as const;

const keysOf = ({ inputContract }: RegisteredOperationDefinition) =>
  new Set<string>(inputContract?.closedArgumentKeys ?? []);

/** What the job rests on: another contract of the operation asks for a new job. */
const contractOf = (operation: RegisteredOperationDefinition): string =>
  createHash('sha256').update(JSON.stringify(operation)).digest('hex');

/**
 * Many together only for a plain edit of a record's own fields: no yes, no
 * stock, no money, no status, nothing done beside it. All else goes one by one.
 */
const mayGoTogether = (operation: RegisteredOperationDefinition): boolean => {
  const keys = keysOf(operation);
  return (
    operation.effect.kind === 'updateRecordEffect' &&
    operation.tier === 'o0' &&
    operation.confirmation === 'none' &&
    operation.infrastructure?.optimisticRevision === 'compareAndIncrement' &&
    keys.has('patch') &&
    keys.has('expectedRevision')
  );
};

/** Where the operation says what amount it is about (its approval). */
const amountOf = ({ effect }: RegisteredOperationDefinition) =>
  effect.kind === 'transitionStateEffect' ? effect.approval?.amount : undefined;

interface Moves {
  readonly currency: string;
  readonly total: string;
}
/** That amount, where these values of a record have it. */
function movesOf(
  {
    fieldId,
    currencyFieldId,
    currencyCode,
  }: NonNullable<ReturnType<typeof amountOf>>,
  values: SemanticRecordDto['values'],
): Moves | null {
  const total = values[fieldId];
  const currency = currencyFieldId ? values[currencyFieldId] : currencyCode;
  return typeof total === 'string' && typeof currency === 'string'
    ? {
        currency,
        total: String(
          writableBulkValue({ fieldKind: 'moneyFieldType' }, total),
        ),
      }
    : null;
}

const FITS: readonly string[] = [
  'updateRecordEffect',
  'archiveRecordEffect',
  'restoreRecordEffect',
  'transitionStateEffect',
  'registeredCapabilityEffect',
];

function labelOf(record: SemanticRecordDto): string | null {
  const texts = Object.entries(record.values).filter(
    (entry): entry is [string, string] =>
      typeof entry[1] === 'string' && entry[1] !== '',
  );
  for (const suffix of ['_number', '_name', '_sku', '_code', '_title']) {
    const found = texts.find(([id]) => localName(id).endsWith(suffix));
    if (found) return found[1].slice(0, 300);
  }
  return null;
}

/** An exact amount added to what is there, as decimal text. */
function added(sum: string | undefined, amount: string): string | null {
  const parts = [sum ?? '0', amount].map((one) =>
    /^(-?)(\d+)(?:\.(\d+))?$/u.exec(one),
  );
  if (parts.some((one) => !one)) return null;
  const places = Math.max(...parts.map((one) => one![3]?.length ?? 0));
  // A credit and a bill do not cancel out: what is moved counts.
  const total = parts.reduce(
    (all, one) => all + BigInt(one![2]! + (one![3] ?? '').padEnd(places, '0')),
    0n,
  );
  const digits = String(total).padStart(places + 1, '0');
  return places
    ? `${digits.slice(0, -places)}.${digits.slice(-places)}`
    : digits;
}

export class BulkJobs {
  constructor(
    private readonly pool: Pool,
    private readonly operations: Pick<
      SemanticOperationGateway,
      | 'invoke'
      | 'prepareIssueConfirmation'
      | 'previewMoveWarnings'
      | 'previewMoveStop'
    >,
    private readonly queries: Pick<SemanticQueryGateway, 'invoke'>,
    private readonly mediation: Pick<
      SemanticOperationMediationAuthority,
      'issueInvocation' | 'issueOrdinaryGrant'
    >,
    /** All pages of the list as they are at one moment. */
    private readonly snapshot: <T>(work: () => Promise<T>) => Promise<T>,
    /** Whether an operation was done under a key, whatever became of its answer. */
    private readonly receipt: (
      operationId: string,
      key: string,
    ) => Promise<{ readonly revision: number | null } | null>,
    /** The limits that hold for the AI in a company; only to be read. */
    private readonly limits: (
      view: RequestRuntimeView,
      companyId: string,
    ) => Promise<readonly AiLimit[]>,
  ) {}

  #ask<T>(
    view: RequestRuntimeView,
    call: string,
    values: readonly unknown[],
  ): Promise<T> {
    return withTrustedRequestTransaction(
      this.pool,
      trustedContextForRequestRuntimeView(view),
      (client) => ask<T>(client, call, values),
    );
  }

  /** The operation as it stands now, or why it is none for many records. */
  #operation(
    view: RequestRuntimeView,
    operationId: string,
  ): { catalog: PinnedCatalog; operation: RegisteredOperationDefinition } {
    const catalog = pinnedCatalog(view);
    const operation = catalog.operations.find(
      (one) => one.operationId === operationId,
    );
    if (!operation) throw new BulkRefusal('There is no such operation.');
    const { kind } = operation.effect;
    if (!FITS.includes(kind) || !keysOf(operation).has('recordId'))
      throw new BulkRefusal(
        'This operation is not one that changes records that are there.',
      );
    // Without it a record that was changed since could not be told.
    if (!keysOf(operation).has('expectedRevision'))
      throw new BulkRefusal(
        'This operation does not say which state of a record it rests on, so it cannot be done to many at once.',
      );
    if (
      moveDeclaresLinkedStep(view, operationId) ||
      ('opens' in operation && operation.opens) ||
      ('lineFill' in operation && operation.lineFill) ||
      ('booking' in operation && operation.booking) ||
      ('billAgain' in operation && operation.billAgain) ||
      ('documentSend' in operation && operation.documentSend)
    )
      throw new BulkRefusal(
        'This operation asks something of its own for each record, so it is done on the record’s page.',
      );
    return { catalog, operation };
  }

  /**
   * Finds the records, works out what each would get, and keeps it. Nothing
   * is changed. How long it takes grows with the number; nothing refuses it.
   */
  async prepare(
    view: RequestRuntimeView,
    companyId: string,
    described: unknown,
  ): Promise<BulkPreview> {
    const parsed = BulkDescriptionSchema.safeParse(described);
    if (!parsed.success)
      throw new BulkRefusal(
        `The job is not described well: ${parsed.error.issues[0]?.path.join('.') ?? ''} ${parsed.error.issues[0]?.message ?? ''}`,
      );
    const description = parsed.data;
    const { catalog, operation } = this.#operation(
      view,
      description.operationId,
    );
    const list = catalog.query(description.queryId);
    if (
      !list ||
      list.queryType !== 'list' ||
      list.sourceEntityId !== catalog.operationEntity(operation)
    )
      throw new BulkRefusal(
        'The list does not show the records that this operation changes.',
      );
    const scope = list.legalEntityScope?.operand.parameterId;
    if (scope && description.list[scope] !== companyId)
      throw new BulkRefusal('The list is of another company.');
    const contract = operation.inputContract;
    const keys = keysOf(operation);
    const fields = new Map(
      (contract?.fields ?? []).map((one) => [one.fieldId, one]),
    );
    const writable = new Set(contract?.writableFieldIds ?? []);
    const change = Object.entries(description.change);
    if (change.length > 0 !== keys.has('patch'))
      throw new BulkRefusal(
        keys.has('patch')
          ? 'Nothing is said about what the records get.'
          : 'This operation takes no new values.',
      );
    if (description.arguments && !keys.has('arguments'))
      throw new BulkRefusal('This operation asks nothing beside the record.');
    for (const [fieldId, value] of change) {
      const target = fields.get(fieldId);
      if (!target || !writable.has(fieldId))
        throw new BulkRefusal(
          `${localName(fieldId)} is not a field it writes.`,
        );
      const refused = bulkValueRefusal(target, value);
      if (refused)
        throw new BulkRefusal(
          refused === 'readsALink'
            ? 'A new value is worked out from the record’s own fields only.'
            : `${localName(fieldId)} is no number and no date, so it cannot be worked out.`,
        );
      if ('set' in value) {
        if (value.set === null && target.required)
          throw new BulkRefusal(`${localName(fieldId)} cannot be empty.`);
        if (
          target.enumOptionIds.length > 0 &&
          value.set !== null &&
          !target.enumOptionIds.includes(String(value.set))
        )
          throw new BulkRefusal(
            `${localName(fieldId)} takes one of: ${target.enumOptionIds.join(', ')}.`,
          );
      }
    }
    const amount = amountOf(operation);
    // Old values, what the new ones are worked out from, and what it moves.
    const needed = [
      ...new Set([
        ...change.flatMap(([fieldId, value]) => [fieldId, ...bulkReads(value)]),
        ...(amount ? [amount.fieldId] : []),
        ...(amount?.currencyFieldId ? [amount.currencyFieldId] : []),
      ]),
    ];
    const beside = this.#besideList(catalog, list, needed);
    let amounts: Record<string, string> | null =
      operation.tier === 'o0' || amount ? {} : null;

    const found = new Map<
      string,
      { readonly record: SemanticRecordDto; readonly row: ImmutableJsonValue }
    >();
    await this.snapshot(async () => {
      for await (const page of this.#pages(view, description)) {
        const more = beside
          ? await this.#valuesOf(
              view,
              beside,
              companyId,
              page.map(({ recordId }) => recordId),
            )
          : null;
        for (const record of page) {
          const values = { ...more?.get(record.recordId), ...record.values };
          const worked = change.map(
            ([fieldId, value]) =>
              [
                fieldId,
                bulkValueOf(fields.get(fieldId)!, value, values),
              ] as const,
          );
          const cannot = worked.flatMap(([, one]) =>
            'cannot' in one ? [one.cannot] : [],
          )[0];
          const after = Object.fromEntries(
            worked.flatMap(([fieldId, one]) =>
              'value' in one &&
              !(
                Object.hasOwn(values, fieldId) &&
                sameBulkValue(fields.get(fieldId)!, one.value, values[fieldId])
              )
                ? [[fieldId, one.value]]
                : [],
            ),
          );
          const why = cannot
            ? BULK_SAYS[cannot]
            : change.length > 0 && Object.keys(after).length === 0
              ? BULK_SAYS.already
              : evaluateRegisteredOperationPrecondition(
                    operation.precondition,
                    values,
                  ).outcome === 'refused'
                ? BULK_SAYS.notInState
                : null;
          const moves =
            !why && amount
              ? // A list has no total that is worked out from lines.
                (movesOf(amount, values) ??
                (await this.#movesNow(
                  view,
                  catalog,
                  amount,
                  companyId,
                  record.recordId,
                )))
              : null;
          if (!why && amounts && amount) {
            const sum = moves && added(amounts[moves.currency], moves.total);
            if (!moves || sum === null) amounts = null;
            else amounts[moves.currency] = sum;
          }
          found.set(record.recordId, {
            record,
            row: {
              id: record.recordId,
              revision: record.revision,
              label: labelOf(record),
              before: {
                ...Object.fromEntries(
                  Object.keys(after).flatMap((fieldId) =>
                    Object.hasOwn(values, fieldId)
                      ? [
                          [
                            fieldId,
                            writableBulkValue(
                              fields.get(fieldId)!,
                              values[fieldId],
                            ),
                          ],
                        ]
                      : [],
                  ),
                ),
                // What it is about, which is looked at again at its turn.
                ...(amount && moves
                  ? { [amount.fieldId]: `${moves.currency} ${moves.total}` }
                  : {}),
              },
              after: why ? {} : after,
              state: why ? 'skipped' : 'open',
              why,
            } as unknown as ImmutableJsonValue,
          });
        }
      }
    });

    const jobId = randomUUID();
    await this.#ask(view, 'bulk_job_make($1,$2,$3,$4,$5)', [
      companyId,
      jobId,
      JSON.stringify(description),
      contractOf(operation),
      mayGoTogether(operation),
    ]);
    // By record id: two jobs over the same records then lock them in one order.
    const rows = [...found]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([, { row }]) => row);
    for (let from = 0; from < rows.length; from += PAGE * 10)
      await this.#ask(view, 'bulk_job_gather($1,$2,$3,$4)', [
        companyId,
        jobId,
        from + 1,
        JSON.stringify(rows.slice(from, from + PAGE * 10)),
      ]);
    const job = await this.#ask<BulkJob>(view, 'bulk_job_show($1,$2)', [
      companyId,
      jobId,
    ]);
    return this.#shown(view, job, amounts);
  }

  async #shown(
    view: RequestRuntimeView,
    job: BulkJob,
    amounts: BulkPreview['amounts'],
  ): Promise<BulkPreview> {
    const [examples, left] = await Promise.all([
      this.records(view, job.companyId, job.jobId, ['open'], 0, EXAMPLES),
      this.reasons(view, job.companyId, job.jobId),
    ]);
    return { job, examples, left, amounts };
  }

  /** The list page by page, or the ticked rows of it. */
  async *#pages(
    view: RequestRuntimeView,
    { queryId, list: asked, recordIds }: BulkDescription,
  ): AsyncGenerator<readonly SemanticRecordDto[]> {
    const request = isObject(asked.list) ? asked.list : {};
    const read = async (more: Record<string, unknown>) => {
      const result = await this.queries.invoke(view as never, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
          includeArchived: false,
          ...asked,
          list: {
            matchMode: 'substring',
            relationLabels: [],
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            search: '',
            ...request,
            sort: [],
            pageSize: PAGE,
            cursor: null,
            ...more,
          },
        } as unknown as ImmutableJsonValue,
      });
      if (result.outcome === 'unsupported')
        throw new BulkRefusal('This list cannot be read record by record.');
      return result;
    };
    // A list may itself stand for certain records only: ticked rows are then
    // those of them.
    const only = Array.isArray(request.recordIds)
      ? new Set(request.recordIds.map(String))
      : null;
    if (recordIds || only) {
      const all = [...new Set(recordIds ?? only)].filter(
        (id) => !only || only.has(id),
      );
      for (let from = 0; from < all.length; from += PAGE)
        yield (await read({ recordIds: all.slice(from, from + PAGE) })).records;
      return;
    }
    // Behind the last one, not by page number: a page costs the same however
    // many records there are.
    for (let last: string | undefined = NOBODY; last !== undefined;) {
      const result = await read({ afterRecordId: last });
      yield result.records;
      last = result.listCoverage?.hasMore
        ? result.records.at(-1)?.recordId
        : undefined;
    }
  }

  /** Another list of the same record type that shows what this one leaves out. */
  #besideList(
    catalog: PinnedCatalog,
    list: QueryCatalogEntry,
    needed: readonly string[],
  ): QueryCatalogEntry | null {
    const shows = (one: QueryCatalogEntry) =>
      new Set(one.selections.map(({ fieldId }) => fieldId));
    const missing = needed.filter((fieldId) => !shows(list).has(fieldId));
    if (missing.length === 0) return null;
    return (
      catalog.queries.find(
        (one) =>
          one.queryType === 'list' &&
          one.sourceEntityId === list.sourceEntityId &&
          one.queryId !== list.queryId &&
          missing.every((fieldId) => shows(one).has(fieldId)),
      ) ?? null
    );
  }

  async #valuesOf(
    view: RequestRuntimeView,
    query: QueryCatalogEntry,
    companyId: string,
    recordIds: readonly string[],
  ): Promise<ReadonlyMap<string, SemanticRecordDto['values']>> {
    if (recordIds.length === 0) return new Map();
    const scope = query.legalEntityScope?.operand.parameterId;
    const found = new Map<string, SemanticRecordDto['values']>();
    for await (const page of this.#pages(view, {
      operationId: '',
      queryId: query.queryId,
      list: scope ? { [scope]: companyId } : {},
      recordIds: [...recordIds],
      change: {},
    }))
      for (const { recordId, values } of page) found.set(recordId, values);
    return found;
  }

  look(view: RequestRuntimeView, companyId: string, jobId: string) {
    return this.#ask<BulkJob>(view, 'bulk_job_look($1,$2)', [companyId, jobId]);
  }

  /** This person's jobs here that wait or run, or ended in the last day; the
   * newest first, without the ticked rows. */
  mine(view: RequestRuntimeView, companyId: string, most = 50) {
    return this.#ask<readonly BulkJob[]>(view, 'bulk_jobs_mine($1,$2)', [
      companyId,
      most,
    ]);
  }

  records(
    view: RequestRuntimeView,
    companyId: string,
    jobId: string,
    states: readonly BulkRecordState[],
    after = 0,
    most = 100,
  ) {
    return this.#ask<readonly BulkRecord[]>(
      view,
      'bulk_job_rows($1,$2,$3,$4,$5)',
      [companyId, jobId, states, after, most],
    );
  }

  reasons(view: RequestRuntimeView, companyId: string, jobId: string) {
    return this.#ask<readonly BulkReason[]>(view, 'bulk_job_reasons($1,$2)', [
      companyId,
      jobId,
    ]);
  }

  /** The one yes. The same key again begins nothing a second time. `deed`: an
   * AI begins it; without one a person does, and the history says so. */
  begin(
    view: RequestRuntimeView,
    companyId: string,
    jobId: string,
    key: string,
    deed: BulkDeed | null = null,
  ) {
    return this.#turn(view, companyId, jobId, 'begin', key, null, deed);
  }

  turn(
    view: RequestRuntimeView,
    companyId: string,
    jobId: string,
    turn: 'pause' | 'goOn' | 'stop',
  ) {
    return this.#turn(view, companyId, jobId, turn, null, null);
  }

  #turn(
    view: RequestRuntimeView,
    companyId: string,
    jobId: string,
    turn: string,
    key: string | null,
    why: string | null,
    deed: BulkDeed | null = null,
  ) {
    return this.#ask<BulkJob>(view, 'bulk_job_turn($1,$2,$3,$4,$5,$6)', [
      companyId,
      jobId,
      turn,
      key,
      why,
      deed && JSON.stringify(deed),
    ]);
  }

  /**
   * A job that puts back what another one did: each old value, where nobody
   * changed the record since. It is shown, and begun, like any other.
   */
  async undo(
    view: RequestRuntimeView,
    companyId: string,
    jobId: string,
  ): Promise<BulkPreview> {
    const { description } = await this.look(view, companyId, jobId);
    const { operation } = this.#operation(view, description.operationId);
    if (operation.effect.kind !== 'updateRecordEffect')
      throw new BulkRefusal(
        'This cannot be put back with one button: only changed fields can.',
      );
    const job = await this.#ask<BulkJob>(
      view,
      'bulk_job_undo($1,$2,$3,$4,$5,$6)',
      [
        companyId,
        jobId,
        randomUUID(),
        contractOf(operation),
        mayGoTogether(operation),
        BULK_SAYS.unread,
      ],
    );
    return this.#shown(view, job, {});
  }

  /**
   * Does the next pieces, for about so long, as this person. Safe to call at
   * any time, by several at once, and after a break: each piece is somebody's
   * alone, and what is done is never done again.
   */
  async advance(
    view: RequestRuntimeView,
    companyId: string,
    jobId: string,
    milliseconds: number,
    signal?: AbortSignal,
  ): Promise<BulkJob> {
    const until = performance.now() + milliseconds;
    let job = await this.look(view, companyId, jobId);
    let denied = 0;
    while (job.state === 'running' && !signal?.aborted) {
      let operation: RegisteredOperationDefinition;
      try {
        ({ operation } = this.#operation(view, job.description.operationId));
      } catch (error) {
        if (!(error instanceof BulkRefusal)) throw error;
        return this.#turn(view, companyId, jobId, 'pause', null, 'changed');
      }
      if (contractOf(operation) !== job.contract)
        return this.#turn(view, companyId, jobId, 'pause', null, 'changed');
      if (await this.#limited(view, job))
        return this.#turn(view, companyId, jobId, 'pause', null, 'limit');
      const together = job.together
        ? await this.#pieces(view, job, operation)
        : 0;
      const alone = await this.#alone(view, job, operation);
      denied =
        alone.taken > 0 && alone.denied === alone.taken
          ? denied + alone.denied
          : 0;
      job = await this.look(view, companyId, jobId);
      if (denied >= NO_RIGHT_AFTER && job.state === 'running')
        return this.#turn(view, companyId, jobId, 'pause', null, 'noRight');
      // The rest is in other hands, or was sent and waits for its answer.
      if (together === 0 && alone.taken === 0) return job;
      if (performance.now() >= until) return job;
    }
    return job;
  }

  /** Whether the company set the AI a limit since that this job runs into.
   * Asked before each piece, as before every deed of the AI. */
  async #limited(view: RequestRuntimeView, job: BulkJob): Promise<boolean> {
    const { deed } = job;
    if (!deed) return false;
    const limits = await this.limits(view, job.companyId);
    const { may } = aiMay(limits, {
      kinds: [...deed.kinds, 'bulk'],
      recordTypeIds: deed.recordTypeIds,
      // A limit for when nobody is there was asked when the person's talk
      // began it; its records are one deed of that moment.
      somebodyThere: true,
      amount: deedAmount(deed.amount?.currency, deed.amount?.total),
    });
    return may === 'never' || (may === 'ask' && !deed.byPerson);
  }

  /** Who did it, for the history of each record. */
  readonly #channelOf = ({ deed }: BulkJob) => (deed ? 'AGENT' : 'UI');

  #inputOf(
    operation: RegisteredOperationDefinition,
    job: BulkJob,
    { recordId, revision, after }: Taken,
  ): Record<string, ImmutableJsonValue> {
    const keys = keysOf(operation);
    return {
      recordId,
      ...(keys.has('legalEntityId') ? { legalEntityId: job.companyId } : {}),
      ...(keys.has('expectedRevision') ? { expectedRevision: revision } : {}),
      ...(keys.has('patch') ? { patch: after } : {}),
      ...(keys.has('relations') ? { relations: {} } : {}),
      ...(job.description.arguments
        ? {
            arguments: job.description
              .arguments as unknown as ImmutableJsonValue,
          }
        : {}),
    };
  }

  /** Some pieces beside each other; how many records they took. The records of
   * one are held by it alone. All have ended before a fault is told. */
  async #pieces(
    view: RequestRuntimeView,
    job: BulkJob,
    operation: RegisteredOperationDefinition,
  ): Promise<number> {
    const { total, done, skipped, failed } = job;
    const left = Math.ceil((total - done - skipped - failed) / TOGETHER.most);
    const ended = await Promise.allSettled(
      Array.from({ length: Math.min(PIECES_BESIDE, left) }, () =>
        this.#together(view, job, operation),
      ),
    );
    return ended.reduce((sum, one) => {
      if (one.status === 'rejected') throw one.reason;
      return sum + one.value;
    }, 0);
  }

  /** One transaction of records; how many it took. */
  async #together(
    view: RequestRuntimeView,
    job: BulkJob,
    operation: RegisteredOperationDefinition,
  ): Promise<number> {
    const began = performance.now();
    let taken: readonly Taken[] = [];
    try {
      return await commitRecordWrites(
        this.pool,
        trustedContextForRequestRuntimeView(view),
        randomUUID(),
        async (client) => {
          taken = await ask<readonly Taken[]>(
            client,
            'bulk_job_take($1,$2,false,$3,0)',
            [job.companyId, job.jobId, TOGETHER.most],
          );
          const marks: Mark[] = [];
          for (const one of taken) {
            if (performance.now() - began > TOGETHER.milliseconds) break;
            try {
              const result = await withRecordWriterChildRequest(
                view,
                (child) =>
                  this.operations.invoke(
                    child as never,
                    {
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                      operationId: operation.operationId,
                      input: this.#inputOf(operation, job, one),
                      idempotencyKey: recordWriterRequestKey(
                        'commit',
                        job.jobId,
                        1,
                        one.ordinal,
                        1,
                      ),
                      confirmationGrant: null,
                    },
                    this.mediation.issueInvocation(
                      child as never,
                      this.#channelOf(job),
                    ),
                  ),
                'once',
              );
              marks.push(
                result.outcome === 'succeeded'
                  ? {
                      ordinal: one.ordinal,
                      state: 'done',
                      revision: result.readBack?.revision ?? null,
                    }
                  : { ordinal: one.ordinal, state: 'alone' },
              );
            } catch {
              // Its part was taken back. The ordinary door says why, and keeps
              // the refusal where it keeps every other.
              marks.push({ ordinal: one.ordinal, state: 'alone' });
            }
          }
          if (marks.length > 0)
            await ask(client, 'bulk_job_mark($1,$2,$3)', [
              job.companyId,
              job.jobId,
              JSON.stringify(marks),
            ]);
          return marks.length;
        },
        TOGETHER_LIMITS,
      );
    } catch (error) {
      if (connectionLost(error) || taken.length === 0) throw error;
      // One of them spoiled it for all when it was to be kept, or it took too
      // long. Nothing of it stands. Each goes by itself, and the one says why.
      await this.#ask(view, 'bulk_job_mark($1,$2,$3)', [
        job.companyId,
        job.jobId,
        JSON.stringify(
          taken.map(({ ordinal }) => ({ ordinal, state: 'alone' })),
        ),
      ]);
      return taken.length;
    }
  }

  /** Records by themselves, a few beside each other. */
  async #alone(
    view: RequestRuntimeView,
    job: BulkJob,
    operation: RegisteredOperationDefinition,
  ): Promise<{ readonly taken: number; readonly denied: number }> {
    const taken = [
      ...(await this.#ask<readonly Taken[]>(
        view,
        'bulk_job_take($1,$2,true,$3,$4)',
        [job.companyId, job.jobId, ALONE.most, ALONE.holdSeconds],
      )),
    ];
    const count = taken.length;
    let denied = 0;
    const next = async (): Promise<void> => {
      for (let one = taken.shift(); one; one = taken.shift()) {
        const mark = await this.#one(view, job, operation, one);
        if (mark === null) continue;
        if (mark.why === BULK_SAYS.noRight) denied += 1;
        await this.#ask(view, 'bulk_job_mark($1,$2,$3)', [
          job.companyId,
          job.jobId,
          JSON.stringify([mark]),
        ]);
      }
    };
    await Promise.all(Array.from({ length: ALONE.beside }, next));
    return { taken: count, denied };
  }

  /** What amount a record is about now, by the read that its operation names. */
  async #movesNow(
    view: RequestRuntimeView,
    catalog: PinnedCatalog,
    amount: NonNullable<ReturnType<typeof amountOf>>,
    companyId: string,
    recordId: string,
  ): Promise<Moves | null> {
    const query = catalog.query(amount.queryId);
    if (query?.queryType !== 'get') return null;
    const scope = query.legalEntityScope?.operand.parameterId;
    const { records } = await this.queries.invoke(view as never, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: { recordId, ...(scope ? { [scope]: companyId } : {}) },
    });
    return records[0]?.recordId === recordId
      ? movesOf(amount, records[0].values)
      : null;
  }

  /** Whether a record still is about the amount that the preview added up. Its
   * lines may change it while its own revision stays. */
  async #sameAmount(
    view: RequestRuntimeView,
    { companyId }: BulkJob,
    amount: NonNullable<ReturnType<typeof amountOf>>,
    { recordId, before }: Taken,
  ): Promise<boolean> {
    const catalog = pinnedCatalog(view);
    const now = await this.#movesNow(
      view,
      catalog,
      amount,
      companyId,
      recordId,
    );
    return (
      (now ? `${now.currency} ${now.total}` : null) ===
      (before[amount.fieldId] ?? null)
    );
  }

  /** One record through its ordinary door; `null`: how it ended is not known,
   * and the receipt is asked when its time is over. */
  async #one(
    view: RequestRuntimeView,
    job: BulkJob,
    operation: RegisteredOperationDefinition,
    one: Taken,
  ): Promise<Mark | null> {
    const { ordinal } = one;
    const { operationId } = operation;
    const key = recordWriterRequestKey('commit', job.jobId, 1, ordinal, 2);
    if (one.again) {
      const before = await this.receipt(operationId, key);
      if (before) return { ordinal, state: 'done', revision: before.revision };
    }
    try {
      const amount = amountOf(operation);
      if (amount && !(await this.#sameAmount(view, job, amount, one)))
        return { ordinal, state: 'skipped', why: BULK_SAYS.changed };
      let input = this.#inputOf(operation, job, one);
      let grant: string | null = null;
      if (warnsBeforeMove(pinnedCatalog(view).operations, operation)) {
        const stop = await this.operations.previewMoveStop(
          view as never,
          operationId,
          one.recordId,
          job.companyId,
        );
        const warnings = await this.operations.previewMoveWarnings(
          view as never,
          operationId,
          one.recordId,
          job.companyId,
        );
        if (stop) return { ordinal, state: 'failed', why: stop };
        if (warnings.length > 0)
          return {
            ordinal,
            state: 'failed',
            why: `${BULK_SAYS.needsAPerson} ${warnings.join(' ')}`,
          };
      }
      if (requiresIssueReview(view, operationId)) {
        const issue = await this.operations.prepareIssueConfirmation(
          view as never,
          operationId,
          one.recordId,
          job.companyId,
        );
        if (issue.review.input.expectedRevision !== one.revision)
          return { ordinal, state: 'skipped', why: BULK_SAYS.changed };
        input = { ...issue.review.input } as typeof input;
        grant = issue.grant;
      } else if (operation.confirmation === 'humanRequired')
        grant = this.mediation.issueOrdinaryGrant(
          view as never,
          operationId,
          input,
        );
      const result = await this.operations.invoke(
        view as never,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input,
          idempotencyKey: key,
          confirmationGrant: grant,
        },
        this.mediation.issueInvocation(view as never, this.#channelOf(job)),
      );
      return result.outcome === 'succeeded'
        ? {
            ordinal,
            state: 'done',
            revision: result.readBack?.revision ?? null,
          }
        : {
            ordinal,
            state: 'failed',
            why: result.unsupportedReason ?? BULK_SAYS.notInState,
          };
    } catch (error) {
      if (connectionLost(error)) return null;
      // It may be that the operation was done and its answer was lost.
      const done = await this.receipt(operationId, key).catch(() => undefined);
      if (done === undefined) return null;
      if (done) return { ordinal, state: 'done', revision: done.revision };
      return { ordinal, ...refusalOf(error) };
    }
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

async function ask<T>(
  client: PoolClient,
  call: string,
  values: readonly unknown[],
): Promise<T> {
  try {
    const { rows } = await client.query<{ answer: T }>(
      `SELECT platform.${call} AS answer`,
      [...values],
    );
    return rows[0]!.answer;
  } catch (error) {
    const said = error instanceof Error ? error.message : '';
    if (said === 'bulk.unavailable' || said === 'agent.unavailable')
      throw new BulkNotNow('This job is not there, or not yours.', {
        cause: error,
      });
    if (said === 'bulk.state')
      throw new BulkNotNow('This job cannot do that now.', { cause: error });
    if (/bulk_jobs_one_undo/u.test(said))
      throw new BulkNotNow('This job is being put back already.', {
        cause: error,
      });
    throw error;
  }
}

const codesOf = (error: unknown): readonly string[] => {
  const codes: string[] = [];
  for (let one = error; one instanceof Error; one = one.cause)
    for (const key of ['code', 'sqlState'] as const) {
      const code = (one as unknown as Record<string, unknown>)[key];
      if (typeof code === 'string') codes.push(code);
    }
  return codes;
};
/** The server went away, or was told to: the answer is not known. */
const connectionLost = (error: unknown): boolean =>
  codesOf(error).some((code) =>
    /^(?:08...|57P0.|ECONN.*|EPIPE)$/u.test(code),
  ) ||
  (error instanceof Error &&
    /Connection terminated|Client has encountered a connection error/u.test(
      error.message,
    ));

function refusalOf(error: unknown): Pick<Mark, 'state' | 'why'> {
  const codes = codesOf(error);
  if (codes.includes('MODULE_REVISION_CONFLICT'))
    return { state: 'skipped', why: BULK_SAYS.changed };
  if (error instanceof SemanticOperationPolicyDeniedError)
    return { state: 'failed', why: BULK_SAYS.noRight };
  const words =
    error instanceof Error &&
    'sentence' in error &&
    typeof error.sentence === 'string'
      ? error.sentence
      : personFacingRefusal(error, {})?.sentence;
  return {
    state: 'failed',
    why: (
      words ?? (error instanceof Error ? error.message : String(error))
    ).slice(0, 2000),
  };
}

export interface DueBulkJob {
  readonly jobId: string;
  readonly companyId: string;
  readonly ownerId: string;
}
/** For the worker: which jobs run. It learns no more, and does them as their
 * own person. */
export const bulkJobsDue = (
  pool: Pool,
  scope: WorkflowScope,
): Promise<readonly DueBulkJob[]> =>
  withWorkflowTransaction(pool, scope, (client) =>
    ask<readonly DueBulkJob[]>(client, 'bulk_jobs_due()', []),
  );
