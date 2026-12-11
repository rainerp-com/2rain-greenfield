import type { VersionedNormalizedApplicationPackage } from './schemas.js';
import type { DocumentMatchDeclaration } from './document-match-schema.js';

/**
 * P2P-1: the `documentMatches` declaration (docs/design-notes/PROCURE-TO-PAY.md
 * §3.2 and its design read, amendments 2, 6 and 7). A document type that
 * carries an issuing role with lines (today: an open item) declares how each
 * line is matched: the order line it names (a required, company-scoped
 * reference) with its unit price, discount, quantity and the order's
 * currency; for goods, the delivery line it consumes through a declared
 * progress link, with the delivery's frozen unit cost and currency; the
 * price basis; the classes matched to the order only; the owner tolerance
 * setting; and the transition permission that approves a hold.
 *
 * The binder refuses by name anything the engine (match-variance.ts) could
 * not evaluate exactly: a target that is not an issuing role with lines, a
 * second rule for one type or one rule ID twice, a quantity, price or
 * discount that is not a stored exact decimal of its line type, a role field
 * used twice, an order reference or parent that is not required and
 * company-scoped, a currency that is not a required text field of the order
 * or delivery header, a progress link that does not consume from the target
 * line with the same quantity, a delivery-cost basis without a delivery cost,
 * half a unit pair, two-way classes without a class field (or not among its
 * options), and a decider that is not a transition permission on the type.
 *
 * It names no first-party entity and binds nothing into a release: the
 * declaration is checked at compile and read by the preview and the issue
 * path (P2P-3) through `documentMatchDeclarationsOf`. Omission emits nothing,
 * so a release without the key keeps the bytes the preceding compiler made.
 */
export {
  DOCUMENT_MATCH_PRICE_BASES,
  documentMatchSchemas,
  type DocumentMatchDeclaration,
  type DocumentMatchPriceBasis,
} from './document-match-schema.js';

type PackageV6 = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
type Field = PackageV6['fields'][number];
type Relation = PackageV6['relations'][number];

export type DocumentMatchesBinding =
  | {
      readonly status: 'bound';
      /** The match rule by matched document type. */
      readonly matches: ReadonlyMap<string, DocumentMatchDeclaration>;
    }
  | {
      readonly status: 'refused';
      readonly path: string;
      readonly subjectId: string;
      readonly message: string;
    };

export function documentMatchDeclarationsOf(
  revision: VersionedNormalizedApplicationPackage,
): readonly DocumentMatchDeclaration[] {
  if (revision.languageVersion !== 'v6') return [];
  return (
    (
      revision as PackageV6 & {
        documentMatches?: readonly DocumentMatchDeclaration[];
      }
    ).documentMatches ?? []
  );
}

/** True when the revision declares a match rule. */
export function declaresDocumentMatches(
  revision: VersionedNormalizedApplicationPackage,
): boolean {
  return documentMatchDeclarationsOf(revision).length > 0;
}

export function bindDocumentMatches(
  revision: VersionedNormalizedApplicationPackage,
): DocumentMatchesBinding {
  const declarations = documentMatchDeclarationsOf(revision);
  const matches = new Map<string, DocumentMatchDeclaration>();
  if (declarations.length === 0) return { status: 'bound', matches };
  const v6 = revision as PackageV6;
  const path = '$.documentMatches';
  const refuse = (
    subjectId: string,
    message: string,
  ): DocumentMatchesBinding => ({
    status: 'refused',
    path,
    subjectId,
    message,
  });
  const fields = new Map<string, Field>(v6.fields.map((f) => [f.fieldId, f]));
  const computed = new Set([
    ...(v6.rollups ?? []).map((r) => r.fieldId),
    ...(v6.derivedDecimals ?? []).map((d) => d.fieldId),
    ...(v6.derivedTotals ?? []).map((d) => d.fieldId),
  ]);
  const fieldOf = (entityId: string, fieldId: string | undefined) => {
    const field = fieldId === undefined ? undefined : fields.get(fieldId);
    return field &&
      field.entity.targetId === entityId &&
      field.lifecycle === 'active'
      ? field
      : undefined;
  };
  /** A stored exact decimal (a price, a discount, a quantity). */
  const stored = (entityId: string, fieldId: string | undefined) => {
    const field = fieldOf(entityId, fieldId);
    return (
      field !== undefined &&
      !computed.has(field.fieldId) &&
      (field.fieldType.kind === 'exactDecimalFieldType' ||
        field.fieldType.kind === 'quantityFieldType') &&
      field.fieldType.precision - field.fieldType.scale <= 24 &&
      field.fieldType.scale <= 18
    );
  };
  const textual = (entityId: string, fieldId: string | undefined) =>
    ['textFieldType', 'enumFieldType'].includes(
      fieldOf(entityId, fieldId)?.fieldType.kind ?? '',
    );
  const companyOwned = (entityId: string) =>
    v6.entities.some(
      (e) =>
        e.entityId === entityId &&
        e.lifecycle === 'active' &&
        e.companyOwnership === 'entityOwned',
    );
  const relationOf = (
    relationId: string,
    source: string,
    ownership: 'reference' | 'parentScopedChild',
  ): Relation | undefined =>
    v6.relations.find(
      (r) =>
        r.relationId === relationId &&
        r.lifecycle === 'active' &&
        r.required &&
        r.sourceEntity.targetId === source &&
        r.ownership === ownership &&
        companyOwned(source) &&
        companyOwned(r.targetEntity.targetId),
    );
  const currency = (entityId: string, fieldId: string) => {
    const field = fieldOf(entityId, fieldId);
    return (
      field?.fieldType.kind === 'textFieldType' && field.presence === 'required'
    );
  };
  const ids = new Set<string>();
  for (const declaration of declarations) {
    const subject = declaration.matchId;
    if (ids.has(declaration.matchId))
      return refuse(subject, 'Declare a match rule ID once.');
    ids.add(declaration.matchId);
    if (matches.has(declaration.entityId))
      return refuse(
        declaration.entityId,
        'Declare one match rule on a document type.',
      );
    const item = (v6.openItems ?? []).find(
      (candidate) => candidate.entityId === declaration.entityId,
    );
    const lineRelation =
      item?.lines === undefined
        ? undefined
        : v6.relations.find(
            (r) =>
              r.relationId === item.lines?.relationId &&
              r.lifecycle === 'active' &&
              r.ownership === 'parentScopedChild' &&
              r.targetEntity.targetId === declaration.entityId,
          );
    if (!item || !item.lines || !lineRelation || !companyOwned(item.entityId))
      return refuse(
        declaration.entityId,
        'A match rule is declared on a company-owned document type that carries an issuing role with lines.',
      );
    const lineType = lineRelation.sourceEntity.targetId;
    const line = declaration.line;
    if (
      !stored(lineType, line.quantityFieldId) ||
      !stored(lineType, line.unitPriceFieldId) ||
      (line.discountFieldId !== undefined &&
        !stored(lineType, line.discountFieldId))
    )
      return refuse(
        line.unitPriceFieldId,
        "A matched line's quantity, unit price and discount are stored exact decimals of its line type.",
      );
    const lineRoles = [
      line.quantityFieldId,
      line.unitPriceFieldId,
      line.discountFieldId,
      line.classFieldId,
      line.unitFieldId,
      item.lines.amountFieldId,
    ].filter((id): id is string => id !== undefined);
    if (new Set(lineRoles).size !== lineRoles.length)
      return refuse(
        line.unitPriceFieldId,
        "Each of a matched line's roles is its own field, apart from the line amount.",
      );
    const order = declaration.order;
    const orderLine = relationOf(order.relationId, lineType, 'reference');
    if (!orderLine)
      return refuse(
        order.relationId,
        'A matched line names its order line through a required, company-scoped link.',
      );
    const orderLineType = orderLine.targetEntity.targetId;
    const orderParent = relationOf(
      order.parentRelationId,
      orderLineType,
      'parentScopedChild',
    );
    if (!orderParent || orderParent.targetEntity.targetId === orderLineType)
      return refuse(
        order.parentRelationId,
        "The order line's parent is a required, company-scoped header relation.",
      );
    if (
      !stored(orderLineType, order.unitPriceFieldId) ||
      !stored(orderLineType, order.quantityFieldId) ||
      (order.discountFieldId !== undefined &&
        !stored(orderLineType, order.discountFieldId))
    )
      return refuse(
        order.unitPriceFieldId,
        "The order line's unit price, quantity and discount are stored exact decimals of the order line type.",
      );
    const orderRoles = [
      order.unitPriceFieldId,
      order.quantityFieldId,
      order.discountFieldId,
      order.unitFieldId,
    ].filter((id): id is string => id !== undefined);
    if (new Set(orderRoles).size !== orderRoles.length)
      return refuse(
        order.unitPriceFieldId,
        "Each of the order line's roles is its own field.",
      );
    if (!currency(orderParent.targetEntity.targetId, order.currencyFieldId))
      return refuse(
        order.currencyFieldId,
        "The order's currency is a required text field of the order header.",
      );
    if (
      (line.unitFieldId === undefined) !== (order.unitFieldId === undefined) ||
      (line.unitFieldId !== undefined &&
        (!textual(lineType, line.unitFieldId) ||
          !textual(orderLineType, order.unitFieldId)))
    )
      return refuse(
        line.unitFieldId ?? order.unitFieldId ?? subject,
        'A matched line and its order line declare their unit together, each a stored unit identity.',
      );
    const delivery = declaration.delivery;
    if (delivery !== undefined) {
      const link = (v6.progressLinks ?? []).find(
        (candidate) => candidate.id === delivery.progressLinkId,
      );
      const measure =
        link &&
        (v6.progressMeasures ?? []).find((m) => m.id === link.measureId);
      if (
        !link ||
        !measure ||
        link.targetLineType !== lineType ||
        link.targetHeaderType !== declaration.entityId ||
        link.lineParentRelation !== item.lines.relationId
      )
        return refuse(
          delivery.progressLinkId,
          'The delivery is a declared progress link that the matched lines consume.',
        );
      if (link.quantityField !== line.quantityFieldId)
        return refuse(
          delivery.progressLinkId,
          'A matched line consumes its delivery with the quantity it charges for.',
        );
      if (link.sourceRelation === order.relationId)
        return refuse(
          delivery.progressLinkId,
          'The delivery and the order are two different lines.',
        );
      const deliveryParent = relationOf(
        measure.sourceParentRelation,
        measure.sourceLineType,
        'parentScopedChild',
      );
      if (
        !deliveryParent ||
        !currency(
          deliveryParent.targetEntity.targetId,
          delivery.currencyFieldId,
        )
      )
        return refuse(
          delivery.currencyFieldId,
          "The delivery's currency is a required text field of the delivery header.",
        );
      if (
        delivery.unitCostFieldId !== undefined &&
        !stored(measure.sourceLineType, delivery.unitCostFieldId)
      )
        return refuse(
          delivery.unitCostFieldId,
          "The delivery's unit cost is a stored exact decimal of the delivery line type.",
        );
    }
    if (
      declaration.priceBasis === 'deliveryCostElseOrder' &&
      delivery?.unitCostFieldId === undefined
    )
      return refuse(
        subject,
        'A delivery-cost price basis declares the delivery and its unit cost.',
      );
    const classes = declaration.twoWayClasses;
    if (classes !== undefined) {
      const field = fieldOf(lineType, line.classFieldId);
      const options =
        field?.fieldType.kind === 'enumFieldType'
          ? new Set<string>(
              field.fieldType.options.map((o) => String(o.optionId)),
            )
          : undefined;
      if (
        !field ||
        (field.fieldType.kind !== 'textFieldType' && options === undefined) ||
        new Set(classes).size !== classes.length ||
        (options !== undefined && classes.some((c) => !options.has(c)))
      )
        return refuse(
          line.classFieldId ?? subject,
          "Two-way classes are distinct values of the line's class field.",
        );
      if (delivery === undefined)
        return refuse(
          subject,
          'Two-way classes only differ from goods lines when the rule declares a delivery.',
        );
    } else if (line.classFieldId !== undefined)
      return refuse(
        line.classFieldId,
        'A line class is declared with the classes it matches to the order only.',
      );
    const permission = v6.permissions.find(
      (candidate) => candidate.permissionId === declaration.deciderPermissionId,
    );
    if (
      !permission ||
      permission.action !== 'transition' ||
      permission.resource.targetId !== declaration.entityId
    )
      return refuse(
        declaration.deciderPermissionId,
        "A hold's decider is a transition permission on the matched document type.",
      );
    matches.set(declaration.entityId, declaration);
  }
  return { status: 'bound', matches };
}
