import { alternateStockColumns } from '../helpers/alternate-stock-columns.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  outboundActions,
  outboundActionSets,
} from '../../packages/postgres-provider/src/fulfillment-capability-executor.js';

import {
  ADOPTED_LANGUAGE_VERSION,
  ADOPTED_NORMALIZATION_PROFILE_VERSION,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  COMPOSED_MODULE_NAMES,
  composedApplicationDefinition,
} from '../../packages/domain/src/app/builder.js';
import {
  LEGAL_ENTITY_FAMILY_MAP_V1,
  LEGAL_ENTITY_RELATION_SEMANTICS_V1,
} from '../../packages/domain/src/inventory/contracts.js';
import {
  SALES_IDS,
  salesModuleDefinition,
  RECEIVABLES_CAPABILITY_ID,
} from '../../packages/domain/src/sales/index.js';
import { evaluateRegisteredOperationPrecondition } from '../../packages/runtime/src/semantic-operation-gateway.js';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  buildStorageTransitionEnvelope,
  compileApplicationRelease,
  expectedActiveReleaseFrom,
  MODULE_COMPILER_PROFILE,
  PROJECTION_FAMILY_IDS,
  physicalNameFor,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';
import {
  compilerInput,
  normalizedBytes,
  projectionPayload,
} from '../compiler/helpers.js';
import {
  fulfillmentBinding,
  fulfillmentLineColumn,
  fulfillmentTable,
  fulfillmentColumn,
  fulfillmentRelation,
  type FulfillmentRoleIds,
} from '../../packages/postgres-provider/src/fulfillment.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import {
  servicePricingFixture,
  serviceField,
} from '../helpers/price-source-fixture.js';

interface Definition {
  entities: Array<{ entityId: string }>;
  fields: Array<{ entity: { targetId: string }; fieldId: string }>;
  languageVersion: string;
  normalizationProfileVersion: string;
  operations: Array<{
    effect: { kind: string; transition?: { targetId: string } };
    operationId: string;
    permission: { targetId: string };
    precondition?: Record<string, unknown>;
  }>;
  permissions: Array<{
    action: string;
    permissionId: string;
    resource: { targetId: string };
  }>;
  queries: Array<{
    legalEntityScope?: { cardinality: string };
    queryId: string;
    selections: Array<{ field: { targetId: string } }>;
  }>;
  relations: Array<{
    ownership: string;
    relationId: string;
    sourceEntity: { targetId: string };
    targetEntity: { targetId: string };
  }>;
  stateMachines: Array<{
    initialState: { targetId: string };
    states: Array<{ stateId: string; terminal: boolean }>;
    transitions: Array<{
      fromState: { targetId: string };
      permission: { targetId: string };
      toState: { targetId: string };
      transitionId: string;
    }>;
  }>;
  surfaces: Array<{ slots: Array<{ slot: string }>; surfaceId: string }>;
}

function definition(): Definition {
  return salesModuleDefinition() as unknown as Definition;
}

test('sales fulfillment metadata is a complete order, reservation and shipment document', () => {
  const authored = definition();
  assert.equal(authored.languageVersion, ADOPTED_LANGUAGE_VERSION);
  assert.equal(
    authored.normalizationProfileVersion,
    ADOPTED_NORMALIZATION_PROFILE_VERSION,
  );
  // Ruling C adds the invoice, its lines, the payment and the credit.
  assert.equal(authored.entities.length, 11);
  // SALES-PARITY adds the shipment's carrier, reference type and reference,
  // then (ruling E) the order's salesperson, terms, ship-to address and six
  // ship-to lines, and the same six lines on the shipment; then (ruling B)
  // the order's tax code and two charges with codes and frozen rates, and the
  // line's list price, discount, tax code and frozen rate; then (ruling C)
  // 14 invoice, 9 invoice-line, 6 payment and 5 credit fields. SALES-EXTRAS
  // adds the price list that priced a line and the order's counter flag.
  // G15 records the pricing date, price basis, source row and override actor.
  // CUSTOM-RESERVATION-SOURCE-1 adds the held-for record and line of a hold.
  // LOT-SERIAL-2 adds the lot or serial number of a hold and a shipment line.
  assert.equal(authored.fields.length, 109);
  // SALES-PARITY adds sales_order_reopen (ruling F), then the four
  // receivables documents' CRUD and their post and void commands.
  assert.equal(authored.operations.length, 48);
  assert.equal(authored.permissions.length, 58);
  assert.equal(authored.queries.length, 44);
  assert.equal(authored.surfaces.length, 31);
  for (const local of [
    'sales_order',
    'sales_order_line',
    'reservation',
    'shipment',
    'shipment_line',
  ]) {
    for (const role of ['list', 'detail', 'form']) {
      const surface = authored.surfaces.find((candidate) =>
        candidate.surfaceId.endsWith(`:surface.${local}_${role}`),
      );
      assert.ok(surface, `${local} ${role}`);
      if (role !== 'list')
        assert.ok(
          surface.slots.some((slot) => slot.slot === 'commandBar'),
          `${local} ${role} command bar`,
        );
    }
  }
});

test('fulfillment binds each released action to one target and rejects a foreign operation with the same local name', () => {
  for (const ns of ['northstar.sales', 'northstar.app']) {
    const shipment = ns + ':entity.shipment';
    const reservation = ns + ':entity.reservation';
    const order = ns + ':entity.dispatch';
    const binding = {
      shipment: { entityId: shipment },
      reservation: { entityId: reservation },
      order: { entityId: order },
    };
    const routes = outboundActions(binding);
    assert.ok(routes);
    for (const [name, entity, action] of [
      ['shipment_post', shipment, 'post'],
      ['reservation_reserve', reservation, 'reserve'],
      ['reservation_release', reservation, 'release'],
      ['sales_order_close', order, 'close'],
      ['sales_order_cancel', order, 'cancel'],
    ] as const) {
      const id = ns + ':operation.' + name;
      assert.equal(routes(id, entity)?.action, action);
      assert.equal(routes(id, entity === order ? reservation : order), null);
      assert.equal(routes('other:operation.' + name, entity), null);
    }
    assert.equal(
      outboundActions({
        ...binding,
        order: { entityId: 'other:entity.dispatch' },
      }),
      null,
    );
  }
  assert.equal(
    outboundActions({
      shipment: { entityId: 'other:entity.shipment' },
      reservation: { entityId: 'other:entity.reservation' },
      order: { entityId: 'other:entity.sales_order' },
    }),
    null,
  );
});

test('the state machine releases and cancels only through compiled targets', () => {
  const authored = definition();
  const machine = authored.stateMachines[0]!;
  assert.equal(machine.initialState.targetId, SALES_IDS.stateIds.draft);
  assert.deepEqual(
    machine.states.map((state) => [state.stateId, state.terminal]),
    [
      [SALES_IDS.stateIds.draft, false],
      [SALES_IDS.stateIds.released, false],
      ['northstar.sales:state.sales_order_closed', false],
      [SALES_IDS.stateIds.cancelled, true],
    ],
  );
  assert.deepEqual(
    authored.operations
      .filter((operation) => operation.effect.kind === 'transitionStateEffect')
      .map((operation) => operation.operationId),
    [
      'northstar.sales:operation.sales_order_draft_cancel',
      // Ruling F (SALES-PARITY) reopens a closed order through the
      // receivables capability, which reads the order's invoices; Confirm
      // (SALES-EXTRAS) goes the same way, to read the customer's credit.
    ],
  );
  const stateField = (
    normalizeApplicationPackage(salesModuleDefinition()) as unknown as {
      fields: Array<{ fieldId: string; fieldType: { kind: string } }>;
    }
  ).fields.filter((field) => field.fieldId === SALES_IDS.stateFieldId);
  assert.equal(stateField.length, 1);
  assert.equal(stateField[0]!.fieldType.kind, 'enumFieldType');
  assert.equal(
    authored.fields.some((field) => field.fieldId === SALES_IDS.stateFieldId),
    false,
  );
});

test('draft editing is admitted and every released/cancelled edit is refused by the server predicate', () => {
  const authored = definition();
  const guarded = authored.operations.filter(
    (operation) =>
      operation.operationId.startsWith(
        'northstar.sales:operation.sales_order_',
      ) &&
      !operation.operationId.includes('sales_order_line_') &&
      [
        'createRecordEffect',
        'updateRecordEffect',
        'archiveRecordEffect',
        'restoreRecordEffect',
      ].includes(operation.effect.kind),
  );
  assert.equal(guarded.length, 4);
  for (const operation of guarded) {
    assert.ok(operation.precondition);
    assert.equal(
      evaluateRegisteredOperationPrecondition(
        operation.precondition! as Parameters<
          typeof evaluateRegisteredOperationPrecondition
        >[0],
        {
          [SALES_IDS.stateFieldId]: SALES_IDS.stateIds.draft,
        } as Parameters<typeof evaluateRegisteredOperationPrecondition>[1],
      ).outcome,
      'holds',
    );
    for (const state of ['released', 'cancelled'] as const)
      assert.equal(
        evaluateRegisteredOperationPrecondition(
          operation.precondition! as Parameters<
            typeof evaluateRegisteredOperationPrecondition
          >[0],
          {
            [SALES_IDS.stateFieldId]: SALES_IDS.stateIds[state],
          } as Parameters<typeof evaluateRegisteredOperationPrecondition>[1],
        ).outcome,
        'refused',
        `${operation.operationId} must refuse ${state}`,
      );
  }
});

test('line mutations inherit their parent guards and fulfillment references are explicit', () => {
  const authored = definition();
  assert.equal(authored.relations.length, 14);
  assert.deepEqual(
    authored.relations.map((relation) => relation.relationId),
    Object.values(SALES_IDS.relationIds),
  );
  assert.equal(
    authored.relations.find(
      (relation) =>
        relation.relationId === SALES_IDS.relationIds.salesOrderLineOrder,
    )?.ownership,
    'parentScopedChild',
  );
  assert.equal(
    authored.operations
      .filter((operation) =>
        operation.operationId.includes('sales_order_line_'),
      )
      .some((operation) => operation.precondition !== undefined),
    false,
  );
  assert.equal(
    authored.relations.find(
      (relation) =>
        relation.relationId ===
        'northstar.sales:relation.shipment_line_shipment',
    )?.ownership,
    'parentScopedChild',
  );
});

test('all sales permissions are exact current-policy contracts', () => {
  const authored = definition();
  assert.deepEqual(
    authored.permissions.map((permission) => [
      permission.action,
      permission.permissionId,
      permission.resource.targetId,
    ]),
    [
      [
        'update',
        'northstar.sales:permission.price_override',
        SALES_IDS.entityIds.salesOrderLine,
      ],
      ...['create', 'read', 'update', 'archive', 'restore'].map((action) => [
        action,
        `northstar.sales:permission.sales_order_${action}`,
        SALES_IDS.entityIds.salesOrder,
      ]),
      ...['create', 'read', 'update', 'archive', 'restore'].map((action) => [
        action,
        `northstar.sales:permission.sales_order_line_${action}`,
        SALES_IDS.entityIds.salesOrderLine,
      ]),
      ...['create', 'read', 'update', 'archive', 'restore'].map((action) => [
        action,
        `northstar.sales:permission.reservation_${action}`,
        'northstar.sales:entity.reservation',
      ]),
      [
        'read',
        'northstar.sales:permission.reservation_balance_read',
        'northstar.sales:entity.reservation_balance',
      ],
      ...['create', 'read', 'update', 'archive', 'restore'].map((action) => [
        action,
        `northstar.sales:permission.shipment_${action}`,
        'northstar.sales:entity.shipment',
      ]),
      ...['create', 'read', 'update', 'archive', 'restore'].map((action) => [
        action,
        `northstar.sales:permission.shipment_line_${action}`,
        'northstar.sales:entity.shipment_line',
      ]),
      [
        'read',
        'northstar.sales:permission.sales_order_shipped_read',
        'northstar.sales:entity.sales_order_shipped',
      ],
      // Ruling C: the receivables documents.
      ...[
        'customer_invoice',
        'customer_invoice_line',
        'customer_payment',
        'customer_credit',
      ].flatMap((local) =>
        ['create', 'read', 'update', 'archive', 'restore'].map((action) => [
          action,
          `northstar.sales:permission.${local}_${action}`,
          `northstar.sales:entity.${local}`,
        ]),
      ),
      [
        'transition',
        'northstar.sales:permission.sales_order_release',
        SALES_IDS.entityIds.salesOrder,
      ],
      [
        'transition',
        'northstar.sales:permission.sales_order_cancel',
        SALES_IDS.entityIds.salesOrder,
      ],
      [
        'transition',
        'northstar.sales:permission.sales_order_close',
        SALES_IDS.entityIds.salesOrder,
      ],
      [
        'transition',
        'northstar.sales:permission.reservation_reserve',
        'northstar.sales:entity.reservation',
      ],
      [
        'transition',
        'northstar.sales:permission.reservation_release',
        'northstar.sales:entity.reservation',
      ],
      [
        'transition',
        'northstar.sales:permission.shipment_post',
        'northstar.sales:entity.shipment',
      ],
      ...(
        [
          ['customer_invoice', 'post'],
          ['customer_invoice', 'void'],
          ['customer_payment', 'post'],
          ['customer_credit', 'post'],
        ] as const
      ).map(([local, action]) => [
        'transition',
        `northstar.sales:permission.${local}_${action}`,
        `northstar.sales:entity.${local}`,
      ]),
    ],
  );
});

test('sales queries and storage are explicitly entity-owned', () => {
  const authored = definition();
  assert.equal(
    authored.queries.every(
      (query) => query.legalEntityScope?.cardinality === 'exactlyOne',
    ),
    true,
  );
  for (const familyId of ['sales_order', 'sales_order_line'])
    assert.deepEqual(
      LEGAL_ENTITY_FAMILY_MAP_V1.find((rule) => rule.familyId === familyId),
      { classification: 'entityOwned', familyId },
    );
  assert.deepEqual(
    LEGAL_ENTITY_RELATION_SEMANTICS_V1.find(
      (rule) => rule.sourceFamilyId === 'sales_order_line',
    ),
    {
      semantics: 'sameEntity',
      sourceFamilyId: 'sales_order_line',
      targetFamilyId: 'sales_order',
    },
  );
});

test('sales leads compiled business navigation and fulfillment is registered behavior', () => {
  assert.deepEqual(COMPOSED_MODULE_NAMES, [
    'sales',
    'purchasing',
    'inventory',
    'party',
    'catalog',
    'location',
    'bookkeeping',
    'integration_hub',
  ]);
  const composed = composedApplicationDefinition() as unknown as Definition & {
    modules: Array<{ label: string; orderKey: number }>;
  };
  assert.deepEqual(composed.modules.at(0), {
    composition: {
      kind: 'compositionSeam',
      schemaVersion: ADOPTED_LANGUAGE_VERSION,
      status: 'unsupported',
    },
    // The menu group's declared icon (LOOK-1).
    icon: 'tag',
    kind: 'moduleDefinition',
    label: 'Sales',
    moduleId: 'northstar.app:module.sales',
    orderKey: 10,
    ownerPackageId: 'northstar.app:package.application',
    schemaVersion: ADOPTED_LANGUAGE_VERSION,
  });
  const salesOperations = composed.operations.filter((operation) =>
    operation.operationId.includes(':operation.sales_order'),
  );
  // Close and cancel (fulfillment), reopen (receivables, ruling F) and
  // confirm (receivables, SALES-EXTRAS: the customer's credit).
  assert.equal(
    salesOperations.filter(
      (operation) => operation.effect.kind === 'registeredCapabilityEffect',
    ).length,
    4,
  );
  assert.match(JSON.stringify(salesModuleDefinition()), /reservation/gu);
  assert.match(JSON.stringify(salesModuleDefinition()), /shipment/gu);
});

test('ruling F and shipping: the release command reads Confirm, a closed order reopens under confirmation, shipments carry carrier and reference', () => {
  const authored = salesModuleDefinition() as unknown as {
    operations: Array<{
      operationId: string;
      label?: string;
      confirmation: string;
      permission: { targetId: string };
      precondition: unknown;
    }>;
    stateMachines: Array<{
      transitions: Array<{
        transitionId: string;
        fromState: { targetId: string };
        toState: { targetId: string };
      }>;
    }>;
    fields: Array<{ fieldId: string; presence?: string }>;
  };
  const operation = (local: string) =>
    authored.operations.find(
      (value) => value.operationId === `northstar.sales:operation.${local}`,
    )!;
  // Presentation only: the stable id keeps its verb, so ADR-0056 still puts
  // it first on the command bar.
  assert.equal(operation('sales_order_release').label, 'Confirm');
  // SALES-EXTRAS: Confirm reads the customer's credit through the receivables
  // capability, under the order's release permission, and answers at once.
  const confirm = operation('sales_order_release') as unknown as {
    confirmation: string;
    effect: { kind: string; capability?: { targetId: string } };
    permission: { targetId: string };
  };
  assert.equal(confirm.effect.kind, 'registeredCapabilityEffect');
  assert.equal(confirm.effect.capability?.targetId, RECEIVABLES_CAPABILITY_ID);
  assert.equal(confirm.confirmation, 'none');
  assert.equal(
    confirm.permission.targetId,
    'northstar.sales:permission.sales_order_release',
  );
  const reopen = operation('sales_order_reopen');
  assert.equal(reopen.confirmation, 'humanRequired');
  assert.equal(
    reopen.permission.targetId,
    'northstar.sales:permission.sales_order_close',
  );
  assert.match(
    JSON.stringify(reopen.precondition),
    /northstar\.sales:state\.sales_order_closed/u,
  );
  const transition = authored.stateMachines[0]!.transitions.find((value) =>
    value.transitionId.endsWith('transition.sales_order_reopen'),
  )!;
  assert.equal(
    transition.fromState.targetId,
    'northstar.sales:state.sales_order_closed',
  );
  assert.equal(transition.toState.targetId, SALES_IDS.stateIds.released);
  for (const name of [
    'carrier',
    'shipping_reference_kind',
    'shipping_reference',
  ])
    assert.equal(
      authored.fields.find(
        (field) => field.fieldId === `northstar.sales:field.shipment_${name}`,
      )?.presence,
      'optional',
      `shipment ${name} is optional on the entity (a correction has none)`,
    );
});

test('ruling E: Confirm and an initial shipment require a complete ship-to; a correction does not', () => {
  const authored = definition();
  type Precondition = Parameters<
    typeof evaluateRegisteredOperationPrecondition
  >[0];
  type Image = Parameters<typeof evaluateRegisteredOperationPrecondition>[1];
  const operation = (local: string) =>
    authored.operations.find(
      (value) => value.operationId === `northstar.sales:operation.${local}`,
    )!;
  const outcome = (local: string, image: Record<string, string>) =>
    evaluateRegisteredOperationPrecondition(
      operation(local).precondition as Precondition,
      image as Image,
    ).outcome;
  const shipTo = (entity: 'sales_order' | 'shipment', blank?: string) =>
    Object.fromEntries(
      ['street', 'city', 'postal_code', 'country'].map((name) => [
        `northstar.sales:field.${entity}_ship_to_${name}`,
        name === blank ? '' : `${name} value`,
      ]),
    );
  const draft = { [SALES_IDS.stateFieldId]: SALES_IDS.stateIds.draft };
  assert.equal(
    outcome('sales_order_release', { ...draft, ...shipTo('sales_order') }),
    'holds',
  );
  for (const blank of ['street', 'city', 'postal_code', 'country'])
    assert.equal(
      outcome('sales_order_release', {
        ...draft,
        ...shipTo('sales_order', blank),
      }),
      'refused',
      `Confirm must refuse a blank ${blank}`,
    );
  assert.equal(outcome('sales_order_release', draft), 'refused');
  const shipment = (kind: string) => ({
    'northstar.sales:field.shipment_state':
      'northstar.sales:option.shipment_state_draft',
    'northstar.sales:field.shipment_kind': `northstar.sales:option.shipment_kind_${kind}`,
  });
  for (const local of ['shipment_create', 'shipment_update']) {
    assert.equal(
      outcome(local, { ...shipment('initial'), ...shipTo('shipment') }),
      'holds',
    );
    assert.equal(outcome(local, shipment('initial')), 'refused');
    assert.equal(
      outcome(local, { ...shipment('initial'), ...shipTo('shipment', 'city') }),
      'refused',
    );
    assert.equal(outcome(local, shipment('correction')), 'holds');
  }
  // Archiving a draft shipment keeps its original guard: state only.
  assert.equal(outcome('shipment_archive', shipment('initial')), 'holds');
});

test('ruling C: receivables documents change only as drafts, post once through the receivables capability, and are numbered', () => {
  const authored = definition() as unknown as {
    fields: Array<{
      fieldId: string;
      numbering?: { prefix: string };
    }>;
    operations: Array<{
      operationId: string;
      effect: { kind: string; capability?: { targetId: string } };
      precondition?: unknown;
    }>;
  };
  const ns = 'northstar.sales';
  for (const [local, prefix] of [
    ['customer_invoice', 'INV'],
    ['customer_payment', 'PAY'],
    ['customer_credit', 'CM'],
  ] as const) {
    assert.equal(
      authored.fields.find(
        (field) => field.fieldId === `${ns}:field.${local}_number`,
      )?.numbering?.prefix,
      prefix,
    );
    const state = `${ns}:field.${local}_state`;
    for (const action of ['create', 'update', 'archive', 'restore']) {
      const operation = authored.operations.find(
        (candidate) =>
          candidate.operationId === `${ns}:operation.${local}_${action}`,
      )!;
      const evaluate = (value: string) =>
        evaluateRegisteredOperationPrecondition(
          operation.precondition as Parameters<
            typeof evaluateRegisteredOperationPrecondition
          >[0],
          { [state]: value } as Parameters<
            typeof evaluateRegisteredOperationPrecondition
          >[1],
        ).outcome;
      assert.equal(evaluate(`${ns}:option.${local}_state_draft`), 'holds');
      assert.equal(
        evaluate(
          `${ns}:option.${local}_state_${local === 'customer_invoice' ? 'open' : 'posted'}`,
        ),
        'refused',
        `${local}_${action} must refuse a posted document`,
      );
    }
  }
  assert.deepEqual(
    authored.operations
      .filter(
        (operation) =>
          operation.effect.capability?.targetId === RECEIVABLES_CAPABILITY_ID,
      )
      .map((operation) => operation.operationId),
    [
      `${ns}:operation.customer_invoice_post`,
      `${ns}:operation.customer_invoice_void`,
      `${ns}:operation.customer_payment_post`,
      `${ns}:operation.customer_credit_post`,
      `${ns}:operation.sales_order_reopen`,
      `${ns}:operation.sales_order_release`,
    ],
  );
});

test('LOOP-1: a sales line needs a price; a shipped, invoiced order offers the payment next; an invoice is never typed in', () => {
  const authored = definition();
  assert.notEqual(
    authored.fields.find(
      (field) =>
        field.fieldId === 'northstar.sales:field.sales_order_line_unit_price',
    ),
    undefined,
  );
  assert.notEqual(
    (
      authored.fields.find(
        (field) =>
          field.fieldId === 'northstar.sales:field.sales_order_line_unit_price',
      ) as unknown as { presence?: string }
    ).presence,
    'optional',
    'a sales line is never saved without a unit price',
  );
  const composed = composedApplicationDefinition() as unknown as {
    surfaces: Array<{
      surfaceId: string;
      slots: Array<{ slot: string }>;
      composition?: {
        actions: Array<{
          actionId: string;
          rows?: { datasetId: string };
          inputs: Array<{ inputId: string; required: boolean }>;
        }>;
        presentation?: { progression?: { next: Array<{ action?: string }> } };
      };
    }>;
  };
  const surface = (local: string) =>
    composed.surfaces.find(
      (value) => value.surfaceId === `northstar.app:surface.${local}`,
    )!;
  const order = surface('sales_order_detail').composition!;
  const payment = order.actions.find(
    (action) => action.actionId === 'northstar.app:action.order_record_payment',
  )!;
  assert.equal(payment.rows?.datasetId, 'northstar.app:dataset.order_invoices');
  assert.deepEqual(
    payment.inputs.map((input) => [input.inputId, input.required]),
    [
      ['northstar.app:input.order_payment_method', true],
      ['northstar.app:input.order_payment_reference', false],
    ],
  );
  // Shipped quantity is invoiced first, the lines still open then ship
  // (slice 3), and an invoiced order takes its payment.
  assert.deepEqual(
    order
      .presentation!.progression!.next.map((entry) => entry.action)
      .slice(-3),
    [
      'northstar.app:action.invoice_shipped',
      'northstar.app:action.ship_lines',
      'northstar.app:action.order_record_payment',
    ],
  );
  const invoicePayment = surface(
    'customer_invoice_detail',
  ).composition!.actions.find(
    (action) =>
      action.actionId === 'northstar.app:action.invoice_record_payment',
  )!;
  assert.equal(
    invoicePayment.inputs.find(
      (input) => input.inputId === 'northstar.app:input.invoice_reference',
    )?.required,
    false,
    'cash and EFT have no reference to give',
  );
  assert.equal(
    surface('customer_invoice_form').slots.some(
      (slot) => slot.slot === 'sections',
    ),
    false,
    'the Invoices list offers no raw "New" form',
  );
});

test('Ship reserved stock carries the selected named delivery contact into the shipment', () => {
  const authored = JSON.parse(JSON.stringify(composedApplicationDefinition()));
  const actions = authored.surfaces.flatMap(
    (s: { composition?: { actions?: unknown[] } }) =>
      s.composition?.actions ?? [],
  );
  const action = actions.find(
    (a: { label: string }) => a.label === 'Ship reserved stock',
  );
  const contact = action.inputs.find(
    (i: { label: string }) => i.label === 'Named delivery contact',
  );
  assert.ok(contact, 'the reserved shipment Task has no named contact picker');
  assert.equal(contact.required, false);
  const shipment = action.steps.find((s: { operation: { targetId: string } }) =>
    s.operation.targetId.endsWith(':operation.shipment_create'),
  );
  assert.deepEqual(
    shipment.bindings.find(
      (b: { path: string[] }) =>
        b.path.join('/') ===
        'relations/northstar.app:relation.shipment_consignee',
    )?.value,
    { source: 'input', inputId: contact.inputId },
  );
});

test('catalog prices require complete and compatible roles on their own document', () => {
  const { authored, permissionBindings, rule } = servicePricingFixture();
  assert.equal(compileRental(authored, permissionBindings).status, 'compiled');
  const refused = (
    change: (binding: typeof rule) => void,
    expected: RegExp,
  ) => {
    const changed = structuredClone(rule);
    change(changed);
    const result = compileRental(
      {
        ...authored,
        resolvedValues: authored.resolvedValues.map((r: unknown) =>
          r === rule ? changed : r,
        ),
      },
      permissionBindings,
    );
    assert.equal(result.status, 'failed');
    assert.ok(
      result.diagnostics.some(
        (d) =>
          d.code === 'COMPILER_TYPE_INVALID' &&
          d.subjectId === serviceField('rate') &&
          d.path === '$.resolvedValues' &&
          expected.test(d.rule),
      ),
      JSON.stringify(result.diagnostics),
    );
  };
  refused((r) => {
    r.referenceFieldId = serviceField('absent');
  }, /compatible stored types/u);
  refused((r) => {
    r.tiers.rows.quantityFieldId = serviceField('service');
  }, /compatible stored types/u);
  refused((r) => {
    r.actorFieldId = r.sourceRowFieldId;
  }, /distinct stored outputs/u);
  refused((r) => {
    r.selectionPolicy.overridePermissionId =
      'northstar.app:permission.price_override';
  }, /declared override permission/u);
});

function compiledSalesStorage(
  app: ReturnType<typeof composedApplicationDefinition>,
  rename: <T>(definition: T) => T,
) {
  return projectionPayload<StorageTargetPayloadV1>(
    compiledOrderRelease(app, rename),
    PROJECTION_FAMILY_IDS.storageTarget,
  );
}

function compiledOrderRelease(app: unknown, rename: <T>(definition: T) => T) {
  const policy = rename(
    readUnboundPermissionAcknowledgementFor(
      'apps/web/release/app.authored.json',
      'northstar.app:package.application',
    ),
  );
  const input = compilerInput(normalizedBytes(app));
  const release = compileApplicationRelease(
    {
      ...input,
      profile: {
        ...MODULE_COMPILER_PROFILE,
        languageVersion: input.profile.languageVersion,
        normalizationProfileVersion: input.profile.normalizationProfileVersion,
      },
    },
    policy,
  );
  assert.ok(release.status === 'compiled', JSON.stringify(release.diagnostics));
  return release;
}

test('SHIPPING: only an absent shipment family can skip reconciliation', () => {
  const rename = <T>(definition: T): T =>
    JSON.parse(
      JSON.stringify(definition).replaceAll('northstar.app', 'elsewhere.app'),
    ) as T;
  const storage = compiledSalesStorage(
    rename(composedApplicationDefinition()),
    rename,
  );
  for (const local of ['shipment', 'reservation'])
    assert.ok(
      storage.entities.some(
        (entity) => entity.entityId === `elsewhere.app:entity.${local}`,
      ),
    );
  assert.throws(
    () => fulfillmentBinding(storage),
    { code: 'INVENTORY_POSTING_STORAGE_INVALID' },
    'an unsupported shipment family was mistaken for an absent one',
  );
  assert.equal(
    fulfillmentBinding({ ...storage, entities: [], relations: [] }),
    null,
  );
});

// Compile from no active release. The first-party declaration and the
// acknowledgement still name the same permissions on the same resources,
// with the two entity IDs changed together. No compiled bytes are patched.
test('SHIPPING: the compiler binds renamed company-owned order tables with no supplied order', () => {
  const header = 'northstar.app:entity.custom_dispatch';
  const lines = 'northstar.app:entity.custom_dispatch_lines';
  const references = new Map([
    ['northstar.app:entity.sales_order', header],
    ['northstar.app:entity.sales_order_line', lines],
  ]);
  const rename = <T>(definition: T): T =>
    JSON.parse(
      JSON.stringify(definition, (_key, value: unknown) =>
        typeof value === 'string' ? (references.get(value) ?? value) : value,
      ),
    ) as T;
  const app = rename(composedApplicationDefinition());
  for (const entity of app.entities as {
    entityId: string;
    companyOwnership?: string;
  }[]) {
    if (entity.entityId === header || entity.entityId === lines)
      entity.companyOwnership = 'entityOwned';
  }
  // DOCUMENT-FROM-SOURCE-1: the sales order's module admits its create as a
  // button target; a renamed tenant copy cannot carry that admission (the
  // compiler refuses it, docgen-customize.test.ts), so the copy drops it.
  for (const operation of app.operations as {
    generationTarget?: unknown;
    effect: { entity?: { targetId: string } };
  }[])
    if (operation.effect.entity?.targetId === header)
      delete operation.generationTarget;
  const storage = compiledSalesStorage(app, rename);
  assert.equal(
    storage.entities.some((e) => references.has(e.entityId)),
    false,
  );
  const binding = fulfillmentBinding(storage);
  assert.ok(binding);
  assert.equal(binding.order.entityId, header);
  assert.equal(binding.orderLine.entityId, lines);
  for (const table of [binding.order, binding.orderLine])
    assert.equal(
      table.physicalTableName,
      physicalNameFor('table', table.entityId),
    );
  const link = storage.relations.find(
    (r) => r.sourceEntityId === lines && r.targetEntityId === header,
  )!;
  assert.equal(
    fulfillmentRelation(binding, binding.orderLine, 'sales_order_line_order'),
    link.relationColumn.physicalName,
  );
  assert.equal(
    fulfillmentColumn(binding.orderLine, 'sales_order_line_ordered_quantity'),
    physicalNameFor(
      'column',
      'northstar.app:field.sales_order_line_ordered_quantity',
    ),
  );
});

// Supply a second order and line with different entity/table IDs while keeping
// the released field and relation contracts. This is a storage-reader fixture,
// not a claim that Customize can author those new contracts yet.
async function redirectedOrder() {
  const target = await governedStorageTarget();
  const supplied = fulfillmentBinding(target)!;
  const copy = (source: typeof supplied.order, local: string) => {
    const entityId = 'northstar.app:entity.' + local;
    const entity = {
      ...structuredClone(source),
      entityId,
      physicalTableName: physicalNameFor('table', entityId),
    };
    target.entities.push(entity);
    return entity;
  };
  const header = copy(supplied.order, 'custom_dispatch');
  const detail = copy(supplied.orderLine, 'custom_dispatch_lines');
  const edge = (key: string) =>
    target.relations.find(
      (r) => r.relationId === 'northstar.app:relation.' + key,
    )!;
  edge('shipment_order').targetEntityId = header.entityId;
  const parent = edge('sales_order_line_order');
  parent.sourceEntityId = detail.entityId;
  parent.targetEntityId = header.entityId;
  for (const key of [
    'shipment_line_order_line',
    'reservation_order_line',
    'sales_order_shipped_order_line',
  ])
    edge(key).targetEntityId = detail.entityId;
  return { target, supplied, header, detail, edge };
}

test('SHIPPING: the pinned order links choose both new tables beside the supplied order', async () => {
  const { target, supplied, header, detail, edge } = await redirectedOrder();
  const binding = fulfillmentBinding(target)!;
  assert.equal(
    binding.order.entityId,
    header.entityId,
    'the supplied header shadowed the bound header',
  );
  assert.equal(
    binding.orderLine.entityId,
    detail.entityId,
    'the supplied line shadowed the bound line',
  );
  assert.equal(
    fulfillmentTable(binding.order),
    `north_star_module."${header.physicalTableName}"`,
  );
  assert.equal(
    fulfillmentTable(binding.orderLine),
    `north_star_module."${detail.physicalTableName}"`,
  );
  assert.equal(binding.shipment, supplied.shipment);
  assert.equal(binding.reservation, supplied.reservation);
  assert.equal(binding.shipped, supplied.shipped);
  const parent = edge('sales_order_line_order');
  target.relations.unshift({
    ...parent,
    relationId: 'elsewhere.app:relation.sales_order_line_order',
    relationColumn: { ...parent.relationColumn, physicalName: 'wrong_order' },
  });
  assert.equal(
    fulfillmentRelation(binding, binding.orderLine, 'sales_order_line_order'),
    parent.relationColumn.physicalName,
    'a lookalike relation supplied the physical column',
  );
  const unit = detail.columns.find(
    (c) =>
      c.canonicalFieldId === 'northstar.app:field.sales_order_line_unit_id',
  )!;
  assert.equal(
    fulfillmentColumn(detail, 'sales_order_line_unit_id'),
    unit.physicalName,
  );
});

test('SHIPPING: a crossed reservation, line parent or shipped quantity is refused', async () => {
  const { target, supplied, edge } = await redirectedOrder();
  for (const [key, wrong, reason] of [
    [
      'reservation_order_line',
      supplied.orderLine,
      'reservation from another order line was admitted',
    ],
    [
      'sales_order_line_order',
      supplied.order,
      'line parent from another header was admitted',
    ],
    [
      'sales_order_shipped_order_line',
      supplied.orderLine,
      'shipped quantity from another order line was admitted',
    ],
  ] as const) {
    const ref = edge(key);
    const original = ref.targetEntityId;
    ref.targetEntityId = wrong.entityId;
    assert.throws(
      () => fulfillmentBinding(target),
      { code: 'INVENTORY_POSTING_STORAGE_INVALID' },
      reason,
    );
    ref.targetEntityId = original;
  }
});

test('SHIPPING: roles require unique exact references, scope and independent storage', async () => {
  const { target, supplied, detail, header, edge } = await redirectedOrder();
  const reject = (reason: string) =>
    assert.throws(
      () => fulfillmentBinding(target),
      { code: 'INVENTORY_POSTING_STORAGE_INVALID' },
      reason,
    );
  target.entities.push({
    ...supplied.shipment,
    entityId: 'elsewhere.app:entity.shipment',
    physicalTableName: physicalNameFor(
      'table',
      'elsewhere.app:entity.shipment',
    ),
  });
  reject('a second shipment family was ignored');
  target.entities.pop();
  const parent = edge('sales_order_line_order');
  target.relations.push({ ...parent });
  reject('a second exact relation was admitted');
  target.relations.pop();
  parent.ownership = 'reference';
  reject('an optional ownership boundary was admitted');
  parent.ownership = 'parentScopedChild';
  target.entities.push({ ...detail });
  reject('a second exact line entity was admitted');
  target.entities.pop();
  const table = detail.physicalTableName;
  detail.physicalTableName = header.physicalTableName;
  reject('two roles used the same table');
  detail.physicalTableName = supplied.orderLine.physicalTableName;
  reject('a different entity owns the requested physical table');
  detail.physicalTableName = table;
  const company = detail.legalEntity!;
  delete detail.legalEntity;
  reject('a shared line was admitted');
  detail.legalEntity = company;
  const unit = detail.columns.find(
    (c) =>
      c.canonicalFieldId === 'northstar.app:field.sales_order_line_unit_id',
  )!;
  unit.canonicalFieldId = 'elsewhere.app:field.sales_order_line_unit_id';
  assert.throws(
    () => fulfillmentColumn(detail, 'sales_order_line_unit_id'),
    { code: 'INVENTORY_POSTING_STORAGE_INVALID' },
    'a foreign field supplied the unit',
  );
  target.entities.splice(target.entities.indexOf(header), 1);
  target.entities.push({
    ...header,
    entityId: 'elsewhere.app:entity.custom_dispatch',
  });
  reject(
    'a foreign header or the supplied order silently replaced a missing role',
  );
  assert.equal(
    fulfillmentBinding({
      ...target,
      entities: [supplied.order],
      relations: [],
    }),
    null,
  );
});

// One storage target holds two graphs. Only the shared stock movement,
// on-hand balance and masters keep their identities.
async function secondOutboundGraph() {
  const target = await governedStorageTarget();
  const supplied = fulfillmentBinding(target)!;
  const ids = new Map<string, string>();
  const entities = [
    'order',
    'orderLine',
    'shipment',
    'shipmentLine',
    'reservation',
    'reservationBalance',
    'shipped',
  ] as const;
  for (const role of entities) {
    const original = supplied[role];
    const entityId = 'northstar.app:entity.dispatch_' + String(ids.size);
    ids.set(original.entityId, entityId);
    target.entities.unshift({
      ...structuredClone(original),
      entityId,
      physicalTableName: physicalNameFor('table', entityId),
    });
  }
  const links = {
    documentOrder: 'shipment_order',
    documentSupersedes: 'shipment_supersedes',
    lineDocument: 'shipment_line_shipment',
    lineOrderLine: 'shipment_line_order_line',
    lineReservation: 'shipment_line_reservation',
    orderLineOrder: 'sales_order_line_order',
    reservationOrderLine: 'reservation_order_line',
    shippedOrderLine: 'sales_order_shipped_order_line',
    balanceReservation: 'reservation_balance_reservation',
  } satisfies Record<
    Exclude<keyof FulfillmentRoleIds, 'movement' | 'stockLineFields'>,
    string
  >;
  const copy = (key: keyof typeof links) => {
    const original = target.relations.find(
      (r) => r.relationId === 'northstar.app:relation.' + links[key],
    )!;
    const relationId =
      'northstar.app:relation.route_' + String(target.relations.length);
    target.relations.unshift({
      ...original,
      relationId,
      sourceEntityId: ids.get(original.sourceEntityId)!,
      targetEntityId: ids.get(original.targetEntityId)!,
      relationColumn: {
        ...original.relationColumn,
        physicalName: physicalNameFor('column', relationId),
      },
    });
    return relationId;
  };
  const roles: FulfillmentRoleIds = {
    documentOrder: copy('documentOrder'),
    documentSupersedes: copy('documentSupersedes'),
    lineDocument: copy('lineDocument'),
    lineOrderLine: copy('lineOrderLine'),
    lineReservation: copy('lineReservation'),
    orderLineOrder: copy('orderLineOrder'),
    reservationOrderLine: copy('reservationOrderLine'),
    shippedOrderLine: copy('shippedOrderLine'),
    balanceReservation: copy('balanceReservation'),
    movement: supplied.movement.entityId,
  };
  const edge = (key: keyof typeof links) =>
    target.relations.find((r) => r.relationId === roles[key])!;
  return { target, supplied, ids, entities, links, roles, edge };
}

test('SHIPPING: explicit links select the entire second graph and its columns independently of ordering', async () => {
  const { target, supplied, ids, entities, links, roles, edge } =
    await secondOutboundGraph();
  for (let pass = 0; pass < 2; pass++) {
    const chosen = fulfillmentBinding(target, roles)!;
    const legacy = fulfillmentBinding(target)!;
    for (const key of entities) {
      assert.equal(
        chosen[key].entityId,
        ids.get(supplied[key].entityId),
        'the supplied graph shadowed a selected role',
      );
      assert.equal(legacy[key], supplied[key]);
    }
    for (const key of [
      'movement',
      'balance',
      'item',
      'location',
      'party',
      'partyRole',
    ] as const)
      assert.equal(chosen[key], supplied[key]);
    for (const key of Object.keys(links) as (keyof typeof links)[]) {
      const resolved = edge(key);
      const source = target.entities.find(
        (e) => e.entityId === resolved.sourceEntityId,
      )!;
      assert.equal(
        fulfillmentRelation(chosen, source, links[key]),
        resolved.relationColumn.physicalName,
        'a supplied link shadowed the selected column',
      );
    }
    assert.equal(
      fulfillmentRelation(chosen, chosen.partyRole, 'party_role_party'),
      fulfillmentRelation(legacy, legacy.partyRole, 'party_role_party'),
    );
    assert.throws(
      () => fulfillmentRelation(chosen, supplied.shipment, 'shipment_order'),
      { code: 'INVENTORY_POSTING_STORAGE_INVALID' },
    );
    target.relations.reverse();
    target.entities.reverse();
  }
});

test('SHIPPING: an explicit graph refuses missing, crossed and aliased links even with all supplied links present', async () => {
  const { target, supplied, roles, links, edge } = await secondOutboundGraph();
  const invalid = { code: 'INVENTORY_POSTING_STORAGE_INVALID' };
  const reject = (reason: string) =>
    assert.throws(() => fulfillmentBinding(target, roles), invalid, reason);
  for (const key of Object.keys(links) as (keyof typeof links)[]) {
    assert.throws(
      () =>
        fulfillmentBinding(target, {
          ...roles,
          [key]: 'northstar.app:relation.absent',
        }),
      invalid,
      'a supplied relation filled a missing role',
    );
    assert.throws(
      () =>
        fulfillmentBinding(target, {
          ...roles,
          [key]: 'northstar.app:relation.' + links[key],
        }),
      invalid,
      'a supplied relation crossed the selected graph',
    );
  }
  assert.throws(
    () =>
      fulfillmentBinding(target, {
        ...roles,
        movement: supplied.balance.entityId,
      }),
    invalid,
  );
  const previous = edge('documentSupersedes');
  previous.targetEntityId = supplied.shipment.entityId;
  reject('a correction referred to the supplied document');
  previous.targetEntityId = previous.sourceEntityId;
  previous.relationColumn.nullable = false;
  reject('the correction link was mandatory');
  previous.relationColumn.nullable = true;
  const child = edge('lineDocument');
  child.sourceEntityId = supplied.shipmentLine.entityId;
  reject('the ownership edge came from another document line');
  child.sourceEntityId = edge('lineOrderLine').sourceEntityId;
  child.relationColumn.physicalName =
    edge('lineReservation').relationColumn.physicalName;
  reject('the ownership and reservation edges shared a physical column');
});

test('outbound: one index keeps two complete action sets on their own storage graphs', async () => {
  const { target, supplied: first, roles } = await secondOutboundGraph();
  const second = fulfillmentBinding(target, roles)!;
  const operations = (suffix: string) => ({
    post: 'northstar.app:operation.route_' + suffix + '_0',
    reserve: 'northstar.app:operation.route_' + suffix + '_1',
    release: 'northstar.app:operation.route_' + suffix + '_2',
    close: 'northstar.app:operation.route_' + suffix + '_3',
    cancel: 'northstar.app:operation.route_' + suffix + '_4',
  });
  const a = operations('a'),
    b = operations('b');
  const sets = [
    { binding: first, operations: a },
    { binding: second, operations: b },
  ];
  const resolve = outboundActionSets(sets);
  assert.ok(resolve);
  for (const [action, role] of [
    ['post', 'shipment'],
    ['reserve', 'reservation'],
    ['release', 'reservation'],
    ['close', 'order'],
    ['cancel', 'order'],
  ] as const) {
    const one = resolve(a[action], first[role].entityId);
    const two = resolve(b[action], second[role].entityId);
    assert.equal(one?.binding, first);
    assert.equal(two?.binding, second, 'selected the wrong order graph');
    assert.equal(two?.action, action);
    assert.equal(two?.role, role);
    assert.equal(resolve(a[action], second[role].entityId), null);
    assert.equal(resolve(b[action], first[role].entityId), null);
  }
  assert.equal(outboundActionSets([]), null);
  assert.equal(
    outboundActionSets([
      sets[0]!,
      { binding: second, operations: { ...b, post: a.close } },
    ]),
    null,
    'operation reused by another graph',
  );
  assert.equal(
    outboundActionSets([sets[0]!, { binding: first, operations: b }]),
    null,
    'two action sets claimed one target',
  );
  assert.equal(
    outboundActionSets([
      sets[0]!,
      {
        binding: second,
        operations: { ...b, post: 'foreign:operation.route_b_0' },
      },
    ]),
    null,
  );
  const original = b.post;
  b.post = a.post;
  assert.equal(resolve(original, second.shipment.entityId)?.binding, second);
});

import { postingReaderMatches } from '../../packages/canonical-model/src/document-posting-engines.js';
import { QUANTITY_ENTRY_OPERATION_READER } from '../../packages/canonical-model/src/quantity-entry-schema.js';
import { inboundActions } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import {
  receiptBinding,
  receiptLineColumn,
  receiptRelation,
} from '../../packages/postgres-provider/src/goods-receipt.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { documentPostingReleaseProblem } from '../../packages/compiler/src/document-posting-admission.js';
import { parseNormalizedApplicationPackageJson } from '../../packages/canonical-model/src/index.js';
import {
  orderActionCatalog,
  ORDER_ACTION_OPERATION_READER,
} from '../../packages/canonical-model/src/order-action.js';

import {
  configured,
  configuredOrderSource,
  members,
  operation,
} from '../helpers/configured-order-source.js';

test('released order actions select eleven renamed operations and refuse incomplete or crossed authority', () => {
  type Item = {
    operationId: string;
    orderAction?: { bindingVersion: string; action: string };
    excludedRoleKeys?: string[];
    permissionId: string;
    readBackQueryId: string;
  };
  const app = configuredOrderSource();
  const bytes = normalizedBytes({
    ...app,
    operationRoleNarrowings: [
      { operationId: configured(10), roleKey: 'dispatch' },
    ],
  });
  const definition = parseNormalizedApplicationPackageJson(bytes);
  const input = compilerInput(bytes);
  const release = compileApplicationRelease(
    {
      ...input,
      profile: {
        ...MODULE_COMPILER_PROFILE,
        languageVersion: input.profile.languageVersion,
        normalizationProfileVersion: input.profile.normalizationProfileVersion,
      },
    },
    readUnboundPermissionAcknowledgementFor(
      'apps/web/release/app.authored.json',
      'northstar.app:package.application',
    ),
  );
  assert.ok(release.status === 'compiled', JSON.stringify(release.diagnostics));
  const family = PROJECTION_FAMILY_IDS.operationCatalog;
  const catalog = projectionPayload<{ operations: Item[] }>(release, family);
  const queries = projectionPayload(
    release,
    PROJECTION_FAMILY_IDS.queryCatalog,
  );
  const storage = projectionPayload<StorageTargetPayloadV1>(
    release,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  assert.equal(
    release.bundle.releaseManifest.projections.find(
      (p) => p.familyId === family,
    )?.requiredRuntimeCapability.minimumVersion,
    ORDER_ACTION_OPERATION_READER,
    'old reader admitted configured order actions',
  );
  assert.equal(
    parsePinnedOperationCatalog(catalog).filter((o) => 'orderAction' in o)
      .length,
    11,
  );
  const receive = receiptBinding(storage);
  const ship = fulfillmentBinding(storage);
  assert.ok(receive && ship);
  const inbound = inboundActions(receive, catalog);
  const outbound = outboundActions(ship, catalog);
  assert.ok(inbound && outbound);
  for (const [i, [legacy, action, entity]] of members.entries()) {
    const target = 'northstar.app:entity.' + entity;
    const lookup: (
      operationId: string,
      entityId: string,
    ) => { readonly action: string } | null = i < 6 ? inbound : outbound;
    assert.equal(
      lookup(configured(i), target)?.action,
      action,
      'released operation was not selected',
    );
    assert.equal(
      lookup(operation(legacy), target),
      null,
      'legacy action leaked into a configured set',
    );
  }
  const change = (index: number, mutate: (op: Item) => void) => {
    const altered = structuredClone(catalog);
    mutate(
      altered.operations.find((o) => o.operationId === configured(index))!,
    );
    return altered;
  };
  const outboundOnly = {
    operations: catalog.operations.filter(
      (o) =>
        o.orderAction &&
        members.slice(6).some((_, i) => o.operationId === configured(i + 6)),
    ),
  };
  assert.ok(orderActionCatalog(outboundOnly)?.outbound);
  assert.equal(
    postingReaderMatches(
      outboundOnly,
      QUANTITY_ENTRY_OPERATION_READER,
      ORDER_ACTION_OPERATION_READER,
    ),
    true,
  );
  assert.equal(
    postingReaderMatches(
      outboundOnly,
      QUANTITY_ENTRY_OPERATION_READER,
      ORDER_ACTION_OPERATION_READER - 1,
    ),
    false,
    'quantity entry masked the order reader',
  );
  const legacyCollision = change(0, (o) => {
    o.operationId = operation('shipment_post');
  });
  assert.equal(
    orderActionCatalog(legacyCollision),
    null,
    'another engine claimed a legacy ID',
  );
  assert.equal(
    documentPostingReleaseProblem(definition, catalog, queries, storage),
    undefined,
  );
  const unrestricted = change(10, (o) => {
    assert.deepEqual(o.excludedRoleKeys, ['dispatch']);
    delete o.excludedRoleKeys;
  });
  assert.equal(
    documentPostingReleaseProblem(definition, unrestricted, queries, storage)
      ?.reason,
    'catalog',
    'a restricted action lost its role exclusion',
  );
  const partial = change(2, (o) => {
    delete o.orderAction;
  });
  assert.equal(
    orderActionCatalog(partial),
    null,
    'accepted a partial action set',
  );
  assert.throws(
    () => parsePinnedOperationCatalog(partial),
    /complete authorized set/u,
  );
  assert.equal(inboundActions(receive, partial), null);
  const crossed = change(9, (o) => {
    o.permissionId = 'northstar.app:permission.sales_order_cancel';
  });
  assert.equal(
    orderActionCatalog(crossed),
    null,
    'accepted another action grant',
  );
  const exchanged = structuredClone(catalog);
  for (const i of [4, 5]) {
    const entry = exchanged.operations.find(
      (o) => o.operationId === configured(i),
    )!;
    entry.orderAction!.action = i === 4 ? 'quantity' : 'amend';
  }
  assert.equal(
    orderActionCatalog(exchanged),
    null,
    'approved and fact-limited writes exchanged actions',
  );
  const duplicate = change(5, (o) => {
    o.orderAction!.action = 'amend';
  });
  assert.equal(
    orderActionCatalog(duplicate),
    null,
    'accepted duplicate same-grant actions',
  );
  const wrongRead = change(0, (o) => {
    o.readBackQueryId = 'northstar.app:query.shipment_get';
  });
  assert.equal(
    documentPostingReleaseProblem(definition, wrongRead, queries, storage)
      ?.reason,
    'catalog',
    'crossed read-back passed release admission',
  );
  const renamedAgain = change(6, (o) => {
    o.operationId = operation('different_step');
  });
  assert.equal(
    documentPostingReleaseProblem(definition, renamedAgain, queries, storage)
      ?.reason,
    'catalog',
    'operation substitution passed release admission',
  );
  const malformed = change(10, (o) => {
    o.orderAction!.bindingVersion = 'orderAction/v2';
  });
  assert.equal(outboundActions(ship, malformed), null);
});

import { stockAccountingProblem } from '../../packages/canonical-model/src/stock-accounting.js';

test('configured stock posting preserves the original engine, document, action and confirmation', () => {
  const action = { bindingVersion: 'orderAction/v1', action: 'post' };
  const receipt = {
    operationId: configured(0),
    orderAction: action,
    tier: 'o1',
    confirmation: 'humanRequired',
    effect: {
      kind: 'registeredCapabilityEffect',
      capability: { targetId: 'northstar.purchasing:capability.receiving' },
    },
    stockBinding: {
      bindingVersion: 'stockAccounting/v1',
      familyId: 'northstar.app:entity.goods_receipt',
      effect: 'receipt',
      assetRole: 'northstar.ledger:role.inventory_asset',
      counterRole: 'northstar.ledger:role.accrued_liability',
    },
  };
  const problem = (op: Parameters<typeof stockAccountingProblem>[0]) =>
    stockAccountingProblem(op, receipt.stockBinding.familyId);
  assert.equal(
    problem(receipt),
    undefined,
    'declared receipt refused its configured operation',
  );
  const invalid = 'stockAccountingBinding';
  assert.equal(
    problem({ ...receipt, orderAction: undefined }),
    invalid,
    'a renamed post ran without an order action',
  );
  assert.equal(
    problem({ ...receipt, orderAction: { ...action, action: 'close' } }),
    invalid,
    'a non-post action could book a receipt',
  );
  assert.equal(
    problem({
      ...receipt,
      orderAction: { ...action, bindingVersion: 'orderAction/v2' },
    }),
    invalid,
  );
  assert.equal(problem({ ...receipt, confirmation: 'none' }), invalid);
  assert.equal(
    problem({
      ...receipt,
      stockBinding: {
        ...receipt.stockBinding,
        counterRole: 'northstar.ledger:role.cost_of_sales',
      },
    }),
    invalid,
  );
  assert.equal(
    stockAccountingProblem(receipt, 'northstar.app:entity.shipment'),
    invalid,
  );
  const shipment = {
    ...receipt,
    operationId: configured(6),
    effect: {
      ...receipt.effect,
      capability: { targetId: 'northstar.sales:capability.fulfillment' },
    },
    stockBinding: {
      ...receipt.stockBinding,
      familyId: 'northstar.app:entity.shipment',
      effect: 'shipment',
      counterRole: 'northstar.ledger:role.cost_of_sales',
    },
  };
  assert.equal(
    stockAccountingProblem(shipment, shipment.stockBinding.familyId),
    undefined,
  );
  assert.equal(problem({ ...receipt, effect: shipment.effect }), invalid);
  const transfer = {
    ...receipt,
    effect: {
      ...receipt.effect,
      capability: { targetId: 'northstar.inventory:capability.posting' },
    },
    stockBinding: {
      ...receipt.stockBinding,
      familyId: 'northstar.app:entity.inventory_transaction',
      effect: 'transfer',
      counterRole: 'northstar.ledger:role.inventory_asset',
    },
  };
  assert.equal(
    stockAccountingProblem(transfer, transfer.stockBinding.familyId),
    invalid,
    'order action admitted an unrelated posting engine',
  );
  assert.equal(
    stockAccountingProblem(
      {
        ...transfer,
        operationId: operation('inventory_transaction_post'),
        orderAction: undefined,
      },
      transfer.stockBinding.familyId,
    ),
    undefined,
  );
});

test('configured stock line uses selected outbound fields beside the original three', async () => {
  const { target, supplied, roles } = await secondOutboundGraph();
  const line = fulfillmentBinding(target, roles)!.shipmentLine;
  const { item, quantity, unit, fields } = alternateStockColumns(
    line,
    'shipment_line',
    'dispatch',
  );
  const select = () =>
    fulfillmentBinding(target, { ...roles, stockLineFields: fields })!;
  const selected = select();
  assert.deepEqual(
    ['item_id', 'quantity', 'unit_id'].map((name) =>
      fulfillmentLineColumn(selected, name),
    ),
    [item.physicalName, quantity.physicalName, unit.physicalName],
    'shipment ignored chosen fields',
  );
  assert.notEqual(
    fulfillmentLineColumn(supplied, 'unit_id'),
    unit.physicalName,
  );
  const invalid = { code: 'INVENTORY_POSTING_STORAGE_INVALID' };
  assert.throws(
    () =>
      fulfillmentBinding(target, {
        ...roles,
        stockLineFields: { ...fields, unit_id: fields.item_id },
      }),
    invalid,
    'shipment accepted item as unit',
  );
  quantity.fieldContract.bounds.scale = 2;
  assert.throws(select, invalid, 'shipment accepted a narrower quantity');
  quantity.fieldContract.bounds.scale = 18;
  unit.fieldContract.fieldId = item.canonicalFieldId;
  assert.throws(select, invalid, 'shipment accepted another field contract');
  unit.fieldContract.fieldId = fields.unit_id;
  const edge = target.relations.find(
    (r) => r.sourceEntityId === line.entityId,
  )!;
  edge.relationColumn.physicalName = unit.physicalName;
  assert.throws(select, invalid, 'shipment accepted a relation as its unit');
});

// Author both sets of fields before compilation. No storage artifact is
// edited, and there is no active release to supply the original field IDs.
test('one compiled stock definition reads new quantities, units and items on both sides', () => {
  const field = (name: string) => 'northstar.app:field.' + name;
  const relation = (name: string) => 'northstar.app:relation.' + name;
  const refs = new Map<string, string>();
  const choose = (family: string, alias: string) => {
    const select = (slot: string, key: string) => {
      const id = field('custom_' + alias + '_' + key);
      refs.set(field(family + '_' + slot), id);
      return id;
    };
    return {
      item_id: select('item_id', 'resource'),
      quantity: select('quantity', 'amount'),
      unit_id: select('unit_id', 'measure'),
    };
  };
  const inbound = choose('goods_receipt_line', 'inbound');
  const outbound = choose('shipment_line', 'outbound');
  const rename = <T>(definition: T): T =>
    JSON.parse(
      JSON.stringify(definition, (_key, value: unknown) =>
        typeof value === 'string' ? (refs.get(value) ?? value) : value,
      ),
    ) as T;
  const release = compiledOrderRelease(rename(configuredOrderSource()), rename);
  const storage = projectionPayload<StorageTargetPayloadV1>(
    release,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  const catalog = projectionPayload(
    release,
    PROJECTION_FAMILY_IDS.operationCatalog,
  );
  assert.equal(
    storage.entities
      .flatMap((e) => e.columns)
      .some((c) => refs.has(c.canonicalFieldId)),
    false,
  );
  const movement = 'northstar.app:entity.inventory_movement';
  const received = receiptBinding(storage, {
    receiptOrder: relation('goods_receipt_order'),
    receiptSupersedes: relation('goods_receipt_supersedes'),
    lineReceipt: relation('goods_receipt_line_receipt'),
    lineOrderLine: relation('goods_receipt_line_order_line'),
    orderLineOrder: relation('purchase_order_line_order'),
    receivedOrderLine: relation('purchase_order_received_order_line'),
    movement,
    stockLineFields: inbound,
  });
  const shipped = fulfillmentBinding(storage, {
    documentOrder: relation('shipment_order'),
    documentSupersedes: relation('shipment_supersedes'),
    lineDocument: relation('shipment_line_shipment'),
    lineOrderLine: relation('shipment_line_order_line'),
    lineReservation: relation('shipment_line_reservation'),
    orderLineOrder: relation('sales_order_line_order'),
    reservationOrderLine: relation('reservation_order_line'),
    shippedOrderLine: relation('sales_order_shipped_order_line'),
    balanceReservation: relation('reservation_balance_reservation'),
    movement,
    stockLineFields: outbound,
  });
  assert.ok(received && shipped);
  const buy = inboundActions(received, catalog);
  const sell = outboundActions(shipped, catalog);
  assert.ok(buy && sell);
  for (const [index, [legacy, action, record]] of members.entries()) {
    const lookup: (
      operationId: string,
      entityId: string,
    ) => { readonly action: string } | null = index < 6 ? buy : sell;
    const entity = 'northstar.app:entity.' + record;
    assert.equal(
      lookup(configured(index), entity)?.action,
      action,
      'missing configured ' + legacy,
    );
    assert.equal(
      lookup(operation(legacy), entity),
      null,
      'stale operation ID for ' + legacy,
    );
  }
  const receive = buy(configured(0), received.receipt.entityId);
  const ship = sell(configured(6), shipped.shipment.entityId);
  assert.ok(receive && ship);
  assert.equal(receive.action, 'post');
  assert.equal(ship.action, 'post');
  assert.equal(buy(configured(6), received.receipt.entityId), null);
  assert.equal(sell(configured(0), shipped.shipment.entityId), null);
  for (const key of ['item_id', 'quantity', 'unit_id'] as const) {
    assert.equal(
      receiptLineColumn(receive.binding, key),
      physicalNameFor('column', inbound[key]),
    );
    assert.equal(
      fulfillmentLineColumn(ship.binding, key),
      physicalNameFor('column', outbound[key]),
    );
  }
});

test('released stock fields select six columns without caller roles and refuse drift', () => {
  const app = configuredOrderSource(false, 'renamed');
  const definition = parseNormalizedApplicationPackageJson(
    normalizedBytes(app),
  );
  const release = compiledOrderRelease(app, (value) => value);
  const family = PROJECTION_FAMILY_IDS.operationCatalog;
  const catalog = projectionPayload<typeof app>(release, family);
  const queries = projectionPayload(
    release,
    PROJECTION_FAMILY_IDS.queryCatalog,
  );
  const storage = projectionPayload<StorageTargetPayloadV1>(
    release,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  const receipt = 'northstar.app:entity.goods_receipt_line';
  const shipment = 'northstar.app:entity.shipment_line';
  const inbound = {
    item_id: 'northstar.app:field.custom_inbound_resource',
    quantity: 'northstar.app:field.custom_inbound_amount',
    unit_id: 'northstar.app:field.custom_inbound_measure',
  };
  const outbound = {
    item_id: 'northstar.app:field.custom_outbound_resource',
    quantity: 'northstar.app:field.custom_outbound_amount',
    unit_id: 'northstar.app:field.custom_outbound_measure',
  };
  const lines = { [receipt]: inbound, [shipment]: outbound };
  assert.deepEqual(
    storage.orderStockLines,
    lines,
    'release lost the six stock field IDs',
  );
  assert.equal(
    release.bundle.releaseManifest.projections.find(
      (p) => p.familyId === family,
    )?.requiredRuntimeCapability.minimumVersion,
    119,
    'v2 did not require operation reader 119',
  );
  const matches = (value: unknown, floor: number) =>
    postingReaderMatches(value, QUANTITY_ENTRY_OPERATION_READER, floor);
  assert.equal(
    matches(configuredOrderSource(), 118),
    true,
    'v1 lost reader 118',
  );
  assert.equal(matches(catalog, 118), false, 'reader 118 accepted v2 fields');
  assert.equal(matches(catalog, 119), true, 'reader 119 refused v2 fields');

  const problem = (target: unknown) =>
    documentPostingReleaseProblem(definition, catalog, queries, target);
  assert.equal(
    problem(storage),
    undefined,
    'valid stock fields failed release admission',
  );
  const received = receiptBinding(storage);
  const shipped = fulfillmentBinding(storage);
  assert.ok(received && shipped);
  assert.ok(
    received.stockLineColumns && shipped.stockLineColumns,
    'post ignored the released stock fields',
  );
  for (const slot of ['item_id', 'quantity', 'unit_id'] as const) {
    assert.equal(
      receiptLineColumn(received, slot),
      physicalNameFor('column', inbound[slot]),
      'receipt ignored released ' + slot,
    );
    assert.equal(
      fulfillmentLineColumn(shipped, slot),
      physicalNameFor('column', outbound[slot]),
      'shipment ignored released ' + slot,
    );
  }
  assert.equal(
    inboundActions(received, catalog)?.(
      configured(0),
      received.receipt.entityId,
    )?.action,
    'post',
  );
  assert.equal(
    outboundActions(shipped, catalog)?.(
      configured(6),
      shipped.shipment.entityId,
    )?.action,
    'post',
  );

  const missing = { ...storage };
  delete missing.orderStockLines;
  assert.ok(problem(missing), 'admission accepted missing stock fields');
  assert.ok(
    problem({ ...storage, orderStockLines: { [receipt]: inbound } }),
    'admission silently dropped the shipment stock fields',
  );
  // Keep both endpoints and ownership, but disconnect the actual writer.
  for (const name of ['goods_receipt_line_receipt', 'shipment_line_shipment']) {
    const detached = structuredClone(storage);
    const link = detached.relations.find(
      (r) => r.relationId === 'northstar.app:relation.' + name,
    )!;
    link.relationId = 'northstar.app:relation.different_link';
    assert.ok(problem(detached), 'admission ignored the stock writer link');
    // Even the other engine must refuse the incomplete release.
    assert.throws(
      () =>
        name === 'shipment_line_shipment'
          ? receiptBinding(detached)
          : fulfillmentBinding(detached),
      { code: 'INVENTORY_POSTING_STORAGE_INVALID' },
      'binding ignored a detached stock graph',
    );
  }

  const switched = structuredClone(storage);
  const parent = switched.relations.find(
    (r) => r.relationId === 'northstar.app:relation.shipment_line_shipment',
  )!;
  const reservation = switched.relations.find(
    (r) => r.relationId === 'northstar.app:relation.shipment_line_reservation',
  )!;
  [
    parent.relationColumn.physicalName,
    reservation.relationColumn.physicalName,
  ] = [
    reservation.relationColumn.physicalName,
    parent.relationColumn.physicalName,
  ];
  assert.ok(
    problem(switched),
    'admission selected a reservation as the shipment parent',
  );
  assert.throws(
    () => fulfillmentBinding(switched),
    { code: 'INVENTORY_POSTING_STORAGE_INVALID' },
    'binding selected a reservation as the shipment parent',
  );
  parent.relationColumn.physicalName = physicalNameFor(
    'column',
    parent.relationId + '/target-record-id',
  );
  reservation.relationColumn.physicalName = parent.relationColumn.physicalName;
  assert.ok(
    problem(switched),
    'two relationships share the shipment parent column',
  );

  assert.ok(
    problem({
      ...storage,
      orderStockLines: {
        ...lines,
        'northstar.app:entity.sales_order_line': outbound,
      },
    }),
    'admission accepted an extra stock line',
  );
  type Entity = StorageTargetPayloadV1['entities'][number];
  const column = (line: Entity, id: string) =>
    line.columns.find((c) => c.canonicalFieldId === id)!;
  // A different, structurally valid column still lacks release authority.
  const forged = 'northstar.app:field.custom_other_resource';
  const changedStorage = structuredClone(storage);
  const receiptLine = changedStorage.entities.find(
    (e) => e.entityId === receipt,
  )!;
  const alternate = structuredClone(column(receiptLine, inbound.item_id));
  alternate.canonicalFieldId = forged;
  alternate.fieldContract.fieldId = forged;
  alternate.physicalName = physicalNameFor('column', forged);
  receiptLine.columns.push(alternate);
  assert.ok(
    problem({
      ...changedStorage,
      orderStockLines: { ...lines, [receipt]: { ...inbound, item_id: forged } },
    }),
    'admission accepted forged stock fields',
  );

  // The action sets still pass catalog validation. Each executor must compare
  // its post's fields with the actual storage it will use.
  function changedCatalog(index: number) {
    const changed = structuredClone(catalog);
    changed.operations.find(
      (op) => op.operationId === configured(index),
    )!.orderAction!.stockLineFields!.item_id = forged;
    assert.ok(orderActionCatalog(changed));
    assert.ok(
      documentPostingReleaseProblem(definition, changed, queries, storage),
      'admission accepted a different stock field in the catalog',
    );
    return changed;
  }
  assert.equal(
    inboundActions(received, changedCatalog(0)),
    null,
    'receipt trusted a forged stock catalog',
  );
  assert.equal(
    outboundActions(shipped, changedCatalog(6)),
    null,
    'shipment trusted a forged stock catalog',
  );

  // Leave the field map identical to the authored declaration. Each broken
  // physical contract must fail at admission and again at direct binding.
  function refused(
    owner: string,
    reason: string,
    change: (line: Entity, other: Entity) => void,
  ) {
    const altered = structuredClone(storage);
    const line = (id: string) =>
      altered.entities.find((e) => e.entityId === id)!;
    change(line(owner), line(owner === receipt ? shipment : receipt));
    assert.ok(problem(altered), 'admission accepted ' + reason);
    assert.throws(
      () =>
        owner === receipt
          ? receiptBinding(altered)
          : fulfillmentBinding(altered),
      { code: 'INVENTORY_POSTING_STORAGE_INVALID' },
      'runtime accepted ' + reason,
    );
  }
  refused(receipt, 'an aliased stock column', (line) => {
    column(
      line,
      'northstar.app:field.goods_receipt_line_line_number',
    ).physicalName = column(line, inbound.item_id).physicalName;
  });
  refused(shipment, 'a narrower stock quantity', (line) => {
    column(line, outbound.quantity).postgresqlType = 'numeric(38,2)';
  });
  refused(receipt, 'a stock field with two owners', (line, other) => {
    other.columns.push(structuredClone(column(line, inbound.unit_id)));
  });
  refused(shipment, 'both legacy and selected stock quantities', (line) => {
    const old = structuredClone(column(line, outbound.quantity));
    old.canonicalFieldId = 'northstar.app:field.shipment_line_quantity';
    old.fieldContract.fieldId = old.canonicalFieldId;
    old.physicalName = physicalNameFor('column', old.canonicalFieldId);
    line.columns.push(old);
  });
});

test('released stock fields cannot be withdrawn from existing stock lines', () => {
  const app = configuredOrderSource(false, 'renamed');
  const first = compiledOrderRelease(app, (v) => v);
  const policy = readUnboundPermissionAcknowledgementFor(
    'apps/web/release/app.authored.json',
    'northstar.app:package.application',
  );
  function recompile() {
    const input = compilerInput(
      normalizedBytes(app),
      expectedActiveReleaseFrom(first),
    );
    return compileApplicationRelease(
      {
        ...input,
        profile: {
          ...MODULE_COMPILER_PROFILE,
          languageVersion: input.profile.languageVersion,
          normalizationProfileVersion:
            input.profile.normalizationProfileVersion,
        },
      },
      policy,
    );
  }
  const unchanged = recompile();
  assert.equal(
    unchanged.status,
    'compiled',
    JSON.stringify(unchanged.diagnostics),
  );
  app.operations.find((op) => op.operationId === configured(6))!.orderAction = {
    bindingVersion: 'orderAction/v1',
    action: 'post',
  };
  const changed = recompile();
  assert.ok(
    changed.status === 'failed' &&
      changed.diagnostics.some(
        (d) =>
          d.code === 'COMPILER_STORAGE_TRANSITION_UNSUPPORTED' &&
          d.path === '$.orderStockLines',
      ),
    'compiler allowed stock fields to be withdrawn',
  );
});

test('released receipt cost pins one nullable decimal and refuses crossed roles', () => {
  const app = configuredOrderSource(true, 'priced');
  const definition = parseNormalizedApplicationPackageJson(
    normalizedBytes(app),
  );
  const release = compiledOrderRelease(app, (value) => value);
  const family = PROJECTION_FAMILY_IDS.operationCatalog;
  const catalog = projectionPayload<typeof app>(release, family);
  const queries = projectionPayload(
    release,
    PROJECTION_FAMILY_IDS.queryCatalog,
  );
  const storage = projectionPayload<StorageTargetPayloadV1>(
    release,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  const id = 'northstar.app:entity.goods_receipt_line';
  assert.equal(
    Object.hasOwn(storage, 'orderReceiptOrigins'),
    false,
    'v3 emitted a receipt origin',
  );
  const cost = 'northstar.app:field.custom_received_rate';
  const fields = {
    item_id: 'northstar.app:field.custom_inbound_resource',
    quantity: 'northstar.app:field.custom_inbound_amount',
    unit_id: 'northstar.app:field.custom_inbound_measure',
    unit_cost: cost,
  };
  assert.deepEqual(
    storage.orderStockLines,
    { [id]: fields },
    'release dropped the receipt cost',
  );
  assert.equal(
    release.bundle.releaseManifest.projections.find(
      (p) => p.familyId === family,
    )?.requiredRuntimeCapability.minimumVersion,
    121,
    'receipt cost requires reader 121',
  );
  assert.equal(
    postingReaderMatches(catalog, QUANTITY_ENTRY_OPERATION_READER, 120),
    false,
  );
  assert.equal(
    postingReaderMatches(catalog, QUANTITY_ENTRY_OPERATION_READER, 121),
    true,
  );
  const problem = (target: unknown) =>
    documentPostingReleaseProblem(definition, catalog, queries, target);
  assert.equal(problem(storage), undefined);
  const received = receiptBinding(storage);
  assert.ok(received);
  assert.equal(
    received.stockLineColumns?.unit_cost,
    physicalNameFor('column', cost),
    'post ignored the selected cost',
  );
  assert.equal(
    receiptLineColumn(received, 'unit_cost'),
    physicalNameFor('column', cost),
    'post ignored the selected cost',
  );
  assert.equal(
    inboundActions(received, catalog)?.(
      configured(0),
      received.receipt.entityId,
    )?.action,
    'post',
  );
  const crossed = structuredClone(catalog);
  crossed.operations.find(
    (op) => op.operationId === configured(6),
  )!.orderAction = {
    bindingVersion: 'orderAction/v3',
    action: 'post',
    stockLineFields: fields,
  };
  assert.equal(
    orderActionCatalog(crossed),
    null,
    'shipment accepted a receiving cost',
  );
  const missing = structuredClone(catalog);
  delete missing.operations.find((op) => op.operationId === configured(0))!
    .orderAction!.stockLineFields!.unit_cost;
  assert.equal(
    orderActionCatalog(missing),
    null,
    'v3 silently used the legacy unit cost',
  );
  const wrong = {
    ...storage,
    orderStockLines: { [id]: { ...fields, unit_cost: fields.quantity } },
  };
  assert.ok(problem(wrong));
  assert.throws(
    () => receiptBinding(wrong),
    /Stock line fields/,
    'quantity substituted for receipt cost',
  );
  const broken = () => {
    const target = structuredClone(storage);
    const line = target.entities.find((e) => e.entityId === id)!;
    const col = line.columns.find((c) => c.canonicalFieldId === cost)!;
    return { target, col };
  };
  const required = broken();
  required.col.fieldContract!.required = true;
  assert.ok(problem(required.target), 'cost contract lost absence');
  const notNull = broken();
  notNull.col.nullable = false;
  assert.ok(problem(notNull.target), 'physical cost column lost absence');
  const stale = broken();
  stale.col.fieldContract!.bounds.scale = 2;
  assert.ok(problem(stale.target), 'cost accepted reduced precision');
});

test('released receipt origin binds the selected order line and preserves posted history', () => {
  const app = configuredOrderSource(true, 'linked');
  const definition = normalizeApplicationPackage(app);
  const release = compiledOrderRelease(app, (v) => v);
  const family = PROJECTION_FAMILY_IDS.operationCatalog;
  const catalog = projectionPayload<typeof app>(release, family);
  const queries = projectionPayload(
    release,
    PROJECTION_FAMILY_IDS.queryCatalog,
  );
  const storage = projectionPayload<StorageTargetPayloadV1>(
    release,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  const line = 'northstar.app:entity.goods_receipt_line';
  const legacy = 'northstar.app:relation.goods_receipt_line_order_line';
  const origin = 'northstar.app:relation.custom_receipt_origin';
  assert.deepEqual(
    storage.orderReceiptOrigins,
    { [line]: origin },
    'release dropped the receipt origin',
  );
  assert.equal(
    release.bundle.releaseManifest.projections.find(
      (p) => p.familyId === family,
    )?.requiredRuntimeCapability.minimumVersion,
    122,
    'receipt origin requires reader 122',
  );
  assert.equal(
    postingReaderMatches(catalog, QUANTITY_ENTRY_OPERATION_READER, 121),
    false,
    'reader 121 accepted a receipt origin',
  );
  assert.equal(
    postingReaderMatches(catalog, QUANTITY_ENTRY_OPERATION_READER, 122),
    true,
  );
  const problem = (target: StorageTargetPayloadV1) =>
    documentPostingReleaseProblem(definition, catalog, queries, target);
  assert.equal(problem(storage), undefined);
  const received = receiptBinding(storage);
  assert.ok(received);
  assert.equal(
    receiptRelation(received, received.line, 'goods_receipt_line_order_line'),
    physicalNameFor('column', origin + '/target-record-id'),
    'posting ignored the selected receipt origin',
  );
  const post = (source: typeof app, index = 0) =>
    source.operations.find((op) => op.operationId === configured(index))!;
  const action = post(catalog).orderAction!;
  assert.equal(action.bindingVersion, 'orderAction/v4');
  assert.equal(action.orderLineRelation, origin);
  assert.ok(orderActionCatalog(catalog));
  const crossed = structuredClone(catalog);
  post(crossed, 6).orderAction = { ...action };
  assert.equal(
    orderActionCatalog(crossed),
    null,
    'shipment accepted a receipt origin',
  );
  const missing = structuredClone(catalog);
  delete post(missing).orderAction!.orderLineRelation;
  assert.equal(
    orderActionCatalog(missing),
    null,
    'v4 accepted a missing receipt origin',
  );

  function reject(
    reason: string,
    change: (
      edge: StorageTargetPayloadV1['relations'][number],
      target: StorageTargetPayloadV1,
    ) => void,
  ) {
    const target = structuredClone(storage);
    const edge = target.relations.find((r) => r.relationId === origin)!;
    change(edge, target);
    assert.ok(problem(target), 'receipt origin admission ignored ' + reason);
    assert.throws(
      () => receiptBinding(target),
      { code: 'INVENTORY_POSTING_STORAGE_INVALID' },
      'receipt origin binding ignored ' + reason,
    );
  }
  reject('a crossed target', (edge) => {
    edge.targetEntityId = received.order.entityId;
  });
  reject('a crossed source', (edge) => {
    edge.sourceEntityId = received.receipt.entityId;
  });
  reject('parent ownership', (edge) => {
    edge.ownership = 'parentScopedChild';
  });
  reject('a nullable reference', (edge) => {
    edge.relationColumn.nullable = true;
  });
  reject('a foreign key without company scope', (edge) => {
    edge.foreignKey.sourceColumns = edge.foreignKey.sourceColumns.filter(
      (name) => name !== 'legal_entity_id',
    );
  });
  reject('a field-backed reference', (edge) => {
    edge.relationColumn.origin = 'field';
  });
  reject('a scalar column alias', (edge, target) => {
    // Use a field outside the pinned stock roles to isolate the origin check.
    const detail = target.entities.find((e) => e.entityId === line)!;
    const scalar = detail.columns.find(
      (c) =>
        !Object.values(action.stockLineFields!).includes(c.canonicalFieldId),
    )!;
    scalar.physicalName = edge.relationColumn.physicalName;
  });
  reject('a duplicate reference', (edge, target) => {
    // Isolate duplicate identity from the distinct physical collision check.
    const duplicate = structuredClone(edge);
    duplicate.relationColumn.physicalName += '_different';
    target.relations.push(duplicate);
  });
  function alternateLink(
    edge: StorageTargetPayloadV1['relations'][number],
    id: string,
    column = physicalNameFor('column', id + '/target-record-id'),
  ) {
    const link = structuredClone(edge);
    link.relationId = id;
    link.relationColumn.physicalName = column;
    link.foreignKey.physicalName = physicalNameFor(
      'constraint',
      id + '/foreign-key',
    );
    link.foreignKey.sourceColumns = link.foreignKey.sourceColumns.map((c) =>
      c === edge.relationColumn.physicalName ? column : c,
    );
    return link;
  }
  const other = 'northstar.app:relation.other_origin';
  reject('an aliased column', (edge, target) => {
    target.relations.push(
      alternateLink(edge, other, edge.relationColumn.physicalName),
    );
  });
  reject('the legacy link', (edge, target) => {
    target.relations.push(alternateLink(edge, legacy));
  });
  const additional = structuredClone(storage);
  additional.relations.push(
    alternateLink(
      additional.relations.find((r) => r.relationId === origin)!,
      other,
    ),
  );
  const roles = {
    receiptOrder: 'northstar.app:relation.goods_receipt_order',
    receiptSupersedes: 'northstar.app:relation.goods_receipt_supersedes',
    lineReceipt: 'northstar.app:relation.goods_receipt_line_receipt',
    lineOrderLine: origin,
    orderLineOrder: 'northstar.app:relation.purchase_order_line_order',
    receivedOrderLine:
      'northstar.app:relation.purchase_order_received_order_line',
    movement: received.movement.entityId,
  };
  assert.ok(receiptBinding(additional, roles));
  assert.throws(
    () => receiptBinding(additional, { ...roles, lineOrderLine: other }),
    { code: 'INVENTORY_POSTING_STORAGE_INVALID' },
    'explicit roles replaced the receipt origin',
  );
  const removed = { ...storage };
  delete removed.orderReceiptOrigins;
  assert.ok(
    problem(removed),
    'receipt origin admission ignored a missing projection',
  );
  const rebound = { ...storage, orderReceiptOrigins: { [line]: other } };
  // The new link is independently usable, but not the one the operation chose.
  const switched = {
    ...rebound,
    relations: storage.relations.map((r) =>
      r.relationId === origin ? alternateLink(r, other) : r,
    ),
  };
  assert.ok(receiptBinding(switched));
  assert.ok(
    problem(switched),
    'receipt origin admission ignored a changed projection',
  );

  // Change only the role map so physical schema compatibility cannot mask a remap.
  const transition = (candidate: StorageTargetPayloadV1) =>
    buildStorageTransitionEnvelope(definition, storage, candidate, {
      fromNormalizedDefinitionDigest: 'before',
      fromReleaseRoot: 'release',
      fromStorageTargetArtifactRoot: 'before',
      fromStorageTargetSemanticDigest: 'before',
      toNormalizedDefinitionDigest: 'after',
      toStorageTargetArtifactRoot: 'after',
      toStorageTargetSemanticDigest: 'after',
    });
  assert.ok(
    !('diagnostic' in transition(storage)),
    'unchanged receipt origin was refused',
  );
  for (const [why, candidate] of [
    ['removal', removed],
    ['rebinding', rebound],
  ] as const) {
    const outcome = transition(candidate);
    assert.ok(
      'diagnostic' in outcome &&
        outcome.diagnostic.code === 'COMPILER_STORAGE_TRANSITION_UNSUPPORTED' &&
        outcome.diagnostic.path === '$.orderReceiptOrigins',
      'transition allowed receipt origin ' + why,
    );
  }
});

import { costReads } from '../../packages/compiler/src/document-stock-dependencies.js';
import costInputs from '../../packages/canonical-model/src/stock-cost-inputs.json';
import { stockCostColumns } from '../../packages/postgres-provider/src/document-stock-cost-inputs.js';
import { hasStockCostInputs } from '../../packages/customization/src/line-stock.js';
import { orderStockFieldId } from '../../packages/canonical-model/src/order-action.js';

test('valued stock reads bind the selected cost and require its query selection', () => {
  const ns = 'northstar.app';
  const key = ns + ':field.custom_received_rate';
  const receipt = ns + ':entity.goods_receipt_line';
  for (const choice of ['priced', 'renamed'] as const) {
    const app = configuredOrderSource(false, choice);
    const release = compiledOrderRelease(app, (value) => value);
    const storage = projectionPayload<StorageTargetPayloadV1>(
      release,
      PROJECTION_FAMILY_IDS.storageTarget,
    );
    assert.ok(
      hasStockCostInputs(app),
      'configured stock cost inputs were refused',
    );
    const line = storage.entities.find((e) => e.entityId === receipt)!;
    const map = new Map(
      stockCostColumns(storage, line, costInputs.sources.costs),
    );
    assert.equal(
      map.get('item'),
      physicalNameFor('column', ns + ':field.custom_inbound_resource'),
    );
    assert.equal(
      map.get('unit'),
      physicalNameFor('column', ns + ':field.custom_inbound_measure'),
    );
    assert.equal(
      map.get('unitCost'),
      physicalNameFor(
        'column',
        choice === 'priced' ? key : ns + ':field.goods_receipt_line_unit_cost',
      ),
      'stock cost snapshot lost the selected column',
    );
    assert.equal(
      map.get('currency'),
      physicalNameFor('column', ns + ':field.goods_receipt_line_currency'),
    );
    assert.equal(
      orderStockFieldId(
        storage.orderStockLines,
        ns,
        'shipment_line',
        'item_id',
      ),
      ns +
        (choice === 'priced'
          ? ':field.shipment_line_item_id'
          : ':field.custom_outbound_resource'),
    );
    if (choice === 'priced') {
      const stripped = structuredClone(storage);
      const altered = stripped.entities.find((e) => e.entityId === receipt)!;
      const rate = altered.columns.find((c) => c.canonicalFieldId === key)!;
      rate.canonicalFieldId = ns + ':field.goods_receipt_line_unit_cost';
      assert.throws(
        () => stockCostColumns(stripped, altered, costInputs.sources.costs),
        'missing rate used the supplied column',
      );
      // Inspect compiler admission directly, isolating the selected list from
      // surface validation that independently requires this field.
      const revision = structuredClone(
        parseNormalizedApplicationPackageJson(normalizedBytes(app)),
      ) as Parameters<typeof costReads>[0];
      const read = () =>
        costReads(revision).find((r) => r.entityId === receipt);
      const active = read();
      assert.ok(active?.queryId && active.permissionId);
      const list = revision.queries.find((q) => q.queryId === active.queryId);
      assert.ok(list && list.queryType === 'list');
      const reduced = list.selections.filter((s) => s.field.targetId !== key);
      assert.equal(reduced.length, list.selections.length - 1);
      Object.assign(list, { selections: reduced });
      assert.equal(
        read()?.permissionId,
        null,
        'query omitted the selected unit cost',
      );
    }
  }
});
