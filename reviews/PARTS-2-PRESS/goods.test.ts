/**
 * READ-PARTS-2-PRESS, 2: a posting of goods by the kernel and a hold, pressed again with
 * the same key after the ending, and many of both at once against it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../../test/agent/agent-world.js';
import { lendingPart } from '../../test/helpers/part-press-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../../test/helpers/postgres.js';
import {
  ARRIVAL,
  companyDay,
} from '../../test/helpers/part-for-record-designs.js';
import { holdWorld, tickHolds } from '../../test/helpers/stock-hold-world.js';

const RECEIVE = `northstar.app:operation.${ARRIVAL}_action_receive_stock`;
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
test(
  'goods: the first answer stands, and nothing moves after the ending',
  { timeout: 900_000 },
  () =>
    withEphemeralPostgres(
      'goods-press',
      async ({ connection, pool }) => {
        const w = await holdWorld('goods-press', connection, pool);
        try {
          await tickHolds(
            pool,
            w.scope,
            await w.principalOf('manager'),
            COMPANY,
            'hold',
            'release',
          );
          await w.openHolds();
          const resin = await w.followed('RESIN', 'batch');
          const lots = Array.from({ length: 9 }, (_, k) => `L${String(k)}`);
          await w.bought(
            lots.map((number) => ({
              item: resin,
              quantity: '9',
              cost: '1',
              number,
            })),
          );
          const arrival = async (number: string) => {
            const order = await w.order('Shelf', [
              { item: resin, quantity: '2', rate: '1' },
            ]);
            const { recordId } = await w.world.create(
              ARRIVAL,
              {
                name: 'Truck',
                currency: 'CAD',
                received_at: {
                  schemaVersion: 'northstar.date-time-value/v1',
                  civil: `${companyDay(-1)}T12:00`,
                },
              },
              { source: order.recordId, location: w.main },
            );
            await w.world.create(
              `${ARRIVAL}_lines`,
              {
                line_number: '1',
                description: 'Entry',
                arrived: '2',
                unit: 'EA',
                unit_cost: '1',
                lot_or_serial: number,
              },
              {
                parent: recordId,
                product: resin,
                origin: order.lines[0]!,
                stock_location: w.main,
              },
            );
            await w.move(ARRIVAL, recordId, 'mark_ready');
            return recordId;
          };
          const { runtime } = w.app;
          /** Read now, agreed to later, as often as wanted with one key. */
          const reading = async (recordId: string) => {
            const key = randomUUID();
            const seen = await runtime.entry.run(w.as('manager'), (view) =>
              runtime.operationGateway.prepareIssueConfirmation(
                view,
                RECEIVE,
                recordId,
                COMPANY,
              ),
            );
            return () =>
              runtime.entry
                .run(w.as('manager'), (view) =>
                  runtime.operationGateway.invoke(
                    view,
                    {
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                      operationId: RECEIVE,
                      input: seen.review.input,
                      confirmationGrant: seen.grant,
                      idempotencyKey: key,
                    },
                    runtime.operationMediation.issueInvocation(view, 'UI'),
                  ),
                )
                .then(
                  (done) => done.outcome as string,
                  (error: Error) => error.message,
                );
          };
          const holding = (number: string) =>
            w.pressing(w.onRecord('item', resin), {
              company: COMPANY,
              item: resin,
              number,
              reason: 'Cracked seals',
            });
          const moved = async () => {
            const { rows } = await pool
              .query<{ n: string }>(
                `SELECT (SELECT count(*) FROM platform.stock_holds)::text||'/'||(SELECT count(*) FROM platform.semantic_operation_receipts WHERE capability_id IS NOT NULL)::text AS n`,
              )
              .catch(() =>
                pool.query<{ n: string }>(
                  `SELECT (SELECT count(*) FROM platform.stock_holds)::text||'/'||(SELECT count(*) FROM platform.semantic_operation_receipts)::text AS n`,
                ),
              );
            return rows[0]!.n;
          };
          const parts = await lendingPart(
            pool,
            { tenantId: w.scope[0]!, environmentId: w.scope[1]! },
            {
              acts: [RECEIVE, 'holdStock', 'releaseStock'],
              finishes: ['releaseStock'],
            },
          );
          await parts.row(COMPANY, 'begun');
          const first = await reading(await arrival('A1'));
          const late = await reading(await arrival('A2'));
          assert.equal(await first(), 'succeeded');
          const held = await holding('L0');
          assert.match(JSON.stringify(await held.yes()), /"kind":"done"/u);
          await parts.row(COMPANY, 'ending');
          const was = await moved();
          const again = await first();
          const heldAgain = JSON.stringify(
            await held.yes().catch((error: Error) => error.message),
          );
          console.log(
            `# the same key after the ending: goods “${again}”; hold ${heldAgain.slice(0, 260)}`,
          );
          const refused = await late();
          console.log(`# a fresh key: ${refused}`);
          assert.match(refused, /is ending/u);
          assert.equal(await moved(), was, 'something was saved');

          // Many of both at once against the ending.
          await parts.row(COMPANY, 'begun');
          const acts: (() => Promise<string>)[] = [late];
          for (const n of [1, 2, 3, 4, 5])
            acts.push(await reading(await arrival(`B${String(n)}`)));
          for (const lot of lots.slice(1)) {
            const one = await holding(lot);
            acts.push(() =>
              one.yes().then(
                (said) => JSON.stringify(said).slice(0, 90),
                (error: Error) => error.message,
              ),
            );
          }
          let then = '';
          const answers = acts.map(async (one, k) => {
            await sleep(k * 45);
            const from = performance.now();
            return `${await one()} (${(performance.now() - from).toFixed(0)} ms)`;
          });
          await sleep(250);
          for (let tries = 1; ; tries += 1)
            try {
              await parts.alone(async (client) => {
                await parts.add(client, {
                  company: COMPANY,
                  becomes: 'ending',
                });
                await sleep(120);
                then = await moved();
              });
              console.log(`# ended at try ${String(tries)}`);
              break;
            } catch (error) {
              assert.match(String(error), /part\.busy|statement timeout/u);
            }
          for (const said of await Promise.all(answers))
            console.log(`# ${said}`);
          assert.equal(
            await moved(),
            then,
            'something was saved after the ending',
          );
          assert.equal(again, 'succeeded', 'the first answer of a posting');
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
