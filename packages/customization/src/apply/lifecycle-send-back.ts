/**
 * SUPPLIER-CREDIT-1: a document that sends goods of one arrival back to the
 * supplier, or takes goods of such a return in again. The ordinary lifecycle
 * readies it and counts its lines on the order; only the stock engine can post
 * it, after a separate review. The right to post it is a permission of its own,
 * given by name only (0216): a role that holds every permission does not get it.
 */
import { DocumentPostingBinding } from '../../../canonical-model/src/document-posting-schema.js';
import { INVENTORY_DOCUMENT_POSTING_ENGINE } from '../../../canonical-model/src/inventory-document-posting.js';
import { STOCK_SEND_BACK_BINDING_VERSION } from '../../../canonical-model/src/document-posting-schema.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { statePrecondition } from './editor.js';
import { editOnlyDrafts } from './lifecycle-receive.js';
import {
  type Json,
  type Outcome,
  list,
  localOf,
  namespaceOf,
  push,
  refusal,
  slug,
  version,
} from './shared.js';

type Lifecycle = Extract<
  SingleCustomizationPatch,
  { kind: 'declareLifecycle' }
>;

/** The words of the two directions: the last state and the button. */
export const GOODS_BACK_WORDS = {
  out: { state: 'Sent back', action: 'Send goods back' },
  in: { state: 'Back in stock', action: 'Take goods in again' },
} as const;
/** MAKE-STOCK-1: finished goods go back to the record that made them. */
export const FINISH_UNDO_WORDS = {
  state: 'Out of stock',
  action: 'Take out of stock again',
} as const;

/** Whether the arrival these goods came in with counts on no order. */
function cameAlone(authored: Json, block: DocumentPostingBinding): boolean {
  const posting = (id: string) => {
    const parsed = DocumentPostingBinding.safeParse(
      list(authored, 'operations').find((o) => o.operationId === id)
        ?.documentPosting,
    );
    return parsed.success ? parsed.data : undefined;
  };
  const arrival =
    'receiveOperation' in block ? posting(block.receiveOperation) : block;
  if (!arrival || !('lines' in arrival)) return false;
  const line = (
    list(authored, 'relations').find(
      (r) => r.relationId === arrival.lines.relation,
    )?.sourceEntity as Json | undefined
  )?.targetId;
  return (
    line !== undefined &&
    !((authored.progressLinks ?? []) as Json[]).some(
      (one) => one.targetLineType === line,
    )
  );
}

export function sendLifecycleStockBack(
  authored: Json,
  patch: Lifecycle,
  choice: NonNullable<Lifecycle['sendStockBack']>,
  stateField: string,
): Outcome | null {
  const invalid = (message: string) =>
    refusal('CUSTOMIZE_LINE_STOCK_INVALID', message);
  const operations = list(authored, 'operations');
  const original = operations.find(
    (o) => o.operationId === choice.operation && o.lifecycle !== 'retired',
  );
  const block = DocumentPostingBinding.safeParse(original?.documentPosting);
  // Finished goods came in against no order line, so none opens again.
  const finished = block.success && 'gathers' in block.data;
  if (finished && choice.direction !== 'out')
    return invalid(
      'Finished goods are put into stock by finishing them again.',
    );
  const words = finished
    ? FINISH_UNDO_WORDS
    : GOODS_BACK_WORDS[choice.direction];
  const [ready, reopen] = patch.transitions;
  const { progress } = patch;
  // BILL-FIRST-1: goods that came without an order go back, and come again,
  // without one: told by the arrival itself, never by who writes the change.
  const alone = block.success && !finished && cameAlone(authored, block.data);
  if (
    patch.initial !== 'Draft' ||
    patch.states.map((s) => s.label).join('|') !==
      ['Draft', 'Ready', words.state].join('|') ||
    patch.transitions.length !== 2 ||
    ready?.label !== 'Mark ready' ||
    ready.from !== 'Draft' ||
    ready.to !== 'Ready' ||
    reopen?.label !== 'Reopen' ||
    reopen.from !== 'Ready' ||
    reopen.to !== 'Draft' ||
    (finished || alone
      ? progress !== undefined
      : progress?.apply !== 'Mark ready' ||
        progress.undo !== 'Reopen' ||
        progress.quantity !== choice.quantity ||
        progress.referenceMatch ||
        progress.cap.kind !== (choice.direction === 'out' ? 'reduce' : 'again'))
  )
    return invalid(
      alone
        ? 'These goods came without an order, so nothing is counted on one. Only sending the goods can finish the document.'
        : 'Count the lines on the order when the document is marked ready. Only sending the goods can finish it.',
    );
  if (
    !block.success ||
    !('effect' in block.data) ||
    block.data.effect !== (choice.direction === 'out' ? 'receive' : 'sendBack')
  )
    return invalid(
      choice.direction === 'out'
        ? 'Choose an arrival that receives stock at its own cost.'
        : 'Choose a document that sends goods back to a supplier.',
    );
  const header = patch.entity;
  const namespace = namespaceOf(authored);
  const entity = list(authored, 'entities').find(
    (e) => e.entityId === header && e.companyOwnership === 'entityOwned',
  );
  if (!entity) return invalid('Choose a company document and its own lines.');
  const line = String(
    (
      list(authored, 'relations').find((r) => r.relationId === choice.lines)
        ?.sourceEntity as Json | undefined
    )?.targetId ?? '',
  );
  const id = (kind: string, suffix: string) =>
    namespace + ':' + kind + '.' + localOf(header) + '_' + suffix;
  const ref = (kind: string, targetId: string) => ({
    kind,
    targetId,
    schemaVersion: version,
  });
  // No order line is counted here, so nothing else keeps its lines as read.
  if ((finished || alone) && !editOnlyDrafts(authored, header, stateField))
    return invalid('Choose a document with standard draft editing.');
  const permissionId = id('permission', 'action_move_goods');
  push(authored, 'permissions', {
    kind: 'permissionDefinition',
    permissionId,
    label: words.action,
    action: 'transition',
    byNameOnly: true,
    resource: ref('entityReference', header),
    schemaVersion: version,
  });
  const engine = INVENTORY_DOCUMENT_POSTING_ENGINE.capabilityId;
  const from = id('state', 'ready');
  push(authored, 'operations', {
    kind: 'operationDefinition',
    label: words.action,
    operationId: id('operation', 'action_move_goods'),
    module: entity.module,
    permission: ref('permissionReference', permissionId),
    precondition: statePrecondition(stateField, from),
    confirmation: 'humanRequired',
    documentPosting: {
      bindingVersion: STOCK_SEND_BACK_BINDING_VERSION,
      engine,
      header: { entity: header },
      lines: {
        entity: line,
        relation: choice.lines,
        originalLine: choice.originalLine,
        quantity: choice.quantity,
      },
      state: { field: stateField, from, to: id('state', slug(words.state)) },
      roles: {
        effectiveAt: choice.effectiveAt,
        originalReceipt: choice.document,
      },
      options: {},
      ...(choice.direction === 'out'
        ? { effect: 'sendBack', receiveOperation: choice.operation }
        : { effect: 'takeBack', sendBackOperation: choice.operation }),
      costing: 'actual',
    },
    effect: {
      kind: 'registeredCapabilityEffect',
      capability: ref('capabilityReference', engine),
      schemaVersion: version,
    },
    readBack: ref('queryReference', id('query', 'get')),
    schemaVersion: version,
    tier: 'o1',
  });
  return null;
}
