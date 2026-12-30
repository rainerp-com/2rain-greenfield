import { recordWriterHost } from '../../runtime/src/record-writer-host.js';
import { createHash } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { issueRecordWriterChildView, trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { postsWhatItMakes } from '../../canonical-model/src/linked-step.js';
import { assertUuid } from '../../platform-runtime/src/trust/contracts.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { bindWriterChildSession, connectionOf, readsOnLent, withTrustedRequestCheck, wrapsConnection, setTrustedIdentity, withIdempotentTransaction, withTrustedWriterAttempt, withTrustedRequestRead, withTrustedRequestTransaction, } from './request-context.js';
/**
 * BULK-1: one read of a person's rights for one record of a piece, instead of
 * one for each of its ten or so decisions. The version of the policy is asked
 * again before every record, and only where nothing changed since the record
 * before are its rights taken over: every change of a role, a membership or a
 * grant raises that version. So a right that is taken away counts from the next
 * record on. It ends with the record; nothing outside the piece reaches it.
 */
export class RecordRights {
    piece;
    #taken;
    constructor(piece) {
        this.piece = piece;
    }
    read(version, all) {
        this.#taken ??= (async () => {
            const { last } = this.piece;
            if (last && (await version()) === last.epoch)
                return last;
            return (this.piece.last = await all());
        })();
        return this.#taken;
    }
}
const rightsOfPiece = new WeakMap();
const held = new AsyncLocalStorage();
/** Only the host opens the outer transaction. The ordinary interpreter and trust
 * service opt in at their own database boundaries. Other executors keep their
 * own transaction semantics and cannot be used as children on that basis. */
async function runRecordWriterAttempt(mode, pool, context, attemptId, work, whole, limits = whole) {
    if (held.getStore())
        throw new Error('Nested record writer transaction');
    return withTrustedWriterAttempt(pool, context, mode, attemptId, async (client) => {
        const value = await hostWrites(pool, context, client, work, {
            mode,
            attemptId,
            ...(whole && { whole: true }),
        });
        await checkDeferredWriterConstraints(client, mode);
        return value;
    }, limits);
}
/** The host's own part: its children join `client` until `work` returns. */
async function hostWrites(pool, context, client, work, attempt) {
    const writer = {
        pool,
        context,
        client,
        ...(attempt && { attempt }),
        active: true,
    };
    try {
        const value = await held.run(writer, () => work(client));
        writer.active = false;
        if (writer.pending)
            throw new Error('Record writer child outlived its transaction callback');
        return value;
    }
    finally {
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
export function writeTogether(pool, context, work) {
    const host = held.getStore();
    if (host && insideWhole(pool, context))
        return work(host.client);
    if (host)
        throw new Error('Nested record writer transaction');
    return withIdempotentTransaction(pool, context, (client) => hostWrites(pool, context, client, work));
}
/**
 * GREEN-TAG-1: the connection a kernel that runs its own BEGIN and COMMIT
 * uses. Inside a host's transaction it is the host's, and its
 * transaction words become a savepoint, so what the kernel wrote commits only with the rest.
 */
export async function writerConnection(pool, context) {
    const writer = held.getStore();
    if (!writer)
        return pool.connect();
    if (!writer.active || writer.pool !== pool || writer.context !== context)
        throw new Error('Record writer transaction belongs to a different request');
    if (writer.pending)
        throw new Error('Record writer children must run in order');
    let finished = () => undefined;
    writer.pending = new Promise((resolve) => {
        finished = resolve;
    });
    const { client } = writer;
    const savepoint = {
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
                return async (...args) => {
                    const words = typeof args[0] === 'string' ? savepoint[args[0]] : undefined;
                    const query = target.query.bind(target);
                    if (!words)
                        return query(...args);
                    let last;
                    for (const word of words)
                        last = await query(word);
                    return last;
                };
            const value = Reflect.get(target, property, target);
            return typeof value === 'function' ? value.bind(target) : value;
        },
    });
    return wrapsConnection(lent, client);
}
/** MERGE-RECORDS-1: an ordinary record write inside a stock posting's own
 * transaction, on its connection. The posting opened it, checked its writes
 * and commits it; the record write joins as any host's child does. */
export async function joinRecordWrites(pool, context, client, work) {
    // GREEN-TAG-1: a posting that is one part of a host's transaction works on
    // the host's own connection, lent to it; what joins it joins the host.
    const host = held.getStore();
    if (host &&
        (!host.active ||
            host.pool !== pool ||
            host.context !== context ||
            connectionOf(client) !== host.client))
        throw new Error('Nested record writer transaction');
    const writer = {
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
    }
    finally {
        writer.active = false;
        await writer.pending;
    }
}
async function join(writer, pool, context, run, inPlace = false) {
    if (!writer.active || writer.pool !== pool || writer.context !== context)
        throw new Error('Record writer transaction belongs to a different request');
    if (writer.pending)
        throw new Error('Record writer children must run in order');
    // A refused SQL statement aborts its subtransaction. Restore both data and
    // SET LOCAL ROLE before the gateway records the denial or reads the next row.
    const runChild = async () => {
        const { client } = writer;
        if (inPlace || writer.attempt?.whole)
            return run(client);
        await client.query('SAVEPOINT record_writer_child');
        try {
            const value = await run(client);
            await client.query('RELEASE SAVEPOINT record_writer_child');
            return value;
        }
        catch (error) {
            await client.query('ROLLBACK TO SAVEPOINT record_writer_child');
            await client.query('RELEASE SAVEPOINT record_writer_child');
            throw error;
        }
    };
    const pending = runChild();
    writer.pending = pending;
    try {
        return await pending;
    }
    finally {
        delete writer.pending;
    }
}
/** The child's request on the parent's own connection and transaction. */
async function enterChildRequest(client, parent, child) {
    bindWriterChildSession(parent, child);
    await setTrustedIdentity(client, child);
}
/** Keep a distinct outbox/occurrence batch for each row of the same action.
 * Only this host can bind a child request to its parent's transaction. */
export async function withRecordWriterChildRequest(view, run, 
/** BULK-1: `once`: the rights are read once for this row (`RecordRights`). */
rights = 'each') {
    const parent = held.getStore();
    if (!parent?.active ||
        parent.pending ||
        parent.context !== trustedContextForRequestRuntimeView(view))
        throw new Error('A row needs its own active host request');
    if (rights === 'once' && !rightsOfPiece.has(parent))
        rightsOfPiece.set(parent, {});
    const work = async () => {
        const viewForRow = await issueRecordWriterChildView(view, recordWriterHost);
        const child = {
            pool: parent.pool,
            client: parent.client,
            ...(parent.attempt && { attempt: parent.attempt }),
            active: true,
            context: trustedContextForRequestRuntimeView(viewForRow),
            ...(rights === 'once' && {
                rights: new RecordRights(rightsOfPiece.get(parent)),
            }),
        };
        const client = parent.client;
        await client.query('SAVEPOINT record_writer_request');
        try {
            await enterChildRequest(client, parent.context, child.context);
            const result = await held.run(child, () => run(viewForRow));
            if (child.pending)
                throw new Error('A row outlived its request');
            await client.query("SELECT set_config('north_star.request_id',$1,true)", [
                parent.context.requestId,
            ]);
            await client.query('RELEASE SAVEPOINT record_writer_request');
            return result;
        }
        catch (error) {
            await client.query('ROLLBACK TO SAVEPOINT record_writer_request');
            await client.query('RELEASE SAVEPOINT record_writer_request');
            throw error;
        }
        finally {
            child.active = false;
            await child.pending;
        }
    };
    const pending = work();
    parent.pending = pending;
    try {
        return await pending;
    }
    finally {
        delete parent.pending;
    }
}
/**
 * STEPS-1: one step of a confirmed list (`commitConfirmedSteps`, or its
 * rehearsal) writes under a request of its own, so two steps that do the same
 * action are two events for whoever listens. It has no savepoint: a row
 * written under one carries another transaction number, which the checks of a
 * bill and of a counted line refuse. A step that fails ends the whole list.
 */
export async function withConfirmedStepRequest(view, requestId, run) {
    assertUuid(requestId, 'requestId');
    const parent = held.getStore();
    if (!parent?.active ||
        parent.pending ||
        !parent.attempt?.whole ||
        parent.context !== trustedContextForRequestRuntimeView(view))
        throw new Error('A step needs the active transaction of its list');
    const work = async () => {
        const stepView = await issueRecordWriterChildView(view, recordWriterHost, requestId);
        const { client } = parent;
        const child = {
            pool: parent.pool,
            client,
            attempt: parent.attempt,
            active: true,
            context: trustedContextForRequestRuntimeView(stepView),
        };
        const leave = () => client.query("SELECT set_config('north_star.request_id',$1,true)", [
            parent.context.requestId,
        ]);
        try {
            await enterChildRequest(client, parent.context, child.context);
            const result = await held.run(child, () => run(stepView));
            if (child.pending)
                throw new Error('A step outlived its request');
            await leave();
            return result;
        }
        catch (error) {
            // LOST-UNIT-1B: a list may go on when a step says that it has nothing to
            // do. That step wrote nothing, and the next one starts as it would have;
            // after a refused statement neither word is taken, and nothing goes on.
            await child.pending?.catch(() => undefined);
            await client
                .query('RESET ROLE')
                .then(leave)
                .catch(() => undefined);
            throw error;
        }
        finally {
            child.active = false;
            await child.pending;
        }
    };
    const pending = work();
    parent.pending = pending;
    try {
        return await pending;
    }
    finally {
        delete parent.pending;
    }
}
/** Live policy reads use the host connection that already holds the staff
 * session and policy epoch. A different request or pool cannot borrow it. */
export function recordWriterPolicyClient(pool, context) {
    const writer = held.getStore();
    return writer?.active && writer.pool === pool && writer.context === context
        ? writer.client
        : undefined;
}
/** BULK-1: the rights this very record shares among its decisions, if any. */
export function recordWriterRights(pool, context) {
    const writer = held.getStore();
    return writer?.active && writer.pool === pool && writer.context === context
        ? writer.rights
        : undefined;
}
/** The attempt a confirmed step runs in, when it is one of several in one
 * transaction: its approval is then bound to that transaction alone. */
export function recordWriterAttempt(pool, context) {
    const writer = held.getStore();
    return writer?.active && writer.pool === pool && writer.context === context
        ? writer.attempt
        : undefined;
}
/** MADE-UNIT-1: whether this request already writes inside one press: a list,
 * or a step and the record that goes with it. */
export const insidePress = (pool, context) => recordWriterPolicyClient(pool, context) !== undefined;
/** A posting that is one part of such a press: on the press's connection and
 * without a savepoint, because the checks of a posting compare a row's writer
 * with the transaction itself. If it fails, the press fails with it. */
export function withPressWrite(pool, context, run) {
    const writer = held.getStore();
    if (!writer)
        throw new Error('A part of a press needs its transaction');
    return join(writer, pool, context, run, true);
}
/**
 * LOST-UNIT-1B: the lines a confirmed action itself writes or takes back, while
 * its list runs. The stage guard on their record is for a person's edits; the
 * action was checked against the record's stage as a whole.
 */
const actionLines = new WeakMap();
export function letActionWriteLine(ownerEntity, recordId) {
    const attempt = held.getStore()?.attempt;
    if (!attempt?.whole)
        throw new Error('Only a confirmed list writes a line');
    const lines = actionLines.get(attempt) ?? new Map();
    actionLines.set(attempt, lines.set(recordId, ownerEntity));
}
/** Every such line of the list that runs now: each press gives it a new ID. */
export function actionLineIds() {
    const attempt = held.getStore()?.attempt;
    return attempt ? [...(actionLines.get(attempt)?.keys() ?? [])] : [];
}
/** BILL-FIRST-1: each record and line that a step of the list made, by the name
 * it has at every press: a later step makes the next record of it. */
const madeRecords = new WeakMap();
export function nameMadeInList(recordId, name) {
    const attempt = held.getStore()?.attempt;
    if (!attempt?.whole)
        return;
    const made = madeRecords.get(attempt) ?? new Map();
    if (!made.has(recordId))
        madeRecords.set(attempt, made.set(recordId, name));
}
export const madeInList = () => {
    const attempt = held.getStore()?.attempt;
    return (attempt && madeRecords.get(attempt)) ?? new Map();
};
/** LOST-UNIT-2: the lot or serial number of the one such a line is about. No
 * person chooses it: the step that takes the line from stock takes this one. */
const actionNumbers = new WeakMap();
export function letActionTakeNumber(recordId, number) {
    const attempt = held.getStore()?.attempt;
    if (!attempt?.whole)
        throw new Error('Only a confirmed list takes a number');
    const numbers = actionNumbers.get(attempt) ?? new Map();
    actionNumbers.set(attempt, numbers.set(recordId, number));
}
export function actionLineNumber(recordId) {
    const attempt = held.getStore()?.attempt;
    return attempt && actionNumbers.get(attempt)?.get(recordId);
}
const chargedByList = new WeakMap();
export function noteListCharges(recordId, lines) {
    const attempt = held.getStore()?.attempt;
    if (!attempt?.whole)
        return;
    const noted = chargedByList.get(attempt) ?? new Map();
    chargedByList.set(attempt, noted.set(recordId, lines));
}
export function listCharges(recordId) {
    const attempt = held.getStore()?.attempt;
    return (attempt && chargedByList.get(attempt)?.get(recordId)) ?? [];
}
/** STAGE-BILLS-1: whether a confirmed list of steps runs now. */
export const inActionList = () => held.getStore()?.attempt?.whole === true;
/** The record type whose stage does not hold this line back, if any. */
export function actionLineOwner(recordId) {
    const attempt = held.getStore()?.attempt;
    return attempt && actionLines.get(attempt)?.get(recordId);
}
/** STEPS-2: whether what is written now belongs to a rehearsal, which the
 * database never lets commit (0105). */
const rehearsing = () => held.getStore()?.attempt?.mode === 'rehearsal';
/** LINK-SET-LATER S3: a look at a change of a link is only ever that. */
export const rehearsingRecordWrite = rehearsing;
/**
 * STEPS-2: a move whose list posts is approved with its figures, so they are
 * worked out before there is an approval: in a rehearsal, and nowhere else.
 * Every confirmation needs the approval, in both places that ask for it.
 */
export const rehearsedForApproval = (definition) => rehearsing() &&
    postsWhatItMakes(definition.effect.linkedSteps);
export function withRecordWrite(pool, context, run, 
/** Of a transaction of its own; one it joins has its own already. */
isolation) {
    const writer = held.getStore();
    return writer
        ? join(writer, pool, context, run)
        : withTrustedRequestTransaction(pool, context, run, isolation);
}
export function withIdempotentRecordWrite(pool, context, run) {
    const writer = held.getStore();
    // Only the owner may retry a whole job after serialization failure.
    return writer
        ? join(writer, pool, context, run)
        : withIdempotentTransaction(pool, context, run);
}
export function withRecordRead(pool, context, run, role) {
    const writer = held.getStore();
    // LOST-UNIT-1B: a child of the writer that lent its connection reads on it.
    if (writer?.pending && readsOnLent(pool, context, writer.client))
        return withTrustedRequestCheck(pool, context, (client) => run(client, null));
    return writer
        ? join(writer, pool, context, (client) => run(client, null))
        : withTrustedRequestRead(pool, context, run, role);
}
/** Whether a write is under way here: every read then joins its transaction,
 * which is no snapshot. */
export const insideRecordWrite = () => held.getStore()?.active === true;
/** Each (job revision, row, step) is stable across retries in one mode. A
 * rehearsal key and a committed key never share the same UUID namespace. */
export function recordWriterRequestKey(mode, jobId, revision, row, step) {
    assertUuid(jobId, 'jobId');
    if (![revision, row, step].every((part) => Number.isSafeInteger(part) && part > 0))
        throw new RangeError('A record writer revision, row and step must be positive integers');
    const bytes = createHash('sha256')
        .update(JSON.stringify([
        'northstar.record-writer.request/v1',
        mode,
        jobId.toLowerCase(),
        revision,
        row,
        step,
    ]))
        .digest();
    bytes[6] = (bytes[6] & 15) | 0x80;
    bytes[8] = (bytes[8] & 63) | 0x80;
    const hex = bytes.toString('hex', 0, 16);
    return [
        hex.slice(0, 8),
        hex.slice(8, 12),
        hex.slice(12, 16),
        hex.slice(16, 20),
        hex.slice(20),
    ].join('-');
}
async function checkDeferredWriterConstraints(client, mode) {
    if (mode === 'commit') {
        await client.query('SET CONSTRAINTS ALL IMMEDIATE');
        return;
    }
    // The rehearsal fence must stay deferred until rollback. Check all other
    // constraints using the role that can resolve their schema-qualified names.
    const { rows } = await client.query(`SELECT n.nspname = 'north_star_module' AS module,
            string_agg(DISTINCT format('%I.%I', n.nspname, c.conname), ', ') AS names
       FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_namespace n ON n.oid = c.connamespace
      WHERE c.condeferrable AND NOT pg_catalog.pg_is_other_temp_schema(n.oid)
        AND NOT (n.nspname = 'platform' AND c.conname = 'record_writer_rehearsal_fence')
      GROUP BY n.nspname = 'north_star_module'
      ORDER BY module`);
    for (const { module, names } of rows) {
        const check = () => client.query('SET CONSTRAINTS ' + names + ' IMMEDIATE');
        if (module)
            await withModuleRuntimeRole(client, check);
        else
            await check();
    }
}
export function rehearseRecordWrites(pool, context, attemptId, work, limits) {
    return runRecordWriterAttempt('rehearsal', pool, context, attemptId, work, undefined, limits);
}
export function commitRecordWrites(pool, context, attemptId, work, limits) {
    return runRecordWriterAttempt('commit', pool, context, attemptId, work, undefined, limits);
}
/** IMPORT-FILE-1: a file of a hundred rows takes some four seconds here, so a
 * busy server gets more time for it than an import job has (five seconds), and
 * half of what a confirmed list may take. One statement waits no longer. */
export const FILE_IMPORT_ATTEMPT_LIMITS = {
    statementMs: 1_000,
    totalMs: 15_000,
};
/** CREDIT-PART-1: one person's confirmed steps take row locks other people
 * may hold for a moment, so they wait longer than an import's rows do. */
const CONFIRMED_STEPS_LIMITS = {
    statementMs: 10_000,
    lockMs: 9_500,
    totalMs: 30_000,
};
/** STEPS-1: a review only reads for the person, so it gives way sooner: it
 * neither waits nor holds the list's locks for as long as a confirmation. */
const REVIEWED_STEPS_LIMITS = {
    statementMs: 5_000,
    lockMs: 4_500,
    totalMs: 15_000,
};
/** STEPS-1 (c): the same run for a review: whole, and undone at its end. */
export function rehearseConfirmedSteps(pool, context, attemptId, work, 
/** LOST-SAYS-1: the one more try of a review that ran out of time. */
patient = false) {
    assertUuid(attemptId, 'attemptId');
    if (insideWhole(pool, context))
        return work();
    return runRecordWriterAttempt('rehearsal', pool, context, attemptId, () => work(), patient ? CONFIRMED_STEPS_LIMITS : REVIEWED_STEPS_LIMITS);
}
/**
 * RECORD-FOLLOWS-1: a list, or a step that opens a record, may itself be the
 * press whose followers are done with it: it is then a part of that commit.
 */
function insideWhole(pool, context) {
    return recordWriterAttempt(pool, context)?.whole === true;
}
/** LINES-AT-ONCE-1: a record with up to 500 lines, each through its own create
 * (measured in that record). One statement waits no longer than in any list. */
export const GIVEN_RECORD_LIMITS = {
    statementMs: 10_000,
    lockMs: 9_500,
    totalMs: 60_000,
};
/** Whole, as a confirmed list is; the look at it is undone at its end. */
const givenRecord = (mode) => (pool, context, attemptId, work) => {
    assertUuid(attemptId, 'attemptId');
    return runRecordWriterAttempt(mode, pool, context, attemptId, () => work(), GIVEN_RECORD_LIMITS);
};
export const rehearseGivenRecord = givenRecord('rehearsal');
export const commitGivenRecord = givenRecord('commit');
/** Several confirmed operations of one person, all or none. */
export function commitConfirmedSteps(pool, context, attemptId, work) {
    assertUuid(attemptId, 'attemptId');
    if (insideWhole(pool, context))
        return work();
    return runRecordWriterAttempt('commit', pool, context, attemptId, () => work(), CONFIRMED_STEPS_LIMITS);
}
