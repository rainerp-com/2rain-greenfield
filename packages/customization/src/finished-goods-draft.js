import { COMPANY_ACCESS_INDEX } from '@north-star/canonical-model';
import { FINISH_WORDS } from './apply/lifecycle-receive.js';
import { FINISH_UNDO_WORDS } from './apply/lifecycle-send-back.js';
import { recordTypeEntityId, slug } from './apply/shared.js';
const rows = (source, key) => {
    const value = source?.[key];
    return Array.isArray(value) ? value : [];
};
const active = (row) => !!row && row.lifecycle !== 'retired';
const targetOf = (value) => String(value?.targetId ?? '');
const of = (entity, kind, suffix) => entity.replace(':entity.', ':' + kind + '.') + '_' + suffix;
const link = (owner, label, target) => ({
    kind: 'addLink',
    entity: owner,
    label,
    target,
    required: true,
});
const at = (entity, label) => ({
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: entity },
    fieldId: of(entity, 'field', slug(label)),
    label,
    required: true,
    zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});
const NUMBER = { type: 'exactDecimal', precision: 29, scale: 9 };
const document = (entity, label, own, extra) => [
    {
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        companyAccessIndex: COMPANY_ACCESS_INDEX,
        fields: [{ label: 'Name', type: 'text', required: true }, ...own],
    },
    {
        kind: 'addLineTable',
        entity,
        label: 'Lines',
        fields: [
            { label: 'Quantity', ...NUMBER, required: true },
            { label: 'Unit', type: 'text', required: true },
            ...extra,
        ],
    },
];
const lifecycle = (entity, state, stock) => ({
    kind: 'declareLifecycle',
    entity,
    initial: 'Draft',
    states: [
        { label: 'Draft' },
        { label: 'Ready', role: 'attention' },
        { label: state, role: 'success' },
    ],
    transitions: [
        { label: 'Mark ready', from: 'Draft', to: 'Ready' },
        { label: 'Reopen', from: 'Ready', to: 'Draft' },
    ],
    ...stock,
});
/** The label of the link from finished goods to the record that made them. */
export const MADE_ON = 'Made on';
export const FINISH_BUTTON = 'Finish';
/** Empty means: for all that are still to finish. */
export const USED_FOR = 'Cost so far was for how many';
export const FINISH_LINES = {
    item: 'Item',
    place: 'Stock location',
    serial: 'Lot or serial number',
};
export function finishedGoodsIds(namespace, choice) {
    const entity = recordTypeEntityId(namespace, choice.label.trim());
    const undo = recordTypeEntityId(namespace, choice.undoLabel.trim());
    const line = entity + '_lines';
    const undoLine = undo + '_lines';
    return {
        entity,
        line,
        undo,
        undoLine,
        finish: of(entity, 'operation', 'action_receive_stock'),
        undoFinish: of(undo, 'operation', 'action_move_goods'),
    };
}
export function finishedGoodsMembers(namespace, record, choice) {
    const { entity, line, undo, undoLine, finish } = finishedGoodsIds(namespace, choice);
    const finished = at(entity, 'Finished at');
    const undone = at(undo, 'Taken out at');
    const copy = (name) => ({
        from: of(line, 'field', name),
        to: of(undoLine, 'field', name),
    });
    return [
        ...document(entity, choice.label.trim(), [{ label: USED_FOR, type: 'decimal', scale: 4 }], [{ label: FINISH_LINES.serial, type: 'text' }]),
        link(entity, MADE_ON, record),
        link(line, FINISH_LINES.item, namespace + ':entity.item'),
        link(line, FINISH_LINES.place, namespace + ':entity.location'),
        finished,
        lifecycle(entity, FINISH_WORDS.state, {
            receiveStock: {
                lines: of(line, 'relation', 'parent'),
                effectiveAt: finished.fieldId,
                quantity: of(line, 'field', 'quantity'),
                unit: of(line, 'field', 'unit'),
                item: of(line, 'relation', slug(FINISH_LINES.item)),
                location: of(line, 'relation', slug(FINISH_LINES.place)),
                costObject: of(entity, 'relation', slug(MADE_ON)),
                trackingNumber: of(line, 'field', slug(FINISH_LINES.serial)),
                gathers: {
                    item: choice.item,
                    quantity: choice.quantity,
                    usedFor: of(entity, 'field', slug(USED_FOR)),
                    addCost: choice.addCost,
                },
            },
        }),
        {
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: choice.button ?? FINISH_BUTTON,
            source: record,
            target: {
                kind: 'create',
                entity,
                backLink: of(entity, 'relation', slug(MADE_ON)),
                stamp: finished.fieldId,
                header: choice.name
                    ? [{ from: choice.name, to: of(entity, 'field', 'name') }]
                    : [],
                ...(choice.place && {
                    ownLine: {
                        to: of(line, 'relation', 'parent'),
                        map: [
                            {
                                from: choice.item,
                                to: of(line, 'relation', slug(FINISH_LINES.item)),
                            },
                            {
                                from: choice.place,
                                to: of(line, 'relation', slug(FINISH_LINES.place)),
                            },
                            { from: choice.quantity, to: of(line, 'field', 'quantity') },
                        ],
                        unit: { into: of(line, 'field', 'unit'), item: choice.item },
                    },
                }),
                repeat: 'eachPress',
            },
        },
        ...document(undo, choice.undoLabel.trim(), [], []),
        link(undo, 'Finish', entity),
        link(undoLine, 'Finished line', line),
        undone,
        lifecycle(undo, FINISH_UNDO_WORDS.state, {
            sendStockBack: {
                direction: 'out',
                operation: finish,
                document: of(undo, 'relation', 'finish'),
                lines: of(undoLine, 'relation', 'parent'),
                originalLine: of(undoLine, 'relation', 'finished_line'),
                quantity: of(undoLine, 'field', 'quantity'),
                effectiveAt: undone.fieldId,
            },
        }),
        {
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: FINISH_UNDO_WORDS.action,
            source: entity,
            gate: { states: [of(entity, 'state', slug(FINISH_WORDS.state))] },
            target: {
                kind: 'create',
                entity: undo,
                backLink: of(undo, 'relation', 'finish'),
                stamp: undone.fieldId,
                header: [
                    { from: of(entity, 'field', 'name'), to: of(undo, 'field', 'name') },
                ],
                lines: {
                    from: of(line, 'relation', 'parent'),
                    to: of(undoLine, 'relation', 'parent'),
                    backLink: of(undoLine, 'relation', 'finished_line'),
                    map: [copy('quantity'), copy('unit')],
                },
                repeat: 'eachPress',
            },
        },
    ];
}
/** The link and the number the change adds when the record has none. */
export const MAKES = { item: 'Makes', quantity: 'How many' };
/** Not a record type whose parts are taken at cost: the box is not shown. */
export const NOTHING_MADE = 'Finished goods take their cost from parts taken from stock at cost.';
/** What a finish on this record type is built from, or why it cannot be. */
export function finishedGoodsSource(authored, entityId) {
    const operations = rows(authored, 'operations').filter(active);
    const relations = rows(authored, 'relations').filter(active);
    const own = relations.filter((r) => targetOf(r.sourceEntity) === entityId &&
        r.ownership === 'reference' &&
        r.cardinality === 'manyToOne');
    const namespace = entityId.split(':')[0];
    if (operations.some((op) => {
        const block = op.documentPosting;
        const link = block?.roles?.costObject;
        return (block?.gathers !== undefined &&
            targetOf(relations.find((r) => r.relationId === link)?.targetEntity) ===
                entityId);
    }))
        return 'present';
    const takes = operations.flatMap((op) => {
        const host = op.lineStock?.host;
        if (host?.entity !== entityId)
            return [];
        const slip = op.lineStock.slip;
        const issue = operations.find((o) => o.operationId === slip.issueOperation);
        return [{ host, block: issue?.documentPosting }];
    });
    if (!takes.some(({ block }) => block?.costing === 'movingAverage'))
        return NOTHING_MADE;
    const addCost = operations
        .filter((op) => op.stockCost?.act === 'add')
        .map((op) => String(op.operationId))
        .sort()[0];
    if (!addCost)
        return 'Let the costs of a supplier bill be added to stock first: a person who finishes goods needs that right too.';
    const location = `${namespace}:entity.location`;
    const placed = takes
        .map(({ host }) => host.location)
        .find((at) => at.on === 'header')?.relation;
    const place = own.find((r) => r.required === true &&
        targetOf(r.targetEntity) === location &&
        (placed === undefined || r.relationId === placed))?.relationId;
    const labels = new Set(rows(authored, 'stateMachines')
        .filter((m) => active(m) && targetOf(m.entity) === entityId)
        .flatMap((m) => rows(m, 'transitions'))
        .map((t) => String(t.label)));
    const fields = rows(authored, 'fields').filter((f) => active(f) && targetOf(f.entity) === entityId);
    const derived = new Set(rows(authored, 'derivedValues').map((d) => String(d.fieldId)));
    const name = fields.find((f) => f.fieldId === of(entityId, 'field', 'name'))?.fieldId;
    const items = own.filter((r) => targetOf(r.targetEntity) === `${namespace}:entity.item`);
    const numbers = fields.filter((f) => f.fieldType.kind === 'exactDecimalFieldType' &&
        !derived.has(String(f.fieldId)));
    return {
        namespace,
        addCost,
        ...(place !== undefined && { place: String(place) }),
        ...(name !== undefined && { name: String(name) }),
        button: labels.has(FINISH_BUTTON) ? 'Finish goods' : FINISH_BUTTON,
        choices: items.flatMap((item) => numbers.map((quantity) => ({
            item: String(item.relationId),
            quantity: String(quantity.fieldId),
            quantityLabel: String(quantity.label),
        }))),
    };
}
/** The whole change from the box, or null when it is not a listed choice. */
export function draftFinishedGoods(authored, entityId, box, 
/** What lets the cost of taken parts stand on the record, when it does not
 * yet: finished goods take their cost from there. */
recordsCost) {
    const source = finishedGoodsSource(authored, entityId);
    const { makes } = box;
    const named = (name) => typeof name === 'string' && !!name.trim() && name.length <= 80;
    if (typeof source === 'string' ||
        Object.keys(box).some((key) => !['label', 'undoLabel', 'makes'].includes(key)) ||
        !named(box.label) ||
        !named(box.undoLabel) ||
        slug(box.label) === slug(box.undoLabel) ||
        (makes !== undefined &&
            !source.choices.some((c) => c.item === makes.item && c.quantity === makes.quantity)))
        return null;
    const { namespace, choices: _choices, ...rest } = source;
    void _choices;
    const made = makes ?? {
        item: of(entityId, 'relation', slug(MAKES.item)),
        quantity: of(entityId, 'field', slug(MAKES.quantity)),
    };
    return {
        kind: 'changeSet',
        patches: [
            ...recordsCost,
            ...(makes
                ? []
                : [
                    {
                        kind: 'addLink',
                        entity: entityId,
                        label: MAKES.item,
                        target: `${namespace}:entity.item`,
                    },
                    {
                        kind: 'addField',
                        entity: entityId,
                        field: { label: MAKES.quantity, type: 'decimal', scale: 4 },
                    },
                ]),
            ...finishedGoodsMembers(namespace, entityId, {
                label: box.label,
                undoLabel: box.undoLabel,
                ...made,
                ...rest,
            }),
        ],
    };
}
/** The box a stored change was drafted from; the caller rebuilds the whole. */
export function savedFinishedGoods(members) {
    const all = members;
    const types = all.filter((m) => m.kind === 'addRecordType');
    const finish = all.find((m) => m.kind === 'declareLifecycle' &&
        m.receiveStock?.gathers !== undefined);
    const button = all.find((m) => m.kind === 'declareDocumentGeneration');
    if (!finish || types.length !== 2 || typeof button?.source !== 'string')
        return undefined;
    const { item, quantity } = finish.receiveStock.gathers;
    return {
        target: button.source,
        box: {
            label: String(types[0].label),
            undoLabel: String(types[1].label),
            ...(!all.some((m) => m.kind === 'addField' && m.entity === button.source) && {
                makes: { item: String(item), quantity: String(quantity) },
            }),
        },
    };
}
