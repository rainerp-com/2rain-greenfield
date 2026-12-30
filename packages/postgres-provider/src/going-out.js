import { registeredSemanticQueryFromPinnedView, } from '../../runtime/src/semantic-query-gateway.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { billsPaidAnswer } from './bills-paid-fact.js';
import { columnOf, entityOf, HERE, nameColumnOf } from './billed-stands.js';
import { recordTable } from './record-table.js';
import { frozenLineStockBindings, lineStockMachines, LineStockStorage, } from './line-stock-guard.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
const known = new WeakMap();
/** What is asked when something of a record of this type goes out. */
function outRules(view, entityId) {
    const catalog = view.projections.operation.payload;
    let rules = known.get(catalog);
    if (!rules) {
        const found = new Map();
        for (const { lifecycle, effect } of parsePinnedOperationCatalog(catalog)) {
            if (lifecycle !== 'active' || effect.kind !== 'transitionStateEffect')
                continue;
            for (const condition of (effect.conditions ??
                []))
                if (condition.kind === 'billsPaid' && condition.atOut) {
                    const of = found.get(effect.entity.targetId) ?? new Map();
                    // Every action into the stage carries the same rule: asked once.
                    of.set(JSON.stringify(condition), {
                        stateFieldId: effect.stateFieldId,
                        condition,
                    });
                    found.set(effect.entity.targetId, of);
                }
        }
        rules = new Map([...found].map(([id, of]) => [id, [...of.values()]]));
        known.set(catalog, rules);
    }
    return rules.get(entityId) ?? [];
}
/**
 * The question for one press, or undefined where the company asks nothing.
 * What the person may read is decided here, before any transaction is open.
 */
export async function goingOut(
/** Which of these gets show the person every record, in that company. */
mayRead, view, storage, company, entityId) {
    const rules = outRules(view, entityId);
    if (!rules.length || company === null)
        return undefined;
    const readable = await mayRead([
        ...new Set(rules.flatMap(({ condition }) => [
            ...condition.billReadQueryIds,
            ...condition.heldReadQueryIds,
        ])),
    ]);
    return (client, record, hold) => withModuleRuntimeRole(client, () => askRules(client, view, storage, company, rules, readable, record, hold));
}
/** The same by the query gateway, for a press that has one. */
export const readableHere = (queries, view, company) => async (queryIds) => {
    const readable = new Set();
    for (const queryId of queryIds)
        if (registeredSemanticQueryFromPinnedView(view, queryId) &&
            (await queries
                .previewEligibility(view, queryId, company)
                .catch(() => 'ineligible')) === 'eligible' &&
            // OWN-NAMES-1: figures of all bills are told to who may see them all.
            !(await queries
                .previewOwnRecordsOnly(view, queryId, company ? [company] : [])
                .catch(() => true)))
            readable.add(queryId);
    return readable;
};
async function askRules(client, view, storage, company, rules, readable, { entityId, recordId }, hold) {
    const entity = entityOf(storage, entityId);
    const name = nameColumnOf(entity);
    for (const { stateFieldId, condition } of rules) {
        // The stage it stands in decides, so it stays there until this is written.
        const { rows } = await client.query(`SELECT ${columnOf(storage, entity, stateFieldId)}::text AS state,
              ${name ? `${name}::text` : 'NULL::text'} AS name
         FROM ${recordTable(entity)}
        WHERE ${HERE} AND record_id = $1 AND legal_entity_id = $2
        ${hold ? 'FOR SHARE' : ''}`, [recordId, company]);
        const [row] = rows;
        if (!row)
            return null;
        if (row.state && condition.atOut.letThroughStateIds.includes(row.state))
            continue;
        const answer = await billsPaidAnswer({
            client,
            storage: storage,
            condition,
            given: {
                view,
                releaseId: view.release.releaseId,
                principalId: view.principalId,
                entityId,
                recordId,
                company,
                subject: row.name?.trim() || 'This record',
            },
            names: {
                type: () => 'record',
                title: () => Promise.resolve(null),
                state: () => '',
                mayRead: (queryId) => readable.has(queryId),
                // `readable` holds only reads that show the person every record.
                told: () => Promise.resolve(() => ({ title: null })),
                isTheirs: () => Promise.resolve(true),
                onlyTheirs: () => false,
            },
        }, false, hold);
        if (answer?.over)
            return answer.fact.sentence;
    }
    return null;
}
/** The type of record whose lines this operation takes from stock. */
export const slipHostType = (view, issueOperationId) => frozenLineStockBindings(view.projections.operation.payload).find(({ binding }) => binding.slip.issueOperation === issueOperationId)?.binding.host.entity;
/** The record whose lines a slip takes. */
export async function slipHost(client, view, storage, issueOperationId, slipId, company) {
    const catalog = view.projections.operation.payload;
    const found = frozenLineStockBindings(catalog).find(({ binding }) => binding.slip.issueOperation === issueOperationId);
    if (!found)
        return null;
    const { operationId, binding } = found;
    const at = new LineStockStorage(storage);
    const slip = at.entity(lineStockMachines(catalog, operationId, binding).slip.entityId);
    const { rows } = await withModuleRuntimeRole(client, () => client.query(`SELECT ${at.relation(slip, binding.slip.host)}::text AS host FROM ${at.table(slip)}
        WHERE ${at.id(slip)} = $1 AND ${at.company(slip)} = $2::uuid`, [slipId, company]));
    const host = rows[0]?.host;
    return host ? { entityId: binding.host.entity, recordId: host } : null;
}
