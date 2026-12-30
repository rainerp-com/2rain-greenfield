/**
 * TICK-ACT-1: an act of an engine on ticked rows, one after the other. The
 * engine half (`StepEngine`) is the one its own button uses, and each row goes
 * through the same doors in the same order as one press of that button: the
 * right, whether this very form did it already, everything read again and
 * compared with what the person read, and then the engine. What the button does
 * not ask starts as the engine says.
 */
import { canonicalizeAndHash } from '@north-star/canonical-model';
import { BUTTON_REFUSALS, } from '../../canonical-model/src/step-catalog.js';
import { TickRefusal, } from '../../runtime/src/tick-engine.js';
import { wrongAnswer, plainSentence, } from './step-engines.js';
const ONE_AT_A_TIME = 'It opens a page, so it is done for one record at a time.';
const words = (value) => typeof value === 'string' ? value : value.label;
/** The general parts of an engine, as one result of a review shows them. */
export function resultOf(parts) {
    const tables = [];
    const said = [];
    const files = [];
    const add = (value) => {
        if (typeof value !== 'string' && 'kind' in value) {
            const { kind: _kind, ...file } = value;
            void _kind;
            files.push(file);
        }
        return words(value);
    };
    for (const part of parts)
        switch (part.kind) {
            case 'facts':
                tables.push({
                    columns: [],
                    rows: part.rows.map(({ label, value }) => [label, add(value)]),
                });
                break;
            case 'changes':
                tables.push({
                    columns: ['', 'Now', 'Becomes'],
                    rows: part.rows.map(({ label, now, becomes }) => [
                        label,
                        add(now),
                        add(becomes),
                    ]),
                });
                break;
            case 'table':
                tables.push({
                    ...(part.title && { title: part.title }),
                    columns: part.columns.map(({ label }) => label),
                    rows: part.rows.map((row) => row.map(add)),
                });
                break;
            case 'totals':
                tables.push({
                    columns: ['', 'Total'],
                    rows: part.rows.map(({ label, amount, currency }) => [
                        label,
                        `${currency} ${amount}`,
                    ]),
                });
                break;
            case 'follows':
                said.push(...part.sentences.map(plainSentence));
                break;
            case 'withheld':
                said.push(part.says);
                break;
        }
    return { columns: [], rows: [], said, tables, files };
}
export function tickedEngineRow(engine, entry) {
    const thingOf = ({ company }, row) => ({
        entityId: row.entityId,
        company,
        recordId: row.recordId,
        rowId: row.rowId ?? null,
    });
    const refusal = ({ reason, sentence }) => new TickRefusal(sentence ?? entry.button.refusals[reason] ?? BUTTON_REFUSALS.unavailable);
    /** What was typed, by the engine's own names. */
    const typedOf = ({ action, answers }, row) => Object.fromEntries(action.asks.flatMap(({ fieldId, per, own }) => {
        const value = (per === 'row' ? row.answers : answers.once)[fieldId];
        return own && value !== undefined ? [[own.id, String(value)]] : [];
    }));
    const start = async ({ view, company }, row, typed = {}) => {
        const seen = await engine.read(view, thingOf({ company }, row), typed, {
            filled: false,
            search: {},
        });
        if (seen.kind === 'refused')
            throw refusal(seen);
        if (seen.kind === 'nothing')
            throw new TickRefusal(seen.says);
        if (seen.kind === 'opens')
            throw new TickRefusal(ONE_AT_A_TIME);
        return seen.kind === 'ask'
            ? {
                starts: seen.starts,
                ...(seen.choices && { choices: seen.choices }),
                ...((seen.hints ?? seen.closed) && {
                    facts: [...(seen.hints ?? []), ...Object.values(seen.closed ?? {})],
                }),
            }
            : { starts: {} };
    };
    /** The row as it would be done, or why not. */
    const read = async (context, row) => {
        const { view } = context;
        const thing = thingOf(context, row);
        const typed = typedOf(context, row);
        const { starts } = await start(context, row, typed);
        const answers = { ...starts, ...typed };
        for (const ask of entry.button.asks) {
            if (ask.type === 'lines')
                continue;
            const label = context.action.asks.find(({ own }) => own?.id === ask.id)?.label ??
                ask.label;
            const problem = wrongAnswer(ask, label, answers[ask.id] ?? '');
            if (problem)
                throw new TickRefusal(problem);
        }
        const seen = await engine.read(view, thing, answers, {
            filled: true,
            search: {},
        });
        if (seen.kind === 'refused')
            throw refusal(seen);
        if (seen.kind === 'nothing')
            throw new TickRefusal(seen.says);
        if (seen.kind === 'onward')
            throw new TickRefusal(seen.says);
        if (seen.kind === 'opens')
            throw new TickRefusal(ONE_AT_A_TIME);
        if (seen.kind === 'ask')
            throw new TickRefusal(seen.problem ?? 'Something it needs is not filled in.');
        return {
            seen,
            read: canonicalizeAndHash({
                releaseId: view.release.releaseId,
                answers: { ...answers },
                agreed: seen.agreed,
            }).contentHash,
        };
    };
    const may = ({ view, company }, row) => engine.may(view, thingOf({ company }, row), {});
    return {
        may,
        start,
        read,
        result: (row, { seen, read }) => ({
            recordIds: [row.recordId],
            summary: '',
            ...resultOf(seen.parts),
            read,
        }),
        did: async ({ view, company }, row, key) => engine.did ? engine.did(view, thingOf({ company }, row), key) : null,
        async run(row, { seen }, key) {
            const agreed = canonicalizeAndHash(seen.agreed).contentHash;
            const done = await seen.run({
                requestKey: key,
                proof: seen.proof?.() ?? null,
                stillAgreed: (again) => canonicalizeAndHash(again).contentHash === agreed,
                carry: null,
            });
            if (done.kind === 'refused')
                throw refusal(done);
            const [made] = done.made ?? [];
            return {
                recordIds: [row.recordId],
                summary: '',
                columns: [],
                rows: [],
                said: [
                    ...done.says,
                    ...(done.left ?? []),
                    ...(done.stopped ? [done.stopped] : []),
                    ...(done.more ? [done.more] : []),
                ],
                ...(made && {
                    made: { entityId: made.entityId, recordId: made.recordId },
                }),
            };
        },
    };
}
