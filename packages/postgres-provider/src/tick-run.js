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
import { buttonEntry, STEP_CATALOG, } from '../../canonical-model/src/step-catalog.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog, requiresIssueReview, SEMANTIC_OPERATION_REQUEST_VERSION, SemanticOperationPolicyDeniedError, } from '../../runtime/src/semantic-operation-gateway.js';
import { figuresDigest } from '../../runtime/src/step-actions.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import { operationOf, TickFiguresChanged, TickRefusal, TickRowsLeft, TickStopped, } from '../../runtime/src/tick-engine.js';
import { storageOf } from './charge-so-far.js';
import { LineStockStorage } from './line-stock-guard.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { commitConfirmedSteps, rehearseConfirmedSteps, withConfirmedStepRequest, withRecordWrite, } from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';
import { tickedEngineRow } from './tick-engine-rows.js';
import { lockStepKeys, lockStepRecords } from './step-locks.js';
/** How long one press of `each` begins another row. A row that is begun has the
 * time of a press of its own; the first one is always begun. */
const EACH_GOES_ON_FOR = 20_000;
/** Everything a person read of one result, but not what no one can know
 * before: the moment, and the numbers the press gives. */
const digestOf = (request, results, rows, follows) => createHash('sha256')
    .update(JSON.stringify([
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
]))
    .digest('hex');
const sorted = (values) => Object.entries(values).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
const WAITS = 'An earlier row of the same record was not done, so this one waits for it.';
/** The rows whose turn has not come: one before them was not done. */
function turns() {
    const stopped = new Set();
    return {
        stop: ({ turn }) => {
            if (turn !== undefined)
                stopped.add(turn);
        },
        waits: ({ recordId, turn }) => turn !== undefined && stopped.has(turn)
            ? { at: { recordId }, error: new TickRefusal(WAITS) }
            : null,
    };
}
const refusedAt = (error) => {
    return error instanceof TickStopped
        ? { at: error.at, error: error.cause }
        : { at: null, error };
};
export function tickRun(pool, operations, mediation, engines) {
    const rowKey = (key, recordId) => openedRecordKey(key, `row ${recordId}`);
    const definitionOf = (view, operationId) => parsePinnedOperationCatalog(view.projections.operation.payload).find((op) => op.operationId === operationId && op.lifecycle === 'active');
    /** The input the row's own button sends; an issue sends its review's. */
    const inputOf = (action, row, answers) => {
        const asked = Object.fromEntries(action.asks.flatMap(({ fieldId, per }) => {
            const from = per === 'row' ? row.answers : answers.once;
            return Object.hasOwn(from, fieldId) ? [[fieldId, from[fieldId]]] : [];
        }));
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
        };
    };
    const requestOf = (view, operationId, input, idempotencyKey, grant) => ({
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input,
        idempotencyKey,
        confirmationGrant: grant
            ? mediation.issueConfirmationGrant(view, operationId, input)
            : null,
    });
    /** What follows a row once it is done, read apart from the press. */
    const followsOf = async ({ view, company, action, rows, answers, beforeMove, }) => {
        const found = new Map();
        if (STEP_CATALOG[action.kind].posts)
            return found;
        const own = view;
        for (const row of rows) {
            const operationId = operationOf(action, row.entityId);
            const definition = operationId && definitionOf(view, operationId);
            if (!definition)
                continue;
            const told = await operations
                .previewFollows(own, requestOf(own, operationId, inputOf(action, row, answers), randomUUID(), definition.confirmation === 'humanRequired'), mediation.issueInvocation(own, 'UI', company))
                // It cannot be done: the row itself then says why.
                .catch(() => null);
            const first = action.kind === 'move'
                ? await beforeMove(operationId, row).catch((error) => error instanceof Error ? error : new Error(String(error)))
                : undefined;
            if (told || first)
                found.set(row.recordId, {
                    ...(told ?? { sentences: [] }),
                    ...(first && { first }),
                });
        }
        return found;
    };
    const followDigests = (follows) => new Map([...follows].flatMap(([id, { digest }]) => digest === undefined ? [] : [[id, digest]]));
    /** Every entry whose rows are not put together: each through its own door. */
    const rowEngine = (follows) => ({
        async run(run) {
            const { view, company, action, key, rows, answers } = run;
            // All of them in one transaction: every lock first, in the order one press
            // takes them. A row by itself is that press, and takes its own.
            if (rows.length > 1)
                await holdRows(view, company, action, rows);
            else
                await unchanged(view, company, rows, null);
            const results = [];
            for (const row of rows)
                try {
                    const operationId = operationOf(action, row.entityId) ?? action.operationId;
                    const definition = definitionOf(view, operationId);
                    // Nothing is agreed to beside a warning that could not be read.
                    const first = follows.get(row.recordId)?.first;
                    if (first instanceof Error)
                        throw first;
                    if (!definition)
                        throw new SemanticOperationPolicyDeniedError(operationId, view);
                    results.push(await withConfirmedStepRequest(view, openedRecordKey(key, `row ${row.recordId} request`), async (step) => {
                        const own = step;
                        const review = requiresIssueReview(own, operationId)
                            ? (await operations.prepareIssueConfirmation(own, operationId, row.recordId, company ?? '', undefined, undefined, 
                            // The one yes of this press covers it.
                            false)).review
                            : null;
                        const input = review?.input ?? inputOf(action, row, answers);
                        // What the review was made of is what the person read, or it is
                        // read again: nothing held the row between the two.
                        if (review &&
                            review.input
                                .expectedRevision !== row.revision)
                            throw new TickRowsLeft([row.recordId]);
                        const done = await operations.invoke(own, requestOf(own, operationId, input, rowKey(key, row.recordId), definition.confirmation === 'humanRequired'), mediation.issueInvocation(own, 'UI', company, undefined, follows.get(row.recordId)?.digest));
                        if (done.outcome !== 'succeeded')
                            throw new SemanticOperationPolicyDeniedError(operationId, own);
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
                    }));
                }
                catch (error) {
                    if (error instanceof TickRowsLeft)
                        throw error;
                    throw new TickStopped({ recordId: row.recordId }, error);
                }
            return results;
        },
    });
    /** What of these rows is no longer as the person read it: its revision, its
     * company, and that it still stands. `hold`, under the module role, comes
     * first. */
    const unchanged = async (view, company, rows, hold) => {
        const target = await storageOf(pool, view);
        const storage = new LineStockStorage(target);
        const types = [
            ...Map.groupBy(rows, ({ entityId }) => entityId).entries(),
        ].map(([entityId, own]) => [
            target.entities.find((one) => one.entityId === entityId),
            own,
        ]);
        if (types.some(([entity]) => !entity))
            throw new TickRowsLeft(rows.map((row) => row.recordId));
        const now = await withRecordWrite(pool, trustedContextForRequestRuntimeView(view), async (client) => {
            await hold?.(client, target);
            return withModuleRuntimeRole(client, async () => {
                const found = new Map();
                for (const [entity, own] of types) {
                    const { rows: read } = await client.query(`SELECT x.${storage.id(entity)}::text AS id, x.${storage.revision(entity)}::int AS revision
                 FROM ${storage.table(entity)} x
                WHERE x.tenant_id = north_star_internal.trusted_tenant_id()
                  AND x.environment_id = north_star_internal.trusted_environment_id()
                  AND ${entity.legalEntity ? `x.${storage.company(entity)} = $1::uuid` : '$1::uuid IS NOT DISTINCT FROM $1::uuid'}
                  AND x.${storage.archived(entity)} IS NULL
                  AND x.${storage.id(entity)} = ANY($2::uuid[])`, [company, own.map(({ recordId }) => recordId)]);
                    for (const { id, revision } of read)
                        found.set(`${entity.entityId} ${id}`, revision);
                }
                return found;
            });
        });
        const left = rows.filter(({ entityId, recordId, revision }) => now.get(`${entityId} ${recordId}`) !== revision);
        if (left.length)
            throw new TickRowsLeft(left.map((row) => row.recordId));
    };
    /** Every lock of several rows, in the order one press takes them: the keys of
     * what the action gives (a number series), then the rows in the one order of a
     * list (`lockStepRecords`). */
    const holdRows = (view, company, action, rows) => unchanged(view, company, rows, async (client, target) => {
        const scope = {
            tenantId: view.tenantId,
            environmentId: view.environmentId,
        };
        for (const operationId of [
            ...new Set(rows.map((row) => operationOf(action, row.entityId) ?? '')),
        ].sort())
            await lockStepKeys(client, target, view, scope, company ?? '', [], operationId, 
            // An action on ticked rows that makes a record of its own is not done
            // for all of them in one: `each` is its only way.
            () => Promise.reject(new Error('a company is not locked here')));
        await withModuleRuntimeRole(client, () => lockStepRecords(client, target, scope, rows.map(({ entityId, recordId }) => ({ entityId, recordId }))));
    });
    const engineOf = (action) => engines.of(action.kind)?.ticked;
    /** The half of an act that opens a paper and does nothing else. */
    const papersOf = (action) => action.opens && engines.of(action.kind)?.papers;
    /** An act of an engine that takes each row by itself, as its button does. */
    const engineRow = (action) => {
        const engine = engines.of(action.kind);
        const entry = buttonEntry(action.kind);
        return entry?.family === 'engine' &&
            engine &&
            !engine.ticked &&
            !engine.papers
            ? tickedEngineRow(engine, entry)
            : null;
    };
    const operationIds = async (view, action, entityId) => {
        const engine = engineOf(action);
        if (engine)
            return engine.operationIds(view, action, entityId);
        const operationId = operationOf(action, entityId);
        if (STEP_CATALOG[action.kind].family === 'engine')
            return ((engineRow(action) &&
                action.on.find((one) => one.entityId === entityId)?.operationIds) ??
                null);
        // An entry that puts rows together does nothing without its engine.
        return STEP_CATALOG[action.kind].ticked?.by === 'row' &&
            operationId !== undefined &&
            definitionOf(view, operationId)
            ? [operationId]
            : null;
    };
    /** The record types whose rows this person may do it on: exactly the action's
     * own right, in the company of the rows. */
    const mayOn = async (view, company, action) => {
        const allowed = new Set();
        const half = engineOf(action);
        const papers = papersOf(action);
        for (const { entityId } of action.on) {
            if (action.opens) {
                if (await papers?.may({ view, company }, entityId))
                    allowed.add(entityId);
                continue;
            }
            if (half?.may) {
                if (await half.may({ view, company, action }))
                    allowed.add(entityId);
                continue;
            }
            const ids = await operationIds(view, action, entityId);
            // Its engine alone says who may.
            if (ids?.length === 0) {
                if (await engineRow(action).may({ view, company }, { entityId, recordId: null }))
                    allowed.add(entityId);
                continue;
            }
            if (ids !== null &&
                (await operations.previewTaskEligibility(view, ids, company)) === 'eligible')
                allowed.add(entityId);
        }
        return allowed;
    };
    const may = async (view, company, action) => (await mayOn(view, company, action)).size > 0;
    /** Rows this person may do something about. The others are not told of. */
    const own = async ({ view, company, action }, rows) => {
        const allowed = await mayOn(view, company, action);
        const found = new Set();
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
            if (allowed.has(entityId) &&
                (!engine || (await engine.may({ view, company }, row))) &&
                (await operations.mayTouchRecord(view, entityId, recordId)))
                found.add(recordId);
        }
        return found;
    };
    const admitted = async (request) => {
        if (!request.rows.length ||
            request.rows.length > request.action.most ||
            new Set(request.rows.map((row) => row.recordId)).size !==
                request.rows.length)
            return false;
        const touched = await own(request, request.rows);
        return request.rows.every((row) => touched.has(row.recordId));
    };
    /** One press of these rows, inside the transaction of its caller. */
    const pressed = async (request, key, rows, follows, prepared) => {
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
    const rehearsed = async (request, rows, follows) => {
        const key = randomUUID();
        const prepared = await engineOf(request.action)?.prepare?.({
            ...request,
            key,
            rows,
        });
        return rehearseConfirmedSteps(pool, trustedContextForRequestRuntimeView(request.view), randomUUID(), () => pressed(request, key, rows, follows, prepared));
    };
    /** SCAN-1: the papers of these rows, for an act that writes nothing; null for
     * who may not, and for any act that does more. */
    const open = async (request) => {
        const papers = papersOf(request.action);
        return papers && (await admitted(request)) ? papers.open(request) : null;
    };
    const review = async (request) => {
        if (request.action.opens)
            return { status: 'withheld' };
        if (!(await admitted(request)))
            return { status: 'withheld' };
        const { action, rows } = request;
        const engine = engineRow(action);
        // An engine reads by itself, and writes nothing until the yes.
        const lookAt = engine
            ? async (row) => {
                await unchanged(request.view, request.company, [row], null);
                const result = engine.result(row, await engine.read(request, row));
                return [
                    {
                        ...result,
                        digest: digestOf(request, [result], [row], new Map()),
                    },
                ];
            }
            : async (row) => (await rehearsed(request, [row], follows)).results;
        const follows = engine ? new Map() : await followsOf(request);
        if (action.together === 'all')
            try {
                const { results, digest } = await rehearsed(request, rows, follows);
                return { status: 'ready', results, refused: [], left: [], digest };
            }
            catch (error) {
                if (error instanceof TickRowsLeft)
                    return { status: 'left', left: error.recordIds };
                if (error instanceof TickFiguresChanged)
                    return {
                        status: 'refused',
                        at: null,
                        error: new TickRefusal('Something changed while this was worked out. Look again.'),
                    };
                const refused = refusedAt(error);
                const question = await engineOf(action)?.questionOf?.({ ...request, key: randomUUID() }, refused.error);
                return question
                    ? { status: 'question', question }
                    : { status: 'refused', ...refused };
            }
        const results = [];
        const refused = [];
        const left = [];
        const { stop, waits } = turns();
        for (const row of rows) {
            const wait = waits(row);
            if (wait) {
                refused.push(wait);
                continue;
            }
            try {
                results.push(...(await lookAt(row)));
            }
            catch (error) {
                stop(row);
                if (error instanceof TickRowsLeft)
                    left.push(row.recordId);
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
    const standing = async (view, keys) => withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => new Set((await client.query(`SELECT idempotency_key::text AS key
                 FROM platform.semantic_operation_receipts
                WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3)
                  AND idempotency_key = ANY($4::uuid[])`, [
        view.tenantId,
        view.environmentId,
        view.principalId,
        keys,
    ])).rows.map((row) => row.key)));
    /** What this very form of this person did already, asked first of all: also
     * when the button or a right went away since. Of a button that puts rows
     * together, what it made; of any other, which rows it did. */
    const did = async ({ view, company, action, rows, }, key) => {
        const engine = action && engineOf(action);
        if (engine) {
            const made = await engine.before({ view, company, action, rows, key }, (keys) => standing(view, keys));
            return {
                rows: new Set(made ? rows.map(({ recordId }) => recordId) : []),
                made: made ?? [],
            };
        }
        const found = await standing(view, rows.map(({ recordId }) => rowKey(key, recordId)));
        const done = new Set(rows
            .filter(({ recordId }) => found.has(rowKey(key, recordId)))
            .map(({ recordId }) => recordId));
        const byItself = action && engineRow(action);
        if (byItself)
            for (const row of rows)
                if (!done.has(row.recordId) &&
                    (await byItself.did({ view, company }, row, rowKey(key, row.recordId))))
                    done.add(row.recordId);
        return { rows: done, made: [] };
    };
    const press = async (request, key, digest) => {
        const { action, rows, view } = request;
        if (action.opens)
            return { status: 'withheld' };
        const context = trustedContextForRequestRuntimeView(view);
        const commit = async (attempt, own, follows, read) => {
            const prepared = await engineOf(action)?.prepare?.({
                ...request,
                key,
                rows: own,
            });
            return commitConfirmedSteps(pool, context, attempt, async () => {
                const done = await pressed(request, key, own, follows, prepared);
                // `each` has one result for its one row.
                const now = action.together === 'all' ? done.digest : done.results[0]?.digest;
                if (now !== read)
                    throw new TickFiguresChanged();
                return done.results;
            });
        };
        if (action.together === 'all') {
            const before = async () => {
                const { rows: done, made } = await did(request, key);
                return done.size ? { status: 'before', made } : null;
            };
            try {
                const earlier = await before();
                if (earlier)
                    return earlier;
                if (!(await admitted(request)))
                    return { status: 'withheld' };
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
                }
                catch (error) {
                    // The same form sent twice at one moment: the first one stands.
                    const first = await before();
                    if (first)
                        return first;
                    if (error instanceof TickRowsLeft)
                        return { status: 'left', left: error.recordIds };
                    if (error instanceof TickFiguresChanged)
                        return { status: 'changed' };
                    const refused = refusedAt(error);
                    if (uncertainFailure(refused.error))
                        return { status: 'unknown' };
                    return { status: 'refused', ...refused };
                }
            }
            catch (error) {
                // Not even whether it was done can be asked now.
                if (uncertainFailure(error))
                    return { status: 'unknown' };
                throw error;
            }
        }
        const done = [];
        const refused = [];
        const left = [];
        const changed = [];
        const before = [];
        const unknown = [];
        const waiting = [];
        const began = performance.now();
        let begun = false;
        const byItself = engineRow(action);
        const stands = async (row) => (await did({ ...request, rows: [row] }, key)).rows.size > 0;
        /** One row of an engine: read again, compared, and then done by it. */
        const engineRun = async (row) => {
            await unchanged(view, request.company, [row], null);
            const again = await byItself.read(request, row);
            const read = digestOf(request, [byItself.result(row, again)], [row], new Map());
            if (read !== row.digest)
                throw new TickFiguresChanged();
            return byItself.run(row, again, rowKey(key, row.recordId));
        };
        const open = [];
        for (const row of rows)
            try {
                if (await stands(row))
                    before.push(row.recordId);
                else
                    open.push(row);
            }
            catch (error) {
                if (!uncertainFailure(error))
                    throw error;
                unknown.push(row.recordId);
            }
        if (open.length && !(await admitted({ ...request, rows: open }))) {
            if (!before.length && !unknown.length)
                return { status: 'withheld' };
            for (const { entityId, recordId } of open.splice(0))
                refused.push({
                    at: { recordId },
                    error: new SemanticOperationPolicyDeniedError(operationOf(action, entityId) ?? action.operationId, view),
                });
        }
        const { stop, waits } = turns();
        for (const row of rows) {
            const { recordId } = row;
            if (unknown.includes(recordId))
                stop(row);
            if (!open.includes(row))
                continue;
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
                done.push(...(await commit(rowKey(key, recordId), [row], follows, row.digest)));
            }
            catch (error) {
                // What a later press finds changed may be the work of the same form.
                const now = await stands(row).catch((fault) => {
                    if (!uncertainFailure(fault))
                        throw fault;
                    return null;
                });
                if (now) {
                    before.push(recordId);
                    continue;
                }
                stop(row);
                const { error: why } = refusedAt(error);
                if (now === null || uncertainFailure(why))
                    unknown.push(recordId);
                else if (error instanceof TickRowsLeft)
                    left.push(recordId);
                else if (error instanceof TickFiguresChanged)
                    changed.push(recordId);
                else
                    refused.push({ at: { recordId }, error: why });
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
        called: async ({ view, company, action, }, row) => {
            const papers = papersOf(action);
            if (papers)
                return papers.called?.({ view, company }, row) ?? null;
            return (engines.of(action.kind)?.called?.(view, {
                ...row,
                company,
                rowId: null,
            }) ?? null);
        },
        /** The record type a link names, for a row that is known by it. */
        linkTarget: async (view, relationId) => (await storageOf(pool, view)).relations.find((relation) => relation.relationId === relationId)?.targetEntityId ?? null,
        questions: (action) => engineOf(action)?.questions?.(action) ?? [],
        /** What each row starts with, where an engine asks; or why it cannot be. */
        starts: async (view, company, action, rows) => {
            const found = new Map();
            if (!action.asks.some(({ own }) => own))
                return found;
            const engine = engineRow(action);
            const touched = await own({ view, company, action }, rows);
            const half = engineOf(action);
            if (half?.starts) {
                const given = await half.starts({ view, company, action }, rows.filter(({ recordId }) => touched.has(recordId)));
                for (const [recordId, start] of given)
                    found.set(recordId, start instanceof TickRefusal
                        ? { at: { recordId }, error: start }
                        : start);
            }
            if (!engine)
                return found;
            for (const row of rows)
                if (touched.has(row.recordId))
                    found.set(row.recordId, await engine
                        .start({ view, company }, row)
                        .catch((error) => {
                        if (!(error instanceof TickRefusal))
                            throw error;
                        return { at: { recordId: row.recordId }, error };
                    }));
            return found;
        },
        open,
        review,
        did,
        press,
    };
}
/** The sentences of an engine about what it did, as anybody may read them. */
function notesOf(result) {
    const { notes, noteReads } = (result ?? {});
    return Array.isArray(notes)
        ? notes.map((note, at) => String(noteReads?.[at]?.plain ?? note))
        : [];
}
