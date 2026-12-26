// postgres-suite: postgres-403 (estimate 170 s)
/**
 * RECORD-FOLLOWS-1, code review: goods that are received move their document
 * to Received by a posting of its own. What follows is not made with it: the
 * person reads what they have to do now.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ARRIVAL,
  changed,
  entity,
  field,
  ns,
  relation,
  type Json,
} from '../helpers/part-for-record-designs.js';
import { partForRecordBooks } from '../helpers/part-for-record-books.js';
import { withDirect } from '../helpers/direct-delivery-designs.js';
import {
  directSteps,
  RECEIVE,
  STOCK,
} from '../helpers/direct-delivery-world.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const CHECK = 'custom_inspection';
const NOTE = 'custom_delivery_note';
const slip = (kind: string) =>
  STOCK.slipEntityId.replace(':entity.', `:${kind}.`);
const design = (): Json =>
  [
    {
      kind: 'addRecordType',
      label: 'Inspection',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLink',
      entity: entity(CHECK),
      label: 'Arrival',
      target: entity(ARRIVAL),
      required: false,
    },
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Plan inspection',
      source: entity(ARRIVAL),
      target: {
        kind: 'create',
        entity: entity(CHECK),
        backLink: relation(`${CHECK}_arrival`),
        header: [
          { from: field(`${ARRIVAL}_name`), to: field(`${CHECK}_name`) },
        ],
        repeat: 'once',
      },
    },
    {
      kind: 'declareFollower',
      entity: entity(ARRIVAL),
      madeBy: `${ns}operation.custom_arrivals_inspection_generate`,
      stages: [`${ns}state.${ARRIVAL}_received`],
    },
    // Goods taken for a job have a note, also those that never touch our shelf.
    {
      kind: 'addRecordType',
      label: 'Delivery note',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLink',
      entity: entity(NOTE),
      label: 'Slip',
      target: STOCK.slipEntityId,
      required: false,
    },
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Write note',
      source: STOCK.slipEntityId,
      target: {
        kind: 'create',
        entity: entity(NOTE),
        backLink: relation(`${NOTE}_slip`),
        header: [{ from: `${slip('field')}_name`, to: field(`${NOTE}_name`) }],
        repeat: 'once',
      },
    },
    {
      kind: 'declareFollower',
      entity: STOCK.slipEntityId,
      madeBy: `${slip('operation')}_delivery_note_generate`,
      stages: [`${slip('state')}_taken`],
    },
  ].reduce<Json>((release, patch) => changed(release, patch), withDirect());

test('goods received: the person reads what follows, and presses it', () =>
  withEphemeralPostgres(
    'record-follows-posting',
    async ({ connection, pool }) => {
      const w = await partForRecordWorld(
        design(),
        'record-follows-posting',
        connection,
        pool,
      );
      try {
        await partForRecordBooks(w, pool);
        const pump = await w.item('PUMP');
        const order = await w.order('Order 1', [
          { item: pump, quantity: '2', rate: '10' },
        ]);
        const truck = await w.arrival('Truck 1', order.recordId, [
          { item: pump, quantity: '2', cost: '10', origin: order.lines[0]! },
        ]);
        const received = await w.tryReceive(truck);
        assert.equal(received.outcome, 'succeeded');
        assert.deepEqual(
          (received.capabilityResult as { notes?: unknown }).notes,
          [
            'An Inspection is needed now (Arrivals “Truck 1”), and is not made by this. Press “Plan inspection” on the page of the Arrivals.',
          ],
        );
        // The button does it, once.
        const { revision } = await w.world.read(ARRIVAL, truck);
        const made = await w.world.invoke(
          'custom_arrivals_inspection_generate',
          { recordId: truck, expectedRevision: revision },
        );
        assert.equal(made.outcome, 'succeeded', JSON.stringify(made));

        // One press posts two documents: what follows each of them is said.
        const d = directSteps(w, pool);
        const bench = await w.item('BENCH');
        const job = await d.job('Job 1', [[bench, '1', true]]);
        const straight = await w.order('Order 2', [
          { item: bench, quantity: '1', for: job.lines[0]! },
        ]);
        const van = await w.arrival('Van 1', straight.recordId, [
          {
            item: bench,
            quantity: '1',
            cost: '80',
            origin: straight.lines[0]!,
          },
        ]);
        const both = await d.confirm(RECEIVE, await d.review(RECEIVE, van));
        assert.equal(both.outcome, 'succeeded', JSON.stringify(both));
        const { notes } = both.capabilityResult as { notes: string[] };
        assert.equal(notes.length, 2, notes.join(' | '));
        assert.match(
          notes.join(' '),
          /An Inspection is needed now \(Arrivals “Van 1”\)/u,
        );
        assert.match(
          notes.join(' '),
          /A Delivery note is needed now .*Press “Write note”/u,
        );
      } finally {
        await w.runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ));
