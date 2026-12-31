// postgres-suite: postgres-802 (estimate 110 s)
/**
 * INTERCO-STOCK-1: what stops a move between two companies stops it whole, in
 * words, and before the yes. Nothing is written in either company.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY as SHOP } from '../agent/agent-world.js';
import {
  companyMoves,
  FABRICATION,
  HUT,
  RENTAL,
} from '../helpers/company-move-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { partReturns } from '../helpers/part-return-world.js';
import { withoutHomeCurrency } from '../helpers/other-currency.js';

test(
  'a move between two companies is refused whole and in words',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      'part',
      async (w) => {
        const { pool, scope } = w;
        const p = await partReturns(w, true);
        const m = await companyMoves(w, p);
        await m.company(RENTAL, 'Rental', true);
        await m.company(FABRICATION, 'Fabrication', true);
        await m.company(HUT, 'Hut', false);
        await m.pair(SHOP, RENTAL);
        const part = await p.newItem();
        await p.receive(part, [['4', '5']]);
        const one = m.goods(SHOP, RENTAL, [{ item: part, quantity: '1' }]);

        await t.test('closed until it is opened by name', async () => {
          await m.open(false);
          await m.refused(
            one,
            /Goods cannot be moved between these companies/u,
          );
          assert.deepEqual(
            await w.runtime.entry.run(w.manager, (view) =>
              w.runtime.companyMoves.companies(view),
            ),
            [],
          );
          await m.open();
        });

        await t.test('no accounts for the pair', () =>
          m.refused(
            m.goods(SHOP, FABRICATION, [{ item: part, quantity: '1' }]),
            /accounts for what DEFAULT and FABRICATION owe each other are not set/u,
          ),
        );

        await t.test(
          'only one of the two keeps stock in its books',
          async () => {
            await m.refused(
              m.goods(SHOP, HUT, [{ item: part, quantity: '1' }]),
              /DEFAULT keeps its stock in the books and HUT does not/u,
            );
            await m.refused(
              m.goods(HUT, SHOP, [{ item: part, quantity: '1' }]),
              /DEFAULT keeps its stock in the books and HUT does not/u,
            );
          },
        );

        await t.test('more than there is', () =>
          m.refused(
            m.goods(SHOP, RENTAL, [{ item: part, quantity: '5' }]),
            /there are fewer of them than you want to move/u,
          ),
        );

        await t.test('held goods never leave', async () => {
          const letGo = await m.hold(part, '4');
          await m.refused(one, /is held for/u);
          await letGo();
          m.said(await m.preview(one));
        });

        await t.test('a closed month in either company', async () => {
          for (const [company, name] of [
            [SHOP, 'DEFAULT'],
            [RENTAL, 'RENTAL'],
          ] as const) {
            const shown = m.said(await m.preview(one));
            const reopen = await close(company);
            await m.refused(
              one,
              new RegExp(`books of ${name} are closed`, 'u'),
            );
            // And past the page: the yes to what was read before.
            const before = await m.everything();
            const late = await m.confirm(one, shown);
            assert.equal(late.kind, 'refused');
            assert.deepEqual(await m.everything(), before);
            await reopen();
          }
        });

        await t.test(
          'who holds one company is offered nothing and learns nothing',
          async () => {
            const { moved } = await m.move(one);
            const strange = m.goods(SHOP, randomUUID(), [
              { item: part, quantity: '1' },
            ]);
            const told = async () => {
              const answers = [
                await m.preview(one),
                await m.preview(strange),
                await m.preview({ undoes: moved.moveId }),
                await m.preview({ undoes: randomUUID() }),
              ];
              return answers.map((a) =>
                a.kind === 'refused' ? a.sentence : a,
              );
            };
            await m.onlyIn(SHOP, async () => {
              const said = await told();
              assert.equal(new Set(said).size, 1, JSON.stringify(said));
              assert.doesNotMatch(JSON.stringify(said), /RENTAL/u);
              await w.runtime.entry.run(w.manager, async (view) => {
                const moves = w.runtime.companyMoves;
                assert.deepEqual(await moves.companies(view), []);
                assert.deepEqual(await moves.recent(view), []);
                assert.equal(
                  (await moves.read(view, moved.moveId)).kind,
                  'refused',
                );
                assert.deepEqual(
                  await moves.ofDocument(
                    view,
                    moved.documentEntity,
                    moved.fromDocument,
                  ),
                  {
                    side: 'from',
                    undo: false,
                    sentence: 'These goods left in a move between companies.',
                  },
                );
                // The other company's document is not even that.
                assert.equal(
                  await moves.ofDocument(
                    view,
                    moved.documentEntity,
                    moved.toDocument,
                  ),
                  null,
                );
              });
            });
            const both = await w.runtime.entry.run(w.manager, (view) =>
              w.runtime.companyMoves.ofDocument(
                view,
                moved.documentEntity,
                moved.fromDocument,
              ),
            );
            assert.deepEqual(both, {
              moveId: moved.moveId,
              other: 'RENTAL',
              side: 'from',
              undo: false,
              sentence: 'These goods left in a move to RENTAL.',
            });
            await m.move({ undoes: moved.moveId });
          },
        );

        await t.test('each right is asked in both companies', async () => {
          for (const permission of [
            'northstar.ledger:permission.intercompany_post',
            `${w.ns}permission.inventory_transaction_post`,
          ]) {
            const { rows } = await pool.query<{ permission_id: string }>(
              `UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
                WHERE permission_id=$1 AND revoked_at IS NULL RETURNING permission_id`,
              [permission],
            );
            assert.ok(rows.length, `nobody held ${permission}`);
            await m.refused(one, /Goods cannot be moved between these/u);
            await pool.query(
              'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1',
              [permission],
            );
          }
        });

        await t.test('half a move is no move, whoever writes it', async () => {
          await assert.rejects(
            p.scoped((db) =>
              db.query(
                `INSERT INTO platform.stock_company_moves(tenant_id,environment_id,move_id,request_digest,principal_id,from_company_id,to_company_id,
                   from_transaction_id,to_transaction_id,lines,in_books,currency_code,amount_minor,effective_at)
                 SELECT tenant_id,environment_id,gen_random_uuid(),request_digest,principal_id,from_company_id,to_company_id,gen_random_uuid(),gen_random_uuid(),
                   lines,in_books,currency_code,amount_minor,effective_at FROM platform.stock_company_moves LIMIT 1`,
              ),
            ),
            /companyMove\.half/u,
          );
        });

        await t.test('another currency in the other company', async () => {
          const foreign = await p.newItem();
          await p.receive(foreign, [['2', '5']]);
          // CURRENCY-1: goods that are paid in dollars do not come into books in
          // CAD; books that held dollars before there was a home currency do.
          const dollars = () =>
            m.receiveIn(RENTAL, foreign, [
              { quantity: '1', unitCost: '7', currency: 'USD' },
            ]);
          await assert.rejects(
            dollars(),
            /This cannot be booked in USD: these books are kept in CAD/u,
          );
          await withoutHomeCurrency(w.pool, RENTAL);
          await dollars();
          await m.refused(
            m.goods(SHOP, RENTAL, [{ item: foreign, quantity: '1' }]),
            /in another currency than DEFAULT\. Nothing is converted/u,
          );
        });

        await t.test('sales tax set up in either company', async () => {
          await taxed(RENTAL);
          await m.refused(one, /RENTAL has sales tax set up/u);
          await taxed(SHOP);
          await m.refused(one, /DEFAULT and RENTAL have sales tax set up/u);
        });

        async function close(company: string) {
          const day = (
            await pool.query<{ d: string }>(
              "SELECT to_char((now() AT TIME ZONE 'America/Edmonton')::date,'YYYY-MM-DD') AS d",
            )
          ).rows[0]!.d;
          await setClosedThrough(company, day);
          return () => setClosedThrough(company, null);
        }
        async function setClosedThrough(company: string, day: string | null) {
          await setClosedThroughAsOwner(
            pool,
            'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
            [company, day],
          );
        }
        async function taxed(company: string) {
          const receipt = randomUUID();
          await pool.query(
            `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
             VALUES ($1,$2,$3,$4,'putRegistration',repeat('c',64),'{}')`,
            [scope.t, scope.e, receipt, randomUUID()],
          );
          await pool.query(
            `INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
               registration_number,effective_from,receipt_id) VALUES ($1,$2,gen_random_uuid(),$3,'ca','RT-0001','2026-01-01',$4)`,
            [scope.t, scope.e, company, receipt],
          );
        }
      },
      true,
      'purchases',
    ),
);
