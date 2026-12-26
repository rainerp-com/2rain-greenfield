// postgres-suite: postgres-626 (estimate 119 s)
/**
 * MADE-UNIT-1: the undo of a finish archives the record it made, and is
 * refused by name while something stands on that record: booked, out, named by
 * a repair, or sold. Each piece is worth 80.00.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { IDS } from '../helpers/finish-world.js';
import { REPAIR, UNIT, unitsWorld } from '../helpers/made-unit-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { entity } from '../helpers/part-for-record-designs.js';
import { unitStockWorld } from '../helpers/unit-stock-world.js';

const EVEN = [{ difference: '0', first: null }];

test(
  'MADE-UNIT-1: the undo takes the record with it, or says what stands on it',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'made-unit-undo',
      async ({ connection, pool }) => {
        const w = await unitsWorld('made-unit-undo', connection, pool);
        try {
          const cart = await w.byUnit('CART');
          const order = await w.job('Order', cart, '6');
          const made = async (serial: string) => {
            const finish = await w.piece(order, cart, serial);
            await w.putIn(finish);
            const unit = (await w.units()).find(
              (u) => u.live && u.name === serial,
            )!;
            return { finish, unit: unit.id };
          };
          const u = await unitStockWorld(w.world as never, pool, {
            role: 'equipment',
            values: {},
          });
          const undo = async (finish: string) => w.undone(finish, '1');
          /** Refused at the review and at the press, and nothing moved. */
          const refused = async (document: string, words: RegExp) => {
            const before = [
              await w.names(),
              await w.held(cart),
              await w.ledger(),
            ];
            await assert.rejects(w.review(IDS.undoFinish, document), words);
            await assert.rejects(w.takeOut(document), words);
            assert.deepEqual(
              [await w.names(), await w.held(cart), await w.ledger()],
              before,
            );
          };

          await t.test('nothing stands on it: both go', async () => {
            const { finish } = await made('SN-1');
            const document = await undo(finish);
            assert.match(
              (await w.review(IDS.undoFinish, document)).summary,
              /Equipment “SN-1” was made of this piece and is archived with it\./u,
            );
            assert.deepEqual(await w.names(), ['SN-1'], 'reading archived it');
            await w.takeOut(document);
            assert.deepEqual(await w.names(), []);
            assert.deepEqual(await w.held(cart), ['0', '0.00']);
            assert.deepEqual(await w.reconciled(), EVEN);
            // The same number can be finished again: a record of its own.
            await made('SN-1');
            assert.deepEqual(
              (await w.units()).map((x) => [x.name, x.live]).sort(),
              [
                ['SN-1', false],
                ['SN-1', true],
              ],
            );
          });

          await t.test('booked, then out, then back', async () => {
            const { finish, unit } = await made('SN-2');
            const document = await undo(finish);
            const visit = await u.confirmedVisit(unit);
            await refused(
              document,
              /Equipment “SN-2” was made of this piece, and it is booked or out on a booking/u,
            );
            const gone = await visit.handOver();
            await refused(
              document,
              /SN-2 stays in stock\. Goods of this item were moved to another place/u,
            );
            await visit.giveBack(gone.revision);
            await w.takeOut(await undo(finish));
            assert.ok(!(await w.names()).includes('SN-2'));
          });

          await t.test('a repair names it', async () => {
            const { finish, unit } = await made('SN-3');
            const document = await undo(finish);
            const { recordId } = await w.world.create(
              REPAIR,
              { name: 'R-9' },
              { unit },
            );
            await refused(
              document,
              /Equipment “SN-3” was made of this piece, and Repair “R-9” still names it\. Archive that one first/u,
            );
            await w.archive(REPAIR, recordId);
            await w.takeOut(document);
            assert.ok(!(await w.names()).includes('SN-3'));
          });

          await t.test(
            'two people undo it, and it is archived once',
            async () => {
              const { finish, unit } = await made('SN-4');
              const document = await undo(finish);
              await Promise.all([w.takeOut(document), w.takeOut(document)]);
              const gone = (await w.units()).find(({ id }) => id === unit)!;
              assert.deepEqual([gone.live, gone.revision], [false, 2]);
              assert.deepEqual(await w.held(cart), ['1', '80.00']);
            },
          );

          await t.test('merged into another record of a unit', async () => {
            const { finish, unit } = await made('SN-6');
            const { recordId: keepId } = await w.world.create(
              UNIT,
              { name: 'OLD-9' },
              { stock_item: cart, available_at: w.main, out_at: w.out },
            );
            const pair = { entityId: entity(UNIT), duplicateId: unit, keepId };
            const merges = w.runtime.recordMerges;
            const answer = await w.runtime.entry.run(w.manager, (view) =>
              merges.preview(view, pair),
            );
            assert.ok(
              answer.kind === 'preview' && answer.confirmation,
              JSON.stringify(answer),
            );
            const { confirmation } = answer;
            const done = await w.runtime.entry.run(w.manager, (view) =>
              merges.confirm(view, {
                ...pair,
                ...confirmation,
                requestKey: randomUUID(),
              }),
            );
            assert.equal(done.kind, 'merged', JSON.stringify(done));
            const document = await undo(finish);
            await refused(
              document,
              /Equipment “SN-6” was made of this piece and was merged into Equipment “OLD-9”, which stands for it now\. Restore the first one/u,
            );
            w.succeeded(
              await w.world.invoke(`${UNIT}_restore`, {
                recordId: unit,
                expectedRevision: (await w.units()).find((x) => x.id === unit)!
                  .revision,
              }),
            );
            await w.takeOut(document);
            assert.ok(!(await w.names()).includes('SN-6'));
          });

          await t.test('booked between the reading and the yes', async () => {
            const { finish, unit } = await made('SN-5');
            const document = await undo(finish);
            const read = await w.runtime.entry.run(w.manager, (view) =>
              w.runtime.operationGateway.prepareIssueConfirmation(
                view,
                IDS.undoFinish,
                document,
                COMPANY,
              ),
            );
            const visit = await u.confirmedVisit(unit);
            const before = [await w.names(), await w.held(cart)];
            await assert.rejects(
              w.runtime.entry.run(w.manager, (view) =>
                w.runtime.operationGateway.invoke(
                  view,
                  {
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId: IDS.undoFinish,
                    input: read.review.input,
                    confirmationGrant: read.grant,
                    idempotencyKey: randomUUID(),
                  },
                  w.runtime.operationMediation.issueInvocation(view, 'UI'),
                ),
              ),
              /it is booked or out on a booking/u,
            );
            assert.deepEqual([await w.names(), await w.held(cart)], before);
            assert.equal((await u.booked(visit.bookingId)).state, 'confirmed');
            assert.deepEqual(await w.reconciled(), EVEN);
          });
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
