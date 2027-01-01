// postgres-suite: postgres-206 (estimate 130 s)
/**
 * PARTS-2, MOVES: goods between two own companies of which one follows the item
 * by number and the other only counts it. Each line has the number it leaves
 * under and the number it arrives under. The shop only counts glaze, the rental
 * company follows it by batch; both keep stock in their books. Every figure is
 * invented: 3 at 2.00 and 2 at 5.00 are 5 pieces for 16.00.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY as SHOP } from '../agent/agent-world.js';
import { withBillPrice } from '../helpers/bill-price-world.js';
import {
  HUT,
  RENTAL,
  shippedMoves,
  VAN,
} from '../helpers/company-move-world.js';
import { lotDatesOn } from '../helpers/lot-dates-on.js';
import { openStockDifferences } from '../helpers/count-books-world.js';
import { followedApart } from '../helpers/followed-apart.js';

test(
  'a line of a move has two numbers, each as its own company follows it',
  { timeout: 900_000 },
  async (t) =>
    withBillPrice('company-moves-two-numbers', async (w) => {
      const { pool } = w;
      const { m, scope, storage } = await shippedMoves(w);
      await m.company(RENTAL, 'Rental', true);
      await m.company(VAN, 'Van', false);
      await m.company(HUT, 'Hut', false);
      await m.pair(SHOP, RENTAL);
      await m.numbered('batch', [RENTAL, VAN, HUT]);
      const at = { tenantId: scope.t, environmentId: scope.e };
      const apart = await followedApart(pool, at, [RENTAL, VAN, HUT]);
      const glaze = await w.item('GLAZE');
      await w.lot(glaze, '3', '2');
      await w.lot(glaze, '2', '5');
      await apart.follows(RENTAL, glaze, 'batch');

      const movement = storage.entities.find((e) => e.factStorage)!;
      const cols = movement.factStorage!.fieldColumns;
      const tracked = movement.columns.find((c) =>
        c.canonicalFieldId.endsWith(
          ':field.inventory_movement_tracking_number',
        ),
      )!.physicalName;
      const table = `north_star_module."${movement.physicalTableName}"`;
      /** What a company has of an item: pieces under each number. */
      const under = async (company: string, item: string) =>
        Object.fromEntries(
          (
            await pool.query<{ n: string; q: number }>(
              `SELECT coalesce("${tracked}",'-') AS n,sum("${cols.quantityDelta}")::float8 AS q FROM ${table}
                  WHERE legal_entity_id=$1 AND "${cols.itemId}"=$2 GROUP BY 1 HAVING sum("${cols.quantityDelta}")<>0 ORDER BY 1`,
              [company, item],
            )
          ).rows.map(({ n, q }) => [n, q]),
        );
      const stored = async (id: string) =>
        (
          await pool.query<{ lines: Record<string, unknown>[] }>(
            'SELECT lines FROM platform.stock_company_moves WHERE move_id=$1',
            [id],
          )
        ).rows[0]!.lines;
      /** The sum over both companies never changes: 5 pieces, 16.00. */
      const whole = async (when: string) => {
        const [a, b] = [await m.book(SHOP, glaze), await m.book(RENTAL, glaze)];
        assert.deepEqual([a[0]! + b[0]!, a[1]! + b[1]!], [5, 1600], when);
        await m.agrees(SHOP, when);
        await m.agrees(RENTAL, when);
      };
      const wrongAt = async (
        subject: Parameters<typeof m.preview>[0],
        at: object,
        words: RegExp,
      ) => {
        await m.refused(subject, words);
        assert.deepEqual(
          ((await m.preview(subject)) as { at?: object }).at,
          at,
        );
      };
      await whole('at the start');

      let there = '';
      await t.test(
        'to the company that follows, under two batches',
        async () => {
          await wrongAt(
            m.goods(SHOP, RENTAL, [
              { item: glaze, quantity: '1', arrives: 'L-1' },
              { item: glaze, quantity: '1' },
            ]),
            { line: 1, side: 'to' },
            /RENTAL follows .* by lot or serial number\. Enter the number it arrives under there/u,
          );
          await wrongAt(
            m.goods(SHOP, RENTAL, [
              { item: glaze, quantity: '1', number: 'L-1', arrives: 'L-1' },
            ]),
            { line: 0, side: 'from' },
            /DEFAULT only counts .*\. Leave the number it leaves under empty/u,
          );
          const { shown, moved } = await m.move(
            m.goods(SHOP, RENTAL, [
              { item: glaze, quantity: '3', arrives: 'l-1' },
              { item: glaze, quantity: '2', arrives: 'L-2' },
            ]),
          );
          there = moved.moveId;
          const two = [
            [null, 'L-1'],
            [null, 'L-2'],
          ];
          for (const lines of [shown.lines, moved.lines, await stored(there)])
            assert.deepEqual(
              lines.map((l) => [l.number, l.arrives]),
              two,
            );
          assert.equal(shown.total, 'CAD 16.00');
          assert.deepEqual(await under(SHOP, glaze), {});
          assert.deepEqual(await under(RENTAL, glaze), { 'L-1': 3, 'L-2': 2 });
          await whole('after they went');
        },
      );

      let home = '';
      await t.test('and back to the one that only counts', async () => {
        await wrongAt(
          m.goods(RENTAL, SHOP, [{ item: glaze, quantity: '4' }]),
          { line: 0, side: 'from' },
          /RENTAL follows .* by lot or serial number\. Enter the number it leaves under/u,
        );
        await wrongAt(
          m.goods(RENTAL, SHOP, [
            { item: glaze, quantity: '1', number: 'L-1', arrives: 'M-1' },
          ]),
          { line: 0, side: 'to' },
          /DEFAULT only counts .*\. Leave the number it arrives under empty/u,
        );
        const four = (second: string) =>
          m.goods(RENTAL, SHOP, [
            { item: glaze, quantity: '3', number: 'L-1' },
            { item: glaze, quantity: '1', number: second },
          ]);
        const shown = m.said(await m.preview(four('L-2')));
        assert.ok(
          shown.told.some((one) =>
            /^DEFAULT only counts these goods, so there they stand without a number: .* L-1, .* L-2\.$/u.test(
              one,
            ),
          ),
          shown.told.join('\n'),
        );
        const moved = m.done(await m.confirm(four('L-2'), shown));
        home = moved.moveId;
        assert.deepEqual(
          moved.lines.map((l) => [l.number, l.arrives]),
          [
            ['L-1', null],
            ['L-2', null],
          ],
        );
        assert.deepEqual(await under(SHOP, glaze), { '-': 4 });
        assert.deepEqual(await under(RENTAL, glaze), { 'L-2': 1 });
        await whole('after four came back');
        // The answer was lost: the same press tells it, and moves nothing.
        const before = await m.everything();
        assert.equal(m.done(await m.confirm(four('L-2'), shown)).moveId, home);
        // Another number under the same key is not that press.
        await assert.rejects(
          m.confirm(four('L-1'), shown),
          /already bound to different/u,
        );
        assert.deepEqual(await m.everything(), before);
      });

      await t.test('who holds one company learns no number of it', async () => {
        await m.onlyIn(SHOP, async () => {
          const told = await w.runtime.entry.run(w.manager, async (view) => [
            await w.runtime.companyMoves.read(view, home),
            await w.runtime.companyMoves.form(
              view,
              { from: SHOP, to: RENTAL },
              [glaze],
            ),
            await w.runtime.companyMoves.preview(
              view,
              m.goods(SHOP, RENTAL, [{ item: glaze, quantity: '1' }]),
            ),
            await w.runtime.companyMoves.preview(view, { undoes: home }),
          ]);
          assert.equal((told[1] as { apart: boolean }).apart, false);
          assert.doesNotMatch(
            JSON.stringify(told),
            /L-1|L-2|RENTAL|follows|only counts/u,
          );
        });
      });

      await t.test(
        'another customer reads and takes back nothing',
        async () => {
          const db = await pool.connect();
          try {
            await db.query('BEGIN');
            await db.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
              [randomUUID(), scope.e],
            );
            const { rows } = await db.query<{ a: unknown }>(
              "SELECT platform.stock_company_move_read(NULL,0,'','','',$1,NULL) AS a",
              [home],
            );
            assert.equal(rows[0]!.a, null);
            await assert.rejects(
              db.query(
                "SELECT north_star_internal.stock_company_move_plan(NULL,'','',jsonb_build_object('undoes',$1::text,'lines','[]'::jsonb),now())",
                [home],
              ),
              /companyMove\.unavailable/u,
            );
          } finally {
            await db.query('ROLLBACK');
            db.release();
          }
        },
      );

      await t.test(
        'both taken back: each side its own number, to the cent',
        async () => {
          const { shown } = await m.move({ undoes: home });
          assert.deepEqual(
            shown.lines.map((l) => [l.number, l.arrives]),
            [
              [null, 'L-1'],
              [null, 'L-2'],
            ],
          );
          assert.deepEqual(await under(RENTAL, glaze), {
            'L-1': 3,
            'L-2': 2,
          });
          await whole('after the second was taken back');
          await m.move({ undoes: there });
          assert.deepEqual(await under(SHOP, glaze), { '-': 5 });
          assert.deepEqual(await under(RENTAL, glaze), {});
          assert.deepEqual(await m.book(SHOP, glaze), [5, 1600]);
          await whole('after both were taken back');
        },
      );

      await t.test(
        'a number in the stock that the row of the move does not say is half a move',
        async () => {
          const one = m.goods(SHOP, RENTAL, [
            { item: glaze, quantity: '1', arrives: 'M-5' },
          ]);
          // As if the row were written wrong: it says no number at all.
          await pool.query(
            `CREATE FUNCTION public.says_none() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
                 NEW.lines:=(SELECT jsonb_agg(l-'arrives') FROM jsonb_array_elements(NEW.lines) l); RETURN NEW; END $$;
               CREATE TRIGGER says_none BEFORE INSERT ON platform.stock_company_moves FOR EACH ROW EXECUTE FUNCTION public.says_none()`,
          );
          try {
            const shown = m.said(await m.preview(one));
            const before = await m.everything();
            const answer = await m.confirm(one, shown);
            assert.equal(answer.kind, 'refused', JSON.stringify(answer));
            assert.match(
              (answer as { sentence: string }).sentence,
              /Something changed/u,
            );
            assert.deepEqual(await m.everything(), before);
          } finally {
            await pool.query(
              'DROP TRIGGER says_none ON platform.stock_company_moves; DROP FUNCTION public.says_none()',
            );
          }
        },
      );

      await t.test('two people at one moment, both ways', async () => {
        await m.move(
          m.goods(SHOP, RENTAL, [
            { item: glaze, quantity: '2', arrives: 'L-2' },
          ]),
        );
        const out = m.goods(SHOP, RENTAL, [
          { item: glaze, quantity: '2', arrives: 'L-1' },
        ]);
        const back = m.goods(RENTAL, SHOP, [
          { item: glaze, quantity: '2', number: 'L-2' },
        ]);
        const seen = [
          m.said(await m.preview(out)),
          m.said(await m.preview(back)),
        ] as const;
        const answers = await Promise.all([
          m.confirm(out, seen[0]),
          m.confirm(back, seen[1]),
        ]);
        // Both, or one and the other reads that something changed.
        assert.ok(answers.some((a) => a.kind === 'moved'));
        for (const a of answers)
          if (a.kind !== 'moved')
            assert.match(
              (a as { sentence: string }).sentence,
              /Something changed/u,
            );
        await whole('after two at once');
        // Two want the last two of one batch: one gets them.
        const last = Object.entries(await under(RENTAL, glaze))[0]!;
        const all = m.goods(RENTAL, SHOP, [
          { item: glaze, quantity: String(last[1]), number: last[0] },
        ]);
        const [first, second] = [
          m.said(await m.preview(all)),
          m.said(await m.preview(all)),
        ];
        const both = await Promise.all([
          m.confirm(all, first),
          m.confirm(all, second),
        ]);
        assert.deepEqual(both.map((a) => a.kind).sort(), ['moved', 'refused']);
        assert.equal((await under(RENTAL, glaze))[last[0]], undefined);
        await whole('after two wanted the same');
      });

      await t.test(
        'both alike: one number, one key less, one row as ever',
        async () => {
          const resin = await m.numbered('batch', []);
          await m.adjust(VAN, resin, '4', 'R-1');
          await m.refused(
            m.goods(VAN, HUT, [
              { item: resin, quantity: '1', number: 'R-1', arrives: 'R-2' },
            ]),
            /keeps its number, because VAN and HUT follow it in the same way/u,
          );
          const { shown, moved } = await m.move(
            m.goods(VAN, HUT, [{ item: resin, quantity: '1', number: 'R-1' }]),
          );
          assert.deepEqual(
            [shown.lines[0]!.number, shown.lines[0]!.arrives],
            ['R-1', 'R-1'],
          );
          assert.deepEqual(
            Object.keys((await stored(moved.moveId))[0]!).sort(),
            [
              'from',
              'fromLine',
              'item',
              'line',
              'minor',
              'number',
              'quantity',
              'to',
              'toLine',
              'unit',
            ],
          );
          const back = await m.move({ undoes: moved.moveId });
          assert.ok(!('arrives' in (await stored(back.moved.moveId))[0]!));
          assert.deepEqual(await under(VAN, resin), { 'R-1': 4 });
        },
      );

      const who = await w.runtime.entry.run(
        w.manager,
        async (view) => view.principalId,
      );
      const dates = async (
        item: string,
        on: Record<string, Record<string, string>>,
      ) => {
        for (const [company, lots] of Object.entries(on)) {
          await lotDatesOn(pool, at, company, item, who);
          for (const [lot, until] of Object.entries(lots))
            await pool.query(
              `INSERT INTO platform.stock_lot_dates(tenant_id,environment_id,company_id,item_id,principal_id,lot,expires_on)
                 VALUES ($1,$2,$3,$4,$5,$6,$7)`,
              [scope.t, scope.e, company, item, who, lot, until],
            );
        }
      };
      const datesIn = async (company: string, item: string) =>
        (
          await pool.query<{ s: string }>(
            "SELECT lot||' '||to_char(expires_on,'YYYY-MM-DD') AS s FROM platform.stock_lot_dates WHERE company_id=$1 AND item_id=$2 ORDER BY 1",
            [company, item],
          )
        ).rows.map(({ s }) => s);

      await t.test('a batch past its day, to who only counts', async () => {
        await openStockDifferences(pool, true, 'lotExpiry');
        const paste = await w.item('PASTE');
        await apart.follows(VAN, paste, 'batch');
        await m.adjust(VAN, paste, '4', 'OLD');
        await m.adjust(VAN, paste, '4', 'NEW');
        await dates(paste, {
          [VAN]: { OLD: '2020-01-31', NEW: '2090-01-31' },
        });
        const { shown } = await m.move(
          m.goods(VAN, HUT, [
            { item: paste, quantity: '1', number: 'OLD' },
            { item: paste, quantity: '1', number: 'NEW' },
          ]),
        );
        assert.ok(
          shown.told.includes(
            'Past the last good day in VAN: PASTE OLD. In HUT nothing will say so.',
          ),
          shown.told.join('\n'),
        );
        assert.deepEqual(await datesIn(HUT, paste), []);
        assert.deepEqual(await under(HUT, paste), { '-': 2 });
      });

      await t.test(
        'pieces into a batch: the date goes by the number of each side',
        async () => {
          const kit = await w.item('KIT');
          await apart.follows(VAN, kit, 'number');
          await apart.follows(HUT, kit, 'batch');
          for (const one of ['K-1', 'K-2', 'K-3'])
            await m.adjust(VAN, kit, '1', one);
          await dates(kit, {
            [VAN]: {
              'K-1': '2031-05-31',
              'K-2': '2031-05-31',
              'K-3': '2032-05-31',
            },
            // The leaving number says nothing in the other company.
            [HUT]: { 'K-1': '2040-01-01', 'B-9': '2033-01-01' },
          });
          const pieces = (arrives: string, ...numbers: string[]) =>
            m.goods(
              VAN,
              HUT,
              numbers.map((number) => ({
                item: kit,
                quantity: '1',
                number,
                arrives,
              })),
            );
          await m.refused(
            pieces('B-1', 'K-1', 'K-3'),
            /would become one number in HUT with goods that have another expiry date/u,
          );
          await m.refused(
            pieces('B-9', 'K-1'),
            /K-1 \(B-9 in HUT\) has one expiry date in VAN and another in HUT/u,
          );
          await m.move(pieces('B-1', 'K-1', 'K-2'));
          assert.deepEqual(await under(HUT, kit), { 'B-1': 2 });
          assert.deepEqual(await datesIn(HUT, kit), [
            'B-1 2031-05-31',
            'B-9 2033-01-01',
            'K-1 2040-01-01',
          ]);
        },
      );

      await t.test(
        'one of them begins between the look and the yes: nothing moves',
        async () => {
          const dye = await w.item('DYE');
          await m.adjust(VAN, dye, '5');
          const two = m.goods(VAN, HUT, [{ item: dye, quantity: '2' }]);
          const shown = m.said(await m.preview(two));
          await apart.follows(HUT, dye, 'batch');
          const before = await m.everything();
          const said = async () => {
            const answer = await m.confirm(two, shown);
            assert.equal(answer.kind, 'refused', JSON.stringify(answer));
            return (answer as { sentence: string }).sentence;
          };
          assert.match(await said(), /HUT follows DYE.* Enter the number/u);
          // Began while the press was under way: the posting itself refuses.
          assert.match(await apart.unasked(said), /followed by lot or serial/u);
          assert.deepEqual(await m.everything(), before);
          assert.deepEqual(await under(VAN, dye), { '-': 5 });
        },
      );

      await t.test(
        'the other company began since: send it back as a new move',
        async () => {
          const wax = await w.item('WAX');
          await apart.follows(VAN, wax, 'batch');
          await m.adjust(VAN, wax, '5', 'W-1');
          const { moved } = await m.move(
            m.goods(VAN, HUT, [{ item: wax, quantity: '3', number: 'W-1' }]),
          );
          assert.equal(
            (await m.preview({ undoes: moved.moveId })).kind,
            'preview',
            'the immediate return lost the number it arrived under',
          );
          // What lies there is restated on the day it begins.
          await m.adjust(HUT, wax, '-3');
          await apart.follows(HUT, wax, 'batch');
          await m.adjust(HUT, wax, '3', 'H-1');
          const words =
            /HUT has begun to follow WAX.* by lot or serial number, or has stopped, since these goods were moved, so the move cannot be taken back\. Send it back as a new move\./u;
          await m.refused({ undoes: moved.moveId }, words);
          // The posting says the same, had nobody asked before it.
          await apart.unasked(() => m.refused({ undoes: moved.moveId }, words));
          assert.deepEqual(await under(HUT, wax), { 'H-1': 3 });
          // Alike now: it keeps its number.
          const { moved: again } = await m.move(
            m.goods(HUT, VAN, [{ item: wax, quantity: '3', number: 'H-1' }]),
          );
          assert.deepEqual(await under(VAN, wax), { 'H-1': 3, 'W-1': 2 });
          assert.deepEqual(await under(HUT, wax), {});
          // It ends there: nothing with a number goes back to it either.
          await apart.ends(HUT, wax, 'batch');
          await m.refused({ undoes: again.moveId }, words);
          await m.move(
            m.goods(VAN, HUT, [{ item: wax, quantity: '3', number: 'H-1' }]),
          );
          assert.deepEqual(await under(HUT, wax), { '-': 3 });
        },
      );
      await t.test(
        'a tracking restart invalidates the old move even with the same number',
        async () => {
          for (const next of ['number', 'batch'] as const) {
            const item = await w.item(next === 'number' ? 'PITCH' : 'TAR');
            await apart.follows(VAN, item, 'batch');
            await m.adjust(VAN, item, '1', 'L');
            const { moved } = await m.move(
              m.goods(VAN, HUT, [{ item, quantity: '1', number: 'L' }]),
            );
            const back = { undoes: moved.moveId };
            const prior = await m.preview(back);
            assert.equal(
              prior.kind,
              'preview',
              'the original take-back was unavailable',
            );
            await apart.ends(VAN, item, 'batch');
            await apart.follows(VAN, item, next);
            const words =
              /VAN has begun to follow .*Send it back as a new move\./u;
            await m.refused(back, words);
            // The earlier confirmation reaches the locked plan even if the
            // application missed the change. A lot must never become a serial.
            const late = await apart.unasked(() =>
              m.confirm(back, m.said(prior)),
            );
            assert.ok(
              late.kind === 'refused' && words.test(late.sentence),
              'the database missed a tracking restart on the other side',
            );
            assert.deepEqual(await under(HUT, item), { '-': 1 });
            assert.deepEqual(await under(VAN, item), {});
          }
        },
      );
    }),
);
