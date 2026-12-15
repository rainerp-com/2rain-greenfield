import assert from 'node:assert/strict';
import {
  bindDocumentMatches,
  canonicalAuthoredProjection,
  itemFlowsOf,
  normalizeApplicationPackage,
  postedDeliveryPath,
  previewPostedCharge,
  type DocumentMatchDeclaration,
  type V6AuthoredApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  CustomizationPatchSchema,
  draftLinkedDocument,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { incomingRequest, supplierDocument } from './builder-payable.js';
import { firstPartyAuthored } from './customization-fixture.js';
import { compileOpenItems } from './open-item-fixture.js';

const ns = 'northstar.app:';
const bill = ns + 'entity.custom_supplier_bill';
const order = ns + 'entity.custom_incoming_requests';
const delivery = ns + 'entity.custom_intake';
const billField = (key: string) =>
  ns + 'field.custom_supplier_bill_lines_' + key;
const requestField = (key: string) =>
  ns + 'field.custom_incoming_requests_lines_' + key;
const deliveryRelationId = ns + 'relation.custom_supplier_bill_lines_delivery';
const orderLink = ns + 'relation.custom_supplier_bill_lines_request';
const change = (value: unknown) =>
  preparePatchForRecording(CustomizationPatchSchema.parse(value));

type ReceiptPath = NonNullable<ReturnType<typeof postedDeliveryPath>>;

// Reuse the payable definition, adding the quantity and rate the bill charges
// and the link to the source. Keep the declaration path all the way through.
function supplierBill(
  consumeDelivery: boolean | 'linkOnly',
  path?: ReceiptPath,
) {
  const members = supplierDocument(true).map((m) =>
    CustomizationPatchSchema.parse(m),
  );
  const lifecycle = members.find((m) => m.kind === 'declareLifecycle');
  const lines = members.find((m) => m.kind === 'addLineTable');
  assert.ok(lifecycle && lines);
  return change({
    kind: 'changeSet',
    patches: [
      ...members.filter((m) => m.kind === 'addRecordType'),
      {
        ...lines,
        fields: [
          ...lines.fields,
          {
            label: 'Billed',
            type: 'exactDecimal',
            precision: 29,
            scale: 9,
            required: true,
          },
          {
            label: 'Price',
            type: 'exactDecimal',
            precision: 38,
            scale: 18,
            required: true,
          },
          { label: 'Unit', type: 'text', required: true },
        ],
      },
      {
        kind: 'addLink',
        entity: bill + '_lines',
        label: 'Request',
        target: path?.orderLineEntityId ?? order + '_lines',
        required: true,
      },
      ...(consumeDelivery
        ? [
            {
              kind: 'addLink',
              entity: bill + '_lines',
              label: 'Delivery',
              target: path?.deliveryLineEntityId ?? delivery + '_lines',
              required: true,
            },
          ]
        : []),
      {
        ...lifecycle,
        ...(consumeDelivery === true && {
          progress: {
            sourceLink: deliveryRelationId,
            quantity: billField('billed'),
            unit: billField('unit'),
            apply: 'Issue',
            undo: 'Void',
            cap: {
              kind: 'stored',
              quantity: ns + 'field.custom_intake_lines_quantity',
              unit: ns + 'field.custom_intake_lines_unit',
            },
          },
        }),
      },
      ...members.filter(
        (m) =>
          !['addRecordType', 'declareLifecycle', 'addLineTable'].includes(
            m.kind,
          ),
      ),
    ],
  });
}

const setup = (consumeDelivery: boolean) => [
  change(incomingRequest('Intake')),
  supplierBill(consumeDelivery),
];

export function attemptDeliveryMatch() {
  return applyCustomizationPatches(
    firstPartyAuthored,
    setup(true),
    undefined,
    true,
  );
}

const chargeLine = {
  quantityFieldId: billField('billed'),
  unitPriceFieldId: billField('price'),
  unitFieldId: billField('unit'),
};

const chargeFields = () => ({
  line: chargeLine,
  order: {
    relationId: orderLink,
    quantityFieldId: requestField('expected'),
    unitPriceFieldId: requestField('unit_rate'),
    unitFieldId: requestField('unit'),
    parentRelationId: ns + 'relation.custom_incoming_requests_lines_parent',
    currencyFieldId: ns + 'field.custom_incoming_requests_currency',
  },
});

// A real priced receipt supplies the earlier delivery-to-order allocation.
// The proposed charge stays separate until the issue and void operations
// can own the second allocation. No progress is installed on the bill.
export function pricedReceiptSetup(
  flow: 'incoming' | 'staff' | 'staffWithSupplier' = 'incoming',
  requestAmount = true,
) {
  const staff = flow !== 'incoming';
  const location = ns + 'entity.location';
  const reference = {
    label: staff ? 'Product' : 'Material',
    target: ns + 'entity.item',
  };
  const plan = change(
    draftLinkedDocument(
      firstPartyAuthored,
      location,
      staff ? 'Source requests' : 'Incoming requests',
      'exactDecimal',
      {
        linesLabel: 'Entries',
        valueLabel: staff ? 'Requested' : 'Expected',
        columns: [
          { label: 'Unit', format: 'shortCode' },
          { label: 'Unit rate', format: 'exactDecimal' },
          ...(requestAmount
            ? [{ label: 'Amount', format: 'money' as const }]
            : []),
        ],
        ...(flow !== 'staff' && {
          headerReference: { label: 'Supplier', target: ns + 'entity.party' },
        }),
        reference,
        stock: 'supply',
      },
    ),
  );
  const source = applyCustomizationPatches(
    firstPartyAuthored,
    [plan],
    undefined,
    true,
  );
  assert.ok(
    source.status === 'applied',
    JSON.stringify(source.status === 'applied' ? null : source),
  );
  const receipt = draftLinkedDocument(
    source.authored,
    location,
    staff ? 'Arrivals' : 'Intake',
    'exactDecimal',
    {
      linesLabel: 'Entries',
      valueLabel: staff ? 'Arrived' : 'Quantity',
      reference,
      headerReference: {
        label: 'Source',
        target: staff ? ns + 'entity.custom_source_requests' : order,
      },
      stock: 'receiveAgainstSupplyWithCost',
    },
  );
  assert.ok(receipt, 'priced intake requires one supply plan');
  const routed = applyCustomizationPatches(
    source.authored,
    [change(receipt)],
    undefined,
    true,
  );
  assert.ok(
    routed.status === 'applied',
    JSON.stringify(routed.status === 'applied' ? null : routed),
  );
  const path = postedDeliveryPath(
    normalizeApplicationPackage(routed.authored),
    (staff ? ns + 'entity.custom_arrivals' : delivery) + '_lines',
  );
  assert.ok(path);
  return { receiptSource: routed.authored, path };
}

export function pricedChargeSetup(
  flow: 'incoming' | 'staff' | 'staffWithSupplier' = 'incoming',
) {
  const { receiptSource, path } = pricedReceiptSetup(flow);
  const { authored, revision } = pricedCharge(receiptSource, path);
  return {
    receiptSource,
    billDraft: supplierBill('linkOnly', path),
    authored,
    revision,
    rule: chargeRule(revision, path),
    deliveryRelationId,
  };
}

// Vary individual posting inputs for the binder tests.
export function stockBillSetup(flow: 'incoming' | 'staff' = 'incoming') {
  const { receiptSource, billDraft, revision, rule } = pricedChargeSetup(
    flow === 'staff' ? 'staffWithSupplier' : flow,
  );
  assert.ok(billDraft.kind === 'changeSet');
  const post = billDraft.patches.find(
    (m) => m.kind === 'declareOpenItemPosting',
  );
  assert.ok(post);
  const line = ns + 'entity.custom_supplier_bill_lines';
  const product = ns + 'relation.custom_supplier_bill_lines_goods';
  const stockLines = {
    itemFieldId: product,
    receiptLink: ns + 'relation.custom_supplier_bill_lines_delivery',
    quantityFieldId: ns + 'field.custom_supplier_bill_lines_billed',
  };
  const goods = {
    kind: 'addLink',
    entity: line,
    label: 'Goods',
    target: ns + 'entity.item',
    required: true,
  };
  const create = (role: unknown, link = goods) =>
    preparePatchForRecording(
      CustomizationPatchSchema.parse({
        kind: 'changeSet',
        patches: [...billDraft.patches.filter((m) => m !== post), link, role],
      }),
    );
  const attempt = (patch: ReturnType<typeof create>) =>
    applyCustomizationPatches(receiptSource, [patch], undefined, true);
  return {
    receiptSource,
    revision,
    rule,
    post,
    stockLines,
    goods,
    create,
    attempt,
  };
}

function pricedCharge(authored: Record<string, unknown>, path: ReceiptPath) {
  const built = applyCustomizationPatches(
    authored,
    [supplierBill('linkOnly', path)],
    undefined,
    true,
  );
  assert.ok(
    built.status === 'applied',
    JSON.stringify(built.status === 'applied' ? null : built),
  );
  const revision = normalizeApplicationPackage(
    built.authored as V6AuthoredApplicationPackage,
  );
  assert.ok(revision.languageVersion === 'v6');
  return { authored: built.authored, revision };
}

function chargeRule(
  revision: VersionedNormalizedApplicationPackage,
  path: ReceiptPath,
) {
  const field = (entity: string, suffix: string) => {
    const matches = revision.fields.filter(
      (f) =>
        f.entity.targetId === entity &&
        f.lifecycle === 'active' &&
        f.fieldId.endsWith(suffix),
    );
    assert.equal(
      matches.length,
      1,
      'expected one ' + suffix + ' field on ' + entity,
    );
    return matches[0]!.fieldId;
  };
  const permission = revision.permissions.find(
    (p) =>
      p.permissionId === ns + 'permission.custom_supplier_bill_action_issue' &&
      p.resource.targetId === bill &&
      p.action === 'transition',
  );
  assert.ok(permission);
  const rule = {
    schemaVersion: 'v6',
    version: 1,
    matchId: ns + 'match.custom_supplier_bill',
    entityId: bill,
    line: chargeLine,
    order: {
      relationId: orderLink,
      quantityFieldId: path.orderQuantityFieldId,
      unitPriceFieldId: field(path.orderLineEntityId, '_unit_rate'),
      unitFieldId: path.orderUnitFieldId,
      parentRelationId: path.orderParentRelationId,
      currencyFieldId: field(path.orderEntityId, '_currency'),
    },
    delivery: {
      progressLinkId: ns + 'link.custom_supplier_bill',
      unitCostFieldId: path.deliveryUnitCostFieldId,
      currencyFieldId: path.deliveryCurrencyFieldId,
    },
    priceBasis: 'deliveryCostElseOrder',
    toleranceSettingId: ns + 'setting.custom_supplier_bill_match_tolerance',
    deciderPermissionId: permission.permissionId,
  } satisfies DocumentMatchDeclaration;
  return rule;
}

// Add only the draft bill to the published source and receipt definitions.
export function proposeReceiptCharge(
  definition: VersionedNormalizedApplicationPackage,
  path: ReceiptPath,
) {
  const authored = canonicalAuthoredProjection(definition) as unknown as Record<
    string,
    unknown
  >;
  return previewReceiptCharge(pricedCharge(authored, path).revision, path);
}

// A stored bill uses the verified release directly, without adding a second bill.
export function previewReceiptCharge(
  revision: VersionedNormalizedApplicationPackage,
  path: ReceiptPath,
  orderAccountRelationId?: string,
) {
  const preview = previewPostedCharge(
    revision,
    chargeRule(revision, path),
    deliveryRelationId,
    ns + 'measure.custom_supplier_bill',
    orderAccountRelationId,
  );
  assert.ok(
    preview,
    'the proposed bill could not charge the published receipt',
  );
  assert.deepEqual(preview.source, path);
  return preview;
}

export function incomingMatch() {
  const patches = setup(false);
  const base = applyCustomizationPatches(
    firstPartyAuthored,
    patches,
    undefined,
    true,
  );
  assert.ok(
    base.status === 'applied',
    JSON.stringify(base.status === 'applied' ? null : base),
  );
  const permission = normalizeApplicationPackage(
    base.authored,
  ).permissions.find(
    (p) => p.resource.targetId === bill && p.action === 'transition',
  );
  assert.ok(permission);
  const rule = change({
    kind: 'declareDocumentMatch',
    schemaVersion: 'v6',
    entity: bill,
    ...chargeFields(),
    priceBasis: 'order',
    deciderPermissionId: permission.permissionId,
  });
  const result = applyCustomizationPatches(
    firstPartyAuthored,
    [...patches, rule],
    undefined,
    true,
  );
  assert.ok(
    result.status === 'applied',
    JSON.stringify(result.status === 'applied' ? null : result),
  );
  const compiled = compileOpenItems(
    result.authored,
    customPermissionBindings(result.authored),
  );
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics),
  );
  const revision = normalizeApplicationPackage(
    result.authored as V6AuthoredApplicationPackage,
  );
  assert.ok(revision.languageVersion === 'v6');
  const bound = bindDocumentMatches(revision);
  assert.ok(bound.status === 'bound', JSON.stringify(bound));
  const match = bound.matches.get(bill);
  const payable = revision.openItems?.find((item) => item.entityId === bill);
  const intake = revision.progressLinks?.find(
    (link) => link.targetHeaderType === delivery,
  );
  assert.ok(match && payable?.lines && intake);
  const measure = revision.progressMeasures?.find(
    (m) => m.id === intake.measureId,
  );
  assert.equal(measure?.sourceLineType, order + '_lines');
  assert.equal(measure?.sourceParentRelation, match.order.parentRelationId);
  // Read the effective Buying worklist. A progress link alone could just
  // as easily refer to a demand plan or to lines that never affect stock.
  const flows = itemFlowsOf(revision).filter(
    (flow) => flow.parentRelationId === match.order.parentRelationId,
  );
  assert.equal(flows.length, 1);
  const [plan] = flows;
  assert.ok(plan);
  assert.equal(plan.direction, 'supply');
  assert.equal(plan.quantityFieldId, match.order.quantityFieldId);
  assert.equal(
    revision.queries.find((q) => q.queryId === plan.lineQueryId)?.sourceEntity
      .targetId,
    order + '_lines',
  );
  const target = (relation: string) =>
    revision.relations.find((r) => r.relationId === relation)?.targetEntity
      .targetId;
  assert.equal(target(match.order.relationId), order + '_lines');
  assert.equal(
    target(ns + 'relation.custom_incoming_requests_supplier'),
    ns + 'entity.party',
  );
  assert.equal(target(payable.counterpartyRelationId), ns + 'entity.party');
  assert.deepEqual(measure?.cap, {
    kind: 'storedField',
    fieldId: match.order.quantityFieldId,
  });
  assert.equal(measure?.unitField, match.order.unitFieldId);
  assert.equal(payable.direction, 'payable');
  assert.equal(payable.side, 'debit');
  return {
    match,
    amount: payable.lines.amountFieldId,
    currency: payable.currencyFieldId,
  };
}
