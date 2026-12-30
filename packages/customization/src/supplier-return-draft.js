import { COMPANY_ACCESS_INDEX, loneDeliveryPath, postedDeliveryPath, } from '@north-star/canonical-model';
import { DocumentPostingBinding } from '../../canonical-model/src/document-posting-schema.js';
import { GOODS_BACK_WORDS } from './apply/lifecycle-send-back.js';
import { recordTypeEntityId, slug } from './apply/shared.js';
import { catalogDefinition } from './document-generation-draft.js';
const rows = (source, key) => {
    const value = source?.[key];
    return Array.isArray(value) ? value : [];
};
const blocksOf = (authored) => rows(authored, 'operations').flatMap((op) => {
    if (op.lifecycle === 'retired')
        return [];
    const parsed = DocumentPostingBinding.safeParse(op.documentPosting);
    return parsed.success
        ? [{ operationId: String(op.operationId), block: parsed.data }]
        : [];
});
/** Not such an arrival: the box is not shown at all. */
export const NO_COSTED_ARRIVAL = 'Goods go back out of an arrival that was received at its own cost.';
/** The arrival's receipt, or why goods cannot go back out of this type. */
export function goodsBackSource(authored, entityId) {
    const blocks = blocksOf(authored);
    const receipt = blocks.find(({ block }) => block.header.entity === entityId &&
        'effect' in block &&
        block.effect === 'receive' &&
        block.costing === 'actual');
    if (!receipt || !('lines' in receipt.block))
        return NO_COSTED_ARRIVAL;
    if (blocks.some(({ block }) => 'receiveOperation' in block &&
        block.receiveOperation === receipt.operationId))
        return 'present';
    const model = catalogDefinition(authored);
    const line = rows(authored, 'relations').find((r) => r.relationId ===
        receipt.block.lines.relation)?.sourceEntity;
    const path = line?.targetId ? postedDeliveryPath(model, line.targetId) : null;
    // BILL-FIRST-1: an arrival that counts on no order opens no order line again.
    const alone = !path && line?.targetId ? loneDeliveryPath(model, line.targetId) : null;
    if (!path && !alone)
        return 'Its lines are received against the lines of an order, and nothing says which order line opens again.';
    return { operationId: receipt.operationId, path: (path ?? alone) };
}
const of = (entity, kind, suffix) => entity.replace(':entity.', ':' + kind + '.') + '_' + suffix;
/** One document over the lines of the one before it. */
function goodsDocument(entity, label, direction, before, orderLine, arrivals) {
    const words = GOODS_BACK_WORDS[direction];
    const line = entity + '_lines';
    const link = direction === 'out' ? 'Arrival' : 'Return';
    const when = direction === 'out' ? 'Sent back at' : 'Taken in at';
    const effectiveAt = of(entity, 'field', slug(when));
    const made = {
        entity,
        line,
        linesRelation: of(line, 'relation', 'parent'),
        quantity: of(line, 'field', 'quantity'),
        unit: of(line, 'field', 'unit'),
        origin: orderLine && of(line, 'relation', 'order_line'),
        operation: of(entity, 'operation', 'action_move_goods'),
        state: of(entity, 'state', slug(words.state)),
    };
    const reference = (owner, name, target) => ({
        kind: 'addLink',
        entity: owner,
        label: name,
        target,
        required: true,
    });
    return {
        made,
        patches: [
            {
                kind: 'addRecordType',
                label,
                companyOwnership: 'entityOwned',
                companyAccessIndex: COMPANY_ACCESS_INDEX,
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addLineTable',
                entity,
                label: 'Lines',
                fields: [
                    { label: 'Description', type: 'text', required: true },
                    {
                        label: 'Quantity',
                        type: 'exactDecimal',
                        precision: 29,
                        scale: 9,
                        required: true,
                    },
                    { label: 'Unit', type: 'text', required: true },
                ],
            },
            reference(entity, link, before.entity),
            reference(line, link + ' line', before.line),
            ...(orderLine ? [reference(line, 'Order line', orderLine)] : []),
            {
                kind: 'addDateTimeField',
                schemaVersion: 'northstar.date-time-field/v1',
                target: { kind: 'tenantRecordType', recordTypeId: entity },
                fieldId: effectiveAt,
                label: when,
                required: true,
                zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
            },
            {
                kind: 'declareLifecycle',
                entity,
                initial: 'Draft',
                states: [
                    { label: 'Draft' },
                    { label: 'Ready', role: 'attention' },
                    { label: words.state, role: 'success' },
                ],
                transitions: [
                    { label: 'Mark ready', from: 'Draft', to: 'Ready' },
                    { label: 'Reopen', from: 'Ready', to: 'Draft' },
                ],
                ...(made.origin && {
                    progress: {
                        sourceLink: made.origin,
                        quantity: made.quantity,
                        unit: made.unit,
                        apply: 'Mark ready',
                        undo: 'Reopen',
                        cap: {
                            kind: direction === 'out' ? 'reduce' : 'again',
                            of: arrivals,
                        },
                    },
                }),
                sendStockBack: {
                    direction,
                    operation: before.operation,
                    document: of(entity, 'relation', slug(link)),
                    lines: made.linesRelation,
                    originalLine: of(line, 'relation', slug(link + ' line')),
                    quantity: made.quantity,
                    effectiveAt,
                },
            },
            {
                kind: 'declareDocumentGeneration',
                schemaVersion: 'v6',
                label: words.action,
                source: before.entity,
                gate: { states: [before.state] },
                target: {
                    kind: 'create',
                    entity,
                    backLink: of(entity, 'relation', slug(link)),
                    stamp: effectiveAt,
                    header: [
                        {
                            from: of(before.entity, 'field', 'name'),
                            to: of(entity, 'field', 'name'),
                        },
                    ],
                    lines: {
                        from: before.linesRelation,
                        to: made.linesRelation,
                        backLink: of(line, 'relation', slug(link + ' line')),
                        map: [
                            {
                                from: of(before.line, 'field', 'description'),
                                to: of(line, 'field', 'description'),
                            },
                            { from: before.quantity, to: made.quantity },
                            { from: before.unit, to: made.unit },
                            ...(before.origin && made.origin
                                ? [{ from: before.origin, to: made.origin }]
                                : []),
                        ],
                    },
                    repeat: 'eachPress',
                },
            },
        ],
    };
}
export function draftGoodsBack(authored, entityId, choice) {
    const base = authored;
    const source = goodsBackSource(authored, entityId);
    if (typeof source === 'string' ||
        Object.keys(choice).some((key) => !['label', 'againLabel'].includes(key)) ||
        ![choice.label, choice.againLabel].every((name) => typeof name === 'string' && !!name.trim() && name.length <= 80))
        return null;
    const { path, operationId } = source;
    const orderLine = 'orderLineEntityId' in path ? path.orderLineEntityId : undefined;
    const namespace = base.package.namespace;
    const entity = recordTypeEntityId(namespace, choice.label.trim());
    const again = recordTypeEntityId(namespace, choice.againLabel.trim());
    const receipt = blocksOf(authored).find((b) => b.operationId === operationId);
    if (entity === again || !('state' in receipt.block))
        return null;
    const out = goodsDocument(entity, choice.label.trim(), 'out', {
        entity: path.deliveryEntityId,
        line: path.deliveryLineEntityId,
        linesRelation: path.deliveryParentRelationId,
        quantity: path.deliveryQuantityFieldId,
        unit: path.deliveryUnitFieldId,
        origin: 'originRelationId' in path ? path.originRelationId : undefined,
        operation: operationId,
        state: receipt.block.state.to,
    }, orderLine, path.deliveryEntityId);
    const back = goodsDocument(again, choice.againLabel.trim(), 'in', out.made, orderLine, path.deliveryEntityId);
    return { kind: 'changeSet', patches: [...out.patches, ...back.patches] };
}
/** The return a supplier credit can name: the one that sends goods of the
 * arrivals this bill type is compared with back, and its lines. */
export function goodsReturnOf(authored, receiptLine) {
    const blocks = blocksOf(authored);
    const links = rows(authored, 'relations');
    for (const { block } of blocks) {
        if (!('receiveOperation' in block))
            continue;
        const receipt = blocks.find(({ operationId }) => operationId === block.receiveOperation)?.block;
        const line = receipt &&
            'lines' in receipt &&
            links.find((r) => r.relationId === receipt.lines.relation)
                ?.sourceEntity;
        if (line && line.targetId === receiptLine)
            return { entity: block.header.entity, lines: block.lines.entity };
    }
    return undefined;
}
/** The names a stored change was drafted from; the caller rebuilds the whole. */
export function savedGoodsBack(members) {
    const [first] = members;
    const second = members.findLast((m) => m.kind === 'addRecordType');
    const button = members.find((m) => m.kind === 'declareDocumentGeneration');
    const moves = members.filter((m) => m.kind === 'declareLifecycle' && m.sendStockBack);
    return first?.kind === 'addRecordType' &&
        second &&
        second !== first &&
        moves.length === 2 &&
        typeof button?.source === 'string'
        ? {
            target: button.source,
            choice: {
                label: String(first.label),
                againLabel: String(second.label),
            },
        }
        : undefined;
}
