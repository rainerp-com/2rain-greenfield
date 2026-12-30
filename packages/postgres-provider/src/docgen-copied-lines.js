import { DOCGEN_BACK_LINE_CAP, docgenLineNumberFieldId, } from '../../canonical-model/src/document-generation.js';
import { fulfillmentTable, quoteFulfillmentIdentifier as identifier, } from './fulfillment.js';
import { recordConditionHolds, } from '../../canonical-model/src/record-condition.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
const unbound = () => Object.assign(new Error('Raise requires a declared generation and its exact record'), { code: 'DOCGEN_TARGET_INVALID' });
const columnOf = (entity, fieldId) => {
    const found = entity.columns.find((c) => c.canonicalFieldId === fieldId)?.physicalName ??
        entity.derivedStateFields.find((d) => d.fieldId === fieldId)?.physicalName;
    if (!found)
        throw unbound();
    return identifier(found);
};
/**
 * FACTS-OF-DATES-1: whether what an owner asked of a record for its button
 * holds, for each of these records as they are now. The one reading for a press
 * on the record itself and for a press that makes one for many. Runs under the
 * module role; a record that is not there is not in the answer.
 */
export async function conditionHolds(client, storage, entity, condition, scope, company, recordIds) {
    const ids = [
        ...new Set(condition.facts.map((fact) => fact.kind === 'link' ? fact.link : fact.field)),
    ];
    const cells = ids.map((id) => {
        const link = storage.relations.find((r) => r.relationId === id);
        return link
            ? identifier(link.relationColumn.physicalName)
            : columnOf(entity, id);
    });
    const { rows } = await client.query(`SELECT record_id::text AS id, ARRAY[${cells.map((c) => `${c}::text`).join(',')}]::text[] AS values
       FROM ${fulfillmentTable(entity)}
      WHERE tenant_id=$1 AND environment_id=$2 AND record_id = ANY($3::uuid[])
        AND ${identifier(entity.legalEntity.column)}=$4 AND archived_at IS NULL`, [...scope, [...recordIds], company]);
    return new Map(rows.map(({ id, values }) => [
        id,
        recordConditionHolds(condition, (one) => values[ids.indexOf(one)] ?? null) === true,
    ]));
}
/** Where each copied cell goes, in the order `copiedLines` reads them. */
export const copiedInto = (lines) => [
    ...lines.map.map(({ to }) => to),
    ...(lines.shortfall ? [lines.shortfall.toFieldId] : []),
    ...(lines.backLinkRelationId ? [lines.backLinkRelationId] : []),
];
/**
 * BUILTIN-LINKS-2 (review S1, owner ruling 1): a copied line quantity keeps
 * its unit. The target line counts in the item's own unit, so each copied
 * line's unit must convert to its item's base unit exactly. A built-in item
 * holds one unit and no conversion table, so the only exact conversion is the
 * base unit itself; any other unit refuses the press, naming the line, before
 * anything is created. The items are read in the same transaction and tenant
 * (and company, when the item is company-owned) as the lines.
 */
async function unitProblem(client, storage, scope, company, baseUnitFieldId, lines) {
    const item = storage.entities.find((e) => e.columns.some((c) => c.canonicalFieldId === baseUnitFieldId));
    if (!item)
        throw unbound();
    const ids = [
        ...new Set(lines.flatMap((x) => (x.item === null ? [] : [x.item]))),
    ];
    const bases = new Map((await client.query(`SELECT record_id::text AS id, ${columnOf(item, baseUnitFieldId)}::text AS base
           FROM ${fulfillmentTable(item)}
          WHERE tenant_id=$1 AND environment_id=$2
            AND record_id::text = ANY($3::text[])
            ${item.legalEntity ? `AND ${identifier(item.legalEntity.column)}=$4` : ''}`, item.legalEntity ? [...scope, ids, company] : [...scope, ids])).rows.map((x) => [x.id, x.base]));
    for (const line of lines) {
        const base = line.item === null ? undefined : bases.get(line.item);
        if (base === undefined || base === null)
            return `Line ${line.number}'s item was not found, so its unit cannot be checked; nothing was raised.`;
        if (line.unit !== base)
            return `Line ${line.number} is in ${line.unit ?? 'no unit'}; the line it raises is counted in the item's own unit, ${base}, and ${line.unit ?? 'no unit'} has no exact conversion to ${base}. Nothing was raised.`;
    }
    return undefined;
}
/** By source record, in line order. Runs under the module role. */
export async function copiedLines(client, storage, lines, scope, company, sourceIds, checkUnits) {
    const relation = storage.relations.find((x) => x.relationId === lines.fromRelationId);
    const entity = storage.entities.find((e) => e.entityId === relation?.sourceEntityId);
    if (!relation || !entity?.legalEntity)
        throw unbound();
    const cells = lines.map.map(({ from }) => {
        const link = storage.relations.find((r) => r.relationId === from);
        return link
            ? identifier(link.relationColumn.physicalName)
            : columnOf(entity, from);
    });
    // DOCUMENT-FROM-SOURCE-1: only the lines needing more than they have, each
    // copied with the difference (an empty cell is 0).
    const short = lines.shortfall;
    const needed = short && columnOf(entity, short.neededFieldId);
    const have = short && columnOf(entity, short.haveFieldId);
    if (needed && have)
        cells.push(`(COALESCE(${needed},0) - COALESCE(${have},0))`);
    // SUPPLIER-CREDIT-1: the new line's link to the line it came from.
    if (lines.backLinkRelationId)
        cells.push('record_id');
    const numberField = docgenLineNumberFieldId(entity.entityId);
    const number = entity.columns.some((c) => c.canonicalFieldId === numberField)
        ? columnOf(entity, numberField)
        : undefined;
    // BUILTIN-LINKS-2 (review S1): the line's unit, its item and its number
    // ride after the copied cells, for the unit check.
    const unit = checkUnits ? lines.unit : undefined;
    const copied = cells.length;
    if (unit)
        cells.push(columnOf(entity, unit.fromFieldId), columnOf(entity, unit.itemFieldId), number ?? 'NULL');
    const parent = identifier(relation.relationColumn.physicalName);
    // The largest cap plus one of each, so a source over its cap is named, not cut.
    const { rows } = await client.query(`SELECT source, values FROM (
       SELECT ${parent}::text AS source,
              ARRAY[${cells.map((c) => `${c}::text`).join(',')}]::text[] AS values,
              row_number() OVER (PARTITION BY ${parent} ORDER BY ${number ? `${number}, ` : ''}record_id) AS place
         FROM ${fulfillmentTable(entity)}
        WHERE tenant_id=$1 AND environment_id=$2
          AND ${parent} = ANY($3::uuid[])
          AND ${identifier(entity.legalEntity.column)}=$4
          AND archived_at IS NULL
          ${needed && have ? `AND COALESCE(${needed},0) > COALESCE(${have},0)` : ''}) l
      WHERE place <= ${String(DOCGEN_BACK_LINE_CAP + 1)} ORDER BY source, place`, [...scope, [...sourceIds], company]);
    const bySource = new Map();
    for (const { source, values } of rows) {
        const mine = bySource.get(source) ?? [];
        bySource.set(source, mine);
        mine.push(values);
    }
    const found = new Map();
    for (const [source, mine] of bySource)
        found.set(source, {
            cells: mine.map((x) => x.slice(0, copied)),
            problem: unit &&
                (await unitProblem(client, storage, scope, company, unit.baseUnitFieldId, mine.map((x, k) => ({
                    unit: x[copied] ?? null,
                    item: x[copied + 1] ?? null,
                    number: x[copied + 2] ?? String(k + 1),
                })))),
        });
    return found;
}
/**
 * The buttons of the linked record's own type that make this same type and
 * copy lines into it. None: a press makes the bare record, as before.
 */
export function ownButton(view, generations, { entity }, target) {
    const operations = parsePinnedOperationCatalog(view.projections.operation.payload);
    const own = generations.flatMap((one) => one.sourceEntityId === entity.entityId &&
        one.target.kind === 'create' &&
        one.target.entityId === target.entityId &&
        !one.target.perLine &&
        !one.target.perLinked &&
        one.target.lines
        ? [{ ...one, made: one.target, lines: one.target.lines }]
        : []);
    const [first] = own;
    if (!first)
        return undefined;
    const same = own.filter(({ lines }) => lines.toRelationId === first.lines.toRelationId);
    const mapped = new Set(target.header.map(({ to }) => to));
    return {
        entity,
        header: same
            .flatMap(({ made }) => made.header)
            .filter(({ to }) => !mapped.has(to) && mapped.add(to)),
        buttons: same.map(({ label, operationId, gateStateIds, gateWhen, lines }) => {
            const operation = operations.find((o) => o.operationId === operationId);
            if (!operation)
                throw unbound();
            return {
                label,
                permissionId: operation.permissionId,
                targetEntityId: target.entityId,
                ...(gateStateIds?.length && { stateIds: gateStateIds }),
                ...(gateWhen && { when: gateWhen }),
                lines,
            };
        }),
        notCopied: own.filter((one) => !same.includes(one)).map((x) => x.label),
    };
}
export const NO_LINES = 'there are no lines to copy';
/** The linked records with what their own button would copy of each. */
export async function withCopies(client, storage, own, scope, company, rows) {
    const read = [];
    const refused = new Set();
    const unmet = [];
    for (const { label, permissionId, targetEntityId, lines, when, } of own?.buttons ?? []) {
        if (when)
            unmet.push([
                when.message.replace(/\.$/u, ''),
                await withModuleRuntimeRole(client, () => conditionHolds(client, storage, own.entity, when, scope, company, rows.map(({ id }) => id))),
            ]);
        // Read from the policy as it is now, as the button itself is asked.
        const { rows: allowed } = await client.query('SELECT platform.docgen_target_permitted($1,$2,$3) AS allowed', [company, permissionId, targetEntityId]);
        if (allowed[0]?.allowed !== true)
            refused.add(label);
        read.push([
            lines,
            await withModuleRuntimeRole(client, () => copiedLines(client, storage, lines, scope, company, rows.map(({ id }) => id), true)),
        ]);
    }
    return rows.map((row) => {
        const mine = read.map(([lines, by]) => [lines, by.get(row.id)]);
        const copies = mine.flatMap(([lines, found]) => (found?.cells ?? []).map((cells) => copiedInto(lines).map((to, k) => [to, cells[k] ?? null])));
        const stopped = own?.buttons.find(({ stateIds }) => stateIds && !stateIds.includes(row.state ?? ''));
        const asked = unmet.find(([, holds]) => holds.get(row.id) !== true);
        return {
            ...row,
            copies,
            leftOut: refused.size
                ? `you may not press ${[...refused].map((one) => `“${one}”`).join(' and ')}, which makes it with its lines`
                : stopped
                    ? `“${stopped.label}” is not available in the stage it is in`
                    : asked
                        ? asked[0]
                        : own && !copies.length
                            ? NO_LINES
                            : undefined,
            problem: mine.find(([, found]) => found?.problem)?.[1]?.problem,
        };
    });
}
