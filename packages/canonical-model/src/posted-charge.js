import { bindDocumentMatches, documentMatchDeclarationsOf, documentMatchSchemas, } from './document-match.js';
import { bindOpenItems } from './open-item.js';
import { postedDeliveryPath } from './posted-delivery.js';
import { ProgressLink, ProgressMeasure } from './progress-schema.js';
import { CanonicalIdSchema, } from './schemas.js';
const rules = documentMatchSchemas(CanonicalIdSchema).documentMatches;
/**
 * Describe how an issuing role would consume a posted delivery. Issue and
 * void belong to the open-item core. The inverse is a void, never a return
 * to draft. This preview does not add ordinary state transitions, publish a
 * progress declaration or let a charge bypass the issue transaction.
 */
export function previewPostedCharge(revision, proposed, deliveryRelationId, measureId, orderAccountRelationId) {
    if (revision.languageVersion !== 'v6')
        return null;
    const declarations = rules.safeParse([
        ...documentMatchDeclarationsOf(revision),
        proposed,
    ]);
    if (!declarations.success)
        return null;
    const rule = declarations.data?.at(-1);
    if (!rule?.delivery ||
        rule.twoWayClasses ||
        !rule.line.unitFieldId ||
        rule.priceBasis !== 'deliveryCostElseOrder')
        return null;
    const item = revision.openItems?.find((entry) => entry.entityId === rule.entityId);
    if (!item?.lines || !item.void || bindOpenItems(revision).status !== 'bound')
        return null;
    const parent = revision.relations.find((r) => r.relationId === item.lines?.relationId);
    const line = parent?.sourceEntity.targetId;
    const relation = (id) => revision.relations.find((r) => r.relationId === id &&
        r.lifecycle === 'active' &&
        r.required &&
        r.ownership === 'reference' &&
        r.cardinality === 'manyToOne' &&
        r.sourceEntity.targetId === line);
    const delivery = relation(deliveryRelationId);
    if (!line || !delivery)
        return null;
    const source = postedDeliveryPath(revision, delivery.targetEntity.targetId);
    if (!source ||
        relation(rule.order.relationId)?.targetEntity.targetId !==
            source.orderLineEntityId ||
        rule.order.parentRelationId !== source.orderParentRelationId ||
        rule.order.quantityFieldId !== source.orderQuantityFieldId ||
        rule.order.unitFieldId !== source.orderUnitFieldId ||
        rule.delivery.unitCostFieldId !== source.deliveryUnitCostFieldId ||
        rule.delivery.currencyFieldId !== source.deliveryCurrencyFieldId)
        return null;
    // A proposed match must use the posted bill's own stock columns. The
    // stored preview then reads the product from that exact link on every line.
    const posting = revision.openItemPostings?.find((entry) => entry.openItemEntityId === item.entityId);
    const stock = posting?.counterRole.stockLines;
    const selected = posting?.receiptComparison;
    if (selected &&
        ('arrivalAccountRelationId' in selected ||
            orderAccountRelationId !== selected.orderAccountRelationId ||
            rule.order.unitPriceFieldId !== selected.orderUnitPriceFieldId))
        return null;
    let account;
    if (stock) {
        const product = relation(stock.itemFieldId);
        const received = revision.relations.find((r) => r.relationId === source.deliveryItemRelationId);
        if (item.direction !== 'payable' ||
            item.side !== 'debit' ||
            stock.receiptLink !== deliveryRelationId ||
            stock.quantityFieldId !== rule.line.quantityFieldId ||
            !product ||
            product.targetEntity.targetId !== received?.targetEntity.targetId)
            return null;
        // A price comparison describes the selected order reference. The
        // payable already declares its counterparty. Never infer the other
        // side from a label or from the first reference to the same type.
        const party = revision.relations.find((r) => r.relationId === item.counterpartyRelationId);
        const orderParty = revision.relations.find((r) => r.relationId === orderAccountRelationId);
        if (!party ||
            party.ownership !== 'reference' ||
            party.targetEntity.targetId ===
                revision.package.namespace + ':entity.location' ||
            !orderParty ||
            orderParty.sourceEntity.targetId !== source.orderEntityId ||
            orderParty.lifecycle !== 'active' ||
            !orderParty.required ||
            orderParty.ownership !== 'reference' ||
            orderParty.cardinality !== 'manyToOne' ||
            orderParty.targetEntity.targetId !== party.targetEntity.targetId)
            return null;
        account = { charge: party.relationId, order: orderParty.relationId };
    }
    else if (orderAccountRelationId !== undefined)
        return null;
    // A second independent ceiling on a delivery would admit double charging.
    const measures = revision.progressMeasures ?? [];
    const links = revision.progressLinks ?? [];
    const linkId = rule.delivery.progressLinkId;
    // Progress measures and links share a single identity namespace.
    if (measureId === linkId ||
        measures.length >= 128 ||
        links.length >= 128 ||
        measures.some((m) => m.id === measureId ||
            m.id === linkId ||
            m.sourceLineType === source.deliveryLineEntityId) ||
        links.some((l) => l.id === linkId ||
            l.id === measureId ||
            l.targetHeaderType === item.entityId))
        return null;
    const measure = ProgressMeasure.safeParse({
        id: measureId,
        sourceLineType: source.deliveryLineEntityId,
        sourceParentRelation: source.deliveryParentRelationId,
        unitField: source.deliveryUnitFieldId,
        cap: { kind: 'storedField', fieldId: source.deliveryQuantityFieldId },
    });
    const link = ProgressLink.safeParse({
        id: linkId,
        measureId,
        sourceRelation: deliveryRelationId,
        targetHeaderType: item.entityId,
        targetLineType: line,
        lineParentRelation: item.lines.relationId,
        quantityField: rule.line.quantityFieldId,
        unitField: rule.line.unitFieldId,
        applyTransition: item.issue.transitionId,
        undoTransition: item.void.transitionId,
    });
    if (!measure.success || !link.success)
        return null;
    // Validate the proposed field roles in isolation. The published revision
    // is untouched and still passes through the ordinary progress gate.
    const matches = bindDocumentMatches({
        ...revision,
        progressLinks: [...links, link.data],
        progressMeasures: [...measures, measure.data],
        documentMatches: declarations.data,
    });
    if (matches.status !== 'bound')
        return null;
    return {
        ...(stock && { productRelationId: stock.itemFieldId }),
        ...(account && { account }),
        issueOperationId: item.issue.operationId,
        voidOperationId: item.void.operationId,
        amountFieldId: item.lines.amountFieldId,
        currencyFieldId: item.currencyFieldId,
        source,
        rule,
        link: link.data,
        measure: measure.data,
    };
}
