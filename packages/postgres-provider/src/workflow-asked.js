/**
 * CODE-FLOW-1: what a workflow asks a yes for and then does ITSELF
 * (`requestApproval`), told in the same list and answered by the same buttons
 * as what it proposes. Who may decide is the database's own question
 * (`workflow_asked_rows`, `workflow_decide_approval`); here stands what of it a
 * person may read, by the gateways a page asks: the record that started it, the
 * type it writes, every value and everything the run had read before. Without
 * all of that there is no yes and no words; a no needs none of it.
 */
import { recordReadState, } from '../../runtime/src/record-read-state.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
/**
 * THE one place that says what a person may be told of a workflow, and whether
 * their yes is possible. The open list, the review, the press, the list of
 * runs, Stop, Let it go on and a step the workflow does itself all ask it.
 * Null: nothing is told, not even that it is there. `rests`: its words, its
 * reasons and its figures may be told, and only then is there a yes. Whether
 * they may DO the act is asked beside it, by whoever offers the act.
 */
export async function mayBeTold(view, host, row) {
    if (!(await host.mayRead(view, row)))
        return null;
    const { act } = row;
    if (act === null)
        return { rests: await host.mayReadRests(view, row), input: null };
    const read = await host.readStep(view, {
        operationId: act,
        companyId: row.company_id,
        input: row.input,
    });
    if (!read)
        return null;
    const written = await host.written(view, { ...row, act });
    const rests = !read.withheldFieldIds?.length &&
        (written === null || written === 'read') &&
        (await host.mayReadRests(view, row));
    return { rests, input: read.input };
}
const ownerBuilt = (id) => (id?.split(':')[1] ?? '').split('.')[1]?.startsWith('custom_') === true;
/**
 * BATCH-250A fix (review M2-d, ruling): a waiting workflow step on an
 * owner-built record is shown and approved only if the operator may read that
 * record, asked of the same read gateway as the record page (the record
 * type's get query as this person, narrowed reads included). A step on a
 * record not written yet asks the type's read in the step's company. Null:
 * not a step on an owner-built record (no question asked, as built). An
 * operation the live release no longer has fails closed.
 */
export async function workflowStepReadState(view, queries, plan) {
    const operation = parsePinnedOperationCatalog(view.projections.operation.payload).find((candidate) => candidate.operationId === plan.operationId);
    if (!operation)
        return ownerBuilt(plan.operationId) ? 'unavailable' : null;
    if (operation.effect.kind === 'registeredCapabilityEffect')
        return null;
    const recordType = operation.effect.entity.targetId;
    if (!ownerBuilt(recordType))
        return null;
    // A create's input may carry the new record's ID before it exists; the
    // type's read is asked for it, not the record.
    const recordId = operation.effect.kind === 'createRecordEffect'
        ? null
        : plan.input?.recordId;
    return recordReadState(queries, view, {
        recordType,
        recordId: typeof recordId === 'string' ? recordId : null,
        companyId: plan.companyId,
    });
}
/** A step is named by its run and its place there. */
export const isAsked = (key) => /^[0-9a-f-]{36}\.\d{1,2}$/u.test(key);
/** The values of an input, wherever its operation takes them. */
function plainValues(input, depth = 0) {
    return Object.fromEntries(Object.entries((input ?? {})).flatMap(([key, value]) => /:(?:field|relation)\./u.test(key)
        ? [[key, value]]
        : depth < 2 && value && typeof value === 'object'
            ? Object.entries(plainValues(value, depth + 1))
            : []));
}
export function createAsked(host) {
    const toldOf = async (view, row) => {
        const told = await mayBeTold(view, host, row);
        if (!told)
            return null;
        const { rests, input } = told;
        const shown = {
            proposalId: `${row.run_id}.${String(row.cursor)}`,
            workflowId: row.workflow_id,
            runId: row.run_id,
            act: row.act,
            record: { recordTypeId: row.record_type, recordId: row.record_id },
            company: row.company_id,
            proposedAt: row.asked_at.toISOString(),
            says: rests ? row.says : null,
            asked: true,
        };
        return {
            row,
            shown,
            rests,
            writes: host.writes(view, row.act),
            input,
        };
    };
    const one = async (view, key) => {
        const [run, cursor] = key.split('.');
        const row = (await host.rows(view, { run: run })).find((found) => found.run_id === run && String(found.cursor) === cursor);
        return row ? toldOf(view, row) : null;
    };
    const answered = ({ row, shown, }) => ({
        status: 'answered',
        proposal: shown,
        answer: row.status,
        made: null,
    });
    return Object.freeze({
        async open(view, only) {
            const told = [];
            for (const row of await host.rows(view, only)) {
                const found = row.status === 'open' && (await toldOf(view, row));
                if (found)
                    told.push(found.shown);
            }
            return told;
        },
        async told(view, key) {
            const found = await one(view, key);
            if (!found)
                return null;
            const open = found.row.status === 'open';
            // An answered one is given back to who answered it, and to no other.
            return {
                shown: found.shown,
                answered: open ? null : answered(found),
                mine: !open,
            };
        },
        async read(view, key) {
            const found = await one(view, key);
            if (!found)
                return null;
            const { row, shown, rests, writes, input } = found;
            if (row.status !== 'open')
                return answered(found);
            if (!rests)
                return { status: 'withheld', proposal: shown };
            return {
                status: 'review',
                proposal: shown,
                does: {
                    changes: [],
                    makes: [
                        {
                            recordTypeId: writes ?? row.act,
                            recordId: row.record_id,
                            values: plainValues(input),
                        },
                    ],
                },
                moved: [],
                digest: row.digest,
            };
        },
        /** `digest`: what the person read; a no is given without having read it. */
        async decide(view, key, decision, digest) {
            const found = await one(view, key);
            if (!found)
                return null;
            const { row, shown, rests } = found;
            if (row.status !== 'open')
                return answered(found);
            if (decision === 'APPROVED' && !rests)
                return { status: 'withheld', proposal: shown };
            if (decision === 'APPROVED' && digest !== row.digest)
                return { status: 'changed', proposal: shown };
            const decided = await host.decide(view, row, decision);
            if (decided)
                return {
                    ...answered(found),
                    answer: decision === 'APPROVED' ? 'agreed' : 'declined',
                    now: true,
                };
            const after = await one(view, key);
            return after && after.row.status !== 'open'
                ? answered(after)
                : { status: 'changed', proposal: shown };
        },
    });
}
