/**
 * CODE-FLOW-1, the reading half of `workflow-sources.ts`. Who is told of a row
 * is asked of the gateways for each row, so the rows are worked out in the step
 * BEFORE a list opens its snapshot (`prepare`), while nobody holds a
 * connection. A row that is not told of leaves no trace, not even in a count.
 */
import { WORKFLOW_COLUMN, WORKFLOW_OPEN_SOURCE, WORKFLOW_SOURCE_PROVIDER, WORKFLOW_STANDS, } from '../../canonical-model/src/workflow-sources.js';
import { registerEngineSourceReader, } from './engine-source-reads.js';
import { actLabel, stepWords, stopWords } from './workflow-acts.js';
import { workflowAnswersOf, } from './workflow-answers.js';
const TOO_MANY = { kind: 'tooMany' };
const recordIdOf = (value) => value.split(' ').at(-1);
/** What each record is called, asked once for a record. */
const titles = (answers, view, company) => {
    const known = new Map();
    return (record) => {
        let title = known.get(record.recordId);
        if (!title)
            known.set(record.recordId, (title = answers.title(view, record, company)));
        return title;
    };
};
async function openRows(answers, ask) {
    const { view, company, partIds, only } = ask;
    const records = only?.by?.values.map(recordIdOf);
    const title = titles(answers, view, company);
    const rows = [];
    for (const record of records ?? [undefined]) {
        const found = await answers.open(view, {
            company,
            ...(record && { record }),
        });
        if (found.more)
            return TOO_MANY;
        for (const one of found.rows) {
            if (!partIds.includes(one.record.recordTypeId) ||
                (only?.rowIds && !only.rowIds.includes(one.proposalId)))
                continue;
            rows.push({
                rowId: one.proposalId,
                // An open proposal never changes: it is answered, and then it is gone.
                version: 'open',
                values: {
                    [WORKFLOW_COLUMN.record]: `${one.record.recordTypeId} ${one.record.recordId}`,
                    [WORKFLOW_COLUMN.title]: await title(one.record),
                    [WORKFLOW_COLUMN.act]: actLabel(view, one.act),
                    [WORKFLOW_COLUMN.says]: one.nobody
                        ? 'Nobody here may do this. Give somebody the right, or answer it with no.'
                        : one.says,
                    [WORKFLOW_COLUMN.workflow]: one.workflowId,
                    [WORKFLOW_COLUMN.since]: one.proposedAt,
                },
            });
        }
    }
    return { kind: 'rows', rows };
}
const ENDED = {
    COMPLETED: WORKFLOW_STANDS.ended,
    CANCELLED: WORKFLOW_STANDS.stopped,
    SUSPENDED: WORKFLOW_STANDS.suspended,
    QUARANTINED: WORKFLOW_STANDS.failed,
};
/** How one step stands: an answer as it was given, else as its run does. */
const standsOf = (run, step) => {
    if (step.kind === 'propose' && step.answer)
        return step.answer === 'open'
            ? WORKFLOW_STANDS.waits
            : WORKFLOW_STANDS[step.answer];
    if (step.finished)
        return WORKFLOW_STANDS.done;
    return ENDED[run.status] ?? WORKFLOW_STANDS.waits;
};
async function runRows(answers, ask) {
    const { view, company, partIds, only } = ask;
    const title = titles(answers, view, company);
    const rows = [];
    const wanted = only?.by?.values.map(recordIdOf);
    const runs = only?.rowIds && [
        ...new Set(only.rowIds.map((id) => id.split('.')[0])),
    ];
    const asks = wanted?.map((record) => ({ record })) ??
        runs?.map((run) => ({ run })) ?? [{}];
    for (const narrowed of asks) {
        const found = await answers.runs(view, { company, ...narrowed });
        if (found.more)
            return TOO_MANY;
        for (const run of found.runs) {
            if (!partIds.includes(run.record.recordTypeId))
                continue;
            const version = `${run.status} ${String(run.steps.length)}`;
            const push = (step, at, what, stands, who) => {
                const rowId = `${run.runId}.${String(step)}`;
                if (only?.rowIds && !only.rowIds.includes(rowId))
                    return;
                rows.push({
                    rowId,
                    version,
                    values: {
                        ...values,
                        [WORKFLOW_COLUMN.since]: at,
                        [WORKFLOW_COLUMN.step]: String(step),
                        [WORKFLOW_COLUMN.what]: what,
                        [WORKFLOW_COLUMN.who]: who,
                        [WORKFLOW_COLUMN.stands]: stands,
                    },
                });
            };
            const values = {
                [WORKFLOW_COLUMN.record]: `${run.record.recordTypeId} ${run.record.recordId}`,
                [WORKFLOW_COLUMN.title]: await title(run.record),
                [WORKFLOW_COLUMN.workflow]: run.workflowId,
                [WORKFLOW_COLUMN.run]: run.runId,
            };
            for (const step of run.steps)
                push(step.cursor + 1, step.at, `${stepWords(view, run, step)}${step.note ? ` Reason: ${step.note}` : ''}`, standsOf(run, step), step.by && (step.byName ?? 'a person'));
            const why = stopWords(run.reason);
            if (why || run.nobody)
                push(run.steps.length + 1, run.steps.at(-1)?.at ?? run.beganAt, [
                    why,
                    run.nobody
                        ? `A step of ${run.workflowId} waits, and nobody here can answer it.`
                        : null,
                ]
                    .filter(Boolean)
                    .join(' '), ENDED[run.status] ?? WORKFLOW_STANDS.waits, null);
        }
    }
    // Starts that wait their turn stand there too, by the workflow's name.
    const waiting = [];
    if (!only?.rowIds)
        for (const { record } of asks)
            waiting.push(...(await answers.waiting(view, {
                company,
                ...(record && { record }),
            })));
    for (const one of waiting) {
        if (!partIds.includes(one.record.recordTypeId))
            continue;
        const record = `${one.record.recordTypeId} ${one.record.recordId}`;
        rows.push({
            rowId: `${one.instanceId}.start`,
            version: one.dropped ? 'dropped' : 'waits',
            values: {
                [WORKFLOW_COLUMN.record]: record,
                [WORKFLOW_COLUMN.title]: await title(one.record),
                [WORKFLOW_COLUMN.workflow]: one.workflowId,
                [WORKFLOW_COLUMN.run]: one.instanceId,
                [WORKFLOW_COLUMN.since]: one.notBefore,
                [WORKFLOW_COLUMN.step]: '0',
                [WORKFLOW_COLUMN.what]: one.dropped
                    ? 'It has not started: too many starts were waiting already. Whoever runs this system must let it start.'
                    : 'It has not started yet: too many of its runs are open. It tries again by itself.',
                [WORKFLOW_COLUMN.who]: null,
                [WORKFLOW_COLUMN.stands]: WORKFLOW_STANDS.waits,
            },
        });
    }
    return { kind: 'rows', rows };
}
/** The rows of either source, for the answers of one server. */
export const workflowSourceRows = (answers, ask) => ask.sourceId === WORKFLOW_OPEN_SOURCE
    ? openRows(answers, ask)
    : runRows(answers, ask);
registerEngineSourceReader({
    provider: WORKFLOW_SOURCE_PROVIDER,
    prepare(ask) {
        const answers = workflowAnswersOf(ask.pool);
        if (!answers)
            throw new Error('The answers to workflows are not set up on this server');
        return workflowSourceRows(answers, ask);
    },
});
