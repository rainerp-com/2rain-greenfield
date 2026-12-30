import { mergeEffects, mergeReason, RECORD_MERGE_GUARDS, } from './record-merge-words.js';
import { recordChoices } from './record-choices.js';
import { recordSides } from './record-sides.js';
const MOST_CHOICES = 20;
const STAYS = [
    { id: 'other', label: 'The other one' },
    { id: 'this', label: 'This one' },
];
const readProof = (proof) => {
    try {
        const value = JSON.parse(proof ?? '');
        return value &&
            typeof value.token === 'string' &&
            typeof value.digest === 'string' &&
            (value.stockToken === null || typeof value.stockToken === 'string')
            ? value
            : null;
    }
    catch {
        return null;
    }
};
export function mergeDuplicateEngine(options) {
    const { merges, queryGateway } = options;
    const blockersOf = (groups) => groups.map((group) => {
        const more = group.count - group.shown.length;
        return [
            `${group.typeLabel}: `,
            ...group.shown.flatMap((one, at) => [
                ...(at ? [', '] : []),
                {
                    entityId: group.entityId,
                    recordId: one.recordId,
                    label: one.label,
                },
                ...(one.why?.length ? [` (${mergeReason(one.why)})`] : []),
            ]),
            ...(more > 0
                ? [
                    `${group.shown.length ? ', ' : ''}${String(more)} more${group.shown.length < Math.min(5, group.count) ? ' (some you cannot open)' : ''}`,
                ]
                : []),
        ];
    });
    const blocked = (seen) => ({
        kind: 'refused',
        reason: 'open',
        sentence: `${seen.duplicate.label} cannot be merged yet: something on these is not finished, or not billed, paid or returned yet. Finish them first, or change them to name ${seen.keep.label}:`,
        parts: [
            {
                kind: 'follows',
                title: 'What stands in the way',
                sentences: [
                    ...blockersOf(seen.blockers),
                    ...seen.guards.map((guard) => RECORD_MERGE_GUARDS[guard] ?? 'Something else still uses it.'),
                ],
            },
        ],
    });
    const refusalOf = (answer) => answer.kind === 'refused'
        ? { kind: 'refused', reason: answer.reason }
        : blocked(answer);
    const mergedSays = (entityId, pressedOn, done) => ({
        kind: 'done',
        says: [
            `${done.duplicate.label} was merged into ${done.keep.label}.${done.stockMoved ? ' Its stock moved with it.' : ''}`,
        ],
        made: [
            { entityId, ...done.duplicate, archived: true },
            { entityId, ...done.keep },
        ],
        ...(done.duplicate.recordId === pressedOn && { gone: true }),
    });
    const asking = async (view, thing, standing, answers, search, problem) => {
        const entityId = thing.entityId;
        const { record, company, alike, from } = standing;
        const link = (one) => ({
            entityId,
            recordId: one.recordId,
            label: one.label,
        });
        const own = alike
            .find((group) => group.some(({ recordId }) => recordId === record.recordId))
            ?.filter(({ recordId }) => recordId !== record.recordId);
        const others = alike.filter((group) => !group.some(({ recordId }) => recordId === record.recordId));
        const found = await recordChoices(queryGateway, view, entityId, [search], answers.other ? [answers.other] : [], company, MOST_CHOICES);
        // The probable ones come first, while nothing is searched for.
        const first = search ? [] : (own ?? []);
        const offered = [
            ...first.map(({ recordId, label }) => ({
                id: recordId,
                label,
                detail: 'almost the same name or code',
            })),
            ...found.filter(({ id }) => id !== record.recordId &&
                !first.some(({ recordId }) => recordId === id)),
        ];
        const parts = [
            {
                kind: 'facts',
                rows: [{ label: standing.typeLabel, value: link(record) }],
            },
            ...(from.length
                ? [
                    {
                        kind: 'follows',
                        title: 'Merged into this record',
                        sentences: from.map(({ label }) => label),
                    },
                ]
                : []),
            ...(others.length
                ? [
                    {
                        kind: 'follows',
                        title: 'Other probable duplicates',
                        sentences: [
                            'Their names or codes differ only by capitals, spaces, punctuation or a word such as Inc. Open one of them to merge it. At most ten groups are shown.',
                            ...others.map((group) => group.flatMap((one, at) => [
                                ...(at ? [' or '] : []),
                                link(one),
                            ])),
                        ],
                    },
                ]
                : []),
        ];
        return {
            kind: 'ask',
            parts,
            starts: { stays: 'other' },
            choices: { other: offered, stays: STAYS },
            hints: [
                ...(found.length >= MOST_CHOICES
                    ? ['There are more. Search to find another one.']
                    : []),
                ...(offered.length ? [] : ['No other record matches.']),
            ],
            problem,
        };
    };
    /** Both records, and every effect of it. */
    const reviewing = async (view, pair, pressedOn, seen, ready) => {
        const { entityId } = pair;
        const names = await merges.fields(view, entityId);
        const fields = await recordSides(queryGateway, view, {
            entityId,
            records: [pair.duplicateId, pair.keepId],
            company: seen.company,
            ...names,
        });
        if (!fields)
            return { kind: 'refused', reason: 'notFound' };
        const parts = [
            {
                kind: 'sides',
                heads: ['Goes away', 'Stays'],
                records: [
                    { entityId, ...seen.duplicate },
                    { entityId, ...seen.keep },
                ],
                zone: 'UTC',
                fields,
            },
            { kind: 'follows', sentences: mergeEffects(seen) },
        ];
        return {
            kind: 'review',
            parts,
            agreed: JSON.parse(JSON.stringify([
                pair,
                ready.digest,
                fields.map(({ what }) => what),
                mergeEffects(seen),
            ])),
            // Its stock keys are known only when the plan is made again.
            locks: null,
            proof: () => JSON.stringify(ready),
            run: async ({ proof, requestKey }) => {
                const confirmation = readProof(proof);
                if (!confirmation)
                    return { kind: 'refused', reason: 'changed' };
                const done = await merges.confirm(view, {
                    ...pair,
                    ...confirmation,
                    requestKey,
                });
                return done.kind === 'merged'
                    ? mergedSays(entityId, pressedOn, done)
                    : refusalOf(done);
            },
        };
    };
    return Object.freeze({
        kind: 'mergeDuplicate',
        may: (view, thing) => merges.may(view, thing.entityId, thing.company),
        async read(view, thing, answers, { filled, search }) {
            const entityId = thing.entityId;
            const standing = await merges.standing(view, entityId, thing.recordId);
            if (!standing)
                return { kind: 'refused', reason: 'notFound' };
            // Asked in the company the record itself belongs to.
            if (!standing.mayMerge)
                return {
                    kind: 'refused',
                    reason: standing.into
                        ? 'mergedElsewhere'
                        : standing.record.archived
                            ? 'archived'
                            : 'notAllowed',
                };
            const stays = answers.stays || 'other';
            const wrong = !STAYS.some(({ id }) => id === stays);
            if (!filled || !answers.other || wrong)
                return asking(view, thing, standing, answers, search.other ?? '', filled && wrong ? 'Say which of the two stays.' : null);
            const [duplicateId, keepId] = stays === 'this'
                ? [answers.other, thing.recordId]
                : [thing.recordId, answers.other];
            const pair = { entityId, duplicateId, keepId };
            const seen = await merges.preview(view, pair);
            if (seen.kind === 'merged')
                return {
                    kind: 'nothing',
                    says: mergedSays(entityId, thing.recordId, seen).says[0],
                };
            return seen.kind === 'preview' && seen.confirmation
                ? reviewing(view, pair, thing.recordId, seen, seen.confirmation)
                : refusalOf(seen);
        },
        async did(view, thing, requestKey) {
            const archive = await merges.archives(view, thing.entityId);
            if (!archive || !(await options.receipts(view, [archive], requestKey)))
                return null;
            const standing = await merges.standing(view, thing.entityId, thing.recordId);
            return standing?.into
                ? {
                    kind: 'done',
                    says: [
                        `${standing.record.label} was merged into ${standing.into.label}.`,
                    ],
                    made: [
                        {
                            entityId: thing.entityId,
                            recordId: standing.into.recordId,
                            label: standing.into.label,
                        },
                    ],
                    gone: true,
                }
                : { kind: 'done', says: [] };
        },
    });
}
