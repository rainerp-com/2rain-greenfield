/**
 * DROP-SHIP-1 without a database: what the owner's choice adds, what its lines
 * then are to every reader, and what a delivered line costs.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { DocumentPostingBinding } from '../../packages/canonical-model/src/document-posting-schema.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  LINE_STOCK_DIRECT_OPERATION_READER,
  lineStockFigures,
  lineStockPosition,
} from '../../packages/canonical-model/src/line-stock.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  draftRecordAdditions,
  preparePatchForRecording,
  recordAdditionOffers,
  renderReleaseDiff,
  savedRecordAdditions,
} from '../../packages/customization/src/index.js';
import { partWaits } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { afterItsArrival } from '../../packages/postgres-provider/src/document-stock-cost-inputs.js';
import { freezeStockCosts } from '../../packages/postgres-provider/src/document-stock-cost.js';
import {
  otherHalves,
  pairedReview,
} from '../../packages/runtime/src/paired-press.js';
import {
  offerNotice,
  orderForValue,
  purposeWords,
  readOrderFor,
  supplyWords,
} from '../../apps/web/src/ordered-for.js';
import {
  directChange,
  SITE,
  withoutDirect,
  withSite,
} from '../helpers/direct-delivery-designs.js';
import {
  changed,
  entity,
  field,
  JOB,
  ns,
  ORDER,
  withOrderingFor,
  type Json,
} from '../helpers/part-for-record-designs.js';

const base = withoutDirect();
const change = directChange(base);
const direct = changed(base, change);
const rows = (authored: Json, key: string) => authored[key] as Json[];
const takeOf = (authored: Json) =>
  rows(authored, 'operations').find(
    (o) => ((o.lineStock as Json)?.host as Json)?.entity === entity(JOB),
  )!;
const orderedOn = (authored: Json) =>
  ((takeOf(authored).lineStock as Json).host as Json).orderedOn as Json;

test('DROP-SHIP-1: the choice adds a mark, an address and a link; no right and no button', () => {
  assert.ok(!('direct' in orderedOn(base)), 'a design got it by itself');
  const added = (key: string, id: string) =>
    rows(direct, key)
      .map((r) => r[id])
      .filter((r) => !rows(base, key).some((b) => b[id] === r));
  assert.deepEqual(
    {
      fields: added('fields', 'fieldId'),
      relations: added('relations', 'relationId'),
      operations: added('operations', 'operationId'),
      permissions: added('permissions', 'permissionId'),
      entities: added('entities', 'entityId'),
    },
    {
      fields: [
        field(`${JOB}_lines_supplier_delivers_it`),
        field(`${ORDER}_deliver_to`),
      ],
      relations: [`${ns}relation.${JOB}_lines_stock_slip_lines_delivered_with`],
      operations: [],
      permissions: [],
      entities: [],
    },
  );
  // Saved, it opens with the same choice; afterwards it is "present".
  assert.deepEqual(
    savedRecordAdditions(
      base,
      preparePatchForRecording(CustomizationPatchSchema.parse(change)),
    ),
    { target: entity(JOB), boxes: { direct: { address: SITE } } },
  );
  assert.equal(
    recordAdditionOffers(direct, entity(JOB))?.direct?.state,
    'present',
  );
});

test('DROP-SHIP-1: it is offered only where a delivery can be recorded and taken back', () => {
  // Nothing can be ordered for these lines: the box is not there at all.
  assert.equal(
    recordAdditionOffers(base, entity(ORDER))?.direct,
    undefined,
    'offered on a type whose lines nobody orders for',
  );
  // Goods of an arrival cannot go back yet: there would be no way to undo it.
  const noWayBack = withSite(withOrderingFor());
  const offer = recordAdditionOffers(noWayBack, entity(JOB))?.direct;
  assert.equal(offer?.state, 'unavailable');
  assert.match(offer?.why ?? '', /First let goods of Arrivals go back/u);
  assert.equal(
    draftRecordAdditions(noWayBack, entity(JOB), { direct: { address: SITE } }),
    null,
  );
  // Another field than a listed text is refused, never replaced.
  assert.equal(
    draftRecordAdditions(base, entity(JOB), {
      direct: { address: field(`${JOB}_name`) },
    }),
    null,
  );
});

test('DROP-SHIP-1: the approver reads what the author read, and an older runtime refuses it', () => {
  const [choice] = recordAdditionOffers(base, entity(JOB))!.direct!.choices;
  assert.ok(choice);
  const said = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: base as never,
    to: direct as never,
    storage: [],
  }).lines.join('\n');
  assert.equal(
    said.split(choice.sentence).length - 1,
    1,
    'the approver does not read the sentence once',
  );
  const floor = (a: Json) =>
    Math.max(...postingOperationReaderFloors(a as never));
  assert.ok(floor(base) < LINE_STOCK_DIRECT_OPERATION_READER);
  assert.equal(floor(direct), LINE_STOCK_DIRECT_OPERATION_READER);
});

test('DROP-SHIP-1: such a line is never to take, and counts what was delivered', () => {
  const line = {
    lineId: 'l1',
    lineNumber: 1,
    itemId: 'i1',
    stocked: true,
    direct: false,
    quantity: '2',
    item: 'Crate',
    baseUnit: 'EA',
    lineUnit: null,
    limit: null,
  };
  const slip = (quantity: string, returned = false) => ({
    slipId: 's1',
    slipName: 'Job 1/1',
    slipState: 'taken' as const,
    returned,
    hostLineId: 'l1',
    itemId: 'i1',
    quantity,
  });
  const status = (slips: ReturnType<typeof slip>[]) =>
    lineStockPosition([{ ...line, direct: true }], slips).lines[0]!.status;
  assert.deepEqual(status([]), {
    kind: 'toDeliver',
    quantity: '2',
    taken: '0',
  });
  assert.deepEqual(status([slip('1')]), {
    kind: 'toDeliver',
    quantity: '1',
    taken: '1',
  });
  assert.deepEqual(status([slip('2')]), { kind: 'taken', quantity: '2' });
  assert.deepEqual(status([slip('2', true)]), {
    kind: 'toDeliver',
    quantity: '2',
    taken: '0',
  });
  assert.equal(
    lineStockFigures([{ ...line, direct: true }], [])[0]!.next,
    '0',
    'Take offers it from the shelf',
  );
  assert.equal(lineStockFigures([line], [])[0]!.next, '2');
});

test('DROP-SHIP-1: delivered goods leave at the cents they came at, not at the average', () => {
  const at = '2026-12-01T12:00:00.000Z';
  const movement = (id: string, quantity: string, recordedAt: string) => ({
    id,
    item: 'i1',
    unit: 'EA',
    quantity,
    effectiveAt: at,
    recordedAt,
    sourceType: 'documentStock',
    sourceId: `doc-${id}`,
    sourceLine: `line-${id}`,
    role: quantity.startsWith('-') ? 'issue' : 'receive',
    reversal: null,
  });
  const came = (quantity: string, unit: string, minor: string) => ({
    disposition: 'complete' as const,
    coverageReason: null,
    unvaluedQuantityDelta: { n: '0', d: '1' },
    components: [
      {
        currency: 'CAD',
        minorScale: 2,
        coveredQuantityDelta: { n: quantity, d: '1' },
        unitCost: { n: unit, d: '1' },
        valueDelta: { n: String(Number(quantity) * Number(unit)), d: '1' },
        minorDelta: minor,
      },
    ],
  });
  const inputs = {
    minorUnits: { CAD: 2 },
    history: [
      movement('shelf', '5', '2026-12-01T12:00:01.000Z'),
      movement('truck', '2', '2026-12-01T12:00:02.000Z'),
    ],
    receipts: new Map(),
    charges: new Map(),
    invalidItems: new Map(),
    facts: new Map([
      ['shelf', came('5', '50', '25000')],
      ['truck', came('2', '80', '16000')],
    ]),
  };
  const leaves = [movement('out', '-2', '2026-12-01T12:00:03.000Z')];
  const minor = (arrived?: ReadonlyMap<string, string>) =>
    freezeStockCosts(inputs, leaves, undefined, arrived)['line-out']!
      .components[0]!.minorDelta;
  assert.equal(minor(new Map([['line-out', 'truck']])), '-16000');
  // 7 are worth 410.00: at the average the two would leave at 117.14.
  assert.equal(minor(), '-11714');
});

test('DROP-SHIP-1: only the receipt and its undo have another half, and only in such a design', () => {
  const op = (local: string) => `${ns}operation.${local}`;
  const receive = op('custom_arrivals_action_receive_stock');
  const back = op('custom_sent_back_action_move_goods');
  for (const id of [receive, back]) assert.deepEqual(otherHalves(base, id), []);
  const [take, issue] = otherHalves(direct, receive);
  assert.equal(take, takeOf(direct).operationId);
  const effect = (id: string | undefined) => {
    const parsed = DocumentPostingBinding.parse(
      rows(direct, 'operations').find((o) => o.operationId === id)!
        .documentPosting,
    );
    return 'effect' in parsed ? parsed.effect : undefined;
  };
  assert.equal(effect(issue), 'issue');
  assert.equal(effect(otherHalves(direct, back)[1]), 'return');
  assert.deepEqual(otherHalves(direct, issue!), []);
});

test('DROP-SHIP-1: the words of both halves, of the record and of its order', () => {
  const half = (operationId: string, summary: string) => ({
    operationId,
    review: {
      input: { recordId: 'r', arguments: { company: 'c' } },
      summary,
      columns: ['Item'],
      rows: [[operationId]],
    },
  });
  const deliver = pairedReview(
    { kind: 'deliver', company: 'c', record: 'Job 1', steps: [], told: '' },
    'receive',
    [half('receive', 'Receive stock'), half('issue', 'Issue stock.')],
    'digest',
  );
  assert.match(
    deliver.summary,
    /straight to the customer for Job 1\. .* First: Receive stock\. Then: Issue stock\.$/u,
  );
  assert.deepEqual(deliver.input, {
    recordId: 'r',
    arguments: { company: 'c', bothHalves: 'digest' },
  });
  assert.deepEqual(deliver.rows, [['receive']]);
  const key = { entityId: entity(JOB), recordId: crypto.randomUUID() };
  assert.deepEqual(readOrderFor(orderForValue(key)), key);
  assert.deepEqual(readOrderFor(orderForValue(key, true)), {
    ...key,
    deliver: true,
  });
  const words = supplyWords({
    orderEntityId: entity(ORDER),
    status: 'ready',
    offered: false,
    deliverable: true,
    shelfRead: true,
    drafts: [],
    lines: [
      {
        lineId: 'l1',
        lineNumber: 1,
        item: 'Crate',
        unit: 'EA',
        fromStock: true,
        direct: true,
        owed: '2',
        held: '0',
        toOrder: '1',
        followed: false,
        letGo: [],
        orders: [
          {
            orderId: 'o1',
            order: 'Order 1',
            status: 'open',
            misfit: null,
            ordered: '1',
            received: '0',
            expected: null,
          },
        ],
      },
    ],
  });
  assert.deepEqual(words?.notes, [
    'Line 1 · Crate: 1 EA still to order; the supplier delivers it to the customer.',
    'Line 1 · Crate: the supplier delivers 1 EA straight to the customer. When you receive it, it counts as taken at once; nothing is put in stock.',
  ]);
  assert.match(
    purposeWords({
      lineId: 'x',
      lineNumber: 1,
      item: null,
      stocked: true,
      record: null,
      says: { kind: 'delivered', needs: '1', coming: '2' },
    }),
    /receive no more than it needs/u,
  );
  assert.match(
    offerNotice({
      record: 'Job 1',
      delivers: 'empty',
      header: {},
      lines: [{ lineNumber: 1, quantity: '2', values: {} }],
    }),
    /has no address you can see: fill in where to deliver/u,
  );
});

test('DROP-SHIP-1: nothing but the whole member makes the change', () => {
  const [member] = change.patches as Json[];
  const attempt = (patch: Json, on: Json = base) =>
    applyCustomizationPatches(
      on,
      [
        preparePatchForRecording(
          CustomizationPatchSchema.parse({
            kind: 'changeSet',
            patches: [patch],
          }),
        ),
      ],
      undefined,
      true,
    ).status;
  assert.equal(attempt(member!), 'applied');
  // Twice, or together with another choice, or without ordering for its lines.
  assert.equal(attempt(member!, direct), 'refused');
  assert.equal(attempt({ ...member, partReturns: true }), 'refused');
});

test('DROP-SHIP-1: the signed-in Builder keeps it closed until a deployment opens it by name', () => {
  const recordedChange = preparePatchForRecording(
    CustomizationPatchSchema.parse(change),
  );
  assert.equal(partWaits(recordedChange, new Set()), true);
  assert.equal(
    partWaits(recordedChange, new Set(['directDelivery'])),
    false,
    'something else of it waits',
  );
});

test('DROP-SHIP-1: goods go back to the supplier after they came back from the customer, also on one tick', async () => {
  const tick = '2026-12-01T12:00:00.000Z';
  let asked = 0;
  const client = {
    query: () => {
      asked += 1;
      return Promise.resolve({ rows: [{ at: new Date(tick) }] });
    },
  };
  const storage = (relationId: string) => ({
    relations: [{ relationId }],
    entities: [
      {
        factStorage: true,
        physicalTableName: 'm',
        columns: ['recorded_at', 'source_line', 'item_id'].map((name) => ({
          canonicalFieldId: `x:field.inventory_movement_${name}`,
          physicalName: name,
        })),
      },
    ],
  });
  const at = (relationId: string, sendsBack: boolean) =>
    afterItsArrival(
      client as never,
      storage(relationId) as never,
      { tenantId: 't', environmentId: 'e' } as never,
      [{ itemId: 'i' }] as never,
      sendsBack,
      tick,
    );
  const link = 'x:relation.slip_lines_delivered_with';
  assert.equal(
    await at(link, true),
    '2026-12-01T12:00:00.001Z',
    'both halves of an undo share an instant',
  );
  assert.equal(asked, 1);
  // Any other return, and any application without the choice, asks nothing.
  assert.equal(await at(link, false), tick);
  assert.equal(await at('x:relation.other', true), tick);
  assert.equal(asked, 1);
});
