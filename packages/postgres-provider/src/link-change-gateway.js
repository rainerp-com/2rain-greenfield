import { followersOfLink } from '../../canonical-model/src/link-later.js';
import { startingValues, suggestedStarts, } from '../../canonical-model/src/starting-value-schema.js';
import { RecordFollowsRefusal, RecordFollowsReview, } from '../../runtime/src/record-follows.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { roleReadsOfView } from '../../runtime/src/role-reads.js';
import { evaluateRegisteredOperationPrecondition, parsePinnedOperationCatalog, SEMANTIC_OPERATION_REQUEST_VERSION, } from '../../runtime/src/semantic-operation-gateway.js';
import { MAXIMUM_RELATION_TARGETS, registeredSemanticQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, } from '../../runtime/src/semantic-query-gateway.js';
import { agreedLinkChange, runLinkChange, sealLinkChange, } from './link-change.js';
import { auditFieldId, LINK_SET_REFUSALS, ModuleRuntimeInterpreterError, } from './module-runtime-interpreter.js';
import { proposedChangesRead } from './record-changes-read.js';
import { commitConfirmedSteps, rehearseConfirmedSteps, withConfirmedStepRequest, } from './record-writer-transaction.js';
import { withoutReadSnapshot } from './request-context.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
/** Codes of the writer whose own sentence a person can act on. */
const SAID = new Set(Object.values(LINK_SET_REFUSALS).map(({ code }) => code));
/** The first of a kind in what an error was wrapped in. */
const within = (error, kind) => {
    for (let e = error, depth = 0; e && depth < 5; depth++) {
        if (e instanceof kind)
            return e;
        e = e.cause;
    }
    return null;
};
/** The write did something else than was read; all of it is undone. */
class LinkChangeMoved extends Error {
}
/** Of the records that follow nothing was read yet. */
const UNREAD = 'unread';
/** What a read may be asked of at once. */
const LINKS_AT_ONCE = MAXIMUM_RELATION_TARGETS;
const words = (error) => error.message.replace(`${error.code}: `, '');
/** The link itself and what is suggested with it. */
const MOST_LINKS = 32;
/** A link that names what this person may not open, before and after, would
 * only tell that the two are not the same. */
const withoutUnopenable = (told) => {
    const unopenable = (side) => side?.text === UNOPENABLE_RECORD;
    return {
        ...told,
        changes: told.changes.filter(({ what }) => what.kind !== 'value' ||
            !(unopenable(what.from) || unopenable(what.to)) ||
            ![what.from, what.to].every((side) => side === null || unopenable(side))),
    };
};
export function createLinkChangeGateway(options) {
    const { operationGateway, mediation, queryGateway } = options;
    const tell = proposedChangesRead(options);
    const actions = (view, entityId) => parsePinnedOperationCatalog(view.projections.operation.payload).filter((op) => op.lifecycle === 'active' &&
        op.effect.kind === 'setRelationEffect' &&
        op.effect.later === true &&
        op.effect.entity.targetId === entityId);
    const label = async (view, entityId, recordId, company) => ({
        recordId,
        label: (await readRecordLabels(queryGateway, view, entityId, [recordId], company ?? '', true)).get(recordId),
    });
    const mayPress = async (view, operationId, company) => (await operationGateway.previewTaskEligibility(view, [operationId], company)) === 'eligible';
    /** The stages of the record type's edit, and the owner's own beside them. */
    const open = (view, action, record) => [
        action,
        ...parsePinnedOperationCatalog(view.projections.operation.payload).filter((op) => op.lifecycle === 'active' &&
            op.effect.kind === 'updateRecordEffect' &&
            op.effect.entity.targetId === record.entityId),
    ].every(({ precondition }) => evaluateRegisteredOperationPrecondition(precondition, record.values, {
        absentUnknown: true,
    }).outcome !== 'refused');
    /** A live record as this person reads it, with what some of its links name. */
    const readOwn = async (view, { readBackQueryId }, ask, links) => {
        const read = registeredSemanticQueryFromPinnedView(view, readBackQueryId);
        const scope = read?.legalEntityScope;
        if (!read || !UUID.test(ask.recordId) || (scope && ask.company === null))
            return null;
        const record = (await queryGateway
            .invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: read.queryId,
            arguments: {
                recordId: ask.recordId,
                relationTargets: links.map(({ effect }) => effect.relationId),
                ...(scope && {
                    [scope.operand.parameterId]: scope.cardinality === 'exactlyOne'
                        ? ask.company
                        : [ask.company],
                }),
            },
        })
            .catch((error) => {
            if (uncertainFailure(error))
                throw error;
            return null;
        }))?.records.find(({ recordId }) => recordId === ask.recordId);
        return record && !record.archived ? record : null;
    };
    /** The record as this person reads it, and the link as it stands. */
    const look = async (view, ask) => {
        const refused = (reason) => ({
            answer: { kind: 'refused', reason },
        });
        const action = actions(view, ask.entityId).find(({ effect }) => effect.relationId === ask.relationId);
        const read = action &&
            registeredSemanticQueryFromPinnedView(view, action.readBackQueryId);
        if (!action ||
            !read ||
            !UUID.test(ask.recordId) ||
            (ask.company !== null && !UUID.test(ask.company)) ||
            (typeof ask.to === 'string' && !UUID.test(ask.to)))
            return refused('unavailable');
        const scope = read.legalEntityScope;
        if (scope && ask.company === null)
            return refused('notFound');
        const naming = async (relationIds) => (await queryGateway
            .invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: read.queryId,
            arguments: {
                recordId: ask.recordId,
                relationTargets: relationIds,
                ...(scope && {
                    [scope.operand.parameterId]: scope.cardinality === 'exactlyOne'
                        ? ask.company
                        : [ask.company],
                }),
            },
        })
            .catch(() => null))?.records.find((r) => r.recordId === ask.recordId);
        const record = await naming([ask.relationId]);
        if (!record || record.archived)
            return refused('notFound');
        if (!(await mayPress(view, action.operationId, ask.company)))
            return refused('notAllowed');
        const storage = await options.storage(view.release.releaseId);
        const relation = storage?.relations.find((r) => r.relationId === ask.relationId);
        if (!relation)
            return refused('unavailable');
        const now = record.relationLabels?.[ask.relationId]?.recordId ?? null;
        const about = {
            record: {
                entityId: ask.entityId,
                ...(await label(view, ask.entityId, ask.recordId, ask.company)),
            },
            relationId: ask.relationId,
            targetEntityId: relation.targetEntityId,
            required: !relation.relationColumn.nullable,
            from: now === null
                ? null
                : await label(view, relation.targetEntityId, now, ask.company),
        };
        if (!open(view, action, record))
            return {
                answer: { kind: 'refused', reason: 'stage', about },
            };
        return { action, record, about, now, naming, storage: storage };
    };
    const asRefusal = async (view, ask, about, to, change, error) => {
        const base = { kind: 'refused', about, to };
        if (within(error, LinkChangeMoved) || within(error, RecordFollowsReview))
            return { ...base, reason: 'moved' };
        const follower = within(error, RecordFollowsRefusal);
        if (follower)
            return { ...base, reason: 'said', sentence: follower.sentence };
        const refusal = within(error, ModuleRuntimeInterpreterError);
        if (!refusal)
            throw error;
        const { code } = refusal;
        if (code === LINK_SET_REFUSALS.rests.code) {
            const rests = [];
            for (const one of change.rests ?? []) {
                const named = one.entityId && one.recordId
                    ? await label(view, one.entityId, one.recordId, ask.company)
                    : null;
                rests.push({
                    how: one.how,
                    ...(one.entityId && { entityId: one.entityId }),
                    record: named && named.label !== UNOPENABLE_RECORD ? named : null,
                });
            }
            return { ...base, reason: 'rests', rests };
        }
        if (code === 'MODULE_REVISION_CONFLICT')
            return { ...base, reason: 'moved' };
        if (code === LINK_SET_REFUSALS.unchanged.code)
            return { ...base, reason: 'already' };
        // The other rules of the design say in their own words what stands in the
        // way; a code nobody wrote a sentence for is no answer to a person.
        if (SAID.has(code) || refusal.message.includes(' '))
            return { ...base, reason: 'said', sentence: words(refusal) };
        throw error;
    };
    const pressOf = (action, recordId, target, look) => ({
        action,
        change: { operationId: action.operationId, recordId, target, look },
    });
    /** Every link of the press, in one transaction that ends as `through` says. */
    const press = (view, ask, presses, through, request, after) => withoutReadSnapshot(() => through(options.pool, trustedContextForRequestRuntimeView(view), request.key, async () => {
        let { revision } = request;
        for (const [at, { action, change }] of presses.entries()) {
            const input = {
                recordId: change.recordId,
                expectedRevision: revision,
                target: change.target,
            };
            const run = (own, token, key) => runLinkChange(change, () => operationGateway.invoke(own, {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: action.operationId,
                input,
                confirmationGrant: token ??
                    mediation.issueOrdinaryGrant(own, action.operationId, input),
                idempotencyKey: key,
            }, mediation.issueInvocation(own, 'UI', ask.company ?? undefined, undefined, request.follows[at] || undefined)));
            // The first is the person's own press; what goes with it is a
            // request of its own in the same commit.
            const done = at === 0
                ? await run(view, request.token, request.key)
                : await withConfirmedStepRequest(view, crypto.randomUUID(), (child) => run(child, null, crypto.randomUUID()));
            if (!change.done || !done.readBack)
                throw new Error('a change of a link did not say what it did');
            revision = done.readBack.revision;
            presses[at].through = true;
        }
        after();
    }));
    /** Links that are only suggested from the one that changes: whom the new
     * one names, as this person may read it. */
    const suggestedWith = async (view, ask, seen) => {
        const create = parsePinnedOperationCatalog(view.projections.operation.payload).find((op) => op.lifecycle === 'active' &&
            op.effect.kind === 'createRecordEffect' &&
            op.effect.entity.targetId === ask.entityId);
        const rules = suggestedStarts(create?.inputContract).filter(
        // The first place that has a value counts: only where this link is it.
        ({ places }) => places?.[0]?.relationId === ask.relationId);
        if (!create || !rules.length || !ask.to)
            return [];
        const found = await operationGateway.suggestLinks(view, create.operationId, { [ask.relationId]: ask.to }, ask.company);
        const out = [];
        for (const rule of rules) {
            const one = found.find(({ relationId }) => relationId === rule.fieldId);
            if (!one)
                continue;
            const from = (await seen.naming([one.relationId]))?.relationLabels?.[one.relationId]
                ?.recordId ?? null;
            if (from !== one.recordId)
                out.push({ relationId: one.relationId, from, to: one.recordId });
        }
        return out;
    };
    const preview = async (view, ask) => {
        const seen = await look(view, ask);
        if ('answer' in seen)
            return seen.answer;
        const { action, record, about, now, storage } = seen;
        if (ask.to === undefined)
            return { kind: 'choose', about };
        const target = ask.to;
        if (target === now)
            return { kind: 'refused', reason: 'already', about };
        const to = target === null
            ? null
            : await label(view, about.targetEntityId, target, ask.company);
        const offers = await suggestedWith(view, ask, seen);
        const own = actions(view, ask.entityId);
        const closed = new Set();
        for (const { relationId } of offers) {
            const by = own.find(({ effect }) => effect.relationId === relationId);
            if (!by || !(await mayPress(view, by.operationId, ask.company)))
                closed.add(relationId);
        }
        let presses = [];
        const followers = [];
        /** By press: what is said to have been read of the records that follow. */
        const asks = [];
        // Once more for each thing that is only found by trying: a suggested link
        // that may not change here, and records that follow.
        for (let tries = 0;; tries++) {
            presses = [
                pressOf(action, ask.recordId, target, true),
                ...offers.flatMap((one) => {
                    const by = own.find(({ effect }) => effect.relationId === one.relationId);
                    return by && !ask.leave && !closed.has(one.relationId)
                        ? [pressOf(by, ask.recordId, one.to, true)]
                        : [];
                }),
            ];
            try {
                await press(view, ask, presses, rehearseConfirmedSteps, {
                    revision: record.revision,
                    token: null,
                    key: crypto.randomUUID(),
                    follows: asks,
                }, () => undefined);
                break;
            }
            catch (error) {
                const at = presses.findIndex((one) => !one.through);
                const following = within(error, RecordFollowsReview);
                if (at >= 0 && following && tries < 8) {
                    followers[at] = following;
                    asks[at] = following.digest;
                    continue;
                }
                // Followers do nothing in a commit whose page did not show them: this
                // one will, so they are asked what they would do.
                if (at >= 0 && !asks[at] && within(error, RecordFollowsRefusal)) {
                    asks[at] = UNREAD;
                    continue;
                }
                const refused = presses[at];
                if (at > 0 && within(error, ModuleRuntimeInterpreterError)) {
                    closed.add(refused.action.effect.relationId);
                    continue;
                }
                return asRefusal(view, ask, about, to, presses[0].change, error);
            }
        }
        // The value a rule looked up is kept beside its field for the next time;
        // it says nothing to a person that the field itself does not.
        const catalog = parsePinnedOperationCatalog(view.projections.operation.payload);
        const beside = new Set(catalog.flatMap((op) => 'inputContract' in op
            ? startingValues(op.inputContract?.resolvedValues).flatMap(({ referenceValueFieldId: kept }) => kept === undefined ? [] : [auditFieldId(kept)])
            : []));
        const changed = presses.flatMap(({ change }) => change.done.changes);
        const types = new Set([
            ask.entityId,
            ...storage.relations.flatMap((one) => one.ownership === 'parentScopedChild' &&
                one.targetEntityId === ask.entityId
                ? [one.sourceEntityId]
                : []),
        ]);
        const told = await tell(view, ask.company, { entityId: ask.entityId, recordId: ask.recordId }, {
            changes: changed
                .filter((one) => one.recordId === ask.recordId &&
                ![...beside].some((id) => one.fieldId.endsWith(id)))
                .map(({ fieldId, oldState, newState }) => ({
                fieldId,
                oldState: oldState,
                newState: newState,
            })),
            follows: new Set(presses.flatMap(({ action: { effect } }) => [
                ...followersOfLink(catalog, effect.relationId, types),
            ])),
        });
        const changes = told === 'withheld' ? null : withoutUnopenable(told);
        const takes = new Map(presses.map(({ action: { effect }, change }) => [
            effect.relationId,
            change.target,
        ]));
        const suggested = [];
        for (const one of offers) {
            const type = storage.relations.find(({ relationId }) => relationId === one.relationId).targetEntityId;
            suggested.push({
                relationId: one.relationId,
                from: one.from ? await label(view, type, one.from, ask.company) : null,
                to: await label(view, type, one.to, ask.company),
                taken: takes.has(one.relationId),
                ...(closed.has(one.relationId) && { closed: true }),
            });
        }
        const first = presses[0].change.done;
        const sum = (of) => presses.reduce((all, { change }) => all + of(change.done), 0);
        return {
            kind: 'preview',
            about,
            to,
            changes: changes && { ...changes, leftOut: false },
            more: told === 'withheld' || told.unseen === true,
            waits: first.waits,
            agreed: first.agreed,
            stops: sum((done) => done.stops),
            papers: first.papers,
            suggested,
            stays: await staysOf(view, ask, seen, [
                ...takes.keys(),
                ...changed.map(({ fieldId }) => fieldId),
            ]),
            opensFor: [...takes.keys()].filter((relationId) => roleReadsOfView(view).some((one) => JSON.stringify(one.own ?? null).includes(`"${relationId}"`))),
            followers: followers.flatMap((one) => one?.sentences ?? []),
            billed: action.effect.asks?.includes('billed') ?? false,
            confirmation: {
                token: mediation.issueOrdinaryGrant(view, action.operationId, {
                    recordId: ask.recordId,
                    expectedRevision: record.revision,
                    target,
                }),
                digest: sealLinkChange(view.principalId, presses.map(({ change }) => change), record.revision),
                revision: record.revision,
                follows: presses.map((_one, at) => followers[at]?.digest ?? ''),
                takes: [...takes.keys()].slice(1),
            },
        };
    };
    /** What the record's other links name, and go on naming. */
    const staysOf = async (view, ask, seen, gone) => {
        const left = seen.storage.relations.filter((one) => one.sourceEntityId === ask.entityId &&
            one.ownership !== 'parentScopedChild' &&
            !gone.includes(one.relationId) &&
            !gone.includes(auditFieldId(one.relationId)));
        const out = [];
        for (let at = 0; at < left.length; at += LINKS_AT_ONCE) {
            const some = left.slice(at, at + LINKS_AT_ONCE);
            const names = (await seen.naming(some.map((one) => one.relationId)))
                ?.relationLabels;
            for (const { relationId, targetEntityId } of some) {
                const id = names?.[relationId]?.recordId;
                if (id)
                    out.push({
                        relationId,
                        now: await label(view, targetEntityId, id, ask.company),
                    });
            }
        }
        return out;
    };
    return Object.freeze({
        preview,
        async confirm(view, ask) {
            const seen = await look(view, ask);
            if ('answer' in seen)
                return seen.answer;
            const { action, about, now } = seen;
            if (ask.to === undefined ||
                !UUID.test(ask.requestKey) ||
                !Number.isSafeInteger(ask.revision) ||
                ask.takes.length > MOST_LINKS)
                return { kind: 'refused', reason: 'unavailable' };
            const to = ask.to === null
                ? null
                : await label(view, about.targetEntityId, ask.to, ask.company);
            // A second press finds it done.
            if (ask.to === now)
                return { kind: 'refused', reason: 'already', about };
            await mediation.resolveConfirmationGrant(view, ask.token);
            const own = actions(view, ask.entityId);
            const presses = [pressOf(action, ask.recordId, ask.to, false)];
            // Those that were read; the seal says whom each of them named.
            if (ask.takes.length)
                for (const one of await suggestedWith(view, ask, seen)) {
                    const by = own.find(({ effect }) => effect.relationId === one.relationId);
                    if (by &&
                        ask.takes.includes(one.relationId) &&
                        (await mayPress(view, by.operationId, ask.company)))
                        presses.push(pressOf(by, ask.recordId, one.to, false));
                }
            try {
                await press(view, ask, presses, commitConfirmedSteps, {
                    revision: ask.revision,
                    token: ask.token,
                    key: ask.requestKey,
                    follows: ask.follows,
                }, 
                // At the very end, before the commit: exactly what was read.
                () => {
                    if (!agreedLinkChange(view.principalId, presses.map(({ change }) => change), ask.revision, ask.digest))
                        throw new LinkChangeMoved();
                });
            }
            catch (error) {
                return asRefusal(view, ask, about, to, presses[0].change, error);
            }
            return { kind: 'changed', about, to };
        },
        async offered(view, ask) {
            const own = actions(view, ask.entityId);
            if (!own.length)
                return [];
            const found = [];
            // One read of the record for all of them, as many names as it takes.
            for (let at = 0; at < own.length; at += LINKS_AT_ONCE) {
                const some = own.slice(at, at + LINKS_AT_ONCE);
                const record = await readOwn(view, some[0], ask, some);
                if (!record)
                    return null;
                for (const action of some)
                    if (open(view, action, record) &&
                        (await mayPress(view, action.operationId, ask.company)))
                        found.push({
                            relationId: action.effect.relationId,
                            now: record.relationLabels?.[action.effect.relationId]?.recordId ??
                                null,
                        });
            }
            return found;
        },
        async may(view, entityId, company, relationId) {
            for (const { operationId, effect } of actions(view, entityId))
                if ((relationId === undefined || effect.relationId === relationId) &&
                    (await mayPress(view, operationId, company)))
                    return true;
            return false;
        },
    });
}
