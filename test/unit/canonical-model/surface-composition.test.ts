import { ordersDesign as composedApplicationDefinition } from '../../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CanonicalModelError,
  normalizeApplicationPackage,
  SurfaceCompositionSchema,
} from '../../../packages/canonical-model/src/index.js';
import { validateSurfaceCompositions } from '../../../packages/canonical-model/src/surface-composition.js';

// ORDER-PARITY increment B: record alerts and progression, multi-row Tasks
// (`rows`, `perRow`, `each`) and record columns and links naming a relation of
// their record. The frozen design is normalized once; each refusal
// mutates a copy of one composition and asks the composition validator alone,
// so every rule is judged by name without normalizing the application again.

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const ns = 'northstar.app';
const id = (kind: string, local: string) => `${ns}:${kind}.${local}`;
const normalized = normalizeApplicationPackage(
  composedApplicationDefinition() as never,
) as unknown as Json;

function composition(model: Json, surface: string): Json {
  const found = (model.surfaces as Json[]).find(
    (value) => value.surfaceId === id('surface', surface),
  );
  assert.ok(found?.composition, surface);
  return found.composition as Json;
}
function action(value: Json, local: string): Json {
  const found = (value.actions as Json[]).find(
    (candidate) => candidate.actionId === id('action', local),
  );
  assert.ok(found, local);
  return found;
}
/** The validator's named refusal of one mutated copy of the application. */
function refused(surface: string, mutate: (value: Json, model: Json) => void) {
  const model = structuredClone(normalized);
  mutate(composition(model, surface), model);
  try {
    validateSurfaceCompositions(model as never);
  } catch (error) {
    assert.ok(error instanceof CanonicalModelError, String(error));
    return error.diagnostics.map((diagnostic) => diagnostic.rule).join(' ');
  }
  assert.fail('the declaration was accepted');
}
/**
 * COMPOSITION-BOUNDS-RAISE (ADR-0070, owner ruling 2026-10-05, "raise it"): the
 * composition bounds raised for parity, as literals so a silent move reds here.
 * Measured need on 2026-10-05 across INTEGRATION and its pending leaves: 34
 * page fields and 16 page actions (over 30 and 12), 11 steps in one Task (over
 * 5), and 8 of 8 datasets, 6 of 6 header facts, 12 of 12 List columns used.
 */
const COMPOSITION_BOUNDS = Object.freeze({
  actions: 24,
  children: 12,
  facts: 8,
  fields: 48,
  listColumns: 16,
  steps: 12,
});
/** Appends copies of existing members, each with a fresh id, until `count`. */
function padMembers(
  members: Json[],
  count: number,
  idKey: string,
  eligible: (member: Json) => boolean = () => true,
): void {
  const sources = members.filter(eligible);
  for (let index = 0; members.length < count; index += 1) {
    const copy = structuredClone(sources[index % sources.length]!);
    copy[idKey] = String(copy[idKey]).replace(/([^.]*)$/u, `pad${index}_$1`);
    if ('orderKey' in copy) copy.orderKey = 9_000 + index;
    members.push(copy);
  }
}

const condition = (
  value: Json,
  operator = 'equals',
  compare: unknown = 'x',
) => ({
  value,
  operator,
  compare,
});
const record = (field: string) => ({ source: 'record', field });
const selected = (field: string, datasetId?: string) => ({
  source: 'selected',
  field,
  ...(datasetId ? { datasetId } : {}),
});

test('APPROVAL-PO arguments are scalar capability members, never a generic record mutation or nested object', () => {
  const purchase = composition(normalized, 'purchase_order_detail');
  const place = action(purchase, 'place_order');
  assert.ok(
    (place.steps[0].bindings as Json[]).some(
      (binding) =>
        binding.path.join('.') ===
        'arguments.northstar.app:field.purchase_order_supplier_reference',
    ),
  );
  validateSurfaceCompositions(structuredClone(normalized) as never);
  for (const path of [
    ['arguments'],
    ['arguments', 'supplierReference', 'nested'],
  ])
    assert.match(
      refused('purchase_order_detail', (value) => {
        const step = action(value, 'place_order').steps[0];
        (step.bindings as Json[]).find(
          (binding) => binding.path[0] === 'arguments',
        )!.path = path;
      }),
      /capability arguments require a registered effect and one scalar member/u,
    );
  assert.match(
    refused('purchase_order_detail', (value) => {
      action(value, 'place_order').steps[0].operation.targetId = id(
        'operation',
        'purchase_order_update',
      );
    }),
    /capability arguments require a registered effect and one scalar member/u,
  );
});

test('Place order can bind the supplier reference only when its generic move declares that argument', () => {
  const model = structuredClone(normalized);
  const field = id('field', 'purchase_order_supplier_reference');
  const transitionId = id('transition', 'purchase_order_release');
  const permission = id('permission', 'purchase_order_release');
  const operation = (model.operations as Json[]).find(
    (op) => op.operationId === id('operation', 'purchase_order_release'),
  )!;
  operation.effect = {
    kind: 'transitionStateEffect',
    schemaVersion: 'v6',
    transition: {
      kind: 'transitionReference',
      schemaVersion: 'v6',
      targetId: transitionId,
    },
  };
  const transition = (model.stateMachines as Json[])
    .flatMap((machine) => machine.transitions as Json[])
    .find((t) => t.transitionId === transitionId)!;
  delete transition.argumentFields;
  transition.approval = {
    kind: 'moveApproval',
    schemaVersion: 'v6',
    decider: {
      kind: 'permissionReference',
      schemaVersion: 'v6',
      targetId: permission,
    },
    argumentFields: [
      { kind: 'fieldReference', schemaVersion: 'v6', targetId: field },
    ],
  };
  const step = action(
    composition(model, 'purchase_order_detail'),
    'place_order',
  ).steps[0];
  const argument = (step.bindings as Json[]).find(
    (binding) => binding.path[0] === 'arguments',
  )!;
  argument.path = ['arguments', field];
  validateSurfaceCompositions(model as never);
  transition.argumentFields = transition.approval.argumentFields;
  delete transition.approval;
  validateSurfaceCompositions(model as never);
  argument.path = ['arguments', id('field', 'purchase_order_number')];
  assert.throws(
    () => validateSurfaceCompositions(model as never),
    CanonicalModelError,
  );
});

// Was "stays inside the existing twelve-action composition bound" and pinned
// 13 actions as refused. COMPOSITION-BOUNDS-RAISE (ADR-0070, owner ruling
// 2026-10-05) moves that bound to 24, because the parity leaves together put 16
// actions on this page; the exact edge is pinned by the boundary test below.
test('APPROVAL-PO stays inside the composition action bound', () => {
  const purchase = composition(normalized, 'purchase_order_detail');
  assert.ok(purchase.actions.length <= COMPOSITION_BOUNDS.actions);
  assert.equal(SurfaceCompositionSchema.safeParse(purchase).success, true);
  const padded = structuredClone(purchase);
  padMembers(padded.actions, COMPOSITION_BOUNDS.actions + 1, 'actionId');
  assert.equal(SurfaceCompositionSchema.safeParse(padded).success, false);
});

test('the pages of the frozen design declare alerts, progression, multi-row Tasks and a related order, and validate', () => {
  validateSurfaceCompositions(structuredClone(normalized) as never);
  const sales = composition(normalized, 'sales_order_detail');
  assert.deepEqual(
    (sales.presentation.alerts as Json[]).map((alert) => [
      alert.label,
      alert.datasetId,
      alert.columnId,
    ]),
    [
      [
        'Fulfillment exception',
        id('dataset', 'fulfillment_lines'),
        id('column', 'short'),
      ],
    ],
  );
  assert.deepEqual(
    (sales.presentation.progression.steps as Json[]).map((step) => step.label),
    ['Draft', 'Fulfillment', 'Invoicing', 'Closed'],
  );
  const purchase = composition(normalized, 'purchase_order_detail');
  assert.deepEqual(
    (purchase.presentation.progression.steps as Json[]).map(
      (step) => step.label,
    ),
    // PAYABLES: billing follows receiving, needing attention while anything
    // received is not yet billed.
    ['Draft', 'Released', 'Receiving', 'Billing', 'Closed'],
  );
  assert.deepEqual(purchase.presentation.progression.next, [
    { action: id('action', 'place_order') },
    { action: id('action', 'receive_lines_known') },
    { action: id('action', 'bill_received') },
    {
      operation: {
        kind: 'operationReference',
        schemaVersion: 'v6',
        targetId: id('operation', 'purchase_order_close'),
      },
    },
  ]);
  // One receipt, a line per row given a quantity, then the post.
  const truck = action(purchase, 'receive_lines_known');
  assert.equal(truck.rows.datasetId, id('dataset', 'purchasing_lines'));
  assert.equal(truck.rows.fillLabel, 'Fill open quantities');
  assert.deepEqual(
    (truck.steps as Json[]).map((step) => [
      step.operation.targetId,
      step.each ?? false,
    ]),
    [
      [id('operation', 'goods_receipt_create'), false],
      [id('operation', 'goods_receipt_line_create'), true],
      [id('operation', 'goods_receipt_post'), false],
    ],
  );
  assert.deepEqual(
    (truck.inputs as Json[])
      .filter((input) => input.perRow)
      .map((input) => input.inputId),
    [
      id('input', 'receive_lines_quantity'),
      // LOT-SERIAL-2: the lots or serial numbers of a followed item.
      id('input', 'receive_lines_numbers'),
      id('input', 'receive_lines_unit'),
      id('input', 'receive_lines_cost'),
    ],
  );
  const reverse = action(purchase, 'reverse_receipt');
  assert.equal(reverse.datasetId, id('dataset', 'purchasing_receipts'));
  assert.equal(
    reverse.rows.datasetId,
    id('dataset', 'purchasing_receipt_lines'),
  );
  const invoice = composition(normalized, 'customer_invoice_detail');
  assert.equal(
    (invoice.fields as Json[]).find(
      (column) => column.columnId === id('column', 'invoice_order'),
    )?.field,
    id('relation', 'customer_invoice_order'),
  );
  assert.deepEqual(action(invoice, 'invoice_open_order').navigate.record, {
    source: 'record',
    field: id('relation', 'customer_invoice_order'),
  });
});

test('an alert reads a stated column of a declared dataset and names its rows by a primary column', () => {
  const alert = (value: Json) => value.presentation.alerts[0] as Json;
  assert.match(
    refused('sales_order_detail', (value) => {
      alert(value).datasetId = id('dataset', 'missing');
    }),
    /an alert reads a stated column of a declared dataset/u,
  );
  assert.match(
    refused('sales_order_detail', (value) => {
      alert(value).columnId = id('column', 'missing');
    }),
    /an alert reads a stated column of a declared dataset/u,
  );
  // The item column is a label read through the item's get, not a figure.
  assert.match(
    refused('sales_order_detail', (value) => {
      alert(value).columnId = id('column', 'item');
    }),
    /an alert reads a stated column of a declared dataset/u,
  );
  // Shipments declare no column hierarchy, so no row can be named.
  assert.match(
    refused('sales_order_detail', (value) => {
      Object.assign(alert(value), {
        datasetId: id('dataset', 'order_shipments'),
        columnId: id('column', 'shipment'),
      });
    }),
    /an alert names its rows by a primary column/u,
  );
  assert.match(
    refused('sales_order_detail', (value) => {
      value.presentation.alerts.push({ ...alert(value), label: 'Again' });
    }),
    /composition identities must be unique/u,
  );
  // At most three banners; unknown keys fail the closed schema.
  const sales = composition(normalized, 'sales_order_detail');
  const parsed = (mutate: (value: Json) => void) => {
    const value = structuredClone(sales);
    mutate(value);
    return SurfaceCompositionSchema.safeParse(value).success;
  };
  assert.equal(
    parsed(() => {}),
    true,
  );
  assert.equal(
    parsed((value) => {
      value.presentation.alerts = Array.from({ length: 4 }, () => alert(value));
    }),
    false,
  );
  assert.equal(
    parsed((value) => {
      alert(value).when = [];
    }),
    false,
  );
});

test('a progression reads the record, lists declared documents and offers record tasks or operations on this record', () => {
  const step = (value: Json, index: number) =>
    value.presentation.progression.steps[index] as Json;
  assert.match(
    refused('sales_order_detail', (value) => {
      Object.assign(step(value, 3), { current: [], complete: [] });
    }),
    /a progression step declares when it is current or complete/u,
  );
  for (const read of [
    selected(id('field', 'sales_order_line_item_id')),
    record(id('field', 'missing')),
    { source: 'literal', value: 'x' },
  ])
    assert.match(
      refused('sales_order_detail', (value) => {
        step(value, 0).current = [condition(read)];
      }),
      /progression conditions read record values/u,
      JSON.stringify(read),
    );
  assert.match(
    refused('sales_order_detail', (value) => {
      step(value, 1).stopped = [condition(selected('recordId'))];
    }),
    /progression conditions read record values/u,
  );
  assert.match(
    refused('sales_order_detail', (value) => {
      step(value, 1).documents = id('dataset', 'missing');
    }),
    /progression documents are a declared dataset/u,
  );
  assert.match(
    refused('sales_order_detail', (value) => {
      step(value, 2).label = step(value, 1).label;
    }),
    /composition identities must be unique/u,
  );
  // Reserving is a line's Task, not the record's.
  for (const next of [
    { action: id('action', 'reserve_stock') },
    { action: id('action', 'missing') },
  ])
    assert.match(
      refused('sales_order_detail', (value) => {
        value.presentation.progression.next = [next];
      }),
      /a next action is a record task of this composition/u,
    );
  // Posting a receipt acts on a receipt, not on this order.
  assert.match(
    refused('sales_order_detail', (value) => {
      value.presentation.progression.next = [
        {
          operation: {
            kind: 'operationReference',
            schemaVersion: 'v6',
            targetId: id('operation', 'goods_receipt_post'),
          },
        },
      ];
    }),
    /a next operation acts on the record this page shows/u,
  );
  assert.match(
    refused('sales_order_detail', (value) => {
      const [first] = value.presentation.progression.next as Json[];
      value.presentation.progression.next = [first, first];
    }),
    /composition identities must be unique/u,
  );
  const sales = composition(normalized, 'sales_order_detail');
  const parsed = (mutate: (value: Json) => void) => {
    const value = structuredClone(sales);
    mutate(value);
    return SurfaceCompositionSchema.safeParse(value).success;
  };
  // Two to twelve steps (LINE-ROWS-1: one per lifecycle state), at most six
  // next entries, a closed step shape.
  assert.equal(
    parsed((value) => {
      value.presentation.progression.steps.splice(1);
    }),
    false,
  );
  assert.equal(
    parsed((value) => {
      value.presentation.progression.steps = Array.from({ length: 13 }, () =>
        step(value, 0),
      );
    }),
    false,
  );
  assert.equal(
    parsed((value) => {
      value.presentation.progression.steps = Array.from({ length: 12 }, () =>
        step(value, 0),
      );
    }),
    true,
  );
  assert.equal(
    parsed((value) => {
      value.presentation.progression.next = Array.from({ length: 7 }, () => ({
        action: id('action', 'invoice_shipped'),
      }));
    }),
    false,
  );
  assert.equal(
    parsed((value) => {
      step(value, 0).summary = 'Draft';
    }),
    false,
  );
  assert.equal(
    parsed((value) => {
      step(value, 0).stopped = [];
    }),
    false,
  );
});

test('a multi-row Task declares its rows, reads each row only in a per-row step and fills only from its rows', () => {
  const truck = (value: Json) => action(value, 'receive_lines_known');
  const reverse = (value: Json) => action(value, 'reverse_receipt');
  const perRow = (value: Json, local: string) =>
    (truck(value).inputs as Json[]).find(
      (input) => input.inputId === id('input', `receive_lines_${local}`),
    )!;
  // Without rows, neither per-row steps nor per-row inputs mean anything.
  assert.match(
    refused('purchase_order_detail', (value) => {
      delete truck(value).rows;
    }),
    /per-row inputs require declared task rows/u,
  );
  assert.match(
    refused('purchase_order_detail', (value) => {
      delete reverse(value).rows;
    }),
    /per-row steps require declared task rows/u,
  );
  assert.match(
    refused('purchase_order_detail', (value) => {
      for (const step of truck(value).steps as Json[]) delete step.each;
    }),
    /task rows require a per-row step|a per-row input is bound only in a per-row step/u,
  );
  // A row's quantity is bound where the rows run, never in the header.
  const notes = (value: Json) =>
    ((truck(value).steps as Json[])[0]!.bindings as Json[]).find(
      (binding) => binding.path[1] === id('field', 'goods_receipt_notes'),
    )!;
  assert.match(
    refused('purchase_order_detail', (value) => {
      notes(value).value = {
        source: 'input',
        inputId: id('input', 'receive_lines_quantity'),
      };
    }),
    /a per-row input is bound only in a per-row step/u,
  );
  assert.match(
    refused('purchase_order_detail', (value) => {
      notes(value).value = selected(
        id('field', 'purchase_order_line_line_number'),
        id('dataset', 'purchasing_lines'),
      );
    }),
    /a task row is read only in a per-row step/u,
  );
  // The post reads the header's read-back; a row's read-back is its own.
  assert.match(
    refused('purchase_order_detail', (value) => {
      const steps = truck(value).steps as Json[];
      const post = steps[2]!;
      (post.bindings as Json[])[0]!.value = {
        source: 'step',
        stepId: steps[1]!.stepId,
        field: 'recordId',
      };
    }),
    /no step reads the read-back of a per-row step/u,
  );
  for (const datasetId of [
    // The receipt the reversal is started from is its selection, not rows.
    id('dataset', 'purchasing_receipts'),
    id('dataset', 'missing'),
  ])
    assert.match(
      refused('purchase_order_detail', (value) => {
        reverse(value).rows.datasetId = datasetId;
      }),
      /task rows are a dataset of the record or of the selected row/u,
      datasetId,
    );
  // A receipt's lines belong to a selected receipt this record Task lacks.
  assert.match(
    refused('purchase_order_detail', (value) => {
      truck(value).rows.datasetId = id('dataset', 'purchasing_receipt_lines');
    }),
    /task rows are a dataset of the record or of the selected row|a per-row input fills from a column of its row|derived inputs require/u,
  );
  assert.match(
    refused('purchase_order_detail', (value) => {
      truck(value).rows.conditions = [
        condition(selected('recordId', id('dataset', 'purchasing_receipts'))),
      ];
    }),
    /row conditions read the row or the record/u,
  );
  assert.match(
    refused('purchase_order_detail', (value) => {
      Object.assign(perRow(value, 'cost'), {
        type: 'reference',
        query: {
          kind: 'queryReference',
          schemaVersion: 'v6',
          targetId: id('query', 'location_list'),
        },
        labelField: {
          kind: 'fieldReference',
          schemaVersion: 'v6',
          targetId: id('field', 'location_name'),
        },
      });
    }),
    /per-row inputs are typed quantities or text, or derived from their row/u,
  );
  assert.match(
    refused('purchase_order_detail', (value) => {
      perRow(value, 'cost').presentation = { kind: 'multiline' };
    }),
    /per-row inputs are typed quantities or text, or derived from their row/u,
  );
  assert.match(
    refused('purchase_order_detail', (value) => {
      perRow(value, 'quantity').perRow.fillFrom = {
        datasetId: id('dataset', 'purchasing_priced_lines'),
        columnId: id('column', 'purchasing_priced_quantity'),
      };
    }),
    /a per-row input fills from a column of its row/u,
  );
  assert.match(
    refused('purchase_order_detail', (value) => {
      delete truck(value).rows.fillLabel;
    }),
    /a fill control is labelled exactly when a per-row input fills/u,
  );
  assert.match(
    refused('purchase_order_detail', (value) => {
      reverse(value).rows.fillLabel = 'Fill';
    }),
    /a fill control is labelled exactly when a per-row input fills/u,
  );
  assert.match(
    refused('purchase_order_detail', (value) => {
      perRow(value, 'unit').presentation.column = {
        datasetId: id('dataset', 'purchasing_priced_lines'),
        columnId: id('column', 'purchasing_priced_item'),
      };
    }),
    /derived inputs require a column of the selected dataset or its parent context/u,
  );
  // A multi-row Task reviews its rows, not one selected line's summary.
  assert.match(
    refused('purchase_order_detail', (value) => {
      const receive = action(value, 'receive_known');
      reverse(value).presentation = {
        placement: 'selection',
        task: {
          ...structuredClone(receive.presentation?.task ?? {}),
          summary: {
            identity: {
              datasetId: id('dataset', 'purchasing_receipts'),
              columnId: id('column', 'purchasing_receipt'),
            },
          },
          confirmation: {
            title: 'Reverse',
            reviewLabel: 'Review',
            confirmLabel: 'Confirm',
            quantity: {
              source: 'column',
              datasetId: id('dataset', 'purchasing_receipt_lines'),
              columnId: id('column', 'purchasing_receipt_quantity'),
            },
            unit: {
              datasetId: id('dataset', 'purchasing_receipt_lines'),
              columnId: id('column', 'purchasing_receipt_unit'),
            },
          },
        },
      };
    }),
    /a multi-row task has no single-row summary/u,
  );
  const purchase = composition(normalized, 'purchase_order_detail');
  const parsed = (mutate: (value: Json) => void) => {
    const value = structuredClone(purchase);
    mutate(value);
    return SurfaceCompositionSchema.safeParse(value).success;
  };
  // `each` is true or absent; at most four row conditions; closed shapes.
  assert.equal(
    parsed((value) => {
      (truck(value).steps as Json[])[1]!.each = false;
    }),
    false,
  );
  assert.equal(
    parsed((value) => {
      truck(value).rows.conditions = Array.from({ length: 5 }, () =>
        condition(record('recordId')),
      );
    }),
    false,
  );
  assert.equal(
    parsed((value) => {
      perRow(value, 'quantity').perRow.label = 'Quantity';
    }),
    false,
  );
});

test('a record names a relation of its own entity only through the related get, and opens only a page of that record', () => {
  const orderColumn = (value: Json) =>
    (value.fields as Json[]).find(
      (column) => column.columnId === id('column', 'invoice_order'),
    )!;
  assert.match(
    refused('customer_invoice_detail', (value) => {
      delete orderColumn(value).reference;
    }),
    /a related record column reads its label through the related get/u,
  );
  // The party's get does not read a sales order.
  assert.match(
    refused('customer_invoice_detail', (value) => {
      orderColumn(value).reference.query.targetId = id('query', 'party_get');
      orderColumn(value).reference.labelField.targetId = id(
        'field',
        'party_name',
      );
    }),
    /a related record column reads its label through the related get/u,
  );
  // A relation the invoice does not own is no value of this record.
  assert.match(
    refused('customer_invoice_detail', (value) => {
      orderColumn(value).field = id('relation', 'sales_order_line_order');
    }),
    /column is not a declared query result/u,
  );
  // A related order opens the order's own page, never another entity's.
  assert.match(
    refused('customer_invoice_detail', (value) => {
      const open = action(value, 'invoice_open_order');
      open.navigate.surface.targetId = id('surface', 'party_detail');
      open.navigate.query.targetId = (
        (normalized.surfaces as Json[]).find(
          (surface) => surface.surfaceId === id('surface', 'party_detail'),
        )!.dataSource as Json
      ).targetId;
    }),
    /navigation to a related record opens a page of that record/u,
  );
  // One get states at most four related records.
  assert.match(
    refused('customer_invoice_detail', (value, model) => {
      const invoice = id('entity', 'customer_invoice');
      const order = id('entity', 'sales_order');
      const template = (model.relations as Json[]).find(
        (relation) =>
          relation.relationId === id('relation', 'customer_invoice_order'),
      )!;
      for (let index = 1; index <= 4; index++) {
        const relationId = id('relation', `customer_invoice_extra_${index}`);
        (model.relations as Json[]).push({
          ...structuredClone(template),
          relationId,
          sourceEntity: { ...template.sourceEntity, targetId: invoice },
          targetEntity: { ...template.targetEntity, targetId: order },
        });
        (value.fields as Json[]).push({
          ...structuredClone(orderColumn(value)),
          columnId: id('column', `invoice_extra_${index}`),
          field: relationId,
        });
      }
    }),
    /a record names at most four related records/u,
  );
});

test('the parity composition bounds admit exactly their maximum and refuse one more', () => {
  const authored = composedApplicationDefinition() as unknown as Json;
  const surfaceOf = (model: Json, local: string): Json => {
    const found = (model.surfaces as Json[]).find(
      (value) => value.surfaceId === id('surface', local),
    );
    assert.ok(found, local);
    return found;
  };
  const header = (value: Json): Json => value.presentation.header as Json;
  const at = (local: string): string =>
    `$.surfaces[${(authored.surfaces as Json[]).findIndex(
      (value) => value.surfaceId === id('surface', local),
    )}]`;
  const reserveStep = (
    surfaceOf(authored, 'sales_order_detail').composition.actions as Json[]
  ).findIndex((value) => value.actionId === id('action', 'reserve_stock'));
  const cases: Array<{
    bound: number;
    fill: (model: Json, count: number) => void;
    name: string;
    path: string;
    surface: string;
  }> = [
    {
      bound: COMPOSITION_BOUNDS.fields,
      fill: (model, count) =>
        padMembers(
          surfaceOf(model, 'sales_order_detail').composition.fields,
          count,
          'columnId',
        ),
      name: 'record page fields',
      path: `${at('sales_order_detail')}.composition.fields`,
      surface: 'sales_order_detail',
    },
    {
      bound: COMPOSITION_BOUNDS.actions,
      fill: (model, count) =>
        padMembers(
          surfaceOf(model, 'purchase_order_detail').composition.actions,
          count,
          'actionId',
        ),
      name: 'record page actions',
      path: `${at('purchase_order_detail')}.composition.actions`,
      surface: 'purchase_order_detail',
    },
    {
      bound: COMPOSITION_BOUNDS.children,
      fill: (model, count) =>
        padMembers(
          surfaceOf(model, 'sales_order_detail').composition.children,
          count,
          'datasetId',
        ),
      name: 'record page datasets',
      path: `${at('sales_order_detail')}.composition.children`,
      surface: 'sales_order_detail',
    },
    {
      bound: COMPOSITION_BOUNDS.steps,
      fill: (model, count) =>
        padMembers(
          action(
            surfaceOf(model, 'sales_order_detail').composition,
            'reserve_stock',
          ).steps,
          count,
          'stepId',
        ),
      name: 'Task steps',
      path: `${at('sales_order_detail')}.composition.actions[${reserveStep}].steps`,
      surface: 'sales_order_detail',
    },
    {
      bound: COMPOSITION_BOUNDS.facts,
      fill: (model, count) => {
        const page = surfaceOf(model, 'sales_order_detail').composition;
        const shown = header(page);
        const used = new Set([
          shown.title,
          shown.status,
          ...shown.subtitle,
          ...shown.facts,
          ...((page.presentation.blocks ?? []) as Json[]).flatMap(
            (block) => block.columns as string[],
          ),
        ]);
        const free = (page.fields as Json[])
          .map((field) => field.columnId as string)
          .filter((columnId) => !used.has(columnId));
        while (shown.facts.length < count) shown.facts.push(free.shift());
      },
      name: 'header key facts',
      path: `${at('sales_order_detail')}.composition.presentation.header.facts`,
      surface: 'sales_order_detail',
    },
    {
      bound: COMPOSITION_BOUNDS.listColumns,
      fill: (model, count) =>
        padMembers(
          surfaceOf(model, 'sales_order_list').list.columns,
          count,
          'columnId',
          (column) => column.role !== 'title',
        ),
      name: 'List columns',
      path: `${at('sales_order_list')}.list.columns`,
      surface: 'sales_order_list',
    },
  ];
  for (const entry of cases) {
    const atMaximum = structuredClone(authored);
    entry.fill(atMaximum, entry.bound);
    normalizeApplicationPackage(atMaximum as never);

    const oneMore = structuredClone(authored);
    entry.fill(oneMore, entry.bound + 1);
    const refusals = [1, 2].map(() => {
      try {
        normalizeApplicationPackage(oneMore as never);
      } catch (error) {
        assert.ok(error instanceof CanonicalModelError, String(error));
        return error.diagnostics;
      }
      return assert.fail(`${entry.name}: ${entry.bound + 1} was accepted`);
    });
    assert.deepEqual(
      refusals[0],
      [
        {
          acceptedAlternative:
            'use the exported authored schema and canonical example',
          code: 'CANON_SCHEMA_INVALID',
          objectId: id('surface', entry.surface),
          occurrenceIndex: 0,
          path: entry.path,
          phase: 'canonicalModel',
          rule: 'value must satisfy a closed supported schema through v6',
        },
      ],
      entry.name,
    );
    assert.deepEqual(
      refusals[1],
      refusals[0],
      `${entry.name} is deterministic`,
    );
  }
});

test('SALES-EXTRAS: a counter sale is one Task of up to twelve steps whose per-row steps read only their own row’s earlier read-backs', () => {
  const sales = composition(normalized, 'sales_order_detail');
  for (const [local, length] of [
    ['counter_sale_paid', 11],
    ['counter_sale_account', 9],
  ] as const) {
    const task = action(sales, local);
    assert.equal(task.steps.length, length, local);
    assert.equal(task.rows.datasetId, id('dataset', 'fulfillment_lines'));
    // Reserving and shipping run once per line; the rest once.
    assert.deepEqual(
      (task.steps as Json[]).map((step) => step.each === true),
      [
        false,
        false,
        true,
        true,
        false,
        true,
        false,
        false,
        false,
        ...(length === 11 ? [false, false] : []),
      ],
      local,
    );
  }
  // A shipment line reads its own line's reservation: a per-row read-back
  // read by a later per-row step.
  const shipmentLine = (action(sales, 'counter_sale_paid').steps as Json[])[5]!;
  assert.ok(
    (shipmentLine.bindings as Json[]).some(
      (binding) =>
        binding.value.source === 'step' &&
        binding.value.stepId === id('step', 'counter_reserve_draft'),
    ),
  );
  // The shipment post, once, reads no per-row read-back.
  assert.match(
    refused('sales_order_detail', (value) => {
      const steps = action(value, 'counter_sale_paid').steps as Json[];
      (steps[6]!.bindings as Json[])[0]!.value = {
        source: 'step',
        stepId: id('step', 'counter_reserve_draft'),
        field: 'recordId',
      };
    }),
    /no step reads the read-back of a per-row step/u,
  );
  // Twelve steps at most: the declared Tasks parse, one of thirteen does not.
  assert.equal(SurfaceCompositionSchema.safeParse(sales).success, true);
  const thirteen = structuredClone(action(sales, 'counter_sale_paid')) as Json;
  thirteen.steps = [
    ...(thirteen.steps as Json[]),
    { ...(thirteen.steps as Json[])[0]!, stepId: id('step', 'extra_one') },
    { ...(thirteen.steps as Json[])[0]!, stepId: id('step', 'extra_two') },
  ];
  assert.equal(
    SurfaceCompositionSchema.safeParse({
      ...sales,
      actions: [thirteen],
    }).success,
    false,
  );
});

test('LOOK-1: line progress names two quantity columns of its own dataset', () => {
  const progress = (value: Json) =>
    (value.children as Json[]).find(
      (child) => child.datasetId === id('dataset', 'purchasing_lines'),
    )!.presentation.progress as Json;
  // Accepted as the purchase order declares it: received of ordered.
  const model = structuredClone(normalized);
  assert.deepEqual(progress(composition(model, 'purchase_order_detail')), {
    total: id('column', 'purchasing_quantity'),
    done: id('column', 'purchasing_received'),
  });
  validateSurfaceCompositions(model as never);
  // A text column, a column of another dataset, and one column twice.
  for (const mutate of [
    (value: Json) => {
      progress(value).done = id('column', 'purchasing_sku');
    },
    (value: Json) => {
      progress(value).done = id('column', 'purchasing_priced_quantity');
    },
    (value: Json) => {
      progress(value).done = progress(value).total;
    },
  ])
    assert.match(
      refused('purchase_order_detail', mutate),
      /line progress names two of the dataset's quantity columns/u,
    );
  // The key is closed: an unknown member fails the schema.
  const purchase = structuredClone(
    composition(normalized, 'purchase_order_detail'),
  );
  progress(purchase).ratio = 'half';
  assert.equal(SurfaceCompositionSchema.safeParse(purchase).success, false);
});

test('LOOK-1 round 2: the rail holds linked documents, never the lines with progress', () => {
  const dataset = (value: Json, local: string) =>
    (value.children as Json[]).find(
      (child) => child.datasetId === id('dataset', local),
    )!;
  // Accepted as the purchase order declares it: receipts and bills beside.
  const model = structuredClone(normalized);
  const purchase = composition(model, 'purchase_order_detail');
  assert.equal(
    dataset(purchase, 'purchasing_receipts').presentation.rail,
    true,
  );
  assert.equal(dataset(purchase, 'purchasing_bills').presentation.rail, true);
  validateSurfaceCompositions(model as never);
  // The lines, which show their progress, stay on the sheet.
  assert.match(
    refused('purchase_order_detail', (value) => {
      dataset(value, 'purchasing_lines').presentation.rail = true;
    }),
    /a dataset with line progress stays on the sheet, not in the rail/u,
  );
  // The key is closed: only `true`.
  const closed = structuredClone(
    composition(normalized, 'purchase_order_detail'),
  );
  dataset(closed, 'purchasing_receipts').presentation.rail = 'left';
  assert.equal(SurfaceCompositionSchema.safeParse(closed).success, false);
});

test('LOOK-1 round 3: the grand total reads with a declared currency column', () => {
  // Accepted as the purchase order declares it: "Total CAD".
  const model = structuredClone(normalized);
  const purchase = composition(model, 'purchase_order_detail');
  assert.equal(
    purchase.presentation.print.currency,
    id('column', 'purchasing_currency'),
  );
  validateSurfaceCompositions(model as never);
  // A currency that is not one of the record's declared columns is refused.
  assert.match(
    refused('purchase_order_detail', (value) => {
      value.presentation.print.currency = id('column', 'purchasing_missing');
    }),
    /a totals currency is a declared column beside declared totals/u,
  );
  // So is one with no totals to stand beside.
  assert.match(
    refused('purchase_order_detail', (value) => {
      delete value.presentation.print.totals;
    }),
    /a totals currency is a declared column beside declared totals/u,
  );
});

test('INTERACT-1 stock impacts require current stock and location reads and declared input or row values', () => {
  const purchase = composition(normalized, 'purchase_order_detail');
  assert.equal(
    action(purchase, 'receive_lines_known').stockImpacts[0].onHand,
    'increase',
  );
  validateSurfaceCompositions(structuredClone(normalized) as never);
  assert.match(
    refused('purchase_order_detail', (value) => {
      action(value, 'receive_lines_known').stockImpacts[0].fields.onHand = id(
        'field',
        'missing_quantity',
      );
    }),
    /stock impacts require declared stock and location query results/u,
  );
  assert.match(
    refused('purchase_order_detail', (value) => {
      action(value, 'receive_lines_known').stockImpacts[0].quantity = {
        source: 'input',
        inputId: id('input', 'missing_quantity'),
      };
    }),
    /stock impacts require declared task inputs/u,
  );
  assert.match(
    refused('purchase_order_detail', (value) => {
      action(value, 'receive_lines_known').stockImpacts[0].item = {
        source: 'step',
        stepId: id('step', 'not_run'),
        field: 'recordId',
      };
    }),
    /context binding requires a declared record or selected result/u,
  );
});

test('INTERACT-1 document-wide stock impacts name a declared child dataset', () => {
  const inventory = composition(normalized, 'inventory_transaction_detail');
  const post = action(inventory, 'inventory_post_adjustment');
  assert.equal(post.stockImpacts.length, 2);
  assert.equal(post.rows, undefined);
  assert.equal(
    post.stockImpacts[0].datasetId,
    id('dataset', 'inventory_transaction_inventory_transaction_line'),
  );
  assert.match(
    refused('inventory_transaction_detail', (value) => {
      action(value, 'inventory_post_adjustment').stockImpacts[0].datasetId = id(
        'dataset',
        'missing_stock_lines',
      );
    }),
    /stock impacts require declared stock and location query results/u,
  );
});

test('INTERACT-1 task defaults read declared row fields and exact lookup results', () => {
  const purchase = composition(normalized, 'purchase_order_detail');
  const cost = action(purchase, 'receive_lines_known').inputs.find(
    (input: Json) => input.inputId === id('input', 'receive_lines_cost'),
  );
  assert.equal(
    cost.defaultFrom.field,
    id('field', 'purchase_order_line_unit_price'),
  );
  validateSurfaceCompositions(structuredClone(normalized) as never);
  assert.match(
    refused('purchase_order_detail', (value) => {
      const input = action(value, 'receive_lines_known').inputs.find(
        (candidate: Json) =>
          candidate.inputId === id('input', 'receive_lines_cost'),
      );
      input.defaultFrom.field = id('field', 'missing_ordered_cost');
    }),
    /row defaults require a declared row field and an optional exact lookup field/u,
  );
  assert.match(
    refused('sales_order_detail', (value) => {
      const input = action(value, 'ship_lines').inputs.find(
        (candidate: Json) =>
          candidate.inputId === id('input', 'ship_lines_location'),
      );
      delete input.defaultFrom.valueField;
    }),
    /row defaults require a declared row field and an optional exact lookup field/u,
  );
});
