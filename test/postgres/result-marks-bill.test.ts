// postgres-suite: postgres-281 (estimate 105 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { REVERSE, RUN } from '../helpers/job-months-world.js';
import {
  BILL_DEPARTMENT,
  BILL_SHOP,
  CREDIT_SHOP,
  LINE_SHOP,
  withResultMarks,
} from '../helpers/result-marks-world.js';

// SHOP-RESULT-1A: which shop (or department, or place) the cost of a bill
// belongs to. The amounts are those of the design, H4 to H7.
test(
  'a bill keeps the shop it names on its cost lines, and nowhere else',
  { timeout: 1_200_000 },
  async (t) => {
    await withResultMarks('result-marks-bill', 'bill', async (w) => {
      const DAY = '2025-01-10';
      const pay = async (
        owner: string,
        amount: string,
        shop?: string,
        line?: string,
      ) =>
        w.document(
          'fee_note',
          owner,
          DAY,
          [{ amount, ...(line && { links: { [LINE_SHOP]: line } }) }],
          undefined,
          undefined,
          shop ? { [BILL_SHOP]: shop } : {},
        );

      await t.test(
        'a machine of 5,000.00 and oil of 80.00 for North: 80.00 on North, the machine without a mark',
        async () => {
          const owner = await w.company();
          const North = await w.shop(owner, 'North');
          const bill = await w.document(
            'fee_note',
            owner,
            DAY,
            [{ amount: '5000', role: 'fixed_asset' }, { amount: '80' }],
            undefined,
            undefined,
            { [BILL_SHOP]: North },
          );
          const review = await bill.review();
          assert.deepEqual(
            [review.columns.at(-1), ...review.rows.map((row) => row.at(-1))],
            ['Shop', 'North', '', ''],
            'the review does not say which shop the cost is for',
          );
          await bill.issue('5080');
          assert.deepEqual(
            await w.byShop(owner, { North }),
            { North: 8_000 },
            'the oil is not on North',
          );
          await bill.void();
          assert.deepEqual(
            await w.byShop(owner, { North }),
            {},
            'the void left something on North',
          );
        },
      );

      await t.test(
        'the line decides before its bill, and a line without either is not marked',
        async () => {
          const owner = await w.company();
          const North = await w.shop(owner, 'North');
          const South = await w.shop(owner, 'South');
          const mixed = await w.document(
            'fee_note',
            owner,
            DAY,
            [
              { amount: '200' },
              { amount: '100', links: { [LINE_SHOP]: South } },
            ],
            undefined,
            undefined,
            { [BILL_SHOP]: North },
          );
          await mixed.issue('300');
          await (await pay(owner, '12')).issue('12');
          assert.deepEqual(
            await w.byShop(owner, { North, South }),
            { North: 20_000, South: 10_000, '-': 1_200 },
            'a line of a bill is on the wrong shop',
          );
          await mixed.void();
          assert.deepEqual(await w.byShop(owner, { North, South }), {
            '-': 1_200,
          });
        },
      );

      await t.test(
        'a department all companies share stands beside the shop',
        async () => {
          const owner = await w.company();
          const North = await w.shop(owner, 'North');
          const service = await w.department('Service');
          const bill = await w.document(
            'fee_note',
            owner,
            DAY,
            [{ amount: '25' }, { amount: '500', role: 'fixed_asset' }],
            undefined,
            undefined,
            { [BILL_SHOP]: North, [BILL_DEPARTMENT]: service },
          );
          const review = await bill.review();
          assert.deepEqual(review.columns.slice(-2), ['Department', 'Shop']);
          assert.deepEqual(
            review.rows.map((row) => row.slice(-2)),
            [
              ['Service', 'North'],
              ['', ''],
              ['', ''],
            ],
            'the review does not show both kinds',
          );
          await w.withoutShopRead(() => bill.issue('525'));
          assert.deepEqual(await w.byShop(owner, { North }), { North: 2_500 });
          const { rows } = await w.pool.query<{ kinds: string }>(
            `SELECT string_agg(m->>'dimensionId',' ' ORDER BY n) AS kinds FROM platform.ledger_dimension_sets s
               CROSS JOIN LATERAL jsonb_array_elements(s.members) WITH ORDINALITY x(m,n) WHERE s.company_id=$1 GROUP BY s.set_id`,
            [owner],
          );
          assert.deepEqual(rows, [{ kinds: 'department shop' }]);
        },
      );

      await t.test('a job and a shop stand on one line together', async () => {
        const owner = await w.company();
        const North = await w.shop(owner, 'North');
        const J = await w.job(owner, 'Repair 17');
        const bill = await w.document(
          'fee_note',
          owner,
          DAY,
          [{ amount: '70', job: J }, { amount: '30' }],
          undefined,
          undefined,
          { [BILL_SHOP]: North },
        );
        await bill.issue('100');
        assert.deepEqual(
          await w.byShop(owner, { North }),
          { North: 10_000 },
          'the shop lost its cost beside a job',
        );
        assert.deepEqual(
          await w.books(owner, { J }),
          { '2000 -': -10_000, '6000 -': 3_000, '6000 J': 7_000 },
          'the job lost its cost beside a shop',
        );
      });

      await t.test(
        'a shop on a machine line itself is refused in words, nothing booked',
        async () => {
          const owner = await w.company();
          const North = await w.shop(owner, 'North');
          const bill = await w.document('fee_note', owner, DAY, [
            {
              amount: '5000',
              role: 'fixed_asset',
              links: { [LINE_SHOP]: North },
            },
          ]);
          assert.match(
            await w.said(bill.issue('5000')),
            /its amount is neither income nor cost/u,
            'a mark on a balance line was not refused in words',
          );
          assert.deepEqual(await w.byShop(owner, { North }), {});
        },
      );

      await t.test(
        '1,200.00 for North over 12 months: 100.00 a month on North, and back',
        async () => {
          const owner = await w.company();
          const North = await w.shop(owner, 'North');
          const bill = await w.document(
            'fee_note',
            owner,
            '2025-01-01',
            [{ amount: '1200', from: '2025-01-01', months: 12 }],
            undefined,
            undefined,
            { [BILL_SHOP]: North },
          );
          assert.match(
            (await bill.review()).summary,
            /The months of CAD 1200\.00 are booked for North\./u,
            'the review does not say that the months are booked for North',
          );
          await bill.issue('1200');
          assert.deepEqual(
            await w.byShop(owner, { North }),
            {},
            'the whole amount was booked as a cost at once',
          );
          const month = await w.press(RUN, owner);
          assert.deepEqual(
            month.rows.map((row) =>
              row[0]!.replace(/ northstar\S*?(?=,|$)/u, ''),
            ),
            ['6000, for North', '1400'],
            'the month a person confirms does not name its shop',
          );
          assert.deepEqual(
            await w.byShop(owner, { North }),
            { North: 10_000 },
            'the month is not booked on its shop',
          );
          // The months are copied: neither an archive nor who presses matters.
          await w.setShopArchived(North, true);
          await w.withoutShopRead(() => w.press(RUN, owner));
          assert.deepEqual(
            await w.byShop(owner, { North }),
            { North: 20_000 },
            'a month of an archived shop is not on it',
          );
          await w.press(REVERSE, owner);
          assert.deepEqual(
            await w.byShop(owner, { North }),
            { North: 10_000 },
            'the undo of a month left the shop behind',
          );
          await w.runAll(owner, 11);
          assert.deepEqual(
            await w.byShop(owner, { North }),
            { North: 120_000 },
            'North does not hold the whole amount after a year',
          );
        },
      );

      await t.test(
        'who may see the list of shops and who may not post the same bill to North',
        async () => {
          const owner = await w.company();
          const North = await w.shop(owner, 'North');
          const [ann, ben] = [
            await pay(owner, '300', North),
            await pay(owner, '300', North),
          ];
          const shown = async (bill: typeof ann) =>
            (await bill.review()).rows.map((row) => row.at(-1));
          assert.deepEqual(
            await shown(ann),
            ['North', ''],
            'the review does not name the shop',
          );
          await ann.issue('300');
          assert.deepEqual(await w.byShop(owner, { North }), { North: 30_000 });
          await w.withoutShopRead(async () => {
            assert.deepEqual(
              await shown(ben),
              ['a shop you may not see', ''],
              'the review names a shop this person may not read',
            );
            await ben.issue('300');
          });
          assert.deepEqual(
            await w.byShop(owner, { North }),
            { North: 60_000 },
            'the books depend on who presses',
          );
        },
      );

      await t.test(
        'a shop of another company is as unknown to this one as none at all',
        async () => {
          const [owner, other] = [await w.company(), await w.company()];
          const North = await w.shop(owner, 'North');
          const foreign = await w.shop(other, 'Elsewhere');
          const known = async (record: string) =>
            (
              await w.trusted<{ known: boolean }>([
                [
                  `SELECT north_star_internal.ledger_mark_known(p.release_id,$3,jsonb_build_object(
                     'dimensionId','shop','entityId','northstar.app:entity.custom_shop','recordId',$4::text)) AS known
                     FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=($1,$2)`,
                  [...w.scope, owner, record],
                ],
              ])
            )[0]!.known;
          assert.deepEqual(
            [await known(North), await known(foreign), await known(owner)],
            [true, false, false],
            'a shop of another company can be booked on this one',
          );
          await assert.rejects(pay(owner, '10', foreign));
        },
      );

      await t.test('an archived shop still takes its bill', async () => {
        const owner = await w.company();
        const North = await w.shop(owner, 'North');
        const bill = await pay(owner, '40', North);
        await w.setShopArchived(North, true);
        assert.equal(
          await w.said(bill.issue('40')),
          'admitted',
          'a bill that names an archived shop was refused',
        );
        assert.deepEqual(
          await w.byShop(owner, { North }),
          { North: 4_000 },
          'the cost of an archived shop is not on it',
        );
        await bill.void();
        assert.deepEqual(await w.byShop(owner, { North }), {});
      });

      await t.test(
        'while somebody saves the address of North, two bills of 50.00 go through',
        async () => {
          const owner = await w.company();
          const North = await w.shop(owner, 'North');
          const bills = [
            await pay(owner, '50', North),
            await pay(owner, '50', undefined, North),
          ];
          const editor = await w.pool.connect();
          try {
            await editor.query('BEGIN');
            // As the save of a field that a rule or an address runs on.
            const held = await editor.query(
              `SELECT FROM ${w.table} WHERE record_id=$1 FOR UPDATE`,
              [North],
            );
            assert.equal(held.rowCount, 1);
            for (const bill of bills)
              assert.equal(
                await w.said(bill.issue('50')),
                'admitted',
                'an open edit of the shop stopped a bill',
              );
          } finally {
            await editor.query('ROLLBACK');
            editor.release();
          }
          assert.deepEqual(
            await w.byShop(owner, { North }),
            { North: 10_000 },
            'two bills are not on their shop',
          );
        },
      );

      await t.test(
        'a supplier credit takes its own shop, and its void gives it back',
        async () => {
          const owner = await w.company();
          const North = await w.shop(owner, 'North');
          await (await pay(owner, '500', North)).issue('500');
          const credit = await w.document(
            'credit_note',
            owner,
            DAY,
            [{ amount: '200', role: 'expense' }],
            undefined,
            undefined,
            { [CREDIT_SHOP]: North },
          );
          await credit.issue('200');
          assert.deepEqual(
            await w.byShop(owner, { North }),
            { North: 30_000 },
            'the credit was not taken off its shop',
          );
          await credit.void();
          assert.deepEqual(
            await w.byShop(owner, { North }),
            { North: 50_000 },
            'the void of the credit went to another shop',
          );
        },
      );
    });
  },
);
