/**
 * BULK-1: one change to many records, done in pieces (migration 0424).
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
 * once. A record that anyone changed after it was seen is left as it is: by its
 * revision, and by a digest of all else the yes was given to (`seenOf`), which
 * is compared in the transaction that writes.
 *
 * What goes by itself goes in the order of the moments that its operation posts
 * by (`postsBy`): a later one begins when all earlier ones have ended.
 */
import { createHash, randomUUID } from 'node:crypto';
import { duringProvenAct } from './agent-proof.js';
import { AgentTrail } from './agent-trail.js';
import type { Pool, PoolClient } from 'pg';
import type { TrustedRequestContext } from '@north-star/runtime';

import { canonicalize } from '@north-star/canonical-model';

import {
  BulkDescriptionSchema,
  bulkReads,
  bulkValueOf,
  bulkValueRefusal,
  sameBulkValue,
  writableBulkValue,
  type BulkDescription,
} from '../../canonical-model/src/bulk-change.js';
import { wordsElsewhere } from '../../canonical-model/src/words-agreed.js';
import { DOCUMENT_POSTING_ENGINES } from '../../canonical-model/src/document-posting-engines.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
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
import { withoutBookDigests } from '../../runtime/src/paired-press.js';
import {
  readByAPerson,
  type Warned,
} from '../../runtime/src/review-warnings.js';
import { SHARED_LIST_QUERY_VERSION } from '../../runtime/src/list-behavior/index.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import { personFacingRefusal } from '../../runtime/src/refusal-sentences.js';
import {
  moveDeclaresLinkedStep,
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationPolicyDeniedError,
  evaluateRegisteredOperationPrecondition,
  type RegisteredCapabilityOperationDefinition,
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
  deedAmount,
  deedMay,
  type LimitedKind,
  type AiLimit,
} from '../../operations-agent/src/run-rights.js';
import { hasLines, holdItsLines, linesSeen, momentsOf } from './lines-seen.js';
import {
  MODULE_RUNTIME_READ_ROLE,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import {
  commitRecordWrites,
  recordWriterRequestKey,
  withRecordWriterChildRequest,
} from './record-writer-transaction.js';
import { storageOf } from './release-payload.js';
import { OlderFillRuns } from './older-fill-run.js';
import type { FillApproval } from './older-fill-store.js';
import {
  countOlderFill,
  NoFillPerson,
  type OlderFill,
  type OlderFillPreview,
} from './older-fill.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import {
  withWorkflowTransaction,
  type WorkflowScope,
} from './workflow-consumer.js';
import { whileItStillRests, WRITE_FENCE_REFUSAL_CODE } from './write-fence.js';

export type BulkState =
  'gathering' | 'shown' | 'running' | 'paused' | 'stopped' | 'done';

export interface BulkJob {
  readonly jobId: string;
  readonly companyId: string;
  readonly description: BulkDescription;
  readonly contract: string;
  readonly together: boolean;
  readonly undoOf: string | null;
  /** The stopped job whose rest this one does. */
  readonly restOf: string | null;
  /** Under which key it was begun; `null`: it was not. */
  readonly startKey: string | null;
  /** Its time is over: the values are gone and the counts are left. */
  readonly emptied: boolean;
  /** Of a stopped one: how many were not done, and nothing took up yet. */
  readonly rest: number;
  /** EXCEL-IN-1: while it is put together: how many records are there, and how
   * many of them wait for their check. */
  readonly gathered: { readonly rows: number; readonly waiting: number } | null;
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
  readonly kinds: readonly LimitedKind[];
  readonly recordTypeIds: readonly string[];
  /** Its operation, and of which type it is: a limit may name steps. */
  readonly steps?: readonly string[];
  readonly stepTypes?: readonly string[];
  readonly amount: { readonly currency: string; readonly total: string } | null;
  /** A person said yes to it, so a limit that only asks has its answer. */
  readonly byPerson: boolean;
  /** The limits whose sums stood on the card of that yes. It answers no other
   * limit with an amount, such as one that was set since. */
  readonly showed?: readonly string[];
  /** AI-SEND-1: how many records it was to change when it was begun. */
  readonly many?: number;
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
  /** Why it stayed, where the program goes by it (`BulkMark`). */
  readonly stays: 'closed' | null;
  /** It was sent, and its answer may still come. */
  readonly underWay: boolean;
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
  /** Of a rest: how many the jobs before it left as they are. They were not
   * done, and they are not in it. */
  readonly stays: number;
}
export interface BulkTaken {
  readonly ordinal: number;
  /** Its place in the order of the moments; `null`: there is no such order. */
  readonly wave: number | null;
  readonly recordId: string;
  readonly revision: number;
  readonly before: Readonly<Record<string, ImmutableJsonValue>>;
  readonly after: Readonly<Record<string, ImmutableJsonValue>>;
  readonly seen: string | null;
  readonly again: boolean;
}
/** A record as the preview finds it; its review is read after the list was. */
interface Found {
  readonly record: SemanticRecordDto;
  readonly before: Record<string, ImmutableJsonValue>;
  readonly after: Record<string, ImmutableJsonValue>;
  /** The moment it would be posted by; told to nobody. */
  at: number | null;
  why: string | null;
  about: string | null;
  lines: string | null;
  seen: string | null;
}
/** A record as it is put into a job; `alone`: it waits for its check. */
export interface BulkGathered {
  readonly id: string;
  /** Its place among records that go one after another; taken back, the other
   * way round. Without one it goes beside others. */
  readonly wave?: number;
  readonly revision: number;
  readonly label: string | null;
  readonly before: Readonly<Record<string, ImmutableJsonValue>>;
  readonly after: Readonly<Record<string, ImmutableJsonValue>>;
  readonly seen: string | null;
  readonly state: 'alone' | 'open' | 'skipped';
  readonly why: string | null;
}
export interface BulkMark {
  readonly ordinal: number;
  readonly state: Exclude<BulkRecordState, 'begun'>;
  readonly why?: string;
  /** Of one that stays when it is taken back: the month of its own day was
   * closed since, so a later day can be named for it. */
  readonly stays?: 'closed';
  readonly revision?: number | null;
}

/**
 * EXCEL-IN-1: records that come from elsewhere than a list. The engine keeps the
 * job, gives out its records, marks them and begins it once; what is checked,
 * written and put back for each of them is the doer's, in the transaction in
 * which the engine marks it.
 */
export interface BulkDoer {
  readonly limits: Parameters<typeof commitRecordWrites>[4] & object;
  /** What is said of a record that was held up every time. */
  readonly busy: string;
  /** Records of one piece. */
  readonly most: (job: BulkJob) => number;
  /** Whether pieces may run beside each other. */
  readonly beside: (job: BulkJob) => boolean;
  /** What the job rests on now; `null`: it cannot go on here. */
  contract(
    view: RequestRuntimeView,
    job: Pick<BulkJob, 'description' | 'companyId' | 'undoOf'>,
  ): Promise<string | null>;
  /** Checks records of a job that is put together, for about so long. */
  check(
    view: RequestRuntimeView,
    job: BulkJob,
    milliseconds: number,
    signal?: AbortSignal,
  ): Promise<void>;
  /** Does these in the caller's transaction, and says what became of each. */
  together(
    client: PoolClient,
    view: RequestRuntimeView,
    job: BulkJob,
    taken: readonly BulkTaken[],
    goOn: () => boolean,
  ): Promise<readonly BulkMark[]>;
  /** One that has a transaction of its own; `undefined`: as the others. */
  one(
    view: RequestRuntimeView,
    job: BulkJob,
    taken: BulkTaken,
  ): Promise<BulkMark | null> | undefined;
  /** Whether what is taken back goes many together; absent: it does. */
  readonly backTogether?: (job: Pick<BulkJob, 'description'>) => boolean;
  /** The later day that a person named when this was taken back; what is left of
   * it goes on with the same one. */
  readonly laterDay?: (job: Pick<BulkJob, 'description'>) => string | null;
  /** What a person is told who may not take it back. */
  readonly mayNotGoBack?: (job: Pick<BulkJob, 'description'>) => string;
  /** A job of what a stopped one did not do. */
  rest(view: RequestRuntimeView, job: BulkJob): Promise<BulkJob>;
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
/** So often a record is looked at anew because something else was booked
 * between its review and its write. */
const REVIEWED_ANEW = 10;
const EXAMPLES = 5;
/** Reviews that a preview reads beside each other. */
const REVIEWS_BESIDE = 3;

export const BULK_SAYS = {
  already: 'It has this value already.',
  empty: 'A field that the new value is worked out from is empty.',
  tooLarge: 'The new value does not fit the field.',
  notReadable: 'The new value cannot be worked out for this record.',
  notInState: 'It is not in a state in which this can be done.',
  changed:
    'It was changed after the preview was made, so it was left as it is.',
  busy: 'Other goods kept being booked just when it was its turn, so nothing was done to it. Do it again.',
  noReview:
    'Its review could not be read, so nothing was done to it: it has no lines, or it is no longer in the state for this.',
  noRight: 'You may not do this to this record.',
  needsAPerson: 'A person has to read a warning first, on its own page.',
  notInList:
    'It is no longer among the records that this was said of, so it was left as it is.',
  unread:
    'Its old value was not shown to you, so it cannot be put back from here.',
} as const;

/** AI-WARNS-1: why a job leaves a record to a person, or null. */
const waitsFor = (review: Warned): string | null => {
  const words = readByAPerson(review);
  return words && [BULK_SAYS.needsAPerson, ...words].join(' ');
};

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

/**
 * All that a yes was given to and that the revision of the record does not
 * tell: the amount the operation names, the lines, and the whole of what its
 * review would book, but for the digests of the company's whole book, which
 * every other movement changes. `null`: there is no such thing here. A review
 * that could not be read is `refused`: if it can be read later, something
 * changed.
 */
interface Seen {
  readonly about: string | null;
  readonly lines: string | null;
  readonly review: ImmutableJsonValue;
}
const seenOf = ({ about, lines, review }: Seen): string | null =>
  about === null && lines === null && review === null
    ? null
    : createHash('sha256')
        .update(canonicalize([about, lines, review] as never))
        .digest('hex');
/** Where the operation says what amount it is about (its approval). */
const amountOf = ({ effect }: RegisteredOperationDefinition) =>
  effect.kind === 'transitionStateEffect' ? effect.approval?.amount : undefined;

/**
 * The field of the record that an operation declares its posting to be dated
 * by: that of a posted document, that of an item that is owed, or that which a
 * posting engine says of an operation of its own. `null`: it declares none, so
 * its records go in the order of their ids.
 */
export function postsBy(
  operation: RegisteredOperationDefinition &
    Pick<
      RegisteredCapabilityOperationDefinition,
      'documentPosting' | 'openItem'
    >,
  entityId: string,
): string | null {
  const roles: Readonly<Record<string, string | undefined>> =
    operation.documentPosting?.roles ?? {};
  const { openItem } = operation;
  const issue = openItem && ('issue' in openItem ? openItem.issue : openItem);
  return (
    roles.effectiveAt ??
    roles.date ??
    (isOpenItemIssue(issue)
      ? issue.item.posting?.documentDateFieldId
      : undefined) ??
    DOCUMENT_POSTING_ENGINES.map((engine) =>
      operation.effect.kind === 'registeredCapabilityEffect' &&
      operation.effect.capability.targetId === engine.capabilityId
        ? engine.legacyPostsBy?.(operation, entityId)
        : undefined,
    ).find((fieldId) => fieldId !== undefined) ??
    null
  );
}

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

const inWords = (moves: Moves | null): string | null =>
  moves && `${moves.currency} ${moves.total}`;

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
      | 'previewEligibility'
      | 'prepareIssueConfirmation'
      | 'previewMoveWarnings'
      | 'previewMoveStop'
      | 'previewWords'
      | 'previewRuleWorth'
    >,
    private readonly queries: Pick<
      SemanticQueryGateway,
      | 'invoke'
      | 'previewEligibility'
      | 'previewOwnRecordsOnly'
      | 'previewWithheldFields'
    >,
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
    fillApproval?: FillApproval,
  ) {
    this.olderFill = new OlderFillRuns(
      pool,
      queries,
      operations,
      mediation,
      snapshot,
      mayGoTogether,
      fillApproval,
    );
  }

  /** CHANGE-FILL-2. Kept off the job queue and every user-facing route. */
  readonly olderFill: OlderFillRuns;

  /** Closed proof for CHANGE-FILL-1. This only counts. A write must be
   * reviewed afresh, even when these numbers have not changed. */
  async previewOlderFill(
    view: RequestRuntimeView,
    ask: OlderFill,
  ): Promise<OlderFillPreview> {
    try {
      return await this.snapshot(() =>
        countOlderFill(
          this.pool,
          view,
          ask,
          this.queries,
          this.operations,
          mayGoTogether,
        ),
      );
    } catch (error) {
      if (error instanceof NoFillPerson) return { status: 'unavailable' };
      throw error;
    }
  }

  #file: BulkDoer | null = null;
  /** EXCEL-IN-1: who does the jobs whose records are the rows of a file. */
  rowsOfFilesBy(doer: BulkDoer): void {
    this.#file = doer;
  }
  #doerOf({ description }: Pick<BulkJob, 'description'>): BulkDoer | null {
    if (!description.file) return null;
    if (!this.#file) throw new BulkRefusal('Files are not read here.');
    return this.#file;
  }

  /** The three steps by which a job is put together, for a doer. */
  make(
    view: RequestRuntimeView,
    companyId: string,
    jobId: string,
    description: BulkDescription,
    contract: string,
    together: boolean,
    restOf: string | null = null,
  ) {
    return this.#ask<null>(view, 'bulk_job_make($1,$2,$3,$4,$5,$6)', [
      companyId,
      jobId,
      JSON.stringify(BulkDescriptionSchema.parse(description)),
      contract,
      together,
      restOf,
    ]);
  }
  gather(
    view: RequestRuntimeView,
    companyId: string,
    jobId: string,
    first: number,
    rows: readonly BulkGathered[],
  ) {
    return this.#ask<number>(view, 'bulk_job_gather($1,$2,$3,$4)', [
      companyId,
      jobId,
      first,
      JSON.stringify(rows),
    ]);
  }
  show(view: RequestRuntimeView, companyId: string, jobId: string) {
    return this.#ask<BulkJob>(view, 'bulk_job_show($1,$2)', [companyId, jobId]);
  }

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
  prepare(
    view: RequestRuntimeView,
    companyId: string,
    described: unknown,
  ): Promise<BulkPreview> {
    return this.#prepare(view, companyId, described, null);
  }

  /** `restOf`: a stopped job, of which only what was not done is meant. */
  async #prepare(
    view: RequestRuntimeView,
    companyId: string,
    described: unknown,
    restOf: string | null,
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
    const reviewed = requiresIssueReview(view, operation.operationId);
    let amounts: Record<string, string> | null =
      operation.tier === 'o0' || amount || reviewed ? {} : null;
    const move = (moves: Moves | null) => {
      if (!amounts) return;
      const sum = moves && added(amounts[moves.currency], moves.total);
      if (!moves || sum === null) amounts = null;
      else amounts[moves.currency] = sum;
    };
    const storage = await storageOf(this.pool, view);
    const lined =
      // Many together only change fields of the record by its own fields, which
      // its revision tells; a list has no total that is worked out from lines.
      !mayGoTogether(operation) && hasLines(storage, list.sourceEntityId);
    const moment = postsBy(operation, list.sourceEntityId);

    const jobId = randomUUID();
    const make = () =>
      this.#ask(view, 'bulk_job_make($1,$2,$3,$4,$5,$6)', [
        companyId,
        jobId,
        JSON.stringify(description),
        contractOf(operation),
        mayGoTogether(operation),
        restOf,
      ]);
    // The rest of a job is looked at only after the database said that nothing
    // of that job is under way: what is read then is what it left.
    let rest: ReadonlyMap<string, BulkRecord> | null = null;
    if (restOf) {
      await make();
      rest = new Map(
        (
          await this.#allRecords(view, companyId, restOf, [
            'open',
            'alone',
            'failed',
          ])
        ).map((one) => [one.recordId, one]),
      );
    }
    const wanted = rest
      ? { ...description, recordIds: [...rest.keys()] }
      : description;
    const found = new Map<string, Found>();
    await this.snapshot(async () => {
      for await (const page of this.#pages(view, wanted)) {
        const read = <T>(work: (client: PoolClient) => Promise<T>) =>
          withTrustedRequestRead(
            this.pool,
            trustedContextForRequestRuntimeView(view),
            (client, snapshot) =>
              snapshot
                ? work(client)
                : withModuleRuntimeRole(client, () => work(client)),
            MODULE_RUNTIME_READ_ROLE,
          );
        const lines =
          lined && page.length > 0
            ? await read((client) =>
                linesSeen(
                  client,
                  storage,
                  list.sourceEntityId,
                  page.map(({ recordId }) => recordId),
                ),
              )
            : null;
        const more = beside
          ? await this.#valuesOf(
              view,
              beside,
              companyId,
              page.map(({ recordId }) => recordId),
            )
          : null;
        // As the server, for everybody: who may post it may not always see its
        // date. It is kept beside the record and is in no answer.
        const moments =
          moment !== null && page.length > 0
            ? await read((client) =>
                momentsOf(
                  client,
                  storage,
                  list.sourceEntityId,
                  moment,
                  page.map(({ recordId }) => recordId),
                ),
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
          if (!why && amount) move(moves);
          const about = inWords(moves);
          const its = lines?.get(record.recordId) ?? null;
          found.set(record.recordId, {
            record,
            before: Object.fromEntries(
              Object.keys(after).flatMap((fieldId) =>
                Object.hasOwn(values, fieldId)
                  ? [
                      [
                        fieldId,
                        writableBulkValue(
                          fields.get(fieldId)!,
                          values[fieldId],
                        ) as ImmutableJsonValue,
                      ],
                    ]
                  : [],
              ),
            ),
            after: why ? {} : (after as Record<string, ImmutableJsonValue>),
            at: moments?.get(record.recordId) ?? null,
            why,
            about,
            lines: its,
            seen: why ? null : seenOf({ about, lines: its, review: null }),
          });
        }
      }
    });
    if (reviewed)
      for (const moves of await this.#reviews(
        view,
        companyId,
        operation.operationId,
        [...found.values()].filter(({ why }) => why === null),
      ))
        if (moves !== 'none') move(moves);

    if (!restOf) await make();
    const waves = new Map(
      [...new Set([...found.values()].map(({ at }) => at ?? Infinity))]
        .sort((a, b) => a - b)
        .map((at, index) => [at, index + 1]),
    );
    // By record id: two jobs over the same records then lock them in one order.
    // Beside it the place of its moment among the others, by which it goes when
    // it goes by itself; a record without that moment goes last.
    const rows = [
      ...[...found].map(([id, { record, before, after, at, seen, why }]) => ({
        id,
        wave: moment === null ? null : waves.get(at ?? Infinity)!,
        revision: record.revision,
        label: labelOf(record),
        before,
        after,
        seen,
        state: why ? 'skipped' : 'open',
        why,
      })),
      // Of a rest none goes missing without a word.
      ...[...(rest ?? [])].flatMap(([id, { label }]) =>
        found.has(id)
          ? []
          : [
              {
                id,
                wave: null,
                revision: 1,
                label,
                before: {},
                after: {},
                seen: null,
                state: 'skipped',
                why: BULK_SAYS.notInList,
              },
            ],
      ),
    ].sort((a, b) => (a.id < b.id ? -1 : 1));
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
    let stays = 0;
    for (let before = restOf; before !== null;) {
      const one = await this.look(view, companyId, before);
      stays += one.skipped;
      before = one.restOf;
    }
    return this.#shown(view, job, amounts, stays);
  }

  /**
   * What each of these would book, by the operation's own review, read as the
   * review at its turn is. `none`: it cannot be done now, so it moves nothing;
   * its own turn says why.
   */
  async #reviews(
    view: RequestRuntimeView,
    companyId: string,
    operationId: string,
    found: readonly Found[],
  ): Promise<readonly (Moves | 'none' | null)[]> {
    const moves: (Moves | 'none' | null)[] = [];
    const next = found.values();
    const read = async (): Promise<void> => {
      for (const one of next) {
        const { about, lines, record } = one;
        let review: ImmutableJsonValue = 'refused';
        try {
          const issue = await this.operations.prepareIssueConfirmation(
            view as never,
            operationId,
            record.recordId,
            companyId,
          );
          if (issue.review.input.expectedRevision !== record.revision) {
            one.why = BULK_SAYS.changed;
            continue;
          }
          // AI-WARNS-1: left out with the words, so it is in no sum either.
          one.why = waitsFor(issue.review);
          if (one.why) continue;
          review = withoutBookDigests(issue.review.input);
          moves.push(issue.review.money ?? null);
        } catch (error) {
          if (connectionLost(error) || releaseMoved(error)) throw error;
          moves.push('none');
        }
        one.seen = seenOf({ about, lines, review });
      }
    };
    await Promise.all(Array.from({ length: REVIEWS_BESIDE }, read));
    return moves;
  }

  async #shown(
    view: RequestRuntimeView,
    job: BulkJob,
    amounts: BulkPreview['amounts'],
    stays = 0,
  ): Promise<BulkPreview> {
    const [examples, left] = await Promise.all([
      this.records(view, job.companyId, job.jobId, ['open'], 0, EXAMPLES),
      this.reasons(view, job.companyId, job.jobId),
    ]);
    return { job, examples, left, amounts, stays };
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

  /** What an owner of the business is told of all of them in a company. */
  ofCompany(view: RequestRuntimeView, companyId: string) {
    return new BulkJobsOfCompany(
      this.pool,
      trustedContextForRequestRuntimeView(view),
      companyId,
    );
  }

  look(view: RequestRuntimeView, companyId: string, jobId: string) {
    return this.#ask<BulkJob>(view, 'bulk_job_look($1,$2)', [companyId, jobId]);
  }

  /** Whether it was begun under this key: a yes whose answer was lost. */
  async begunUnder(
    view: RequestRuntimeView,
    companyId: string,
    jobId: string,
    key: string,
  ): Promise<boolean> {
    try {
      return (await this.look(view, companyId, jobId)).startKey === key;
    } catch (error) {
      if (error instanceof BulkNotNow) return false;
      throw error;
    }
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

  /** All of them, however many. */
  async #allRecords(
    view: RequestRuntimeView,
    companyId: string,
    jobId: string,
    states: readonly BulkRecordState[],
  ): Promise<readonly BulkRecord[]> {
    const all: BulkRecord[] = [];
    for (;;) {
      const some = await this.records(
        view,
        companyId,
        jobId,
        states,
        all.at(-1)?.ordinal ?? 0,
        1000,
      );
      all.push(...some);
      if (some.length < 1000) return all;
    }
  }

  /** Whether this job did this record, or sent it and has no answer yet. */
  async wrote(
    view: RequestRuntimeView,
    companyId: string,
    jobId: string,
    recordId: string,
  ): Promise<boolean> {
    return (
      await this.#allRecords(view, companyId, jobId, ['begun', 'done'])
    ).some((one) => one.recordId === recordId);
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
   * The job, over. One that waits by itself, because it cannot go on, is
   * stopped; one that a person paused is theirs to stop. Of what was sent and
   * never answered it is asked now what became of it.
   */
  async #over(
    view: RequestRuntimeView,
    companyId: string,
    jobId: string,
  ): Promise<BulkJob> {
    let job = await this.look(view, companyId, jobId);
    if (job.state === 'paused' && job.why)
      job = await this.#turn(view, companyId, jobId, 'stop', null, job.why);
    if (job.emptied) throw new BulkNotNow(GONE);
    if (job.state !== 'stopped') return job;
    const marks: BulkMark[] = [];
    for (const { ordinal, underWay } of await this.#allRecords(
      view,
      companyId,
      jobId,
      ['begun'],
    )) {
      const done = await this.receipt(
        job.description.operationId,
        recordWriterRequestKey('commit', jobId, 1, ordinal, 2),
      );
      if (done) marks.push({ ordinal, state: 'done', revision: done.revision });
      else if (!underWay) marks.push({ ordinal, state: 'alone' });
    }
    return marks.length === 0
      ? job
      : this.#ask<BulkJob>(view, 'bulk_job_mark($1,$2,$3)', [
          companyId,
          jobId,
          JSON.stringify(marks),
        ]);
  }

  /**
   * A new job of the records of a stopped one whose turn never came or that
   * were refused, looked at as they are now, with a preview and a yes of its
   * own. Those that it left as they are stay so. So nothing is done
   * twice, which choosing the records again would do: those that were done
   * match as before. It is taken up once.
   */
  async rest(
    view: RequestRuntimeView,
    companyId: string,
    jobId: string,
  ): Promise<BulkPreview> {
    const over = await this.#over(view, companyId, jobId);
    const { description, undoOf } = over;
    const doer = undoOf ? null : this.#doerOf(over);
    if (doer) return this.#shown(view, await doer.rest(view, over), null);
    // An undo that takes what this one did not.
    return undoOf
      ? this.undo(
          view,
          companyId,
          undoOf,
          this.#doerOf(over)?.laterDay?.(over) ?? null,
        )
      : this.#prepare(view, companyId, description, jobId);
  }

  /**
   * A job that puts back what another one did: each old value, where nobody
   * changed the record since. It is shown, and begun, like any other. It takes
   * what an earlier one did not get to.
   */
  async undo(
    view: RequestRuntimeView,
    companyId: string,
    jobId: string,
    /** BOOKS-IN-1: a later day for what stayed because the month of its own day
     * was closed. Everything else is tried on its own day. */
    later: string | null = null,
    /** BOOKS-START-1: its ID, where whoever asks has to find it again. */
    made: string = randomUUID(),
  ): Promise<BulkPreview> {
    const over = await this.#over(view, companyId, jobId);
    const doer = this.#doerOf(over);
    if (doer) {
      const contract = await doer.contract(view, { ...over, undoOf: jobId });
      if (contract === null)
        throw new BulkRefusal(
          doer.mayNotGoBack?.(over) ??
            'You may not take this back: it takes the right to archive these records.',
        );
      const back = await this.#ask<BulkJob>(
        view,
        'bulk_job_undo($1,$2,$3,$4,$5,$6,$7::date)',
        [
          companyId,
          jobId,
          made,
          contract,
          doer.backTogether?.(over) ?? true,
          BULK_SAYS.unread,
          later,
        ],
      );
      return this.#shown(view, back, null);
    }
    const { operation } = this.#operation(view, over.description.operationId);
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
    const job = await this.look(view, companyId, jobId);
    const go = () => this.#goOn(view, job, milliseconds, until, signal);
    const [recordTypeId] = job.deed?.recordTypeIds ?? [];
    if (!job.deed || recordTypeId === undefined || job.state !== 'running')
      return go();
    // BOOKS-PROOF-1: all its records are one act of the assistant, with the one
    // proof that was written down when it was begun; here it is only made sure.
    await new AgentTrail(this.pool).write(
      view,
      companyId,
      jobId,
      {
        kind: 'act',
        operationId: job.description.operationId,
        recordTypeId,
        many: true,
        under: { how: 'job' },
      },
      null,
    );
    return duringProvenAct(jobId, go);
  }

  async #goOn(
    view: RequestRuntimeView,
    job: BulkJob,
    milliseconds: number,
    until: number,
    signal?: AbortSignal,
  ): Promise<BulkJob> {
    const { companyId, jobId } = job;
    let denied = 0;
    const doer = job.description.file ? this.#doerOf(job) : null;
    if (doer && job.state === 'gathering') {
      await doer.check(
        view,
        job,
        Math.max(0, until - performance.now()),
        signal,
      );
      return this.look(view, companyId, jobId);
    }
    while (job.state === 'running' && !signal?.aborted) {
      let how: BulkDoer | RegisteredOperationDefinition;
      let contract: string | null;
      try {
        how =
          doer ?? this.#operation(view, job.description.operationId).operation;
        contract =
          'together' in how
            ? await how.contract(view, job)
            : contractOf(how as RegisteredOperationDefinition);
      } catch (error) {
        if (!(error instanceof BulkRefusal)) throw error;
        return this.#turn(view, companyId, jobId, 'pause', null, 'changed');
      }
      if (contract === null)
        return this.#turn(view, companyId, jobId, 'pause', null, 'noRight');
      if (contract !== job.contract)
        return this.#turn(view, companyId, jobId, 'pause', null, 'changed');
      if (await this.#limited(view, job))
        return this.#turn(view, companyId, jobId, 'pause', null, 'limit');
      const together = job.together ? await this.#pieces(view, job, how) : 0;
      // The application was published in between. Nothing was written; it goes
      // on with the next turn, which begins with the application as it is then.
      if (together === 'moved') return this.look(view, companyId, jobId);
      const alone = await this.#alone(view, job, how);
      if (alone.moved) return this.look(view, companyId, jobId);
      denied =
        alone.taken > 0 && alone.denied === alone.taken
          ? denied + alone.denied
          : 0;
      job = await this.look(view, companyId, jobId);
      if (denied >= NO_RIGHT_AFTER && job.state === 'running')
        return this.#turn(view, companyId, jobId, 'pause', null, 'noRight');
      // The rest is in other hands, or was sent and waits for its answer.
      const now = performance.now();
      if (now >= until) return job;
      if (together === 0 && alone.taken === 0) {
        // Pieces that follow each other: this one looks on as it goes.
        if (!doer || doer.beside(job)) return job;
        await new Promise((resolve) =>
          setTimeout(resolve, Math.min(250, until - now)),
        );
      }
    }
    return job;
  }

  /** Whether the company set the AI a limit since that this job runs into.
   * Asked before each piece, as before every deed of the AI. */
  async #limited(view: RequestRuntimeView, job: BulkJob): Promise<boolean> {
    const { deed } = job;
    if (!deed) return false;
    const limits = await this.limits(view, job.companyId);
    const amount = deedAmount(deed.amount?.currency, deed.amount?.total);
    // All that it was begun for, also what is done.
    const many = deed.many ?? job.total;
    return deed.kinds.some(
      (kind) =>
        deedMay(
          limits,
          // A limit for when nobody is there was asked when the person's talk
          // began it; its records are one deed of that moment.
          true,
          {
            kind,
            bulk: true,
            recordTypeIds: deed.recordTypeIds,
            ...(deed.steps && { steps: deed.steps }),
            ...(deed.stepTypes && { stepTypes: deed.stepTypes }),
            amount,
            many,
          },
          1,
          // What was done before was added up when it was begun.
          [],
          deed.byPerson
            ? {
                showed: (limitId) => deed.showed?.includes(limitId) === true,
                amount,
                many,
              }
            : null,
        ).may !== 'do',
    );
  }

  /** Who did it, for the history of each record. */
  readonly #channelOf = ({ deed }: BulkJob) => (deed ? 'AGENT' : 'UI');

  #inputOf(
    operation: RegisteredOperationDefinition,
    job: BulkJob,
    { recordId, revision, after }: BulkTaken,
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
   * one are held by it alone. All have ended before a fault is told. `moved`:
   * another release is live. */
  async #pieces(
    view: RequestRuntimeView,
    job: BulkJob,
    how: BulkDoer | RegisteredOperationDefinition,
  ): Promise<number | 'moved'> {
    const { total, done, skipped, failed } = job;
    const left = Math.ceil((total - done - skipped - failed) / TOGETHER.most);
    const beside =
      'together' in how && !(how as BulkDoer).beside(job) ? 1 : PIECES_BESIDE;
    const ended = await Promise.allSettled(
      Array.from({ length: Math.min(beside, left) }, () =>
        this.#together(view, job, how),
      ),
    );
    let sum = 0;
    let moved = false;
    for (const one of ended) {
      if (one.status === 'rejected') throw one.reason;
      if (one.value === 'moved') moved = true;
      else sum += one.value;
    }
    return moved ? 'moved' : sum;
  }

  /** Asked in the transaction that writes, before it changes anything: whether
   * the lines and the rest of what the yes was given to are as they were. */
  async #stillAsSeen(
    view: RequestRuntimeView,
    operation: RegisteredOperationDefinition,
    { recordId, seen }: BulkTaken,
    { about, review }: Omit<Seen, 'lines'>,
  ): Promise<(client: PoolClient) => Promise<void>> {
    const storage = await storageOf(this.pool, view);
    const entityId = pinnedCatalog(view).operationEntity(operation);
    const lined = hasLines(storage, entityId);
    return async (client) => {
      const lines = lined
        ? await withModuleRuntimeRole(client, async () => {
            await holdItsLines(client, storage, entityId, recordId);
            return (await linesSeen(client, storage, entityId, [recordId])).get(
              recordId,
            )!;
          })
        : null;
      if (seenOf({ about, lines, review }) !== seen) throw new SeenChanged();
    };
  }

  /** One transaction of records; how many it took. */
  async #together(
    view: RequestRuntimeView,
    job: BulkJob,
    how: BulkDoer | RegisteredOperationDefinition,
  ): Promise<number | 'moved'> {
    const doer = 'together' in how ? (how as BulkDoer) : null;
    const operation = how as RegisteredOperationDefinition;
    const began = performance.now();
    let taken: readonly BulkTaken[] = [];
    try {
      return await commitRecordWrites(
        this.pool,
        trustedContextForRequestRuntimeView(view),
        randomUUID(),
        async (client) => {
          // One after another, also where two servers do the job.
          if (doer && !doer.beside(job)) {
            const { rows } = await client.query<{ mine: boolean }>(
              'SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS mine',
              [`bulk-job in order ${job.jobId}`],
            );
            if (!rows[0]!.mine) return 0;
          }
          taken = await ask<readonly BulkTaken[]>(
            client,
            'bulk_job_take($1,$2,false,$3,0)',
            [job.companyId, job.jobId, doer?.most(job) ?? TOGETHER.most],
          );
          const goOn = () => performance.now() - began <= TOGETHER.milliseconds;
          const marks: BulkMark[] = doer
            ? [...(await doer.together(client, view, job, taken, goOn))]
            : [];
          for (const one of doer ? [] : taken) {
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
            } catch (error) {
              if (releaseMoved(error)) throw error;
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
        doer?.limits ?? TOGETHER_LIMITS,
      );
    } catch (error) {
      if (releaseMoved(error)) return 'moved';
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

  /** Records by themselves, a few of one moment beside each other. */
  async #alone(
    view: RequestRuntimeView,
    job: BulkJob,
    how: BulkDoer | RegisteredOperationDefinition,
  ): Promise<{
    readonly taken: number;
    readonly denied: number;
    readonly moved: boolean;
  }> {
    const taken = await this.#ask<readonly BulkTaken[]>(
      view,
      'bulk_job_take($1,$2,true,$3,$4)',
      [job.companyId, job.jobId, ALONE.most, ALONE.holdSeconds],
    );
    let denied = 0;
    let moved = false;
    /** One of an order ended without an answer: none may go before it. */
    let waits = false;
    let beside: number = ALONE.beside;
    const anew = new Map<number, number>();
    // Those of one moment beside each other. The next moment begins when all of
    // them have ended, so nothing overtakes what is to be posted before it.
    for (const wave of new Set(taken.map((one) => one.wave))) {
      const queue = taken.filter((one) => one.wave === wave);
      let running = Math.min(beside, queue.length);
      const next = async (): Promise<void> => {
        for (let one = queue.shift(); one; one = queue.shift()) {
          const { ordinal } = one;
          let mark: BulkMark | 'anew' | null =
            moved || waits
              ? { ordinal, state: 'alone' }
              : 'together' in how
                ? await this.#oneOf(how as BulkDoer, view, job, one)
                : await this.#one(
                    view,
                    job,
                    how as RegisteredOperationDefinition,
                    one,
                  );
          if (mark === 'anew') {
            const times = (anew.get(ordinal) ?? 0) + 1;
            anew.set(ordinal, times);
            if (times < REVIEWED_ANEW) {
              queue.push(one);
              // Those beside it are in each other's way: one fewer from here on.
              // Whoever is left takes it.
              if (running === 1) continue;
              beside = running - 1;
              break;
            }
            mark = {
              ordinal,
              state: 'failed',
              why: 'busy' in how ? how.busy : BULK_SAYS.busy,
            };
          }
          if (mark === null) {
            waits = wave !== null;
            continue;
          }
          if (mark.state === 'alone' && !waits) moved = true;
          if (mark.why === BULK_SAYS.noRight) denied += 1;
          await this.#ask(view, 'bulk_job_mark($1,$2,$3)', [
            job.companyId,
            job.jobId,
            JSON.stringify([mark]),
          ]);
        }
        running -= 1;
      };
      await Promise.all(Array.from({ length: running }, next));
    }
    return { taken: taken.length, denied, moved };
  }

  /** One record of a doer, marked in the transaction that does it. */
  async #oneOf(
    doer: BulkDoer,
    view: RequestRuntimeView,
    job: BulkJob,
    one: BulkTaken,
  ): Promise<BulkMark | 'anew' | null> {
    const { ordinal } = one;
    try {
      const own = doer.one(view, job, one);
      if (own) return await own;
      return await commitRecordWrites(
        this.pool,
        trustedContextForRequestRuntimeView(view),
        randomUUID(),
        async (client) => {
          const marks = await doer.together(
            client,
            view,
            job,
            [one],
            () => true,
          );
          await ask(client, 'bulk_job_mark($1,$2,$3)', [
            job.companyId,
            job.jobId,
            JSON.stringify(marks),
          ]);
          return marks[0] ?? null;
        },
        doer.limits,
      );
    } catch (error) {
      if (connectionLost(error)) return null;
      if (releaseMoved(error)) return { ordinal, state: 'alone' };
      // Somebody else holds what it needs: nothing was done, so it goes again.
      if (uncertainFailure(error)) return 'anew';
      return { ordinal, ...refusalOf(error) };
    }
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

  /** One record through its ordinary door; `null`: how it ended is not known,
   * and the receipt is asked when its time is over. `alone`: the application was
   * published in between, so it waits for the next turn. `anew`: something else
   * was booked between its review and its write, so its review is read again. */
  async #one(
    view: RequestRuntimeView,
    job: BulkJob,
    operation: RegisteredOperationDefinition,
    one: BulkTaken,
  ): Promise<BulkMark | 'anew' | null> {
    const { ordinal } = one;
    const { operationId } = operation;
    const key = recordWriterRequestKey('commit', job.jobId, 1, ordinal, 2);
    if (one.again) {
      const before = await this.receipt(operationId, key);
      if (before) return { ordinal, state: 'done', revision: before.revision };
    }
    let changed = false;
    let unread = false;
    try {
      const amount = amountOf(operation);
      const about =
        amount && one.seen
          ? inWords(
              await this.#movesNow(
                view,
                pinnedCatalog(view),
                amount,
                job.companyId,
                one.recordId,
              ),
            )
          : null;
      let input = this.#inputOf(operation, job, one);
      let grant: string | null = null;
      let review: ImmutableJsonValue = null;
      const pinned = pinnedCatalog(view);
      // CURRENCY-1: only a rate that somebody has to read leaves it out; a step that
      // posts in the money of the books is asked nothing more than any other.
      const worth = pinned.postsByRule(operation)
        ? await this.operations.previewRuleWorth(
            view as never,
            operationId,
            one.recordId,
            job.companyId,
            job.description.arguments as never,
            true,
          )
        : null;
      if (worth !== null)
        return {
          ordinal,
          state: 'failed',
          why: `${BULK_SAYS.needsAPerson} ${worth}`,
        };
      if (warnsBeforeMove(pinned.operations, operation)) {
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
        // OUTSIDE-1-A4: words are agreed to on the page of the record alone.
        const words = wordsElsewhere(
          operation.label ?? 'This action',
          await this.operations.previewWords(
            view as never,
            operationId,
            one.recordId,
            job.companyId,
          ),
        );
        if (words?.sure)
          return { ordinal, state: 'failed', why: words.sentence };
        const why = waitsFor({ warnings });
        if (why) return { ordinal, state: 'failed', why };
      }
      if (requiresIssueReview(view, operationId)) {
        unread = true;
        const issue = await this.operations.prepareIssueConfirmation(
          view as never,
          operationId,
          one.recordId,
          job.companyId,
        );
        unread = false;
        if (issue.review.input.expectedRevision !== one.revision)
          return { ordinal, state: 'skipped', why: BULK_SAYS.changed };
        const why = waitsFor(issue.review);
        if (why) return { ordinal, state: 'failed', why };
        review = withoutBookDigests(issue.review.input);
        input = { ...issue.review.input } as typeof input;
        grant = issue.grant;
      } else if (operation.confirmation === 'humanRequired')
        grant = this.mediation.issueOrdinaryGrant(
          view as never,
          operationId,
          input,
        );
      const write = () =>
        this.operations.invoke(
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
      const still =
        one.seen &&
        (await this.#stillAsSeen(view, operation, one, { about, review }));
      const result = still
        ? await whileItStillRests(
            (client) =>
              still(client).catch((error: unknown) => {
                changed = error instanceof SeenChanged;
                throw error;
              }),
            write,
          )
        : await write();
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
      if (changed) return { ordinal, state: 'skipped', why: BULK_SAYS.changed };
      if (releaseMoved(error)) return { ordinal, state: 'alone' };
      // Only a review that was read can be read anew: this one would refuse again.
      if (reviewMoved(error))
        return unread
          ? { ordinal, state: 'failed', why: BULK_SAYS.noReview }
          : 'anew';
      return { ordinal, ...refusalOf(error) };
    }
  }
}

/** Something that the yes was given to is not as it was. Nothing was saved. */
class SeenChanged extends Error {
  override readonly name = 'SeenChanged';
}
const GONE =
  'The old values of this job are not kept any more, so it can neither be put back nor gone on with.';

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
    if (said === 'bulk.ending')
      throw new BulkNotNow(
        'The last piece is just ending. Press again in a moment.',
        { cause: error },
      );
    if (said === 'bulk.gone') throw new BulkNotNow(GONE, { cause: error });
    if (said === 'bulk.undone' || /bulk_jobs_one_undo/u.test(said))
      throw new BulkNotNow(
        'This job is being put back already, or was put back.',
        { cause: error },
      );
    if (said === 'bulk.restTaken' || /bulk_jobs_one_rest/u.test(said))
      throw new BulkNotNow(
        'The rest of this job was taken up already, by another job.',
        { cause: error },
      );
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
/** Another release went live while it was being saved: nothing was saved. */
const releaseMoved = (error: unknown): boolean =>
  codesOf(error).includes(WRITE_FENCE_REFUSAL_CODE);
/** The review that this very turn had read did not hold any more when it was to
 * be written: nothing was saved. Whether the record itself changed is told by
 * what the yes was given to, when it is looked at anew. */
const reviewMoved = (error: unknown): boolean =>
  codesOf(error).some((code) => code.endsWith('_REVIEW_CHANGED'));
/** The server went away, or was told to: the answer is not known. */
export const connectionLost = (error: unknown): boolean =>
  codesOf(error).some((code) =>
    /^(?:08...|57P0.|ECONN.*|EPIPE)$/u.test(code),
  ) ||
  (error instanceof Error &&
    /Connection terminated|Client has encountered a connection error/u.test(
      error.message,
    ));

/** What an engine says, without the code that stands before it. */
const withoutCode = (said: string, codes: readonly unknown[]): string => {
  const code = codes.find((one) => said.startsWith(`${String(one)}: `));
  return code === undefined ? said : said.slice(String(code).length + 2);
};
function refusalOf(error: unknown): Pick<BulkMark, 'state' | 'why'> {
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
      words ??
      withoutCode(error instanceof Error ? error.message : String(error), codes)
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

/** A job as an owner of the business sees it: no value, no search, no record. */
export interface BulkCompanyJob extends Pick<
  BulkJob,
  'jobId' | 'state' | 'why' | 'total' | 'done' | 'skipped' | 'failed'
> {
  readonly ownerId: string;
  readonly name: string | null;
  readonly operationId: string;
  readonly byAi: boolean;
  readonly beganAt: string;
}
/** The jobs that run or wait in one company. The database asks for the seat of
 * an owner, each time. */
export class BulkJobsOfCompany {
  constructor(
    private readonly pool: Pool,
    private readonly person: TrustedRequestContext,
    private readonly companyId: string,
  ) {}

  list(): Promise<readonly BulkCompanyJob[]> {
    return withTrustedRequestTransaction(this.pool, this.person, (client) =>
      ask(client, 'bulk_jobs_company($1)', [this.companyId]),
    );
  }

  /** What was done stays done. False: it was over before. */
  stop(jobId: string): Promise<boolean> {
    return withTrustedRequestTransaction(this.pool, this.person, (client) =>
      ask(client, 'bulk_job_company_stop($1,$2)', [this.companyId, jobId]),
    );
  }
}
