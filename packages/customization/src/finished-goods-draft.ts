import { COMPANY_ACCESS_INDEX } from '@north-star/canonical-model';
import { FINISH_WORDS } from './apply/lifecycle-receive.js';
import { FINISH_UNDO_WORDS } from './apply/lifecycle-send-back.js';
import { recordTypeEntityId, slug } from './apply/shared.js';

type Row = Record<string, unknown>;
const rows = (source: unknown, key: string): Row[] => {
  const value = (source as Row | null | undefined)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const active = (row: Row | undefined): row is Row =>
  !!row && row.lifecycle !== 'retired';
const targetOf = (value: unknown) =>
  String((value as { targetId?: string } | undefined)?.targetId ?? '');

/**
 * MAKE-STOCK-1: "What it makes goes into stock", added to a record type that
 * gathers cost. The change makes two documents and the button that fills each
 * of them in: one puts finished goods into stock at what the record cost, the
 * other takes the goods of one such document out again. The author names both
 * and says which item the record makes and how many.
 */
export interface FinishedGoodsChoice {
  /** The document that puts them into stock, for example "Finished goods". */
  readonly label: string;
  /** The one that takes them out again, for example "Finish undone". */
  readonly undoLabel: string;
  /** The record's own link to the item it makes. */
  readonly item: string;
  /** The record's own number of how many it makes, in the item's stock unit. */
  readonly quantity: string;
  /** "Add cost to stock" of a supplier bill: a finish asks for its right too. */
  readonly addCost: string;
  /** The record's own required place, where what it makes goes at first. With
   * it, the button fills the line in; without, a person adds the line. */
  readonly place?: string;
  /** The record's own name, copied onto the document. */
  readonly name?: string;
  /** The button on the record; "Finish" unless a move has that name. */
  readonly button?: string;
}

const of = (entity: string, kind: string, suffix: string) =>
  entity.replace(':entity.', ':' + kind + '.') + '_' + suffix;
const link = (owner: string, label: string, target: string) => ({
  kind: 'addLink',
  entity: owner,
  label,
  target,
  required: true,
});
const at = (entity: string, label: string) => ({
  kind: 'addDateTimeField',
  schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId: entity },
  fieldId: of(entity, 'field', slug(label)),
  label,
  required: true,
  zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});
const NUMBER = { type: 'exactDecimal', precision: 29, scale: 9 } as const;
const document = (
  entity: string,
  label: string,
  own: unknown[],
  extra: unknown[],
) => [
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
const lifecycle = (entity: string, state: string, stock: unknown) => ({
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
  ...(stock as object),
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
} as const;

export function finishedGoodsIds(
  namespace: string,
  choice: FinishedGoodsChoice,
) {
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

export function finishedGoodsMembers(
  namespace: string,
  record: string,
  choice: FinishedGoodsChoice,
): unknown[] {
  const { entity, line, undo, undoLine, finish } = finishedGoodsIds(
    namespace,
    choice,
  );
  const finished = at(entity, 'Finished at');
  const undone = at(undo, 'Taken out at');
  const copy = (name: string) => ({
    from: of(line, 'field', name),
    to: of(undoLine, 'field', name),
  });
  return [
    ...document(
      entity,
      choice.label.trim(),
      [{ label: USED_FOR, type: 'decimal', scale: 4 }],
      [{ label: FINISH_LINES.serial, type: 'text' }],
    ),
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

/** What the author picks: the two names, and what the record makes. */
export interface FinishedGoodsBox {
  readonly label: string;
  readonly undoLabel: string;
  /** The record's own item link and number; absent: the change adds both. */
  readonly makes?: { readonly item: string; readonly quantity: string };
}
/** The link and the number the change adds when the record has none. */
export const MAKES = { item: 'Makes', quantity: 'How many' } as const;

/** Not a record type whose parts are taken at cost: the box is not shown. */
export const NOTHING_MADE =
  'Finished goods take their cost from parts taken from stock at cost.';

/** What a finish on this record type is built from, or why it cannot be. */
export function finishedGoodsSource(authored: unknown, entityId: string) {
  const operations = rows(authored, 'operations').filter(active);
  const relations = rows(authored, 'relations').filter(active);
  const own = relations.filter(
    (r) =>
      targetOf(r.sourceEntity) === entityId &&
      r.ownership === 'reference' &&
      r.cardinality === 'manyToOne',
  );
  const namespace = entityId.split(':')[0]!;
  if (
    operations.some((op) => {
      const block = op.documentPosting as Row | undefined;
      const link = (block?.roles as Row | undefined)?.costObject;
      return (
        block?.gathers !== undefined &&
        targetOf(relations.find((r) => r.relationId === link)?.targetEntity) ===
          entityId
      );
    })
  )
    return 'present' as const;
  const takes = operations.flatMap((op) => {
    const host = (op.lineStock as Row | undefined)?.host as Row | undefined;
    if (host?.entity !== entityId) return [];
    const slip = (op.lineStock as Row).slip as Row;
    const issue = operations.find((o) => o.operationId === slip.issueOperation);
    return [{ host, block: issue?.documentPosting as Row | undefined }];
  });
  if (!takes.some(({ block }) => block?.costing === 'movingAverage'))
    return NOTHING_MADE;
  const addCost = operations
    .filter((op) => (op.stockCost as Row | undefined)?.act === 'add')
    .map((op) => String(op.operationId))
    .sort()[0];
  if (!addCost)
    return 'Let the costs of a supplier bill be added to stock first: a person who finishes goods needs that right too.' as const;
  const location = `${namespace}:entity.location`;
  const placed = takes
    .map(({ host }) => host.location as Row)
    .find((at) => at.on === 'header')?.relation;
  const place = own.find(
    (r) =>
      r.required === true &&
      targetOf(r.targetEntity) === location &&
      (placed === undefined || r.relationId === placed),
  )?.relationId;
  const labels = new Set(
    rows(authored, 'stateMachines')
      .filter((m) => active(m) && targetOf(m.entity) === entityId)
      .flatMap((m) => rows(m, 'transitions'))
      .map((t) => String(t.label)),
  );
  const fields = rows(authored, 'fields').filter(
    (f) => active(f) && targetOf(f.entity) === entityId,
  );
  const derived = new Set(
    rows(authored, 'derivedValues').map((d) => String(d.fieldId)),
  );
  const name = fields.find(
    (f) => f.fieldId === of(entityId, 'field', 'name'),
  )?.fieldId;
  const items = own.filter(
    (r) => targetOf(r.targetEntity) === `${namespace}:entity.item`,
  );
  const numbers = fields.filter(
    (f) =>
      (f.fieldType as Row).kind === 'exactDecimalFieldType' &&
      !derived.has(String(f.fieldId)),
  );
  return {
    namespace,
    addCost,
    ...(place !== undefined && { place: String(place) }),
    ...(name !== undefined && { name: String(name) }),
    button: labels.has(FINISH_BUTTON) ? 'Finish goods' : FINISH_BUTTON,
    choices: items.flatMap((item) =>
      numbers.map((quantity) => ({
        item: String(item.relationId),
        quantity: String(quantity.fieldId),
        quantityLabel: String(quantity.label),
      })),
    ),
  };
}

/** The whole change from the box, or null when it is not a listed choice. */
export function draftFinishedGoods(
  authored: unknown,
  entityId: string,
  box: FinishedGoodsBox,
  /** What lets the cost of taken parts stand on the record, when it does not
   * yet: finished goods take their cost from there. */
  recordsCost: readonly unknown[],
): { kind: 'changeSet'; patches: unknown[] } | null {
  const source = finishedGoodsSource(authored, entityId);
  const { makes } = box;
  const named = (name: unknown) =>
    typeof name === 'string' && !!name.trim() && name.length <= 80;
  if (
    typeof source === 'string' ||
    Object.keys(box).some(
      (key) => !['label', 'undoLabel', 'makes'].includes(key),
    ) ||
    !named(box.label) ||
    !named(box.undoLabel) ||
    slug(box.label) === slug(box.undoLabel) ||
    (makes !== undefined &&
      !source.choices.some(
        (c) => c.item === makes.item && c.quantity === makes.quantity,
      ))
  )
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
export function savedFinishedGoods(
  members: readonly unknown[],
): { target: string; box: FinishedGoodsBox } | undefined {
  const all = members as Row[];
  const types = all.filter((m) => m.kind === 'addRecordType');
  const finish = all.find(
    (m) =>
      m.kind === 'declareLifecycle' &&
      (m.receiveStock as Row | undefined)?.gathers !== undefined,
  );
  const button = all.find((m) => m.kind === 'declareDocumentGeneration');
  if (!finish || types.length !== 2 || typeof button?.source !== 'string')
    return undefined;
  const { item, quantity } = (finish.receiveStock as Row).gathers as Row;
  return {
    target: button.source,
    box: {
      label: String(types[0]!.label),
      undoLabel: String(types[1]!.label),
      ...(!all.some(
        (m) => m.kind === 'addField' && m.entity === button.source,
      ) && {
        makes: { item: String(item), quantity: String(quantity) },
      }),
    },
  };
}
