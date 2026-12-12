/**
 * P2P-1: what the drafter may name in a `declareDocumentMatch` member (rule
 * 10: the model never names an ID it was not offered). One target per
 * document type that carries an issuing role with lines and no match rule
 * yet: its line fields, the required links from its lines to another line
 * type (a candidate order line) with that type's fields, parent and header
 * text fields, the progress links its lines consume (a candidate delivery)
 * with the delivery line's fields and header text fields, and the transition
 * permissions on the type (who may approve a hold).
 */
type Json = Record<string, unknown>;

export interface MatchTargetField {
  readonly fieldId: string;
  readonly label: string;
}

export interface DocumentMatchTarget {
  readonly entityId: string;
  readonly label: string;
  readonly lineFields: readonly MatchTargetField[];
  readonly orderLinks: readonly {
    readonly relationId: string;
    readonly label: string;
    readonly parentRelationId: string;
    readonly lineFields: readonly MatchTargetField[];
    readonly headerFields: readonly MatchTargetField[];
  }[];
  readonly progressLinks: readonly {
    readonly progressLinkId: string;
    readonly lineFields: readonly MatchTargetField[];
    readonly headerFields: readonly MatchTargetField[];
  }[];
  readonly deciders: readonly { permissionId: string; label: string }[];
}

const ref = (value: unknown) => String((value as Json | undefined)?.targetId);

export function documentMatchTargets(definition: {
  readonly entities: readonly Json[];
  readonly fields: readonly Json[];
  readonly relations?: readonly Json[] | undefined;
  readonly permissions?: readonly Json[] | undefined;
}): DocumentMatchTarget[] {
  const extra = definition as unknown as {
    openItems?: readonly Json[];
    documentMatches?: readonly Json[];
    progressLinks?: readonly Json[];
    progressMeasures?: readonly Json[];
  };
  const active = (entityId: string) =>
    definition.entities.some(
      (e) => e.entityId === entityId && e.lifecycle !== 'retired',
    );
  const label = (entityId: string) =>
    String(
      definition.entities.find((e) => e.entityId === entityId)?.label ??
        entityId,
    );
  const fieldsOf = (entityId: string, kinds: readonly string[]) =>
    definition.fields
      .filter(
        (f) =>
          ref(f.entity) === entityId &&
          f.lifecycle !== 'retired' &&
          kinds.includes(String((f.fieldType as Json | undefined)?.kind)),
      )
      .map((f) => ({ fieldId: String(f.fieldId), label: String(f.label) }));
  const numbers = ['exactDecimalFieldType', 'quantityFieldType'];
  const texts = ['textFieldType', 'enumFieldType'];
  const relations = (definition.relations ?? []).filter(
    (r) => r.lifecycle !== 'retired',
  );
  const parentOf = (lineType: string) =>
    relations.find(
      (r) =>
        r.ownership === 'parentScopedChild' && ref(r.sourceEntity) === lineType,
    );
  const matched = new Set(
    (extra.documentMatches ?? []).map((m) => String(m.entityId)),
  );
  const targets: DocumentMatchTarget[] = [];
  for (const item of extra.openItems ?? []) {
    const entityId = String(item.entityId);
    const lines = item.lines as Json | undefined;
    if (!lines || matched.has(entityId) || !active(entityId)) continue;
    const lineRelation = relations.find(
      (r) => r.relationId === lines.relationId,
    );
    if (!lineRelation) continue;
    const lineType = ref(lineRelation.sourceEntity);
    const orderLinks = relations
      .filter(
        (r) =>
          r.ownership === 'reference' &&
          r.required === true &&
          ref(r.sourceEntity) === lineType,
      )
      .flatMap((r) => {
        const target = ref(r.targetEntity);
        const parent = parentOf(target);
        if (!parent || !active(target)) return [];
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
        const measure = (extra.progressMeasures ?? []).find(
          (m) => m.id === link.measureId,
        );
        const source = measure && String(measure.sourceLineType);
        const parent = source && parentOf(source);
        if (!source || !parent) return [];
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
    if (orderLinks.length === 0 || deciders.length === 0) continue;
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
