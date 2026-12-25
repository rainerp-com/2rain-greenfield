// postgres-suite: postgres-546 (estimate 120 s)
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
  withOrderingFor,
  type Json,
} from '../helpers/part-for-record-designs.js';
import { partForRecordBooks } from '../helpers/part-for-record-books.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const CHECK = 'custom_inspection';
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
      button: `${ns}operation.custom_arrivals_inspection_generate`,
      stages: [`${ns}state.${ARRIVAL}_received`],
    },
  ].reduce<Json>(
    (release, patch) => changed(release, patch),
    withOrderingFor(),
  );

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
      } finally {
        await w.runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ));
