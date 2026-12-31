// postgres-suite: postgres-867 (estimate 200 s)
/**
 * BATCH-290: the pieces about lines, totals, copies and counts in ONE company of
 * its own types, with its stock in the books. Worked out by hand, all invented:
 *
 * | step                                             | frames    | wheels    | stock  |
 * | opening stock: 4 at 20.00, 10 at 5.00            |  4 /  80  | 10 /  50  | 130.00 |
 * | the first goods bought: 6 at 20.00, 20 at 5.00   | 10 / 200  | 30 / 150  | 350.00 |
 * | a cart sold: 1 frame, 2 wheels                   |  9 / 180  | 28 / 140  | 320.00 |
 * | the order copied, and its cart sold too          |  8 / 160  | 26 / 130  | 290.00 |
 * | one wheel used while a count waits               |           | 25 / 125  | 285.00 |
 * | the count without that line: one frame is gone   |  7 / 140  |           | 265.00 |
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import { recordCopyOffers } from '../../packages/customization/src/change-kinds/declare-record-copy.js';
import type { StepAnswer } from '../../packages/postgres-provider/src/step-engines.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  countBooks,
  openStockDifferences,
} from '../helpers/count-books-world.js';
import { countOrder } from '../helpers/count-order-world.js';
import { placedButton } from '../helpers/engine-press.js';
import { JOB, PART } from '../helpers/proof2-make-build.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import { refused, workshop } from '../helpers/proof2-make-world.js';
import { entity, field, N, relation } from '../helpers/proof-names.js';
import { PRICE, QUIB, SETS_STEPS } from '../helpers/sets-books-design.js';
import { set, type Step } from '../helpers/three-in-one-setup.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const TOO_MUCH = 'The customer does not want so many carts.';
const STEPS: readonly Step[] = [
  ...SETS_STEPS,
  {
    name: 'How many carts the customer wants, and how many stand on the job',
    draft: () =>
      set([
        {
          kind: 'addField',
          entity: entity(JOB),
          field: { label: 'Most carts', type: 'decimal', scale: 2 },
        },
        {
          kind: 'addDerivedValue',
          schemaVersion: 'v6',
          entity: entity(JOB),
          value: {
            kind: 'total',
            label: 'Carts in all',
            relationId: relation(`${PRICE}_parent`),
            operator: 'sum',
            aggregandFieldId: field(`${PRICE}_sets`),
          },
        },
      ]),
  },
  {
    name: 'Never more than that',
    draft: () => ({
      kind: 'declareTakenLimit',
      entity: entity(JOB),
      total: field(`${JOB}_carts_in_all`),
      atMost: field(`${JOB}_most_carts`),
      message: TOO_MUCH,
    }),
  },
  {
    name: 'A job can be made again from one that is there',
    draft: (authored) => ({
      kind: 'declareRecordCopy',
      entity: entity(JOB),
      name: 'Again',
      along: recordCopyOffers(authored as never)
        .find((one) => one.entityId === entity(JOB) && !one.now)!
        .parts.map(({ value }) => value),
      starts: 'asTheyWere',
    }),
  },
];

test('BATCH-290: a set, a copy, a limit, a count and opening stock in one company', (t) =>
  withMakeWorld(
    'batch-290-one-company',
    STEPS,
    async (company) => {
      const w = await workshop(company);
      await w.enableAll();
      const { pool, app } = company;
      await openStockDifferences(pool, true, 'openingStock');
      const c = await countBooks(
        {
          world: w.world,
          runtime: app.runtime,
          manager: MANAGER,
          ns: N,
          location: w.main,
          pool,
        } as unknown as Parameters<typeof countBooks>[0],
        {} as Parameters<typeof countBooks>[1],
      );
      const {
        rows: [release],
      } = await pool.query<{ plan: StorageTargetPayloadV1 }>(
        `SELECT north_star_internal.booking_projection(tenant_id, environment_id, release_id, 'storageTargetPayload') AS plan
           FROM platform.active_release_pointers LIMIT 1`,
      );
      const o = countOrder(pool, release!.plan, c, w.main);
      await pool.query(
        `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
         VALUES ($1,$2,$3,gen_random_uuid(),'5290','northstar.ledger:role.stock_differences',true,'Stock differences')`,
        w.scope,
      );
      const frame = await w.item('FRAME');
      const wheel = await w.item('WHEEL');
      const shelves = async () => [await w.shelf(frame), await w.shelf(wheel)];
      /** The stock check is quiet: goods and books say these cents. */
      const agree = async (cents: number) => {
        const db = await pool.connect();
        try {
          await db.query('BEGIN');
          await db.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
            w.scope.slice(0, 2),
          );
          const { rows } = await db.query<Record<string, string>>(
            'SELECT * FROM north_star_internal.stock_books_reconcile($1)',
            [COMPANY],
          );
          assert.deepEqual(
            rows.map((r) => [r.fact_minor, r.asset_minor, r.difference]),
            [[String(cents), String(cents), '0']],
          );
        } finally {
          await db.query('ROLLBACK');
          db.release();
        }
        const ledger = await w.ledger();
        assert.equal(ledger['1200'], cents);
        assert.equal(
          Object.values(ledger).reduce((all, one) => all + one, 0),
          0,
        );
      };

      await t.test('opening stock, before anything was bought', async () => {
        const count = await c.counting([
          { item: frame, physical: '4' },
          { item: wheel, physical: '10' },
        ]);
        const step = await c.review(count);
        const [four, ten] = count.lines;
        await c.post(step, { [four!]: 'CAD 20', [ten!]: 'CAD 5' });
        assert.deepEqual(await shelves(), ['4 / 80.00', '10 / 50.00']);
        await agree(13000);
      });

      const quib = await w.create(QUIB, { name: 'Cart' });
      for (const [n, item, qty] of [
        ['1', frame, '1'],
        ['2', wheel, '2'],
      ] as const)
        await w.create(
          `${QUIB}_lines`,
          { line_number: n, qty },
          { parent: quib, item },
        );
      const needed = async (job: string) =>
        (
          await w.world.list(`${N}query.${PART}_list`, {
            parentScope: {
              recordId: job,
              relationId: relation(`${PART}_parent`),
            },
          })
        )
          .map(({ values }) => Number(values[field(`${PART}_needed`)]))
          .sort((a, b) => a - b);
      const price = (job: string, n: string, agreed: string) =>
        w.create(
          PRICE,
          { line_number: n, section: 'Carts', agreed, each_time: '1' },
          { parent: job, quib },
        );
      let first = '';

      await t.test('goods are bought, and a cart is sold', async () => {
        await (
          await w.buy([
            [frame, '6', '20'],
            [wheel, '20', '5'],
          ])
        ).receive();
        await agree(35000);
        first = (
          await w.job('C-1', [], { times: '1', most_carts: '1.5' }, {}, false)
        ).id;
        await price(first, '1', '500');
        assert.deepEqual(await needed(first), [1, 2]);
      });

      let again = '';
      await t.test(
        'the order is copied: its cart has its parts once',
        async () => {
          const at = {
            surfaceId: `${N}surface.${JOB}_detail`,
            actionId: placedButton('copyRecord', JOB, 'detail'),
            company: COMPANY,
            recordId: first,
            rowId: null,
          };
          const requestKey = randomUUID();
          const [seen, done] = await app.runtime.entry.run(
            MANAGER,
            async (view): Promise<(StepAnswer | null)[]> => {
              const { stepButtons } = app.runtime;
              const typed = { answers: {}, search: {} };
              const read = await stepButtons.read(
                view,
                at,
                typed,
                false,
                undefined,
                requestKey,
              );
              assert.ok(read?.kind === 'review', JSON.stringify(read));
              return [
                read,
                await stepButtons.confirm(
                  view,
                  at,
                  {},
                  {
                    digest: read.digest,
                    proof: read.proof ?? null,
                    requestKey,
                    carry: null,
                  },
                ),
              ];
            },
          );
          assert.match(
            JSON.stringify(seen),
            /2 of Parts are parts of another line: they are written anew with that line, as its list is today/u,
          );
          assert.ok(done?.kind === 'done', JSON.stringify(done));
          again = done.made![0]!.recordId;
          assert.notEqual(again, first);
          assert.deepEqual(await needed(again), [1, 2]);
          assert.deepEqual(await needed(first), [1, 2]);
        },
      );

      await t.test('the total stops a price too many', async () => {
        assert.match(
          await refused(price(again, '2', '500')),
          /The customer does not want so many carts\..*0\.5 is left: “Most carts” is 1\.5 and “Carts in all” is 1 already/u,
        );
        assert.deepEqual(await needed(again), [1, 2]);
      });

      await t.test('both carts leave, 30.00 each', async () => {
        for (const job of [first, again]) {
          await company.move(JOB, job, 'open');
          await w.take(job);
          assert.match(await refused(w.take(job)), /left to take/u);
        }
        assert.deepEqual(await shelves(), ['8 / 160.00', '26 / 130.00']);
        await agree(29000);
      });

      await t.test(
        'a count with a line whose goods moved: that line is taken out',
        async () => {
          const monday = await c.reviewed(
            [
              { item: frame, physical: '7' },
              { item: wheel, physical: '25' },
            ],
            { type: 'cycle' },
          );
          const { id } = await w.job('C-2', [[wheel, '1']]);
          await w.take(id);
          const told = await o.outcome(monday);
          assert.match(told.words, /take line 2, .*, out of this count/u);
          const step = await o.takeOut(monday);
          await o.post(step);
          assert.equal(
            (await c.booked(step)).at(-1),
            '1 line was taken out of this count after it was reviewed and before it was posted.',
          );
          assert.deepEqual(await shelves(), ['7 / 140.00', '25 / 125.00']);
          await agree(26500);
        },
      );
    },
    undefined,
    true,
  ));
