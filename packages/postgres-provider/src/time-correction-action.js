/**
 * CLOCK-FIX-1, behind the catalogue since BUTTON-ACTS-1: a person named for it
 * corrects or removes one time entry. The entry is read as this person's own
 * Time list shows it, and `platform.time_apply` decides again under its locks,
 * the right and the version of the entry with it.
 */
import { clockAsksOf } from '../../canonical-model/src/clock-asks.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION, } from '../../runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION, SemanticQueryPolicyDeniedError, } from '../../runtime/src/semantic-query-gateway.js';
import { correctedRecordWords, correctionWords, correctTimeOperation, designOf, entityWords, readTimeCorrection, timeClockSentence, timeEntriesQuery, timeSpanWords, wallMinute, } from '../../runtime/src/time-words.js';
const NOT_HERE = { kind: 'refused', reason: 'notFound' };
/** The entry and its record, as this person may read them. */
export async function timeEntryOf(queryGateway, view, thing) {
    const query = timeEntriesQuery(view, thing.entityId);
    const metric = query?.readModel?.resultFields.entries;
    const scope = query?.legalEntityScope;
    if (!query || !metric || (scope && !thing.company))
        return null;
    const read = await queryGateway
        .invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
            recordId: thing.recordId,
            ...(scope &&
                thing.company && {
                [scope.operand.parameterId]: scope.cardinality === 'exactlyOne'
                    ? thing.company
                    : [thing.company],
            }),
        },
    })
        .catch((error) => {
        if (error instanceof SemanticQueryPolicyDeniedError)
            return null;
        throw error;
    });
    const values = read?.records[0]?.values;
    const rows = values?.[metric];
    const row = Array.isArray(rows)
        ? rows.find(({ entryId }) => entryId === thing.rowId)
        : undefined;
    return row && values ? { row, values } : null;
}
export function timeCorrectionEngine(act, options) {
    const entryOf = (view, thing) => timeEntryOf(options.queryGateway, view, thing);
    return Object.freeze({
        kind: act === 'correct' ? 'correctTime' : 'removeTime',
        // The operation it rests on is the whole right: it is given by name, and
        // asked here in the record's company, whatever the button names.
        may: async (view, thing) => {
            const operation = correctTimeOperation(view, thing.entityId);
            return (operation !== undefined &&
                (await options.operationGateway.previewTaskEligibility(view, [operation.operationId], thing.company)) === 'eligible');
        },
        async read(view, thing, values, { filled }) {
            const operation = correctTimeOperation(view, thing.entityId);
            const found = operation ? await entryOf(view, thing) : null;
            if (!operation || !found)
                return NOT_HERE;
            const { row } = found;
            // TIME-RULES-1: nothing of approved hours changes.
            if (row.approved)
                return {
                    kind: 'refused',
                    reason: 'refused',
                    sentence: timeClockSentence('timeClock.hoursApproved', {
                        name: null,
                        approved: { ...row.approved, zone: row.zone },
                    }),
                };
            if (act === 'remove' && row.state === 'open')
                return { kind: 'refused', reason: 'running' };
            const starts = {
                startedAt: wallMinute(row.startedAt, row.zone),
                endedAt: row.endedAt ? wallMinute(row.endedAt, row.zone) : '',
            };
            const { form, problem } = readTimeCorrection(row, { ...values, act });
            if (!filled || problem)
                return {
                    kind: 'ask',
                    parts: [
                        {
                            kind: 'facts',
                            rows: [
                                { label: 'Who', value: row.personName },
                                {
                                    label: 'Recorded',
                                    value: timeSpanWords(row.startedAt, row.endedAt, row.zone, row.seconds),
                                },
                            ],
                        },
                    ],
                    starts,
                    hints: act === 'correct' && row.zone
                        ? [`Times are in ${row.zone}, the business calendar.`]
                        : [],
                    problem: filled ? problem : null,
                };
            const about = correctedRecordWords(view, thing.entityId, found.values);
            const { was, now, notes } = correctionWords(row, form, about, clockAsksOf(designOf(view), thing.entityId)?.breaks?.rule ?? null);
            return {
                kind: 'review',
                parts: [
                    {
                        kind: 'facts',
                        rows: [
                            { label: 'Who', value: row.personName },
                            { label: 'Reason', value: form.reason },
                        ],
                    },
                    {
                        kind: 'changes',
                        rows: [{ label: 'Time', now: was, becomes: now }],
                    },
                    { kind: 'follows', sentences: notes },
                ],
                // `time_apply` also holds the person whose time it is, found under the
                // record: that cannot be said beforehand.
                locks: null,
                agreed: {
                    entry: [row.entryId, String(row.revision)],
                    was,
                    now,
                    notes: [...notes],
                },
                run: async ({ requestKey }) => {
                    try {
                        const done = await options.operationGateway.invoke(view, {
                            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                            operationId: operation.operationId,
                            input: {
                                recordId: thing.recordId,
                                arguments: {
                                    act: form.act,
                                    entryId: row.entryId,
                                    entryRevision: row.revision,
                                    reason: form.reason,
                                    ...(act === 'correct' && {
                                        startedAt: form.startedAt,
                                        endedAt: form.endedAt,
                                    }),
                                },
                            },
                            idempotencyKey: requestKey,
                            confirmationGrant: null,
                        }, options.mediation.issueInvocation(view, 'UI', thing.company ?? undefined));
                        return done.outcome === 'succeeded'
                            ? {
                                kind: 'done',
                                says: [
                                    act === 'correct'
                                        ? `The time of ${row.personName} is ${now} now.`
                                        : `The time of ${row.personName}, ${was}, counts nowhere any more.`,
                                ],
                            }
                            : NOT_HERE;
                    }
                    catch (error) {
                        // The writer's own reason, in words.
                        if (error instanceof Error &&
                            /^(?:timeClock|worker)\.[A-Za-z]+$/u.test(error.message))
                            return {
                                kind: 'refused',
                                reason: error.message === 'timeClock.entryChanged'
                                    ? 'changed'
                                    : 'refused',
                                sentence: timeClockSentence(error.message, {
                                    name: null,
                                    typeLabel: entityWords(thing.entityId),
                                    approved: error
                                        .said,
                                }),
                            };
                        throw error;
                    }
                },
            };
        },
        did: async (view, thing, requestKey) => {
            const { operationId } = correctTimeOperation(view, thing.entityId);
            if (!(await options.receipts(view, [operationId], requestKey)))
                return null;
            if (act === 'remove')
                return {
                    kind: 'done',
                    says: ['The entry counts nowhere any more.'],
                };
            // An entry that cannot be read now is not said to be anything.
            const found = await entryOf(view, thing);
            return {
                kind: 'done',
                says: found
                    ? [
                        `The time of ${found.row.personName} is ${timeSpanWords(found.row.startedAt, found.row.endedAt, found.row.zone, found.row.seconds)} now.`,
                    ]
                    : [],
            };
        },
    });
}
