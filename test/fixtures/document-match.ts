/**
 * P2P-1: two unrelated tenant-built document families for the match rule,
 * built with the same Customize members a business uses (design read
 * amendment 2: one is sales-side). Each has an order with priced lines, a
 * delivery whose lines name an order line, and a charging document (an open
 * item with lines) whose lines name an order line and a delivery line. The
 * progress measure and link the delivery source names are added as data, as
 * X31's fixture does. Nothing here is code under packages/.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import * as customization from '../../packages/customization/src/index.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Authored = Record<string, any>;

export interface MatchVocabulary {
  readonly party: string;
  readonly order: string;
  readonly delivery: string;
  readonly charge: string;
  readonly direction: 'receivable' | 'payable';
}

/** A fabricator buying steel: purchasing-shaped, payable. */
export const MILL: MatchVocabulary = {
  party: 'Mill',
  order: 'Material request',
  delivery: 'Yard intake',
  charge: 'Mill bill',
  direction: 'payable',
};
/** A distributor selling: sales-shaped, receivable. */
export const SHOP: MatchVocabulary = {
  party: 'Client',
  order: 'Client order',
  delivery: 'Dispatch',
  charge: 'Client invoice',
  direction: 'receivable',
};

const NS = 'northstar.app';
const local = (label: string) =>
  'custom_' + label.toLowerCase().replaceAll(' ', '_');
export const ids = (v: MatchVocabulary) => {
  const e = (label: string) => `${NS}:entity.${local(label)}`;
  const f = (label: string, name: string) =>
    `${NS}:field.${local(label)}_${name}`;
  const r = (label: string, name: string) =>
    `${NS}:relation.${local(label)}_${name}`;
  const lines = (label: string) => `${label} lines`;
  return {
    party: e(v.party),
    order: e(v.order),
    orderLines: e(v.order) + '_lines',
    delivery: e(v.delivery),
    deliveryLines: e(v.delivery) + '_lines',
    charge: e(v.charge),
    chargeLines: e(v.charge) + '_lines',
    orderField: (name: string) => f(lines(v.order), name),
    orderCurrency: f(v.order, 'currency'),
    orderParent: r(lines(v.order), 'parent'),
    deliveryField: (name: string) => f(lines(v.delivery), name),
    deliveryCurrency: f(v.delivery, 'currency'),
    deliveryParent: r(lines(v.delivery), 'parent'),
    chargeField: (name: string) => f(lines(v.charge), name),
    chargeHeader: (name: string) => f(v.charge, name),
    chargeParent: r(lines(v.charge), 'parent'),
    chargeOrderLine: r(lines(v.charge), 'order_line'),
    chargeDeliveryLine: r(lines(v.charge), 'delivery_line'),
    measure: `${NS}:measure.${local(v.delivery)}_delivered`,
    link: `${NS}:link.${local(v.charge)}_delivered`,
    issue: `${NS}:transition.${local(v.charge)}_issue`,
    void: `${NS}:transition.${local(v.charge)}_void`,
    state: (name: string) => `${NS}:state.${local(v.charge)}_${name}`,
  };
};

const money = {
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
};

export function matchPatches(v: MatchVocabulary): unknown[] {
  const id = ids(v);
  const header = (label: string, extra: unknown[] = []) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
      ...extra,
    ],
  });
  return [
    {
      kind: 'addRecordType',
      label: v.party,
      companyOwnership: 'tenantShared',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    header(v.order),
    {
      kind: 'addLineTable',
      entity: id.order,
      label: 'Lines',
      fields: [
        { label: 'Quantity', type: 'decimal', scale: 4 },
        { label: 'Unit price', type: 'decimal', scale: 4 },
        { label: 'Discount', type: 'decimal', scale: 2 },
        { label: 'Unit', type: 'text' },
      ],
    },
    header(v.delivery),
    {
      kind: 'addLineTable',
      entity: id.delivery,
      label: 'Lines',
      fields: [
        { label: 'Quantity', type: 'decimal', scale: 4 },
        { label: 'Unit cost', type: 'decimal', scale: 4 },
        { label: 'Unit', type: 'text' },
      ],
    },
    header(v.charge, [
      { label: 'Number', type: 'text' },
      { label: 'Document date', type: 'date' },
      ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({
        label,
        ...money,
      })),
    ]),
    {
      kind: 'declareLifecycle',
      entity: id.charge,
      initial: 'Draft',
      states: [
        { label: 'Draft' },
        { label: 'Open' },
        { label: 'Partially settled' },
        { label: 'Settled' },
        { label: 'Void' },
      ],
      transitions: [
        { label: 'Issue', from: 'Draft', to: 'Open' },
        { label: 'Void', from: 'Open', to: 'Void' },
      ],
    },
    {
      kind: 'addLineTable',
      entity: id.charge,
      label: 'Lines',
      fields: [
        { label: 'Quantity', type: 'decimal', scale: 4 },
        { label: 'Unit price', type: 'decimal', scale: 4 },
        { label: 'Discount', type: 'decimal', scale: 2 },
        { label: 'Unit', type: 'text' },
        { label: 'Class', type: 'text' },
        // A class as a choice, and a decimal the binder must not take for
        // a price once a derived value computes it (P2P-1 review 5).
        {
          label: 'Kind',
          type: 'choice',
          options: ['Goods', 'Service', 'Freight'],
        },
        { label: 'Net price', type: 'decimal', scale: 4 },
        { label: 'Amount', ...money },
      ],
    },
    {
      kind: 'addLink',
      entity: id.charge,
      label: v.party,
      target: id.party,
      required: true,
    },
    {
      kind: 'addLink',
      entity: id.chargeLines,
      label: 'Order line',
      target: id.orderLines,
      required: true,
    },
    {
      kind: 'addLink',
      entity: id.chargeLines,
      label: 'Delivery line',
      target: id.deliveryLines,
      required: true,
    },
    {
      kind: 'declareOpenItem',
      entity: id.charge,
      direction: v.direction,
      side: 'debit',
      counterparty: `${NS}:relation.${local(v.charge)}_${local(v.party).slice('custom_'.length)}`,
      currencyField: id.chargeHeader('currency'),
      numberField: id.chargeHeader('number'),
      subtotalField: id.chargeHeader('subtotal'),
      totalField: id.chargeHeader('total'),
      appliedField: id.chargeHeader('applied'),
      balanceField: id.chargeHeader('balance'),
      lines: {
        relation: id.chargeParent,
        amountField: id.chargeField('amount'),
      },
      states: {
        draft: id.state('draft'),
        open: id.state('open'),
        partiallySettled: id.state('partially_settled'),
        settled: id.state('settled'),
        void: id.state('void'),
      },
      issue: id.issue,
      void: id.void,
      numbering: { prefix: 'DOC' },
    },
  ];
}

export function matchCustomized(
  v: MatchVocabulary,
  extra: readonly unknown[] = [],
): { authored: Authored; bindings: readonly unknown[] } {
  const base = JSON.parse(
    readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
  ) as Record<string, unknown>;
  const result = customization.applyCustomizationPatches(
    base,
    [...matchPatches(v), ...extra].map((patch) =>
      customization.CustomizationPatchSchema.parse(patch),
    ),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return {
    authored: result.authored as Authored,
    bindings: result.permissionBindings,
  };
}

/** The progress measure and link a delivery source names, as data (X31). */
export function withDeliveryProgress(
  authored: Authored,
  v: MatchVocabulary,
): Authored {
  const id = ids(v);
  authored.progressMeasures = [
    {
      id: id.measure,
      sourceLineType: id.deliveryLines,
      sourceParentRelation: id.deliveryParent,
      unitField: id.deliveryField('unit'),
      cap: { kind: 'storedField', fieldId: id.deliveryField('quantity') },
    },
  ];
  authored.progressLinks = [
    {
      id: id.link,
      measureId: id.measure,
      targetHeaderType: id.charge,
      targetLineType: id.chargeLines,
      lineParentRelation: id.chargeParent,
      sourceRelation: id.chargeDeliveryLine,
      quantityField: id.chargeField('quantity'),
      unitField: id.chargeField('unit'),
      applyTransition: id.issue,
      undoTransition: id.void,
    },
  ];
  return authored;
}

/** The transition permission on the charging type that issues it. */
export function issuePermission(authored: Authored, v: MatchVocabulary) {
  const id = ids(v);
  const permission = (authored.permissions as Authored[]).find(
    (p) => p.action === 'transition' && p.resource.targetId === id.charge,
  );
  assert.ok(permission, 'the charging type has a transition permission');
  return String(permission.permissionId);
}

/** A full match declaration on the vocabulary's charging document. */
export function matchDeclaration(
  authored: Authored,
  v: MatchVocabulary,
  overrides: Authored = {},
): Authored {
  const id = ids(v);
  return {
    schemaVersion: 'v6',
    matchId: `${NS}:match.${local(v.charge)}`,
    version: 1,
    entityId: id.charge,
    line: {
      quantityFieldId: id.chargeField('quantity'),
      unitPriceFieldId: id.chargeField('unit_price'),
      discountFieldId: id.chargeField('discount'),
      classFieldId: id.chargeField('class'),
      unitFieldId: id.chargeField('unit'),
    },
    order: {
      relationId: id.chargeOrderLine,
      unitPriceFieldId: id.orderField('unit_price'),
      discountFieldId: id.orderField('discount'),
      quantityFieldId: id.orderField('quantity'),
      unitFieldId: id.orderField('unit'),
      parentRelationId: id.orderParent,
      currencyFieldId: id.orderCurrency,
    },
    delivery: {
      progressLinkId: id.link,
      unitCostFieldId: id.deliveryField('unit_cost'),
      currencyFieldId: id.deliveryCurrency,
    },
    priceBasis: 'deliveryCostElseOrder',
    twoWayClasses: ['service', 'freight'],
    toleranceSettingId: `${NS}:setting.${local(v.charge)}_match_tolerance`,
    deciderPermissionId: issuePermission(authored, v),
    ...overrides,
  };
}
