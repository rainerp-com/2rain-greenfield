import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { enrolBuilderBooks } from './builder-stock-books.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { staffDocumentGateway } from './staff-document-stock.js';
import { publishInflowDesign } from './staff-fresh-inflow.js';
import type { planningSession } from './staff-planning-session.js';
import { staffStockCommands } from './staff-priced-receipt.js';
import { linesOf, yesterdayNoon } from './from-blank-journey.js';
import {
  assertColumns,
  assertShownRows,
  RECEIVE_PREVIEW_COLUMNS,
  type StaffPages,
} from './staff-record-pages.js';

const ns = 'northstar.app:';
const order = 'custom_source_requests';
const receipt = 'custom_arrivals';
const receive = receipt + '_action_receive_stock';
type Check = (
  onOrder: number,
  committed: number,
  onHand: number,
) => Promise<void>;

// Published after the sale and collection designs, or first of all where the
// application brings in no goods at a cost of its own. No stock is carried over
// from another tenant, release, or supplied purchase operation.
export async function publishSupplyForSale(
  f: BrowserStaffFixture,
  session: Awaited<ReturnType<typeof planningSession>>,
  /** Null: published first, before anything takes goods at a cost. */
  takeOperationId: string | null,
  probes = true,
) {
  const { pool, tenantId, environmentId, handle, active } = session;
  const { grant } = await publishInflowDesign(
    f,
    session,
    'booked',
    false,
    probes,
  );
  const released = await active();
  assert.deepEqual(
    released.flows.map((flow) => flow.settledStockOperationId).sort(),
    [
      ns + 'operation.' + receive,
      ...(takeOperationId ? [takeOperationId] : []),
    ].sort(),
    'the final release lost one side of stock',
  );
  for (const id of [
    order + '_create',
    order + '_lines_create',
    order + '_action_open',
    receipt + '_create',
    receipt + '_read',
    receipt + '_lines_create',
    receipt + '_lines_read',
    receipt + '_action_mark_ready',
    receive,
  ])
    await grant(ns + 'permission.' + id);

  return async (
    books: Awaited<ReturnType<typeof enrolBuilderBooks>>,
    item: string,
    check: Check,
    // OWNER-JOURNEYS-3: every entry, step and the receipt on the signed-in
    // pages, its preview read from the page.
    pages?: StaffPages,
  ) => {
    const scope = [tenantId, environmentId, f.company];
    const movements = async () =>
      (
        await pool.query(
          `SELECT movement_id, operation_id, source_entity_id, source_record_id, source_line_id,
        cost_object_entity_id, cost_object_record_id, item_id, location_id, base_unit_id,
        effect, trim_scale(quantity_delta)::text AS quantity
       FROM platform.inventory_movement_facts
       WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3`,
          scope,
        )
      ).rows;
    assert.deepEqual(
      await movements(),
      [],
      'stock existed before the first receipt',
    );
    const operationId = ns + 'operation.' + receive;
    const confirmedMovement = async (
      id: string,
      line: string,
      request: string,
    ) => {
      const stored = await movements();
      assert.equal(
        stored.length,
        1,
        'expected exactly one confirmed incoming movement',
      );
      const movement = stored[0]!.movement_id as string;
      assert.deepEqual(
        stored,
        [
          {
            movement_id: movement,
            operation_id: operationId,
            source_entity_id: ns + 'entity.' + receipt,
            source_record_id: id,
            source_line_id: line,
            cost_object_entity_id: ns + 'entity.' + order,
            cost_object_record_id: request,
            item_id: item,
            location_id: f.locationId,
            base_unit_id: 'EA',
            effect: 'receive',
            quantity: '10',
          },
        ],
        'the opening stock came from another route',
      );
      await check(0, 0, 10);
      return movement;
    };
    if (pages) {
      const { request, id, line } = await enterSupplyOnPages(
        f,
        pages,
        item,
        check,
      );
      await books.enable(operationId);
      await pages.record('Arrivals', id);
      const received = await pages.command('Receive stock', operationId);
      assert.ok(received.preview, 'Receive stock showed no preview');
      // OWNER-JOURNEYS-4: each value under its heading; records by the label a person reads.
      assertColumns(received.preview.columns, RECEIVE_PREVIEW_COLUMNS);
      assertShownRows(
        received.preview.rows,
        [
          [
            'Seal kit (PART-AX19)',
            'North depot (NORTH)',
            '10',
            'EA',
            'Purchase 1',
            'CAD 2.5',
            'complete',
            'CAD 25.00',
            '0/1',
          ],
        ],
        'the receipt page did not show the value of the actual price',
      );
      await check(10, 0, 0);
      assert.deepEqual(await movements(), [], 'the preview moved stock');
      await received.confirm();
      await received.retry();
      return confirmedMovement(id, line, request);
    }
    const { create, invoke } = await staffStockCommands(f, handle);
    const supplier = await create('party', {
      number: 'S-01',
      name: 'Supplier A',
    });
    const request = await create(
      order,
      { name: 'Purchase 1', currency: 'CAD' },
      { location: f.locationId, supplier },
    );
    const requestLine = await create(
      order + '_lines',
      {
        description: 'Ten pieces',
        line_number: '1',
        requested: '10',
        unit: 'EA',
        unit_rate: '3',
        amount: '30',
      },
      { parent: request, product: item },
    );
    await invoke(order + '_action_open', {
      recordId: request,
      expectedRevision: 1,
    });
    await check(10, 0, 0);
    const id = randomUUID();
    const day = new Date();
    day.setUTCDate(day.getUTCDate() - 1);
    await invoke(receipt + '_create', {
      recordId: id,
      legalEntityId: f.company,
      values: {
        [ns + 'field.' + receipt + '_name']: 'Delivery 1',
        [ns + 'field.' + receipt + '_currency']: 'CAD',
        [ns + 'field.' + receipt + '_received_at']: {
          schemaVersion: 'northstar.date-time-value/v1',
          civil: day.toISOString().slice(0, 10) + 'T12:00',
        },
      },
      relations: {
        [ns + 'relation.' + receipt + '_location']: f.locationId,
        [ns + 'relation.' + receipt + '_source']: request,
      },
    });
    const line = await create(
      receipt + '_lines',
      {
        description: 'Ten pieces',
        line_number: '1',
        arrived: '10',
        unit_cost: '2.5',
        unit: 'EA',
      },
      {
        parent: id,
        product: item,
        stock_location: f.locationId,
        origin: requestLine,
      },
    );
    await invoke(receipt + '_action_mark_ready', {
      recordId: id,
      expectedRevision: 1,
    });
    await books.enable(operationId);
    const { entry, operationGateway, operationMediation } =
      await staffDocumentGateway(f, handle);
    const { review, grant: approval } = await entry.run({}, (view) =>
      operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        id,
        f.company,
      ),
    );
    assert.deepEqual(
      review.rows,
      [
        [
          // UI-GAPS-1: the review names the item, location and request.
          'Seal kit (PART-AX19)',
          'North depot (NORTH)',
          '10',
          'EA',
          'Purchase 1',
          'CAD 2.5',
          'complete',
          'CAD 25.00',
          '0/1',
        ],
      ],
      'the reviewed value did not follow the actual price',
    );
    await check(10, 0, 0);
    assert.deepEqual(await movements(), [], 'preparation moved stock');
    const command = {
      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
      operationId,
      input: review.input,
      confirmationGrant: approval,
      idempotencyKey: randomUUID(),
    } as const;
    const post = () =>
      entry.run({}, (view) =>
        operationGateway.invoke(
          view,
          command,
          operationMediation.issueInvocation(view, 'UI'),
        ),
      );
    const posted = await post();
    assert.equal(posted.outcome, 'succeeded');
    assert.ok(posted.trust?.invocationId);
    assert.deepEqual(
      (await post()).trust,
      posted.trust,
      'receipt posted twice',
    );
    return confirmedMovement(id, line, request);
  };
}

/** OWNER-JOURNEYS-3: the supplier, the request and the delivery on pages. */
async function enterSupplyOnPages(
  f: BrowserStaffFixture,
  pages: StaffPages,
  item: string,
  check: Check,
) {
  const supplier = await pages.createRecord('Customers and suppliers', {
    party_number: 'S-01',
    party_name: 'Supplier A',
  });
  const here = { search: 'North depot', id: f.locationId };
  const product = { search: 'Seal kit', id: item };
  const request = await pages.enterDocument(
    'Source requests',
    order,
    {
      values: { name: 'Purchase 1', currency: 'CAD' },
      links: {
        location: here,
        supplier: { search: 'Supplier A', id: supplier },
      },
    },
    [
      {
        values: {
          description: 'Ten pieces',
          requested: '10',
          unit: 'EA',
          unit_rate: '3',
          amount: '30',
        },
        links: { product },
      },
    ],
  );
  const [requestLine] = await linesOf(f, order, request);
  assert.ok(requestLine, 'the request line was not saved');
  await pages.record('Source requests', request);
  await pages.step('Open', ns + 'operation.' + order + '_action_open');
  await check(10, 0, 0);
  const id = await pages.enterDocument(
    'Arrivals',
    receipt,
    {
      values: {
        name: 'Delivery 1',
        currency: 'CAD',
        received_at: yesterdayNoon(),
      },
      links: { location: here, source: { search: 'Purchase 1', id: request } },
    },
    [
      {
        values: {
          description: 'Ten pieces',
          arrived: '10',
          unit_cost: '2.5',
          unit: 'EA',
        },
        links: {
          product,
          stock_location: here,
          origin: { search: 'Ten pieces', id: requestLine },
        },
      },
    ],
  );
  const [line] = await linesOf(f, receipt, id);
  assert.ok(line, 'the delivery line was not saved');
  await pages.record('Arrivals', id);
  await pages.step(
    'Mark ready',
    ns + 'operation.' + receipt + '_action_mark_ready',
  );
  return { request, id, line };
}
