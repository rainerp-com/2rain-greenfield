import { approvalStepsNeeded, insideApproved, } from '../../canonical-model/src/approval-amount.js';
import { derivedOperandIds, pathOperandKey, termHeaderReads, termOperandKeys, } from '../../canonical-model/src/line-totals.js';
import { pricingFieldIds } from '../../canonical-model/src/line-pricing.js';
import { parsePinnedOperationCatalog, } from '../../runtime/src/semantic-operation-gateway.js';
import { registeredSemanticQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, } from '../../runtime/src/semantic-query-gateway.js';
import { ModuleRuntimeInterpreterError, readApprovalAmount, } from './module-runtime-interpreter.js';
import { approvalCompanyPredicate } from './move-approval.js';
export const APPROVED_AMOUNT_KEPT = 'MODULE_APPROVED_AMOUNT_KEPT';
const quoted = (name) => `"${name.replaceAll('"', '""')}"`;
const movesByCatalog = new WeakMap();
/** The live moves approved by amount, by the record type they move. */
function movesByAmount(view) {
    const catalog = parsePinnedOperationCatalog(view.projections.operation.payload);
    let known = movesByCatalog.get(catalog);
    if (!known) {
        const found = new Map();
        for (const operation of catalog)
            if (operation.lifecycle !== 'retired' &&
                operation.effect.kind === 'transitionStateEffect' &&
                operation.effect.approval?.amount &&
                operation.effect.approval.steps?.length) {
                const entityId = operation.effect.entity.targetId;
                found.set(entityId, [
                    ...(found.get(entityId) ?? []),
                    operation,
                ]);
            }
        movesByCatalog.set(catalog, (known = found));
    }
    return { catalog, moves: known };
}
/** One row's company, stage (or record a line is of), held FOR SHARE: every
 * writer holds it already, a record more strongly. Null: no such row. */
async function rowOf(client, entity, recordId, company, column) {
    const values = [recordId];
    const { rows } = await client.query(`SELECT ${entity.legalEntity ? `r.${quoted(entity.legalEntity.column)}::text` : 'NULL::text'} AS company,
            ${column ? `r.${quoted(column)}::text` : 'NULL::text'} AS value
       FROM north_star_module.${quoted(entity.physicalTableName)} AS r
      WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
        AND r.environment_id = north_star_internal.trusted_environment_id()
        AND r.${quoted(entity.recordIdentity.column)} = $1${approvalCompanyPredicate(entity, company, values, 'r.')}
      LIMIT 2 FOR SHARE`, values);
    if (rows.length > 1)
        throw new Error('an approved amount is asked of two companies');
    return rows[0] ?? null;
}
const stageColumn = (entity, move) => entity.columns.find((one) => one.canonicalFieldId === move.effect.stateFieldId)?.physicalName ?? null;
/** What stands on a record now, of these moves. */
async function standing(client, held) {
    const { rows } = await client.query('SELECT operation, went, approved, amount, currency, names FROM north_star_internal.move_approval_standing($1, $2::uuid, $3::uuid, $4::jsonb)', [
        held.entity.entityId,
        held.recordId,
        held.company,
        JSON.stringify(held.moves.map(({ operationId, effect }) => ({
            operation: operationId,
            transition: effect.transition.targetId,
            from: effect.fromStateId,
        }))),
    ]);
    const found = new Map();
    for (const row of rows) {
        let { went } = row;
        if (went === null) {
            // A shared record: its moves are not named, so its stage decides. One
            // that used a yes stands on it until it is back; without one, only in the
            // very stage this move leads to.
            const move = held.moves.find((one) => one.operationId === row.operation);
            const stage = (await rowOf(client, held.entity, held.recordId, held.company, stageColumn(held.entity, move)))?.value;
            went = row.approved
                ? stage !== move.effect.fromStateId
                : stage === move.effect.toStateId;
        }
        if (went)
            found.set(row.operation, { ...row, went });
    }
    return found;
}
/** An amount without the zeros that say nothing: 980.0000 is 980. */
const plain = (value) => value.includes('.') ? value.replace(/0+$/u, '').replace(/\.$/u, '') : value;
const same = (a, b) => (a.amount === null ? null : plain(a.amount)) ===
    (b.amount === null ? null : plain(b.amount)) && a.currency === b.currency;
/** As a person writes it: 1,020.00. */
export function approvedFigure(value) {
    const [whole, fraction = ''] = plain(value).split('.');
    return `${whole.replace(/\B(?=(\d{3})+$)/gu, ',')}.${fraction.padEnd(2, '0')}`;
}
const listed = (names) => {
    const known = [
        ...new Set(names.filter((name) => name !== null)),
    ];
    return known.length ? ` by ${known.join(' and ')}` : '';
};
/** The records whose approval this write could undermine. */
async function heldBy(client, { storage }, entity, write, moves) {
    const held = [];
    const own = moves.get(entity.entityId);
    if (own && !write.creating && !write.ownValuesStay) {
        const row = await rowOf(client, entity, write.recordId, write.company, null);
        if (row)
            held.push({
                entity,
                recordId: write.recordId,
                company: row.company,
                moves: own,
            });
    }
    for (const relation of storage.relations) {
        if (relation.ownership !== 'parentScopedChild' ||
            relation.sourceEntityId !== entity.entityId ||
            relation.targetEntityId === entity.entityId)
            continue;
        const of = moves.get(relation.targetEntityId);
        const header = storage.entities.find((one) => one.entityId === relation.targetEntityId);
        if (!of || !header)
            continue;
        const line = write.creating
            ? null
            : await rowOf(client, entity, write.recordId, write.company, relation.relationColumn.physicalName);
        for (const recordId of new Set([line?.value, write.into])) {
            if (!recordId)
                continue;
            const company = line?.company ?? write.company ?? null;
            const row = await rowOf(client, header, recordId, company, null);
            if (row)
                held.push({
                    entity: header,
                    recordId,
                    company: row.company,
                    moves: of,
                });
        }
    }
    return held;
}
/**
 * Asked before a write; what it answers is asked after it. Nothing is read for
 * a record type without an approval by amount.
 */
export async function keepApprovedAmount(client, scope, entity, write) {
    const { catalog, moves } = movesByAmount(scope.view);
    if (!moves.size)
        return async () => undefined;
    const watched = [];
    for (const held of await heldBy(client, scope, entity, write, moves)) {
        const stands = await standing(client, held);
        const before = new Map();
        for (const move of held.moves)
            if (stands.has(move.operationId) ||
                (move.operationId === write.pressing &&
                    held.entity.entityId === entity.entityId))
                before.set(move.operationId, await amountOf(client, scope, move, held));
        if (before.size)
            watched.push({ held, before });
    }
    if (!watched.length)
        return async () => undefined;
    return async () => {
        for (const { held, before } of watched) {
            const changed = [];
            for (const move of held.moves) {
                const was = before.get(move.operationId);
                if (!was)
                    continue;
                const now = await amountOf(client, scope, move, held);
                if (!same(was, now))
                    changed.push([move, now]);
            }
            if (!changed.length)
                continue;
            const stands = await standing(client, {
                ...held,
                moves: changed.map(([move]) => move),
            });
            for (const [move, now] of changed) {
                const given = stands.get(move.operationId);
                // Taken back by this very write.
                if (!given)
                    continue;
                if (given.approved ? same(given, now) : needsNobody(move, now))
                    continue;
                throw refusal(move, given, now, held, move.operationId === write.pressing
                    ? ' This action would change that amount itself. Nothing was changed: change the amount first, then ask for the approval.'
                    : await wayBack(client, catalog, move, held));
            }
        }
    };
}
const needsNobody = (move, now) => approvalStepsNeeded(move.effect.approval, now) === 0;
const amountOf = (client, { storage, view }, move, { recordId, company }) => readApprovalAmount(client, storage, view, move, recordId, company);
/** The design's own action that leads back from here, or that there is none. */
async function wayBack(client, catalog, move, held) {
    const back = catalog.filter((one) => one.lifecycle !== 'retired' &&
        one.effect.kind === 'transitionStateEffect' &&
        one.effect.stateFieldId === move.effect.stateFieldId &&
        one.effect.toStateId === move.effect.fromStateId);
    const take = ' Take the approval back to change the amount.';
    // Customize adds actions to a record type the owner made, to no other.
    if (!back.length)
        return /:entity\.custom_/u.test(held.entity.entityId)
            ? `${take} No action does that here yet: add one in Customize, or make a new record.`
            : ' No action of this record takes the approval back, so its amount stays.';
    const stage = (await rowOf(client, held.entity, held.recordId, held.company, stageColumn(held.entity, move)))?.value;
    const here = back.find((one) => one.effect.kind === 'transitionStateEffect' &&
        one.effect.fromStateId === stage);
    return here?.label ? `${take} “${here.label}” does that.` : take;
}
/** Thrown without a figure; whoever may read the amount is told it (`told`). */
function refusal(move, given, now, held, then) {
    const by = listed(given.names);
    const at = given.amount === null ? '' : ` at ${approvedFigure(given.amount)}`;
    const wants = now.amount === null ? 'Without an amount it' : approvedFigure(now.amount);
    const [told, plainly] = given.approved
        ? [`Approved${at}${by}.${then}`, `Approved${by}.${then}`]
        : [
            `Nobody had to approve this at its amount. ${wants} needs an approval.${then}`,
            `Nobody had to approve this at its amount. The new one needs an approval.${then}`,
        ];
    return new ModuleRuntimeInterpreterError(APPROVED_AMOUNT_KEPT, plainly, move.operationId, {
        told,
        recordId: held.recordId,
        ...(held.company ? { companyId: held.company } : {}),
    });
}
/**
 * The approvals of this record that somebody gave at another amount than it has
 * now. Since this version no write leads there; an amount that was changed
 * before it does.
 */
export async function amountsChangedSince(client, scope, entity, recordId, company) {
    const { catalog, moves } = movesByAmount(scope.view);
    const own = moves.get(entity.entityId);
    const row = own && (await rowOf(client, entity, recordId, company, null));
    if (!own || !row)
        return [];
    const held = { entity, recordId, company: row.company, moves: own };
    const found = [];
    for (const [operation, given] of await standing(client, held)) {
        if (!given.approved || given.amount === null)
            continue;
        const move = own.find((one) => one.operationId === operation);
        const now = await amountOf(client, scope, move, held);
        if (same(given, now) ||
            insideApproved(move.effect.approval.amount.kind, given, now))
            continue;
        const changed = now.amount === null
            ? 'now without an amount'
            : `now ${approvedFigure(now.amount)}`;
        const then = `. Nothing was made from it.${await wayBack(client, catalog, move, held)}`
            .replace('to change the amount', 'and ask for it again')
            .replace(', so its amount stays', '');
        found.push({
            move,
            now,
            refusal: new ModuleRuntimeInterpreterError(APPROVED_AMOUNT_KEPT, `The amount is not the one that was approved${listed(given.names)}${then}`, operation, {
                told: `Approved at ${approvedFigure(given.amount)}${listed(given.names)}, ${changed}${then}`,
                recordId,
                ...(held.company ? { companyId: held.company } : {}),
            }),
        });
    }
    return found;
}
/** Before a bill or an order is made from a record: it is what was approved. */
export async function requireAmountAsApproved(...asked) {
    const [changed] = await amountsChangedSince(...asked);
    if (changed)
        throw changed.refusal;
}
/**
 * The refusal as this person may read it: with the figure where their own read
 * of the record, the read of its page, shows them the amount; else as thrown.
 */
export async function tellingApprovedAmount(queries, view, error) {
    if (!(error instanceof ModuleRuntimeInterpreterError) ||
        error.code !== APPROVED_AMOUNT_KEPT ||
        !error.details.told ||
        !error.details.recordId)
        return error;
    const { told, recordId, companyId } = error.details;
    const amount = [...movesByAmount(view).moves.values()]
        .flat()
        .find((move) => move.operationId === error.subjectId)?.effect
        .approval?.amount;
    const plainly = (message) => new ModuleRuntimeInterpreterError(error.code, message, error.subjectId);
    if (!amount)
        return plainly(error.message);
    const query = registeredSemanticQueryFromPinnedView(view, amount.queryId);
    if (query?.queryType !== 'get')
        return plainly(error.message);
    try {
        const result = await queries.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: query.queryId,
            arguments: {
                recordId,
                includeArchived: true,
                ...(query.legalEntityScope && companyId
                    ? { [query.legalEntityScope.operand.parameterId]: companyId }
                    : {}),
            },
        });
        const record = result.records[0];
        return plainly(result.outcome === 'exact' &&
            record?.recordId === recordId &&
            !record.withheldFieldIds?.includes(amount.fieldId) &&
            Object.hasOwn(record.values, amount.fieldId)
            ? told
            : error.message);
    }
    catch {
        // Not theirs to read, or not readable now: the figure is not said.
        return plainly(error.message);
    }
}
/**
 * What the amounts were worked out from that a standing approval of this record
 * goes by: fields of the record, and fields of linked records by their path key.
 * Empty when none stands. The amount stays as approved while another record
 * changes: none of these is read again by a save that does not touch them.
 */
export async function approvedOperands(client, scope, entity, recordId, company, derived) {
    const ids = new Set();
    const moves = movesByAmount(scope.view).moves.get(entity.entityId);
    if (!moves)
        return ids;
    const row = await rowOf(client, entity, recordId, company, null);
    if (!row)
        return ids;
    const held = { entity, recordId, company: row.company, moves };
    const stands = await standing(client, held);
    for (const move of moves) {
        const amount = move.effect.approval?.amount;
        if (!amount || !stands.has(move.operationId))
            continue;
        ids.add(amount.fieldId);
        const query = registeredSemanticQueryFromPinnedView(scope.view, amount.queryId);
        // Each total is listed after the totals it reads.
        for (const total of [
            ...(query?.queryType === 'get' ? (query.derivedTotals ?? []) : []),
        ].reverse())
            if (ids.has(total.fieldId))
                for (const id of derivedOperandIds(total.expression))
                    ids.add(id);
    }
    if (ids.size)
        for (const field of [...derived].reverse())
            if (ids.has(field.fieldId))
                for (const id of [
                    ...termOperandKeys(field.expression),
                    ...(field.pricing ? pricingFieldIds(field.pricing) : []),
                    ...Object.keys(field.absentAs ?? {}),
                ])
                    ids.add(id);
    return ids;
}
/** A link the approved amount is worked out through stays while it stands. */
export async function requireAmountLinkKept(client, scope, entity, write, relationId) {
    const { catalog, moves } = movesByAmount(scope.view);
    const own = moves.get(entity.entityId);
    if (!own)
        return;
    const derived = catalog.flatMap((one) => one.lifecycle !== 'retired' &&
        one.effect.kind === 'updateRecordEffect' &&
        one.effect.entity.targetId === entity.entityId &&
        'inputContract' in one
        ? (one.inputContract?.derivedFields ?? [])
        : []);
    const reads = derived.flatMap(({ expression }) => termHeaderReads(expression)
        .filter((read) => read.relationId === relationId)
        .map((read) => pathOperandKey(read.relationId, read.fieldId)));
    if (!reads.length)
        return;
    const operands = await approvedOperands(client, scope, entity, write.recordId, write.company, derived);
    if (!reads.some((key) => operands.has(key)))
        return;
    const row = await rowOf(client, entity, write.recordId, write.company, null);
    const held = {
        entity,
        recordId: write.recordId,
        company: row?.company ?? null,
        moves: own,
    };
    for (const [operation, given] of await standing(client, held)) {
        const move = own.find((one) => one.operationId === operation);
        throw refusal(move, given, await amountOf(client, scope, move, held), held, ` The amount is worked out through this link.${await wayBack(client, catalog, move, held)}`);
    }
}
