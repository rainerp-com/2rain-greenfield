import { RecordCodeRefusal } from '../../runtime/src/record-codes.js';
import { pinnedRecordCodes } from '../../canonical-model/src/record-codes.js';
import { wallDay } from '../../runtime/src/time-words.js';
import { recordsNamed } from '../../runtime/src/named-records.js';
import { recordChoices } from './record-choices.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
const refused = (reason, wayOut) => ({
    kind: 'refused',
    reason,
    ...(wayOut && { wayOut }),
});
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const FOUND_BY = 'Whoever may open the record finds it by this code. A code gives nobody a right, and a scan changes nothing.';
export function recordCodeEngines({ codes, queryGateway, }) {
    const recordOf = (thing) => ({
        entityId: thing.entityId,
        recordId: thing.recordId,
    });
    /** Null for a record this person may not open. A removed one is told only
     * where it is asked for (`orRemoved`): no code goes on it, but one that is
     * still there can be taken off or moved away. */
    const called = async (view, company, { entityId, recordId }, orRemoved = false) => {
        for (const archived of orRemoved ? [false, true] : [false]) {
            const label = (await readRecordLabels(queryGateway, view, entityId, [recordId], company ?? '', archived)).get(recordId);
            if (label !== UNOPENABLE_RECORD)
                return { entityId, recordId, label, ...(archived && { archived }) };
        }
        return null;
    };
    /** What the codes of a thing go on: the record itself, or the batch or unit
     * it names, called by its record and its number. */
    const subjectOf = async (view, { company, ...thing }) => {
        const record = await codes.meant(view, company, {
            entityId: thing.entityId,
            recordId: thing.recordId,
        });
        if (record === 'noPart')
            return refused('noPart');
        const own = record && (await called(view, company, record));
        if (!own)
            return refused('notFound');
        return {
            record,
            own: {
                ...own,
                label: [own.label, record.trackingNumber].filter(Boolean).join(', '),
            },
        };
    };
    /** The type whose codes a record of this one stands for. */
    const codedType = (view, entityId) => pinnedRecordCodes(view.projections.surface.payload).find((type) => type.entityId === entityId ||
        type.parts?.some((part) => part.entityId === entityId))?.entityId;
    const mayChange = async (view, thing) => {
        const type = thing.entityId && codedType(view, thing.entityId);
        return type ? codes.mayChange(view, thing.company, type) : [];
    };
    const may = async (view, thing) => (await mayChange(view, thing)).length > 0;
    /** What a refusal of the engine is as one of the catalogue. */
    const running = async (run) => {
        try {
            return await run();
        }
        catch (error) {
            if (error instanceof RecordCodeRefusal)
                return refused(error.reason);
            throw error;
        }
    };
    /** What a form did, in words; a record that cannot be opened now is left
     * out of them. */
    const told = async (view, company, all) => {
        if (!all.length)
            return null;
        const says = [];
        for (const added of [false, true])
            for (const one of all.filter((done) => done.added === added)) {
                const label = (await called(view, company, one, true))?.label;
                says.push(`${one.code} was ${added ? 'put on' : 'taken off'}${label ? ` ${label}` : ' a record'}.`);
            }
        return { kind: 'done', says };
    };
    const did = async (view, thing, requestKey) => told(view, thing.company, await codes.did(view, requestKey));
    const nameOf = async (view, thing) => {
        if (!thing.entityId || !thing.recordId)
            return null;
        const subject = await subjectOf(view, thing);
        return 'kind' in subject ? null : subject.own.label;
    };
    const common = { may, did, called: nameOf };
    /** A refusal while something is read is said, as one while it is done. */
    const reading = (read) => async (...asked) => {
        try {
            return await read(...asked);
        }
        catch (error) {
            if (error instanceof RecordCodeRefusal)
                return refused(error.reason);
            throw error;
        }
    };
    /** The live code a row stands for. */
    const codeOf = async (view, thing) => UUID.test(thing.rowId ?? '')
        ? (await codes.codesOf(view, thing.company, recordOf(thing), {
            codeId: thing.rowId,
        }))?.codes.find(({ removedAt }) => removedAt === null)
        : undefined;
    /** Every type whose codes this person may change. */
    const targets = (view, company) => codes.mayChange(view, company);
    const typeLabel = (view, entityId) => view.projections.surface.payload.surfaces
        ?.find(({ surfaceRole, dataSourceQueryId }) => surfaceRole === 'record' &&
        view.projections.query.payload.queries?.some((query) => query.queryId === dataSourceQueryId &&
            query.sourceEntityId === entityId))
        ?.label?.replace(/ detail$/iu, '') ?? '';
    const engines = [
        Object.freeze({
            kind: 'addCode',
            ...common,
            async read(view, thing, { code = '' }, { filled }) {
                const { company } = thing;
                const hints = ['Put the cursor in the box and scan, or type the code.'];
                // The rows of a file ask before there is a record.
                if (!filled && !thing.recordId)
                    return { kind: 'ask', parts: [], starts: {}, hints, problem: null };
                const subject = await subjectOf(view, thing);
                if ('kind' in subject)
                    return subject;
                const { record, own } = subject;
                if (!filled)
                    return {
                        kind: 'ask',
                        parts: [{ kind: 'facts', rows: [{ label: 'Record', value: own }] }],
                        starts: {},
                        hints,
                        problem: null,
                    };
                const stands = await codes.standing(view, company, record, code);
                if (stands.standing === 'here')
                    return {
                        kind: 'nothing',
                        says: 'This code is on this record already. Nothing was changed.',
                    };
                if (stands.standing !== 'free') {
                    const [on] = stands.standing === 'taken'
                        ? await codes.find(view, company, code)
                        : [];
                    const there = on && (await called(view, company, on, true));
                    if (there && on.recordId === record.recordId)
                        return {
                            ...refused(stands.standing, there),
                            sentence: `This code is on ${[there.label, on.trackingNumber].filter(Boolean).join(', ')} already. Nothing was changed. Take it off there first.`,
                        };
                    return there
                        ? {
                            ...refused(stands.standing, there),
                            sentence: (await codes.mayChange(view, company, there.entityId))
                                .length
                                ? 'This code is on another record already. Nothing was changed. Open that record: there it can be moved here, or taken off.'
                                : 'This code is on another record already. Nothing was changed. Ask somebody who may change that record to move it here.',
                        }
                        : refused(stands.standing);
                }
                const other = await codes.numberOf(view, company, record, code);
                if (other)
                    return refused('numberOf', (await called(view, company, other, true)) ?? undefined);
                const was = stands.was && stands.was.recordId !== record.recordId
                    ? await called(view, company, stands.was, true)
                    : null;
                const until = was && wallDay(stands.was.until, stands.zone);
                return {
                    kind: 'review',
                    parts: [
                        {
                            kind: 'facts',
                            rows: [
                                { label: 'Code', value: code },
                                { label: 'Record', value: own },
                                ...(was
                                    ? [{ label: `Was, until ${until}, on`, value: was }]
                                    : []),
                            ],
                        },
                        { kind: 'follows', sentences: [FOUND_BY] },
                    ],
                    locks: null,
                    agreed: {
                        record: own.label,
                        code,
                        was: was ? [was.recordId, until] : null,
                    },
                    run: ({ requestKey }) => running(async () => {
                        await codes.add(view, company, record, code, requestKey);
                        return {
                            kind: 'done',
                            says: [`${code} is on ${own.label} now.`],
                        };
                    }),
                };
            },
        }),
        Object.freeze({
            kind: 'makeCode',
            ...common,
            may: async (view, thing) => (await mayChange(view, thing)).some(({ makes }) => makes),
            async read(view, thing) {
                const { company } = thing;
                const subject = await subjectOf(view, thing);
                if ('kind' in subject)
                    return subject;
                const { record, own } = subject;
                const has = await codes.codesOf(view, company, record);
                if (!has)
                    return refused('notFound');
                const part = record.trackingNumber ?? null;
                const live = has.codes.filter(({ removedAt, trackingNumber }) => !removedAt && trackingNumber === part).length;
                // Goods of one batch may have come in twice: one code is enough.
                if (part && live)
                    return refused('has');
                return {
                    kind: 'review',
                    parts: [
                        {
                            kind: 'facts',
                            rows: [
                                { label: 'Record', value: own },
                                {
                                    label: 'Codes it has now',
                                    // Its own stand first: more of a unit is not more of it.
                                    value: `${String(live)}${has.more && live === has.codes.length ? ' or more' : ''}`,
                                },
                            ],
                        },
                        {
                            kind: 'follows',
                            sentences: [
                                'A new code of ten letters and digits is made and put on this record.',
                                FOUND_BY,
                            ],
                        },
                    ],
                    locks: null,
                    agreed: { record: own.label },
                    run: ({ requestKey }) => running(async () => ({
                        kind: 'done',
                        says: [
                            `${await codes.make(view, company, record, requestKey)} was made and is on ${own.label} now.`,
                        ],
                    })),
                };
            },
        }),
        Object.freeze({
            kind: 'takeOffCode',
            ...common,
            async read(view, thing) {
                const { company } = thing;
                const record = recordOf(thing);
                const own = await called(view, company, record, true);
                if (!own)
                    return refused('notFound');
                const one = await codeOf(view, thing);
                if (!one)
                    return refused('gone');
                return {
                    kind: 'review',
                    parts: [
                        {
                            kind: 'facts',
                            rows: [
                                { label: 'Code', value: one.code },
                                { label: 'Record', value: own },
                                ...(one.trackingNumber
                                    ? [{ label: 'Batch or unit', value: one.trackingNumber }]
                                    : []),
                            ],
                        },
                        {
                            kind: 'follows',
                            sentences: [
                                'Scanning or typing this code finds nothing from then on, and it can go on another record.',
                                'A label that is still stuck on the thing stays there: take it off too.',
                            ],
                        },
                    ],
                    locks: null,
                    agreed: { record: own.label, code: one.codeId },
                    run: ({ requestKey }) => running(async () => (await codes.takeOff(view, company, { ...record, trackingNumber: one.trackingNumber }, one.codeId, requestKey))
                        ? {
                            kind: 'done',
                            says: [`${one.code} is off ${own.label} now.`],
                        }
                        : refused('gone')),
                };
            },
        }),
        Object.freeze({
            kind: 'moveCode',
            ...common,
            async read(view, thing, { to = '' }, { filled, search, }) {
                const { company } = thing;
                const record = recordOf(thing);
                const own = await called(view, company, record, true);
                if (!own)
                    return refused('notFound');
                const one = await codeOf(view, thing);
                if (!one)
                    return refused('gone');
                if (one.trackingNumber !== null)
                    return refused('ofPart');
                const types = await targets(view, company);
                if (!filled) {
                    const choices = [];
                    const looked = search.to?.trim();
                    // The label of the other record may be scanned as well.
                    for (const one of looked
                        ? (await recordsNamed({ view, company, queries: queryGateway, codes }, looked)).records
                        : [])
                        if (one.recordId !== record.recordId &&
                            types.some(({ entityId }) => entityId === one.entityId))
                            choices.push({
                                id: one.recordId,
                                label: `${typeLabel(view, one.entityId)}: ${one.label ?? 'without a name'}`,
                            });
                    for (const { entityId } of types)
                        for (const found of await recordChoices(queryGateway, view, entityId, looked ? [looked] : [], [], company))
                            if (found.id !== record.recordId &&
                                !choices.some(({ id }) => id === found.id))
                                choices.push({
                                    id: found.id,
                                    label: `${typeLabel(view, entityId)}: ${found.label}`,
                                });
                    if (to && !choices.some(({ id }) => id === to))
                        for (const { entityId } of types) {
                            const chosen = await called(view, company, {
                                entityId,
                                recordId: to,
                            });
                            if (!chosen)
                                continue;
                            choices.push({
                                id: to,
                                label: `${typeLabel(view, entityId)}: ${chosen.label}`,
                            });
                            break;
                        }
                    return {
                        kind: 'ask',
                        parts: [
                            {
                                kind: 'facts',
                                rows: [
                                    { label: 'Code', value: one.code },
                                    { label: 'Is on', value: own },
                                ],
                            },
                        ],
                        starts: {},
                        choices: { to: choices },
                        hints: ['Not in the list? Type a part of its name and search.'],
                        problem: null,
                    };
                }
                if (to === record.recordId)
                    return refused('same');
                let other = null;
                for (const { entityId } of types) {
                    other = await called(view, company, { entityId, recordId: to });
                    if (other)
                        break;
                }
                if (!other)
                    return refused('notTo');
                const target = other;
                // As for a code that is put on: one text names one record.
                const named = await codes.numberOf(view, company, target, one.code);
                if (named && named.recordId !== record.recordId)
                    return refused('numberOf', (await called(view, company, named, true)) ?? undefined);
                return {
                    kind: 'review',
                    parts: [
                        { kind: 'facts', rows: [{ label: 'Code', value: one.code }] },
                        {
                            kind: 'changes',
                            rows: [{ label: 'It is on', now: own, becomes: target }],
                        },
                        {
                            kind: 'follows',
                            sentences: [
                                'Scanning or typing this code finds the other record from then on.',
                            ],
                        },
                    ],
                    locks: null,
                    agreed: {
                        code: one.codeId,
                        from: own.label,
                        to: [target.entityId, target.recordId, target.label],
                    },
                    run: ({ requestKey }) => running(async () => {
                        await codes.move(view, company, record, one.codeId, target, requestKey);
                        return {
                            kind: 'done',
                            says: [
                                `${one.code} went from ${own.label} to ${target.label}.`,
                            ],
                        };
                    }),
                };
            },
        }),
    ];
    return engines.map((engine) => ({ ...engine, read: reading(engine.read) }));
}
