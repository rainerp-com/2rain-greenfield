// postgres-suite: postgres-593 (estimate 194 s)
/**
 * MADE-UNIT-1: who may, and what stays when the choice is taken off. The
 * record is added and archived with the person's own rights: without them the
 * goods stay where they are. An undo finds the record by the finish itself.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { finishSteps } from '../helpers/finish-world.js';
import { rolesOf } from '../helpers/item-cost-people.js';
import {
  unitsBase,
  unitsChange,
  unitsSteps,
} from '../helpers/made-unit-world.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const EVEN = [{ difference: '0', first: null }];

test(
  'MADE-UNIT-1: the rights of the person, and a choice taken off later',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'made-unit-rights',
      async ({ connection, pool }) => {
        const base = unitsBase();
        const change = unitsChange(base);
        const w = await unitsSteps(
          await finishSteps(
            await partForRecordService(
              base,
              undefined,
              'made-unit-rights',
              connection,
              pool,
            ),
            pool,
          ),
          pool,
        );
        try {
          const cart = await w.byUnit('CART');
          const order = await w.job('Order', cart, '6');
          await w.putIn(await w.piece(order, cart, 'SN-0'));
          assert.deepEqual(await w.names(), [], 'made without the choice');
          await w.publish(change);
          assert.deepEqual(await w.names(), [], 'made for goods from before');
          const company = w.scope[2]!;
          const principal = await w.runtime.entry.run(w.manager, (view) =>
            Promise.resolve(view.principalId),
          );
          const roles = await rolesOf(pool, w.tenantScope, principal);
          const before = async () => [
            await w.units(),
            await w.held(cart),
            await w.ledger(),
          ];

          await t.test(
            'without the right to add one, nothing goes in',
            async () => {
              const finish = await w.piece(order, cart, 'SN-1');
              const stood = await before();
              await roles({ company, without: ['custom_equipment_create'] });
              await assert.rejects(
                w.putIn(finish),
                /Put into stock was not recorded, because it also opens a Equipment record and that was refused\. You need permission to add one\. Nothing was changed\./u,
              );
              await roles({ company: null });
              assert.deepEqual(await before(), stood);
              await w.putIn(finish);
              assert.deepEqual(await w.names(), ['SN-1']);

              const undo = await w.undone(finish, '1');
              const standing = await before();
              await roles({ company, without: ['custom_equipment_archive'] });
              await assert.rejects(
                w.takeOut(undo),
                /it also archives Equipment “SN-1” and you have no permission for that\. Nothing was changed\./u,
              );
              await roles({ company: null });
              assert.deepEqual(await before(), standing);
              await w.takeOut(undo);
              assert.deepEqual(await w.names(), []);
            },
          );

          await t.test(
            'the choice taken off: the undo still finds it',
            async () => {
              const kept = await w.piece(order, cart, 'SN-2');
              await w.putIn(kept);
              assert.deepEqual(await w.names(), ['SN-2']);
              assert.equal((await w.service.rollback()).status, 'rolledBack');
              await w.putIn(await w.piece(order, cart, 'SN-3'));
              assert.deepEqual(
                await w.names(),
                ['SN-2'],
                'made after it was off',
              );
              await w.takeOut(await w.undone(kept, '1'));
              assert.deepEqual(await w.names(), []);
              assert.deepEqual(await w.held(cart), ['2', '160.00']);
              assert.deepEqual(await w.reconciled(), EVEN);
            },
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
