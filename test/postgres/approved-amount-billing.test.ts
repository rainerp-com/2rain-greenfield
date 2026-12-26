// postgres-suite: postgres-730 (estimate 240 s)
/**
 * APPROVED-AMOUNT-1, the next steps and the lines: a bill is made only from the
 * amount that was approved, by the button that collects records and by the one
 * that bills a record's lines; and no writer of a line changes the total its
 * record was approved by. Invented names and amounts. Controls:
 * test/evidence/APPROVED-AMOUNT-1.expected-red.json.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';

import {
  keepApprovedAmount,
  type AmountWrite,
} from '../../packages/postgres-provider/src/approved-amount.js';
import {
  loadPinnedStorageTarget,
  withModuleRuntimeRole,
} from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  billing,
  entity,
  JOB,
  KEPT,
  LINE,
  relation,
  TIME,
} from '../helpers/approved-amount-design.js';
import { withApprovedAmounts } from '../helpers/approved-amount-world.js';

const CLIENT = 'custom_client';
const INVOICE = 'custom_invoice';
const NOW =
  /^MODULE_APPROVED_AMOUNT_KEPT: Approved at 980\.00 by Lea Lead, now 1,020\.00\. Nothing was made from it\. Take the approval back and ask for it again\./u;

test(
  'a bill is made from the amount that was approved, and no line changes it',
  { timeout: 1_200_000 },
  async (t) => {
    await withApprovedAmounts(
      'approved-amount-billing',
      async (company) => {
        const { make, at, edit, press, approve, before, world, manager } =
          company;
        const client = randomUUID();
        const made = await world.invoke(`${CLIENT}_create`, {
          recordId: client,
          values: { [`northstar.app:field.${CLIENT}_name`]: 'Ruben Oak' },
          relations: {},
        });
        assert.equal(made.outcome, 'succeeded');
        const invoice = () =>
          make(
            INVOICE,
            {
              name: 'I',
              currency: 'CAD',
              period_from: '2026-03-01',
              period_to: '2026-03-31',
            },
            { client },
          );

        await t.test('the button that collects records', async () => {
          const entry = async () => {
            const id = await make(
              TIME,
              {
                name: 'Weld',
                currency: 'CAD',
                hours: '10',
                rate: '98',
                worked_on: '2026-03-10',
              },
              { client },
            );
            await approve(`${TIME}_action_approve`, TIME, id);
            assert.equal(Number(await at(TIME, id, 'fee')), 980);
            return id;
          };
          const collect = `${INVOICE}_collect_generate`;
          const id = await entry();
          assert.match(
            await edit(TIME, id, { rate: '102' }),
            new RegExp(`^${KEPT}: Approved at 980\\.00 by Lea Lead`, 'u'),
          );
          assert.equal(
            await press(collect, INVOICE, await invoice()),
            'succeeded',
          );
          const changed = await entry();
          await before(TIME, changed, 'rate', '102');
          await before(TIME, changed, 'fee', '1020');
          assert.match(
            await press(collect, INVOICE, await invoice()),
            NOW,
            'APPROVED-AMOUNT-1 collect: 1,020.00 was billed on an approval of 980.00',
          );
        });

        const job = async () => {
          const id = await make(
            JOB,
            { name: 'J', currency: 'CAD' },
            { client },
          );
          const line = await make(
            LINE,
            { line_number: '1', item: 'Weld', price: '980' },
            { parent: id },
          );
          await approve(`${JOB}_action_approve`, JOB, id);
          return { id, line };
        };

        await t.test('the button that bills lines', async () => {
          const bill = `${JOB}_invoice_generate`;
          assert.equal(await press(bill, JOB, (await job()).id), 'succeeded');
          const { id, line } = await job();
          await before(LINE, line, 'price', '1020');
          assert.match(
            await press(bill, JOB, id),
            NOW,
            'APPROVED-AMOUNT-1 bill: 1,020.00 was billed on an approval of 980.00',
          );
        });

        await t.test('a line in, changed, off, or moved', async () => {
          const { id, line } = await job();
          // Every door is shut already: the lines are edited in the first stage.
          assert.notEqual(
            await edit(LINE, line, { price: '1020' }),
            'succeeded',
          );
          assert.notEqual(
            await press(`${LINE}_archive`, LINE, line),
            'succeeded',
          );
          await assert.rejects(
            make(
              LINE,
              { line_number: '2', item: 'X', price: '40' },
              { parent: id },
            ),
          );
          assert.equal(Number(await at(JOB, id, 'total')), 980);

          // And whoever writes a line past that, the writers themselves ask.
          const other = await make(
            JOB,
            { name: 'O', currency: 'CAD' },
            { client },
          );
          const stray = await make(
            LINE,
            { line_number: '1', item: 'Y', price: '40' },
            { parent: other },
          );
          const table = physicalNameFor('table', entity(LINE));
          const price = physicalNameFor(
            'column',
            `northstar.app:field.${LINE}_price`,
          );
          const write = (
            of: Omit<AmountWrite, 'company'>,
            /** Its record is this column of the line. */
            sql: (parent: string) => string,
            values: readonly unknown[],
          ) =>
            manager(async (view) => {
              const context = trustedContextForRequestRuntimeView(view);
              return withTrustedRequestTransaction(
                company.runtimePool,
                context,
                async (db: PoolClient) => {
                  const storage = await loadPinnedStorageTarget(
                    db,
                    { view, context },
                    () => undefined,
                  );
                  await withModuleRuntimeRole(db, async () => {
                    const kept = await keepApprovedAmount(
                      db,
                      { view, storage },
                      storage.entities.find(
                        ({ entityId }) => entityId === entity(LINE),
                      )!,
                      { ...of, company: COMPANY },
                    );
                    const { rowCount } = await db.query(
                      sql(
                        storage.relations.find(
                          (one) =>
                            one.relationId === relation(`${LINE}_parent`),
                        )!.relationColumn.physicalName,
                      ),
                      [...values],
                    );
                    assert.equal(rowCount, 1);
                    await kept();
                  });
                },
              );
            }).then(
              () => 'written',
              (error: unknown) =>
                String((error as { code?: unknown }).code ?? error),
            );
          assert.equal(
            await write(
              { recordId: line },
              () =>
                `UPDATE north_star_module.${table} SET ${price} = 1020 WHERE record_id = $1`,
              [line],
            ),
            KEPT,
            'APPROVED-AMOUNT-1 line: a line took a job from 980.00 to 1,020.00',
          );
          assert.equal(
            await write(
              { recordId: line },
              () =>
                `UPDATE north_star_module.${table} SET archived_at = clock_timestamp() WHERE record_id = $1`,
              [line],
            ),
            KEPT,
          );
          assert.equal(
            await write(
              { recordId: stray, into: id },
              (parent) =>
                `UPDATE north_star_module.${table} SET ${parent} = $2 WHERE record_id = $1`,
              [stray, id],
            ),
            KEPT,
            'APPROVED-AMOUNT-1 line in: a line that joined an approved job was not asked about',
          );
          // A line of a job that is not approved is nobody's business.
          assert.equal(
            await write(
              { recordId: stray },
              () =>
                `UPDATE north_star_module.${table} SET ${price} = 50 WHERE record_id = $1`,
              [stray],
            ),
            'written',
          );
        });
      },
      billing,
    );
  },
);
