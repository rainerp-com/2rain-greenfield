import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION, } from '../../runtime/src/semantic-operation-gateway.js';
import { preparedBills, preparedRules } from './prepared-bills.js';
import { readRecordLabels, UNTITLED_RECORD } from './record-labels.js';
/** How long one part goes on before the page tells how far it came. */
const PART_MS = 15_000;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
const records = (n) => `${String(n)} ${n === 1 ? 'record' : 'records'}`;
const counted = (value) => /^\d{1,9}$/u.test(value ?? '') ? Number(value) : 0;
/** How it ended. It never says that nothing was due when something was refused. */
export const preparedWords = (prepared, refused) => prepared
    ? `Drafts were prepared for ${records(prepared)}.${refused ? ` ${records(refused)} could not be prepared.` : ''}`
    : refused
        ? `Nothing was prepared. ${records(refused)} could not be prepared.`
        : 'Nothing was due that is not billed already.';
export function prepareDueEngine(pool, queryGateway, operations, mediation) {
    const bills = preparedBills(pool, queryGateway);
    /** The presses of this invoice type that this person may make here. */
    const pressesOf = async (view, { entityId, company }) => {
        const own = [];
        for (const generate of entityId && company
            ? bills.generatesFor(view, entityId)
            : [])
            if ((await operations.previewTaskEligibility(view, [generate], company)) === 'eligible')
                own.push(generate);
        return own;
    };
    return Object.freeze({
        kind: 'prepareDue',
        may: async (view, thing) => (await pressesOf(view, thing)).length > 0,
        soFar: (carry) => {
            const prepared = counted(carry.prepared);
            return prepared ? [`Drafts were prepared for ${records(prepared)}.`] : [];
        },
        async read(view, thing) {
            const presses = await pressesOf(view, thing);
            const company = thing.company;
            if (!presses.length)
                return { kind: 'refused', reason: 'notAllowed' };
            return {
                kind: 'review',
                parts: [
                    {
                        kind: 'follows',
                        sentences: [
                            'Every period that is due and not billed yet gets a draft invoice of its own. Nothing is issued or sent: a person checks each draft.',
                            'With many records it takes a while. After your press the page goes on by itself, a part at a time; leave it to stop. What was prepared stays.',
                        ],
                    },
                ],
                agreed: { entityId: thing.entityId, company, presses },
                locks: null,
                run: async ({ requestKey, carry }) => {
                    const [at, after] = [counted(carry?.at), carry?.after ?? ''];
                    if (carry && (at >= presses.length || !UUID.test(after)))
                        return { kind: 'refused', reason: 'changed' };
                    const began = performance.now();
                    let prepared = counted(carry?.prepared);
                    let refused = counted(carry?.refused);
                    const left = [];
                    for (const [k, generate] of presses.entries()) {
                        if (k < at)
                            continue;
                        const { entityId } = preparedRules(view, generate);
                        const notPrepared = async (recordId, why) => {
                            refused += 1;
                            const name = (await readRecordLabels(queryGateway, view, entityId, [recordId], company)).get(recordId);
                            left.push(`${name && name !== UNTITLED_RECORD ? name : 'A record without a name'}: not prepared. ${why}`);
                        };
                        let from = k === at && carry ? after : null;
                        for (;;) {
                            const page = await bills.due(view, generate, company, from);
                            for (const due of page.due) {
                                const ready = await bills.input(view, generate, company, due);
                                if ('nothing' in ready)
                                    continue;
                                if ('refused' in ready) {
                                    await notPrepared(due.recordId, ready.refused);
                                    continue;
                                }
                                const pressed = await bills.pressed(() => operations.invoke(view, {
                                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                                    operationId: generate,
                                    input: ready.input,
                                    idempotencyKey: openedRecordKey(requestKey, `prepared ${due.recordId}`),
                                    confirmationGrant: mediation.issueOrdinaryGrant(view, generate, ready.input),
                                }, mediation.issueInvocation(view, 'UI', company)));
                                if ('refused' in pressed)
                                    await notPrepared(due.recordId, pressed.refused);
                                else if (pressed.done.outcome === 'succeeded')
                                    prepared += 1;
                                else
                                    await notPrepared(due.recordId, 'You may not generate its charges.');
                            }
                            from = page.next;
                            if (from === null)
                                break;
                            if (performance.now() - began >= PART_MS)
                                return {
                                    kind: 'done',
                                    says: [
                                        `Drafts were prepared for ${records(prepared)} so far.`,
                                    ],
                                    left,
                                    carry: {
                                        at: String(k),
                                        after: from,
                                        prepared: String(prepared),
                                        refused: String(refused),
                                    },
                                };
                        }
                    }
                    return {
                        kind: 'done',
                        says: [preparedWords(prepared, refused)],
                        left,
                    };
                },
            };
        },
    });
}
