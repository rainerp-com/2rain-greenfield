/**
 * MADE-PLAN-1: what the page "Plan for made parts" reads beside the Buying
 * worklist's own figures: the days open lines are needed, the records that make
 * something and have not finished, and the parts lists. The arithmetic is
 * `canonical-model/src/made-plan.ts`; the press is `buying-orders.ts`, whose
 * keys and marks hold "never twice" for both.
 *
 * It reads with the signed-in person's own rights: one kind of record they may
 * not read, and there is no plan, for something would be missing without a word.
 */
import { createHash } from 'node:crypto';
import { exactDecimal, exactUnits, inOwnUnit, } from '../../canonical-model/src/buying-orders.js';
import { itemFlowsOf, } from '../../canonical-model/src/item-flow.js';
import { lineStockPosition } from '../../canonical-model/src/line-stock.js';
import { madePlanOf, makingLists, } from '../../canonical-model/src/made-plan.js';
import { askingStagesIn } from './first-stage.js';
import { frozenLineStockBindings, lineStockMachines, LineStockStorage, } from './line-stock-guard.js';
import { readLinesOf, slipLinesOf } from './line-stock-hold.js';
import { fieldOf, getOf, queryOf } from './line-stock-position-read.js';
import { moduleRead } from './stock-numbers-read.js';
import { unitCode, unitFactors } from './unit-factors-read.js';
/** Lines of one kind read for one plan. More are never left out in silence. */
const MOST_LINES = 20_000;
const tooMany = (what) => `This company has more than ${String(MOST_LINES)} ${what}, more than one plan reads. Close or archive what is finished.`;
export function makingShape(view, target) {
    const plan = madePlanOf(view.projections.surface.payload);
    const parent = plan &&
        target.relations.find((r) => r.relationId === plan.flow.parentRelationId);
    if (!plan || !parent)
        return null;
    const { operations } = view.projections.operation.payload;
    return {
        ...plan,
        open: new Set(askingStagesIn(view, target, parent.targetEntityId, plan.flow.states)),
        before: new Set(plan.draft === undefined ? [] : [plan.draft]),
        entityId: parent.targetEntityId,
        lineEntityId: parent.sourceEntityId,
        finishes: (operations ?? []).some((o) => {
            const block = o.documentPosting;
            return (o.lifecycle !== 'retired' &&
                block?.gathers !== undefined &&
                target.relations.find((r) => r.relationId === block.roles.costObject)?.targetEntityId === parent.targetEntityId);
        }),
    };
}
const live = (storage, alias, company) => `${alias}.tenant_id = north_star_internal.trusted_tenant_id()
        AND ${alias}.environment_id = north_star_internal.trusted_environment_id()
        AND ${alias}.${company}`;
/** The records on the way to be made, or being made, of these items or any. */
async function makingOf(client, target, shape, company, itemIds) {
    const storage = new LineStockStorage(target);
    const h = storage.entity(shape.entityId);
    const state = `h.${storage.column(h, shape.flow.stateFieldId)}::text`;
    const { rows } = await client.query(`SELECT m.*, trim_scale(${shape.finishes ? `(SELECT f.finished FROM north_star_internal.stock_finished_by($1::uuid, $3::text, ARRAY[m.id::uuid]) f)` : '0::numeric'})::text AS finished
       FROM (SELECT h.${storage.id(h)}::text AS id,
                    h.${storage.column(h, shape.name)}::text AS name,
                    h.${storage.relation(h, shape.makes)}::text AS item,
                    trim_scale(h.${storage.column(h, shape.quantity)}::numeric)::text AS quantity,
                    ${shape.due ? `h.${storage.column(h, shape.due)}::text` : 'NULL::text'} AS day,
                    ${state} AS state
               FROM ${storage.table(h)} h
              WHERE ${live(storage, 'h', `${storage.company(h)} = $1::uuid`)}
                AND h.${storage.archived(h)} IS NULL
                AND ${state} = ANY($2::text[])
                AND h.${storage.relation(h, shape.makes)} IS NOT NULL
                AND h.${storage.column(h, shape.quantity)} > 0
                AND $3::text IS NOT NULL
                AND ($4::uuid[] IS NULL OR h.${storage.relation(h, shape.makes)} = ANY($4::uuid[]))
              ORDER BY 1
              LIMIT ${String(MOST_LINES + 1)}) m`, [company, [...shape.before, ...shape.open], shape.entityId, itemIds]);
    return rows;
}
/** One word for what is being made of an item, whoever started it. */
export async function makingMarks(client, target, shape, company, itemIds) {
    const rows = await makingOf(client, target, shape, company, itemIds);
    return (itemId) => createHash('sha256')
        .update(JSON.stringify(rows
        .filter((r) => r.item === itemId)
        .map((r) => [r.id, r.quantity, r.finished, r.state])))
        .digest('hex')
        .slice(0, 32);
}
const hasColumn = (target, entityId, fieldId) => fieldId !== undefined &&
    !!target.entities
        .find((e) => e.entityId === entityId)
        ?.columns.some((c) => c.canonicalFieldId === fieldId);
/** The field that holds the unit of a line: only where the design says so.
 * Without one a line is in its item's own unit, as taking it counts. */
const unitNamedBy = (catalog, demand) => frozenLineStockBindings(catalog).find(({ binding: { host } }) => host.entity === demand.entityId &&
    host.lineEntity === demand.lineEntityId)?.binding.host.unit;
async function linesOf(client, target, demand, company, neededOn, unit) {
    const storage = new LineStockStorage(target);
    const line = storage.entity(demand.lineEntityId);
    const host = storage.entity(demand.entityId);
    const { flow } = demand;
    const measure = hasColumn(target, demand.lineEntityId, unit)
        ? `l.${storage.column(line, unit)}::text`
        : 'NULL::text';
    const name = fieldOf(demand.entityId, 'name');
    const day = hasColumn(target, demand.lineEntityId, neededOn)
        ? `l.${storage.column(line, neededOn)}::text`
        : hasColumn(target, demand.entityId, neededOn)
            ? `h.${storage.column(host, neededOn)}::text`
            : 'NULL::text';
    const state = `h.${storage.column(host, flow.stateFieldId)}::text`;
    const { rows } = await client.query(`SELECT l.${storage.id(line)}::text AS line, h.${storage.id(host)}::text AS host,
            ${hasColumn(target, demand.entityId, name) ? `h.${storage.column(host, name)}::text` : 'NULL::text'} AS host_name,
            ${state} AS state,
            l.${storage.relation(line, flow.itemRelationId)}::text AS item,
            trim_scale(greatest(l.${storage.column(line, flow.quantityFieldId)}::numeric, 0))::text AS quantity,
            ${flow.settledFieldId ? `trim_scale(greatest(coalesce(l.${storage.column(line, flow.settledFieldId)}::numeric, 0), 0))::text` : `'0'`} AS settled,
            nullif(trim(${measure}), '') AS unit,
            ${day} AS day
       FROM ${storage.table(line)} l
       JOIN ${storage.table(host)} h
         ON h.tenant_id = l.tenant_id AND h.environment_id = l.environment_id
        AND h.${storage.company(host)} = l.${storage.company(line)}
        AND h.${storage.id(host)} = l.${storage.relation(line, flow.parentRelationId)}
      WHERE ${live(storage, 'l', `${storage.company(line)} = $1::uuid`)}
        AND l.${storage.archived(line)} IS NULL
        AND h.${storage.archived(host)} IS NULL
        AND l.${storage.relation(line, flow.itemRelationId)} IS NOT NULL
        AND ${state} = ANY($2::text[])
      ORDER BY 1
      LIMIT ${String(MOST_LINES + 1)}`, [company, demand.states]);
    return rows;
}
/** What was taken for each of these lines and is still out. */
async function takenOf(client, target, catalog, operationId, company, hostIds) {
    const bound = frozenLineStockBindings(catalog).find((b) => b.operationId === operationId);
    if (!bound)
        throw new Error(`made plan is missing ${operationId}`);
    if (!hostIds.length)
        return new Map();
    const storage = new LineStockStorage(target);
    const lines = await readLinesOf(client, target, storage, bound.binding, company, { hostIds });
    const slips = await slipLinesOf(client, target, storage, catalog, operationId, bound.binding, lineStockMachines(catalog, operationId, bound.binding), hostIds, company);
    const { lines: standing } = lineStockPosition(lines.map((l) => ({
        lineId: l.id,
        lineNumber: Number(l.number),
        itemId: l.item,
        stocked: l.stocked,
        direct: l.direct,
        quantity: l.quantity,
    })), slips.filter((s) => s.slipState === 'taken'));
    return new Map(standing.map((s) => [s.lineId, s.outstanding]));
}
async function listsOf(client, target, view, company) {
    const storage = new LineStockStorage(target);
    const found = [];
    for (const { binding } of makingLists(view.projections.operation.payload)) {
        const list = storage.entity(binding.entity);
        const line = storage.entity(binding.lineEntity);
        const flag = (alias, of, id) => id ? `${alias}.${storage.column(of, id)}` : 'NULL::boolean';
        const heads = await client.query(`SELECT s.${storage.id(list)}::text AS id, s.${storage.column(list, binding.title)}::text AS name,
              s.${storage.relation(list, binding.makes)}::text AS makes,
              ${binding.batch ? `s.${storage.column(list, binding.batch)}::text` : 'NULL::text'} AS batch,
              ${flag('s', list, binding.isDefault)} AS marked
         FROM ${storage.table(list)} s
        WHERE ${live(storage, 's', `${storage.company(list)} = $1::uuid`)}
          AND s.${storage.archived(list)} IS NULL
        ORDER BY 1 LIMIT ${String(MOST_LINES + 1)}`, [company]);
        const lines = await client.query(`SELECT l.${storage.relation(line, binding.lines)}::text AS list,
              l.${storage.relation(line, binding.item)}::text AS item,
              l.${storage.relation(line, binding.child)}::text AS child,
              l.${storage.column(line, binding.quantity)}::text AS quantity,
              ${flag('l', line, binding.explode)} AS inside
         FROM ${storage.table(line)} l
        WHERE ${live(storage, 'l', `${storage.company(line)} = $1::uuid`)}
          AND l.${storage.archived(line)} IS NULL
        ORDER BY l.${storage.id(line)} LIMIT ${String(MOST_LINES + 1)}`, [company]);
        if (heads.rows.length > MOST_LINES || lines.rows.length > MOST_LINES)
            return { refused: tooMany('lines of parts lists') };
        const byList = Map.groupBy(lines.rows, (l) => l.list);
        for (const s of heads.rows)
            found.push({
                listId: s.id,
                name: s.name?.trim() || 'A parts list',
                makes: s.makes,
                batch: s.batch,
                isDefault: binding.isDefault ? s.marked === true : null,
                lines: (byList.get(s.id) ?? []).map((l) => ({
                    itemId: l.item,
                    childId: l.child,
                    quantity: l.quantity,
                    // As the parts list itself opens: only a plain "no" keeps it shut.
                    inside: l.inside !== false,
                })),
            });
    }
    return found;
}
/** Everything the plan is worked out from, beside the worklist's figures. */
export async function readMadePlan(pool, queries, view, target, shape, company, 
/** Each item's own unit, as the worklist shows it. */
units) {
    const demands = itemFlowsOf(view.projections.surface.payload).flatMap((flow) => {
        const parent = target.relations.find((r) => r.relationId === flow.parentRelationId);
        return flow.direction === 'demand' && parent
            ? [
                {
                    flow,
                    entityId: parent.targetEntityId,
                    lineEntityId: parent.sourceEntityId,
                    states: flow.states,
                },
            ]
            : [];
    });
    const types = new Set([
        shape.entityId,
        shape.lineEntityId,
        ...demands.flatMap((d) => [d.entityId, d.lineEntityId]),
        ...makingLists(view.projections.operation.payload).flatMap(({ binding }) => [binding.entity, binding.lineEntity]),
    ]);
    for (const type of types)
        for (const queryId of [getOf(type), queryOf(type)])
            if ((await queries.previewEligibility(view, queryId, company)) !==
                'eligible' ||
                // Of a part of the records only, the plan would be short.
                (await queries.previewOwnRecordsOnly(view, queryId, [company])))
                return 'withheld';
    const catalog = view.projections.operation.payload;
    const own = demands.find((d) => d.flow.figureId === shape.flow.figureId);
    const read = await moduleRead(pool, view, async (client) => {
        const making = await makingOf(client, target, shape, company, null);
        // Lines of drafts are no promise yet, and need their parts all the same.
        const drafts = await linesOf(client, target, { ...own, states: [...shape.before] }, company, undefined, unitNamedBy(catalog, own));
        const promised = [];
        for (const demand of demands) {
            const lines = await linesOf(client, target, {
                ...demand,
                states: askingStagesIn(view, target, demand.entityId, demand.states),
            }, company, shape.neededOn, unitNamedBy(catalog, demand));
            const { settledStockOperationId } = demand.flow;
            const owed = settledStockOperationId
                ? await takenOf(client, target, catalog, settledStockOperationId, company, [...new Set(lines.map((l) => l.host))])
                : null;
            promised.push({
                demand,
                lines: lines.map((l) => ({
                    ...l,
                    quantity: owed ? (owed.get(l.line) ?? '0') : left(l),
                })),
            });
        }
        return {
            making,
            drafts,
            promised,
            lists: await listsOf(client, target, view, company),
        };
    });
    if ('refused' in read.lists)
        return read.lists;
    if ([read.making, read.drafts, ...read.promised.map((p) => p.lines)].some((rows) => rows.length > MOST_LINES))
        return { refused: tooMany('open lines') };
    const entered = [...read.drafts, ...read.promised.flatMap((p) => p.lines)]
        .filter((l) => l.unit !== null)
        .map((l) => l.item);
    const itemType = target.relations.find((r) => r.relationId === shape.makes).targetEntityId;
    const factorOf = await unitFactors(pool, queries, view, target, company, itemType, [...new Set(entered)]);
    const uncounted = new Map();
    const promisedMore = new Map();
    /** The line in the item's own unit; null, and named, when nobody can say. */
    const counted = (l) => {
        const quantity = l.quantity ?? '0';
        const base = units.get(l.item) ?? '';
        if (l.unit === null ||
            quantity === '0' ||
            unitCode(l.unit) === unitCode(base))
            return quantity;
        const factor = factorOf(l.item, l.unit, base);
        const inOwn = factor && inOwnUnit(quantity, factor);
        if (inOwn === null)
            uncounted.set(l.item, `${quantity} ${l.unit} on ${l.host_name ?? 'an open record'}`);
        return inOwn;
    };
    const startOf = new Map(read.making.map((m) => [m.id, { item: m.item, day: m.day }]));
    const needs = [];
    for (const { demand, lines } of read.promised)
        for (const l of lines) {
            const quantity = counted(l);
            if (quantity === null || quantity === '0')
                continue;
            if (quantity !== l.quantity)
                promisedMore.set(l.item, exactDecimal(exactUnits(promisedMore.get(l.item) ?? '0') +
                    exactUnits(quantity) -
                    exactUnits(l.quantity)));
            const parent = demand === own || demand.entityId === shape.entityId
                ? startOf.get(l.host)
                : undefined;
            needs.push({
                itemId: l.item,
                quantity,
                day: parent ? parent.day : l.day,
                // Its parts are needed when the making starts, not when it is ready.
                ...(parent && { makes: parent.item }),
            });
        }
    const withLines = new Set(read.promised
        .filter((p) => p.demand.entityId === shape.entityId)
        .flatMap((p) => p.lines.map((l) => l.host)));
    const draftLines = Map.groupBy(read.drafts, (l) => l.host);
    const makes = [];
    for (const m of read.making) {
        const rest = exactUnits(m.quantity) - exactUnits(m.finished);
        if (rest <= 0n)
            continue;
        const draft = shape.before.has(m.state);
        const lines = draftLines.get(m.id) ?? [];
        makes.push({
            recordId: m.id,
            name: m.name ?? 'A record',
            itemId: m.item,
            left: exactDecimal(rest),
            draft,
            day: m.day,
            parts: draft
                ? lines.length
                    ? lines.flatMap((l) => {
                        const quantity = counted(l);
                        return quantity === null ? [] : [{ itemId: l.item, quantity }];
                    })
                    : 'fromList'
                : withLines.has(m.id)
                    ? 'promised'
                    : 'fromList',
        });
    }
    return { needs, makes, lists: read.lists, uncounted, promisedMore };
}
const left = (l) => {
    const rest = exactUnits(l.quantity ?? '0') - exactUnits(l.settled);
    return exactDecimal(rest > 0n ? rest : 0n);
};
