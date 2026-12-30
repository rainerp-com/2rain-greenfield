/**
 * BULK-1: one change to many records, done in pieces (migration 0410).
 *
 * The AI, a button of a list and a step of a workflow hand in the same
 * description (`bulk-change.ts`). It names a declared operation, so this file
 * knows no record type, no page and no trade, and it gives nobody a right:
 *
 * - `prepare` reads the list as the person, writes down each record with the
 *   revision that was seen, its old and its new values, and says how many.
 * - `advance` does the next pieces, as the person who asks, whose rights are
 *   read again for each record by the operation's own door.
 *
 * Ordinary fields go many together: one transaction, in which each record
 * passes the ordinary door as an imported row does (`withRecordWriterChildRequest`)
 * and is marked as done. So a record is changed and marked, or neither. What
 * that transaction does not take goes by itself, as all other operations do:
 * written down first, then sent under a key of its own, which the door takes
 * once. A record that anyone changed after it was seen is left as it is: by its
 * revision, and by a digest of all else the yes was given to (`seenOf`), which
 * is compared in the transaction that writes.
 *
 * What goes by itself goes in the order of the moments that its operation posts
 * by (`postsBy`): a later one begins when all earlier ones have ended.
 */
import { createHash, randomUUID } from 'node:crypto';
import { canonicalize } from '@north-star/canonical-model';
import { BulkDescriptionSchema, bulkReads, bulkValueOf, bulkValueRefusal, sameBulkValue, writableBulkValue, } from '../../canonical-model/src/bulk-change.js';
import { DOCUMENT_POSTING_ENGINES } from '../../canonical-model/src/document-posting-engines.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import { localName, pinnedCatalog, warnsBeforeMove, } from '../../operations-agent/src/catalog.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { withoutBookDigests } from '../../runtime/src/paired-press.js';
import { SHARED_LIST_QUERY_VERSION } from '../../runtime/src/list-behavior/index.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import { personFacingRefusal } from '../../runtime/src/refusal-sentences.js';
import { moveDeclaresLinkedStep, requiresIssueReview, SEMANTIC_OPERATION_REQUEST_VERSION, SemanticOperationPolicyDeniedError, evaluateRegisteredOperationPrecondition, } from '../../runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION, } from '../../runtime/src/semantic-query-gateway.js';
import { deedAmount, deedMay, } from '../../operations-agent/src/run-rights.js';
import { hasLines, holdItsLines, linesSeen, momentsOf } from './lines-seen.js';
import { MODULE_RUNTIME_READ_ROLE, withModuleRuntimeRole, } from './module-runtime-interpreter.js';
import { commitRecordWrites, recordWriterRequestKey, withRecordWriterChildRequest, } from './record-writer-transaction.js';
import { storageOf } from './release-payload.js';
import { withTrustedRequestRead, withTrustedRequestTransaction, } from './request-context.js';
import { withWorkflowTransaction, } from './workflow-consumer.js';
import { whileItStillRests, WRITE_FENCE_REFUSAL_CODE } from './write-fence.js';
/** The job as described cannot be done; nothing was written. */
export class BulkRefusal extends Error {
    name = 'BulkRefusal';
}
/** It is not there, not theirs, or not in a state for this. */
export class BulkNotNow extends Error {
    name = 'BulkNotNow';
}
/** No record has this id: a list is read from its beginning. */
const NOBODY = '00000000-0000-0000-0000-000000000000';
/** Rows of one read of a list, and of one write into the job. */
const PAGE = 100;
/** One transaction takes this many records at most, and begins no other one
 * after this long: people who work beside it wait for no more than a piece. */
const TOGETHER = { most: 50, milliseconds: 1_000 };
const TOGETHER_LIMITS = {
    statementMs: 10_000,
    lockMs: 2_000,
    totalMs: 30_000,
};
/** Pieces of one job beside each other: a server mostly waits for its database. */
const PIECES_BESIDE = 2;
/** By themselves: beside each other, and how long one that was sent is not
 * sent again by anybody else. */
const ALONE = { beside: 3, most: 12, holdSeconds: 120 };
/** So many in a row that the person has no right to: the right is gone, and
 * trying the rest would only fill the log. */
const NO_RIGHT_AFTER = 10;
/** So often a record is looked at anew because something else was booked
 * between its review and its write. */
const REVIEWED_ANEW = 10;
const EXAMPLES = 5;
/** Reviews that a preview reads beside each other. */
const REVIEWS_BESIDE = 3;
export const BULK_SAYS = {
    already: 'It has this value already.',
    empty: 'A field that the new value is worked out from is empty.',
    tooLarge: 'The new value does not fit the field.',
    notReadable: 'The new value cannot be worked out for this record.',
    notInState: 'It is not in a state in which this can be done.',
    changed: 'It was changed after the preview was made, so it was left as it is.',
    busy: 'Other goods kept being booked just when it was its turn, so nothing was done to it. Do it again.',
    noReview: 'Its review could not be read, so nothing was done to it: it has no lines, or it is no longer in the state for this.',
    noRight: 'You may not do this to this record.',
    needsAPerson: 'A person has to read a warning first, on its own page.',
    notInList: 'It is no longer among the records that this was said of, so it was left as it is.',
    unread: 'Its old value was not shown to you, so it cannot be put back from here.',
};
const keysOf = ({ inputContract }) => new Set(inputContract?.closedArgumentKeys ?? []);
/** What the job rests on: another contract of the operation asks for a new job. */
const contractOf = (operation) => createHash('sha256').update(JSON.stringify(operation)).digest('hex');
/**
 * Many together only for a plain edit of a record's own fields: no yes, no
 * stock, no money, no status, nothing done beside it. All else goes one by one.
 */
const mayGoTogether = (operation) => {
    const keys = keysOf(operation);
    return (operation.effect.kind === 'updateRecordEffect' &&
        operation.tier === 'o0' &&
        operation.confirmation === 'none' &&
        operation.infrastructure?.optimisticRevision === 'compareAndIncrement' &&
        keys.has('patch') &&
        keys.has('expectedRevision'));
};
const seenOf = ({ about, lines, review }) => about === null && lines === null && review === null
    ? null
    : createHash('sha256')
        .update(canonicalize([about, lines, review]))
        .digest('hex');
/** Where the operation says what amount it is about (its approval). */
const amountOf = ({ effect }) => effect.kind === 'transitionStateEffect' ? effect.approval?.amount : undefined;
/**
 * The field of the record that an operation declares its posting to be dated
 * by: that of a posted document, that of an item that is owed, or that which a
 * posting engine says of an operation of its own. `null`: it declares none, so
 * its records go in the order of their ids.
 */
export function postsBy(operation, entityId) {
    const roles = operation.documentPosting?.roles ?? {};
    const { openItem } = operation;
    const issue = openItem && ('issue' in openItem ? openItem.issue : openItem);
    return (roles.effectiveAt ??
        roles.date ??
        (isOpenItemIssue(issue)
            ? issue.item.posting?.documentDateFieldId
            : undefined) ??
        DOCUMENT_POSTING_ENGINES.map((engine) => operation.effect.kind === 'registeredCapabilityEffect' &&
            operation.effect.capability.targetId === engine.capabilityId
            ? engine.legacyPostsBy?.(operation, entityId)
            : undefined).find((fieldId) => fieldId !== undefined) ??
        null);
}
/** That amount, where these values of a record have it. */
function movesOf({ fieldId, currencyFieldId, currencyCode, }, values) {
    const total = values[fieldId];
    const currency = currencyFieldId ? values[currencyFieldId] : currencyCode;
    return typeof total === 'string' && typeof currency === 'string'
        ? {
            currency,
            total: String(writableBulkValue({ fieldKind: 'moneyFieldType' }, total)),
        }
        : null;
}
const inWords = (moves) => moves && `${moves.currency} ${moves.total}`;
const FITS = [
    'updateRecordEffect',
    'archiveRecordEffect',
    'restoreRecordEffect',
    'transitionStateEffect',
    'registeredCapabilityEffect',
];
function labelOf(record) {
    const texts = Object.entries(record.values).filter((entry) => typeof entry[1] === 'string' && entry[1] !== '');
    for (const suffix of ['_number', '_name', '_sku', '_code', '_title']) {
        const found = texts.find(([id]) => localName(id).endsWith(suffix));
        if (found)
            return found[1].slice(0, 300);
    }
    return null;
}
/** An exact amount added to what is there, as decimal text. */
function added(sum, amount) {
    const parts = [sum ?? '0', amount].map((one) => /^(-?)(\d+)(?:\.(\d+))?$/u.exec(one));
    if (parts.some((one) => !one))
        return null;
    const places = Math.max(...parts.map((one) => one[3]?.length ?? 0));
    // A credit and a bill do not cancel out: what is moved counts.
    const total = parts.reduce((all, one) => all + BigInt(one[2] + (one[3] ?? '').padEnd(places, '0')), 0n);
    const digits = String(total).padStart(places + 1, '0');
    return places
        ? `${digits.slice(0, -places)}.${digits.slice(-places)}`
        : digits;
}
export class BulkJobs {
    pool;
    operations;
    queries;
    mediation;
    snapshot;
    receipt;
    limits;
    constructor(pool, operations, queries, mediation, 
    /** All pages of the list as they are at one moment. */
    snapshot, 
    /** Whether an operation was done under a key, whatever became of its answer. */
    receipt, 
    /** The limits that hold for the AI in a company; only to be read. */
    limits) {
        this.pool = pool;
        this.operations = operations;
        this.queries = queries;
        this.mediation = mediation;
        this.snapshot = snapshot;
        this.receipt = receipt;
        this.limits = limits;
    }
    #file = null;
    /** EXCEL-IN-1: who does the jobs whose records are the rows of a file. */
    rowsOfFilesBy(doer) {
        this.#file = doer;
    }
    #doerOf({ description }) {
        if (!description.file)
            return null;
        if (!this.#file)
            throw new BulkRefusal('Files are not read here.');
        return this.#file;
    }
    /** The three steps by which a job is put together, for a doer. */
    make(view, companyId, jobId, description, contract, together, restOf = null) {
        return this.#ask(view, 'bulk_job_make($1,$2,$3,$4,$5,$6)', [
            companyId,
            jobId,
            JSON.stringify(BulkDescriptionSchema.parse(description)),
            contract,
            together,
            restOf,
        ]);
    }
    gather(view, companyId, jobId, first, rows) {
        return this.#ask(view, 'bulk_job_gather($1,$2,$3,$4)', [
            companyId,
            jobId,
            first,
            JSON.stringify(rows),
        ]);
    }
    show(view, companyId, jobId) {
        return this.#ask(view, 'bulk_job_show($1,$2)', [companyId, jobId]);
    }
    #ask(view, call, values) {
        return withTrustedRequestTransaction(this.pool, trustedContextForRequestRuntimeView(view), (client) => ask(client, call, values));
    }
    /** The operation as it stands now, or why it is none for many records. */
    #operation(view, operationId) {
        const catalog = pinnedCatalog(view);
        const operation = catalog.operations.find((one) => one.operationId === operationId);
        if (!operation)
            throw new BulkRefusal('There is no such operation.');
        const { kind } = operation.effect;
        if (!FITS.includes(kind) || !keysOf(operation).has('recordId'))
            throw new BulkRefusal('This operation is not one that changes records that are there.');
        // Without it a record that was changed since could not be told.
        if (!keysOf(operation).has('expectedRevision'))
            throw new BulkRefusal('This operation does not say which state of a record it rests on, so it cannot be done to many at once.');
        if (moveDeclaresLinkedStep(view, operationId) ||
            ('opens' in operation && operation.opens) ||
            ('lineFill' in operation && operation.lineFill) ||
            ('booking' in operation && operation.booking) ||
            ('billAgain' in operation && operation.billAgain) ||
            ('documentSend' in operation && operation.documentSend))
            throw new BulkRefusal('This operation asks something of its own for each record, so it is done on the record’s page.');
        return { catalog, operation };
    }
    /**
     * Finds the records, works out what each would get, and keeps it. Nothing
     * is changed. How long it takes grows with the number; nothing refuses it.
     */
    prepare(view, companyId, described) {
        return this.#prepare(view, companyId, described, null);
    }
    /** `restOf`: a stopped job, of which only what was not done is meant. */
    async #prepare(view, companyId, described, restOf) {
        const parsed = BulkDescriptionSchema.safeParse(described);
        if (!parsed.success)
            throw new BulkRefusal(`The job is not described well: ${parsed.error.issues[0]?.path.join('.') ?? ''} ${parsed.error.issues[0]?.message ?? ''}`);
        const description = parsed.data;
        const { catalog, operation } = this.#operation(view, description.operationId);
        const list = catalog.query(description.queryId);
        if (!list ||
            list.queryType !== 'list' ||
            list.sourceEntityId !== catalog.operationEntity(operation))
            throw new BulkRefusal('The list does not show the records that this operation changes.');
        const scope = list.legalEntityScope?.operand.parameterId;
        if (scope && description.list[scope] !== companyId)
            throw new BulkRefusal('The list is of another company.');
        const contract = operation.inputContract;
        const keys = keysOf(operation);
        const fields = new Map((contract?.fields ?? []).map((one) => [one.fieldId, one]));
        const writable = new Set(contract?.writableFieldIds ?? []);
        const change = Object.entries(description.change);
        if (change.length > 0 !== keys.has('patch'))
            throw new BulkRefusal(keys.has('patch')
                ? 'Nothing is said about what the records get.'
                : 'This operation takes no new values.');
        if (description.arguments && !keys.has('arguments'))
            throw new BulkRefusal('This operation asks nothing beside the record.');
        for (const [fieldId, value] of change) {
            const target = fields.get(fieldId);
            if (!target || !writable.has(fieldId))
                throw new BulkRefusal(`${localName(fieldId)} is not a field it writes.`);
            const refused = bulkValueRefusal(target, value);
            if (refused)
                throw new BulkRefusal(refused === 'readsALink'
                    ? 'A new value is worked out from the record’s own fields only.'
                    : `${localName(fieldId)} is no number and no date, so it cannot be worked out.`);
            if ('set' in value) {
                if (value.set === null && target.required)
                    throw new BulkRefusal(`${localName(fieldId)} cannot be empty.`);
                if (target.enumOptionIds.length > 0 &&
                    value.set !== null &&
                    !target.enumOptionIds.includes(String(value.set)))
                    throw new BulkRefusal(`${localName(fieldId)} takes one of: ${target.enumOptionIds.join(', ')}.`);
            }
        }
        const amount = amountOf(operation);
        // Old values, what the new ones are worked out from, and what it moves.
        const needed = [
            ...new Set([
                ...change.flatMap(([fieldId, value]) => [fieldId, ...bulkReads(value)]),
                ...(amount ? [amount.fieldId] : []),
                ...(amount?.currencyFieldId ? [amount.currencyFieldId] : []),
            ]),
        ];
        const beside = this.#besideList(catalog, list, needed);
        const reviewed = requiresIssueReview(view, operation.operationId);
        let amounts = operation.tier === 'o0' || amount || reviewed ? {} : null;
        const move = (moves) => {
            if (!amounts)
                return;
            const sum = moves && added(amounts[moves.currency], moves.total);
            if (!moves || sum === null)
                amounts = null;
            else
                amounts[moves.currency] = sum;
        };
        const storage = await storageOf(this.pool, view);
        const lined = 
        // Many together only change fields of the record by its own fields, which
        // its revision tells; a list has no total that is worked out from lines.
        !mayGoTogether(operation) && hasLines(storage, list.sourceEntityId);
        const moment = postsBy(operation, list.sourceEntityId);
        const jobId = randomUUID();
        const make = () => this.#ask(view, 'bulk_job_make($1,$2,$3,$4,$5,$6)', [
            companyId,
            jobId,
            JSON.stringify(description),
            contractOf(operation),
            mayGoTogether(operation),
            restOf,
        ]);
        // The rest of a job is looked at only after the database said that nothing
        // of that job is under way: what is read then is what it left.
        let rest = null;
        if (restOf) {
            await make();
            rest = new Map((await this.#allRecords(view, companyId, restOf, [
                'open',
                'alone',
                'failed',
            ])).map((one) => [one.recordId, one]));
        }
        const wanted = rest
            ? { ...description, recordIds: [...rest.keys()] }
            : description;
        const found = new Map();
        await this.snapshot(async () => {
            for await (const page of this.#pages(view, wanted)) {
                const read = (work) => withTrustedRequestRead(this.pool, trustedContextForRequestRuntimeView(view), (client, snapshot) => snapshot
                    ? work(client)
                    : withModuleRuntimeRole(client, () => work(client)), MODULE_RUNTIME_READ_ROLE);
                const lines = lined && page.length > 0
                    ? await read((client) => linesSeen(client, storage, list.sourceEntityId, page.map(({ recordId }) => recordId)))
                    : null;
                const more = beside
                    ? await this.#valuesOf(view, beside, companyId, page.map(({ recordId }) => recordId))
                    : null;
                // As the server, for everybody: who may post it may not always see its
                // date. It is kept beside the record and is in no answer.
                const moments = moment !== null && page.length > 0
                    ? await read((client) => momentsOf(client, storage, list.sourceEntityId, moment, page.map(({ recordId }) => recordId)))
                    : null;
                for (const record of page) {
                    const values = { ...more?.get(record.recordId), ...record.values };
                    const worked = change.map(([fieldId, value]) => [
                        fieldId,
                        bulkValueOf(fields.get(fieldId), value, values),
                    ]);
                    const cannot = worked.flatMap(([, one]) => 'cannot' in one ? [one.cannot] : [])[0];
                    const after = Object.fromEntries(worked.flatMap(([fieldId, one]) => 'value' in one &&
                        !(Object.hasOwn(values, fieldId) &&
                            sameBulkValue(fields.get(fieldId), one.value, values[fieldId]))
                        ? [[fieldId, one.value]]
                        : []));
                    const why = cannot
                        ? BULK_SAYS[cannot]
                        : change.length > 0 && Object.keys(after).length === 0
                            ? BULK_SAYS.already
                            : evaluateRegisteredOperationPrecondition(operation.precondition, values).outcome === 'refused'
                                ? BULK_SAYS.notInState
                                : null;
                    const moves = !why && amount
                        ? // A list has no total that is worked out from lines.
                            (movesOf(amount, values) ??
                                (await this.#movesNow(view, catalog, amount, companyId, record.recordId)))
                        : null;
                    if (!why && amount)
                        move(moves);
                    const about = inWords(moves);
                    const its = lines?.get(record.recordId) ?? null;
                    found.set(record.recordId, {
                        record,
                        before: Object.fromEntries(Object.keys(after).flatMap((fieldId) => Object.hasOwn(values, fieldId)
                            ? [
                                [
                                    fieldId,
                                    writableBulkValue(fields.get(fieldId), values[fieldId]),
                                ],
                            ]
                            : [])),
                        after: why ? {} : after,
                        at: moments?.get(record.recordId) ?? null,
                        why,
                        about,
                        lines: its,
                        seen: why ? null : seenOf({ about, lines: its, review: null }),
                    });
                }
            }
        });
        if (reviewed)
            for (const moves of await this.#reviews(view, companyId, operation.operationId, [...found.values()].filter(({ why }) => why === null)))
                if (moves !== 'none')
                    move(moves);
        if (!restOf)
            await make();
        const waves = new Map([...new Set([...found.values()].map(({ at }) => at ?? Infinity))]
            .sort((a, b) => a - b)
            .map((at, index) => [at, index + 1]));
        // By record id: two jobs over the same records then lock them in one order.
        // Beside it the place of its moment among the others, by which it goes when
        // it goes by itself; a record without that moment goes last.
        const rows = [
            ...[...found].map(([id, { record, before, after, at, seen, why }]) => ({
                id,
                wave: moment === null ? null : waves.get(at ?? Infinity),
                revision: record.revision,
                label: labelOf(record),
                before,
                after,
                seen,
                state: why ? 'skipped' : 'open',
                why,
            })),
            // Of a rest none goes missing without a word.
            ...[...(rest ?? [])].flatMap(([id, { label }]) => found.has(id)
                ? []
                : [
                    {
                        id,
                        wave: null,
                        revision: 1,
                        label,
                        before: {},
                        after: {},
                        seen: null,
                        state: 'skipped',
                        why: BULK_SAYS.notInList,
                    },
                ]),
        ].sort((a, b) => (a.id < b.id ? -1 : 1));
        for (let from = 0; from < rows.length; from += PAGE * 10)
            await this.#ask(view, 'bulk_job_gather($1,$2,$3,$4)', [
                companyId,
                jobId,
                from + 1,
                JSON.stringify(rows.slice(from, from + PAGE * 10)),
            ]);
        const job = await this.#ask(view, 'bulk_job_show($1,$2)', [
            companyId,
            jobId,
        ]);
        let stays = 0;
        for (let before = restOf; before !== null;) {
            const one = await this.look(view, companyId, before);
            stays += one.skipped;
            before = one.restOf;
        }
        return this.#shown(view, job, amounts, stays);
    }
    /**
     * What each of these would book, by the operation's own review, read as the
     * review at its turn is. `none`: it cannot be done now, so it moves nothing;
     * its own turn says why.
     */
    async #reviews(view, companyId, operationId, found) {
        const moves = [];
        const next = found.values();
        const read = async () => {
            for (const one of next) {
                const { about, lines, record } = one;
                let review = 'refused';
                try {
                    const issue = await this.operations.prepareIssueConfirmation(view, operationId, record.recordId, companyId);
                    if (issue.review.input.expectedRevision !== record.revision) {
                        one.why = BULK_SAYS.changed;
                        continue;
                    }
                    review = withoutBookDigests(issue.review.input);
                    moves.push(issue.review.money ?? null);
                }
                catch (error) {
                    if (connectionLost(error) || releaseMoved(error))
                        throw error;
                    moves.push('none');
                }
                one.seen = seenOf({ about, lines, review });
            }
        };
        await Promise.all(Array.from({ length: REVIEWS_BESIDE }, read));
        return moves;
    }
    async #shown(view, job, amounts, stays = 0) {
        const [examples, left] = await Promise.all([
            this.records(view, job.companyId, job.jobId, ['open'], 0, EXAMPLES),
            this.reasons(view, job.companyId, job.jobId),
        ]);
        return { job, examples, left, amounts, stays };
    }
    /** The list page by page, or the ticked rows of it. */
    async *#pages(view, { queryId, list: asked, recordIds }) {
        const request = isObject(asked.list) ? asked.list : {};
        const read = async (more) => {
            const result = await this.queries.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId,
                arguments: {
                    includeArchived: false,
                    ...asked,
                    list: {
                        matchMode: 'substring',
                        relationLabels: [],
                        schemaVersion: SHARED_LIST_QUERY_VERSION,
                        search: '',
                        ...request,
                        sort: [],
                        pageSize: PAGE,
                        cursor: null,
                        ...more,
                    },
                },
            });
            if (result.outcome === 'unsupported')
                throw new BulkRefusal('This list cannot be read record by record.');
            return result;
        };
        // A list may itself stand for certain records only: ticked rows are then
        // those of them.
        const only = Array.isArray(request.recordIds)
            ? new Set(request.recordIds.map(String))
            : null;
        if (recordIds || only) {
            const all = [...new Set(recordIds ?? only)].filter((id) => !only || only.has(id));
            for (let from = 0; from < all.length; from += PAGE)
                yield (await read({ recordIds: all.slice(from, from + PAGE) })).records;
            return;
        }
        // Behind the last one, not by page number: a page costs the same however
        // many records there are.
        for (let last = NOBODY; last !== undefined;) {
            const result = await read({ afterRecordId: last });
            yield result.records;
            last = result.listCoverage?.hasMore
                ? result.records.at(-1)?.recordId
                : undefined;
        }
    }
    /** Another list of the same record type that shows what this one leaves out. */
    #besideList(catalog, list, needed) {
        const shows = (one) => new Set(one.selections.map(({ fieldId }) => fieldId));
        const missing = needed.filter((fieldId) => !shows(list).has(fieldId));
        if (missing.length === 0)
            return null;
        return (catalog.queries.find((one) => one.queryType === 'list' &&
            one.sourceEntityId === list.sourceEntityId &&
            one.queryId !== list.queryId &&
            missing.every((fieldId) => shows(one).has(fieldId))) ?? null);
    }
    async #valuesOf(view, query, companyId, recordIds) {
        if (recordIds.length === 0)
            return new Map();
        const scope = query.legalEntityScope?.operand.parameterId;
        const found = new Map();
        for await (const page of this.#pages(view, {
            operationId: '',
            queryId: query.queryId,
            list: scope ? { [scope]: companyId } : {},
            recordIds: [...recordIds],
            change: {},
        }))
            for (const { recordId, values } of page)
                found.set(recordId, values);
        return found;
    }
    /** What an owner of the business is told of all of them in a company. */
    ofCompany(view, companyId) {
        return new BulkJobsOfCompany(this.pool, trustedContextForRequestRuntimeView(view), companyId);
    }
    look(view, companyId, jobId) {
        return this.#ask(view, 'bulk_job_look($1,$2)', [companyId, jobId]);
    }
    /** Whether it was begun under this key: a yes whose answer was lost. */
    async begunUnder(view, companyId, jobId, key) {
        try {
            return (await this.look(view, companyId, jobId)).startKey === key;
        }
        catch (error) {
            if (error instanceof BulkNotNow)
                return false;
            throw error;
        }
    }
    /** This person's jobs here that wait or run, or ended in the last day; the
     * newest first, without the ticked rows. */
    mine(view, companyId, most = 50) {
        return this.#ask(view, 'bulk_jobs_mine($1,$2)', [
            companyId,
            most,
        ]);
    }
    records(view, companyId, jobId, states, after = 0, most = 100) {
        return this.#ask(view, 'bulk_job_rows($1,$2,$3,$4,$5)', [companyId, jobId, states, after, most]);
    }
    /** All of them, however many. */
    async #allRecords(view, companyId, jobId, states) {
        const all = [];
        for (;;) {
            const some = await this.records(view, companyId, jobId, states, all.at(-1)?.ordinal ?? 0, 1000);
            all.push(...some);
            if (some.length < 1000)
                return all;
        }
    }
    reasons(view, companyId, jobId) {
        return this.#ask(view, 'bulk_job_reasons($1,$2)', [
            companyId,
            jobId,
        ]);
    }
    /** The one yes. The same key again begins nothing a second time. `deed`: an
     * AI begins it; without one a person does, and the history says so. */
    begin(view, companyId, jobId, key, deed = null) {
        return this.#turn(view, companyId, jobId, 'begin', key, null, deed);
    }
    turn(view, companyId, jobId, turn) {
        return this.#turn(view, companyId, jobId, turn, null, null);
    }
    #turn(view, companyId, jobId, turn, key, why, deed = null) {
        return this.#ask(view, 'bulk_job_turn($1,$2,$3,$4,$5,$6)', [
            companyId,
            jobId,
            turn,
            key,
            why,
            deed && JSON.stringify(deed),
        ]);
    }
    /**
     * The job, over. One that waits by itself, because it cannot go on, is
     * stopped; one that a person paused is theirs to stop. Of what was sent and
     * never answered it is asked now what became of it.
     */
    async #over(view, companyId, jobId) {
        let job = await this.look(view, companyId, jobId);
        if (job.state === 'paused' && job.why)
            job = await this.#turn(view, companyId, jobId, 'stop', null, job.why);
        if (job.emptied)
            throw new BulkNotNow(GONE);
        if (job.state !== 'stopped')
            return job;
        const marks = [];
        for (const { ordinal, underWay } of await this.#allRecords(view, companyId, jobId, ['begun'])) {
            const done = await this.receipt(job.description.operationId, recordWriterRequestKey('commit', jobId, 1, ordinal, 2));
            if (done)
                marks.push({ ordinal, state: 'done', revision: done.revision });
            else if (!underWay)
                marks.push({ ordinal, state: 'alone' });
        }
        return marks.length === 0
            ? job
            : this.#ask(view, 'bulk_job_mark($1,$2,$3)', [
                companyId,
                jobId,
                JSON.stringify(marks),
            ]);
    }
    /**
     * A new job of the records of a stopped one whose turn never came or that
     * were refused, looked at as they are now, with a preview and a yes of its
     * own. Those that it left as they are stay so. So nothing is done
     * twice, which choosing the records again would do: those that were done
     * match as before. It is taken up once.
     */
    async rest(view, companyId, jobId) {
        const over = await this.#over(view, companyId, jobId);
        const { description, undoOf } = over;
        const doer = undoOf ? null : this.#doerOf(over);
        if (doer)
            return this.#shown(view, await doer.rest(view, over), null);
        // An undo that takes what this one did not.
        return undoOf
            ? this.undo(view, companyId, undoOf, this.#doerOf(over)?.laterDay?.(over) ?? null)
            : this.#prepare(view, companyId, description, jobId);
    }
    /**
     * A job that puts back what another one did: each old value, where nobody
     * changed the record since. It is shown, and begun, like any other. It takes
     * what an earlier one did not get to.
     */
    async undo(view, companyId, jobId, 
    /** BOOKS-IN-1: a later day for what stayed because the month of its own day
     * was closed. Everything else is tried on its own day. */
    later = null) {
        const over = await this.#over(view, companyId, jobId);
        const doer = this.#doerOf(over);
        if (doer) {
            const contract = await doer.contract(view, { ...over, undoOf: jobId });
            if (contract === null)
                throw new BulkRefusal(doer.mayNotGoBack?.(over) ??
                    'You may not take this back: it takes the right to archive these records.');
            const back = await this.#ask(view, 'bulk_job_undo($1,$2,$3,$4,$5,$6,$7::date)', [
                companyId,
                jobId,
                randomUUID(),
                contract,
                doer.backTogether?.(over) ?? true,
                BULK_SAYS.unread,
                later,
            ]);
            return this.#shown(view, back, null);
        }
        const { operation } = this.#operation(view, over.description.operationId);
        if (operation.effect.kind !== 'updateRecordEffect')
            throw new BulkRefusal('This cannot be put back with one button: only changed fields can.');
        const job = await this.#ask(view, 'bulk_job_undo($1,$2,$3,$4,$5,$6)', [
            companyId,
            jobId,
            randomUUID(),
            contractOf(operation),
            mayGoTogether(operation),
            BULK_SAYS.unread,
        ]);
        return this.#shown(view, job, {});
    }
    /**
     * Does the next pieces, for about so long, as this person. Safe to call at
     * any time, by several at once, and after a break: each piece is somebody's
     * alone, and what is done is never done again.
     */
    async advance(view, companyId, jobId, milliseconds, signal) {
        const until = performance.now() + milliseconds;
        let job = await this.look(view, companyId, jobId);
        let denied = 0;
        const doer = job.description.file ? this.#doerOf(job) : null;
        if (doer && job.state === 'gathering') {
            await doer.check(view, job, milliseconds, signal);
            return this.look(view, companyId, jobId);
        }
        while (job.state === 'running' && !signal?.aborted) {
            let how;
            let contract;
            try {
                how =
                    doer ?? this.#operation(view, job.description.operationId).operation;
                contract =
                    'together' in how
                        ? await how.contract(view, job)
                        : contractOf(how);
            }
            catch (error) {
                if (!(error instanceof BulkRefusal))
                    throw error;
                return this.#turn(view, companyId, jobId, 'pause', null, 'changed');
            }
            if (contract === null)
                return this.#turn(view, companyId, jobId, 'pause', null, 'noRight');
            if (contract !== job.contract)
                return this.#turn(view, companyId, jobId, 'pause', null, 'changed');
            if (await this.#limited(view, job))
                return this.#turn(view, companyId, jobId, 'pause', null, 'limit');
            const together = job.together ? await this.#pieces(view, job, how) : 0;
            // The application was published in between. Nothing was written; it goes
            // on with the next turn, which begins with the application as it is then.
            if (together === 'moved')
                return this.look(view, companyId, jobId);
            const alone = await this.#alone(view, job, how);
            if (alone.moved)
                return this.look(view, companyId, jobId);
            denied =
                alone.taken > 0 && alone.denied === alone.taken
                    ? denied + alone.denied
                    : 0;
            job = await this.look(view, companyId, jobId);
            if (denied >= NO_RIGHT_AFTER && job.state === 'running')
                return this.#turn(view, companyId, jobId, 'pause', null, 'noRight');
            // The rest is in other hands, or was sent and waits for its answer.
            const now = performance.now();
            if (now >= until)
                return job;
            if (together === 0 && alone.taken === 0) {
                // Pieces that follow each other: this one looks on as it goes.
                if (!doer || doer.beside(job))
                    return job;
                await new Promise((resolve) => setTimeout(resolve, Math.min(250, until - now)));
            }
        }
        return job;
    }
    /** Whether the company set the AI a limit since that this job runs into.
     * Asked before each piece, as before every deed of the AI. */
    async #limited(view, job) {
        const { deed } = job;
        if (!deed)
            return false;
        const limits = await this.limits(view, job.companyId);
        const amount = deedAmount(deed.amount?.currency, deed.amount?.total);
        return deed.kinds.some((kind) => deedMay(limits, 
        // A limit for when nobody is there was asked when the person's talk
        // began it; its records are one deed of that moment.
        true, { kind, bulk: true, recordTypeIds: deed.recordTypeIds, amount }, 1, 
        // What was done before was added up when it was begun.
        [], deed.byPerson
            ? {
                showed: (limitId) => deed.showed?.includes(limitId) === true,
                amount,
            }
            : null).may !== 'do');
    }
    /** Who did it, for the history of each record. */
    #channelOf = ({ deed }) => (deed ? 'AGENT' : 'UI');
    #inputOf(operation, job, { recordId, revision, after }) {
        const keys = keysOf(operation);
        return {
            recordId,
            ...(keys.has('legalEntityId') ? { legalEntityId: job.companyId } : {}),
            ...(keys.has('expectedRevision') ? { expectedRevision: revision } : {}),
            ...(keys.has('patch') ? { patch: after } : {}),
            ...(keys.has('relations') ? { relations: {} } : {}),
            ...(job.description.arguments
                ? {
                    arguments: job.description
                        .arguments,
                }
                : {}),
        };
    }
    /** Some pieces beside each other; how many records they took. The records of
     * one are held by it alone. All have ended before a fault is told. `moved`:
     * another release is live. */
    async #pieces(view, job, how) {
        const { total, done, skipped, failed } = job;
        const left = Math.ceil((total - done - skipped - failed) / TOGETHER.most);
        const beside = 'together' in how && !how.beside(job) ? 1 : PIECES_BESIDE;
        const ended = await Promise.allSettled(Array.from({ length: Math.min(beside, left) }, () => this.#together(view, job, how)));
        let sum = 0;
        let moved = false;
        for (const one of ended) {
            if (one.status === 'rejected')
                throw one.reason;
            if (one.value === 'moved')
                moved = true;
            else
                sum += one.value;
        }
        return moved ? 'moved' : sum;
    }
    /** Asked in the transaction that writes, before it changes anything: whether
     * the lines and the rest of what the yes was given to are as they were. */
    async #stillAsSeen(view, operation, { recordId, seen }, { about, review }) {
        const storage = await storageOf(this.pool, view);
        const entityId = pinnedCatalog(view).operationEntity(operation);
        const lined = hasLines(storage, entityId);
        return async (client) => {
            const lines = lined
                ? await withModuleRuntimeRole(client, async () => {
                    await holdItsLines(client, storage, entityId, recordId);
                    return (await linesSeen(client, storage, entityId, [recordId])).get(recordId);
                })
                : null;
            if (seenOf({ about, lines, review }) !== seen)
                throw new SeenChanged();
        };
    }
    /** One transaction of records; how many it took. */
    async #together(view, job, how) {
        const doer = 'together' in how ? how : null;
        const operation = how;
        const began = performance.now();
        let taken = [];
        try {
            return await commitRecordWrites(this.pool, trustedContextForRequestRuntimeView(view), randomUUID(), async (client) => {
                // One after another, also where two servers do the job.
                if (doer && !doer.beside(job)) {
                    const { rows } = await client.query('SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS mine', [`bulk-job in order ${job.jobId}`]);
                    if (!rows[0].mine)
                        return 0;
                }
                taken = await ask(client, 'bulk_job_take($1,$2,false,$3,0)', [job.companyId, job.jobId, doer?.most(job) ?? TOGETHER.most]);
                const goOn = () => performance.now() - began <= TOGETHER.milliseconds;
                const marks = doer
                    ? [...(await doer.together(client, view, job, taken, goOn))]
                    : [];
                for (const one of doer ? [] : taken) {
                    if (performance.now() - began > TOGETHER.milliseconds)
                        break;
                    try {
                        const result = await withRecordWriterChildRequest(view, (child) => this.operations.invoke(child, {
                            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                            operationId: operation.operationId,
                            input: this.#inputOf(operation, job, one),
                            idempotencyKey: recordWriterRequestKey('commit', job.jobId, 1, one.ordinal, 1),
                            confirmationGrant: null,
                        }, this.mediation.issueInvocation(child, this.#channelOf(job))), 'once');
                        marks.push(result.outcome === 'succeeded'
                            ? {
                                ordinal: one.ordinal,
                                state: 'done',
                                revision: result.readBack?.revision ?? null,
                            }
                            : { ordinal: one.ordinal, state: 'alone' });
                    }
                    catch (error) {
                        if (releaseMoved(error))
                            throw error;
                        // Its part was taken back. The ordinary door says why, and keeps
                        // the refusal where it keeps every other.
                        marks.push({ ordinal: one.ordinal, state: 'alone' });
                    }
                }
                if (marks.length > 0)
                    await ask(client, 'bulk_job_mark($1,$2,$3)', [
                        job.companyId,
                        job.jobId,
                        JSON.stringify(marks),
                    ]);
                return marks.length;
            }, doer?.limits ?? TOGETHER_LIMITS);
        }
        catch (error) {
            if (releaseMoved(error))
                return 'moved';
            if (connectionLost(error) || taken.length === 0)
                throw error;
            // One of them spoiled it for all when it was to be kept, or it took too
            // long. Nothing of it stands. Each goes by itself, and the one says why.
            await this.#ask(view, 'bulk_job_mark($1,$2,$3)', [
                job.companyId,
                job.jobId,
                JSON.stringify(taken.map(({ ordinal }) => ({ ordinal, state: 'alone' }))),
            ]);
            return taken.length;
        }
    }
    /** Records by themselves, a few of one moment beside each other. */
    async #alone(view, job, how) {
        const taken = await this.#ask(view, 'bulk_job_take($1,$2,true,$3,$4)', [job.companyId, job.jobId, ALONE.most, ALONE.holdSeconds]);
        let denied = 0;
        let moved = false;
        /** One of an order ended without an answer: none may go before it. */
        let waits = false;
        let beside = ALONE.beside;
        const anew = new Map();
        // Those of one moment beside each other. The next moment begins when all of
        // them have ended, so nothing overtakes what is to be posted before it.
        for (const wave of new Set(taken.map((one) => one.wave))) {
            const queue = taken.filter((one) => one.wave === wave);
            let running = Math.min(beside, queue.length);
            const next = async () => {
                for (let one = queue.shift(); one; one = queue.shift()) {
                    const { ordinal } = one;
                    let mark = moved || waits
                        ? { ordinal, state: 'alone' }
                        : 'together' in how
                            ? await this.#oneOf(how, view, job, one)
                            : await this.#one(view, job, how, one);
                    if (mark === 'anew') {
                        const times = (anew.get(ordinal) ?? 0) + 1;
                        anew.set(ordinal, times);
                        if (times < REVIEWED_ANEW) {
                            queue.push(one);
                            // Those beside it are in each other's way: one fewer from here on.
                            // Whoever is left takes it.
                            if (running === 1)
                                continue;
                            beside = running - 1;
                            break;
                        }
                        mark = {
                            ordinal,
                            state: 'failed',
                            why: 'busy' in how ? how.busy : BULK_SAYS.busy,
                        };
                    }
                    if (mark === null) {
                        waits = wave !== null;
                        continue;
                    }
                    if (mark.state === 'alone' && !waits)
                        moved = true;
                    if (mark.why === BULK_SAYS.noRight)
                        denied += 1;
                    await this.#ask(view, 'bulk_job_mark($1,$2,$3)', [
                        job.companyId,
                        job.jobId,
                        JSON.stringify([mark]),
                    ]);
                }
                running -= 1;
            };
            await Promise.all(Array.from({ length: running }, next));
        }
        return { taken: taken.length, denied, moved };
    }
    /** One record of a doer, marked in the transaction that does it. */
    async #oneOf(doer, view, job, one) {
        const { ordinal } = one;
        try {
            const own = doer.one(view, job, one);
            if (own)
                return await own;
            return await commitRecordWrites(this.pool, trustedContextForRequestRuntimeView(view), randomUUID(), async (client) => {
                const marks = await doer.together(client, view, job, [one], () => true);
                await ask(client, 'bulk_job_mark($1,$2,$3)', [
                    job.companyId,
                    job.jobId,
                    JSON.stringify(marks),
                ]);
                return marks[0] ?? null;
            }, doer.limits);
        }
        catch (error) {
            if (connectionLost(error))
                return null;
            if (releaseMoved(error))
                return { ordinal, state: 'alone' };
            // Somebody else holds what it needs: nothing was done, so it goes again.
            if (uncertainFailure(error))
                return 'anew';
            return { ordinal, ...refusalOf(error) };
        }
    }
    /** What amount a record is about now, by the read that its operation names. */
    async #movesNow(view, catalog, amount, companyId, recordId) {
        const query = catalog.query(amount.queryId);
        if (query?.queryType !== 'get')
            return null;
        const scope = query.legalEntityScope?.operand.parameterId;
        const { records } = await this.queries.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: query.queryId,
            arguments: { recordId, ...(scope ? { [scope]: companyId } : {}) },
        });
        return records[0]?.recordId === recordId
            ? movesOf(amount, records[0].values)
            : null;
    }
    /** One record through its ordinary door; `null`: how it ended is not known,
     * and the receipt is asked when its time is over. `alone`: the application was
     * published in between, so it waits for the next turn. `anew`: something else
     * was booked between its review and its write, so its review is read again. */
    async #one(view, job, operation, one) {
        const { ordinal } = one;
        const { operationId } = operation;
        const key = recordWriterRequestKey('commit', job.jobId, 1, ordinal, 2);
        if (one.again) {
            const before = await this.receipt(operationId, key);
            if (before)
                return { ordinal, state: 'done', revision: before.revision };
        }
        let changed = false;
        let unread = false;
        try {
            const amount = amountOf(operation);
            const about = amount && one.seen
                ? inWords(await this.#movesNow(view, pinnedCatalog(view), amount, job.companyId, one.recordId))
                : null;
            let input = this.#inputOf(operation, job, one);
            let grant = null;
            let review = null;
            if (warnsBeforeMove(pinnedCatalog(view).operations, operation)) {
                const stop = await this.operations.previewMoveStop(view, operationId, one.recordId, job.companyId);
                const warnings = await this.operations.previewMoveWarnings(view, operationId, one.recordId, job.companyId);
                if (stop)
                    return { ordinal, state: 'failed', why: stop };
                if (warnings.length > 0)
                    return {
                        ordinal,
                        state: 'failed',
                        why: `${BULK_SAYS.needsAPerson} ${warnings.join(' ')}`,
                    };
            }
            if (requiresIssueReview(view, operationId)) {
                unread = true;
                const issue = await this.operations.prepareIssueConfirmation(view, operationId, one.recordId, job.companyId);
                unread = false;
                if (issue.review.input.expectedRevision !== one.revision)
                    return { ordinal, state: 'skipped', why: BULK_SAYS.changed };
                review = withoutBookDigests(issue.review.input);
                input = { ...issue.review.input };
                grant = issue.grant;
            }
            else if (operation.confirmation === 'humanRequired')
                grant = this.mediation.issueOrdinaryGrant(view, operationId, input);
            const write = () => this.operations.invoke(view, {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: key,
                confirmationGrant: grant,
            }, this.mediation.issueInvocation(view, this.#channelOf(job)));
            const still = one.seen &&
                (await this.#stillAsSeen(view, operation, one, { about, review }));
            const result = still
                ? await whileItStillRests((client) => still(client).catch((error) => {
                    changed = error instanceof SeenChanged;
                    throw error;
                }), write)
                : await write();
            return result.outcome === 'succeeded'
                ? {
                    ordinal,
                    state: 'done',
                    revision: result.readBack?.revision ?? null,
                }
                : {
                    ordinal,
                    state: 'failed',
                    why: result.unsupportedReason ?? BULK_SAYS.notInState,
                };
        }
        catch (error) {
            if (connectionLost(error))
                return null;
            // It may be that the operation was done and its answer was lost.
            const done = await this.receipt(operationId, key).catch(() => undefined);
            if (done === undefined)
                return null;
            if (done)
                return { ordinal, state: 'done', revision: done.revision };
            if (changed)
                return { ordinal, state: 'skipped', why: BULK_SAYS.changed };
            if (releaseMoved(error))
                return { ordinal, state: 'alone' };
            // Only a review that was read can be read anew: this one would refuse again.
            if (reviewMoved(error))
                return unread
                    ? { ordinal, state: 'failed', why: BULK_SAYS.noReview }
                    : 'anew';
            return { ordinal, ...refusalOf(error) };
        }
    }
}
/** Something that the yes was given to is not as it was. Nothing was saved. */
class SeenChanged extends Error {
    name = 'SeenChanged';
}
const GONE = 'The old values of this job are not kept any more, so it can neither be put back nor gone on with.';
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
async function ask(client, call, values) {
    try {
        const { rows } = await client.query(`SELECT platform.${call} AS answer`, [...values]);
        return rows[0].answer;
    }
    catch (error) {
        const said = error instanceof Error ? error.message : '';
        if (said === 'bulk.unavailable' || said === 'agent.unavailable')
            throw new BulkNotNow('This job is not there, or not yours.', {
                cause: error,
            });
        if (said === 'bulk.state')
            throw new BulkNotNow('This job cannot do that now.', { cause: error });
        if (said === 'bulk.ending')
            throw new BulkNotNow('The last piece is just ending. Press again in a moment.', { cause: error });
        if (said === 'bulk.gone')
            throw new BulkNotNow(GONE, { cause: error });
        if (said === 'bulk.undone' || /bulk_jobs_one_undo/u.test(said))
            throw new BulkNotNow('This job is being put back already, or was put back.', { cause: error });
        if (said === 'bulk.restTaken' || /bulk_jobs_one_rest/u.test(said))
            throw new BulkNotNow('The rest of this job was taken up already, by another job.', { cause: error });
        throw error;
    }
}
const codesOf = (error) => {
    const codes = [];
    for (let one = error; one instanceof Error; one = one.cause)
        for (const key of ['code', 'sqlState']) {
            const code = one[key];
            if (typeof code === 'string')
                codes.push(code);
        }
    return codes;
};
/** Another release went live while it was being saved: nothing was saved. */
const releaseMoved = (error) => codesOf(error).includes(WRITE_FENCE_REFUSAL_CODE);
/** The review that this very turn had read did not hold any more when it was to
 * be written: nothing was saved. Whether the record itself changed is told by
 * what the yes was given to, when it is looked at anew. */
const reviewMoved = (error) => codesOf(error).some((code) => code.endsWith('_REVIEW_CHANGED'));
/** The server went away, or was told to: the answer is not known. */
export const connectionLost = (error) => codesOf(error).some((code) => /^(?:08...|57P0.|ECONN.*|EPIPE)$/u.test(code)) ||
    (error instanceof Error &&
        /Connection terminated|Client has encountered a connection error/u.test(error.message));
function refusalOf(error) {
    const codes = codesOf(error);
    if (codes.includes('MODULE_REVISION_CONFLICT'))
        return { state: 'skipped', why: BULK_SAYS.changed };
    if (error instanceof SemanticOperationPolicyDeniedError)
        return { state: 'failed', why: BULK_SAYS.noRight };
    const words = error instanceof Error &&
        'sentence' in error &&
        typeof error.sentence === 'string'
        ? error.sentence
        : personFacingRefusal(error, {})?.sentence;
    return {
        state: 'failed',
        why: (words ?? (error instanceof Error ? error.message : String(error))).slice(0, 2000),
    };
}
/** For the worker: which jobs run. It learns no more, and does them as their
 * own person. */
export const bulkJobsDue = (pool, scope) => withWorkflowTransaction(pool, scope, (client) => ask(client, 'bulk_jobs_due()', []));
/** The jobs that run or wait in one company. The database asks for the seat of
 * an owner, each time. */
export class BulkJobsOfCompany {
    pool;
    person;
    companyId;
    constructor(pool, person, companyId) {
        this.pool = pool;
        this.person = person;
        this.companyId = companyId;
    }
    list() {
        return withTrustedRequestTransaction(this.pool, this.person, (client) => ask(client, 'bulk_jobs_company($1)', [this.companyId]));
    }
    /** What was done stays done. False: it was over before. */
    stop(jobId) {
        return withTrustedRequestTransaction(this.pool, this.person, (client) => ask(client, 'bulk_job_company_stop($1,$2)', [this.companyId, jobId]));
    }
}
