/**
 * CODE-FLOW-1: how a person answers what a workflow proposes. A proposal is a
 * PREPARED PRESS: what they read is the act's own run, undone at its end
 * (`rehearseConfirmedSteps`), and the yes is that very run again, committed. The
 * act goes through the ordinary door with the person's own rights; the robot
 * has no part in it, and nothing here gives a right.
 *
 * A yes, in this order:
 * 1. the act's right, the record's own read, and everything the run had read
 *    before it proposed (`rests`): else the row is not told of, or not answered;
 * 2. one transaction, which first takes the run and the proposal
 *    (`workflow_take_proposal`) and says how it stands if it was answered;
 * 3. the act, under the proposal's one request key, and everything read worked
 *    out again and compared with what was shown;
 * 4. the act's own receipt marks it done in the database (0394). Nothing here
 *    can say so.
 *
 * It knows no act, no engine and no record type by name.
 */
import { randomUUID } from 'node:crypto';
import { canonicalizeAndHash } from '@north-star/canonical-model';
import { flowSame, } from '../../canonical-model/src/workflow-flow.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { cancelledStagesOf, stageFieldOf, } from '../../runtime/src/bill-stages.js';
import { parsePinnedOperationCatalog, SEMANTIC_OPERATION_REQUEST_VERSION, SemanticOperationPolicyDeniedError, } from '../../runtime/src/semantic-operation-gateway.js';
import { registeredSemanticQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, } from '../../runtime/src/semantic-query-gateway.js';
import { storageOf } from './charge-so-far.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { commitConfirmedSteps, rehearseConfirmedSteps, withRecordWrite, } from './record-writer-transaction.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { readStepDraft } from './step-draft.js';
import { createAsked, isAsked, mayBeTold, workflowStepReadState, } from './workflow-asked.js';
/** The steps that say more than what kind they are: words, a reason, a time. */
const SAYS_MORE = new Set([
    'propose',
    'requestApproval',
    'waitFor',
    'sleep',
]);
/** The press found the proposal otherwise than open and unchanged. */
class Standing extends Error {
    answer;
    constructor(answer) {
        super(`workflow proposal ${answer}`);
        this.answer = answer;
    }
}
class FiguresChanged extends Error {
}
/** The act wrote something that whoever presses may not read. */
class Unseen extends Error {
}
/** The most rows one look goes over; more is told as more, never as all. */
export const FLOW_ROWS = 500;
const definitionOf = (view, act) => parsePinnedOperationCatalog(view.projections.operation.payload).find((one) => one.operationId === act && one.lifecycle === 'active');
/** What one person may read of a workflow's records, and with it what
 * `mayBeTold` asks. */
function flowReads({ queries, readStep, mayReadEngine, mayReadThen, }) {
    const recordQuery = (view, recordTypeId, queryType = 'get') => {
        const { queries: listed } = view.projections.query.payload;
        const found = listed.find((one) => one.queryType === queryType &&
            one.lifecycle === 'active' &&
            !one.readModel &&
            one.sourceEntityId === recordTypeId);
        return found && registeredSemanticQueryFromPinnedView(view, found.queryId);
    };
    /** One record as this person reads it; null: not there for them. */
    const recordFor = async (view, { recordTypeId, recordId }, company) => {
        const query = recordQuery(view, recordTypeId);
        if (!query)
            return null;
        const scope = query.legalEntityScope;
        const result = await queries
            .invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: query.queryId,
            arguments: {
                recordId,
                ...(scope && {
                    [scope.operand.parameterId]: scope.cardinality === 'exactlyOne' ? company : [company],
                }),
            },
        })
            .catch(() => null);
        return result?.outcome === 'exact' ? (result.records[0] ?? null) : null;
    };
    /** Whether they may ask it, and no field and no total of it is kept back. */
    const nothingKept = async (view, queryId, company) => {
        // Asked as the read itself is: a type that all companies share is asked
        // without one, so a role held in one company alone does not open it.
        const scoped = registeredSemanticQueryFromPinnedView(view, queryId);
        return ((await queries.previewEligibility(view, queryId, scoped?.legalEntityScope ? company : null)) === 'eligible' &&
            (await queries.previewWithheldFields(view, queryId, [company]))
                .size === 0 &&
            (await queries.previewWithheldTotals(view, queryId, [company]))
                .size === 0);
    };
    const ownOnly = (view, id, company) => queries.previewOwnRecordsOnly(view, id, [company]);
    /** All that a run had read by one of its reads. Whoever is kept to their own
     * records is not told: the run had read other people's too. Of a run of an
     * older release both are asked: what the read rested on then, and what it
     * rests on now, if it is still there. */
    const readShown = async (view, id, company, release) => {
        const now = (await mayReadEngine(view, id, company)) ??
            (registeredSemanticQueryFromPinnedView(view, id)
                ? !(await ownOnly(view, id, company)) &&
                    (await nothingKept(view, id, company))
                : null);
        if (now === false)
            return false;
        return release === view.release.releaseId
            ? now === true
            : mayReadThen(view, id, company, release);
    };
    /** All that a record holds that an act made, and its lines: by its type, and
     * as this very record comes back to them. Its lines are theirs as it is. */
    const madeShown = async (view, row, lineTypes) => {
        const company = row.company_id;
        const record = recordQuery(view, row.record_type);
        if (!record || !(await nothingKept(view, record.queryId, company)))
            return false;
        const found = await recordFor(view, { recordTypeId: row.record_type, recordId: row.record_id }, company);
        if (!found || found.withheldFieldIds?.length)
            return false;
        const cut = await ownOnly(view, record.queryId, company);
        for (const lineType of lineTypes) {
            const lines = recordQuery(view, lineType) ?? recordQuery(view, lineType, 'list');
            if (!lines ||
                !(await nothingKept(view, lines.queryId, company)) ||
                (!cut && (await ownOnly(view, lines.queryId, company))))
                return false;
        }
        return true;
    };
    /** `known`: what this one look has asked already, of this one person;
     * without it everything is asked anew. */
    const hostOf = (known) => {
        const once = (key, ask) => {
            if (!known)
                return ask();
            let said = known.get(key);
            if (!said)
                known.set(key, (said = ask()));
            return said;
        };
        return {
            mayRead: (view, row) => once(`record ${row.record_type} ${row.record_id} ${row.company_id}`, async () => (await recordFor(view, { recordTypeId: row.record_type, recordId: row.record_id }, row.company_id)) !== null),
            readStep,
            written: (view, row) => workflowStepReadState(view, queries, {
                operationId: row.act,
                companyId: row.company_id,
                input: row.input,
            }),
            mayReadRests: async (view, row) => {
                for (const { call } of row.reads)
                    if (!(await once(`read ${call.id} ${row.company_id} ${String(row.release_id)}`, () => readShown(view, call.id, row.company_id, row.release_id ?? null))))
                        return false;
                return !row.madeLines || madeShown(view, row, row.madeLines);
            },
        };
    };
    return { recordFor, hostOf };
}
/** The half of a step a workflow does itself that asks what of it a person may
 * read; which steps there are, and the decision, are the database's. */
export function askedReads(options) {
    const { hostOf } = flowReads(options);
    return {
        writes: (view, act) => {
            const effect = definitionOf(view, act)?.effect;
            return effect && 'entity' in effect
                ? effect.entity.targetId
                : null;
        },
        ...hostOf(),
    };
}
export function createWorkflowAnswers(options) {
    const { pool, operations, mediation } = options;
    const { recordFor, hostOf } = flowReads(options);
    /** One call of the database as this person. */
    const call = (view, text, values) => withTrustedRequestTransaction(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query(text, [...values])).rows, 'read committed');
    const rowsOf = (view, only, most) => withTrustedRequestTransaction(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT * FROM platform.workflow_proposal_rows($1,$2,$3,$4)', [
        only.proposal ?? null,
        only.company ?? null,
        only.record ?? null,
        most,
    ])).rows);
    /** By the field the type's own list names its rows by. */
    const titleOf = (view, recordTypeId, values) => {
        const lists = view.projections.surface.payload.surfaces.filter(({ surfaceId, list }) => list &&
            surfaceId.startsWith(`${recordTypeId.replace(':entity.', ':surface.')}_`));
        for (const { list } of lists) {
            const field = list.columns?.find(({ role }) => role === 'title')?.field;
            const value = field && values[field];
            if (typeof value === 'string' && value)
                return value;
        }
        return null;
    };
    /** What stands on it without a word of what it rests on. */
    const plainly = (row) => ({
        proposalId: row.proposal_id,
        workflowId: row.workflow_id,
        runId: row.run_id,
        act: row.act,
        record: { recordTypeId: row.record_type, recordId: row.record_id },
        company: row.company_id,
        proposedAt: row.proposed_at.toISOString(),
        says: null,
    });
    /** Null: nothing is told of it, not even that it is there. */
    const toldOf = async (view, row, known = new Map()) => {
        const own = view;
        if (!definitionOf(view, row.act) ||
            (await operations.previewTaskEligibility(own, [row.act], row.company_id)) !== 'eligible' ||
            !(await operations.mayTouchRecord(own, row.record_type, row.record_id)))
            return null;
        const told = await mayBeTold(view, hostOf(known), {
            ...row,
            input: row.plan.input,
            release_id: row.plan.release,
        });
        return (told && {
            rests: told.rests,
            shown: { ...plainly(row), says: told.rests ? row.plan.says : null },
        });
    };
    const changesOf = (was, becomes) => Object.keys(becomes)
        .filter((fieldId) => Object.hasOwn(was, fieldId) &&
        JSON.stringify(was[fieldId]) !== JSON.stringify(becomes[fieldId]))
        .sort()
        .map((fieldId) => ({
        fieldId,
        was: was[fieldId],
        becomes: becomes[fieldId],
    }));
    /** The input the act's own button sends, for the record as it stands now. */
    const inputOf = (definition, row, revision) => ({
        ...row.plan.input,
        ...(definition.inputContract?.closedArgumentKeys.includes('expectedRevision') && { expectedRevision: revision }),
    });
    /** The act once, inside the transaction of its caller; what it does is read
     * in there, through the person's own reads. */
    const pressed = async (view, row) => {
        const own = view;
        const definition = definitionOf(view, row.act);
        const at = { recordTypeId: row.record_type, recordId: row.record_id };
        const before = await recordFor(view, at, row.company_id);
        if (!definition || !before)
            throw new SemanticOperationPolicyDeniedError(row.act, own);
        const input = inputOf(definition, row, before.revision);
        const result = await operations.invoke(own, {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: row.act,
            input,
            idempotencyKey: row.proposal_id,
            confirmationGrant: definition.confirmation === 'humanRequired'
                ? mediation.issueConfirmationGrant(own, row.act, input)
                : null,
        }, mediation.issueInvocation(own, 'UI', row.company_id));
        if (result.outcome !== 'succeeded')
            throw new SemanticOperationPolicyDeniedError(row.act, own);
        const after = await recordFor(view, at, row.company_id);
        const storage = await storageOf(pool, view);
        const drafted = definition.effect.kind === 'registeredCapabilityEffect'
            ? await withRecordWrite(pool, trustedContextForRequestRuntimeView(view), (client) => readStepDraft(client, storage, view, {
                stepId: row.act,
                operationId: row.act,
                kind: 'makeRecord',
                requestKey: row.proposal_id,
                // No list carries it: the press is the act itself.
                press: { key: randomUUID(), operationId: row.act },
                result,
                entityId: row.record_type,
            }, (run) => withModuleRuntimeRole(client, run)))
            : null;
        const makes = [];
        for (const recordId of drafted?.recordIds ?? []) {
            const recordTypeId = drafted.entityId;
            const made = { recordTypeId, recordId };
            const told = await mayBeTold(view, hostOf(), {
                company_id: row.company_id,
                record_type: recordTypeId,
                record_id: recordId,
                act: null,
                input: null,
                reads: [],
                madeLines: storage.relations.flatMap((one) => one.ownership === 'parentScopedChild' &&
                    one.targetEntityId === recordTypeId
                    ? [one.sourceEntityId]
                    : []),
            });
            const found = told?.rests
                ? await recordFor(view, made, row.company_id)
                : null;
            if (!found)
                throw new Unseen();
            makes.push({ ...made, values: found.values });
        }
        const does = {
            changes: changesOf(before.values, (after?.values ?? {})),
            makes,
        };
        return {
            does,
            // The digest of what is made is told to nobody: it holds all of it, also
            // what the person may not read, but no new ID, number or moment.
            agreed: [
                before.revision,
                does.changes,
                drafted?.entityId ?? null,
                drafted?.digest ?? null,
            ],
        };
    };
    const digestOf = (view, row, seen, agreed) => canonicalizeAndHash({
        schema: 'northstar.workflow-answer/v1',
        releaseId: view.release.releaseId,
        proposal: [row.proposal_id, row.digest],
        same: flowSame({ act: row.act, input: row.plan.input }),
        seen: (seen ?? []).map((one) => [
            one.recordTypeId,
            one.recordId,
            one.revision,
            one.archived,
        ]),
        agreed,
    }).contentHash;
    /** What changed since it was proposed, in the values the run had read. */
    const movedOf = async (view, row) => {
        const moved = [];
        for (const { recordTypeId, recordId, revision } of row.plan.seen) {
            const now = row.seen_now?.find((one) => one.recordTypeId === recordTypeId && one.recordId === recordId);
            if (now?.revision === revision)
                continue;
            const record = { recordTypeId, recordId };
            const was = row.reads
                .flatMap(({ result }) => result?.records ?? [])
                .findLast((one) => one.recordId === recordId)?.values;
            const is = await recordFor(view, record, row.company_id);
            moved.push({
                record,
                changes: was && is ? changesOf(was, is.values) : [],
            });
        }
        return moved;
    };
    const answered = (shown, row) => ({
        status: 'answered',
        proposal: shown,
        answer: row.status,
        made: shown.says !== null &&
            row.status === 'done' &&
            row.made_type &&
            row.made_id
            ? { recordTypeId: row.made_type, recordId: row.made_id }
            : null,
    });
    /** The open ones nobody here may do; empty for who may not stop a run. */
    const unanswerable = async (view, company) => new Set((await call(view, 'SELECT proposal_id FROM platform.workflow_unanswerable($1)', [company ?? null])).map((row) => row.proposal_id));
    const one = async (view, proposalId) => {
        const [row] = await rowsOf(view, { proposal: proposalId }, 1);
        if (!row)
            return null;
        const told = await toldOf(view, row);
        if (told)
            return { row, ...told };
        return row.status === 'open' &&
            (await unanswerable(view, row.company_id)).has(row.proposal_id)
            ? { row, rests: false, shown: { ...plainly(row), nobody: true } }
            : null;
    };
    /** Whether a record it rests on was called off since: by the marks of its
     * stages, never by a name. One that stood there already is what the body saw. */
    const calledOff = async (view, row, now) => {
        const seen = row.plan.seen.find((one) => one.recordTypeId === now.recordTypeId && one.recordId === now.recordId);
        const stage = stageFieldOf(view, now.recordTypeId);
        const over = cancelledStagesOf(view, now.recordTypeId, undefined);
        if (!stage || !over.length || seen?.revision === now.revision)
            return false;
        const values = (await recordFor(view, now, row.company_id))?.values;
        return over.includes(String(values?.[stage]));
    };
    /** What stands before any reading of the act, or null: it may be read. */
    const stopped = async (view, row, shown, rests) => {
        if (row.status !== 'open')
            return answered(shown, row);
        if (!rests)
            return { status: 'withheld', proposal: shown };
        let gone = row.seen_now?.find(({ archived }) => archived);
        for (const one of gone ? [] : (row.seen_now ?? []))
            if (await calledOff(view, row, one))
                gone ??= one;
        return gone
            ? {
                status: 'gone',
                proposal: shown,
                record: { recordTypeId: gone.recordTypeId, recordId: gone.recordId },
            }
            : null;
    };
    const asked = createAsked({
        ...askedReads(options),
        rows: (view, only) => call(view, 'SELECT *, fence::text AS fence FROM platform.workflow_asked_rows($1,$2,$3)', [only.run ?? null, only.company ?? null, only.record ?? null]),
        decide: async (view, row, decision) => (await call(view, 'SELECT platform.workflow_decide_approval($1,$2,$3,$4,$5) AS decided', [row.run_id, row.cursor, row.fence, row.digest, decision]))[0].decided,
    });
    const answers = Object.freeze({
        /** The open proposals this person may be told of, oldest first. `more`: the
         * look ended at its limit; nothing is ever said of the ones left out. */
        async open(view, only = {}) {
            const found = await rowsOf(view, only, FLOW_ROWS + 1);
            const known = new Map();
            const rows = [];
            const nobody = await unanswerable(view, only.company);
            for (const row of found.slice(0, FLOW_ROWS)) {
                const told = await toldOf(view, row, known);
                if (told)
                    rows.push(told.shown);
                else if (nobody.has(row.proposal_id))
                    rows.push({ ...plainly(row), nobody: true });
            }
            rows.push(...(await asked.open(view, only)));
            return {
                rows: rows.sort((a, b) => (a.proposedAt < b.proposedAt ? -1 : 1)),
                more: found.length > FLOW_ROWS,
            };
        },
        /** One proposal as this person may be told of it, answered or not; null:
         * there is none for them. `mine`: they gave the answer themselves. */
        async told(view, proposalId) {
            if (isAsked(proposalId))
                return asked.told(view, proposalId);
            const found = await one(view, proposalId);
            return (found && {
                shown: found.shown,
                answered: found.row.status === 'open'
                    ? null
                    : answered(found.shown, found.row),
                mine: found.row.answered_by === view.principalId,
            });
        },
        /** Null: there is no such proposal for this person. */
        async read(view, proposalId) {
            if (isAsked(proposalId))
                return asked.read(view, proposalId);
            const found = await one(view, proposalId);
            if (!found)
                return null;
            const { row, shown, rests } = found;
            const stop = await stopped(view, row, shown, rests);
            if (stop)
                return stop;
            const moved = await movedOf(view, row);
            try {
                const { does, agreed } = await rehearseConfirmedSteps(pool, trustedContextForRequestRuntimeView(view), randomUUID(), () => pressed(view, row));
                return {
                    status: 'review',
                    proposal: shown,
                    does,
                    moved,
                    digest: digestOf(view, row, row.seen_now, agreed),
                };
            }
            catch (error) {
                if (error instanceof Unseen)
                    return { status: 'withheld', proposal: shown };
                return { status: 'refused', proposal: shown, error };
            }
        },
        async yes(view, proposalId, digest) {
            if (isAsked(proposalId))
                return asked.decide(view, proposalId, 'APPROVED', digest);
            const found = await one(view, proposalId);
            if (!found)
                return null;
            const { row, shown, rests } = found;
            const stop = await stopped(view, row, shown, rests);
            if (stop)
                return stop;
            const context = trustedContextForRequestRuntimeView(view);
            try {
                const does = await commitConfirmedSteps(pool, context, randomUUID(), async () => {
                    const taken = await withRecordWrite(pool, context, async (client) => (await client.query('SELECT * FROM platform.workflow_take_proposal($1,$2)', [
                        row.proposal_id,
                        row.digest,
                    ])).rows[0]);
                    if (taken.answer !== 'taken')
                        throw new Standing(taken.answer);
                    const done = await pressed(view, row);
                    if (digestOf(view, row, taken.seen, done.agreed) !== digest)
                        throw new FiguresChanged();
                    return done.does;
                });
                const after = await one(view, proposalId);
                return {
                    ...(after
                        ? answered(shown, after.row)
                        : { ...answered(shown, row), answer: 'done' }),
                    now: true,
                    does,
                };
            }
            catch (error) {
                // Whoever came first is told of, and nothing is done a second time.
                const after = await one(view, proposalId);
                if (after && after.row.status !== 'open')
                    return answered(shown, after.row);
                if (error instanceof FiguresChanged ||
                    (error instanceof Standing &&
                        (error.answer === 'changed' || error.answer === 'lapsed')) ||
                    saysChanged(error))
                    return { status: 'changed', proposal: shown };
                if (error instanceof Unseen)
                    return { status: 'withheld', proposal: shown };
                if (error instanceof Standing && error.answer === 'closed')
                    return { status: 'closed', proposal: shown };
                return { status: 'refused', proposal: shown, error };
            }
        },
        async no(view, proposalId, why) {
            if (isAsked(proposalId))
                return asked.decide(view, proposalId, 'DECLINED');
            const found = await one(view, proposalId);
            if (!found)
                return null;
            const { row, shown } = found;
            if (row.status !== 'open')
                return answered(shown, row);
            const said = await withTrustedRequestTransaction(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT platform.workflow_decline_proposal($1,$2,$3) AS answer', [row.proposal_id, row.digest, why.slice(0, 500)])).rows[0].answer, 'read committed');
            if (said === 'closed')
                return { status: 'closed', proposal: shown };
            if (said === 'declined')
                return {
                    status: 'answered',
                    proposal: shown,
                    answer: 'declined',
                    made: null,
                    now: true,
                };
            const after = await one(view, proposalId);
            if (after && after.row.status !== 'open')
                return answered(shown, after.row);
            return { status: 'changed', proposal: shown };
        },
        /**
         * The runs this person may be told of, newest first: those of a record they
         * may read, and to who may stop a run all of them. A read is told by its
         * name, never with a value or a count of what it gave.
         */
        async runs(view, only = {}) {
            const nobody = await unanswerable(view, only.company);
            const { rows, mayStop } = await withTrustedRequestTransaction(pool, trustedContextForRequestRuntimeView(view), async (client) => ({
                rows: (await client.query('SELECT *, waits_day::text AS waits_day FROM platform.workflow_run_rows($1,$2,$3,$4)', [
                    only.company ?? null,
                    only.record ?? null,
                    only.run ?? null,
                    FLOW_ROWS + 1,
                ])).rows,
                mayStop: (await client.query('SELECT platform.workflow_may_stop() AS may')).rows[0].may,
            }));
            const known = new Map();
            const host = hostOf(known);
            const runs = [];
            for (const row of rows.slice(0, FLOW_ROWS)) {
                const record = {
                    recordTypeId: row.record_type,
                    recordId: row.record_id,
                };
                const reads = [];
                /** Of the run, or of what a step of it does on its record. */
                const told = (step) => mayBeTold(view, host, {
                    company_id: row.company_id,
                    release_id: row.release_id,
                    record_type: step?.about?.recordTypeId ?? row.record_type,
                    record_id: step?.about?.recordId ?? row.record_id,
                    act: step?.input ? (step.id ?? null) : null,
                    input: step?.input ?? null,
                    reads: [...reads],
                });
                if (!(await told()))
                    continue;
                const steps = [];
                for (const step of row.steps) {
                    // A read, and the time, say nothing but their own name.
                    const own = SAYS_MORE.has(step.kind) ? await told(step) : null;
                    const shown = own?.rests === true;
                    if (step.kind === 'query' && step.id)
                        reads.push({ call: { id: step.id } });
                    steps.push({
                        cursor: step.cursor,
                        at: step.at,
                        kind: step.kind,
                        id: step.id ?? null,
                        says: shown ? (step.says ?? null) : null,
                        about: own ? (step.about ?? null) : null,
                        answer: step.answer ?? null,
                        by: step.by ?? null,
                        byName: step.byName ?? null,
                        note: shown ? (step.note ?? null) : null,
                        made: shown ? (step.made ?? null) : null,
                        branches: shown ? (step.branches ?? null) : null,
                        milliseconds: shown ? (step.milliseconds ?? null) : null,
                        ticket: step.ticket ?? null,
                        met: step.met ?? null,
                        finished: step.finished,
                    });
                }
                const whole = (await told())?.rests === true;
                runs.push({
                    runId: row.run_id,
                    workflowId: row.workflow_id,
                    company: row.company_id,
                    record,
                    status: row.status,
                    reason: row.reason,
                    beganAt: row.began_at.toISOString(),
                    waitsUntil: whole ? (row.waits_until?.toISOString() ?? null) : null,
                    waitsDay: whole ? row.waits_day : null,
                    steps,
                    mayStop,
                    nobody: row.steps.some(({ proposal }) => proposal !== undefined && nobody.has(proposal)),
                });
            }
            return { runs, more: rows.length > FLOW_ROWS };
        },
        /** The starts that wait their turn or no longer fit, to who may stop a run
         * and may read the record that started them. */
        async waiting(view, only = {}) {
            const rows = await call(view, 'SELECT * FROM platform.workflow_waiting_rows($1,$2)', [
                only.company ?? null,
                only.record ?? null,
            ]);
            const told = [];
            const host = hostOf();
            for (const row of rows) {
                const record = {
                    recordTypeId: row.record_type,
                    recordId: row.record_id,
                };
                if (await mayBeTold(view, host, {
                    ...row,
                    act: null,
                    input: null,
                    reads: [],
                }))
                    told.push({
                        instanceId: row.instance_id,
                        workflowId: row.workflow_id,
                        company: row.company_id,
                        record,
                        dropped: row.dropped,
                        notBefore: row.not_before.toISOString(),
                    });
            }
            return told;
        },
        /** A run that a changed design suspended goes on, once that design is live
         * again: the same pins, journal and keys. */
        tryAgain: async (view, runId) => (await toldOfRun(view, runId)) &&
            withTrustedRequestTransaction(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT platform.workflow_try_again($1) AS again', [runId])).rows[0].again, 'read committed'),
        /** What a record is called, as this person reads it; null: not there. */
        title: async (view, record, company) => {
            const found = await recordFor(view, record, company);
            return (found && titleOf(view, record.recordTypeId, found.values));
        },
        /** Whether this person may stop a run and let one go on. */
        mayStop: async (view) => (await call(view, 'SELECT platform.workflow_may_stop() AS may', []))[0].may,
        /** No further step of this run; what was done stays. */
        stop: async (view, runId) => (await toldOfRun(view, runId)) &&
            withTrustedRequestTransaction(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT platform.workflow_stop_run($1) AS stopped', [runId])).rows[0].stopped, 'read committed'),
    });
    /** Nobody stops a run, or lets one go on, that they are not told of. */
    const toldOfRun = async (view, run) => (await answers.runs(view, { run })).runs.length > 0;
    byPool.set(pool, answers);
    return answers;
}
/** The answers of one server, found by its pool: the reading half of the
 * sources is registered once for a process, which may hold several servers. */
const byPool = new WeakMap();
export const workflowAnswersOf = (pool) => byPool.get(pool) ?? null;
/** The database's own word at the commit that a record it rests on moved. */
function saysChanged(error) {
    for (let at = error, depth = 0; at instanceof Error && depth < 6; depth += 1) {
        if (at.message.includes('workflow.changedMeanwhile'))
            return true;
        at = at.cause;
    }
    return false;
}
