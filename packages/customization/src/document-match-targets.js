const ref = (value) => String(value?.targetId);
export function documentMatchTargets(definition) {
    const extra = definition;
    const active = (entityId) => definition.entities.some((e) => e.entityId === entityId && e.lifecycle !== 'retired');
    const label = (entityId) => String(definition.entities.find((e) => e.entityId === entityId)?.label ??
        entityId);
    const fieldsOf = (entityId, kinds) => definition.fields
        .filter((f) => ref(f.entity) === entityId &&
        f.lifecycle !== 'retired' &&
        kinds.includes(String(f.fieldType?.kind)))
        .map((f) => ({ fieldId: String(f.fieldId), label: String(f.label) }));
    const numbers = ['exactDecimalFieldType', 'quantityFieldType'];
    const texts = ['textFieldType', 'enumFieldType'];
    const relations = (definition.relations ?? []).filter((r) => r.lifecycle !== 'retired');
    const parentOf = (lineType) => relations.find((r) => r.ownership === 'parentScopedChild' && ref(r.sourceEntity) === lineType);
    const matched = new Set((extra.documentMatches ?? []).map((m) => String(m.entityId)));
    const targets = [];
    for (const item of extra.openItems ?? []) {
        const entityId = String(item.entityId);
        const lines = item.lines;
        if (!lines || matched.has(entityId) || !active(entityId))
            continue;
        const lineRelation = relations.find((r) => r.relationId === lines.relationId);
        if (!lineRelation)
            continue;
        const lineType = ref(lineRelation.sourceEntity);
        const orderLinks = relations
            .filter((r) => r.ownership === 'reference' &&
            r.required === true &&
            ref(r.sourceEntity) === lineType)
            .flatMap((r) => {
            const target = ref(r.targetEntity);
            const parent = parentOf(target);
            if (!parent || !active(target))
                return [];
            return [
                {
                    relationId: String(r.relationId),
                    label: String(r.label ?? label(target)),
                    parentRelationId: String(parent.relationId),
                    lineFields: [
                        ...fieldsOf(target, numbers),
                        ...fieldsOf(target, texts),
                    ],
                    headerFields: fieldsOf(ref(parent.targetEntity), ['textFieldType']),
                },
            ];
        });
        const progressLinks = (extra.progressLinks ?? [])
            .filter((link) => link.targetLineType === lineType)
            .flatMap((link) => {
            const measure = (extra.progressMeasures ?? []).find((m) => m.id === link.measureId);
            const source = measure && String(measure.sourceLineType);
            const parent = source && parentOf(source);
            if (!source || !parent)
                return [];
            return [
                {
                    progressLinkId: String(link.id),
                    lineFields: fieldsOf(source, numbers),
                    headerFields: fieldsOf(ref(parent.targetEntity), ['textFieldType']),
                },
            ];
        });
        const deciders = (definition.permissions ?? [])
            .filter((p) => p.action === 'transition' && ref(p.resource) === entityId)
            .map((p) => ({
            permissionId: String(p.permissionId),
            label: String(p.label ?? p.permissionId),
        }));
        if (orderLinks.length === 0 || deciders.length === 0)
            continue;
        targets.push({
            entityId,
            label: label(entityId),
            lineFields: [
                ...fieldsOf(lineType, numbers),
                ...fieldsOf(lineType, texts),
            ],
            orderLinks,
            progressLinks,
            deciders,
        });
    }
    return targets.sort((left, right) => left.label.localeCompare(right.label));
}
