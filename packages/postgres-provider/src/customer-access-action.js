/**
 * BUTTON-ACTS-2, door 7: who may open a record as its customer. Nothing is
 * given here: an invitation is made, shown once and taken back on the sign-in's
 * own page, after the passkey of whoever does it. This half only says what is
 * offered on the record (`contactAccess` and the signatures are the whole right
 * and the whole list) and with what the person goes on there, so that nobody
 * types an ID. That page asks every right again.
 */
import { DocumentRequestError, } from '../../runtime/src/document-gateway.js';
/** What is done there, by the name the page knows it by. */
const ACTS = {
    'enroll-start': 'Enroll contact',
    recover: 'Recover contact',
    issue: 'Send a link',
    'request-signature': 'Ask to sign',
    reissue: 'Replace invitation',
    revoke: 'Revoke invitation',
    'void-signature': 'Void signature',
};
const idOf = ({ definition, version, predecessor }) => [definition, version ?? '', predecessor ?? ''].join('|');
/** Not this person's to see is no offer; anything else is a fault. */
const orNone = (read) => read.catch((error) => {
    if (error instanceof DocumentRequestError &&
        (error.status === 403 || error.status === 404))
        return null;
    throw error;
});
export function customerAccessEngine(documents) {
    const offersOf = async (view, thing) => {
        if (!documents || !thing.company || !thing.recordId || !thing.surfaceId)
            return [];
        const target = {
            surfaceId: thing.surfaceId,
            recordId: thing.recordId,
            companyId: thing.company,
        };
        const access = documents.contactAccess
            ? await orNone(documents.contactAccess(view, target))
            : null;
        // Whether a seal verifies is not asked here: nothing is said of it.
        const signatures = documents.signatures
            ? await orNone(documents.signatures(view, target, []))
            : null;
        return [
            ...(access?.commands ?? []).flatMap((command) => {
                const { definitionId: definition, label, versions } = command;
                return [
                    ...(command.canEnroll
                        ? ['enroll-start', 'recover'].map((act) => ({
                            act,
                            label,
                            definition,
                        }))
                        : []),
                    // X14: a request for files names no paper.
                    ...(command.request
                        ? [{ act: 'issue', label, definition }]
                        : []),
                    ...versions.map((one) => ({
                        definition,
                        version: one.id,
                        label: `${label} · ${one.label}`,
                        act: command.kind === 'sign'
                            ? 'request-signature'
                            : 'issue',
                    })),
                    ...command.grants.flatMap((grant) => {
                        const handoff = [
                            grant.recipient,
                            grant.publication,
                            grant.version,
                            ...(grant.standing ? [grant.standing] : []),
                        ].join(' · ');
                        return [
                            {
                                act: 'revoke',
                                label: handoff,
                                definition,
                                predecessor: grant.id,
                            },
                            ...versions.map((one) => ({
                                act: 'reissue',
                                label: `${handoff} with ${one.label}`,
                                definition,
                                version: one.id,
                                predecessor: grant.id,
                            })),
                        ];
                    }),
                ];
            }),
            ...(signatures?.lines ?? []).flatMap((line) => {
                const voided = new Set(line.outcomes.map(({ voids }) => voids));
                const latest = line.outcomes
                    .filter(({ kind }) => kind === 'signed')
                    .at(-1);
                return line.canVoid && latest && !voided.has(latest.outcomeId)
                    ? [
                        {
                            act: 'void-signature',
                            label: `${line.label ?? 'Signature'} · ${latest.displayName}`,
                            definition: line.definitionId,
                            predecessor: latest.outcomeId,
                        },
                    ]
                    : [];
            }),
        ];
    };
    return Object.freeze({
        kind: 'customerAccess',
        may: async (view, thing, answers) => (await offersOf(view, thing)).some(({ act }) => !answers.act || act === answers.act),
        async read(view, thing, answers, { filled }) {
            const all = await offersOf(view, thing);
            if (!all.length)
                return { kind: 'refused', reason: 'notAllowed' };
            const those = all.filter(({ act }) => act === answers.act);
            const chosen = answers.on
                ? those.find((one) => idOf(one) === answers.on)
                : those.length === 1
                    ? those[0]
                    : undefined;
            if (!filled || !chosen)
                return {
                    kind: 'ask',
                    parts: [],
                    starts: {},
                    choices: {
                        act: Object.keys(ACTS)
                            .filter((act) => all.some((one) => one.act === act))
                            .map((id) => ({ id, label: ACTS[id] })),
                        on: those.map((one) => ({
                            id: idOf(one),
                            label: one.label,
                        })),
                    },
                    hints: [
                        ...(filled && those.length > 1 ? ['Say for which one.'] : []),
                        'You confirm it on the page of the sign-in, with your passkey. Nothing happens before that.',
                    ],
                    // Which one can only be asked once it is said what.
                    problem: filled && !those.length ? 'Say what you want to do.' : null,
                };
            const { act, definition, version, predecessor, label } = chosen;
            return {
                kind: 'onward',
                parts: [
                    {
                        kind: 'facts',
                        rows: [
                            { label: 'What', value: ACTS[act] },
                            { label: 'For', value: label },
                        ],
                    },
                ],
                says: 'Nothing was done yet. You go on at the sign-in, which asks for your passkey and says once more what will happen.',
                to: {
                    path: '/customer-links',
                    values: {
                        company: thing.company,
                        record: thing.recordId,
                        definition,
                        action: act,
                        ...(version && { version }),
                        ...(predecessor && { predecessor }),
                    },
                },
            };
        },
    });
}
