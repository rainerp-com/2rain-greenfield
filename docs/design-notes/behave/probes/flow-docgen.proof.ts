/**
 * LIST-FLOW-1: a fault of today in the making of a record, on PostgreSQL.
 *   ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH \
 *     node --import tsx --test docs/design-notes/behave/probes/flow-docgen.proof.ts
 * It asserts what the code DOES, not what it should do. Made-up types: a shelf, a lantern.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../../../../test/helpers/postgres.js';
import { flowDesk } from '../../../../test/helpers/workflow-flow-desk.js';
import {
  entity,
  field,
  relation,
} from '../../../../test/helpers/workflow-flow-world.js';

const type = (label: string, fields: readonly object[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text' }, ...fields],
});
const design = [
  // The box on the shelf may stay empty; on the lantern it is a must.
  type('Shelf', [{ label: 'Wick', type: 'text' }]),
  type('Lantern', [{ label: 'Wick', type: 'text', required: true }]),
  {
    kind: 'addLink',
    entity: entity('lantern'),
    label: 'Shelf',
    target: entity('shelf'),
  },
  {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Make lantern',
    source: entity('shelf'),
    target: {
      kind: 'create',
      entity: entity('lantern'),
      backLink: relation('lantern_shelf'),
      header: [
        { from: field('shelf_name'), to: field('lantern_name') },
        { from: field('shelf_wick'), to: field('lantern_wick') },
      ],
      repeat: 'once',
    },
  },
];

test('a button copies a box that may stay empty into a must', { timeout: 600_000 }, async (t) => {
  await withEphemeralPostgres(
    'flow-docgen-proof',
    async ({ connection, pool }) => {
      const desk = await flowDesk(connection, pool, 'shelves', ['shelf', 'lantern'], design);
      try {
        // Customize took the button: the desk stands on the live design.
        const make = async (values: Record<string, string>) => {
          const { recordId } = await desk.world.create('custom_shelf', values);
          return desk.world
            .invoke('custom_shelf_lantern_generate', { recordId, expectedRevision: 1 }, { idempotencyKey: randomUUID() })
            .then(
              (done) => ({ done: (done as { outcome?: string }).outcome, code: null, says: null }),
              (error: Error & { code?: string }) => ({ done: null, code: error.code ?? error.name, says: error.message }),
            );
        };
        const full = await make({ name: 'Full', wick: 'Cotton' });
        t.diagnostic(`with a wick: ${JSON.stringify(full)}`);
        assert.equal(full.done, 'succeeded');
        const empty = await make({ name: 'Empty' });
        t.diagnostic(`without: ${JSON.stringify(empty)}`);
        assert.notEqual(empty.done, 'succeeded');
      } finally {
        await desk.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
