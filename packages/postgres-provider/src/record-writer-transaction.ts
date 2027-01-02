import { recordWriterHost } from '../../runtime/src/record-writer-host.js';
import { createHash } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { TrustedRequestContext } from '@north-star/runtime';
import type { Pool, PoolClient } from 'pg';
import {
  issueRecordWriterChildView,
  type ReviewedRecordEdit,
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { postsWhatItMakes } from '../../canonical-model/src/linked-step.js';
import { assertUuid } from '../../platform-runtime/src/trust/contracts.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  askActNow,
  TAKEN_BUSY,
  takenInOneAct,
  takenSavepoint,
} from './taken-limits.js';

import {
  bindWriterChildSession,
  connectionOf,
  readsOnLent,
  withTrustedRequestCheck,
  wrapsConnection,
  setTrustedIdentity,
  withIdempotentTransaction,
  withTrustedWriterAttempt,
  withTrustedRequestRead,
  withTrustedRequestTransaction,
  type ReadSnapshotHandle,
  type SnapshotRoleSwitch,
  type WriterAttemptLimits,
} from './request-context.js';

type Write<T> = (client: PoolClient) => Promise<T>;

interface HeldWriter {
  readonly pool: Pool;
  readonly context: TrustedRequestContext;
  readonly client: PoolClient;
  /** None when a stock posting opened the transaction (`joinRecordWrites`). */
  readonly attempt?: RecordWriterAttempt;
  active: boolean;
  pending?: Promise<unknown>;
  /** BULK-1: the rights of the person as this record found them. */
  readonly rights?: RecordRights;
}

/**
 * BULK-1: one read of a person's rights for one record of a piece, instead of
 * one for each of its ten or so decisions. The version of the policy is asked
 * again before every record, and only where nothing changed since the record
 * before are its rights taken over: every change of a role, a membership or a
 * grant raises that version. So a right that is taken away counts from the next
 * record on. It ends with the record; nothing outside the piece reaches it.
 */
export class RecordRights {
  #taken: Promise<{ readonly epoch: string }> | undefined;

  constructor(
    private readonly piece: { last?: { readonly epoch: string } | undefined },
  ) {}

  read<T extends { readonly epoch: string }>(
    version: () => Promise<string>,
    all: () => Promise<T>,
  ): Promise<T> {
    this.#taken ??= (async () => {
      const { last } = this.piece;
      if (last && (await version()) === last.epoch) return last;
      return (this.piece.last = await all());
    })();
    return this.#taken as Promise<T>;
  }
}
const rightsOfPiece = new WeakMap<HeldWriter, { last?: { epoch: string } }>();

/** The marker of the outer transaction a grant can be bound to (0105). */
export interface RecordWriterAttempt {
  readonly mode: RecordWriterMode;
  readonly attemptId: string;
  /** Every step or none (`commitConfirmedSteps`): no step has a savepoint of
   * its own. The posting checks compare a row's writer with the transaction
   * itself, which a row written under a savepoint would not match. */
  readonly whole?: true;
  /** STEPS-2: the list has locked and compared all it touches (`openStepList`):
   * what is changed after that, this very press changed. */
  opened?: true;
  /** COPY-RECORD-1: set by `holdRights`. */
  rights?: { read?: Promise<unknown> };
}

const held = new AsyncLocalStorage<HeldWriter>();

/** Only the host opens the outer transaction. The ordinary interpreter and trust
 * service opt in at their own database boundaries. Other executors keep their
 * own transaction semantics and cannot be used as children on that basis. */
async function runRecordWriterAttempt<T>(
  mode: RecordWriterMode,
  pool: Pool,
  context: TrustedRequestContext,
  attemptId: string,
  work: Write<T>,
  whole?: WriterAttemptLimits,
  limits = whole,
): Promise<T> {
  if (held.getStore()) throw new Error('Nested record writer transaction');
  return withTrustedWriterAttempt(
    pool,
    context,
    mode,
    attemptId,
    async (client) => {
      const value = await hostWrites(pool, context, client, work, {
        mode,
        attemptId,
        ...(whole && { whole: true as const }),
      });
      await checkDeferredWriterConstraints(client, mode);
      return value;
    },
    limits,
  );
}

/** The host's own part: its children join `client` until `work` returns. */
async function hostWrites<T>(
  pool: Pool,
  context: TrustedRequestContext,
  client: PoolClient,
  work: Write<T>,
  attempt?: RecordWriterAttempt,
): Promise<T> {
  const writer: HeldWriter = {
    pool,
    context,
    client,
    ...(attempt && { attempt }),
    active: true,
  };
  try {
    const value = await held.run(writer, () =>
      // TOTALS-RULE-1: a list kept or thrown away whole is asked at its end,
      // also when it is only looked at and thrown away after.
      attempt?.whole
        ? takenInOneAct(
            client,
            { verifying: false, tells: null },
            (ask) => withModuleRuntimeRole(client, ask),
            () => work(client),
          )
        : work(client),
    );
    writer.active = false;
    if (writer.pending)
      throw new Error('Record writer child outlived its transaction callback');
    return value;
  } finally {
    writer.active = false;
    await writer.pending;
  }
}

/**
 * GREEN-TAG-1: a person's confirmed step and the record it opens, in one
 * ordinary request transaction (no attempt marker, so each child consumes its
 * ordinary confirmation). The whole of it is tried again once after a
 * deadlock, as each write alone would be.
 */
export function writeTogether<T>(
  pool: Pool,
  context: TrustedRequestContext,
  work: Write<T>,
): Promise<T> {
  const host = held.getStore();
  if (host && insideWhole(pool, context)) return work(host.client);
  if (host) throw new Error('Nested record writer transaction');
  return withIdempotentTransaction(pool, context, (client) =>
    hostWrites(pool, context, client, work),
  );
}

/**
 * GREEN-TAG-1: the connection a kernel that runs its own BEGIN and COMMIT
 * uses. Inside a host's transaction it is the host's, and its
 * transaction words become a savepoint, so what the kernel wrote commits only with the rest.
 */
export async function writerConnection(
  pool: Pool,
  context: TrustedRequestContext,
): Promise<PoolClient> {
  const writer = held.getStore();
  if (!writer) return pool.connect();
  if (!writer.active || writer.pool !== pool || writer.context !== context)
    throw new Error('Record writer transaction belongs to a different request');
  if (writer.pending)
    throw new Error('Record writer children must run in order');
  let finished: () => void = () => undefined;
  writer.pending = new Promise<void>((resolve) => {
    finished = resolve;
  });
  const { client } = writer;
  const savepoint: Readonly<Record<string, readonly string[]>> = {
    BEGIN: ['SAVEPOINT record_writer_kernel'],
    COMMIT: ['RELEASE SAVEPOINT record_writer_kernel'],
    ROLLBACK: [
      'ROLLBACK TO SAVEPOINT record_writer_kernel',
      'RELEASE SAVEPOINT record_writer_kernel',
    ],
    // The host's identity settings stay; only the kernel's own wait ends.
    'RESET ALL': ['SET LOCAL lock_timeout TO DEFAULT'],
  };
  const lent = new Proxy(client, {
    get(target, property) {
      if (property === 'release')
        return () => {
          delete writer.pending;
          finished();
        };
      if (property === 'query')
        return async (...args: unknown[]) => {
          const words =
            typeof args[0] === 'string' ? savepoint[args[0]] : undefined;
          const query = target.query.bind(target) as (
            ...a: unknown[]
          ) => Promise<unknown>;
          if (!words) return query(...args);
          let last: unknown;
          for (const word of words) last = await query(word);
          return last;
        };
      const value: unknown = Reflect.get(target, property, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return wrapsConnection(lent, client);
}

/** MERGE-RECORDS-1: an ordinary record write inside a stock posting's own
 * transaction, on its connection. The posting opened it, checked its writes
 * and commits it; the record write joins as any host's child does. */
export async function joinRecordWrites<T>(
  pool: Pool,
  context: TrustedRequestContext,
  client: PoolClient,
  work: () => Promise<T>,
): Promise<T> {
  // GREEN-TAG-1: a posting that is one part of a host's transaction works on
  // the host's own connection, lent to it; what joins it joins the host.
  const host = held.getStore();
  if (
    host &&
    (!host.active ||
      host.pool !== pool ||
      host.context !== context ||
      connectionOf(client) !== host.client)
  )
    throw new Error('Nested record writer transaction');
  const writer: HeldWriter = {
    pool,
    context,
    client: host?.client ?? client,
    ...(host?.attempt && { attempt: host.attempt }),
    active: true,
  };
  try {
    const value = await held.run(writer, work);
    if (writer.pending)
      throw new Error('Record writer child outlived its transaction callback');
    return value;
  } finally {
    writer.active = false;
    await writer.pending;
  }
}

async function join<T>(
  writer: HeldWriter,
  pool: Pool,
  context: TrustedRequestContext,
  run: Write<T>,
  inPlace = false,
): Promise<T> {
  if (!writer.active || writer.pool !== pool || writer.context !== context)
    throw new Error('Record writer transaction belongs to a different request');
  if (writer.pending)
    throw new Error('Record writer children must run in order');
  // A refused SQL statement aborts its subtransaction. Restore both data and
  // SET LOCAL ROLE before the gateway records the denial or reads the next row.
  const runChild = async () => {
    const { client } = writer;
    if (inPlace || writer.attempt?.whole) return run(client);
    await client.query('SAVEPOINT record_writer_child');
    try {
      const value = await run(client);
      await client.query('RELEASE SAVEPOINT record_writer_child');
      return value;
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT record_writer_child');
      await client.query('RELEASE SAVEPOINT record_writer_child');
      throw error;
    }
  };
  const pending = runChild();
  writer.pending = pending;
  try {
    return await pending;
  } finally {
    delete writer.pending;
  }
}

/** The child's request on the parent's own connection and transaction. */
async function enterChildRequest(
  client: PoolClient,
  parent: TrustedRequestContext,
  child: TrustedRequestContext,
): Promise<void> {
  bindWriterChildSession(parent, child);
  await setTrustedIdentity(client, child);
}

/** Keep a distinct outbox/occurrence batch for each row of the same action.
 * Only this host can bind a child request to its parent's transaction. */
export async function withRecordWriterChildRequest<T>(
  view: RequestRuntimeView,
  run: (child: RequestRuntimeView) => Promise<T>,
  /** BULK-1: `once`: the rights are read once for this row (`RecordRights`). */
  rights: 'each' | 'once' = 'each',
  edit?: ReviewedRecordEdit,
): Promise<T> {
  const parent = held.getStore();
  if (
    !parent?.active ||
    parent.pending ||
    parent.context !== trustedContextForRequestRuntimeView(view)
  )
    throw new Error('A row needs its own active host request');
  if (rights === 'once' && !rightsOfPiece.has(parent))
    rightsOfPiece.set(parent, {});
  const work = async () => {
    const viewForRow = await issueRecordWriterChildView(
      view,
      recordWriterHost,
      undefined,
      edit,
    );
    const child: HeldWriter = {
      pool: parent.pool,
      client: parent.client,
      ...(parent.attempt && { attempt: parent.attempt }),
      active: true,
      context: trustedContextForRequestRuntimeView(viewForRow),
      ...(rights === 'once' && {
        rights: new RecordRights(rightsOfPiece.get(parent)!),
      }),
    };
    const client = parent.client;
    const back = await takenSavepoint(client, 'record_writer_request');
    try {
      await enterChildRequest(client, parent.context, child.context);
      const result = await held.run(child, () => run(viewForRow));
      if (child.pending) throw new Error('A row outlived its request');
      await client.query("SELECT set_config('north_star.request_id',$1,true)", [
        parent.context.requestId,
      ]);
      await client.query('RELEASE SAVEPOINT record_writer_request');
      return result;
    } catch (error) {
      await back();
      await client.query('RELEASE SAVEPOINT record_writer_request');
      throw error;
    } finally {
      child.active = false;
      await child.pending;
    }
  };
  const pending = work();
  parent.pending = pending;
  try {
    return await pending;
  } finally {
    delete parent.pending;
  }
}

/**
 * TOTALS-RULE-1: a row of a file that meets somebody else on the record it takes
 * from is no wrong row. What `write` wrote is undone and its locks are given
 * back, so it is tried again after a moment, three times at most; the file's own
 * time ends it sooner.
 */
export async function rowPastOthers<T>(write: () => Promise<T>): Promise<T> {
  for (let tried = 0; ; tried += 1)
    try {
      return await write();
    } catch (error) {
      if (
        tried === 3 ||
        (error as { readonly code?: unknown } | null)?.code !== TAKEN_BUSY
      )
        throw error;
      await new Promise((again) => setTimeout(again, 100 * 2 ** tried));
    }
}

/**
 * STEPS-1: one step of a confirmed list (`commitConfirmedSteps`, or its
 * rehearsal) writes under a request of its own, so two steps that do the same
 * action are two events for whoever listens. It has no savepoint: a row
 * written under one carries another transaction number, which the checks of a
 * bill and of a counted line refuse. A step that fails ends the whole list.
 */
export async function withConfirmedStepRequest<T>(
  view: RequestRuntimeView,
  requestId: string,
  run: (child: RequestRuntimeView) => Promise<T>,
): Promise<T> {
  assertUuid(requestId, 'requestId');
  const parent = held.getStore();
  if (
    !parent?.active ||
    parent.pending ||
    !parent.attempt?.whole ||
    parent.context !== trustedContextForRequestRuntimeView(view)
  )
    throw new Error('A step needs the active transaction of its list');
  const work = async () => {
    const stepView = await issueRecordWriterChildView(
      view,
      recordWriterHost,
      requestId,
    );
    const { client } = parent;
    const child: HeldWriter = {
      pool: parent.pool,
      client,
      attempt: parent.attempt!,
      active: true,
      context: trustedContextForRequestRuntimeView(stepView),
    };
    const leave = () =>
      client.query("SELECT set_config('north_star.request_id',$1,true)", [
        parent.context.requestId,
      ]);
    try {
      await enterChildRequest(client, parent.context, child.context);
      const result = await held.run(child, () => run(stepView));
      if (child.pending) throw new Error('A step outlived its request');
      await leave();
      return result;
    } catch (error) {
      // LOST-UNIT-1B: a list may go on when a step says that it has nothing to
      // do. That step wrote nothing, and the next one starts as it would have;
      // after a refused statement neither word is taken, and nothing goes on.
      await child.pending?.catch(() => undefined);
      await client
        .query('RESET ROLE')
        .then(leave)
        .catch(() => undefined);
      throw error;
    } finally {
      child.active = false;
      await child.pending;
    }
  };
  const pending = work();
  parent.pending = pending;
  try {
    return await pending;
  } finally {
    delete parent.pending;
  }
}

/** Live policy reads use the host connection that already holds the staff
 * session and policy epoch. A different request or pool cannot borrow it. */
export function recordWriterPolicyClient(
  pool: Pool,
  context: TrustedRequestContext,
) {
  const writer = held.getStore();
  return writer?.active && writer.pool === pool && writer.context === context
    ? writer.client
    : undefined;
}

/**
 * COPY-RECORD-1: from here to its end this transaction holds the policy epoch,
 * which every change of a role, a membership or a grant has to move first. So
 * what the person may do cannot change under it, and their grants are read once
 * (`heldRights`) for all that is still to be written; each decision is taken of
 * them anew. Asked by the host itself, between two of its children: a savepoint
 * undone would let the epoch go.
 */
export async function holdRights(
  pool: Pool,
  context: TrustedRequestContext,
): Promise<void> {
  const attempt = recordWriterAttempt(pool, context);
  if (!attempt) throw new Error('Only a press of its own holds the rights');
  await withRecordWrite(pool, context, (client) =>
    client.query('SELECT platform.lock_current_policy_epoch($1,$2)', [
      context.tenantId,
      context.environmentId,
    ]),
  );
  attempt.rights = {};
}
/** Reads them once under that hold; null: nothing holds them here. */
export function heldRights<T>(
  pool: Pool,
  context: TrustedRequestContext,
  read: () => Promise<T>,
): (() => Promise<T>) | null {
  const rights = recordWriterAttempt(pool, context)?.rights;
  return rights ? () => (rights.read ??= read()) as Promise<T> : null;
}

/** BULK-1: the rights this very record shares among its decisions, if any. */
export function recordWriterRights(
  pool: Pool,
  context: TrustedRequestContext,
): RecordRights | undefined {
  const writer = held.getStore();
  return writer?.active && writer.pool === pool && writer.context === context
    ? writer.rights
    : undefined;
}

/** The attempt a confirmed step runs in, when it is one of several in one
 * transaction: its approval is then bound to that transaction alone. */
export function recordWriterAttempt(
  pool: Pool,
  context: TrustedRequestContext,
): RecordWriterAttempt | undefined {
  const writer = held.getStore();
  return writer?.active && writer.pool === pool && writer.context === context
    ? writer.attempt
    : undefined;
}

/** MADE-UNIT-1: whether this request already writes inside one press: a list,
 * or a step and the record that goes with it. */
export const insidePress = (
  pool: Pool,
  context: TrustedRequestContext,
): boolean => recordWriterPolicyClient(pool, context) !== undefined;

/** A posting that is one part of such a press: on the press's connection and
 * without a savepoint, because the checks of a posting compare a row's writer
 * with the transaction itself. If it fails, the press fails with it. */
export function withPressWrite<T>(
  pool: Pool,
  context: TrustedRequestContext,
  run: Write<T>,
): Promise<T> {
  const writer = held.getStore();
  if (!writer) throw new Error('A part of a press needs its transaction');
  return join(writer, pool, context, run, true);
}

/**
 * LOST-UNIT-1B: the lines a confirmed action itself writes or takes back, while
 * its list runs. The stage guard on their record is for a person's edits; the
 * action was checked against the record's stage as a whole.
 */
const actionLines = new WeakMap<RecordWriterAttempt, Map<string, string>>();
export function letActionWriteLine(ownerEntity: string, recordId: string) {
  const attempt = held.getStore()?.attempt;
  if (!attempt?.whole) throw new Error('Only a confirmed list writes a line');
  const lines = actionLines.get(attempt) ?? new Map<string, string>();
  actionLines.set(attempt, lines.set(recordId, ownerEntity));
}
/** Every such line of the list that runs now: each press gives it a new ID. */
export function actionLineIds(): readonly string[] {
  const attempt = held.getStore()?.attempt;
  return attempt ? [...(actionLines.get(attempt)?.keys() ?? [])] : [];
}

/** BILL-FIRST-1: each record and line that a step of the list made, by the name
 * it has at every press: a later step makes the next record of it. */
const madeRecords = new WeakMap<RecordWriterAttempt, Map<string, string>>();
export function nameMadeInList(recordId: string, name: string): void {
  const attempt = held.getStore()?.attempt;
  if (!attempt?.whole) return;
  const made = madeRecords.get(attempt) ?? new Map<string, string>();
  if (!made.has(recordId)) madeRecords.set(attempt, made.set(recordId, name));
}
export const madeInList = (): ReadonlyMap<string, string> => {
  const attempt = held.getStore()?.attempt;
  return (attempt && madeRecords.get(attempt)) ?? new Map();
};

/** LOST-UNIT-2: the lot or serial number of the one such a line is about. No
 * person chooses it: the step that takes the line from stock takes this one. */
const actionNumbers = new WeakMap<RecordWriterAttempt, Map<string, string>>();
export function letActionTakeNumber(recordId: string, number: string): void {
  const attempt = held.getStore()?.attempt;
  if (!attempt?.whole) throw new Error('Only a confirmed list takes a number');
  const numbers = actionNumbers.get(attempt) ?? new Map<string, string>();
  actionNumbers.set(attempt, numbers.set(recordId, number));
}
export function actionLineNumber(recordId: string): string | undefined {
  const attempt = held.getStore()?.attempt;
  return attempt && actionNumbers.get(attempt)?.get(recordId);
}

/** The invoice lines a list's own Generate charges drafted for a record: its
 * lines, billed by a later step, then go onto that same invoice. */
interface ChargedLine {
  readonly line_id: string;
  readonly item_id: string;
  readonly line_revision: string;
}
const chargedByList = new WeakMap<
  RecordWriterAttempt,
  Map<string, readonly ChargedLine[]>
>();
export function noteListCharges(
  recordId: string,
  lines: readonly ChargedLine[],
): void {
  const attempt = held.getStore()?.attempt;
  if (!attempt?.whole) return;
  const noted = chargedByList.get(attempt) ?? new Map();
  chargedByList.set(attempt, noted.set(recordId, lines));
}
export function listCharges(recordId: string): readonly ChargedLine[] {
  const attempt = held.getStore()?.attempt;
  return (attempt && chargedByList.get(attempt)?.get(recordId)) ?? [];
}
/** STAGE-BILLS-1: whether a confirmed list of steps runs now. */
export const inActionList = (): boolean =>
  held.getStore()?.attempt?.whole === true;
/** The record type whose stage does not hold this line back, if any. */
export function actionLineOwner(recordId: string): string | undefined {
  const attempt = held.getStore()?.attempt;
  return attempt && actionLines.get(attempt)?.get(recordId);
}

/**
 * COPY-RECORD-1: a record that is made together with its lines, each by its own
 * create. A rule of it that reads a total is not asked at its create, where it
 * has no line yet, but once, after its last one (`askPutOffTotals`), as for a
 * create that inserts its lines itself.
 */
interface PutOffTotals {
  /** The request that made the record: its rights are asked again. */
  readonly context: TrustedRequestContext;
  readonly ask: Write<void>;
}
const comesWithLines = new WeakMap<
  RecordWriterAttempt,
  Map<string, PutOffTotals | null>
>();
export function letRecordComeWithLines(recordId: string): void {
  const attempt = held.getStore()?.attempt;
  if (!attempt) throw new Error('Only a whole record comes with its lines');
  const all = comesWithLines.get(attempt) ?? new Map();
  comesWithLines.set(attempt, all.set(recordId, null));
}
/** Keeps the question for the end; false: this record comes by itself. */
export function putOffTotals(
  recordId: string,
  context: TrustedRequestContext,
  ask: Write<void>,
): boolean {
  const attempt = held.getStore()?.attempt;
  const all = attempt && comesWithLines.get(attempt);
  if (!all?.has(recordId)) return false;
  all.set(recordId, { context, ask });
  return true;
}
/** Asks what was put off, once, under the request that made the record. */
export async function askPutOffTotals(recordId: string): Promise<void> {
  const parent = held.getStore();
  if (!parent?.active || parent.pending || !parent.attempt)
    throw new Error('The totals of a record are asked by its own host');
  const all = comesWithLines.get(parent.attempt);
  const put = all?.get(recordId);
  all?.delete(recordId);
  if (!put) return;
  const { client } = parent;
  const child: HeldWriter = {
    pool: parent.pool,
    client,
    attempt: parent.attempt,
    active: true,
    context: put.context,
  };
  const work = async () => {
    try {
      await enterChildRequest(client, parent.context, child.context);
      await held.run(child, () => put.ask(client));
      await client.query("SELECT set_config('north_star.request_id',$1,true)", [
        parent.context.requestId,
      ]);
    } finally {
      child.active = false;
      await child.pending;
    }
  };
  const pending = work();
  parent.pending = pending;
  try {
    await pending;
  } finally {
    delete parent.pending;
  }
}

/** TOTALS-RULE-1: what the whole act owes at its end, asked by its host here
 * (`askActNow`). */
export async function askWholeAct(): Promise<void> {
  const host = held.getStore();
  if (!host?.active || host.pending || !host.attempt?.whole)
    throw new Error('A whole act is asked by its own host');
  await askActNow(host.client);
}

/** STEPS-2: whether what is written now belongs to a rehearsal, which the
 * database never lets commit (0105). */
const rehearsing = (): boolean =>
  held.getStore()?.attempt?.mode === 'rehearsal';

/** LINK-SET-LATER S3: a look at a change of a link is only ever that. */
export const rehearsingRecordWrite = rehearsing;

/**
 * STEPS-2: a move whose list posts is approved with its figures, so they are
 * worked out before there is an approval: in a rehearsal, and nowhere else.
 * Every confirmation needs the approval, in both places that ask for it.
 */
export const rehearsedForApproval = (definition: {
  readonly effect: object;
}): boolean =>
  rehearsing() &&
  postsWhatItMakes(
    (
      definition.effect as {
        readonly linkedSteps?: Parameters<typeof postsWhatItMakes>[0];
      }
    ).linkedSteps,
  );

export function withRecordWrite<T>(
  pool: Pool,
  context: TrustedRequestContext,
  run: Write<T>,
  /** Of a transaction of its own; one it joins has its own already. */
  isolation?: Parameters<typeof withTrustedRequestTransaction>[3],
): Promise<T> {
  const writer = held.getStore();
  return writer
    ? join(writer, pool, context, run)
    : withTrustedRequestTransaction(pool, context, run, isolation);
}

export function withIdempotentRecordWrite<T>(
  pool: Pool,
  context: TrustedRequestContext,
  run: Write<T>,
): Promise<T> {
  const writer = held.getStore();
  // Only the owner may retry a whole job after serialization failure.
  return writer
    ? join(writer, pool, context, run)
    : withIdempotentTransaction(pool, context, run);
}

export function withRecordRead<T>(
  pool: Pool,
  context: TrustedRequestContext,
  run: (client: PoolClient, snapshot: ReadSnapshotHandle | null) => Promise<T>,
  role?: SnapshotRoleSwitch,
): Promise<T> {
  const writer = held.getStore();
  // LOST-UNIT-1B: a child of the writer that lent its connection reads on it.
  if (writer?.pending && readsOnLent(pool, context, writer.client))
    return withTrustedRequestCheck(pool, context, (client) =>
      run(client, null),
    );
  return writer
    ? join(writer, pool, context, (client) => run(client, null))
    : withTrustedRequestRead(pool, context, run, role);
}

/** Whether a write is under way here: every read then joins its transaction,
 * which is no snapshot. */
export const insideRecordWrite = (): boolean =>
  held.getStore()?.active === true;

/** Whether a read of this request can join the write that is under way: not
 * while a child of that write runs, for its children go one after another. */
export function mayJoinRecordWrite(
  pool: Pool,
  context: TrustedRequestContext,
): boolean {
  const writer = held.getStore();
  return (
    writer?.active === true &&
    !writer.pending &&
    writer.pool === pool &&
    writer.context === context
  );
}

/**
 * STOCK-ADD-1: a transaction of an engine's own, which inside a press that is
 * under way is a part of that press instead: it then reads what the press has
 * written and nobody else can see yet. Outside one nothing differs.
 */
export const withinPress = <T>(
  pool: Pool,
  context: TrustedRequestContext,
  run: (client: PoolClient) => Promise<T>,
): Promise<T> =>
  insideRecordWrite()
    ? withRecordRead(pool, context, run)
    : withTrustedRequestTransaction(pool, context, run);

export type RecordWriterMode = 'commit' | 'rehearsal';

/** Each (job revision, row, step) is stable across retries in one mode. A
 * rehearsal key and a committed key never share the same UUID namespace. */
export function recordWriterRequestKey(
  mode: RecordWriterMode,
  jobId: string,
  revision: number,
  row: number,
  step: number,
): string {
  assertUuid(jobId, 'jobId');
  if (
    ![revision, row, step].every(
      (part) => Number.isSafeInteger(part) && part > 0,
    )
  )
    throw new RangeError(
      'A record writer revision, row and step must be positive integers',
    );
  const bytes = createHash('sha256')
    .update(
      JSON.stringify([
        'northstar.record-writer.request/v1',
        mode,
        jobId.toLowerCase(),
        revision,
        row,
        step,
      ]),
    )
    .digest();
  bytes[6] = (bytes[6]! & 15) | 0x80;
  bytes[8] = (bytes[8]! & 63) | 0x80;
  const hex = bytes.toString('hex', 0, 16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

async function checkDeferredWriterConstraints(
  client: PoolClient,
  mode: RecordWriterMode,
): Promise<void> {
  if (mode === 'commit') {
    await client.query('SET CONSTRAINTS ALL IMMEDIATE');
    return;
  }
  // The rehearsal fence must stay deferred until rollback.
  await checkAllConstraintsBut(client, 'record_writer_rehearsal_fence');
}

/** Checks now what waits for the commit, all but one of the platform's own, using the
 * role that can resolve their schema-qualified names. STANDING-YES-1: whatever a check
 * locks is locked before the counter of a day, which is the last thing of its act. */
export async function checkAllConstraintsBut(
  client: PoolClient,
  name: 'record_writer_rehearsal_fence' | 'standing_yes_kept',
): Promise<void> {
  const { rows } = await client.query<{ module: boolean; names: string }>(
    `SELECT n.nspname = 'north_star_module' AS module,
            string_agg(DISTINCT format('%I.%I', n.nspname, c.conname), ', ') AS names
       FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_namespace n ON n.oid = c.connamespace
      WHERE c.condeferrable AND NOT pg_catalog.pg_is_other_temp_schema(n.oid)
        AND NOT (n.nspname = 'platform' AND c.conname = $1)
      GROUP BY n.nspname = 'north_star_module'
      ORDER BY module`,
    [name],
  );
  for (const { module, names } of rows) {
    const check = () => client.query('SET CONSTRAINTS ' + names + ' IMMEDIATE');
    if (module) await withModuleRuntimeRole(client, check);
    else await check();
  }
}

export function rehearseRecordWrites<T>(
  pool: Pool,
  context: TrustedRequestContext,
  attemptId: string,
  work: Write<T>,
  limits?: WriterAttemptLimits,
): Promise<T> {
  return runRecordWriterAttempt(
    'rehearsal',
    pool,
    context,
    attemptId,
    work,
    undefined,
    limits,
  );
}

export function commitRecordWrites<T>(
  pool: Pool,
  context: TrustedRequestContext,
  attemptId: string,
  work: Write<T>,
  limits?: WriterAttemptLimits,
): Promise<T> {
  return runRecordWriterAttempt(
    'commit',
    pool,
    context,
    attemptId,
    work,
    undefined,
    limits,
  );
}

/** IMPORT-FILE-1: a file of a hundred rows takes some four seconds here, so a
 * busy server gets more time for it than an import job has (five seconds), and
 * half of what a confirmed list may take. One statement waits no longer. */
export const FILE_IMPORT_ATTEMPT_LIMITS: WriterAttemptLimits = {
  statementMs: 1_000,
  totalMs: 15_000,
};

/** CREDIT-PART-1: one person's confirmed steps take row locks other people
 * may hold for a moment, so they wait longer than an import's rows do. */
const CONFIRMED_STEPS_LIMITS: WriterAttemptLimits = {
  statementMs: 10_000,
  lockMs: 9_500,
  totalMs: 30_000,
};
/** STEPS-1: a review only reads for the person, so it gives way sooner: it
 * neither waits nor holds the list's locks for as long as a confirmation. */
const REVIEWED_STEPS_LIMITS: WriterAttemptLimits = {
  statementMs: 5_000,
  lockMs: 4_500,
  totalMs: 15_000,
};

/** STEPS-1 (c): the same run for a review: whole, and undone at its end. */
export function rehearseConfirmedSteps<T>(
  pool: Pool,
  context: TrustedRequestContext,
  attemptId: string,
  work: () => Promise<T>,
  /** LOST-SAYS-1: the one more try of a review that ran out of time. */
  patient = false,
): Promise<T> {
  assertUuid(attemptId, 'attemptId');
  if (insideWhole(pool, context)) return work();
  return runRecordWriterAttempt(
    'rehearsal',
    pool,
    context,
    attemptId,
    () => work(),
    patient ? CONFIRMED_STEPS_LIMITS : REVIEWED_STEPS_LIMITS,
  );
}

/**
 * BOOKS-START-1: one step of a rehearsal that may be refused without ending it:
 * what it did is undone alone, and the next one starts as if it had never been.
 * Only for a step that posts nothing. The checks of a posting compare the writer
 * of a row with the transaction itself, which a row under a savepoint does not
 * match; so never in a list that commits.
 */
export async function triedInRehearsal<T>(
  pool: Pool,
  context: TrustedRequestContext,
  step: () => Promise<T>,
): Promise<T> {
  const writer = held.getStore();
  if (
    !writer?.active ||
    writer.pending ||
    writer.pool !== pool ||
    writer.context !== context ||
    writer.attempt?.mode !== 'rehearsal'
  )
    throw new Error('Only a step of a rehearsal can be tried');
  const { client } = writer;
  const back = await takenSavepoint(client, 'rehearsed_step');
  try {
    const value = await step();
    await client.query('RELEASE SAVEPOINT rehearsed_step');
    return value;
  } catch (error) {
    // With what the step noted of limits: a set may hold an act that writes records.
    await back();
    await client.query('RELEASE SAVEPOINT rehearsed_step');
    throw error;
  }
}

/**
 * RECORD-FOLLOWS-1: a list, or a step that opens a record, may itself be the
 * press whose followers are done with it: it is then a part of that commit.
 */
export function insideWhole(
  pool: Pool,
  context: TrustedRequestContext,
): boolean {
  return recordWriterAttempt(pool, context)?.whole === true;
}

/** LINES-AT-ONCE-1: a record with up to 500 lines, each through its own create
 * (measured in that record). One statement waits no longer than in any list. */
export const GIVEN_RECORD_LIMITS: WriterAttemptLimits = {
  statementMs: 10_000,
  lockMs: 9_500,
  totalMs: 60_000,
};
/** Whole, as a confirmed list is; the look at it is undone at its end. */
const givenRecord =
  (mode: RecordWriterMode) =>
  <T>(
    pool: Pool,
    context: TrustedRequestContext,
    attemptId: string,
    work: () => Promise<T>,
  ): Promise<T> => {
    assertUuid(attemptId, 'attemptId');
    return runRecordWriterAttempt(
      mode,
      pool,
      context,
      attemptId,
      () => work(),
      GIVEN_RECORD_LIMITS,
    );
  };
export const rehearseGivenRecord = givenRecord('rehearsal');
export const commitGivenRecord = givenRecord('commit');

/** Several confirmed operations of one person, all or none. */
export function commitConfirmedSteps<T>(
  pool: Pool,
  context: TrustedRequestContext,
  attemptId: string,
  work: () => Promise<T>,
): Promise<T> {
  assertUuid(attemptId, 'attemptId');
  if (insideWhole(pool, context)) return work();
  return runRecordWriterAttempt(
    'commit',
    pool,
    context,
    attemptId,
    () => work(),
    CONFIRMED_STEPS_LIMITS,
  );
}
