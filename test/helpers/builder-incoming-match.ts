import assert from 'node:assert/strict';
import {
  normalizeApplicationPackage,
  bindDocumentMatches,
  itemFlowsOf,
  type V6AuthoredApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  CustomizationPatchSchema,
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
const orderLink = ns + 'relation.custom_supplier_bill_lines_request';
const change = (value: unknown) =>
  preparePatchForRecording(CustomizationPatchSchema.parse(value));

// Reuse the payable definition, adding the quantity and rate the bill charges
// and the link to the source. Keep the declaration path all the way through.
function supplierBill(consumeDelivery: boolean) {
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
        target: order + '_lines',
        required: true,
      },
      ...(consumeDelivery
        ? [
            {
              kind: 'addLink',
              entity: bill + '_lines',
              label: 'Delivery',
              target: delivery + '_lines',
              required: true,
            },
          ]
        : []),
      {
        ...lifecycle,
        ...(consumeDelivery && {
          progress: {
            sourceLink: ns + 'relation.custom_supplier_bill_lines_delivery',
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
    line: {
      quantityFieldId: billField('billed'),
      unitPriceFieldId: billField('price'),
      unitFieldId: billField('unit'),
    },
    order: {
      relationId: orderLink,
      quantityFieldId: requestField('expected'),
      unitPriceFieldId: requestField('unit_rate'),
      unitFieldId: requestField('unit'),
      parentRelationId: ns + 'relation.custom_incoming_requests_lines_parent',
      currencyFieldId: ns + 'field.custom_incoming_requests_currency',
    },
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
