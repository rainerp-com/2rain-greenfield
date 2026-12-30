import { canonicalize } from '../../canonical-model/src/canonicalize.js';
import { quantityEntries, quantityOutputs, } from '../../canonical-model/src/quantity-entry.js';
import { lowerStorageTargetV1, } from './storage.js';
/** Compare the physical columns, ownership and links that a measured write actually uses. */
export function quantityStorageProblem(revision, actual) {
    const bindings = quantityEntries(revision);
    if (!bindings.length)
        return false;
    if (!actual)
        return true;
    const expected = lowerStorageTargetV1(revision);
    const signature = (target) => bindings.map((b) => {
        const u = b.unit, c = b.conversion, o = b.owner;
        const roles = [
            [
                b.entityId,
                [b.fieldId, b.enteredFieldId, b.enteredCodeId, ...quantityOutputs(b)],
                o ? [o.relationId] : [],
            ],
            [u.entityId, [u.codeId, u.labelId, u.placesId], []],
            [
                c.entityId,
                [c.numeratorId, c.denominatorId],
                [
                    c.fromRelationId,
                    c.toRelationId,
                    ...(c.ownerRelationId ? [c.ownerRelationId] : []),
                ],
            ],
            ...(o
                ? [[o.entityId, [o.baseCodeId], []]]
                : []),
        ];
        return roles.map(([id, fields, links]) => {
            const entity = target.entities.find((e) => e.entityId === id);
            if (!entity)
                return null;
            return {
                table: entity.physicalTableName,
                scope: entity.legalEntity ?? null,
                identity: entity.recordIdentity,
                archive: entity.archive,
                revision: entity.optimisticRevision,
                columns: fields.map((f) => {
                    const col = entity.columns.find((x) => x.canonicalFieldId === f);
                    return col
                        ? [
                            col.physicalName,
                            col.postgresqlType,
                            col.fieldContract,
                            col.defaultSemantics,
                        ]
                        : null;
                }),
                folded: entity.foldedColumns.filter((f) => fields.includes(f.canonicalFieldId)),
                links: links.map((link) => target.relations.find((r) => r.relationId === link) ?? null),
            };
        });
    });
    return canonicalize(signature(actual)) !== canonicalize(signature(expected));
}
