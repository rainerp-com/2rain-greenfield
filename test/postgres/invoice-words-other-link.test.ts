// postgres-suite: postgres-271 (estimate 60 s)
/**
 * INVOICE-WORDS-1 on PostgreSQL: a button that writes no words, and a billed
 * record that a person links to another product by an action of its own. The
 * change is in the record's history, so nothing but the comparison of links
 * can say that the typed words may be untrue now. Trips and products are a
 * test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  field,
  id,
  invoiceWordsApplication,
  SET_PRODUCT,
} from '../helpers/invoice-words-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'INVOICE-WORDS-1: typed words never stay beside a record that links to another thing now',
  { timeout: 600_000 },
  () =>
    withEphemeralPostgres(
      'invoice-words-other-link',
      async ({ connection, pool }) => {
        const app = await startComposedApplication({
          compiledApplication: invoiceWordsApplication([], {
            productChange: true,
          }),
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'invoice-words-other-link',
          port: 0,
        });
        try {
          const world = worldOver(app.runtime, String(connection.database));
          const day = (
            await pool.query<{ day: string }>(
              'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
              [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
            )
          ).rows[0]!.day;
          const invoke = async (
            operation: string,
            input: Parameters<typeof world.invoke>[1],
          ) => {
            const result = await world.invoke(operation, input);
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result;
          };
          const shared = async (
            local: string,
            values: Record<string, string>,
          ) =>
            (
              await invoke(`custom_${local}_create`, {
                recordId: randomUUID(),
                relations: {},
                values: Object.fromEntries(
                  Object.entries(values).map(([k, v]) => [
                    field(`${local}_${k}`),
                    v,
                  ]),
                ),
              })
            ).readBack!.recordId;
          const client = await shared('client', { name: 'Acme' });
          const chair = await shared('product', {
            name: 'Blue chair',
            code: 'CH-1',
          });
          const table = await shared('product', {
            name: 'Oak table',
            code: 'TB-2',
          });
          const revision = async (local: string, recordId: string) =>
            (await world.read(`custom_${local}`, recordId)).revision;
          const trip = (
            await world.create(
              'custom_trip',
              {
                name: 'Trip 1',
                currency: 'CAD',
                hours: '2',
                rate: '45',
                done_on: day,
              },
              { client, product: chair },
            )
          ).recordId;
          await invoke('custom_trip_action_finish', {
            recordId: trip,
            expectedRevision: await revision('trip', trip),
          });
          const invoice = (
            await world.create(
              'custom_invoice',
              {
                name: 'Trips',
                currency: 'CAD',
                period_from: day,
                period_to: day,
              },
              { client },
            )
          ).recordId;
          const collect = async () =>
            (
              (
                await invoke('custom_invoice_collect_generate', {
                  recordId: invoice,
                  expectedRevision: await revision('invoice', invoice),
                })
              ).capabilityResult as unknown as { notes: string[] }
            ).notes;
          /** The product of the trip, chosen and confirmed by a person. */
          const setProduct = async (target: string) => {
            const operationId = id('operation', SET_PRODUCT);
            const input = {
              recordId: trip,
              expectedRevision: await revision('trip', trip),
              target,
            };
            const { entry, operationGateway, operationMediation } = app.runtime;
            const result = await entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                operationGateway.invoke(
                  view,
                  {
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId,
                    input,
                    idempotencyKey: randomUUID(),
                    confirmationGrant:
                      operationMediation.issueConfirmationGrant(
                        view,
                        operationId,
                        input,
                      ),
                  },
                  operationMediation.issueInvocation(view, 'UI', COMPANY),
                ),
            );
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          };
          const lines = async () =>
            (
              await pool.query<{ id: string }>(
                `SELECT line_id::text AS id FROM platform.open_item_supplied_lines
                  WHERE item_id=$1 AND released_at IS NULL`,
                [invoice],
              )
            ).rows;
          const said = async () => {
            const [only, ...rest] = await lines();
            assert.deepEqual(rest, []);
            const { recordId, values } = await world.read(
              'custom_invoice_lines',
              only!.id,
            );
            return { recordId, item: values[field('invoice_lines_item')] };
          };
          assert.deepEqual(await collect(), []);
          const line = await said();
          assert.equal(line.item ?? null, null);
          await invoke('custom_invoice_lines_update', {
            recordId: line.recordId,
            expectedRevision: await revision('invoice_lines', line.recordId),
            patch: { [field('invoice_lines_item')]: 'To the hall' },
          });
          // A stage is no other thing: the words stay.
          await invoke('custom_trip_action_check', {
            recordId: trip,
            expectedRevision: await revision('trip', trip),
          });
          assert.deepEqual(await collect(), []);
          assert.equal((await said()).item, 'To the hall');
          await setProduct(table);
          assert.deepEqual(await collect(), [
            'Words typed on the draft were not kept, because their lines were drafted anew from what is billed now: “To the hall”. Read the new words, and type yours again if they still fit.',
          ]);
          assert.equal((await said()).item ?? null, null);
        } finally {
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
