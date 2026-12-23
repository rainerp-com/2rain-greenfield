import { COMPANY_ACCESS_INDEX } from '@north-star/canonical-model';
import { FINISH_WORDS } from './apply/lifecycle-receive.js';
import { FINISH_UNDO_WORDS } from './apply/lifecycle-send-back.js';
import { recordTypeEntityId, slug } from './apply/shared.js';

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
