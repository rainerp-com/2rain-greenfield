import { canonicalizeAndHash } from '@north-star/canonical-model';
import { RUNNING_CHARGE_PAGE_LIMIT } from '../../canonical-model/src/surface-list.js';
import { DocumentPostingBinding } from '../../canonical-model/src/document-posting.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_POLICY_EVALUATOR_VERSION, SEMANTIC_OPERATION_REQUEST_VERSION, parsePinnedOperationCatalog, requiresIssueReview, } from '../../runtime/src/semantic-operation-gateway.js';
import { documentStockBinding, readDocumentStock } from './document-stock.js';
import { readMergeCosts } from './document-stock-cost-inputs.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import { INVENTORY_POSTING_CAPABILITY_ID, INVENTORY_POSTING_CAPABILITY_VERSION, INVENTORY_POSTING_DEPENDENCY_SET_ROOT, PostgresInventoryPostingService, } from './inventory-posting-service.js';
import { uuidV5 } from './linked-step-runner.js';
import { auditFieldId, ModuleRuntimeInterpreterError, withModuleRuntimeRole, } from './module-runtime-interpreter.js';
import { UNOPENABLE_RECORD, readRecordLabels, readableLabelFields, recordLabelFields, } from './record-labels.js';
import { creditsOwed } from './record-merge-credits.js';
import { ALIKE_GROUPS, readAlikeGroups, readSameName, SAME_READ, } from './record-merge-alike.js';
import { billableTime, receivesWithoutBills } from './record-merge-owed.js';
import { lockForMerge } from './record-merge-lock.js';
import { eachOnce, finishedFamilies, judgeOwn, openReferences, } from './record-merge-references.js';
import { mergedInto, readMergeDocuments, runMerge, standingMerges, } from './record-merge-state.js';
import { dueLeftBehind } from './due-merge.js';
import { mergePairs } from './record-merge-carry.js';
import { creditsOldSupplier, readMergeStock, } from './record-merge-stock.js';
import { joinRecordWrites } from './record-writer-transaction.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { companyAccountHorizon } from './open-item-detail.js';
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
const SHOWN = 5;
/** Finished records whose billed time one look works out. */
const CHARGED_RECORDS = 100;
const quoted = (name) => '"' + name.replaceAll('"', '""') + '"';
/** Both rows, in id order so two opposite merges cannot wait on each other. */
async function readSides(client, entity, ids, lock) {
    const id = quoted(entity.recordIdentity.column);
    const { rows } = await client.query([
        'SELECT ' + id + '::text AS "recordId",',
        quoted(entity.optimisticRevision.column) + '::text AS revision,',
        quoted(entity.archive.archivedAtColumn) + ' IS NOT NULL AS archived,',
        (entity.legalEntity
            ? quoted(entity.legalEntity.column) + '::text'
            : 'NULL::text') + ' AS company',
        'FROM north_star_module.' + quoted(entity.physicalTableName),
        'WHERE ' + id + ' = ANY($1::uuid[]) ORDER BY ' + id,
        lock ? 'FOR NO KEY UPDATE' : '',
    ].join(' '), [ids]);
    return new Map(rows.map((row) => [row.recordId, row]));
}
const GUARDS = {
    'booking.activeAllocation': 'booking',
    'booking.classMemberActive': 'booking',
    'booking.kindHasThings': 'booking',
    'merge.staffLink': 'staffLink',
    'merge.runningClock': 'runningClock',
    'merge.contactAccount': 'contactAccount',
    'merge.connection': 'connection',
    'merge.agreedPrices': 'agreedPrices',
    'merge.fixedAsset': 'fixedAsset',
    'stockFinish.stillWaits': 'costWaits',
    'merge.held': 'held',
};
/** The archive's own database guard, asked without archiving. */
async function databaseGuard(client, entityId, recordId) {
    await client.query("SELECT set_config('north_star.merging_record',$1,true)", [
        recordId,
    ]);
    await client.query('SAVEPOINT merge_guard');
    try {
        await client.query('SELECT north_star_internal.require_record_archivable($1,$2)', [entityId, recordId]);
        await client.query('RELEASE SAVEPOINT merge_guard');
        return [];
    }
    catch (error) {
        const guard = error instanceof Error ? GUARDS[error.message] : undefined;
        if (!guard)
            throw error;
        await client.query('ROLLBACK TO SAVEPOINT merge_guard');
        await client.query('RELEASE SAVEPOINT merge_guard');
        return [guard];
    }
}
/** SALES-TAX-T5: a proof stays with its customer, so the next bill of the
 * record that stays would bear the tax without a word. */
async function proofGuard(client, entityId, recordId) {
    const { rows } = await client.query('SELECT north_star_internal.tax_proof_stands($1,$2) AS stands', [entityId, recordId]);
    return rows[0].stands ? ['taxProof'] : [];
}
/** INTERCO-BILL-1: a person said which record is which of our companies. It
 * stays with that record, so the next invoice to the one that stays would make
 * no bill without a word. */
async function ownCompanyGuard(client, entityId, recordId) {
    const { rows } = await client.query('SELECT north_star_internal.intercompany_party_stands($1,$2) AS stands', [entityId, recordId]);
    return rows[0].stands ? ['ownCompany'] : [];
}
/**
 * What the booking engine, the clock, the customer links, clocked time and a
 * supplier's credit still hold on records that are finished by their stage,
 * asked in one statement of the same database guard the archive runs through.
 */
async function liveOn(client, release, rows, 
/** Its own booking and clock are `databaseGuard`'s to say. */
duplicateId) {
    if (!rows.length)
        return [];
    const name = (value) => client.query("SELECT set_config('north_star.merging_names',$1,true)", [
        value,
    ]);
    const names = rows.map((r) => ({ e: r.entityId, r: r.recordId }));
    for (const entity of release.storage.entities) {
        const ids = rows
            .filter((r) => r.entityId === entity.entityId)
            .map((r) => r.recordId);
        if (!ids.length)
            continue;
        for (const { text, values, approved } of billableTime(release, entity, ids))
            for (const row of (await client.query(text, values)).rows)
                names.push({
                    e: entity.entityId,
                    r: row.id,
                    t: {
                        party: row.party,
                        currency: row.currency,
                        ...(approved && {
                            approved: approved.states,
                            field: auditFieldId(approved.stateFieldId),
                        }),
                    },
                });
    }
    await client.query('SAVEPOINT merge_names');
    try {
        await name(JSON.stringify(names));
        // No record of its own: only the names are asked.
        await client.query("SELECT north_star_internal.require_record_archivable('','00000000-0000-0000-0000-000000000000')");
        await name('');
        await client.query('RELEASE SAVEPOINT merge_names');
        return [];
    }
    catch (error) {
        if (!(error instanceof Error) || error.message !== 'merge.namedLive')
            throw error;
        await client.query('ROLLBACK TO SAVEPOINT merge_names');
        await client.query('RELEASE SAVEPOINT merge_names');
        const holders = new Map(rows.map((r) => [r.recordId, r.holder]));
        return JSON.parse(error.detail)
            .filter(({ r, why }) => r !== duplicateId ||
            !['out', 'booked', 'clock', 'held'].includes(why))
            .map(({ r, why }) => ({ ...holders.get(r), why: [{ kind: why }] }));
    }
}
/** What the billing engine's answer for a finished record leaves open. */
export function chargeReasons(cell) {
    if (cell?.status === 'refused' && cell.leaves)
        return cell.leaves === 'credit' ? [{ kind: 'overBilled' }] : [];
    // A record it cannot answer for is not finished; its own words say why.
    if (cell?.status !== 'charge')
        return [{ kind: 'unknown', ...(cell && { say: cell.reason }) }];
    return [
        ...(/^0+(?:\.0+)?$/u.test(cell.unbilled)
            ? []
            : [{ kind: 'unbilled' }]),
        // Nothing due YET is not billed: time still runs.
        ...(cell.running
            ? [{ kind: 'runs', day: cell.running.nextBill }]
            : // Its time ended: only a credit can take that off now.
                cell.overBilled
                    ? [{ kind: 'overBilled' }]
                    : []),
    ];
}
/** One reading for the preview and, under both row locks, for the write. */
async function readPlan(client, view, release, entity, pair, lock) {
    // Before anything is read: a writer that names the duplicate by its stored
    // id either committed already, and is seen below, or waits for this merge.
    if (lock)
        await lockForMerge(client, pair.duplicateId);
    const sides = await readSides(client, entity, [pair.duplicateId, pair.keepId], lock);
    const duplicate = sides.get(pair.duplicateId);
    const keep = sides.get(pair.keepId);
    const refusal = !duplicate || !keep
        ? 'notFound'
        : duplicate.recordId === keep.recordId
            ? 'sameRecord'
            : duplicate.company !== keep.company
                ? 'otherCompany'
                : duplicate.archived
                    ? 'archived'
                    : keep.archived
                        ? 'keepArchived'
                        : null;
    const judged = refusal === null;
    const own = judged
        ? await judgeOwn(client, release, entity, pair.duplicateId)
        : { open: false, ids: [], family: [], lines: [] };
    const named = judged
        ? await finishedFamilies(client, release, entity, own.ids)
        : { rows: [], more: [] };
    const finished = [...own.family, ...named.rows];
    const stock = judged
        ? await readMergeStock(client, trustedContextForRequestRuntimeView(view), release, view.release.releaseId, entity, pair)
        : null;
    const due = judged
        ? await dueLeftBehind(client, release.storage, view.projections.surface.payload, entity.entityId, pair.duplicateId, pair.keepId, duplicate.company)
        : [];
    return {
        refusal,
        company: duplicate?.company ?? null,
        duplicate,
        keep,
        open: judged
            ? [
                ...(own.open
                    ? [
                        {
                            entityId: entity.entityId,
                            recordId: pair.duplicateId,
                            company: duplicate.company,
                        },
                    ]
                    : []),
                ...(await openReferences(client, release, entity, own.ids)),
                ...named.more,
                ...(await liveOn(client, release, finished, pair.duplicateId)),
                ...stock.open,
                ...due,
            ]
            : [],
        guards: judged
            ? [
                ...(await databaseGuard(client, entity.entityId, pair.duplicateId)),
                ...(await proofGuard(client, entity.entityId, pair.duplicateId)),
                ...(await ownCompanyGuard(client, entity.entityId, pair.duplicateId)),
                ...stock.guards,
                ...(due.length ? ['dueHistory'] : []),
            ]
            : [],
        stock: stock?.plan ?? null,
        laterReturns: stock?.laterReturns ?? null,
        finished,
        lines: own.lines,
    };
}
/** What the person saw: both records at their revisions, and nothing open. */
const planDigest = (pair, plan, stock = plan.stock) => canonicalizeAndHash({
    schema: 'northstar.record-merge/v1',
    entityId: pair.entityId,
    duplicate: [pair.duplicateId, plan.duplicate?.revision ?? null],
    keep: [pair.keepId, plan.keep?.revision ?? null],
    stock: stock && [stock.digest, stock.costDigest],
}).contentHash;
/** The same, and the credits still owed that the page named: goods that came
 * back since are read before the yes. */
const seenDigest = (plan, credits) => credits.length
    ? `${plan}.${canonicalizeAndHash({
        schema: 'northstar.record-merge-credits/v1',
        credits: credits.map((c) => [c.recordId, c.amount]),
    }).contentHash}`
    : plan;
const planPart = (digest) => digest.split('.')[0];
const refusedWrite = (message, recordId) => new ModuleRuntimeInterpreterError('MODULE_MERGE_REFUSED', message, recordId);
export function createRecordMergeGateway(options) {
    const { pool, operationGateway, mediation, queryGateway } = options;
    /**
     * The existing right to post stock by hand: the operation, and the grant the
     * kernel asks for again inside the posting's transaction.
     */
    const stockRight = (view, release) => {
        const { permissions } = release.definition;
        const operation = parsePinnedOperationCatalog(view.projections.operation.payload).find((op) => op.lifecycle === 'active' &&
            op.confirmation === 'humanRequired' &&
            op.effect.kind === 'registeredCapabilityEffect' &&
            op.effect.capability.targetId === INVENTORY_POSTING_CAPABILITY_ID &&
            permissions.some((p) => p.permissionId === op.permissionId &&
                p.action === 'transition' &&
                p.resource.targetId.endsWith(':entity.inventory_transaction')));
        const permission = permissions.find((p) => p.permissionId === operation?.permissionId);
        return operation && permission
            ? {
                operation,
                read: {
                    permissionId: permission.permissionId,
                    resourceId: permission.resource.targetId,
                },
            }
            : null;
    };
    /** What the stock confirmation binds: the exact lines and their cost. */
    const stockInput = (pair, revision, stock) => ({
        recordId: pair.duplicateId,
        expectedRevision: revision,
        arguments: {
            into: pair.keepId,
            company: stock.company,
            lineSetDigest: stock.digest,
            costDigest: stock.costDigest,
        },
    });
    /** The type, when it can be archived and edited by its own operations. */
    const typeOf = (view, release, entityId) => {
        const entity = release.storage.entities.find((e) => e.entityId === entityId && e.lifecycle === 'active');
        const catalog = parsePinnedOperationCatalog(view.projections.operation.payload);
        const operation = (kind) => catalog.find((op) => op.lifecycle === 'active' &&
            op.effect.kind === kind &&
            op.effect.entity.targetId === entityId)?.operationId;
        const archive = operation('archiveRecordEffect');
        const update = operation('updateRecordEffect');
        // A line, an address or a role belongs to its record: merge the record.
        const child = release.storage.relations.some((r) => r.sourceEntityId === entityId && r.ownership === 'parentScopedChild');
        const label = release.definition.entities.find((e) => e.entityId === entityId)?.label;
        return entity && !entity.legalEntityMaster && archive && update && !child
            ? { entity, archive, update, label: label ?? 'Record' }
            : null;
    };
    const read = (view, run) => withTrustedRequestTransaction(pool, trustedContextForRequestRuntimeView(view), run, 'read committed');
    const zoneOf = (view, company) => withTrustedRequestTransaction(pool, trustedContextForRequestRuntimeView(view), async (client) => (await companyAccountHorizon(client, company)).zone).catch(() => null);
    const labels = async (view, entityId, ids, company) => readRecordLabels(queryGateway, view, entityId, ids, company ?? '', true);
    const standingOf = async (view, entity, recordId) => read(view, async (client) => {
        const documents = await readMergeDocuments(client, entity.entityId);
        return withModuleRuntimeRole(client, async () => {
            const side = (await readSides(client, entity, [recordId], false)).get(recordId);
            const merges = await standingMerges(client, entity, documents);
            return {
                side,
                into: merges.find((m) => m.source === recordId) ?? null,
                from: merges
                    .filter((m) => m.target === recordId)
                    .sort((a, b) => (a.at < b.at ? 1 : -1)),
            };
        });
    });
    const merged = async (view, entity, typeLabel, duplicateId, company, into) => {
        const names = await labels(view, entity.entityId, [duplicateId, into.target], company);
        return {
            kind: 'merged',
            typeLabel,
            company,
            duplicate: { recordId: duplicateId, label: names.get(duplicateId) },
            keep: { recordId: into.target, label: names.get(into.target) },
            stockMoved: into.stockTransactionId !== null,
        };
    };
    const mayMerge = async (view, type, company) => (await operationGateway.previewTaskEligibility(view, [type.archive, type.update], company)) === 'eligible';
    /** Probable duplicates, only the ones this person can open. */
    const alikeOf = async (view, entity, recordId, company) => {
        // Only what this person may read is compared: two records grouped by a
        // hidden code would tell them that the codes are nearly the same.
        const fields = await readableLabelFields(queryGateway, view, entity.entityId, recordId, company ?? '');
        const groups = await read(view, (client) => withModuleRuntimeRole(client, () => readAlikeGroups(client, entity, fields, recordId))).catch((error) => {
            // It took too long: the page goes without the list.
            if (error.code === '57014')
                return [];
            throw error;
        });
        const shown = [];
        for (const ids of groups) {
            if (shown.length === ALIKE_GROUPS)
                break;
            const names = await labels(view, entity.entityId, ids, company);
            const group = ids
                .map((id) => ({ recordId: id, label: names.get(id) }))
                .filter((side) => side.label !== UNOPENABLE_RECORD);
            if (group.length > 1)
                shown.push(group);
        }
        return shown;
    };
    /**
     * Records in their last stage that a price rule bills by time: whether all
     * of it is on an invoice, and whether time alone can still add to it, is the
     * billing engine's own answer, read as this person. A record it cannot
     * answer for is not finished.
     */
    const unbilledTime = async (view, pair, plan) => {
        const quoteOf = (entityId) => options.charges.quoteFor(view, entityId);
        // The duplicate's own stage already says that it is open.
        const own = plan.open.some((one) => one.recordId === pair.duplicateId && !one.why);
        const asked = plan.finished.filter((row) => quoteOf(row.entityId) !== null &&
            !(own && row.holder.recordId === pair.duplicateId));
        // More than can be worked out in one look are not known to be billed.
        const open = asked
            .slice(CHARGED_RECORDS)
            .map(({ holder }) => ({ ...holder, why: [{ kind: 'unknown' }] }));
        let unread = false;
        const pages = new Map();
        for (const one of asked.slice(0, CHARGED_RECORDS)) {
            const key = one.entityId + ' ' + (one.holder.company ?? '');
            const list = pages.get(key) ?? [[]];
            if (list.at(-1).length === RUNNING_CHARGE_PAGE_LIMIT)
                list.push([]);
            list.at(-1).push(one);
            pages.set(key, list);
        }
        for (const page of [...pages.values()].flat()) {
            const { entityId, holder } = page[0];
            const answer = await options.charges.read(view, {
                quoteQueryId: quoteOf(entityId),
                records: page,
                company: holder.company,
                finished: true,
            });
            if (answer.status === 'withheld') {
                unread = true;
                continue;
            }
            for (const one of page) {
                const why = chargeReasons(answer.cells[one.recordId]);
                if (why.length)
                    open.push({ ...one.holder, why });
            }
        }
        return { open, guards: unread ? ['chargesUnread'] : [] };
    };
    const preview = async (view, pair) => {
        const release = await options.release(view.release.releaseId);
        const type = typeOf(view, release, pair.entityId);
        if (!type || !UUID.test(pair.duplicateId) || !UUID.test(pair.keepId))
            return { kind: 'refused', reason: 'unavailable' };
        const plan = await read(view, (client) => withModuleRuntimeRole(client, () => readPlan(client, view, release, type.entity, pair, false)));
        if (plan.refusal === 'notFound')
            return { kind: 'refused', reason: 'notFound' };
        // A record of a company the person does not work in is not described.
        if (!(await mayMerge(view, type, plan.company)))
            return { kind: 'refused', reason: 'notAllowed' };
        if (plan.refusal) {
            const { into } = await standingOf(view, type.entity, pair.duplicateId);
            if (into?.target === pair.keepId)
                return merged(view, type.entity, type.label, pair.duplicateId, plan.company, into);
            return {
                kind: 'refused',
                reason: into ? 'mergedElsewhere' : plan.refusal,
            };
        }
        const names = await labels(view, pair.entityId, [pair.duplicateId, pair.keepId], plan.company);
        const input = {
            recordId: pair.duplicateId,
            expectedRevision: Number(plan.duplicate.revision),
        };
        const { stock } = plan;
        const right = stock && stockRight(view, release);
        const guards = stock &&
            (!right ||
                !options.approvalPool ||
                (await operationGateway.previewTaskEligibility(view, [right.operation.operationId], stock.company)) !== 'eligible')
            ? [...plan.guards, 'stockRight']
            : right && requiresIssueReview(view, right.operation.operationId)
                ? [...plan.guards, 'stockReviewed']
                : plan.guards;
        const time = await unbilledTime(view, pair, plan);
        const open = eachOnce([...plan.open, ...time.open]);
        const blocked = open.length > 0 || guards.length + time.guards.length > 0;
        const typeLabels = new Map(release.definition.entities.map((e) => [e.entityId, e.label]));
        const credits = await creditsOwed(pool, queryGateway, view, release.storage, { entityId: pair.entityId, recordId: pair.duplicateId }, plan.finished);
        return {
            kind: 'preview',
            typeLabel: type.label,
            company: plan.company,
            duplicate: {
                recordId: pair.duplicateId,
                label: names.get(pair.duplicateId),
            },
            keep: { recordId: pair.keepId, label: names.get(pair.keepId) },
            blockers: await namedBlockers(view, release, open),
            guards: [...guards, ...time.guards],
            laterReturns: plan.laterReturns,
            receivedWithoutBill: plan.laterReturns !== null && receivesWithoutBills(release),
            creditNeedsRestore: await read(view, (client) => withModuleRuntimeRole(client, () => creditsOldSupplier(client, release, plan.finished))),
            creditsOwed: credits,
            lines: plan.lines.map(({ entityId, count }) => ({
                typeLabel: typeLabels.get(entityId) ?? 'Line',
                count,
            })),
            stock: stock && {
                quantity: stock.quantity,
                unitId: stock.unitId,
                locations: stock.locations,
                values: stock.values,
                uncosted: stock.uncosted,
            },
            confirmation: blocked
                ? null
                : {
                    token: await mediation.renderConfirmationGrant(view, mediation.issueOrdinaryGrant(view, type.archive, input)),
                    digest: seenDigest(planDigest(pair, plan), credits),
                    stockToken: stock && right
                        ? await mediation.renderConfirmationGrant(view, mediation.issueOrdinaryGrant(view, right.operation.operationId, stockInput(pair, input.expectedRevision, stock)))
                        : null,
                },
        };
    };
    /** Grouped by type; a record the person may not open is only counted. */
    const namedBlockers = async (view, release, open) => {
        const byType = new Map();
        for (const one of open)
            byType.set(one.entityId, [...(byType.get(one.entityId) ?? []), one]);
        const definition = release.definition;
        const groups = [];
        for (const [entityId, records] of byType) {
            const shown = [];
            for (const one of records.slice(0, SHOWN)) {
                const label = (await readRecordLabels(queryGateway, view, entityId, [one.recordId], one.company ?? '', false, definition.openItems?.find((item) => item.entityId === entityId)
                    ?.numberFieldId)).get(one.recordId);
                if (label !== UNOPENABLE_RECORD)
                    shown.push({
                        recordId: one.recordId,
                        label,
                        ...(one.why && { why: one.why }),
                    });
            }
            groups.push({
                entityId,
                typeLabel: definition.entities.find((e) => e.entityId === entityId)?.label ??
                    'Record',
                count: records.length,
                shown,
            });
        }
        return groups;
    };
    /**
     * One transaction in the stock kernel: every line out of the duplicate and
     * into the part that stays, their opposite costs, then the archive.
     */
    const postStock = async (view, release, pair, revision, stock, names, archive) => {
        const { approvalPool } = options;
        const right = stockRight(view, release);
        const context = trustedContextForRequestRuntimeView(view);
        const token = pair.stockToken ?? null;
        if (!right || !approvalPool || !token)
            throw refusedWrite('unavailable', pair.duplicateId);
        await mediation.resolveConfirmationGrant(view, token);
        const confirmed = mediation.assertConfirmationGrant(view, right.operation, stockInput(pair, revision, stock), token);
        const grantId = confirmed ?? uuidV5(pair.requestKey, 'merge-stock');
        const actor = await options.actorIssuer.issue(context);
        if (actor.actor.executionPrincipal.kind !== 'HUMAN')
            throw refusedWrite('unavailable', pair.duplicateId);
        const { operationId } = right.operation;
        const { releaseId } = view.release;
        await approvalPool.query('SELECT platform.inventory_attest_document($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb)', [
            grantId,
            context.tenantId,
            context.environmentId,
            context.principalId,
            context.principalId,
            releaseId,
            view.pointer.fence,
            operationId,
            stock.company,
            pair.entityId,
            pair.duplicateId,
            revision,
            stock.digest,
            'UI',
            JSON.stringify({
                merge: { into: pair.keepId },
                costDigest: stock.costDigest,
                figuresDigest: stock.figuresDigest,
                ...(stock.stockJournal ? { stockJournal: true } : {}),
                lineEntity: pair.entityId,
                lines: stock.lines.map(({ id, itemId, locationId, unitId, quantity }) => ({
                    id,
                    itemId,
                    locationId,
                    unitId,
                    quantity,
                })),
            }),
        ]);
        const kernel = new PostgresInventoryPostingService(pool, {
            capabilityId: INVENTORY_POSTING_CAPABILITY_ID,
            capabilityVersion: INVENTORY_POSTING_CAPABILITY_VERSION,
            dependencySetRoot: INVENTORY_POSTING_DEPENDENCY_SET_ROOT,
            releaseContentHash: view.release.contentHash,
            releaseId,
            storageTarget: release.storage,
            storageTargetContentHash: await options.storageHash(releaseId),
        }, { currentInstant: () => new Date().toISOString() });
        await kernel.postMerge(context, actor, {
            ...view.pointer,
            entityId: pair.entityId,
            duplicateId: pair.duplicateId,
            revision,
            company: stock.company,
            transactionId: stock.transactionId,
            lines: stock.lines,
            narrative: ('Merged ' +
                names.duplicate.label +
                ' into ' +
                names.keep.label).slice(0, 1000),
            digest: stock.digest,
            costDigest: stock.costDigest,
            operationId,
            grantId,
            humanId: context.principalId,
            releaseId,
            channel: 'UI',
            idempotencyKey: pair.requestKey,
            authorization: {
                decision: 'ALLOW',
                policyVersion: view.entryPolicyVersion,
                evaluatorVersion: SEMANTIC_OPERATION_POLICY_EVALUATOR_VERSION,
            },
            reads: [right.read, ...stock.dependencies.reads],
            costs: (client, proposed) => readMergeCosts(client, release.storage, context, stock.dependencies, stock.company, proposed, releaseId, mergePairs(stock.lines)),
            archive: async (client) => {
                await joinRecordWrites(pool, context, client, archive);
            },
        });
    };
    return Object.freeze({
        async sameName(view, asked) {
            const { entityId, recordId, company, values } = asked;
            const text = (fieldId) => {
                const value = fieldId === undefined ? undefined : values[fieldId];
                return typeof value === 'string' && value.trim() ? value : null;
            };
            try {
                const declared = recordLabelFields(view, entityId);
                const fields = {
                    code: declared.code,
                    title: declared.title ?? declared.name,
                };
                const typed = { code: text(fields.code), title: text(fields.title) };
                const type = UUID.test(recordId) && (typed.code ?? typed.title) !== null
                    ? typeOf(view, await options.release(view.release.releaseId), entityId)
                    : null;
                if (!type)
                    return { status: 'none' };
                const found = await read(view, (client) => withModuleRuntimeRole(client, () => readSameName(client, type.entity, fields, typed, recordId, company)));
                const records = [];
                for (const { id, kinds } of found) {
                    if (records.length > SHOWN)
                        break;
                    // That a hidden number is the same is told to nobody.
                    const shown = await readableLabelFields(queryGateway, view, entityId, id, company ?? '');
                    if (!(kinds.includes('code') && shown.code) &&
                        !(kinds.includes('name') &&
                            (declared.title ? shown.title : shown.name)))
                        continue;
                    records.push({
                        recordId: id,
                        label: (await labels(view, entityId, [id], company)).get(id),
                    });
                }
                return records.length
                    ? {
                        status: 'found',
                        records: records.slice(0, SHOWN),
                        more: records.length > SHOWN,
                    }
                    : // What was read may have kept others back that could be shown.
                        { status: found.length === SAME_READ ? 'notMade' : 'none' };
            }
            catch {
                return { status: 'notMade' };
            }
        },
        async landing(view, documents) {
            const found = new Map();
            const catalog = parsePinnedOperationCatalog(view.projections.operation.payload);
            const returns = new Map(catalog.flatMap((op) => {
                const posting = DocumentPostingBinding.safeParse('documentPosting' in op ? op.documentPosting : undefined);
                return posting.success &&
                    'effect' in posting.data &&
                    !('custody' in posting.data) &&
                    posting.data.effect === 'return' &&
                    op.effect.kind === 'registeredCapabilityEffect'
                    ? [
                        [
                            posting.data.header.entity,
                            op,
                        ],
                    ]
                    : [];
            }));
            for (const { entityId, recordId, company } of documents) {
                const operation = returns.get(entityId);
                if (!operation || !company || !UUID.test(recordId))
                    continue;
                const { storage } = await options.release(view.release.releaseId);
                const binding = documentStockBinding(storage, operation);
                const item = binding.item.target.entityId;
                const leads = await read(view, async (client) => {
                    const { state, lines } = await withModuleRuntimeRole(client, () => readDocumentStock(client, trustedContextForRequestRuntimeView(view), binding, company, recordId, false));
                    return state === binding.block.state.to
                        ? new Map()
                        : mergedInto(client, storage, item, [...new Set(lines.map((line) => line.itemId))], (run) => withModuleRuntimeRole(client, run));
                }).catch((error) => {
                    // A document that is not complete yet has nothing to land.
                    if (error instanceof InventoryPostingError)
                        return new Map();
                    throw error;
                });
                if (!leads.size)
                    continue;
                const names = await labels(view, item, [...leads].flat(), company);
                found.set(recordId, [...leads].map(([from, into]) => ({
                    from: names.get(from),
                    into: names.get(into),
                })));
            }
            return found;
        },
        async standing(view, entityId, recordId) {
            const release = await options.release(view.release.releaseId);
            const type = typeOf(view, release, entityId);
            if (!type || !UUID.test(recordId))
                return null;
            const { side, into, from } = await standingOf(view, type.entity, recordId);
            if (!side)
                return null;
            const names = await labels(view, entityId, [
                recordId,
                ...(into ? [into.target] : []),
                ...from.map((m) => m.source),
            ], side.company);
            // The person cannot open this record: nothing is said about it.
            if (names.get(recordId) === UNOPENABLE_RECORD)
                return null;
            const may = !side.archived && (await mayMerge(view, type, side.company));
            return {
                typeLabel: type.label,
                company: side.company,
                zone: side.company && (into || from.length)
                    ? await zoneOf(view, side.company)
                    : null,
                record: {
                    recordId,
                    label: names.get(recordId),
                    archived: side.archived,
                },
                into: into && {
                    recordId: into.target,
                    label: names.get(into.target),
                    at: into.at,
                    stockMoved: into.stockTransactionId !== null,
                },
                from: from.map((m) => ({
                    recordId: m.source,
                    label: names.get(m.source),
                    at: m.at,
                })),
                mayMerge: may,
                alike: may
                    ? await alikeOf(view, type.entity, recordId, side.company)
                    : [],
            };
        },
        async may(view, entityId, company) {
            const release = await options.release(view.release.releaseId);
            const type = typeOf(view, release, entityId);
            return type !== null && mayMerge(view, type, company);
        },
        async archives(view, entityId) {
            const release = await options.release(view.release.releaseId);
            return typeOf(view, release, entityId)?.archive ?? null;
        },
        async fields(view, entityId) {
            const { definition } = await options.release(view.release.releaseId);
            const { entities, fields, relations } = definition;
            const links = relations.filter((one) => one.lifecycle !== 'retired' &&
                one.ownership === 'reference' &&
                one.sourceEntity.targetId === entityId);
            const target = new Map(links.map((one) => [one.relationId, one.targetEntity.targetId]));
            return {
                links: target,
                label: (id) => fields.find(({ fieldId }) => fieldId === id)?.label ??
                    entities.find((one) => one.entityId === target.get(id))?.label ??
                    'Link',
            };
        },
        preview,
        async confirm(view, pair) {
            const now = await preview(view, pair);
            // A second press, or another person's, finds it done.
            if (now.kind !== 'preview' || !now.confirmation)
                return now;
            if (now.confirmation.digest !== pair.digest ||
                !UUID.test(pair.requestKey))
                return { kind: 'refused', reason: 'changed' };
            const release = await options.release(view.release.releaseId);
            const type = typeOf(view, release, pair.entityId);
            const plan = await read(view, (client) => withModuleRuntimeRole(client, () => readPlan(client, view, release, type.entity, pair, false)));
            if (plan.refusal || planDigest(pair, plan) !== planPart(pair.digest))
                return { kind: 'refused', reason: 'changed' };
            const revision = Number(plan.duplicate.revision);
            await mediation.resolveConfirmationGrant(view, pair.token);
            const { stock } = plan;
            /** Under both row locks, in the write's own transaction. */
            const prepare = async (client, storage) => {
                const entity = storage.entities.find((e) => e.entityId === pair.entityId);
                if (!entity)
                    throw refusedWrite('unavailable', pair.duplicateId);
                const locked = await readPlan(client, view, { ...release, storage }, entity, pair, true);
                if (locked.refusal)
                    throw refusedWrite(locked.refusal, pair.duplicateId);
                // The reviewed stock has left by now; any other stock arrived since.
                if (locked.open.length || locked.guards.length || locked.stock)
                    throw refusedWrite('open', pair.duplicateId);
                if (planDigest(pair, locked, stock) !== planPart(pair.digest))
                    throw refusedWrite('changed', pair.duplicateId);
            };
            const archive = () => runMerge({
                entityId: pair.entityId,
                recordId: pair.duplicateId,
                into: pair.keepId,
                stockTransactionId: stock?.transactionId ?? null,
                prepare,
                checked: false,
            }, () => operationGateway.invoke(view, {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: type.archive,
                input: {
                    recordId: pair.duplicateId,
                    expectedRevision: revision,
                },
                confirmationGrant: pair.token,
                idempotencyKey: pair.requestKey,
            }, mediation.issueInvocation(view, 'UI', now.company)));
            try {
                if (stock)
                    await postStock(view, release, pair, revision, stock, now, archive);
                else
                    await archive();
            }
            catch (error) {
                // Whatever changed meanwhile is shown as it is now, or raised.
                const after = await preview(view, pair);
                if (after.kind !== 'preview' || !after.confirmation)
                    return after;
                const reason = stockRefusal(error);
                if (reason)
                    return { kind: 'refused', reason };
                throw error;
            }
            const { into } = await standingOf(view, type.entity, pair.duplicateId);
            return into
                ? merged(view, type.entity, type.label, pair.duplicateId, now.company, into)
                : { kind: 'refused', reason: 'changed' };
        },
    });
}
/** A refusal of the write in this page's words; null raises it. */
function stockRefusal(error) {
    for (let e = error, depth = 0; e && depth < 4; depth++) {
        if (e instanceof ModuleRuntimeInterpreterError)
            return e.code === 'MODULE_OPERATION_PRECONDITION_REFUSED'
                ? 'stage'
                : e.code === 'MODULE_MERGE_REFUSED' ||
                    e.code === 'MODULE_REVISION_CONFLICT'
                    ? 'changed'
                    : null;
        const { code, message } = e;
        if (typeof message === 'string' && message.includes('stockAccounting.'))
            return 'stockBooks';
        if (e instanceof InventoryPostingError)
            switch (code) {
                case 'INVENTORY_PERIOD_CLOSED':
                    return 'stockPeriod';
                case 'INVENTORY_NEGATIVE_STOCK_REJECTED':
                    return 'stockReserved';
                case 'INVENTORY_ADJUSTMENT_APPROVAL_REQUIRED':
                    return 'stockApproval';
                case 'INVENTORY_DOCUMENT_REVIEW_CHANGED':
                    return 'changed';
                default:
                    return 'stockRefused';
            }
        e = e.cause;
    }
    return null;
}
