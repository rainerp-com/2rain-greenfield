/**
 * BOM-1 behind the catalogue since BUTTON-ACTS-2: a record's lines are added
 * from the lines of the record one of its links names. Which rows, how much of
 * each and that the same ones are never added twice is the fill's own
 * (`previewLineFill`, `previewDigest`); here they stand as a table to read.
 */
import { randomUUID } from 'node:crypto';
import { LineFillRefusal, } from '../../canonical-model/src/line-fill.js';
import { RecordFollowsRefusal, RecordFollowsReview, } from '../../runtime/src/record-follows.js';
import { parsePinnedOperationCatalog, SEMANTIC_OPERATION_REQUEST_VERSION, } from '../../runtime/src/semantic-operation-gateway.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import { designWords } from './design-words.js';
import { readRecordLabels } from './record-labels.js';
import { stepRecord } from './step-record.js';
/** What the press said of records it left alone. */
const saidBy = (result) => {
    const notes = result
        ?.notes;
    return Array.isArray(notes)
        ? notes.filter((one) => typeof one === 'string')
        : [];
};
/** A refusal of the fill, or of a record that has to follow it; null raises. */
function refusalOf(error) {
    for (let e = error, depth = 0; e && depth < 5; depth++) {
        if (e instanceof LineFillRefusal)
            return { kind: 'refused', reason: e.code.replace(/^lineFill\./u, '') };
        if (e instanceof RecordFollowsReview)
            return { kind: 'refused', reason: 'stalePreview' };
        if (e instanceof RecordFollowsRefusal)
            return { kind: 'refused', reason: 'follows', sentence: e.sentence };
        e = e.cause;
    }
    return null;
}
export function fillLinesEngine(options) {
    const { operationGateway, mediation, queryGateway } = options;
    const fillsOf = (view, entityId) => parsePinnedOperationCatalog(view.projections.operation.payload).flatMap((op) => op.lifecycle === 'active' &&
        'lineFill' in op &&
        op.lineFill?.targetEntity === entityId
        ? [op.lineFill]
        : []);
    const may = async (view, { id }, company) => (await operationGateway.previewTaskEligibility(view, [id], company)) ===
        'eligible';
    /** The fills this person may press at the stage the record is in, and the
     * record each would read; null: the record is not theirs to open. */
    const standing = async (view, thing) => {
        const found = [];
        for (const fill of fillsOf(view, thing.entityId)) {
            if (!(await may(view, fill, thing.company)))
                continue;
            const record = await stepRecord(queryGateway, view, thing, [
                fill.sourceLink,
            ]);
            if (!record)
                return null;
            if (fill.allowedStates.some((state) => state === record.values[fill.stateField]))
                found.push({
                    fill,
                    from: record.relationLabels?.[fill.sourceLink]?.recordId ?? null,
                });
        }
        return found;
    };
    const named = async (view, entityId, ids, company) => new Map([
        ...(await readRecordLabels(queryGateway, view, entityId, ids, company ?? '', true)),
    ].map(([recordId, label]) => [recordId, { entityId, recordId, label }]));
    /** The rows as they will stand on the record, each in its own column. */
    const tableOf = async (view, thing, fill, preview) => {
        const words = designWords(view, thing.entityId);
        const relations = (await options.storage(view.release.releaseId))?.relations ?? [];
        const filled = [...fill.map, ...(fill.amounts ?? [])];
        const names = new Map();
        for (const { to } of filled) {
            const target = relations.find(({ relationId }) => relationId === to);
            const ids = preview.rows.flatMap((row) => row.relations[to] ?? []);
            if (target && ids.length)
                for (const [id, one] of await named(view, target.targetEntityId, ids, thing.company))
                    names.set(id, one);
        }
        return {
            kind: 'table',
            title: 'Lines to add',
            columns: filled.map((one) => ({
                label: 'label' in one ? one.label : words.column(fill.targetLines, one.to),
                ...(('scaled' in one ? one.scaled : true) && {
                    figures: true,
                }),
            })),
            rows: preview.rows.map((row) => filled.map(({ to }) => {
                const linked = row.relations[to];
                return linked
                    ? (names.get(linked) ?? 'a record you cannot open')
                    : // SMALL-CURES-1: an amount reads as on every page.
                        words.value(to, row.values[to]);
            })),
        };
    };
    const reviewing = async (view, thing, fill, about) => {
        const { recordId, company } = thing;
        const preview = await operationGateway.previewLineFill(view, fill.id, recordId);
        const invoke = (grant, key) => ({
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: fill.id,
            idempotencyKey: key,
            confirmationGrant: grant,
            input: preview.input,
        });
        // RECORD-FOLLOWS-1: the lines may need records that follow them.
        const follows = await operationGateway
            .previewFollows(view, invoke(mediation.issueOrdinaryGrant(view, fill.id, preview.input), randomUUID()), mediation.issueInvocation(view, 'UI', company ?? undefined))
            .catch((error) => {
            if (refusalOf(error) || uncertainFailure(error))
                throw error;
            return null;
        });
        const notes = preview.notes ?? [];
        const sentences = [...notes, ...(follows?.sentences ?? [])];
        return {
            kind: 'review',
            parts: [
                about,
                await tableOf(view, thing, fill, preview),
                ...(sentences.length ? [{ kind: 'follows', sentences }] : []),
            ],
            // The rows, how much of each and the version of both records are in the
            // fill's own digest; the write compares it again under its locks.
            agreed: { fill: fill.id, input: preview.input, notes, follows },
            locks: null,
            proof: () => mediation.issueOrdinaryGrant(view, fill.id, preview.input),
            run: async ({ proof, requestKey }) => {
                if (proof === null)
                    return { kind: 'refused', reason: 'changed' };
                try {
                    const done = await operationGateway.invoke(view, invoke(proof, requestKey), mediation.issueInvocation(view, 'UI', company ?? undefined, undefined, follows?.digest));
                    if (done.outcome !== 'succeeded')
                        return { kind: 'refused', reason: 'unavailable' };
                    return {
                        kind: 'done',
                        says: [
                            `${preview.rows.length === 1 ? '1 line was' : `${String(preview.rows.length)} lines were`} added.`,
                        ],
                        left: saidBy(done.capabilityResult),
                    };
                }
                catch (error) {
                    const why = refusalOf(error);
                    if (why)
                        return why;
                    throw error;
                }
            },
        };
    };
    return Object.freeze({
        kind: 'fillLines',
        may: async (view, thing, answers) => {
            // The exact one that was answered; without an answer, any.
            for (const fill of fillsOf(view, thing.entityId))
                if ((!answers.from || answers.from === fill.id) &&
                    (await may(view, fill, thing.company)))
                    return true;
            return false;
        },
        there: async (view, thing) => (await standing(view, thing))?.length ? {} : null,
        async read(view, thing, answers, { filled }) {
            const all = await standing(view, thing);
            if (!all)
                return { kind: 'refused', reason: 'notFound' };
            if (!all.length)
                return { kind: 'refused', reason: 'stateRefused' };
            const words = designWords(view, thing.entityId);
            const chosen = all.find(({ fill }) => fill.id === answers.from) ??
                (all.length === 1 && !answers.from ? all[0] : undefined);
            if (answers.from && !chosen)
                return { kind: 'refused', reason: 'stateRefused' };
            const from = chosen?.from &&
                (await named(view, chosen.fill.sourceEntity, [chosen.from], thing.company)).get(chosen.from);
            const about = {
                kind: 'facts',
                rows: [
                    {
                        label: words.own,
                        value: (await named(view, thing.entityId, [thing.recordId], thing.company)).get(thing.recordId),
                    },
                    ...(chosen
                        ? [
                            {
                                label: words.link(chosen.fill.sourceLink),
                                value: from || 'empty',
                            },
                        ]
                        : []),
                ],
            };
            if (!filled || !chosen)
                return {
                    kind: 'ask',
                    parts: [about],
                    starts: all.length === 1 ? { from: all[0].fill.id } : {},
                    choices: {
                        from: all.map(({ fill }) => ({
                            id: fill.id,
                            label: words.link(fill.sourceLink),
                        })),
                    },
                    problem: filled ? 'Say from which one the lines come.' : null,
                };
            try {
                return await reviewing(view, thing, chosen.fill, about);
            }
            catch (error) {
                const why = refusalOf(error);
                if (why)
                    return why;
                throw error;
            }
        },
        did: async (view, thing, requestKey) => {
            const fills = fillsOf(view, thing.entityId).map(({ id }) => id);
            return fills.length && (await options.receipts(view, fills, requestKey))
                ? { kind: 'done', says: ['The lines were added.'] }
                : null;
        },
    });
}
