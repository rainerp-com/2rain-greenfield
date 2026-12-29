/**
 * BUILDER-RESERVE-BIND-1: an owner-built order, compiled through Customize
 * with renamed fields, resolves to its own storage columns for the facts the
 * reserve reader needs. A dispatch order is a test case only. Each negative
 * breaks one released or compiled fact of that same order.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import {
  compileInSandbox,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { parseSerializedRelease } from '../../packages/customization/src/release-envelope.js';
import { fulfillmentBinding } from '../../packages/postgres-provider/src/fulfillment.js';
import { resolveReservationOrderLine } from '../../packages/postgres-provider/src/reservation-order-line.js';
import { projectionPayload } from '../compiler/helpers.js';
import {
  NS,
  acknowledgement,
  base,
  ent,
  fld,
  parse,
  rel,
  serializeRelease,
  tip,
} from '../helpers/line-stock-fixture.js';

type Row = Record<string, unknown>;
type Storage = StorageTargetPayloadV1;
const LINES = rel('dispatch_order_lines_parent');
const ORDER = ent('dispatch_order');
const LINE = ent('dispatch_order_lines');

// Every role renamed: Product, Requested, Measure, Ship from, Entries.
const chain = [
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Dispatch order',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLineTable',
        entity: ORDER,
        label: 'Entries',
        fields: [
          { label: 'Requested', type: 'decimal', scale: 3 },
          { label: 'Measure', type: 'text' },
        ],
      },
      {
        kind: 'addLink',
        entity: LINE,
        label: 'Product',
        target: `${NS}:entity.item`,
      },
      {
        kind: 'addLink',
        entity: LINE,
        label: 'Ship from',
        target: `${NS}:entity.location`,
      },
      {
        kind: 'declareLifecycle',
        entity: ORDER,
        initial: 'Open',
        states: [
          { label: 'Open' },
          { label: 'Released', role: 'inProgress' },
          { label: 'Done', role: 'success' },
        ],
        transitions: [
          { label: 'Release', from: 'Open', to: 'Released' },
          { label: 'Finish', from: 'Released', to: 'Done' },
          { label: 'Reopen', from: 'Released', to: 'Open' },
        ],
      },
    ],
  },
  {
    kind: 'declareLineStock',
    schemaVersion: 'v6',
    recordType: ORDER,
    lines: LINES,
    item: rel('dispatch_order_lines_product'),
    quantity: fld('dispatch_order_lines_requested'),
    unit: fld('dispatch_order_lines_measure'),
    location: { on: 'line', link: rel('dispatch_order_lines_ship_from') },
    take: { when: 'button' },
    costing: 'quantityOnly',
  },
  {
    kind: 'declareItemFlow',
    schemaVersion: 'v6',
    label: 'Dispatch orders',
    direction: 'demand',
    recordType: ORDER,
    lines: LINES,
    item: rel('dispatch_order_lines_product'),
    quantity: fld('dispatch_order_lines_requested'),
    settled: { kind: 'lineStock' },
    states: [`${NS}:state.custom_dispatch_order_released`],
  },
];

let compiled: Promise<{ storage: Storage; definition: Row }> | undefined;
function release() {
  compiled ??= (async () => {
    const result = await compileInSandbox({
      acknowledgement: acknowledgement(),
      base: base(),
      chain: chain.map(parse).map((p) => preparePatchForRecording(p)),
      tip: serializeRelease(tip()),
    });
    assert.ok(
      result.status === 'compiled',
      JSON.stringify(result).slice(0, 1500),
    );
    const last = parseSerializedRelease(result.steps.at(-1)!.release);
    return {
      storage: projectionPayload<Storage>(
        last.compiled,
        PROJECTION_FAMILY_IDS.storageTarget,
      ),
      definition: JSON.parse(
        new TextDecoder().decode(last.normalizedDefinitionBytes),
      ) as Row,
    };
  })();
  return compiled;
}
async function copy() {
  const { storage, definition } = await release();
  return {
    storage: structuredClone(storage),
    definition: structuredClone(definition),
  };
}
const relationOf = (s: Storage, id: string) => {
  const found = s.relations.find((r) => r.relationId === id);
  assert.ok(found, `compiled storage lost ${id}`);
  return found;
};
const entityOf = (s: Storage, id: string) => {
  const found = s.entities.find((e) => e.entityId === id);
  assert.ok(found, `compiled storage lost ${id}`);
  return found;
};
const columnOf = (s: Storage, entityId: string, fieldId: string) => {
  const found = entityOf(s, entityId).columns.find(
    (c) => c.canonicalFieldId === fieldId,
  );
  assert.ok(found, `compiled storage lost ${fieldId}`);
  return found;
};
const takeBinding = (d: Row) =>
  (d.operations as Row[]).find(
    (o) =>
      o.operationId ===
      `${NS}:operation.custom_dispatch_order_lines_stock_draft_take`,
  )!.lineStock as { host: Row };
function refusal(s: Storage, d: unknown, lines = LINES) {
  try {
    resolveReservationOrderLine(s, d, lines);
  } catch (error) {
    assert.equal(
      (error as { code?: string }).code,
      'INVENTORY_POSTING_STORAGE_INVALID',
    );
    return (error as Error).message;
  }
  return 'resolved';
}

test('renamed owner order fields resolve to their own compiled columns and links', async () => {
  const { storage, definition } = await release();
  const before = JSON.stringify(storage);
  const resolved = resolveReservationOrderLine(storage, definition, LINES);
  assert.equal(resolved.order.entityId, ORDER);
  assert.equal(resolved.orderLine.entityId, LINE);
  assert.equal(resolved.item.entityId, `${NS}:entity.item`);
  assert.equal(resolved.location.entityId, `${NS}:entity.location`);
  const link = (local: string) =>
    relationOf(storage, rel(local)).relationColumn.physicalName;
  const column = (local: string) =>
    columnOf(storage, LINE, fld(local)).physicalName;
  assert.deepEqual(resolved.columns, {
    order: link('dispatch_order_lines_parent'),
    item: link('dispatch_order_lines_product'),
    quantity: column('dispatch_order_lines_requested'),
    unit: column('dispatch_order_lines_measure'),
    location: { on: 'line', column: link('dispatch_order_lines_ship_from') },
    state: columnOf(
      storage,
      ORDER,
      `${NS}:derived_state_field.machine.custom_dispatch_order`,
    ).physicalName,
  });
  // The names are the compiler's own for those canonical IDs.
  assert.equal(
    resolved.columns.quantity,
    physicalNameFor('column', fld('dispatch_order_lines_requested')),
  );
  assert.equal(
    resolved.columns.item,
    physicalNameFor(
      'column',
      rel('dispatch_order_lines_product') + '/target-record-id',
    ),
  );
  assert.equal(new Set(Object.values(resolved.columns).flat()).size, 6);
  // Every table is the compiler's own, and the four are distinct.
  for (const entity of [
    resolved.order,
    resolved.orderLine,
    resolved.item,
    resolved.location,
  ])
    assert.equal(
      entity.physicalTableName,
      physicalNameFor('table', entity.entityId),
    );
  assert.equal(
    resolved.columns.state,
    physicalNameFor(
      'column',
      `${NS}:derived_state_field.machine.custom_dispatch_order`,
    ),
  );
  assert.deepEqual(resolved.openStates, [
    `${NS}:state.custom_dispatch_order_released`,
  ]);
  assert.equal(JSON.stringify(storage), before, 'storage was modified');
});

test('the supplied sales order reservation binding is unchanged and never a fallback', async () => {
  const { storage, definition } = await release();
  const supplied = fulfillmentBinding(storage);
  assert.ok(supplied, 'the supplied fulfillment graph no longer resolves');
  assert.equal(supplied.orderLine.entityId, `${NS}:entity.sales_order_line`);
  assert.equal(supplied.reservation.entityId, `${NS}:entity.reservation`);
  // The sales order line has no released stock binding: no fallback to it.
  assert.match(
    refusal(storage, definition, `${NS}:relation.sales_order_line_order`),
    /exactly one released stock binding/u,
  );
});

test('a caller can only name released lines, never a physical table or column', async () => {
  const { storage, definition } = await release();
  const physical = relationOf(storage, LINES).relationColumn.physicalName;
  for (const forged of [
    physical,
    entityOf(storage, LINE).physicalTableName,
    `${NS}:relation.${physical}`,
    '',
  ])
    assert.match(
      refusal(storage, definition, forged),
      /released parent relation|exactly one released stock binding/u,
      `accepted ${forged}`,
    );
});

test('each conflicting, unscoped or mistyped fact refuses in its own words', async () => {
  const cases: [string, (s: Storage, d: Row) => void, RegExp][] = [
    [
      'second binding for the same lines',
      (_s, d) => {
        const ops = d.operations as Row[];
        const take = ops.find((o) => Object.hasOwn(o, 'lineStock'))!;
        ops.push({
          ...structuredClone(take),
          operationId: `${NS}:operation.custom_other_take`,
        });
      },
      /exactly one released stock binding/u,
    ],
    [
      'binding quantity differs from the demand flow',
      (_s, d) =>
        (takeBinding(d).host.quantity = fld('dispatch_order_lines_measure')),
      /demand flow disagrees/u,
    ],
    [
      'demand flow on another quantity',
      (_s, d) => {
        const text = JSON.stringify(d.surfaces).replaceAll(
          `"quantity":"${fld('dispatch_order_lines_requested')}"`,
          `"quantity":"${fld('dispatch_order_lines_measure')}"`,
        );
        d.surfaces = JSON.parse(text) as unknown;
      },
      /demand flow disagrees/u,
    ],
    [
      'lines without a company',
      (s) => {
        const line = entityOf(s, LINE) as { legalEntity?: unknown };
        delete line.legalEntity;
      },
      /not company scoped/u,
    ],
    [
      'parent key without the company',
      (s) => {
        const fk = relationOf(s, LINES).foreignKey;
        fk.sourceColumns = fk.sourceColumns.filter(
          (c) => c !== 'legal_entity_id',
        );
      },
      /not owned by the order in its company/u,
    ],
    [
      'product link to a Location',
      (s) =>
        (relationOf(s, rel('dispatch_order_lines_product')).targetEntityId =
          `${NS}:entity.location`),
      /dispatch_order_lines_product is not a link/u,
    ],
    [
      'forged product column',
      (s) => {
        const r = relationOf(s, rel('dispatch_order_lines_product'));
        r.relationColumn.physicalName = 'nsm_c_forged';
        r.foreignKey.sourceColumns = [
          ...r.foreignKey.sourceColumns.slice(0, -1),
          'nsm_c_forged',
        ];
      },
      /dispatch_order_lines_product is not a link/u,
    ],
    [
      'quantity stored as text',
      (s) =>
        ((
          columnOf(s, LINE, fld('dispatch_order_lines_requested'))
            .fieldContract as { fieldKind: string }
        ).fieldKind = 'textFieldType'),
      /requested is not a exactDecimalFieldType or integerFieldType/u,
    ],
    [
      'quantity column renamed in storage',
      (s) =>
        (columnOf(s, LINE, fld('dispatch_order_lines_requested')).physicalName =
          columnOf(s, LINE, fld('dispatch_order_lines_measure')).physicalName),
      /requested is not a/u,
    ],
    [
      'unit stored as a number',
      (s) =>
        ((
          columnOf(s, LINE, fld('dispatch_order_lines_measure'))
            .fieldContract as { fieldKind: string }
        ).fieldKind = 'exactDecimalFieldType'),
      /measure is not a textFieldType or enumFieldType/u,
    ],
    [
      'ship-from link on the order instead of the line',
      (s) =>
        (relationOf(s, rel('dispatch_order_lines_ship_from')).sourceEntityId =
          ORDER),
      /dispatch_order_lines_ship_from is not a link/u,
    ],
    [
      'order without its state column',
      (s) => {
        const order = entityOf(s, ORDER);
        order.columns = order.columns.filter(
          (c) => !c.canonicalFieldId.includes('derived_state_field'),
        );
      },
      /not the order's state column/u,
    ],
    [
      'released issue retired',
      (_s, d) =>
        ((d.operations as Row[]).find(
          (o) =>
            o.operationId ===
            `${NS}:operation.custom_dispatch_order_lines_stock_slip_take`,
        )!.lifecycle = 'retired'),
      /settlement disagrees/u,
    ],
    [
      'item table renamed to the location table',
      (s) =>
        (entityOf(s, `${NS}:entity.item`).physicalTableName = entityOf(
          s,
          `${NS}:entity.location`,
        ).physicalTableName),
      /entity\.item is not stored in its own table/u,
    ],
    [
      'location table renamed to an unused name',
      (s) =>
        (entityOf(s, `${NS}:entity.location`).physicalTableName =
          'nsm_t_elsewhere'),
      /entity\.location is not stored in its own table/u,
    ],
    [
      'lines stored in the order table',
      (s) =>
        (entityOf(s, LINE).physicalTableName = entityOf(
          s,
          ORDER,
        ).physicalTableName),
      /custom_dispatch_order(?:_lines)? is not stored in its own table/u,
    ],
    [
      'state descriptor pointing at the name column',
      (s) =>
        (columnOf(
          s,
          ORDER,
          `${NS}:derived_state_field.machine.custom_dispatch_order`,
        ).physicalName = columnOf(
          s,
          ORDER,
          `${NS}:field.custom_dispatch_order_name`,
        ).physicalName),
      /not the order's state column/u,
    ],
    [
      'name column aliasing the state column',
      (s) =>
        (columnOf(
          s,
          ORDER,
          `${NS}:field.custom_dispatch_order_name`,
        ).physicalName = columnOf(
          s,
          ORDER,
          `${NS}:derived_state_field.machine.custom_dispatch_order`,
        ).physicalName),
      /two order roles share a physical column/u,
    ],
    [
      'another line column aliasing the item link',
      (s) =>
        (columnOf(s, LINE, fld('dispatch_order_lines_measure')).physicalName =
          relationOf(
            s,
            rel('dispatch_order_lines_product'),
          ).relationColumn.physicalName),
      /measure is not a textFieldType/u,
    ],
    [
      'item key without tenant_id on the source',
      (s) => {
        const fk = relationOf(
          s,
          rel('dispatch_order_lines_product'),
        ).foreignKey;
        fk.sourceColumns = fk.sourceColumns.filter((c) => c !== 'tenant_id');
      },
      /dispatch_order_lines_product is not a tenant-scoped reference/u,
    ],
    [
      'item key without environment_id on the source',
      (s) => {
        const fk = relationOf(
          s,
          rel('dispatch_order_lines_product'),
        ).foreignKey;
        fk.sourceColumns = fk.sourceColumns.filter(
          (c) => c !== 'environment_id',
        );
      },
      /dispatch_order_lines_product is not a tenant-scoped reference/u,
    ],
    [
      'item key without tenant_id on the target',
      (s) => {
        const fk = relationOf(
          s,
          rel('dispatch_order_lines_product'),
        ).foreignKey;
        fk.targetColumns = fk.targetColumns.filter((c) => c !== 'tenant_id');
      },
      /dispatch_order_lines_product is not a tenant-scoped reference/u,
    ],
    [
      'item key without environment_id on the target',
      (s) => {
        const fk = relationOf(
          s,
          rel('dispatch_order_lines_product'),
        ).foreignKey;
        fk.targetColumns = fk.targetColumns.filter(
          (c) => c !== 'environment_id',
        );
      },
      /dispatch_order_lines_product is not a tenant-scoped reference/u,
    ],
    [
      'item key without scope on both ends',
      (s) => {
        const fk = relationOf(
          s,
          rel('dispatch_order_lines_product'),
        ).foreignKey;
        fk.sourceColumns = fk.sourceColumns.slice(-1);
        fk.targetColumns = fk.targetColumns.slice(-1);
      },
      /dispatch_order_lines_product is not a tenant-scoped reference/u,
    ],
    [
      'item key renamed',
      (s) =>
        (relationOf(
          s,
          rel('dispatch_order_lines_product'),
        ).foreignKey.physicalName = 'nsm_k_elsewhere'),
      /dispatch_order_lines_product is not a link/u,
    ],
    [
      'location key without tenant_id on the source',
      (s) => {
        const fk = relationOf(
          s,
          rel('dispatch_order_lines_ship_from'),
        ).foreignKey;
        fk.sourceColumns = fk.sourceColumns.filter((c) => c !== 'tenant_id');
      },
      /dispatch_order_lines_ship_from is not a tenant-scoped reference/u,
    ],
    [
      'location key without environment_id on the source',
      (s) => {
        const fk = relationOf(
          s,
          rel('dispatch_order_lines_ship_from'),
        ).foreignKey;
        fk.sourceColumns = fk.sourceColumns.filter(
          (c) => c !== 'environment_id',
        );
      },
      /dispatch_order_lines_ship_from is not a tenant-scoped reference/u,
    ],
    [
      'location key without tenant_id on the target',
      (s) => {
        const fk = relationOf(
          s,
          rel('dispatch_order_lines_ship_from'),
        ).foreignKey;
        fk.targetColumns = fk.targetColumns.filter((c) => c !== 'tenant_id');
      },
      /dispatch_order_lines_ship_from is not a tenant-scoped reference/u,
    ],
    [
      'location key without environment_id on the target',
      (s) => {
        const fk = relationOf(
          s,
          rel('dispatch_order_lines_ship_from'),
        ).foreignKey;
        fk.targetColumns = fk.targetColumns.filter(
          (c) => c !== 'environment_id',
        );
      },
      /dispatch_order_lines_ship_from is not a tenant-scoped reference/u,
    ],
    [
      'location key without scope on both ends',
      (s) => {
        const fk = relationOf(
          s,
          rel('dispatch_order_lines_ship_from'),
        ).foreignKey;
        fk.sourceColumns = fk.sourceColumns.slice(-1);
        fk.targetColumns = fk.targetColumns.slice(-1);
      },
      /dispatch_order_lines_ship_from is not a tenant-scoped reference/u,
    ],
    [
      'location key renamed',
      (s) =>
        (relationOf(
          s,
          rel('dispatch_order_lines_ship_from'),
        ).foreignKey.physicalName = 'nsm_k_elsewhere'),
      /dispatch_order_lines_ship_from is not a link/u,
    ],
    [
      'line identity renamed to the product link column',
      (s) =>
        (entityOf(s, LINE).recordIdentity.column = relationOf(
          s,
          rel('dispatch_order_lines_product'),
        ).relationColumn.physicalName),
      /dispatch_order_lines is not stored in its own table/u,
    ],
    [
      'location made company scoped',
      (s) =>
        ((
          entityOf(s, `${NS}:entity.location`) as { legalEntity?: unknown }
        ).legalEntity = entityOf(s, ORDER).legalEntity),
      /dispatch_order_lines_ship_from is not a tenant-scoped reference/u,
    ],
  ];
  for (const [name, breakIt, expected] of cases) {
    const { storage, definition } = await copy();
    breakIt(storage, definition);
    assert.match(refusal(storage, definition), expected, name);
  }
});
