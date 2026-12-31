// postgres-suite: postgres-204 (estimate 245 s)
/**
 * CHARGE-SPEED-1 on PostgreSQL: the records of a page and their lines ask
 * together. Every answer is the one each gives when it is asked for itself, one
 * question after the other (`askingAlone`), letter by letter: lines still out,
 * returned, down, called off or never handed over, a price agreed on one line,
 * hand-overs put right, drafts, invoices, one made by hand, and credits. What
 * each comes to was worked out by hand and stands beside the order (`COMES_TO`),
 * so an error made in both ways does not pass. The questions do not grow with
 * the lines, nor with the records; and a page whose time is up in the middle of
 * an order says so of the whole order. The other kinds of order are in
 * `charge-speed-kinds.test.ts`.
 *
 * Orders and pumps are a test case only (rule 17). No figure is asked of the
 * machine's speed: the time of a page is said, not held.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import { totalPage } from '../../apps/web/src/surface-composition.js';
import type { ChargeSoFar } from '../../packages/canonical-model/src/billing-running-charge.js';
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import {
  draftPriceRule,
  draftSettlement,
} from '../../packages/customization/src/index.js';
import { slotPauseMember } from '../../packages/customization/src/booking-slot-pause.js';
import { handMark } from '../../packages/postgres-provider/src/billing-corrected.js';
import {
  askingAlone,
  readPageRows,
} from '../../packages/postgres-provider/src/charge-page.js';
import { chargesSoFar as chargeReader } from '../../packages/postgres-provider/src/charge-so-far.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { put } from '../helpers/hire-corrections.js';
import { pauseSteps } from '../helpers/pause-steps.js';
import { later } from '../helpers/proof-hire-price.js';
import { N, entity, field, relation } from '../helpers/proof-names.js';
import { withProofWorld } from '../helpers/proof-world.js';
import {
  INVOICE,
  openOrders,
  OPEN_STEPS,
  ORDER,
  priceOf,
  RULE,
  SLOT,
  UNIT,
} from '../helpers/several-units.js';

const CREDIT = 'custom_order_credit';
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const STEPS: typeof OPEN_STEPS = [
  ...OPEN_STEPS.filter(
    ({ name }) =>
      !/move the pump in stock|The price rule of a unit/u.test(name),
  ),
  { name: 'A pump can be down', draft: () => slotPauseMember(SLOT, true) },
  {
    name: 'A price of a line, every 28 days',
    draft: (authored) =>
      draftPriceRule(
        authored,
        priceOf({
          schedule: 'days28',
          eachPeriod: true,
          prepared: true,
          pricedBy: { item: { slotId: SLOT } },
        }),
      ),
  },
  {
    name: 'A credit note that takes invoice lines back',
    draft: (authored) =>
      draftSettlement(authored, 'Order credit', {
        target: entity(INVOICE),
        applicationLabel: 'Use order credit',
        prefix: 'OC',
        creditRole: CREDIT_INVOICE_LINES,
      }),
  },
];
const START = '2027-06-01T09:00';
const WAYS = {
  plain: {},
  due: { due: true },
  finished: { finished: true },
  'any stage': { anyStage: true },
} as const;

/**
 * Worked out by hand, not read from a run. 500.00 a day, 900.00 a week, 900.00
 * for 4 weeks, so any time from 2 days to 28 costs 900.00. Out from 1 June
 * 09:00, billed every 28 days: the first period ends on 29 June 09:00. Looked at
 * on 2 July 00:00. A period that still runs is not counted before it ends; one
 * of a unit that is back (1 July 22:00, 2 days and 13 hours into the second) is.
 * [comes to, billed, not yet billed], or why there is no amount.
 */
const COMES_TO = {
  // 3 units x 900.00 for the first period; on no invoice.
  out: ['2700.00', '0.00', '2700.00'],
  // The same 3 x 900.00, all on a draft.
  drafted: ['2700.00', '2700.00', '0.00'],
  // 3 x 900.00 invoiced. All back: the second period costs 900.00 + 900.00, and
  // 800.00 for the unit with a price of its own from 29 June.
  agreed: ['5300.00', '2700.00', '2600.00'],
  // 3 x 900.00 invoiced. One went out on 10 June: 18 days and 23 hours still
  // cost 900.00. The 70.00 typed by hand is no charge: it is told as too much.
  moved: ['2700.00', '2700.00', '0.00'],
  // 3 x 900.00 invoiced, and all back: 3 x 900.00 for the second period. 2 x
  // 100.00 credited by a person: given away, so it is not charged again.
  creditedOne: ['5400.00', '2700.00', '2700.00'],
  // One was down for 2 of its 28 days: 26 days still cost 900.00.
  paused: ['2700.00', '0.00', '2700.00'],
  // One of its units was called off: a person has to look, and no part of it.
  cancelled:
    'Unit 2: The price of this record goes by what is booked on it, and nothing is booked now. Book it first, then generate charges again.',
  // One unit is out, two were never handed over: 900.00.
  waiting: ['900.00', '0.00', '900.00'],
  // 9 x 900.00.
  nine: ['8100.00', '0.00', '8100.00'],
  empty: ['0.00', '0.00', '0.00'],
} as const;
/** The same of an answer. */
const figuresOf = (cell: ChargeSoFar | undefined) =>
  cell?.status === 'charge'
    ? [cell.total, cell.billed, cell.unbilled]
    : cell?.reason;
const LATER =
  'The records on this page take too long to work out together. Open this record to see its charge.';

test(
  'CHARGE-SPEED-1: the lines of a page of records ask together, and nothing else changes',
  { timeout: 1_200_000 },
  async (t) => {
    const asked: string[] = [];
    const query = pg.Client.prototype.query;
    pg.Client.prototype.query = function (this: pg.Client, ...args: unknown[]) {
      const [first] = args as [string | { text?: string }];
      // BATCH-293: the worker looks for its own work every few seconds.
      if (this.user !== 'north_star_workflow_worker')
        asked.push(typeof first === 'string' ? first : (first.text ?? ''));
      return (query as (...all: unknown[]) => unknown).apply(this, args);
    } as typeof query;
    t.after(() => {
      pg.Client.prototype.query = query;
    });
    await withProofWorld('charge-speed', STEPS, async (w) => {
      const s = await openOrders(w);
      type Order = Awaited<ReturnType<typeof s.ordered>>;
      const down = pauseSteps(
        { pool: w.pool, world: w.world },
        { local: UNIT, tools: 'pump' },
      );
      const read = (
        ids: readonly string[],
        way: (typeof WAYS)[keyof typeof WAYS],
      ) =>
        w.world.runtime.entry.run(manager, async (view) => {
          const { chargesSoFar } = w.app.runtime;
          const records = [];
          for (const id of ids)
            records.push({
              recordId: id,
              revision: await w.revision(ORDER, id),
            });
          asked.length = 0;
          const began = performance.now();
          const { mock } = t;
          // What it says when it has the time, not how fast this machine is.
          const slow = mock.method(performance, 'now', () => began);
          try {
            const answer = await chargesSoFar.read(view, {
              quoteQueryId: chargesSoFar.quoteFor(view, `${N}entity.${ORDER}`)!,
              records,
              company: COMPANY,
              ...way,
            });
            assert.equal(answer.status, 'read');
            return (answer as Extract<typeof answer, { status: 'read' }>).cells;
          } finally {
            slow.mock.restore();
          }
        });
      const text = (cell: unknown) =>
        JSON.stringify(
          cell,
          (key, value: unknown) =>
            key === 'asOf'
              ? undefined
              : typeof value === 'bigint'
                ? String(value)
                : value,
          1,
        );
      const questions = () =>
        asked.filter((sql) => /^\s*(SELECT|WITH)\b/iu.test(sql)).length;
      /** One credit note, 100.00 on each of these lines of an invoice. */
      const credited = async (invoice: string, lines: readonly string[]) => {
        const id = randomUUID();
        const own = (name: string) => field(`${CREDIT}_${name}`);
        const link = (name: string) => relation(`${CREDIT}_${name}`);
        await w.press(`${CREDIT}_create`, {
          recordId: id,
          legalEntityId: COMPANY,
          values: {
            [own('name')]: 'Too much',
            [own('currency')]: 'CAD',
            [own('document_date')]: '2027-07-02',
          },
          relations: {
            [link('customer')]: s.alder,
            [link('invoice')]: invoice,
          },
        });
        for (const [k, line] of lines.entries())
          await w.press(`${CREDIT}_lines_create`, {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [own('lines_amount')]: '100',
              [own('lines_line_number')]: String(k + 1),
            },
            relations: {
              [link('lines_parent')]: id,
              [link('lines_invoice_line')]: line,
            },
          });
        return id;
      };
      const issued = async ({ id, units }: Order) => {
        assert.equal(await s.generate(id), 'succeeded');
        const lines = (
          await Promise.all(units.map(({ line }) => w.charges(line, INVOICE)))
        ).flat();
        const invoice = lines[0]!.invoice;
        assert.equal(
          await w.issue(INVOICE, invoice, '2027-06-29'),
          'succeeded',
        );
        return { invoice, lines: lines.map(({ line }) => line) };
      };

      await w.clock('2027-05-31T09:00');
      const span = [START, later(START, 60)] as const;
      const three = () => s.ordered(span, span, span);
      const out = await three();
      const drafted = await three();
      const agreed = await three();
      const moved = await three();
      const creditedOne = await three();
      const paused = await three();
      const cancelled = await three();
      const waiting = await three();
      const nine = await s.ordered(...Array.from({ length: 9 }, () => span));
      const empty = await s.order(s.alder, 'Without a line');
      const others: Order[] = [];
      while (others.length < 10) others.push(await three());
      await w.publish(UNIT, out.units[0]!.line, RULE, {
        day: '500',
        week: '900',
        fourWeek: '900',
      });
      await cancelled.units[1]!.cancel();
      await w.clock(START);
      for (const one of [
        out,
        drafted,
        agreed,
        moved,
        creditedOne,
        paused,
        nine,
        ...others,
      ])
        for (const unit of one.units) await unit.out();
      await cancelled.units[0]!.out();
      await waiting.units[0]!.out();
      await w.clock('2027-06-08T09:00');
      const { rows: hours } = await w.pool.query<{ at: Date }>(
        'SELECT instant AS at FROM public.booking_test_clock',
      );
      const daysAgo = (days: number) =>
        new Date(hours[0]!.at.getTime() - days * 86_400_000).toISOString();
      await down.down(
        { recordId: paused.units[0]!.line },
        daysAgo(4),
        daysAgo(2),
      );
      await w.clock('2027-06-29T10:00');
      assert.equal(await s.generate(drafted.id), 'succeeded');
      const bills = new Map<Order, Awaited<ReturnType<typeof issued>>>();
      for (const one of [agreed, moved, creditedOne])
        bills.set(one, await issued(one));
      await w.clock('2027-07-01T22:00');
      for (const one of [agreed, creditedOne])
        for (const unit of one.units) await unit.back();
      await w.publish(
        UNIT,
        agreed.units[0]!.line,
        RULE,
        { day: '500', week: '800', fourWeek: '800' },
        { own: true, from: '2027-06-29T15:00:00.000Z' },
      );
      await w.clock('2027-07-02T00:00');
      for (const line of [moved.units[0]!.line, creditedOne.units[2]!.line]) {
        const url = w.urlOf(UNIT, line);
        const form = await put(
          {
            post: async (values: Record<string, string>) => {
              const answer = await fetch(url, {
                method: 'POST',
                redirect: 'manual',
                headers: { ...manager.headers, origin: url.origin },
                body: new URLSearchParams(values),
              });
              return { status: answer.status, html: await answer.text() };
            },
          } as never,
          'handOver',
          '2027-06-10T10:00',
          `${UNIT}_pump`,
        );
        assert.match(await form.press(), /Correct when [^:]*: done/u);
      }
      // An invoice a person made for one of these lines, by the mark in its text.
      const { rows: held } = await w.pool.query<{ id: string }>(
        `SELECT f.booking_id AS id FROM platform.booking_commitments f
           JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id=$1`,
        [moved.units[0]!.line],
      );
      const mark = handMark(held[0]!.id, RULE);
      const byHand = await w.create(
        INVOICE,
        { currency: 'CAD' },
        { customer: s.alder },
      );
      await w.create(
        `${INVOICE}_lines`,
        { item: `By hand ${mark}`, line_number: '1', amount: '70' },
        { parent: byHand },
      );
      assert.equal(await w.issue(INVOICE, byHand, '2027-06-30'), 'succeeded');
      const { invoice, lines } = bills.get(creditedOne)!;
      const note = await credited(invoice, lines.slice(0, 2));
      assert.equal(await w.issue(CREDIT, note, '2027-07-02'), 'succeeded');
      const other = bills.get(agreed)!;
      await credited(other.invoice, other.lines.slice(0, 1));

      const orders = {
        out,
        drafted,
        agreed,
        moved,
        creditedOne,
        paused,
        cancelled,
        waiting,
        nine,
        empty,
      };
      const ids = Object.values(orders).map(({ id }) => id);
      for (const [name, way] of Object.entries(WAYS))
        await t.test(
          `${name}: ten orders of every kind, on one page and each by itself, say what each says when nothing is asked together`,
          async () => {
            const page = await read(ids, way);
            assert.deepEqual(
              Object.fromEntries(
                Object.entries(orders).map(([kind, { id }]) => [
                  kind,
                  figuresOf(page[id]),
                ]),
              ),
              COMES_TO,
              'an order comes to another amount than its own prices give',
            );
            const kinds = new Set<string>();
            for (const [kind, { id }] of Object.entries(orders)) {
              const alone = text(
                (await askingAlone(() => read([id], way)))[id],
              );
              assert.ok(alone, kind);
              kinds.add(alone);
              assert.equal(text(page[id]), alone, `${kind}, on the page`);
              assert.equal(
                text((await read([id], way))[id]),
                alone,
                `${kind}, by itself`,
              );
            }
            // Else the page could say one thing of all of them.
            assert.ok(kinds.size >= 7, [...kinds].join('\n'));
          },
        );

      await t.test(
        'what was typed by hand is told as too much, on its own order alone',
        async () => {
          const page = await read(ids, WAYS.plain);
          for (const [kind, { id }] of Object.entries(orders)) {
            const cell = page[id]!;
            const said =
              cell.status === 'charge' ? (cell.overBilled ?? []).join(' ') : '';
            // 900.00 + 70.00 invoiced for a unit whose first period is 900.00.
            if (kind === 'moved')
              assert.match(
                said,
                /^Unit 1, .*CAD 970\.00 is invoiced .* That is CAD 70\.00 too much/u,
              );
            else assert.equal(said, '', kind);
          }
        },
      );

      await t.test(
        'the time is up in the middle of an order: that order is not told in part, and the first is whole',
        async () => {
          const pool = new pg.Pool({
            ...w.pool.options,
            user: 'north_star_runtime',
          });
          /** A clock that jumps past the page's time after some looks. */
          const after = (looks: number) =>
            w.world.runtime.entry.run(manager, async (view) => {
              let looked = 0;
              const reader = chargeReader(
                pool,
                w.app.runtime.queryGateway,
                () => (++looked > looks ? 60_000 : 0),
              );
              const answer = await reader.read(view, {
                quoteQueryId: reader.quoteFor(view, `${N}entity.${ORDER}`)!,
                records: await Promise.all(
                  page.map(async (kind) => ({
                    recordId: orders[kind].id,
                    revision: await w.revision(ORDER, orders[kind].id),
                  })),
                ),
                company: COMPANY,
              });
              assert.ok(answer.status === 'read');
              return { cells: answer.cells, looked };
            });
          // The first has nine lines, so that others of the page are worked out
          // beside it; `creditedOne` has two periods to each line.
          const page = ['nine', 'out', 'agreed', 'creditedOne'] as const;
          try {
            const { cells: whole, looked } = await after(Infinity);
            for (const kind of page)
              assert.deepEqual(
                figuresOf(whole[orders[kind].id]),
                COMES_TO[kind],
              );
            assert.ok(looked > 20, `it looked ${String(looked)} times`);
            const wholeOnes = new Set<number>();
            const step = Math.max(1, Math.floor(looked / 16));
            for (let looks = 0; looks <= looked; looks += step) {
              const { cells } = await after(looks);
              let done = 0;
              for (const [k, kind] of page.entries()) {
                const cell = cells[orders[kind].id];
                const isLater = figuresOf(cell) === LATER;
                assert.ok(k > 0 || !isLater, 'the first one is not worked out');
                if (!isLater) {
                  done += 1;
                  assert.deepEqual(
                    figuresOf(cell),
                    COMES_TO[kind],
                    `${kind} is told in part after ${String(looks)} looks`,
                  );
                }
              }
              wholeOnes.add(done);
            }
            // The time was up before, between and after the orders.
            assert.ok(wholeOnes.has(1), [...wholeOnes].join());
            assert.ok(wholeOnes.has(page.length), [...wholeOnes].join());
            assert.ok(wholeOnes.size > 2, [...wholeOnes].join());
          } finally {
            await pool.end();
          }
        },
      );

      await t.test(
        'three lines or nine, one order or four: the questions do not grow with them',
        async () => {
          await read([out.id], WAYS.plain);
          await read([out.id], WAYS.plain);
          const one = questions();
          await read([nine.id], WAYS.plain);
          const many = questions();
          const same = [out, paused, waiting, cancelled].map(({ id }) => id);
          await read(same, WAYS.plain);
          const page = questions();
          await askingAlone(() => read([nine.id], WAYS.plain));
          const alone = questions();
          t.diagnostic(
            `questions: 3 lines ${String(one)}, 9 lines ${String(many)}, 4 orders ${String(page)}; 9 lines one after the other ${String(alone)}`,
          );
          assert.ok(many <= one + 2, `${String(one)} and ${String(many)}`);
          assert.ok(page <= one + 12, `${String(one)} and ${String(page)}`);
          assert.ok(alone > many * 2, `${String(alone)} and ${String(many)}`);
        },
      );

      await t.test(
        'a row of a page that asks for several records at once is told all of them',
        () =>
          w.world.runtime.entry.run(manager, async (view) => {
            const { get } = totalPage(view, entity(ORDER))!;
            const several = async ([first, ...besides]: readonly string[]) =>
              (
                await w.app.runtime.queryGateway.invoke(
                  view,
                  {
                    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: get.queryId,
                    arguments: {
                      recordId: first!,
                      includeArchived: false,
                      ...(get.legalEntityScope && {
                        [get.legalEntityScope.operand.parameterId]:
                          get.legalEntityScope.cardinality === 'exactlyOne'
                            ? COMPANY
                            : [COMPANY],
                      }),
                    },
                  },
                  { onlyTotals: new Set(), ...(besides.length && { besides }) },
                )
              ).records.map(({ recordId }) => recordId);
            // The first row asks for three, the others for one each.
            const wanted = new Map([
              ['three', [out.id, nine.id, paused.id]],
              ['one', [out.id]],
              ['another', [agreed.id]],
            ]);
            // On the application's own connections, or each row reads alone.
            const told = await w.app.runtime.readSnapshot(() =>
              readPageRows([...wanted.keys()], 3, (row) =>
                several(wanted.get(row)!),
              ),
            );
            assert.deepEqual(
              Object.fromEntries(told),
              Object.fromEntries(wanted),
              'a row was told fewer records than it asked for',
            );
          }),
      );

      await t.test('a page of 20 such orders is whole', async () => {
        const more = [...ids, ...others.map(({ id }) => id)];
        assert.equal(more.length, 20);
        const began = performance.now();
        const page = await read(more, WAYS.plain);
        t.diagnostic(
          `a page of 20 orders: ${(performance.now() - began).toFixed(0)} ms, ${String(questions())} questions`,
        );
        for (const id of more)
          assert.doesNotMatch(text(page[id]), /Open this record/u);
        // Each of the ten others: 3 units x 900.00, on no invoice.
        for (const { id } of others)
          assert.deepEqual(figuresOf(page[id]), COMES_TO.out);
      });
    });
  },
);
