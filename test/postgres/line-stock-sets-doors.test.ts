// postgres-suite: postgres-716 (estimate 168 s)
/**
 * SETS-1 on PostgreSQL: a line that stands for a set by every door that writes
 * one: a button that makes the order, "Fill lines" and the assistant; several
 * people at once; and who may. (A number worked out from the record:
 * `line-stock-sets-books`.)
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  doorButtons,
  doorsChange,
  ent,
  fld,
  GRUMBLE,
  NS,
  OFFERS,
  ORDER,
  PIECES,
  rel,
  STOCK,
  stockChange,
} from '../helpers/sets-design.js';
import { following, MANAGER_COOKIE, setsWorld } from '../helpers/sets-world.js';

test(
  'SETS-1: the parts are there by whatever door the line came',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'line-stock-sets-doors',
      async ({ connection, pool }) => {
        const w = await setsWorld(connection, pool, 'line-stock-sets-doors', {
          first: [stockChange(), following('quib'), ...doorsChange.patches],
          then: doorButtons,
        });
        try {
          const frame = await w.stockItem('FRAME', '400');
          const wheel = await w.stockItem('WHEEL', '400');
          const cart = await w.quib('Cart', [
            { qty: '1', item: frame },
            { qty: '2', item: wheel },
          ]);
          const order = (name: string, times: string, more = {}) =>
            w.makes(ORDER, { name, times }, { take_from: w.van, ...more });
          const offer = (of: string, line: number, each: string) =>
            w.makes(
              OFFERS,
              {
                line_number: String(line),
                words: 'Set',
                how_many: each,
                price: '100',
              },
              { parent: of, quib: cart },
            );
          const both = async (of: string) =>
            (await w.pieces(of)).map(([item, many]) => [item, many]);
          const five = [
            [frame, '5'],
            [wheel, '10'],
          ];
          const ask = await w.makes(
            GRUMBLE,
            { name: 'Asked', times: '5' },
            { take_from: w.van },
          );
          await w.makes(
            `${GRUMBLE}_lines`,
            { line_number: '1', words: 'Set', how_many: '5' },
            { parent: ask, quib: cart },
          );

          await t.test('a button that makes the order', async () => {
            const made = w.succeeded(
              await w.invoke(`custom_${GRUMBLE}_${ORDER}_generate`, {
                recordId: ask,
                expectedRevision: await w.revision(GRUMBLE, ask),
              }),
            );
            const { rows } = await pool.query<{ id: string }>(
              `SELECT record_id::text AS id FROM ${w.table(ent(ORDER))}
                WHERE ${w.relation(rel(`${ORDER}_grumble`))} = $1`,
              [ask],
            );
            assert.equal(rows.length, 1, JSON.stringify(made));
            assert.deepEqual(await both(rows[0]!.id), five);
          });

          await t.test('Fill lines', async () => {
            const filled = await order('Filled', '5', { grumble: ask });
            const fill = `${NS}operation.custom_${ORDER}_fill_grumble`;
            const { runtime } = w.app;
            const done = await runtime.entry.run(
              MANAGER_COOKIE,
              async (view) => {
                const { input } =
                  await runtime.operationGateway.previewLineFill(
                    view,
                    fill,
                    filled,
                  );
                return runtime.operationGateway.invoke(
                  view,
                  {
                    schemaVersion: 'northstar.semantic-operation-request/v1',
                    operationId: fill,
                    idempotencyKey: randomUUID(),
                    confirmationGrant:
                      runtime.operationMediation.issueConfirmationGrant(
                        view,
                        fill,
                        input,
                      ),
                    input,
                  } as never,
                  runtime.operationMediation.issueInvocation(view, 'UI'),
                );
              },
            );
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            assert.deepEqual(await both(filled), five);
          });

          await t.test('the assistant', async () => {
            const made = await order('Told', '5');
            w.succeeded(
              await w.world.invoke(
                `custom_${OFFERS}_create`,
                {
                  recordId: randomUUID(),
                  legalEntityId: w.company,
                  values: {
                    [fld(`${OFFERS}_line_number`)]: '1',
                    [fld(`${OFFERS}_how_many`)]: '5',
                  },
                  relations: {
                    [rel(`${OFFERS}_parent`)]: made,
                    [rel(`${OFFERS}_quib`)]: cart,
                  },
                },
                { channel: 'AGENT' },
              ),
            );
            assert.deepEqual(await both(made), five);
          });

          await t.test(
            'at once: no deadlock, and never a slip with half a set',
            async () => {
              for (let round = 0; round < 6; round += 1) {
                const made = await order(`Busy ${String(round)}`, '1');
                const line = await offer(made, 1, '5');
                const wheels = await w.partId(line, wheel);
                const said = (error: unknown) => {
                  const words: string[] = [];
                  for (
                    let e = error as { cause?: unknown; code?: unknown };
                    e;
                    e = e.cause as typeof e
                  )
                    words.push(`${String(e.code)} ${String(e)}`);
                  return words.join(' | ');
                };
                const presses = await Promise.allSettled([
                  w.change(OFFERS, line, { how_many: '6' }),
                  w.change(PIECES, wheels, { remark: 'Left' }),
                  offer(made, 2, '1'),
                  offer(made, 3, '1'),
                  w.takeSlip(made),
                ]);
                for (const one of presses)
                  if (one.status === 'rejected')
                    assert.doesNotMatch(said(one.reason), /40P01|deadlock/iu);
                // Two frames for each wheel nowhere, on the lines or a slip.
                const count = async (table: string, link: string, n: string) =>
                  (
                    await pool.query<{ item: string; many: string }>(
                      `SELECT ${w.relation(rel(`${table}_item`))}::text AS item, trim_scale(sum(${w.column(ent(table), fld(`${table}_${n}`))}))::text AS many
                         FROM ${w.table(ent(table))} WHERE ${link} AND archived_at IS NULL GROUP BY 1`,
                      [made],
                    )
                  ).rows;
                for (const rows of [
                  await count(
                    PIECES,
                    `${w.relation(rel(`${PIECES}_parent`))} = $1`,
                    'pieces',
                  ),
                  await count(
                    `${STOCK}_slip_lines`,
                    `${w.relation(rel(`${STOCK}_slip_lines_parent`))} IN (SELECT record_id FROM ${w.table(ent(`${STOCK}_slip`))} WHERE ${w.relation(rel(`${STOCK}_slip_${ORDER}`))} = $1)`,
                    'quantity',
                  ),
                ]) {
                  const of = (item: string) =>
                    Number(rows.find((r) => r.item === item)?.many ?? 0);
                  assert.equal(of(wheel), 2 * of(frame));
                }
              }
            },
          );

          await t.test(
            'without the right on the parts nothing is saved, and no list is named',
            async () => {
              const made = await order('No right', '5');
              const granted = async (permission: string, on: boolean) =>
                w.mayAll(`${NS}permission.custom_${permission}`, on);
              await granted(`${PIECES}_create`, false);
              assert.match(
                await w.refused(offer(made, 1, '5')),
                /its parts are lines that your role may not write/u,
              );
              assert.deepEqual(await w.pieces(made), []);
              await granted(`${PIECES}_create`, true);
              const broken = await w.quib('Broken name', [
                { qty: '1', item: frame },
                { qty: '-1', item: wheel },
              ]);
              const bad = () =>
                w.makes(
                  OFFERS,
                  { line_number: '1', how_many: '5' },
                  { parent: made, quib: broken },
                );
              assert.match(await w.refused(bad()), /Broken name/u);
              await granted('quib_read', false);
              const said = await w.refused(bad());
              assert.doesNotMatch(said, /Broken name/u);
              assert.match(said, /Ask whoever keeps the parts lists/u);
              await granted('quib_read', true);
              // A part is named to whoever may read the lines it stands on.
              const third = await w.quib('Third', [{ qty: '1', item: frame }], {
                makes: '3',
              });
              const uneven = () =>
                w.refused(
                  w.makes(
                    OFFERS,
                    { line_number: '1', how_many: '1' },
                    { parent: made, quib: third },
                  ),
                );
              assert.match(await uneven(), /need FRAME in a part of its unit/u);
              await granted(`${PIECES}_read`, false);
              const kept = await uneven();
              assert.match(kept, /need a part in a part of its unit/u);
              assert.doesNotMatch(kept, /FRAME/u);
              await granted(`${PIECES}_read`, true);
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
