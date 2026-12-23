import { requireBaseQuantity } from './item-flow.js';
import { declareEnteredUnits } from './entered-units.js';
/** The normal lifecycle readies the document. Only the stock engine can
 * post it and reach Received, after a separate review of the frozen lines. */
import {
  STOCK_RECEIVE_BINDING_VERSION,
  STOCK_PRICED_RECEIVE_BINDING_VERSION,
} from '../../../canonical-model/src/document-posting-schema.js';
import { INVENTORY_DOCUMENT_POSTING_ENGINE } from '../../../canonical-model/src/inventory-document-posting.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { linkTarget, statePrecondition } from './editor.js';
import {
  type Json,
  type Outcome,
  list,
  localOf,
  namespaceOf,
  push,
  refusal,
  version,
} from './shared.js';

type Lifecycle = Extract<
  SingleCustomizationPatch,
  { kind: 'declareLifecycle' }
>;
const target = (ref: unknown) =>
  String((ref as Json | undefined)?.targetId ?? '');
const invalid = (message: string) =>
  refusal('CUSTOMIZE_LINE_STOCK_INVALID', message);

export function receiveLifecycleStock(
  authored: Json,
  patch: Lifecycle,
  choice: NonNullable<Lifecycle['receiveStock']>,
  stateField: string,
): Outcome | null {
  const [move, reopen] = patch.transitions;
  const progress = patch.progress;
  if (
    progress &&
    (progress.apply !== 'Mark ready' ||
      progress.undo !== 'Reopen' ||
      reopen?.label !== 'Reopen' ||
      reopen.from !== 'Ready' ||
      reopen.to !== 'Draft' ||
      progress.cap.kind !== 'stored' ||
      progress.quantity !== choice.quantity ||
      progress.unit !== choice.unit ||
      progress.referenceMatch?.headerRelation !== choice.costObject ||
      progress.referenceMatch.targetReference !== choice.item)
  )
    return invalid(
      'Match each line to the selected source and item before receiving stock.',
    );
  if (
    patch.initial !== 'Draft' ||
    patch.states.length !== 3 ||
    patch.states[0]?.label !== 'Draft' ||
    patch.states[1]?.label !== 'Ready' ||
    patch.states[2]?.label !== 'Received' ||
    patch.transitions.length !== (progress ? 2 : 1) ||
    move?.label !== 'Mark ready' ||
    move.from !== 'Draft' ||
    move.to !== 'Ready'
  )
    return invalid(
      'Mark the draft ready before receiving stock. Only receiving stock can mark it received.',
    );

  const header = patch.entity;
  const namespace = namespaceOf(authored);
  const entities = list(authored, 'entities');
  const owned = (id: string) =>
    entities.find(
      (e) =>
        e.entityId === id &&
        e.companyOwnership === 'entityOwned' &&
        e.lifecycle !== 'retired',
    );
  const entity = owned(header);
  const relations = list(authored, 'relations');
  const relation = (id: string) =>
    relations.find(
      (r) =>
        r.relationId === id &&
        r.lifecycle !== 'retired' &&
        r.required === true &&
        r.cardinality === 'manyToOne',
    );
  const parent = relation(choice.lines);
  const line = target(parent?.sourceEntity);
  if (
    !entity ||
    parent?.ownership !== 'parentScopedChild' ||
    target(parent.targetEntity) !== header ||
    !owned(line)
  )
    return invalid('Choose a company document and its own line table.');

  const reference = (id: string, source: string) => {
    const link = relation(id);
    return link?.ownership === 'reference' &&
      target(link.sourceEntity) === source
      ? target(link.targetEntity)
      : undefined;
  };
  const source = reference(choice.costObject, header);
  if (!source || !linkTarget(authored, source)?.companyOwned)
    return invalid('Link the document to a record in the same company.');
  if (
    reference(choice.item, line) !== namespace + ':entity.item' ||
    reference(choice.location, line) !== namespace + ':entity.location'
  )
    return invalid('Require an item and a stock location on each line.');
  const fields = list(authored, 'fields');
  const required = (owner: string, id: string, kind: string) =>
    fields.some(
      (f) =>
        f.fieldId === id &&
        target(f.entity) === owner &&
        f.lifecycle !== 'retired' &&
        f.presence === 'required' &&
        (f.fieldType as Json).kind === kind,
    );
  const entered = choice.enteredUnits;
  if (
    !required(header, choice.effectiveAt, 'dateTimeFieldType') ||
    !required(line, choice.quantity, 'exactDecimalFieldType') ||
    (!entered && !required(line, choice.unit, 'textFieldType'))
  )
    return invalid(
      'Require a receipt time and a quantity and unit on every line.',
    );

  // LOT-SERIAL-2: optional to fill, because an item without numbers has none.
  if (
    choice.trackingNumber !== undefined &&
    !fields.some(
      (f) =>
        f.fieldId === choice.trackingNumber &&
        target(f.entity) === line &&
        f.lifecycle !== 'retired' &&
        (f.fieldType as Json).kind === 'textFieldType',
    )
  )
    return invalid(
      'Choose a text field of the line for its lot or serial number.',
    );

  const { unitCost } = choice;
  const priced = unitCost !== undefined;
  if (
    priced &&
    (!choice.currency ||
      !required(header, choice.currency, 'textFieldType') ||
      !list(authored, 'logicalFields').some(
        (d) =>
          d.fieldId === choice.currency &&
          d.entityId === header &&
          d.logicalType === 'currencyCode',
      ) ||
      unitCost === choice.quantity ||
      // A money column may carry a different currency, and a measured
      // quantity may carry a unit. Neither is a bare price in header currency.
      list(authored, 'logicalFields').some(
        (d) => d.fieldId === unitCost && d.logicalType !== 'decimal',
      ) ||
      (!entered && !required(line, unitCost, 'exactDecimalFieldType')))
  )
    return invalid(
      'Require a currency on the document and a separate decimal unit cost in that currency on each line.',
    );

  // With entered units the conversion writes the item's own base unit, and
  // posting still refuses a line whose stock unit is not the item's.
  const invalidQuantity = entered
    ? declareEnteredUnits(
        authored,
        namespaceOf(authored),
        line,
        {
          item: choice.item,
          quantity: choice.quantity,
          unit: choice.unit,
          unitCost,
        },
        entered,
      )
    : requireBaseQuantity(authored, authored, line, {
        item: choice.item,
        quantity: choice.quantity,
        baseUnitField: choice.unit,
      });
  if (invalidQuantity) return invalidQuantity;

  const id = (kind: string, suffix: string) =>
    namespace + ':' + kind + '.' + localOf(header) + '_' + suffix;
  const ref = (kind: string, targetId: string) => ({
    kind,
    targetId,
    schemaVersion: version,
  });
  const operations = list(authored, 'operations');
  for (const action of ['update', 'archive', 'restore']) {
    const edit = operations.find(
      (o) => o.operationId === id('operation', action),
    );
    const effect = edit?.effect as Json | undefined;
    if (
      !edit ||
      edit.precondition !== undefined ||
      effect?.kind !== action + 'RecordEffect' ||
      target(effect.entity) !== header
    )
      return invalid('Choose a document with standard draft editing.');
    edit.precondition = statePrecondition(stateField, id('state', 'draft'));
  }
  const permissionId = id('permission', 'action_receive_stock');
  const label = 'Receive stock';
  push(authored, 'permissions', {
    kind: 'permissionDefinition',
    permissionId,
    label,
    action: 'transition',
    resource: ref('entityReference', header),
    schemaVersion: version,
  });
  const engine = INVENTORY_DOCUMENT_POSTING_ENGINE.capabilityId;
  const { lines, enteredUnits, ...roles } = choice;
  void enteredUnits;
  const from = id('state', 'ready');
  // The record command bar discovers the reviewed operation by its read-back
  // query and uses the same confirmation screen as other stock postings.
  push(authored, 'operations', {
    kind: 'operationDefinition',
    label,
    operationId: id('operation', 'action_receive_stock'),
    module: entity.module,
    permission: ref('permissionReference', permissionId),
    precondition: statePrecondition(stateField, from),
    confirmation: 'humanRequired',
    documentPosting: {
      bindingVersion: priced
        ? STOCK_PRICED_RECEIVE_BINDING_VERSION
        : STOCK_RECEIVE_BINDING_VERSION,
      engine,
      header: { entity: header },
      lines: { relation: lines },
      state: { field: stateField, from, to: id('state', 'received') },
      roles,
      options: {},
      effect: 'receive',
      ...(priced ? { costing: 'actual' } : { costing: 'quantityOnly' }),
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
