import { positiveFactor } from './exact-unit-quantity.js';
import { quoteFulfillmentIdentifier as q } from './fulfillment.js';
import { moduleRead } from './stock-numbers-read.js';
/** A code means one unit however it is typed: the Unit list holds it once. */
export const unitCode = (code) => (code ?? '').trim().toLowerCase();
export async function unitFactors(pool, queries, view, target, company, itemType, itemIds) {
    const { operations } = view.projections.operation.payload;
    // Every line that is entered in any unit names the same two lists.
    const entry = (operations ?? [])
        .flatMap((o) => o.inputContract?.quantityEntries ?? [])
        .find((e) => e.owner?.entityId === itemType);
    const ownerRelation = entry?.conversion.ownerRelationId;
    if (!entry ||
        !ownerRelation ||
        !itemIds.length ||
        (await queries.previewEligibility(view, entry.unit.queryId, null)) !==
            'eligible' ||
        (await queries.previewEligibility(view, entry.conversion.queryId, company)) !== 'eligible')
        return () => null;
    const entity = (id) => {
        const found = target.entities.find((e) => e.entityId === id);
        if (!found)
            throw new Error(`unit storage is missing ${id}`);
        return found;
    };
    const units = entity(entry.unit.entityId);
    const rules = entity(entry.conversion.entityId);
    const column = (on, id) => {
        const found = on.columns.find((c) => c.canonicalFieldId === id);
        if (!found)
            throw new Error(`unit storage is missing ${id}`);
        return q(found.physicalName);
    };
    const link = (id) => {
        const found = target.relations.find((r) => r.relationId === id);
        if (!found)
            throw new Error(`unit storage is missing ${id}`);
        return `r.${q(found.relationColumn.physicalName)}`;
    };
    const unit = (alias, relation) => `JOIN north_star_module.${q(units.physicalTableName)} ${alias}
       ON ${alias}.tenant_id = r.tenant_id AND ${alias}.environment_id = r.environment_id
      AND ${alias}.${q(units.recordIdentity.column)} = ${link(relation)}
      AND ${alias}.${q(units.archive.archivedAtColumn)} IS NULL`;
    const code = column(units, entry.unit.codeId);
    const { rows } = await moduleRead(pool, view, (client) => client.query(`SELECT ${link(ownerRelation)}::text AS item, f.${code} AS entered, t.${code} AS own,
              trim_scale(r.${column(rules, entry.conversion.numeratorId)})::text AS n,
              trim_scale(r.${column(rules, entry.conversion.denominatorId)})::text AS d
         FROM north_star_module.${q(rules.physicalTableName)} r
         ${unit('f', entry.conversion.fromRelationId)}
         ${unit('t', entry.conversion.toRelationId)}
        WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
          AND r.environment_id = north_star_internal.trusted_environment_id()
          AND r.${q(rules.legalEntity.column)} = $1::uuid
          AND r.${q(rules.archive.archivedAtColumn)} IS NULL
          AND (${link(ownerRelation)} IS NULL OR ${link(ownerRelation)} = ANY($2::uuid[]))`, [company, itemIds]));
    return (itemId, entered, own) => {
        const [from, to] = [unitCode(entered), unitCode(own)];
        for (const item of [itemId, null])
            for (const reverse of [false, true]) {
                const said = rows.filter((r) => r.item === item &&
                    unitCode(r.entered) === (reverse ? to : from) &&
                    unitCode(r.own) === (reverse ? from : to));
                if (!said.length)
                    continue;
                const { n, d } = said[0];
                if (said.length > 1 || !positiveFactor(n) || !positiveFactor(d))
                    return null;
                return reverse ? { times: d, per: n } : { times: n, per: d };
            }
        return null;
    };
}
