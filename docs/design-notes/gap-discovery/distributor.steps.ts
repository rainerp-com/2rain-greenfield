/**
 * App 2 (distributor) authored as a tenant on main. Baseline: a fresh tenant
 * on the base application, so the first-party purchasing, inventory, sales,
 * receivables and price-list modules are the parts used; the steps below are
 * the deltas PaneFlow needs. PaneFlow is a test case only (rule 17).
 */
import { NS, type Json, type Step } from './lib.js';

const E = (l: string) => `${NS}:entity.custom_${l}`;
const F = (l: string) => `${NS}:field.custom_${l}`;
const O = (l: string) => `${NS}:operation.custom_${l}`;
const Q = (l: string) => `${NS}:query.custom_${l}`;
const fp = (kind: string, l: string) => `${NS}:${kind}.${l}`;
const money = { type: 'money', currency: { kind: 'stored', fieldLabel: 'Currency' } };
const cad = { type: 'money', currency: { kind: 'fixed', code: 'CAD' } };
const BALANCE = E('returnable_balance');
const MOVEMENT = E('returnable_movement');
const RTYPE = E('returnable_type');

export const distributorSteps: Step[] = [
  {
    id: 'D2a',
    title: 'Returnables: type (deposit), per-customer balance (lifecycle), movement log',
    patches: [
      {
        kind: 'changeSet',
        patches: [
          { kind: 'addRecordType', label: 'Returnable type', companyOwnership: 'tenantShared', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Unit deposit', ...cad }, { label: 'Asset class', type: 'choice', options: ['Pallet', 'Rack', 'Keg', 'Container'] }] },
          { kind: 'addLink', entity: RTYPE, label: 'Item', target: fp('entity', 'item') },
        ],
      },
      {
        kind: 'changeSet',
        patches: [
          {
            kind: 'addRecordType', label: 'Returnable balance', companyOwnership: 'entityOwned',
            fields: [
              { label: 'Name', type: 'text', required: true },
              { label: 'Currency', type: 'currency', required: true },
              { label: 'Issued', type: 'decimal', scale: 0 },
              { label: 'Returned', type: 'decimal', scale: 0 },
              { label: 'Forfeited', type: 'decimal', scale: 0 },
              { label: 'Deposit charged', ...money },
              { label: 'Deposit refunded', ...money },
            ],
          },
          { kind: 'addLink', entity: BALANCE, label: 'Customer', target: fp('entity', 'party'), required: true },
          { kind: 'addLink', entity: BALANCE, label: 'Returnable type', target: RTYPE, required: true },
          {
            kind: 'declareLifecycle', entity: BALANCE, initial: 'Open',
            states: [{ label: 'Open' }, { label: 'Awaiting refund', role: 'attention' }, { label: 'Closed', role: 'success' }],
            transitions: [{ label: 'All back', from: 'Open', to: 'Awaiting refund' }, { label: 'Refunded', from: 'Awaiting refund', to: 'Closed' }, { label: 'Close out', from: 'Open', to: 'Closed' }],
          },
        ],
      },
      {
        kind: 'changeSet',
        patches: [
          { kind: 'addRecordType', label: 'Returnable movement', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Kind', type: 'choice', options: ['Issue', 'Return', 'Forfeit', 'Refund'] }, { label: 'Quantity', type: 'decimal', scale: 0 }, { label: 'Currency', type: 'currency', required: true }, { label: 'Amount', ...money }] },
          { kind: 'addLink', entity: MOVEMENT, label: 'Balance', target: BALANCE, required: true },
          { kind: 'addLink', entity: MOVEMENT, label: 'Shipment', target: fp('entity', 'shipment') },
        ],
      },
    ],
  },
  {
    id: 'D2a2',
    title: 'Movement linked to the shipment it came from (link target = first-party shipment)',
    patches: [
      {
        kind: 'changeSet',
        patches: [
          { kind: 'addRecordType', label: 'Shipment returnables', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }] },
          { kind: 'addLink', entity: E('shipment_returnables'), label: 'Shipment', target: fp('entity', 'shipment') },
        ],
      },
    ],
  },
  {
    id: 'D2b',
    title: 'Link from the first-party sales order to a returnable type',
    patches: [{ kind: 'addLink', entity: fp('entity', 'sales_order'), label: 'Returnable', target: RTYPE }],
  },
  {
    id: 'D2c',
    title: 'Deposit lines on the first-party sales order (a second line table)',
    patches: [{ kind: 'addLineTable', entity: fp('entity', 'sales_order'), label: 'Deposits', fields: [{ label: 'Description', type: 'text' }, { label: 'Amount', ...cad }] }],
  },
  {
    id: 'D2d',
    title: 'A deposit note field on the first-party invoice',
    patches: [{ kind: 'addField', entity: fp('entity', 'customer_invoice'), field: { label: 'Deposit note', type: 'text' }, screens: 'record' }],
  },
  {
    id: 'D2e',
    title: 'Workflow: shipment posted -> issue returnables and charge the deposit',
    patches: [
      {
        kind: 'saveWorkflow',
        workflow: {
          schemaVersion: 'v6', workflowId: 'charge-returnable-deposit',
          trigger: { kind: 'recordTransitioned', triggerVersion: 'v1', recordTypeId: fp('entity', 'shipment'), toStateId: fp('state', 'shipment_posted') },
          bodyDigest: 'e'.repeat(64),
          grants: { operations: [O('returnable_movement_create'), fp('operation', 'customer_invoice_line_create')], queries: [fp('query', 'shipment_get')] },
        },
      },
    ],
  },
  {
    id: 'D2f',
    title: 'Workflow: a movement is recorded -> update the balance counts (guest code, no money)',
    patches: [
      {
        kind: 'saveWorkflow',
        workflow: {
          schemaVersion: 'v6', workflowId: 'returnable-balance-counts',
          trigger: { kind: 'recordCreated', triggerVersion: 'v1', recordTypeId: MOVEMENT },
          bodyDigest: 'f'.repeat(64),
          grants: { operations: [O('returnable_balance_update')], queries: [Q('returnable_movement_get'), Q('returnable_balance_get')] },
        },
      },
    ],
  },
  {
    id: 'D3a',
    title: 'Price list entry effective dates (valid from / to)',
    patches: [{ kind: 'addField', entity: fp('entity', 'price_list_entry'), field: { label: 'Valid from', type: 'date' }, screens: 'record' }],
  },
  {
    id: 'D3b',
    title: 'Customer price group on the party (choice)',
    patches: [{ kind: 'addField', entity: fp('entity', 'party'), field: { label: 'Price group', type: 'choice', options: ['Retail', 'Wholesale', 'Contractor'] }, screens: 'record' }],
  },
  {
    id: 'D4a',
    title: 'Lots: a lot record with expiry, linked to the item',
    patches: [
      {
        kind: 'changeSet',
        patches: [
          { kind: 'addRecordType', label: 'Lot', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Expiry', type: 'date' }] },
          { kind: 'addLink', entity: E('lot'), label: 'Item', target: fp('entity', 'item'), required: true },
        ],
      },
    ],
  },
  {
    id: 'D4b',
    title: 'Lot on the first-party goods receipt line (stock by lot)',
    patches: [{ kind: 'addLink', entity: fp('entity', 'goods_receipt_line'), label: 'Lot', target: E('lot') }],
  },
  {
    id: 'D5a',
    title: 'Over-receipt tolerance percent on the first-party purchase order',
    patches: [{ kind: 'addField', entity: fp('entity', 'purchase_order'), field: { label: 'Over-receipt tolerance', type: 'decimal', scale: 2 }, screens: 'record' }],
  },
  {
    id: 'D5b',
    title: 'Over-receipt rule on the first-party receipt line (validation reading the PO line)',
    patches: [
      {
        kind: 'addValidation',
        rule: {
          kind: 'validationRule', schemaVersion: 'v6',
          ruleId: `${NS}:rule.custom_goods_receipt_line_tolerance`,
          targetId: fp('entity', 'goods_receipt_line'),
          boundOperationIds: [fp('operation', 'goods_receipt_line_create'), fp('operation', 'goods_receipt_line_update')],
          trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
          absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
          effect: 'refuse', existingRecords: 'grandfather',
          message: 'Receipt exceeds the ordered quantity.',
          fieldAnchors: [fp('field', 'goods_receipt_line_quantity')],
          predicate: { kind: 'comparison', schemaVersion: 'v6', operator: 'lessThanOrEqual', left: { kind: 'field', schemaVersion: 'v6', fieldId: fp('field', 'goods_receipt_line_quantity'), select: 'value' }, right: { kind: 'path', schemaVersion: 'v6', fieldId: fp('field', 'purchase_order_line_ordered_quantity'), relationIds: [fp('relation', 'goods_receipt_line_order_line')] } },
        },
      },
    ],
  },
  {
    id: 'D5c',
    title: 'Same rule with a literal bound (isolates first-party target from the path read)',
    patches: [
      {
        kind: 'addValidation',
        rule: {
          kind: 'validationRule', schemaVersion: 'v6',
          ruleId: `${NS}:rule.custom_goods_receipt_line_cap`,
          targetId: fp('entity', 'goods_receipt_line'),
          boundOperationIds: [fp('operation', 'goods_receipt_line_create'), fp('operation', 'goods_receipt_line_update')],
          trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
          absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
          effect: 'refuse', existingRecords: 'grandfather',
          message: 'Receipt quantity too large.',
          fieldAnchors: [fp('field', 'goods_receipt_line_quantity')],
          predicate: { kind: 'comparison', schemaVersion: 'v6', operator: 'lessThanOrEqual', left: { kind: 'field', schemaVersion: 'v6', fieldId: fp('field', 'goods_receipt_line_quantity'), select: 'value' }, right: { kind: 'literal', schemaVersion: 'v6', scalar: { kind: 'decimal', value: '100000', precision: 38, scale: 18, currency: null, unit: null } } },
        },
      },
    ],
  },
];

export const distributorEdits: Step[] = [
  {
    id: 'DB1',
    title: 'Balance "Issued" = sum of movements of kind Issue (a filtered rollup)',
    edit: (a: Json) => {
      a.rollups = [...(a.rollups ?? []), { schemaVersion: 'v6', fieldId: F('returnable_balance_issued_total'), entityId: BALANCE, label: 'Issued total', relationId: `${NS}:relation.custom_returnable_movement_balance`, operator: 'sum', aggregandFieldId: F('returnable_movement_quantity'), maximumLines: 1000, materialize: 'onRead', where: { fieldId: F('returnable_movement_kind'), equals: 'Issue' } }];
    },
  },
  {
    id: 'DB2',
    title: 'Balance total = sum of ALL movements (unfiltered rollup over a reference link)',
    edit: (a: Json) => {
      a.rollups = [...(a.rollups ?? []), { schemaVersion: 'v6', fieldId: F('returnable_balance_movement_total'), entityId: BALANCE, label: 'Movement total', relationId: `${NS}:relation.custom_returnable_movement_balance`, operator: 'sum', aggregandFieldId: F('returnable_movement_quantity'), maximumLines: 1000, materialize: 'onRead' }];
    },
  },
];
