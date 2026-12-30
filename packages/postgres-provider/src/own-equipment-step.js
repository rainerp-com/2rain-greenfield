import { finishMoney } from '../../canonical-model/src/stock-finish.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { requiresIssueReview, SemanticOperationConfirmationGrantError, } from '../../runtime/src/semantic-operation-gateway.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import { BOOKED_STOCK_CODE } from './booked-stock-refusal.js';
import { HELD_FOR_SOMEBODY, InventoryPostingError, } from './inventory-posting-error.js';
import { INVENTORY_POSTING_CAPABILITY_ID, INVENTORY_POSTING_CAPABILITY_VERSION, INVENTORY_POSTING_DEPENDENCY_SET_ROOT, PostgresInventoryPostingService, translateInventoryPostingError, } from './inventory-posting-service.js';
import { uuidV5 } from './linked-step-runner.js';
import { readRecordLabels, UNOPENABLE_RECORD, UNTITLED_RECORD, } from './record-labels.js';
import { writeTogether } from './record-writer-transaction.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { stockAdjustmentDocuments, stockAdjustmentPress, } from './stock-adjustment-press.js';
import { acquireStockIdentityLocks } from './stock-serializer.js';
import { ownEquipmentSentence, ownEquipmentStockSentence, } from './own-equipment-words.js';
/** Ends a rehearsal: everything it wrote is taken back with it. */
class Rehearsed extends Error {
}
const PRESS = 'own-equipment';
const LOCK_WAIT_MILLISECONDS = 15_000;
export function ownEquipmentEngines(options) {
    const { pool, mediation, queryGateway } = options;
    const pinned = (view, docs) => [
        view.release.releaseId,
        view.pointer.fence,
        view.entryPolicyVersion,
        docs.post.operationId,
        docs.entity,
    ];
    const review = (view, docs, asked) => withTrustedRequestTransaction(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT platform.own_equipment_review($1,$2,$3,$4,$5,$6::jsonb) AS told', [...pinned(view, docs), JSON.stringify(asked)])).rows[0].told);
    const of = (thing, act) => ({
        act,
        entity: thing.entityId,
        record: thing.recordId,
    });
    /** Whether this person may, and what the record is now; null: they may not. */
    const standing = async (view, thing, act) => {
        const docs = stockAdjustmentDocuments(view);
        if (!docs || !options.approvalPool || !thing.entityId || !thing.recordId)
            return null;
        try {
            return await review(view, docs, {
                ...of(thing, act),
                there: true,
            });
        }
        catch (error) {
            if (error.message === 'ownEquipment.unavailable')
                return null;
            throw error;
        }
    };
    const refusal = (error) => {
        const posting = translateInventoryPostingError(error);
        if (uncertainFailure(posting))
            throw posting;
        const message = error instanceof Error ? error.message : '';
        const no = (reason, sentence) => ({
            kind: 'refused',
            reason,
            ...(sentence && { sentence }),
        });
        if (message === 'ownEquipment.unavailable')
            return no('notAllowed');
        if (error instanceof SemanticOperationConfirmationGrantError)
            return no('changed');
        const said = ownEquipmentSentence(message);
        if (said)
            return no(message === 'ownEquipment.changed' ? 'changed' : 'refused', said);
        if (posting instanceof InventoryPostingError) {
            if (posting.code === HELD_FOR_SOMEBODY)
                return no('refused', 'This piece is held for a sale.');
            if (posting.code === 'INVENTORY_STOCK_NEGATIVE')
                return no('refused', 'There is no such piece in stock at the place this record names.');
            if ([BOOKED_STOCK_CODE, 'INVENTORY_STOCK_ACCOUNTING_REFUSED'].includes(posting.code))
                return no('refused', posting.message.slice(posting.code.length + 2));
            const stock = ownEquipmentStockSentence(posting.code);
            if (stock)
                return no('refused', stock);
        }
        throw error;
    };
    /** All of it, or (without a confirmation) a rehearsal that writes nothing. */
    const perform = async (view, docs, asked, plan, requestKey, confirmation) => {
        const context = trustedContextForRequestRuntimeView(view);
        const { target, contentHash } = await options.storage(view.release.releaseId);
        const move = uuidV5(requestKey, `${PRESS}|move`);
        const line = uuidV5(requestKey, `${PRESS}|line`);
        const kernel = new PostgresInventoryPostingService(pool, {
            capabilityId: INVENTORY_POSTING_CAPABILITY_ID,
            capabilityVersion: INVENTORY_POSTING_CAPABILITY_VERSION,
            dependencySetRoot: INVENTORY_POSTING_DEPENDENCY_SET_ROOT,
            releaseContentHash: view.release.contentHash,
            releaseId: view.release.releaseId,
            storageTarget: target,
            storageTargetContentHash: contentHash,
        }, { currentInstant: () => new Date().toISOString() });
        const identities = [
            {
                tenantId: context.tenantId,
                environmentId: context.environmentId,
                legalEntityId: plan.company,
                itemId: plan.item,
                locationId: plan.place,
            },
        ];
        const press = stockAdjustmentPress({ ...options, refused: () => new Error('ownEquipment.unavailable') }, view, docs);
        const step = async (client, name, at) => (await client.query('SELECT platform.own_equipment_apply($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,NULL,NULL) AS told', [
            name,
            ...pinned(view, docs),
            JSON.stringify(asked),
            move,
            line,
            plan.digest,
            at,
        ])).rows[0].told;
        await writeTogether(pool, context, async (client) => {
            await client.query("SELECT set_config('lock_timeout',$1,true)", [
                `${String(LOCK_WAIT_MILLISECONDS)}ms`,
            ]);
            const { at, replayed } = await step(client, 'hold', null);
            if (replayed)
                return;
            await acquireStockIdentityLocks(client, identities);
            const one = {
                company: plan.company,
                document: move,
                at,
                reason: {
                    code: 'RELOCATION',
                    narrative: plan.kind === 'become'
                        ? 'Became own equipment'
                        : 'Own equipment back into stock',
                },
                press: PRESS,
                lines: [
                    {
                        recordId: line,
                        line: '1',
                        itemId: plan.item,
                        locationId: plan.place,
                        unitId: plan.unit,
                        quantity: plan.kind === 'become' ? '-1' : '1',
                        number: plan.number ?? null,
                    },
                ],
            };
            await press.draft(one);
            const { takesBack } = await step(client, 'begin', at);
            await press.post(kernel, one, {
                moveId: move,
                takesBack: new Map(takesBack ? [['1', takesBack]] : []),
                checkOnly: confirmation === null,
                ownEquipment: {
                    entityId: asked.entity,
                    recordId: asked.record,
                    stands: plan.kind === 'become',
                },
            }, {
                issuer: options.approvalPool,
                ...(confirmation !== null && { confirmationId: confirmation }),
            }, { client, identities });
            if (confirmation === null)
                throw new Rehearsed();
        });
    };
    /** The entry it makes, and what follows from it. */
    const partsOf = (plan, asset) => {
        const money = (minor) => finishMoney(minor, plan);
        const plain = (minor) => money(minor).replace(`${plan.currency} `, '');
        const whole = String(BigInt(plan.amount) + BigInt(plan.wear));
        const row = (account, side, minor) => [
            plan.names[account] ?? 'an account of this company',
            side === 'D' ? plain(minor) : '',
            side === 'C' ? plain(minor) : '',
        ];
        const month = plan.day.slice(0, 7);
        return [
            {
                kind: 'table',
                title: 'What is posted',
                columns: [
                    { label: 'Account' },
                    { label: `Debit ${plan.currency}`, figures: true },
                    { label: `Credit ${plan.currency}`, figures: true },
                ],
                rows: plan.kind === 'become'
                    ? [
                        row(plan.account, 'D', plan.amount),
                        row(plan.stock, 'C', plan.amount),
                    ]
                    : [
                        row(plan.stock, 'D', plan.amount),
                        ...(plan.wear === '0'
                            ? []
                            : [row(plan.accumulated, 'D', plan.wear)]),
                        row(plan.account, 'C', whole),
                    ],
            },
            {
                kind: 'follows',
                sentences: plan.kind === 'become'
                    ? [
                        `One piece leaves stock at what the books hold for it, ${money(plan.amount)}. That is no profit and no cost of sales.`,
                        `The asset register gets “${asset}”: ready on ${plan.ready}, ${String(plan.months)} months, ${money(plan.month)} of wear in a month. You post its wear there, as for every asset.`,
                        'From now on it goes out and comes back without moving stock. Bookings that are coming stay.',
                    ]
                    : [
                        plan.kind === 'mirror'
                            ? `Nothing was worn, so it is taken back exactly: ${money(plan.amount)} goes back into stock and asset ${String(plan.assetNumber)} is withdrawn.`
                            : `It comes back at ${money(plan.amount)}: it cost ${money(whole)} and ${money(plan.wear)} is worn. Asset ${String(plan.assetNumber)} is closed in ${month}, with nothing received and nothing gained.`,
                        plan.pieces === '1'
                            ? `It is then the only piece in stock, at ${money(plan.each)}.`
                            : `Each of the ${plan.pieces} in stock will then stand at ${money(plan.each)}.`,
                    ],
            },
        ];
    };
    const engine = (kind, act) => ({
        kind,
        may: async (view, thing) => (await standing(view, thing, act)) !== null,
        there: async (view, thing) => {
            const now = await standing(view, thing, act);
            return now && now.stands === (act === 'back') ? {} : null;
        },
        // This person's very press did it already: said before anything else.
        async did(view, thing, requestKey) {
            const docs = stockAdjustmentDocuments(view);
            if (!docs || !thing.entityId || !thing.recordId)
                return null;
            const move = uuidV5(requestKey, `${PRESS}|move`);
            const done = await review(view, docs, { ...of(thing, act), did: move });
            return done && (done.kind === 'become') === (act === 'become')
                ? {
                    kind: 'done',
                    says: [
                        act === 'become'
                            ? 'It became own equipment.'
                            : 'It went back into stock.',
                    ],
                    made: [
                        {
                            entityId: docs.entity,
                            recordId: move,
                            label: 'The stock document of it',
                        },
                    ],
                }
                : null;
        },
        async read(view, thing, answers, { filled }) {
            const docs = stockAdjustmentDocuments(view);
            if (!docs || !thing.entityId || !thing.recordId)
                return { kind: 'refused', reason: 'notFound' };
            const names = await readRecordLabels(queryGateway, view, thing.entityId, [thing.recordId], thing.company ?? '', true);
            const label = names.get(thing.recordId) ?? UNTITLED_RECORD;
            const own = [UNOPENABLE_RECORD, UNTITLED_RECORD].includes(label)
                ? ''
                : label;
            const base = {
                ...of(thing, act),
                entity: thing.entityId,
                record: thing.recordId,
            };
            const asked = {
                ...base,
                ...(act === 'become' &&
                    filled && {
                    name: own,
                    ready: answers.ready ?? '',
                    months: answers.months ?? '',
                    residual: (answers.residual ?? '').replace(',', '.'),
                    account: answers.account || null,
                }),
            };
            let plan;
            try {
                plan = await review(view, docs, asked);
                if (act === 'become' && !filled)
                    return {
                        kind: 'ask',
                        parts: [
                            {
                                kind: 'facts',
                                rows: [
                                    {
                                        label: 'It stands in stock at',
                                        value: finishMoney(plan.amount, plan),
                                    },
                                ],
                            },
                        ],
                        starts: {
                            ready: plan.day,
                            // One account only: it is filled in, and stands in the review.
                            ...(plan.accounts.length === 1 && {
                                account: plan.accounts[0].id,
                            }),
                        },
                        choices: {
                            account: plan.accounts.map(({ id, name: label }) => ({
                                id,
                                label,
                            })),
                        },
                        problem: null,
                    };
                if (requiresIssueReview(view, docs.post.operationId))
                    return {
                        kind: 'refused',
                        reason: 'refused',
                        sentence: 'Stock adjustments wait for a review by somebody else in this company, so this cannot be done with one yes.',
                    };
                // Every check of the posting, in a transaction that is taken back: what
                // is held, booked or short is said before the yes.
                await perform(view, docs, asked, plan, crypto.randomUUID(), null).catch((error) => {
                    if (!(error instanceof Rehearsed))
                        throw error;
                });
            }
            catch (error) {
                return refusal(error);
            }
            const { digest } = plan;
            const name = own || plan.number || 'This piece';
            const bound = {
                // Bound to what was read, never to the form it is said on.
                recordId: uuidV5(thing.recordId, `${PRESS}|${digest}`),
                expectedRevision: 1,
                arguments: { ownEquipment: digest, entity: docs.entity },
            };
            return {
                kind: 'review',
                parts: partsOf(plan, name),
                agreed: { digest },
                locks: null,
                proof: () => mediation.issueOrdinaryGrant(view, docs.post.operationId, bound),
                run: async ({ requestKey, proof }) => {
                    if (proof === null)
                        return { kind: 'refused', reason: 'changed' };
                    try {
                        await mediation.resolveConfirmationGrant(view, proof);
                        const confirmed = mediation.assertConfirmationGrant(view, docs.post, bound, proof);
                        await perform(view, docs, asked, plan, requestKey, confirmed ?? uuidV5(requestKey, `${PRESS}|move`));
                    }
                    catch (error) {
                        return refusal(error);
                    }
                    const amount = finishMoney(plan.amount, plan);
                    return {
                        kind: 'done',
                        says: [
                            act === 'become'
                                ? `${name} is own equipment now, at ${amount}.`
                                : `${name} is in stock again, at ${amount}.`,
                        ],
                        made: [
                            {
                                entityId: docs.entity,
                                recordId: uuidV5(requestKey, `${PRESS}|move`),
                                label: 'The stock document of it',
                            },
                        ],
                    };
                },
            };
        },
    });
    return [engine('becomeEquipment', 'become'), engine('backToStock', 'back')];
}
