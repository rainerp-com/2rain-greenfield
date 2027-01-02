// postgres-suite: postgres-238 (estimate 150 s)
/**
 * INTERCO-STOCK-1: a move beside other work, the day it is booked on, costs
 * that come after it, and who sees amounts. 12 filters at 4.90 are 58.80; the
 * five that went are 24.50. The amounts are this file's own arithmetic.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY as SHOP } from '../agent/agent-world.js';
import { companyMoves, ISLAND, RENTAL } from '../helpers/company-move-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { partReturns } from '../helpers/part-return-world.js';
import { stockCosts } from '../helpers/stock-cost-world.js';
import { seatStaffAccount } from '../helpers/stock-tracking-owner.js';

const PAUSE = 424242;

test(
  'a move beside other work, its day, later costs, and who sees amounts',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      'part',
      async (w) => {
        const { pool, scope } = w;
        const p = await partReturns(w, true);
        const m = await companyMoves(w, p);
        const costs = await stockCosts(w, p);
        await m.company(RENTAL, 'Rental', true);
        await m.pair(SHOP, RENTAL);
        // The rental company has the lower ID: its half stands first. A test can
        // hold a posting there, with everything written and nothing committed.
        await pool.query(
          `CREATE FUNCTION public.pause_after_half() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
             PERFORM pg_advisory_xact_lock_shared(${String(PAUSE)}); RETURN NULL; END $$;
           CREATE TRIGGER pause_after_half AFTER INSERT ON platform.stock_accounting_outcomes FOR EACH ROW
             WHEN (NEW.company_id='${RENTAL}') EXECUTE FUNCTION public.pause_after_half()`,
        );
        const deadlocks = async () => {
          // The counter of the database is told at the end of a transaction.
          await new Promise((done) => setTimeout(done, 1200));
          return Number(
            (
              await pool.query<{ n: string }>(
                'SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname=current_database()',
              )
            ).rows[0]!.n,
          );
        };
        /** `beside` starts when the move has written its first half. */
        const between = async <T>(
          move: () => Promise<unknown>,
          beside: () => Promise<T>,
        ): Promise<T> => {
          const before = await deadlocks();
          const gate = await pool.connect();
          try {
            await gate.query('SELECT pg_advisory_lock($1)', [PAUSE]);
            const moving = move();
            for (let tries = 0; ; tries += 1) {
              const { rows } = await gate.query(
                "SELECT FROM pg_locks WHERE locktype='advisory' AND objid=$1 AND NOT granted",
                [PAUSE],
              );
              if (rows.length) break;
              assert.ok(tries < 200, 'the move never got to its first half');
              await new Promise((done) => setTimeout(done, 50));
            }
            const other = beside();
            other.catch(() => undefined);
            await new Promise((done) => setTimeout(done, 1500));
            await gate.query('SELECT pg_advisory_unlock($1)', [PAUSE]);
            const [, answer] = await Promise.all([moving, other]);
            assert.equal(await deadlocks(), before, 'two of them circled');
            return answer;
          } finally {
            await gate.query('SELECT pg_advisory_unlock_all()');
            gate.release();
          }
        };
        const ready = async (
          quantity: string,
          from: string = SHOP,
          to: string = RENTAL,
        ) => {
          const item = await p.newItem();
          await m.receiveIn(from, item, [{ quantity: '10', unitCost: '3' }]);
          const subject = m.goods(from, to, [{ item, quantity }]);
          const shown = m.said(await m.preview(subject));
          return {
            item,
            press: async () => m.done(await m.confirm(subject, shown)),
          };
        };

        await t.test(
          'beside a sale of another item in the second company',
          async () => {
            const sold = await p.newItem();
            await p.receive(sold, [['6', '2']]);
            const { item, press } = await ready('4');
            await between(press, () => p.take(sold, '1'));
            assert.deepEqual(await m.book(RENTAL, item), [4, 1200]);
            assert.deepEqual(await m.book(SHOP, sold), [5, 1000]);
            await m.agrees(SHOP, 'after a sale beside the move');
          },
        );

        await t.test(
          'beside a move the other way with other goods',
          async () => {
            const there = await ready('4');
            const back = await ready('3', RENTAL, SHOP);
            await between(there.press, back.press);
            assert.deepEqual(await m.book(RENTAL, there.item), [4, 1200]);
            assert.deepEqual(await m.book(SHOP, back.item), [3, 900]);
            await m.agrees(SHOP, 'after both ways');
            await m.agrees(RENTAL, 'after both ways');
          },
        );

        await t.test('beside a cost added to the same item', async () => {
          const { item, press } = await ready('5');
          const bill = await costs.bill(1000);
          const [receipts] = await costs.received(item);
          const args = {
            amount: '10.00',
            split: 'value',
            receipts: receipts!,
          } as const;
          // What it was read as is gone when it gets its turn; or it is added
          // to what is left. Never to goods that are on their way.
          const added = await between(press, () =>
            costs.add(bill, args).then(
              () => true,
              (error: unknown) => {
                assert.match(String(error), /stockCost\./u);
                return false;
              },
            ),
          );
          assert.deepEqual(await m.book(RENTAL, item), [5, 1500]);
          assert.equal(typeof added, 'boolean');
          await m.agrees(SHOP, 'after a cost beside the move');
        });

        await t.test('beside a month close in the second company', async () => {
          const { item, press } = await ready('5');
          const today = await costs.dayFrom(0);
          const close = (day: string | null) =>
            setClosedThroughAsOwner(
              pool,
              'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
              [SHOP, day],
            );
          try {
            await between(press, () => close(today));
          } finally {
            await close(null);
          }
          assert.deepEqual(await m.book(RENTAL, item), [5, 1500]);
          await m.agrees(SHOP, 'after the close');
        });

        await t.test('beside a stock close in the second company', async () => {
          const { item, press } = await ready('5');
          const lock = w.f.storage.entities.find(
            (e) => e.entityId === w.ns + 'entity.inventory_period_lock',
          )!;
          const column = lock.columns.find(
            (c) =>
              c.canonicalFieldId ===
              w.ns + 'field.inventory_period_lock_closed_through',
          )!.physicalName;
          const close = (until: string) =>
            pool.query(
              `UPDATE north_star_module."${lock.physicalTableName}" SET "${column}"=${until} WHERE "${lock.legalEntity!.column}"=$1`,
              [SHOP],
            );
          // It waits for the move, which was read while stock was open.
          try {
            await between(press, () =>
              close("clock_timestamp()+interval '1 hour'"),
            );
          } finally {
            await close('NULL');
          }
          assert.deepEqual(await m.book(RENTAL, item), [5, 1500]);
        });

        await t.test('both entries carry one day and one moment', async () => {
          const { press } = await ready('1');
          const moved = await press();
          const { rows } = await pool.query<{ days: string; at: string }>(
            `SELECT count(DISTINCT x.accounting_date)::text AS days,count(DISTINCT f.effective_at)::text AS at
               FROM platform.stock_company_moves v JOIN platform.ledger_entries x ON x.record_id IN (v.from_transaction_id,v.to_transaction_id)
               JOIN platform.inventory_movement_facts f ON f.transaction_id=x.record_id WHERE v.move_id=$1`,
            [moved.moveId],
          );
          assert.deepEqual(rows, [{ days: '1', at: '1' }]);
        });

        /** 12 filters at 4.90; five go to the rental company. */
        const filters = async () => {
          const item = await p.newItem();
          await p.receive(item, [['12', '4.9']]);
          const { moved } = await m.move(
            m.goods(SHOP, RENTAL, [{ item, quantity: '5' }]),
          );
          const [receipts] = await costs.received(item);
          return { item, moved, receipts: receipts! };
        };
        await t.test(
          'a dollar more for each filter afterwards: 7.00 to the stock, 5.00 a cost of the shop',
          async () => {
            const { item, moved, receipts } = await filters();
            const before = await costs.balances();
            const bill = await costs.bill(1200);
            const added = await costs.add(bill, {
              amount: '12.00',
              split: 'quantity',
              receipts,
            });
            const after = await costs.balances();
            assert.deepEqual(
              [after.stock - before.stock, after.sales - before.sales],
              [700, 500],
            );
            assert.deepEqual(await m.book(RENTAL, item), [5, 2450]);
            // While it stands nothing comes back; taken back, everything does.
            await m.refused(
              { undoes: moved.moveId },
              /has had a cost added in DEFAULT since/u,
            );
            await costs.undo(bill, added.id);
            await m.move({ undoes: moved.moveId });
            assert.deepEqual(await m.book(SHOP, item), [12, 5880]);
            assert.deepEqual(await m.book(RENTAL, item), [0, 0]);
            await m.agrees(SHOP, 'after the undo');
          },
        );

        await t.test(
          'undone after the other company sold one of its own older ones: refused in words that fit',
          async () => {
            const item = await p.newItem();
            await m.receiveIn(RENTAL, item, [{ quantity: '2', unitCost: '4' }]);
            await p.receive(item, [['5', '6']]);
            const { moved } = await m.move(
              m.goods(SHOP, RENTAL, [{ item, quantity: '5' }]),
            );
            await m.move(m.goods(RENTAL, SHOP, [{ item, quantity: '1' }]));
            await m.refused(
              { undoes: moved.moveId },
              /Some of .* has left RENTAL since these goods came, and took its share/u,
            );
          },
        );

        await t.test(
          'a line worth nothing beside one that is worth something, and all worth nothing',
          async () => {
            const [free, dear] = [await p.newItem(), await p.newItem()];
            await p.receive(free, [['3', '0']]);
            await p.receive(dear, [['3', '2']]);
            const both = await m.move(
              m.goods(SHOP, RENTAL, [
                { item: free, quantity: '1' },
                { item: dear, quantity: '1' },
              ]),
            );
            assert.equal(both.shown.total, 'CAD 2.00');
            const none = await m.move(
              m.goods(SHOP, RENTAL, [{ item: free, quantity: '1' }]),
            );
            assert.deepEqual(none.moved.entryNumbers, { from: null, to: null });
            assert.deepEqual(await m.book(RENTAL, free), [2, 0]);
            await m.agrees(SHOP, 'after goods worth nothing');
            await m.agrees(RENTAL, 'after goods worth nothing');
            await m.move({ undoes: none.moved.moveId });
            await m.move({ undoes: both.moved.moveId });
          },
        );

        await t.test(
          'the right to press and none to costs: no amount, nor a code one can be guessed from',
          async () => {
            const { item } = await filters();
            const one = m.goods(SHOP, RENTAL, [{ item, quantity: '1' }]);
            const seen = m.said(await m.preview(one));
            assert.equal(seen.total, 'CAD 4.90');
            const permission = w.ns + 'permission.goods_receipt_line_read';
            const { rowCount } = await pool.query(
              'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1 AND revoked_at IS NULL',
              [permission],
            );
            assert.ok(rowCount);
            try {
              const shown = m.said(await m.preview(one));
              assert.equal(shown.withheld, true);
              assert.match(shown.told.join(' '), /amounts are not shown/u);
              const told = JSON.stringify({ ...shown, token: '' });
              assert.doesNotMatch(told, /4\.90|24\.50|34\.30|minor/u);
              assert.notEqual(shown.digest, seen.digest);
              // What they cost moved since: not shown, and still said.
              await p.receive(item, [['7', '9']]);
              const late = await m.confirm(one, shown);
              assert.equal(late.kind, 'refused', JSON.stringify(late));
              assert.match(
                (late as { sentence: string }).sentence,
                /Something changed since you read/u,
              );
              const moved = m.done(
                await m.confirm(one, m.said(await m.preview(one))),
              );
              assert.doesNotMatch(JSON.stringify(moved), /4\.90|minor/u);
              const booked = await w.runtime.entry.run(w.manager, (view) =>
                w.runtime.stockDifferences(
                  view,
                  RENTAL,
                  moved.documentEntity,
                  moved.toDocument,
                ),
              );
              assert.match(booked.join(' '), /amounts are not shown to you/u);
              assert.doesNotMatch(booked.join(' '), /4\.90/u);
            } finally {
              await pool.query(
                'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1',
                [permission],
              );
            }
            assert.deepEqual((await m.book(RENTAL, item))[0], 6);
          },
        );

        await t.test(
          'past the page: an assistant, one company, costs in one only, and closed',
          async () => {
            const { item, moved } = await filters();
            const at = { tenantId: scope.t, environmentId: scope.e };
            const person = await seatStaffAccount(pool, at, 'company-move-all');
            const robot = randomUUID();
            await pool.query(
              `INSERT INTO platform.ai_employee_accounts(tenant_id,environment_id,principal_id,display_name,created_by) VALUES ($1,$2,$3,'Assistant',$4)`,
              [scope.t, scope.e, robot, person],
            );
            await pool.query(
              `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
               SELECT tenant_id,environment_id,gen_random_uuid(),$3,role_id,NULL FROM platform.current_policy_memberships WHERE (tenant_id,environment_id,principal_id)=($1,$2,$4)`,
              [scope.t, scope.e, robot, person],
            );
            /** A colleague with every right but `none`, in these companies. */
            const account = async (
              role: string,
              companies: readonly string[],
              who?: string,
              none: readonly string[] = [],
            ) => {
              const seat = await seatStaffAccount(pool, at, role);
              await pool.query(
                `DELETE FROM platform.current_policy_permission_grants g USING platform.current_policy_roles r
                  WHERE r.role_id=g.role_id AND r.role_key=$1 AND g.permission_id=ANY($2)`,
                [role, none],
              );
              for (const company of companies)
                await pool.query(
                  'UPDATE platform.current_policy_memberships SET legal_entity_id=$2,principal_id=$3 WHERE principal_id=$1',
                  [seat, company, who ?? seat],
                );
              return who ?? seat;
            };
            const one = await account('company-move-shop', [SHOP]);
            const half = await account('company-move-half', [SHOP]);
            await account('company-move-half-rental', [RENTAL], half, [
              `${w.ns}permission.goods_receipt_line_read`,
            ]);
            // An automation's own principal: the ledger alone would let it.
            const automation = await account('company-move-automation', []);
            const pin = await w.runtime.entry.run(w.manager, async (view) => [
              view.release.releaseId,
              view.pointer.fence,
              view.entryPolicyVersion,
              w.ns + 'operation.inventory_transaction_post',
              w.ns + 'entity.inventory_transaction',
            ]);
            const pinned = '$1,$2,$3,$4,$5';
            const asked = JSON.stringify({
              from: SHOP,
              to: RENTAL,
              lines: [
                {
                  line: '1',
                  item,
                  unit: 'EA',
                  quantity: '1',
                  number: null,
                  from: w.location,
                  to: w.location,
                  fromLine: randomUUID(),
                  toLine: randomUUID(),
                },
              ],
            });
            const ids = Array.from({ length: 3 }, () => randomUUID());
            /** Each door of the login, as this account. */
            const doors = async (who: string) => {
              const said: Record<string, string> = {};
              for (const [name, sql, more] of [
                ['companies', `stock_company_move_companies(${pinned})`, []],
                ['recent', `stock_company_moves_recent(${pinned})`, []],
                [
                  'read',
                  `stock_company_move_read(${pinned},$6,NULL)`,
                  [moved.moveId],
                ],
                [
                  'document',
                  `stock_company_move_read(${pinned},NULL,$6)`,
                  [moved.fromDocument],
                ],
                [
                  'booked',
                  `stock_difference_read($1,$2,coalesce('${w.ns}query.inventory_transaction_get',$3::text||$4::text),'${SHOP}',$5,$6)`,
                  [moved.fromDocument],
                ],
                [
                  'review',
                  `stock_company_move_review(${pinned},$6::jsonb)`,
                  [asked],
                ],
                [
                  'hold',
                  `stock_company_move_hold(${pinned},$6::jsonb,$7)`,
                  [asked, ids[0]],
                ],
                [
                  'begin',
                  `stock_company_move_begin(${pinned},$6::jsonb,$7,$8,$9,'x',clock_timestamp())`,
                  [asked, ...ids],
                ],
              ] as const) {
                const db = await pool.connect();
                try {
                  await db.query('BEGIN');
                  await db.query('SET LOCAL ROLE north_star_runtime');
                  await db.query(
                    "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                    [scope.t, scope.e, who],
                  );
                  said[name] = await db
                    .query<{ a: unknown }>(`SELECT platform.${sql} AS a`, [
                      ...pin,
                      ...more,
                    ])
                    .then(
                      ({ rows }) => JSON.stringify(rows[0]!.a),
                      (error: unknown) => (error as Error).message,
                    );
                } finally {
                  await db.query('ROLLBACK');
                  db.release();
                }
              }
              return said;
            };
            const human = await doors(person);
            assert.match(human.companies!, new RegExp(SHOP, 'u'));
            assert.match(human.review!, /"digest"/u);
            assert.match(human.hold!, /"replayed": ?false/u);
            // The rights in one of the two companies are none; past the page
            // too, and the other company is not named.
            const alone = await doors(one);
            delete alone.booked;
            assert.deepEqual(alone, {
              companies: '[]',
              recent: '[]',
              read: 'null',
              document: '{"own":"from","undo":false}',
              review: 'companyMove.unavailable',
              hold: 'companyMove.unavailable',
              begin: 'companyMove.unavailable',
            });
            await m.open(false);
            const closed = await doors(person).finally(() => m.open());
            assert.deepEqual(
              [closed.companies, closed.review, closed.hold, closed.begin],
              [
                '[]',
                'companyMove.notOpen',
                'companyMove.notOpen',
                'companyMove.notOpen',
              ],
            );
            // Costs read in one company only: no amount, on the document either.
            const seen = await doors(half);
            assert.match(seen.review!, /"withheld": ?true/u);
            assert.doesNotMatch(seen.review!, /minor/u);
            assert.match(seen.booked!, /"withheld": ?true/u);
            assert.doesNotMatch(seen.booked!, /minor/u);
            assert.match(human.booked!, /"minor": ?"-2450"/u);
            const db = await pool.connect();
            try {
              await db.query('BEGIN');
              await db.query('SET LOCAL session_replication_role=replica');
              await db.query(
                `INSERT INTO platform.workflow_definitions(tenant_id,environment_id,release_id,workflow_id,event_type,body_digest,executable,
                   executable_digest,sdk_digest,engine_build,host_version,sdk_version,automation_principal_id,authored_by,grants)
                 VALUES ($1,$2,$3,'mover','northstar.app:event.moved',repeat('0',64),'x',encode(sha256('x'),'hex'),repeat('0',64),'b','h','s',$4,$5,
                   '{"queries":[],"operations":[]}')`,
                [scope.t, scope.e, pin[0], automation, person],
              );
              await db.query('COMMIT');
            } finally {
              db.release();
            }
            for (const nobody of [
              await doors(robot),
              await doors(automation),
            ]) {
              delete nobody.booked;
              assert.deepEqual(nobody, {
                companies: '[]',
                recent: '[]',
                read: 'null',
                document: 'null',
                review: 'companyMove.unavailable',
                hold: 'companyMove.unavailable',
                begin: 'companyMove.unavailable',
              });
            }
          },
        );

        await t.test('one of the pair’s accounts switched off', async () => {
          const { item } = await filters();
          const pair = m.pairs.get(SHOP + RENTAL)!;
          const off = (active: boolean) =>
            pool.query(
              'UPDATE platform.ledger_accounts SET active=$2 WHERE account_id=$1',
              [pair.from, active],
            );
          await off(false);
          await m.refused(
            m.goods(SHOP, RENTAL, [{ item, quantity: '1' }]),
            /are not set, or one of them is switched off/u,
          );
          await off(true);
        });

        await t.test(
          'another day in the other company: refused with both days',
          async () => {
            const { item } = await filters();
            // Far enough away that its day is another one at any hour.
            const hour = Number(
              new Intl.DateTimeFormat('en-GB', {
                hour: '2-digit',
                hourCycle: 'h23',
                timeZone: 'America/Edmonton',
              }).format(new Date()),
            );
            await m.company(
              ISLAND,
              'Island',
              true,
              hour >= 4 ? 'Pacific/Kiritimati' : 'Pacific/Pago_Pago',
            );
            await m.pair(SHOP, ISLAND);
            await m.refused(
              m.goods(SHOP, ISLAND, [{ item, quantity: '1' }]),
              /At this moment it is .* in DEFAULT and .* in ISLAND, and both have to book it on one day/u,
            );
          },
        );
      },
      true,
      'purchases',
    ),
);
