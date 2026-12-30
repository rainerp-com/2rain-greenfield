/**
 * LINK-SET-LATER S3 and MOVE-IN-BOOKS-1, behind the catalogue since
 * BUTTON-ACTS-2: a link of a saved record goes to another one. What may change
 * and what follows is the write's own answer, made in a rehearsal
 * (`link-change-gateway.ts`); here it is put into the general parts. The link
 * that says where a booked record that is stock sits is one more such link: its
 * write asks the stock and the bookings, and moves nothing.
 */
import { randomUUID } from 'node:crypto';
import { changeableLinks } from '../../canonical-model/src/link-set.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog, SEMANTIC_OPERATION_REQUEST_VERSION, } from '../../runtime/src/semantic-operation-gateway.js';
import { registeredSemanticQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, } from '../../runtime/src/semantic-query-gateway.js';
import { entityWords } from '../../runtime/src/time-words.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import { designWords } from './design-words.js';
import { LINK_SET_REFUSALS, ModuleRuntimeInterpreterError, } from './module-runtime-interpreter.js';
import { recordChoices } from './record-choices.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { rehearseConfirmedSteps } from './record-writer-transaction.js';
import { withoutReadSnapshot, withTrustedRequestTransaction, } from './request-context.js';
const EMPTY = 'empty';
/** More are found by typing more of the name. */
const MOST_CHOICES = 20;
const lower = (label) => /^[A-Z][a-z]/u.test(label)
    ? label.charAt(0).toLowerCase() + label.slice(1)
    : label;
const count = (many, one, more) => many === 1 ? `1 ${one}` : `${String(many)} ${more}`;
/** What stands on the record, and the way out of it. A record is named only
 * where the person may open it (`what` is null where not). */
const RESTS = {
    from: (what, own) => what
        ? [
            'It was made from ',
            what,
            `, for the one named there. Cancel this ${own} and make it from the right one.`,
        ]
        : `It was made from another record, one that you may not open, for the one named there. Cancel this ${own} and make it from the right one.`,
    named: (what, own) => what
        ? [
            what,
            ` belongs to it and names the same one as now. Change, cancel or archive that one first, or leave this ${own} and make a new one.`,
        ]
        : 'Another record belongs to it and names the same one as now, one that you may not open. Somebody who may has to change or cancel it first.',
    made: (what, own) => what
        ? [
            what,
            ` was made from it. Cancel or archive that one first, or leave this ${own} and make a new one.`,
        ]
        : `Another record was made from it, one that you may not open. Somebody who may has to cancel it first, or leave this ${own} and make a new one.`,
    drafted: (what) => what
        ? [
            what,
            ' is drafted from it. Take its lines off or archive the draft first, then change this and bill it again.',
        ]
        : 'A bill is drafted from it, one that you may not open. Somebody who may has to archive that draft first.',
    billed: (what, own) => what
        ? [
            'It is billed on ',
            what,
            `. Void that bill first; then change this and bill it again. If the bill cannot be voided any more, cancel this ${own} and make a new one.`,
        ]
        : 'It is billed. Somebody who may see the bill has to void it first.',
    paid: (what) => what
        ? ['Money is held for it: ', what, '. Give it back or void it first.']
        : 'Money is held for it. Somebody who may see it has to give it back or void it first.',
    paying: (what) => what
        ? [
            'Money is about to be held for it: ',
            what,
            ' is a draft. Archive that draft first.',
        ]
        : 'Money is about to be held for it. Somebody who may see that draft has to archive it first.',
    posted: (_what, own) => `It stands in the books. Take the posting back first, or make a new ${own}.`,
    sent: (_what, own) => `It was sent by email already. Cancel this ${own} and make a new one.`,
    signed: (_what, own) => `The customer signed or approved it. Void the signature first, or cancel this ${own} and make a new one.`,
    booked: () => 'Something is booked for it. Cancel the booking first.',
    out: () => 'Something is out on it now. Take it back first; what was used until then belongs to the one it names now.',
    used: (_what, own) => `It was booked and used, and whoever had it owes for it: that is not billed yet. Bill it first, to the one it names now, and make a new ${own} for the other one.`,
    held: (what) => what
        ? [what, ' is held for it. Let it go first.']
        : 'Something is held for it, that you may not open. It has to be let go first.',
    taken: (what, own) => what
        ? [
            'Goods went out for it: ',
            what,
            `. Take them back first, or leave this ${own} and make a new one.`,
        ]
        : `Goods went out for it. They have to come back first, or leave this ${own} and make a new one.`,
    counted: (what, own) => what
        ? [
            'It is counted on ',
            what,
            `. Take that one back first, or leave this ${own} and make a new one.`,
        ]
        : `Another document counts what was delivered or came in for it, one that you may not open. Somebody who may has to take it back first, or leave this ${own} and make a new one.`,
    waiting: (what) => what
        ? [
            'Goods are about to go out for it: ',
            what,
            ' waits to be confirmed. Discard it first.',
        ]
        : 'Goods are about to go out for it. That slip has to be discarded first.',
    kept: () => 'Stock is kept for it. Let that stock go first.',
};
/** What a person has to know before the yes, a sentence each. */
function notesOf(seen, own, label) {
    return [
        ...(seen.more
            ? ['You may not see everything that follows this change.']
            : []),
        ...seen.followers,
        ...seen.opensFor.map((relationId) => `Who may open this ${own} goes by ${lower(label(relationId))}: whoever sees only their own records may lose it or get it with this change.`),
        ...(seen.stops ? [stopping(seen.stops)] : []),
        ...(seen.papers
            ? [
                `${count(seen.papers, 'paper was made for the one it names now. It stays here, but no customer link shows it any more', 'papers were made for the one it names now. They stay here, but no customer link shows them any more')}. Make a new one afterwards.`,
            ]
            : []),
        ...(seen.waits
            ? [
                `${count(seen.waits, 'approval that was not used yet falls', 'approvals that were not used yet fall')} away. Ask for it again.`,
            ]
            : []),
        ...(seen.agreed
            ? [
                'An approval brought it to the stage it is in. It stays approved, now for the new one.',
            ]
            : []),
        ...(seen.billed
            ? [
                'Days to pay and tax are worked out for the new one when it is billed.',
            ]
            : []),
        'What a person typed stays as it is.',
    ];
}
const stopping = (many) => `${count(many, 'open customer link of this record stops', 'open customer links of this record stop')} working. Send a new one afterwards.`;
/** What the engine needs back at the yes; the write compares all of it again
 * (`agreedLinkChange`), so nothing here is believed. */
const readProof = (proof) => {
    try {
        const value = JSON.parse(proof ?? '');
        const all = (list) => Array.isArray(list) && list.every((one) => typeof one === 'string');
        return value &&
            typeof value.token === 'string' &&
            typeof value.digest === 'string' &&
            typeof value.revision === 'number' &&
            all(value.follows) &&
            all(value.takes)
            ? value
            : null;
    }
    catch {
        return null;
    }
};
export function changeLinkEngine(options) {
    const { links, operationGateway, mediation, queryGateway } = options;
    /** The one operation of a type that changes where it sits. A place the owner
     * says may change later is a link like any other. */
    const placeOf = (view, entityId) => {
        const { payload } = view.projections.operation;
        const found = changeableLinks(payload).find((one) => one.place && one.entityId === entityId);
        const operation = found &&
            parsePinnedOperationCatalog(payload).find((op) => op.operationId === found.operationId);
        return found && operation
            ? { ...found, readBackQueryId: operation.readBackQueryId }
            : null;
    };
    const mayPlace = async (view, { operationId }, company) => (await operationGateway.previewTaskEligibility(view, [operationId], company)) === 'eligible';
    /** The record as the place's own read answers; null: not theirs to open. */
    const placed = async (view, { readBackQueryId, relationId }, thing) => {
        const query = registeredSemanticQueryFromPinnedView(view, readBackQueryId);
        const scope = query?.legalEntityScope;
        if (!query || (scope && !thing.company))
            return null;
        const read = await queryGateway
            .invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: query.queryId,
            arguments: {
                recordId: thing.recordId,
                relationTargets: [relationId],
                ...(scope && {
                    [scope.operand.parameterId]: scope.cardinality === 'exactlyOne'
                        ? thing.company
                        : [thing.company],
                }),
            },
        })
            .catch((error) => {
            if (uncertainFailure(error))
                throw error;
            return null;
        });
        const record = read?.records.find((one) => one.recordId === thing.recordId);
        return record && !record.archived
            ? {
                revision: record.revision,
                now: record.relationLabels?.[relationId]?.recordId ?? null,
            }
            : null;
    };
    const changeable = async (view, thing) => {
        const found = await links.offered(view, {
            entityId: thing.entityId,
            recordId: thing.recordId,
            company: thing.company,
        });
        if (!found)
            return null;
        const place = placeOf(view, thing.entityId);
        if (!place || !(await mayPlace(view, place, thing.company)))
            return found;
        const at = await placed(view, place, thing);
        return at
            ? [...found, { relationId: place.relationId, now: at.now, place }]
            : null;
    };
    const named = async (view, entityId, recordId, company) => ({
        entityId,
        recordId,
        label: (await readRecordLabels(queryGateway, view, entityId, [recordId], company ?? '', true)).get(recordId),
    });
    const refusalOf = (answer, words, link) => {
        if (answer.reason === 'moved')
            return { kind: 'refused', reason: 'changed' };
        if (answer.reason === 'said')
            return {
                kind: 'refused',
                reason: 'said',
                ...(answer.sentence && { sentence: answer.sentence }),
            };
        if (answer.reason !== 'rests')
            return { kind: 'refused', reason: answer.reason };
        return {
            kind: 'refused',
            reason: 'rests',
            sentence: `${link} cannot be changed now. Nothing was changed.`,
            parts: [
                {
                    kind: 'follows',
                    title: 'What stands on it',
                    sentences: (answer.rests ?? []).map(({ how, entityId, record }) => {
                        const what = entityId && record
                            ? {
                                entityId,
                                recordId: record.recordId,
                                label: `${entityWords(entityId)} ${record.label}`,
                            }
                            : null;
                        return (RESTS[how] ?? RESTS.made)(what, lower(words.own));
                    }),
                },
            ],
        };
    };
    /** The rehearsed change of a link, as parts to read and one yes. */
    const changing = (view, ask, seen, words) => {
        const { about } = seen;
        const link = words.link(ask.relationId);
        const record = about.record;
        const side = (one) => one ? { entityId: about.targetEntityId, ...one } : EMPTY;
        const parts = [
            { kind: 'facts', rows: [{ label: words.own, value: record }] },
            {
                kind: 'changes',
                rows: [{ label: link, now: side(about.from), becomes: side(seen.to) }],
            },
            ...(seen.changes
                ? [
                    {
                        kind: 'recordChanges',
                        zone: seen.changes.zone,
                        changes: seen.changes.changes,
                    },
                ]
                : []),
            ...(seen.suggested.length
                ? [
                    {
                        kind: 'follows',
                        title: 'Suggested with it',
                        sentences: seen.suggested.map((one) => `${words.link(one.relationId)}: ${one.from?.label ?? EMPTY}, and for the new one ${one.to.label}. ${one.closed
                            ? 'It stays as it is: it cannot change with this, or you may not change it.'
                            : one.taken
                                ? 'Your yes changes it too.'
                                : 'It stays as it is.'}`),
                    },
                ]
                : []),
            {
                kind: 'follows',
                sentences: notesOf(seen, lower(words.own), words.link),
            },
            ...(seen.stays.length
                ? [
                    {
                        kind: 'follows',
                        title: 'What stays',
                        sentences: [
                            'Check that these still fit. Each is changed by itself.',
                            ...seen.stays.map((one) => `${words.link(one.relationId)}: ${one.now.label}`),
                        ],
                    },
                ]
                : []),
        ];
        return {
            kind: 'review',
            parts,
            // Only what stands on the page. That the write does the same again, with
            // what this person may not see, is compared by its seal, from which
            // nobody can work out what is hidden.
            agreed: JSON.parse(JSON.stringify([
                seen.confirmation.revision,
                ask,
                parts.map((part) => part.kind === 'recordChanges'
                    ? part.changes.map(({ line, what }) => [line ?? null, what])
                    : part),
            ])),
            // What follows is known only once it runs.
            locks: null,
            proof: () => JSON.stringify(seen.confirmation),
            run: async ({ proof, requestKey }) => {
                const confirmation = readProof(proof);
                if (!confirmation)
                    return { kind: 'refused', reason: 'changed' };
                const done = await links.confirm(view, {
                    ...ask,
                    ...confirmation,
                    requestKey,
                });
                if (done.kind !== 'changed')
                    return done.kind === 'refused'
                        ? refusalOf(done, words, link)
                        : { kind: 'refused', reason: 'changed' };
                return {
                    kind: 'done',
                    says: [
                        `${link} of ${done.about.record.label} is ${done.to?.label ?? EMPTY} now.`,
                    ],
                    made: [record],
                };
            },
        };
    };
    /** Where it sits: the write asks its stock and bookings, and moves none. */
    const placing = async (view, thing, place, to, targetEntityId, words) => {
        const at = await placed(view, place, thing);
        if (!at)
            return { kind: 'refused', reason: 'notFound' };
        if (at.now === to)
            return { kind: 'refused', reason: 'already' };
        const goes = await named(view, targetEntityId, to, thing.company);
        if (goes.label === UNOPENABLE_RECORD)
            return {
                kind: 'refused',
                reason: 'said',
                sentence: LINK_SET_REFUSALS.unavailable.message,
            };
        const from = at.now
            ? await named(view, targetEntityId, at.now, thing.company)
            : EMPTY;
        const record = await named(view, thing.entityId, thing.recordId, thing.company);
        const stops = await openCustomerLinks(view, thing, place.relationId);
        const link = words.link(place.relationId);
        const input = {
            recordId: thing.recordId,
            expectedRevision: at.revision,
            target: to,
        };
        const write = (grant, key) => operationGateway.invoke(view, {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: place.operationId,
            input,
            confirmationGrant: grant,
            idempotencyKey: key,
        }, mediation.issueInvocation(view, 'UI', thing.company ?? undefined));
        // The write itself says whether its stock is there and nothing is booked,
        // under its own locks; what it wrote is undone.
        try {
            const key = randomUUID();
            await withoutReadSnapshot(() => rehearseConfirmedSteps(options.pool, trustedContextForRequestRuntimeView(view), key, () => write(mediation.issueOrdinaryGrant(view, place.operationId, input), key)));
        }
        catch (error) {
            const why = placeRefusal(error);
            if (why)
                return why;
            throw error;
        }
        return {
            kind: 'review',
            parts: [
                { kind: 'facts', rows: [{ label: words.own, value: record }] },
                { kind: 'changes', rows: [{ label: link, now: from, becomes: goes }] },
                {
                    kind: 'follows',
                    sentences: [
                        'No stock moves: its stock has to be there already. Move it with a stock transfer first.',
                        ...(stops ? [stopping(stops)] : []),
                    ],
                },
            ],
            agreed: { ...input, from: at.now, stops },
            locks: [
                {
                    kind: 'record',
                    entityId: thing.entityId,
                    recordId: thing.recordId,
                },
            ],
            proof: () => mediation.issueOrdinaryGrant(view, place.operationId, input),
            run: async ({ proof, requestKey }) => {
                if (proof === null)
                    return { kind: 'refused', reason: 'changed' };
                await mediation.resolveConfirmationGrant(view, proof);
                try {
                    await write(proof, requestKey);
                }
                catch (error) {
                    const why = placeRefusal(error);
                    if (why)
                        return why;
                    throw error;
                }
                return {
                    kind: 'done',
                    says: [`${link} of ${record.label} is ${goes.label} now.`],
                    made: [record],
                };
            },
        };
    };
    /** Open customer links that a change of this link stops (0140). */
    const openCustomerLinks = async (view, thing, relationId) => thing.company === null
        ? 0
        : withTrustedRequestTransaction(options.pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT platform.contact_open_link_count($1,$2,$3,$4) AS count', [thing.company, thing.entityId, thing.recordId, relationId])).rows[0]?.count ?? 0, 'read committed');
    const targetOf = async (view, relationId) => (await options.storage(view.release.releaseId))?.relations.find((one) => one.relationId === relationId);
    const read = async (view, thing, answers, given) => {
        const words = designWords(view, thing.entityId);
        const all = await changeable(view, thing);
        if (!all)
            return { kind: 'refused', reason: 'notFound' };
        if (!all.length)
            return { kind: 'refused', reason: 'stage' };
        const chosen = all.find(({ relationId }) => relationId === answers.link) ??
            (all.length === 1 && !answers.link ? all[0] : undefined);
        const empty = answers.empty === 'yes';
        const to = answers.to || null;
        const relation = chosen && (await targetOf(view, chosen.relationId));
        if (answers.link && (!chosen || !relation))
            return { kind: 'refused', reason: 'unavailable' };
        const problem = !given.filled
            ? null
            : !chosen
                ? 'Say which link it is.'
                : to && empty
                    ? 'Say which one it should be, or that it is left empty, not both.'
                    : !to && !empty
                        ? relation?.relationColumn.nullable
                            ? 'Say which one it should be, or that it is left empty.'
                            : 'Say which one it should be.'
                        : empty && (chosen.place || !relation?.relationColumn.nullable)
                            ? `${words.link(chosen.relationId)} is never empty. Say which one it should be.`
                            : null;
        if (!given.filled || problem) {
            const now = chosen?.now && relation
                ? await named(view, relation.targetEntityId, chosen.now, thing.company)
                : EMPTY;
            // The one that was chosen stays offered when something else is searched.
            const offered = relation
                ? (await recordChoices(queryGateway, view, relation.targetEntityId, [given.search.to ?? ''], to ? [to] : [], thing.company, MOST_CHOICES)).filter(({ id }) => id !== chosen.now && id !== thing.recordId)
                : [];
            return {
                kind: 'ask',
                parts: [
                    {
                        kind: 'facts',
                        rows: [
                            {
                                label: words.own,
                                value: await named(view, thing.entityId, thing.recordId, thing.company),
                            },
                            ...(chosen
                                ? [
                                    {
                                        label: `${words.link(chosen.relationId)} now`,
                                        value: now,
                                    },
                                ]
                                : []),
                        ],
                    },
                ],
                starts: {
                    ...(all.length === 1 && { link: all[0].relationId }),
                    others: 'yes',
                },
                choices: {
                    link: all.map(({ relationId }) => ({
                        id: relationId,
                        label: words.link(relationId),
                    })),
                    to: offered,
                },
                hints: [
                    ...(offered.length >= MOST_CHOICES - 1
                        ? ['There are more. Search to find another one.']
                        : []),
                    ...(relation && !offered.length
                        ? ['No other one that you may choose matches.']
                        : []),
                ],
                problem,
            };
        }
        if (chosen.place)
            return placing(view, thing, chosen.place, to, relation.targetEntityId, words);
        const ask = {
            entityId: thing.entityId,
            recordId: thing.recordId,
            relationId: chosen.relationId,
            company: thing.company,
            to: empty ? null : to,
            ...(answers.others === 'no' && { leave: true }),
        };
        const seen = await links.preview(view, ask);
        return seen.kind === 'preview'
            ? changing(view, ask, seen, words)
            : seen.kind === 'refused'
                ? refusalOf(seen, words, words.link(ask.relationId))
                : { kind: 'refused', reason: 'unavailable' };
    };
    return Object.freeze({
        kind: 'changeLink',
        may: async (view, thing, answers) => {
            // Who may change one link may not change every other: the one answered.
            const place = placeOf(view, thing.entityId);
            return ((await links.may(view, thing.entityId, thing.company, answers.link || undefined)) ||
                (place !== null &&
                    (!answers.link || answers.link === place.relationId) &&
                    (await mayPlace(view, place, thing.company))));
        },
        /** No button where no link can change at this stage. */
        there: async (view, thing) => (await changeable(view, thing))?.length ? {} : null,
        read,
        did: async (view, thing, requestKey) => {
            const entityId = thing.entityId;
            const sets = changeableLinks(view.projections.operation.payload).flatMap((one) => (one.entityId === entityId ? [one.operationId] : []));
            return sets.length && (await options.receipts(view, sets, requestKey))
                ? {
                    kind: 'done',
                    says: ['The link was changed.'],
                    made: [await named(view, entityId, thing.recordId, thing.company)],
                }
                : null;
        },
    });
}
/** Why a place cannot change, in the write's own words, which name no record. */
function placeRefusal(error) {
    for (let e = error, depth = 0; e && depth < 5; depth++) {
        if (e instanceof ModuleRuntimeInterpreterError) {
            if (e.code === 'MODULE_REVISION_CONFLICT')
                return { kind: 'refused', reason: 'changed' };
            return e.code.startsWith('MODULE_LINK_SET_') || e.message.includes(' ')
                ? {
                    kind: 'refused',
                    reason: 'said',
                    sentence: e.message.replace(`${e.code}: `, ''),
                }
                : null;
        }
        e = e.cause;
    }
    return null;
}
