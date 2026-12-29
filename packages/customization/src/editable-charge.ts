import {
  postedDeliveryPath,
  receiptOrderCurrency,
  previewPostedCharge,
  type PostedChargeTerms,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import { mainLinesOf } from '../../canonical-model/src/main-lines.js';
import { isTenantId, slug } from './apply/shared.js';

// The Builder creates these members and resolves their exact IDs using the
// same naming rule as addLineTable and addLink. Never choose a field by
// position, a display label, a suffix search or its current value.
export const chargeColumns = {
  quantity: 'Billed',
  unit: 'Unit',
  price: 'Price',
  amount: 'Amount',
  currency: 'Currency',
  request: 'Request',
  delivery: 'Delivery',
  product: 'Product',
  account: 'Account',
  supplier: 'Supplier',
} as const;

export interface ChargeSourceChoice {
  readonly entityId: string;
  readonly orderUnitPriceFieldId: string;
  readonly orderAccountRelationId: string;
}

export type EditableChargeChoice = ChargeSourceChoice;

// Read terms only. An editable form has no issuing role, transition,
// decision permission or claim on stock. A lifecycle or open item must
// instead pass the ordinary posted-charge binder and its draft-state check.
export function editableChargeTerms(
  model: VersionedNormalizedApplicationPackage,
  choice: EditableChargeChoice,
) {
  return chargeInputs(model, choice, 'editable');
}

function chargeInputs(
  model: VersionedNormalizedApplicationPackage,
  choice: ChargeSourceChoice,
  kind: 'editable' | 'payable',
):
  | (PostedChargeTerms & {
      readonly account: { readonly charge: string; readonly order: string };
      readonly productRelationId?: string;
    })
  | null {
  if (
    model.languageVersion !== 'v6' ||
    !choice ||
    typeof choice.entityId !== 'string'
  )
    return null;
  const { entityId, orderUnitPriceFieldId } = choice;
  const line = mainLinesOf(model, entityId);
  const hasLifecycle = (id: string) =>
    model.stateMachines.some((machine) => machine.entity.targetId === id) ||
    model.openItems?.some((item) => item.entityId === id);
  if (
    !isTenantId(entityId) ||
    [entityId, line].some(
      (id) =>
        !model.entities.some(
          (e) =>
            e.entityId === id &&
            e.lifecycle === 'active' &&
            e.companyOwnership === 'entityOwned',
        ) ||
        ((kind === 'editable' || id !== entityId) && hasLifecycle(id)),
    )
  )
    return null;

  const relation = (
    type: string,
    label: string,
    ownership: 'reference' | 'parentScopedChild' = 'reference',
  ) =>
    model.relations.find(
      (r) =>
        r.relationId ===
          type.replace(':entity.', ':relation.') + '_' + slug(label) &&
        r.sourceEntity.targetId === type &&
        r.lifecycle === 'active' &&
        r.required &&
        r.ownership === ownership &&
        r.cardinality === 'manyToOne',
    );
  const account = relation(
    entityId,
    kind === 'payable' ? chargeColumns.supplier : chargeColumns.account,
  );
  const parent = relation(line, 'Parent', 'parentScopedChild');
  const request = relation(line, chargeColumns.request);
  const delivery = relation(line, chargeColumns.delivery);
  if (
    !parent ||
    parent.targetEntity.targetId !== entityId ||
    !request ||
    !delivery ||
    !account
  )
    return null;
  const source = postedDeliveryPath(model, delivery.targetEntity.targetId);
  if (
    !source ||
    request.targetEntity.targetId !== source.orderLineEntityId ||
    [source.orderEntityId, source.deliveryEntityId].includes(entityId) ||
    [source.orderLineEntityId, source.deliveryLineEntityId].includes(line)
  )
    return null;

  // The original five-member charge had an optional Item text field. A
  // product-linked charge must keep a required reference to the same type
  // as the receipt. A broken binding cannot fall back to text.
  const product = relation(line, chargeColumns.product);
  const productId =
    line.replace(':entity.', ':relation.') + '_' + slug(chargeColumns.product);
  if (product) {
    const receiptItem = model.relations.find(
      (r) => r.relationId === source.deliveryItemRelationId,
    );
    if (product.targetEntity.targetId !== receiptItem?.targetEntity.targetId)
      return null;
  } else if (
    model.relations.some((r) => r.relationId === productId) ||
    !model.fields.some(
      (f) =>
        f.fieldId === line.replace(':entity.', ':field.') + '_item' &&
        f.entity.targetId === line &&
        f.fieldType.kind === 'textFieldType',
    )
  )
    return null;

  // The caller selects a released reference, never a record ID. A
  // stock location on the supply header is not a counterparty.
  const orderAccount = model.relations.find(
    (r) => r.relationId === choice.orderAccountRelationId,
  );
  if (
    !orderAccount ||
    orderAccount.sourceEntity.targetId !== source.orderEntityId ||
    orderAccount.lifecycle !== 'active' ||
    !orderAccount.required ||
    orderAccount.ownership !== 'reference' ||
    orderAccount.cardinality !== 'manyToOne' ||
    orderAccount.targetEntity.targetId !== account.targetEntity.targetId ||
    account.targetEntity.targetId ===
      model.package.namespace + ':entity.location'
  )
    return null;
  const stored = (type: string, id: string) =>
    model.fields.find(
      (f) =>
        f.fieldId === id &&
        f.entity.targetId === type &&
        f.lifecycle === 'active' &&
        f.presence === 'required' &&
        !model.derivedDecimals?.some((d) => d.fieldId === id) &&
        !model.rollups?.some((d) => d.fieldId === id) &&
        !model.derivedTotals?.some((d) => d.fieldId === id),
    )?.fieldType;
  const decimal = (
    type: string,
    id: string,
    precision: number,
    scale: number,
  ) => {
    const field = stored(type, id);
    return (
      field?.kind === 'exactDecimalFieldType' &&
      field.precision === precision &&
      field.scale === scale
    );
  };
  const field = (type: string, label: string) =>
    type.replace(':entity.', ':field.') + '_' + slug(label);
  const currencyFieldId = field(entityId, chargeColumns.currency);
  const amountFieldId = field(line, chargeColumns.amount);
  const unitPriceFieldId = field(line, chargeColumns.price);
  const quantityFieldId = field(line, chargeColumns.quantity);
  const unitFieldId = field(line, chargeColumns.unit);
  const money = model.entities
    .find((e) => e.entityId === line)
    ?.reportSource?.amounts?.find((a) => a.fieldId === amountFieldId)?.currency;
  const currency = (type: string, id: string) =>
    stored(type, id)?.kind === 'textFieldType' &&
    model.logicalFields?.some(
      (f) => f.fieldId === id && f.logicalType === 'currencyCode',
    );
  // The form supplies the unit and currencies separately. None of the
  // raw inputs may carry its own currency or a fixed unit instead.
  const plain = (id: string) =>
    !model.logicalFields?.some(
      (f) => f.fieldId === id && f.logicalType !== 'decimal',
    ) &&
    !model.entities.some((e) =>
      e.reportSource?.amounts?.some((a) => a.fieldId === id),
    );
  const orderCurrency = receiptOrderCurrency(model, source.orderEntityId);
  if (
    !currency(entityId, currencyFieldId) ||
    !orderCurrency ||
    money?.kind !== 'stored' ||
    money.fieldId !== currencyFieldId ||
    money.via?.length !== 1 ||
    money.via[0] !== parent.relationId ||
    stored(line, unitFieldId)?.kind !== 'textFieldType' ||
    !decimal(line, quantityFieldId, 29, 9) ||
    !plain(quantityFieldId) ||
    !plain(unitPriceFieldId) ||
    !plain(orderUnitPriceFieldId) ||
    !decimal(line, amountFieldId, 18, 2) ||
    !decimal(line, unitPriceFieldId, 38, 18) ||
    orderUnitPriceFieldId === source.orderQuantityFieldId ||
    !decimal(source.orderLineEntityId, orderUnitPriceFieldId, 38, 18)
  )
    return null;
  return {
    currencyFieldId,
    amountFieldId,
    account: { charge: account.relationId, order: orderAccount.relationId },
    ...(product && { productRelationId: product.relationId }),
    source,
    link: {
      lineParentRelation: parent.relationId,
      targetLineType: line,
      sourceRelation: delivery.relationId,
      quantityField: quantityFieldId,
      unitField: unitFieldId,
    },
    rule: {
      entityId,
      matchId: entityId.replace(':entity.', ':match.') + '_preview',
      version: 1,
      priceBasis: 'deliveryCostElseOrder',
      toleranceSettingId:
        entityId.replace(':entity.', ':setting.') + '_match_tolerance',
      line: { quantityFieldId, unitPriceFieldId, unitFieldId },
      order: {
        relationId: request.relationId,
        parentRelationId: source.orderParentRelationId,
        quantityFieldId: source.orderQuantityFieldId,
        unitFieldId: source.orderUnitFieldId,
        unitPriceFieldId: orderUnitPriceFieldId,
        currencyFieldId: orderCurrency,
      },
    },
  };
}

// This is a proposed comparison only. Resolve all bill-side columns, issue
// permission, delivery cost, currency and tolerance identity from the active
// design. Older designs require both explicit inputs. A released selection
// cannot be overridden, even by another eligible input on the same order.
export function receiptPayableTerms(
  model: VersionedNormalizedApplicationPackage,
  choice: ChargeSourceChoice | { readonly entityId: string },
) {
  if (model.languageVersion !== 'v6') return null;
  const selected = model.openItemPostings?.find(
    (entry) => entry.openItemEntityId === choice.entityId,
  )?.receiptComparison;
  const hasAccount = 'orderAccountRelationId' in choice;
  const hasPrice = 'orderUnitPriceFieldId' in choice;
  if (hasAccount !== hasPrice) return null;
  const roles = hasAccount && hasPrice ? choice : selected;
  // BILL-FIRST-1: compared with the arrival alone; there is no order to read.
  if (!roles || 'arrivalAccountRelationId' in roles) return null;
  const inputs = chargeInputs(
    model,
    {
      entityId: choice.entityId,
      orderAccountRelationId: roles.orderAccountRelationId,
      orderUnitPriceFieldId: roles.orderUnitPriceFieldId,
    },
    'payable',
  );
  if (!inputs?.productRelationId) return null;
  const { rule, source, link, account } = inputs;
  const item = model.openItems?.find((i) => i.entityId === rule.entityId);
  if (
    !item?.lines ||
    item.counterpartyRelationId !== account.charge ||
    item.lines.relationId !== link.lineParentRelation ||
    item.lines.amountFieldId !== inputs.amountFieldId ||
    item.currencyFieldId !== inputs.currencyFieldId
  )
    return null;
  const issue = model.operations.find(
    (op) =>
      op.operationId === item.issue.operationId && op.lifecycle === 'active',
  );
  if (!issue?.permission) return null;
  const id = (kind: string) =>
    rule.entityId.replace(':entity.', ':' + kind + '.');
  const terms = previewPostedCharge(
    model,
    {
      ...rule,
      schemaVersion: 'v6',
      matchId: id('match'),
      delivery: {
        progressLinkId: id('link'),
        currencyFieldId: source.deliveryCurrencyFieldId,
        unitCostFieldId: source.deliveryUnitCostFieldId,
      },
      deciderPermissionId: issue.permission.targetId,
    },
    link.sourceRelation,
    id('measure'),
    account.order,
  );
  if (!terms?.account || terms.productRelationId !== inputs.productRelationId)
    return null;
  return {
    ...terms,
    account: terms.account,
    productRelationId: inputs.productRelationId,
  };
}

// Only a reading aid. A release with more than one possible account
// or order rate still needs an explicit choice. Do not infer a role
// for posting, recording a match or deciding a price hold.
export function chargeSourceView(
  model: VersionedNormalizedApplicationPackage,
  entityId: string,
) {
  if (model.languageVersion !== 'v6' || !isTenantId(entityId)) return null;
  const line = mainLinesOf(model, entityId);
  const target = (id: string, label: string) =>
    model.relations.find(
      (r) =>
        r.relationId ===
        id.replace(':entity.', ':relation.') + '_' + slug(label),
    )?.targetEntity.targetId;
  const delivery = target(line, chargeColumns.delivery);
  const payable = model.openItems?.some((item) => item.entityId === entityId);
  const account = target(
    entityId,
    payable ? chargeColumns.supplier : chargeColumns.account,
  );
  if (!delivery || !account) return null;
  const path = postedDeliveryPath(model, delivery);
  if (!path) return null;
  const accounts = model.relations.filter(
    (r) =>
      r.sourceEntity.targetId === path.orderEntityId &&
      r.targetEntity.targetId === account &&
      r.lifecycle === 'active' &&
      r.ownership === 'reference',
  );
  const rates = model.fields.filter(
    (f) =>
      f.entity.targetId === path.orderLineEntityId &&
      f.lifecycle === 'active' &&
      f.fieldType.kind === 'exactDecimalFieldType' &&
      f.fieldType.precision === 38 &&
      f.fieldType.scale === 18 &&
      f.fieldId !== path.orderQuantityFieldId,
  );
  const selected =
    payable &&
    model.openItemPostings?.some(
      (entry) => entry.openItemEntityId === entityId && entry.receiptComparison,
    );
  if (!selected) {
    if (accounts.length !== 1 || rates.length !== 1) return null;
  }
  const requestRelationId = model.progressLinks?.find(
    (link) => link.id === path.linkId,
  )?.referenceMatch?.headerRelation;
  if (!requestRelationId) return null;
  const resolve = payable ? receiptPayableTerms : editableChargeTerms;
  const terms = selected
    ? receiptPayableTerms(model, { entityId })
    : resolve(model, {
        entityId,
        orderUnitPriceFieldId: rates[0]!.fieldId,
        orderAccountRelationId: accounts[0]!.relationId,
      });
  return terms && { terms, requestRelationId };
}
