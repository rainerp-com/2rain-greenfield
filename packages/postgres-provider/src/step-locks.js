import { postsItsRecord, } from '../../canonical-model/src/linked-step.js';
import { agreedOptions } from '../../canonical-model/src/bill-rules.js';
import { billKeyOrder, coversKey } from './bill-rules-read.js';
import { timeBillingKey } from './docgen-time.js';
import { dueAgainOf, dueRulesBehind, } from '../../canonical-model/src/due-again.js';
import { invoiceTypesOf, openShareDraft, recordDraftKey, shareDraftKey, } from './docgen-open-drafts.js';
import { DueTermsRefusal } from './due-terms.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { linkableBooking } from '../../canonical-model/src/linked-step.js';
import { actsOnTarget, stepFamily, } from '../../canonical-model/src/step-catalog.js';
import { documentGenerationSchemas } from '../../canonical-model/src/document-generation.js';
import { CanonicalIdSchema } from '../../canonical-model/src/schemas.js';
import { parsePinnedOperationCatalog, } from '../../runtime/src/semantic-operation-gateway.js';
import { fulfillmentTable, quoteFulfillmentIdentifier as identifier, } from './fulfillment.js';
import { isOpenItemIssue, } from '../../canonical-model/src/open-item.js';
import { counterpartyLockText } from './issue-locks.js';
import { readLinkedState } from './linked-step-runner.js';
import { recordsAbove } from './record-above.js';
export const generationsOf = (view) => documentGenerationSchemas(CanonicalIdSchema).documentGenerations.parse(view.projections.surface.payload
    .documentGenerations) ?? [];
/**
 * The keys the engine actions of a list take for themselves, as the texts they
 * hash: the bill's (`docgen-bill.ts`), the raised record's
 * (`docgen-capability-executor.ts`), and the number sequences of what a list
 * creates (`assignDocumentNumbers`). All sorted, so a list holds nothing a
 * button or another list still needs while it waits.
 */
export function stepKeyTexts(generations, operations, storage, scope, steps, due = { readings: [], rules: [] }, 
/** LINES-MOVE-1: the type of the record that chosen lines go into, when the
 * move makes it: its series comes before the rows, as in every create. */
opens = null) {
    const engines = new Set();
    const sequences = new Set();
    let creates = false;
    const at = [scope.tenantId, scope.environmentId];
    const seriesOf = (types) => {
        for (const operation of operations)
            if (operation.lifecycle === 'active' &&
                operation.effect.kind === 'createRecordEffect' &&
                types.includes(operation.effect.entity.targetId))
                for (const { sequenceId } of operation.inputContract?.assignedFields ??
                    [])
                    sequences.add([...at, sequenceId].join(':'));
    };
    if (opens !== null) {
        creates = true;
        seriesOf([opens]);
    }
    for (const { compiled, reviewed, company } of steps) {
        // BILL-FIRST-1: on a record the list makes there is no key to wait for;
        // only the series of what is made next.
        const made = !reviewed.targetRecordId;
        // SMALL-GAPS-275: a move that gives a number takes its series first too.
        const moves = operations.find(({ effect, operationId }) => operationId === compiled.operationId &&
            effect.kind === 'transitionStateEffect');
        for (const { sequenceId } of moves?.inputContract?.assignedFields ?? [])
            sequences.add([...at, sequenceId].join(':'));
        const generation = generations.find(({ operationId }) => operationId === compiled.operationId);
        // STAGE-BILLS-1: whatever bills a record with an agreed total, by a button
        // or by its charges, and what takes such a bill back.
        const billed = generation?.sourceEntityId ?? compiled.targetEntityId;
        if (reviewed.targetRecordId &&
            generations.some(({ sourceEntityId, rules }) => sourceEntityId === billed && agreedOptions(rules).length))
            engines.add(coversKey(at, billed, reviewed.targetRecordId));
        if (!generation)
            continue;
        const { target, sourceEntityId } = generation;
        const recordId = reviewed.targetRecordId;
        // SERVICE-DUE-1: a button that does what is due again waits for the last
        // one under this key (`openFollowUp`), before any row.
        for (const { done } of made
            ? []
            : dueRulesBehind(due, compiled.operationId))
            engines.add(`northstar.due:${[...at, company, done.relationId, recordId].join('|')}`);
        if (made) {
            // Nothing to lock.
        }
        else if (target.kind === 'bill' && target.lines.kind === 'time')
            engines.add(timeBillingKey(at, sourceEntityId, recordId));
        else if (target.kind === 'bill' && target.lines.kind !== 'time')
            engines.add(`northstar.docgen.bill:${JSON.stringify([
                ...at,
                company,
                sourceEntityId,
                target.lines.relationId,
                target.documentEntityId,
                recordId,
            ])}`);
        // MANY-MAKERS-1: the draft its buttons share (`lockRecordDraft`).
        if (target.kind === 'bill' && !made)
            engines.add(recordDraftKey(at, company, sourceEntityId, target.documentEntityId, recordId));
        if (target.kind !== 'create')
            continue;
        creates = true;
        if (!made)
            engines.add(`northstar.docgen:${JSON.stringify([...at, company, recordId])}`);
        seriesOf([
            target.entityId,
            storage.relations.find(({ relationId }) => relationId === target.lines?.toRelationId)?.sourceEntityId,
        ]);
    }
    return {
        engines: [...engines].sort(),
        sequences: [...sequences].sort(),
        creates,
    };
}
/** What each issuing step of a list issues, and the step that makes it; none
 * where it is there already (BILL-FIRST-1). */
function issuesOf(view, steps) {
    const operations = parsePinnedOperationCatalog(view.projections.operation.payload);
    return steps.flatMap((step) => {
        const { compiled } = step;
        const operation = operations.find(({ operationId }) => operationId === compiled.operationId);
        const binding = operation && 'openItem' in operation ? operation.openItem : undefined;
        const maker = steps.find((one) => one.compiled.stepId === compiled.madeBy);
        return !isOpenItemIssue(binding)
            ? []
            : maker
                ? [{ item: binding.item, maker }]
                : compiled.acts === 'issueBill'
                    ? [{ item: binding.item, stands: step }]
                    : [];
    });
}
/** STEPS-2: the number series a list draws from, for `lockIssueNumbers`. */
export const issuedSequences = (view, steps) => issuesOf(view, steps).map(({ item }) => item.number.sequenceId);
/**
 * STEPS-2 (b): the records whose slip this very list makes and takes, for the
 * stock locks and (LEDGER-ENTRIES-1) the items of the plan.
 */
export const slipsTaken = (steps) => steps.flatMap(({ compiled, reviewed }) => steps.some((one) => one.compiled.madeBy === compiled.stepId && postsItsRecord(one.compiled))
    ? [
        {
            takeOperationId: compiled.operationId,
            hostId: reviewed.targetRecordId,
        },
    ]
    : []);
/**
 * STEPS-2: the customers whose turn Issue takes, before any row: only for a
 * credit that names its invoice (`#lockCreditedInvoice`). The customer is read
 * from the record the credit is made from, by the link its button copies.
 * Under the module role.
 */
export async function creditedCustomers(client, storage, view, scope, steps) {
    const customers = [];
    for (const { item, maker, stands } of issuesOf(view, steps)) {
        if (!item.credits)
            continue;
        const generation = generationsOf(view).find(({ operationId }) => operationId === maker?.compiled.operationId);
        const target = generation?.target;
        const link = target?.kind === 'bill'
            ? target.counterpartyRelationId
            : target?.kind === 'create'
                ? target.header.find(({ to }) => to === item.counterpartyRelationId)
                    ?.from
                : stands
                    ? item.counterpartyRelationId
                    : undefined;
        const entity = storage.entities.find(({ entityId }) => entityId === (stands ? item.entityId : generation?.sourceEntityId));
        const column = storage.relations.find(({ relationId }) => relationId === link)?.relationColumn.physicalName;
        if (!entity || !column)
            continue;
        const { rows } = await client.query(`SELECT ${identifier(column)}::text AS customer FROM ${fulfillmentTable(entity)}
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`, [
            scope.tenantId,
            scope.environmentId,
            (stands ?? maker).reviewed.targetRecordId,
        ]);
        if (rows[0]?.customer)
            customers.push(rows[0].customer);
    }
    return customers;
}
/**
 * SECTIONS-ONE-BILL-1: where the shares of one record go beside others: its
 * customer, its currency and the record above it. Null for a button that bills
 * no shares, and for a record that belongs to nothing. Under the module role.
 */
async function sharePlaceOf(client, storage, view, scope, generation, recordId) {
    const target = generation?.target;
    if (target?.kind !== 'bill' ||
        target.lines.kind !== 'relation' ||
        !target.lines.share)
        return null;
    const entity = storage.entities.find(({ entityId }) => entityId === generation.sourceEntityId);
    const customer = storage.relations.find(({ relationId }) => relationId === target.counterpartyRelationId)?.relationColumn.physicalName;
    const { currency } = target;
    const stored = 'fieldId' in currency
        ? entity?.columns.find((c) => c.canonicalFieldId === currency.fieldId)
            ?.physicalName
        : undefined;
    if (!entity || !customer || ('fieldId' in currency && !stored))
        return null;
    const { rows } = await client.query(`SELECT ${identifier(customer)}::text AS customer,
            ${stored ? `${identifier(stored)}::text` : 'NULL::text'} AS currency
       FROM ${fulfillmentTable(entity)}
      WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`, [scope.tenantId, scope.environmentId, recordId]);
    const code = 'code' in currency ? currency.code : rows[0]?.currency;
    const above = (await recordsAbove(client, storage, view, scope, entity.entityId, [recordId], target.counterpartyRelationId)).get(recordId);
    return rows[0]?.customer && code && above !== undefined
        ? {
            documentEntityId: target.documentEntityId,
            counterpartyId: rows[0].customer,
            currency: code,
            above,
        }
        : null;
}
/** The keys of the drafts that steps which bill in shares may join
 * (`lockShareDraft`). Under the module role. */
export async function sharedDrafts(client, storage, view, scope, company, steps) {
    const keys = [];
    for (const { compiled, reviewed } of steps) {
        const place = await sharePlaceOf(client, storage, view, scope, generationsOf(view).find(({ operationId }) => operationId === compiled.operationId), reviewed.targetRecordId);
        if (place)
            keys.push(shareDraftKey([scope.tenantId, scope.environmentId], company, place.documentEntityId, place.counterpartyId, place.currency, place.above));
    }
    return keys;
}
/** The draft itself, for a list's own row locks; none or one. */
export async function sharedDraftOf(client, storage, view, scope, company, generation, recordId) {
    const place = await withModuleRuntimeRole(client, () => sharePlaceOf(client, storage, view, scope, generation, recordId));
    const issue = place &&
        invoiceTypesOf(view.projections.operation.payload, place.documentEntityId).find(({ item }) => item.entityId === place.documentEntityId);
    if (!place || !issue)
        return [];
    const found = await openShareDraft(client, {
        storage,
        issue,
        view,
        tenantId: scope.tenantId,
        environmentId: scope.environmentId,
        company,
        ...place,
        pressed: { entityId: generation.sourceEntityId, recordId },
    }).catch((error) => {
        // The step itself says in words what is wrong with the days.
        if (error instanceof DueTermsRefusal)
            return undefined;
        throw error;
    });
    return found ? [found] : [];
}
/**
 * BATCH-278: the diaries of all things of a list, with the kinds they count
 * for, in one statement by key: one after the other could cross a hand-over,
 * which takes its thing and the kind by key as well (0355).
 */
export async function lockDiaries(client, things) {
    if (things.length)
        await client.query('SELECT platform.lock_records_allocations($1,$2)', [
            things.map(({ entityId }) => entityId),
            things.map(({ recordId }) => recordId),
        ]);
}
/**
 * Before the rows: the engines' keys, then the booked units' diaries (which
 * Hand over and Return lock before their records), then, for a list that makes
 * a record, its company (`lockCompany`) and the sequences, in the order every
 * create by hand takes those two.
 */
export async function lockStepKeys(client, storage, view, scope, company, steps, 
/** The action that was pressed: it may give a number as well. */
pressed, lockCompany, 
/** STEPS-2: whose turn Issue takes (`creditedCustomers`). */
customers = [], 
/** The drafts that shares are billed onto (`sharedDrafts`). */
drafts = [], 
/** LOST-UNIT-2: the coverage of the charges a step generates. */
lockCharges, 
/** LOST-SAYS-1: the booked units the list ends or brings back: their diaries
 * come before the company, as a list with followers takes them. */
unitsOf, 
/** BILL-FIRST-1: the steps on what another one makes. */
onMade = []) {
    const { engines, sequences, creates } = stepKeyTexts(generationsOf(view), parsePinnedOperationCatalog(view.projections.operation.payload), storage, scope, 
    // Every step acts in the pressed record's company; one that does not is
    // refused by its own step.
    [
        ...steps,
        {
            compiled: { operationId: pressed },
            reviewed: { targetRecordId: '' },
        },
        ...onMade.map(({ compiled }) => ({
            compiled,
            reviewed: { targetRecordId: '' },
        })),
    ].map((step) => ({ ...step, company })), dueAgainOf(view.projections.surface.payload));
    const take = async (texts) => {
        for (const text of texts)
            await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [text]);
    };
    const turns = [
        ...engines,
        ...drafts,
        ...customers.map((id) => counterpartyLockText(scope, company, id)),
    ].sort(billKeyOrder);
    await take(turns);
    await lockCharges?.();
    await lockDiaries(client, [
        ...steps
            .filter(({ compiled }) => stepFamily(compiled) === 'booking')
            .map(({ compiled, reviewed }) => ({
            entityId: compiled.targetEntityId,
            recordId: reviewed.targetRecordId,
        })),
        ...((await unitsOf?.()) ?? []),
    ]);
    if (creates)
        await lockCompany();
    await take(sequences);
}
/** The longest owning path from a type to a root: a child is above its parent. */
function heightOf(storage, entityId) {
    const parents = storage.relations.filter((relation) => relation.ownership === 'parentScopedChild' &&
        relation.sourceEntityId === entityId);
    return parents.length
        ? 1 +
            Math.max(...parents.map((relation) => heightOf(storage, relation.targetEntityId)))
        : 0;
}
/** Under the module role. A record that is gone is left to its own step. */
export async function lockStepRecords(client, storage, scope, records, 
/** LEDGER-ENTRIES-1: records the list only names (`namedRecords`): in the
 * same one order, and no more than the engines take, so two lists for one
 * customer still go on beside each other. */
named = [], 
/** LOST-SAYS-1: `never`: a row that is not held yet and that somebody else
 * has is not waited for with other rows in hand (55P03: try again). */
waits = 'may') {
    const at = [scope.tenantId, scope.environmentId];
    const wanted = new Map();
    const add = async (record) => {
        const key = `${record.entityId}\u0000${record.recordId}`;
        if (wanted.has(key))
            return;
        const entity = storage.entities.find((e) => e.entityId === record.entityId);
        if (!entity)
            return;
        wanted.set(key, record);
        for (const relation of storage.relations) {
            if (relation.ownership !== 'parentScopedChild' ||
                relation.sourceEntityId !== record.entityId)
                continue;
            const parent = (await client.query(`SELECT ${identifier(relation.relationColumn.physicalName)}::text AS parent
             FROM ${fulfillmentTable(entity)}
            WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`, [...at, record.recordId])).rows[0]?.parent;
            if (parent)
                await add({ entityId: relation.targetEntityId, recordId: parent });
        }
    };
    for (const record of records)
        await add(record);
    const shared = new Set();
    for (const record of named) {
        const key = `${record.entityId}\u0000${record.recordId}`;
        if (wanted.has(key))
            continue;
        wanted.set(key, record);
        shared.add(key);
    }
    const ordered = await client.query(`SELECT n.entity AS "entityId", n.record::text AS "recordId"
       FROM unnest($1::int[],$2::text[],$3::uuid[]) AS n(height,entity,record)
      ORDER BY n.height DESC,n.entity,n.record`, [
        [...wanted.values()].map(({ entityId }) => heightOf(storage, entityId)),
        [...wanted.values()].map(({ entityId }) => entityId),
        [...wanted.values()].map(({ recordId }) => recordId),
    ]);
    for (const { entityId, recordId } of ordered.rows)
        await client.query(`SELECT 1 FROM ${fulfillmentTable(storage.entities.find((e) => e.entityId === entityId))}
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR ${shared.has(`${entityId}\u0000${recordId}`) ? 'SHARE' : 'UPDATE'}${waits === 'never' ? ' NOWAIT' : ''}`, [...at, recordId]);
}
/**
 * The lines a bill of the list reads, which it locks before their record as a
 * line edit does. Under the module role.
 */
export async function billedLineRecords(client, storage, view, scope, steps) {
    const records = [];
    for (const { compiled, reviewed } of steps) {
        if (stepFamily(compiled) !== 'action')
            continue;
        const target = generationsOf(view).find(({ operationId }) => operationId === compiled.operationId)?.target;
        if (target?.kind !== 'bill' || target.lines.kind === 'time')
            continue;
        const { relationId } = target.lines;
        const relation = storage.relations.find((r) => r.relationId === relationId);
        const entity = storage.entities.find((e) => e.entityId === relation?.sourceEntityId);
        if (!relation || !entity)
            continue;
        const { rows } = await client.query(`SELECT record_id::text AS id FROM ${fulfillmentTable(entity)}
        WHERE tenant_id=$1 AND environment_id=$2
          AND ${identifier(relation.relationColumn.physicalName)}=$3 AND archived_at IS NULL`, [scope.tenantId, scope.environmentId, reviewed.targetRecordId]);
        for (const { id } of rows)
            records.push({ entityId: entity.entityId, recordId: id });
    }
    return records;
}
/** The records a reviewed list touches: each acted record and each booked unit. */
export async function stepLockRecords(client, releaseId, operations, own, steps) {
    const records = [own];
    for (const { compiled, reviewed } of steps) {
        // LOST-UNIT-1B: it acts on what the record has booked (`bookedByList`).
        if (compiled.acts && !actsOnTarget(compiled.acts))
            continue;
        records.push({
            entityId: compiled.targetEntityId,
            recordId: reviewed.targetRecordId,
        });
        if (stepFamily(compiled) !== 'booking')
            continue;
        const operation = operations.find((candidate) => candidate.operationId ===
            compiled.operationId);
        const booking = operation && linkableBooking(operation);
        if (!booking)
            continue;
        const state = await readLinkedState(client, releaseId, compiled, reviewed.targetRecordId);
        const unit = state.live?.resourceId ??
            state.lapsed?.resourceId ??
            state.latest?.resourceId;
        if (unit)
            records.push({ entityId: booking.resourceEntity, recordId: unit });
    }
    return records;
}
/** Whether the database gave up because of another person's locks. */
export function lockConflict(error) {
    if (typeof error !== 'object' || error === null)
        return false;
    const { code, providerMetadata } = error;
    return [code, providerMetadata?.sqlstate].some((state) => state === '40P01' || state === '55P03' || state === '40001');
}
