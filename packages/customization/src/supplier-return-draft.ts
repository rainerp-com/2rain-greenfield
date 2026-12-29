import {
  COMPANY_ACCESS_INDEX,
  loneDeliveryPath,
  postedDeliveryPath,
  type V6AuthoredApplicationPackage,
} from '@north-star/canonical-model';
import { DocumentPostingBinding } from '../../canonical-model/src/document-posting-schema.js';
import { GOODS_BACK_WORDS } from './apply/lifecycle-send-back.js';
import { recordTypeEntityId, slug } from './apply/shared.js';
import { catalogDefinition } from './document-generation-draft.js';

/**
 * SUPPLIER-CREDIT-1: "Goods can go back to the supplier", added to a record
 * type whose arrivals are received at their own cost against an order. The
 * change makes two documents and the button that fills each of them in: one
 * sends goods back, one takes goods of such a return in again. The author names
 * both; everything else follows from the arrival.
 */
export interface GoodsBackChoice {
  /** The document that sends goods back, for example "Returned to supplier". */
  readonly label: string;
  /** The one that takes them in again, for example "Return taken back". */
  readonly againLabel: string;
}

type Row = Record<string, unknown>;
const rows = (source: unknown, key: string): Row[] => {
  const value = (source as Row | null | undefined)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};

const blocksOf = (authored: unknown) =>
  rows(authored, 'operations').flatMap((op) => {
    if (op.lifecycle === 'retired') return [];
    const parsed = DocumentPostingBinding.safeParse(op.documentPosting);
    return parsed.success
      ? [{ operationId: String(op.operationId), block: parsed.data }]
      : [];
  });

/** Not such an arrival: the box is not shown at all. */
export const NO_COSTED_ARRIVAL =
  'Goods go back out of an arrival that was received at its own cost.';

/** The arrival's receipt, or why goods cannot go back out of this type. */
export function goodsBackSource(authored: unknown, entityId: string) {
  const blocks = blocksOf(authored);
  const receipt = blocks.find(
    ({ block }) =>
      block.header.entity === entityId &&
      'effect' in block &&
      block.effect === 'receive' &&
      block.costing === 'actual',
  );
  if (!receipt || !('lines' in receipt.block)) return NO_COSTED_ARRIVAL;
  if (
    blocks.some(
      ({ block }) =>
        'receiveOperation' in block &&
        block.receiveOperation === receipt.operationId,
    )
  )
    return 'present' as const;
  const model = catalogDefinition(authored);
  const line = rows(authored, 'relations').find(
    (r) =>
      r.relationId ===
      (receipt.block as { lines: { relation: string } }).lines.relation,
  )?.sourceEntity as { targetId?: string } | undefined;
  const path = line?.targetId ? postedDeliveryPath(model, line.targetId) : null;
  // BILL-FIRST-1: an arrival that counts on no order opens no order line again.
  const alone =
    !path && line?.targetId ? loneDeliveryPath(model, line.targetId) : null;
  if (!path && !alone)
    return 'Its lines are received against the lines of an order, and nothing says which order line opens again.' as const;
  return { operationId: receipt.operationId, path: (path ?? alone)! };
}

const of = (entity: string, kind: string, suffix: string) =>
  entity.replace(':entity.', ':' + kind + '.') + '_' + suffix;

interface Before {
  readonly entity: string;
  readonly line: string;
  readonly linesRelation: string;
  readonly quantity: string;
  readonly unit: string;
  /** The link to the order line; none where the goods came without an order. */
  readonly origin: string | undefined;
  readonly operation: string;
  readonly state: string;
}

/** One document over the lines of the one before it. */
function goodsDocument(
  entity: string,
  label: string,
  direction: 'out' | 'in',
  before: Before,
  orderLine: string | undefined,
  arrivals: string,
): { patches: unknown[]; made: Before } {
  const words = GOODS_BACK_WORDS[direction];
  const line = entity + '_lines';
  const link = direction === 'out' ? 'Arrival' : 'Return';
  const when = direction === 'out' ? 'Sent back at' : 'Taken in at';
  const effectiveAt = of(entity, 'field', slug(when));
  const made: Before = {
    entity,
    line,
    linesRelation: of(line, 'relation', 'parent'),
    quantity: of(line, 'field', 'quantity'),
    unit: of(line, 'field', 'unit'),
    origin: orderLine && of(line, 'relation', 'order_line'),
    operation: of(entity, 'operation', 'action_move_goods'),
    state: of(entity, 'state', slug(words.state)),
  };
  const reference = (owner: string, name: string, target: string) => ({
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

export function draftGoodsBack(
  authored: unknown,
  entityId: string,
  choice: GoodsBackChoice,
): { kind: 'changeSet'; patches: unknown[] } | null {
  const base = authored as V6AuthoredApplicationPackage;
  const source = goodsBackSource(authored, entityId);
  if (
    typeof source === 'string' ||
    Object.keys(choice).some((key) => !['label', 'againLabel'].includes(key)) ||
    ![choice.label, choice.againLabel].every(
      (name) => typeof name === 'string' && !!name.trim() && name.length <= 80,
    )
  )
    return null;
  const { path, operationId } = source;
  const orderLine =
    'orderLineEntityId' in path ? path.orderLineEntityId : undefined;
  const namespace = base.package.namespace;
  const entity = recordTypeEntityId(namespace, choice.label.trim());
  const again = recordTypeEntityId(namespace, choice.againLabel.trim());
  const receipt = blocksOf(authored).find(
    (b) => b.operationId === operationId,
  )!;
  if (entity === again || !('state' in receipt.block)) return null;
  const out = goodsDocument(
    entity,
    choice.label.trim(),
    'out',
    {
      entity: path.deliveryEntityId,
      line: path.deliveryLineEntityId,
      linesRelation: path.deliveryParentRelationId,
      quantity: path.deliveryQuantityFieldId,
      unit: path.deliveryUnitFieldId,
      origin: 'originRelationId' in path ? path.originRelationId : undefined,
      operation: operationId,
      state: receipt.block.state.to,
    },
    orderLine,
    path.deliveryEntityId,
  );
  const back = goodsDocument(
    again,
    choice.againLabel.trim(),
    'in',
    out.made,
    orderLine,
    path.deliveryEntityId,
  );
  return { kind: 'changeSet', patches: [...out.patches, ...back.patches] };
}

/** The return a supplier credit can name: the one that sends goods of the
 * arrivals this bill type is compared with back, and its lines. */
export function goodsReturnOf(authored: unknown, receiptLine: string) {
  const blocks = blocksOf(authored);
  const links = rows(authored, 'relations');
  for (const { block } of blocks) {
    if (!('receiveOperation' in block)) continue;
    const receipt = blocks.find(
      ({ operationId }) => operationId === block.receiveOperation,
    )?.block;
    const line =
      receipt &&
      'lines' in receipt &&
      (links.find((r) => r.relationId === receipt.lines.relation)
        ?.sourceEntity as { targetId?: string } | undefined);
    if (line && line.targetId === receiptLine)
      return { entity: block.header.entity, lines: block.lines.entity };
  }
  return undefined;
}

/** The names a stored change was drafted from; the caller rebuilds the whole. */
export function savedGoodsBack(
  members: readonly unknown[],
): { target: string; choice: GoodsBackChoice } | undefined {
  const [first] = members as Row[];
  const second = (members as Row[]).findLast((m) => m.kind === 'addRecordType');
  const button = (members as Row[]).find(
    (m) => m.kind === 'declareDocumentGeneration',
  );
  const moves = (members as Row[]).filter(
    (m) => m.kind === 'declareLifecycle' && m.sendStockBack,
  );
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
