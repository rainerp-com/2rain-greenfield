import { randomUUID } from 'node:crypto';
import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import { requiresIssueReview, SemanticOperationConfirmationGrantError, SemanticOperationPolicyDeniedError, } from '../../runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION, SemanticQueryPolicyDeniedError, } from '../../runtime/src/semantic-query-gateway.js';
import { COMPANY_MOVE_UNAVAILABLE, COMPANY_MOVE_WENT, companyMoveSentence, companyMoveStockSentence, companyMoveHalfSaid, companyMoveTold, } from './company-move-words.js';
import { BOOKED_STOCK_CODE } from './booked-stock-refusal.js';
import { HELD_FOR_SOMEBODY, InventoryPostingError, } from './inventory-posting-error.js';
import { INVENTORY_POSTING_CAPABILITY_ID, INVENTORY_POSTING_CAPABILITY_VERSION, INVENTORY_POSTING_DEPENDENCY_SET_ROOT, PostgresInventoryPostingService, translateInventoryPostingError, } from './inventory-posting-service.js';
import { getOf } from './line-stock-position-read.js';
import { uuidV5 } from './linked-step-runner.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { writeTogether } from './record-writer-transaction.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { reservedFor, reservedForWords } from './reserved-unit-refusal.js';
import { stockAdjustmentDocuments, stockAdjustmentPress, } from './stock-adjustment-press.js';
import { placeNames, productNames } from './stock-difference.js';
import { acquireStockIdentityLocks, } from './stock-serializer.js';
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
const QUANTITY = /^(?:0|[1-9]\d{0,17})(?:\.\d{1,18})?$/u;
export const COMPANY_MOVE_LINES = 100;
/** The ID the press with this key gives one of the things it makes. */
const pressId = (requestKey, name) => uuidV5(requestKey, `company-move|${name}`);
/** "5.0" and "5" are one quantity, and one yes. */
const plainQuantity = (typed) => typed.replace(/\.0+$|(\.\d*?)0+$/u, '$1');
const LOCK_WAIT_MILLISECONDS = 15_000;
const WENT = { kind: 'went', sentence: COMPANY_MOVE_WENT };
/** Ends a rehearsal: everything it wrote is taken back with it. */
class Rehearsed extends Error {
}
class Refused extends Error {
}
/** A refusal of the posting, and whose half it was. */
class HalfRefused extends Error {
    company;
    posting;
    constructor(company, posting) {
        super(posting.message);
        this.company = company;
        this.posting = posting;
    }
}
const money = (minor, scale) => {
    const digits = minor.replace('-', '').padStart(scale + 1, '0');
    return ((minor.startsWith('-') ? '-' : '') +
        (scale ? `${digits.slice(0, -scale)}.${digits.slice(-scale)}` : digits));
};
export function createCompanyMoveGateway(options) {
    const { pool, operationGateway, mediation, queryGateway } = options;
    const documents = stockAdjustmentDocuments;
    const pinned = (view, docs) => [
        view.release.releaseId,
        view.pointer.fence,
        view.entryPolicyVersion,
        docs.post.operationId,
        docs.entity,
    ];
    const ask = async (view, sql, parameters) => withTrustedRequestTransaction(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query(`SELECT ${sql} AS a`, [...parameters]))
        .rows[0].a);
    const companyIds = async (view) => {
        const docs = documents(view);
        if (!docs || !options.approvalPool)
            return [];
        const ids = await ask(view, 'platform.stock_company_move_companies($1,$2,$3,$4,$5)', pinned(view, docs));
        const may = [];
        for (const id of ids)
            if ((await operationGateway.previewTaskEligibility(view, [docs.create, docs.createLine, docs.post.operationId], id)) === 'eligible')
                may.push(id);
        return may.length > 1 ? may : [];
    };
    const companyNames = async (view, ns, ids) => {
        const names = await readRecordLabels(queryGateway, view, `${ns}:entity.legal_entity`, ids, '', true);
        return (id) => ({
            id,
            name: names.get(id) === UNOPENABLE_RECORD
                ? 'the other company'
                : (names.get(id) ?? 'the other company'),
        });
    };
    /** What is asked, with the IDs the press will give everything it makes. */
    const prepare = async (view, docs, subject, requestKey) => {
        const id = (name) => pressId(requestKey, name);
        // Cents are shared out by the order of these IDs: they stand in the order of
        // the lines, so that every look and the yes share them out alike.
        const inOrder = (side, count) => Array.from({ length: count }, (_, at) => id(`${side} ${String(at)}`)).sort();
        const lineIds = (count) => {
            const [out, into] = [inOrder('from', count), inOrder('to', count)];
            return (at) => ({ fromLine: out[at], toLine: into[at] });
        };
        const keys = {
            move: id('move'),
            from: id('from document'),
            to: id('to document'),
        };
        if ('undoes' in subject) {
            const stored = UUID.test(subject.undoes)
                ? await ask(view, 'platform.stock_company_move_read($1,$2,$3,$4,$5,$6,NULL)', [...pinned(view, docs), subject.undoes])
                : null;
            if (!stored || !('move' in stored))
                throw new Refused('companyMove.unavailable');
            await admitted(view, docs, stored);
            const idsAt = lineIds(stored.lines.length);
            return {
                keys,
                from: stored.to,
                to: stored.from,
                lines: stored.lines.map((l, at) => ({
                    ...l,
                    from: l.to,
                    to: l.from,
                    ...idsAt(at),
                })),
                asked: {
                    undoes: stored.move,
                    lines: stored.lines.map(({ line }, at) => ({
                        line,
                        ...idsAt(at),
                    })),
                },
            };
        }
        const { ask: a } = subject;
        if (![a.from, a.to, a.fromPlace, a.toPlace].every((v) => UUID.test(v)) ||
            !a.lines.length ||
            a.lines.length > COMPANY_MOVE_LINES ||
            a.lines.some((l) => !UUID.test(l.item) ||
                !QUANTITY.test(l.quantity) ||
                /^0(?:\.0+)?$/u.test(l.quantity)))
            throw new Refused('companyMove.invalid');
        if (a.from === a.to)
            throw new Refused('companyMove.sameCompany');
        // Before anything else is read, so that every answer to a person without
        // both rights is the same one.
        await admitted(view, docs, a);
        const units = new Map();
        for (const item of new Set(a.lines.map((l) => l.item))) {
            const read = await queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: getOf(`${docs.ns}:entity.item`),
                arguments: { recordId: item, includeArchived: false },
            });
            const unit = read.records[0]?.values[`${docs.ns}:field.item_base_unit`];
            if (typeof unit !== 'string' || !unit)
                throw new Refused('companyMove.invalid');
            units.set(item, unit);
        }
        const idsAt = lineIds(a.lines.length);
        const lines = a.lines.map((l, index) => {
            const line = String(index + 1);
            const number = canonicalStockTrackingNumber(l.number ?? '');
            return {
                line,
                item: l.item,
                unit: units.get(l.item),
                quantity: plainQuantity(l.quantity),
                number: number || null,
                from: a.fromPlace,
                to: a.toPlace,
                ...idsAt(index),
            };
        });
        return {
            keys,
            from: a.from,
            to: a.to,
            lines,
            asked: { from: a.from, to: a.to, lines },
        };
    };
    /** Both documents made and posted, or a rehearsal of it that writes nothing. */
    const perform = async (view, docs, prepared, digest, confirmation) => {
        const context = trustedContextForRequestRuntimeView(view);
        const { target, contentHash } = await options.storage(view.release.releaseId);
        const issuer = options.approvalPool;
        if (!issuer)
            throw new Refused('companyMove.unavailable');
        const kernel = new PostgresInventoryPostingService(pool, {
            capabilityId: INVENTORY_POSTING_CAPABILITY_ID,
            capabilityVersion: INVENTORY_POSTING_CAPABILITY_VERSION,
            dependencySetRoot: INVENTORY_POSTING_DEPENDENCY_SET_ROOT,
            releaseContentHash: view.release.contentHash,
            releaseId: view.release.releaseId,
            storageTarget: target,
            storageTargetContentHash: contentHash,
        }, { currentInstant: () => new Date().toISOString() });
        const { keys } = prepared;
        const identities = prepared.lines.flatMap((l) => [[prepared.from, l.from], [prepared.to, l.to]].map(([legalEntityId, locationId]) => ({
            tenantId: context.tenantId,
            environmentId: context.environmentId,
            legalEntityId,
            itemId: l.item,
            locationId,
        })));
        const reason = {
            code: 'RELOCATION',
            narrative: 'undoes' in prepared.asked
                ? 'Move between companies taken back'
                : 'Moved between companies',
        };
        const press = stockAdjustmentPress({
            operationGateway,
            mediation,
            actorIssuer: options.actorIssuer,
            refused: () => new Refused('companyMove.unavailable'),
        }, view, docs);
        /** One company's document, goods out or in. */
        const documentOf = (at, out) => ({
            company: out ? prepared.from : prepared.to,
            document: out ? keys.from : keys.to,
            at,
            reason,
            press: 'company-move',
            lines: prepared.lines.map((l) => ({
                recordId: out ? l.fromLine : l.toLine,
                line: l.line,
                itemId: l.item,
                locationId: out ? l.from : l.to,
                unitId: l.unit,
                quantity: `${out ? '-' : ''}${l.quantity}`,
                number: l.number,
            })),
        });
        const half = (client, plan, at, out) => press
            .post(kernel, documentOf(at, out), {
            moveId: keys.move,
            takesBack: new Map(plan.lines.flatMap((l) => {
                const back = out ? l.fromMovement : l.toMovement;
                return back ? [[l.line, back]] : [];
            })),
            checkOnly: confirmation === null,
        }, plan.books
            ? {
                issuer,
                ...(confirmation !== null && { confirmationId: confirmation }),
            }
            : null, { client, identities })
            .catch((error) => {
            const refused = translateInventoryPostingError(error);
            throw refused instanceof InventoryPostingError
                ? new HalfRefused(out ? plan.from : plan.to, refused)
                : refused;
        });
        await writeTogether(pool, context, async (client) => {
            await client.query("SELECT set_config('lock_timeout',$1,true)", [
                `${String(LOCK_WAIT_MILLISECONDS)}ms`,
            ]);
            await acquireStockIdentityLocks(client, identities);
            const asked = [...pinned(view, docs), JSON.stringify(prepared.asked)];
            const { rows: held } = await client.query('SELECT platform.stock_company_move_hold($1,$2,$3,$4,$5,$6::jsonb,$7) AS held', [...asked, keys.move]);
            const { at, replayed } = held[0].held;
            if (replayed)
                return;
            const outFirst = prepared.from < prepared.to;
            // Both drafts, then every lock the two postings wait for, then the
            // postings: the first movement holds up the whole environment.
            await press.draft(documentOf(at, outFirst));
            await press.draft(documentOf(at, !outFirst));
            const { rows } = await client.query('SELECT platform.stock_company_move_begin($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11) AS plan', [...asked, keys.move, keys.from, keys.to, digest, at]);
            const { plan } = rows[0];
            await half(client, plan, at, outFirst);
            await half(client, plan, at, !outFirst);
            if (confirmation === null)
                throw new Rehearsed();
        });
    };
    /** The name of everything on the lines, as this person's own reads give it. */
    const naming = async (view, ns, lines) => {
        const item = productNames({ queryGateway }, view, `${ns}:entity.item`);
        const place = placeNames({ queryGateway }, view, `${ns}:entity.item`);
        const names = new Map();
        for (const l of lines) {
            if (!names.has(l.item))
                names.set(l.item, await item(l.item));
            for (const id of [l.from, l.to])
                if (!names.has(id))
                    names.set(id, await place(id));
        }
        return (id) => ({
            id,
            name: names.get(id) ?? 'a record you cannot open',
        });
    };
    const shownLines = (lines, name, scale) => lines.map((l) => ({
        item: name(l.item),
        quantity: l.quantity,
        unit: l.unit,
        number: l.number,
        fromPlace: name(l.from),
        toPlace: name(l.to),
        cost: typeof l.minor === 'string' && scale !== undefined
            ? money(l.minor, scale)
            : null,
    }));
    const refusal = async (view, docs, prepared, error) => {
        // A wait that ran out or a lost connection is no refusal: another press of
        // the same form may still go through. Whoever asked says what is known.
        const fault = error instanceof HalfRefused ? error.posting : error;
        if (uncertainFailure(fault))
            throw fault;
        const message = error instanceof Error ? error.message : '';
        const said = (sentence, reason = 'refused') => ({ kind: 'refused', reason, sentence });
        if (error instanceof SemanticQueryPolicyDeniedError ||
            error instanceof SemanticOperationPolicyDeniedError)
            return said(COMPANY_MOVE_UNAVAILABLE, 'notAllowed');
        // Before both rights are proved no company is named.
        const own = prepared ? await companyIds(view) : [];
        const known = prepared && own.includes(prepared.from) && own.includes(prepared.to);
        const company = known
            ? await companyNames(view, docs.ns, [prepared.from, prepared.to])
            : (id) => ({ id, name: 'one of the companies' });
        const name = known
            ? await naming(view, docs.ns, prepared.lines)
            : (id) => ({ id, name: 'a product' });
        const names = {
            from: company(prepared?.from ?? '').name,
            to: company(prepared?.to ?? '').name,
            line: (line) => {
                const l = prepared?.lines.find((one) => one.line === line);
                return l
                    ? `${name(l.item).name}${l.number === null ? '' : ` ${l.number}`}`
                    : 'A product';
            },
        };
        const sentence = companyMoveSentence(message, names);
        if (sentence)
            return said(sentence, /^companyMove\.(?:unavailable|notOpen)\b/u.test(message)
                ? 'notAllowed'
                : /^companyMove\.changed\b/u.test(message)
                    ? 'changed'
                    : 'refused');
        // Asked again at commit, where no half is left to say it.
        const late = translateInventoryPostingError(error);
        if (late instanceof InventoryPostingError &&
            late.code === BOOKED_STOCK_CODE)
            return said(late.message.slice(late.code.length + 2));
        if (error instanceof HalfRefused) {
            const { posting } = error;
            const { itemId, locationId, trackingNumber } = posting.details;
            // Booked stock and the books have words of their own already.
            if ([BOOKED_STOCK_CODE, 'INVENTORY_STOCK_ACCOUNTING_REFUSED'].includes(posting.code))
                return said(posting.message.slice(posting.code.length + 2));
            const at = {
                company: company(error.company).name,
                thing: `${itemId ? name(itemId).name : 'One of these products'}${trackingNumber ? ` ${trackingNumber}` : ''}`,
                place: locationId ? name(locationId).name : 'this place',
            };
            const words = companyMoveStockSentence(posting.code, names, at, !!prepared && 'undoes' in prepared.asked);
            return said(posting.code === HELD_FOR_SOMEBODY
                ? words.replace('held for somebody', `held for ${reservedForWords(await reservedFor(queryGateway, view, error.company, posting))}`)
                : words);
        }
        throw error;
    };
    const token = (docs, prepared, digest) => ({
        // Bound to what was read, never to the form it is said on.
        recordId: uuidV5(prepared.from, `company-move|${digest}`),
        expectedRevision: 1,
        arguments: {
            companyMove: digest,
            from: prepared.from,
            to: prepared.to,
            entity: docs.entity,
        },
    });
    const read = async (view, moveId) => {
        const docs = documents(view);
        const none = {
            kind: 'refused',
            reason: 'notAllowed',
            sentence: 'This move does not exist, or you cannot open it.',
        };
        if (!docs || !UUID.test(moveId))
            return none;
        const stored = await ask(view, 'platform.stock_company_move_read($1,$2,$3,$4,$5,$6,NULL)', [...pinned(view, docs), moveId]);
        if (!stored || !('move' in stored))
            return none;
        const company = await companyNames(view, docs.ns, [stored.from, stored.to]);
        const name = await naming(view, docs.ns, stored.lines);
        return {
            kind: 'moved',
            moveId: stored.move,
            at: stored.at,
            from: company(stored.from),
            to: company(stored.to),
            lines: shownLines(stored.lines, name, stored.scale),
            books: stored.books,
            withheld: stored.withheld,
            undo: stored.undoes !== null,
            total: stored.amount !== undefined && stored.scale !== undefined
                ? `${stored.currency ?? ''} ${money(stored.amount, stored.scale)}`
                : null,
            fromDocument: stored.fromDocument,
            toDocument: stored.toDocument,
            documentEntity: docs.entity,
            entryNumbers: {
                from: stored.entries?.from ?? null,
                to: stored.entries?.to ?? null,
            },
            undoes: stored.undoes,
            undoneBy: stored.undoneBy,
        };
    };
    /** The rights of the gateway itself, asked in both companies every time. */
    /**
     * What a press with this key moved already, or null. The read asks both
     * rights first; a key that moved something else answers nothing here.
     */
    const pressed = async (view, docs, subject, requestKey) => {
        const move = pressId(requestKey, 'move');
        if (!(await didMove(view, move)))
            return null;
        const stored = await ask(view, 'platform.stock_company_move_read($1,$2,$3,$4,$5,$6,NULL)', [...pinned(view, docs), move]);
        // A right went away since: that it went is still told, and nothing more.
        if (!stored || !('move' in stored))
            return WENT;
        const same = 'undoes' in subject
            ? stored.undoes === subject.undoes
            : stored.undoes === null &&
                JSON.stringify([
                    stored.from,
                    stored.to,
                    stored.lines.map((l) => [
                        l.item,
                        l.quantity,
                        l.number ?? '',
                        l.from,
                        l.to,
                    ]),
                ]) ===
                    JSON.stringify([
                        subject.ask.from,
                        subject.ask.to,
                        subject.ask.lines.map((l) => [
                            l.item,
                            plainQuantity(l.quantity),
                            canonicalStockTrackingNumber(l.number ?? '') ?? '',
                            subject.ask.fromPlace,
                            subject.ask.toPlace,
                        ]),
                    ]);
        return same ? shownOrWent(view, move) : null;
    };
    /** This person's own press made this move; no right is asked for that. */
    const didMove = (view, move) => ask(view, 'platform.stock_company_move_did($1)', [move]);
    /** It stands, whatever becomes of the reading of it. */
    const shownOrWent = async (view, move) => {
        const moved = await read(view, move).catch(() => null);
        return moved?.kind === 'moved' ? moved : WENT;
    };
    /** The person's yes to exactly what was read; one that ran out is read again. */
    const granted = async (view, docs, prepared, yes) => {
        try {
            await mediation.resolveConfirmationGrant(view, yes.token);
            return mediation.assertConfirmationGrant(view, docs.post, token(docs, prepared, yes.digest), yes.token);
        }
        catch (error) {
            if (error instanceof SemanticOperationConfirmationGrantError)
                throw new Refused('companyMove.changed');
            throw error;
        }
    };
    const admitted = async (view, docs, pair) => {
        const own = await companyIds(view);
        if (!own.includes(pair.from) || !own.includes(pair.to))
            throw new Refused('companyMove.unavailable');
        if (requiresIssueReview(view, docs.post.operationId))
            throw new Refused('companyMove.reviewed');
    };
    return Object.freeze({
        async companies(view) {
            const docs = documents(view);
            const ids = await companyIds(view);
            if (!docs || !ids.length)
                return [];
            const company = await companyNames(view, docs.ns, ids);
            return ids
                .map(company)
                .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
        },
        documentType: (view) => documents(view)?.entity ?? null,
        async pressed(view, requestKey) {
            if (!UUID.test(requestKey))
                return null;
            const move = pressId(requestKey, 'move');
            return (await didMove(view, move)) ? shownOrWent(view, move) : null;
        },
        async recent(view) {
            const docs = documents(view);
            if (!docs)
                return [];
            const ids = await ask(view, 'platform.stock_company_moves_recent($1,$2,$3,$4,$5)', pinned(view, docs));
            const moves = [];
            for (const id of ids) {
                const one = await ask(view, 'platform.stock_company_move_read($1,$2,$3,$4,$5,$6,NULL)', [...pinned(view, docs), id]);
                if (one && 'move' in one)
                    moves.push(one);
            }
            if (!moves.length)
                return [];
            const company = await companyNames(view, docs.ns, [
                ...new Set(moves.flatMap((m) => [m.from, m.to])),
            ]);
            return moves.map((m) => ({
                moveId: m.move,
                at: m.at,
                from: company(m.from).name,
                to: company(m.to).name,
                undo: m.undoes !== null,
                undone: m.undoneBy !== null,
            }));
        },
        read,
        async preview(view, subject) {
            const docs = documents(view);
            if (!docs)
                return {
                    kind: 'refused',
                    reason: 'notAllowed',
                    sentence: COMPANY_MOVE_UNAVAILABLE,
                };
            let prepared = null;
            try {
                prepared = await prepare(view, docs, subject, randomUUID());
                const plan = await ask(view, 'platform.stock_company_move_review($1,$2,$3,$4,$5,$6::jsonb)', [...pinned(view, docs), JSON.stringify(prepared.asked)]);
                // Every check of both postings, in a transaction that is taken back:
                // what is held, booked, short or closed is said before the yes.
                await perform(view, docs, prepared, plan.digest, null).catch((error) => {
                    if (!(error instanceof Rehearsed))
                        throw error;
                });
                const company = await companyNames(view, docs.ns, [plan.from, plan.to]);
                const name = await naming(view, docs.ns, plan.lines);
                const amount = plan.amount !== undefined && plan.scale !== undefined
                    ? money(plan.amount, plan.scale)
                    : null;
                const total = amount === null ? null : `${plan.currency ?? ''} ${amount}`;
                const undo = 'undoes' in prepared.asked;
                const stock = (a) => `${a.stockCode} ${a.stockName}`;
                const pair = (a) => `${a.pairCode} ${a.pairName}`;
                const post = docs.post.operationId;
                const bound = token(docs, prepared, plan.digest);
                return {
                    kind: 'preview',
                    from: company(plan.from),
                    to: company(plan.to),
                    lines: shownLines(plan.lines, name, plan.scale),
                    books: plan.books,
                    withheld: plan.withheld,
                    undo,
                    total,
                    told: companyMoveTold({
                        from: company(plan.from).name,
                        to: company(plan.to).name,
                        books: plan.books,
                        undo,
                        total,
                        lately: plan.lately,
                    }),
                    entries: plan.accounts
                        ? {
                            from: [
                                { side: 'debit', account: pair(plan.accounts.from), amount },
                                {
                                    side: 'credit',
                                    account: stock(plan.accounts.from),
                                    amount,
                                },
                            ],
                            to: [
                                { side: 'debit', account: stock(plan.accounts.to), amount },
                                { side: 'credit', account: pair(plan.accounts.to), amount },
                            ],
                        }
                        : null,
                    digest: plan.digest,
                    grant: () => mediation.issueOrdinaryGrant(view, post, bound),
                };
            }
            catch (error) {
                return refusal(view, docs, prepared, error);
            }
        },
        async confirm(view, subject, yes) {
            const docs = documents(view);
            if (!docs || !UUID.test(yes.requestKey))
                return {
                    kind: 'refused',
                    reason: 'notAllowed',
                    sentence: COMPANY_MOVE_UNAVAILABLE,
                };
            let prepared = null;
            try {
                // An answer that was lost is given again: what this very press moved
                // stands, whatever became of the yes, the goods or the opening since.
                const before = await pressed(view, docs, subject, yes.requestKey);
                if (before)
                    return before;
                prepared = await prepare(view, docs, subject, yes.requestKey);
                const confirmed = await granted(view, docs, prepared, yes);
                await perform(view, docs, prepared, yes.digest, confirmed ?? prepared.keys.move);
            }
            catch (error) {
                return refusal(view, docs, prepared, error);
            }
            return shownOrWent(view, prepared.keys.move);
        },
        async ofDocument(view, entityId, recordId) {
            const docs = documents(view);
            if (!docs || entityId !== docs.entity || !UUID.test(recordId))
                return null;
            const stored = await ask(view, 'platform.stock_company_move_read($1,$2,$3,$4,$5,NULL,$6)', [...pinned(view, docs), recordId]);
            if (!stored)
                return null;
            if ('own' in stored)
                return {
                    side: stored.own,
                    undo: stored.undo,
                    sentence: companyMoveHalfSaid(stored.own, stored.undo, null),
                };
            const side = stored.fromDocument === recordId ? 'from' : 'to';
            const other = side === 'from' ? stored.to : stored.from;
            const { name } = (await companyNames(view, docs.ns, [other]))(other);
            const undo = stored.undoes !== null;
            return {
                moveId: stored.move,
                other: name,
                side,
                undo,
                sentence: companyMoveHalfSaid(side, undo, name),
            };
        },
    });
}
