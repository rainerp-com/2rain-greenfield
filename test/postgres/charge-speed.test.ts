// postgres-suite: postgres-866 (estimate 240 s)
/**
 * CHARGE-SPEED-1 on PostgreSQL: the records of a page and their lines ask
 * together. Every answer is the one each gives when it is asked for itself, one
 * question after the other (`askingAlone`), letter by letter: lines still out,
 * returned, down, called off or never handed over, a price agreed on one line,
 * hand-overs put right, drafts, invoices, one made by hand, and credits. And the
 * questions do not grow with the lines, nor with the records.
 *
 * Orders and pumps are a test case only (rule 17). No figure is asked of the
 * machine's speed: the time of a page is said, not held.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import {
  draftPriceRule,
  draftSettlement,
} from '../../packages/customization/src/index.js';
import { slotPauseMember } from '../../packages/customization/src/booking-slot-pause.js';
import { handMark } from '../../packages/postgres-provider/src/billing-corrected.js';
import { askingAlone } from '../../packages/postgres-provider/src/charge-page.js';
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

test(
  'CHARGE-SPEED-1: the lines of a page of records ask together, and nothing else changes',
  { timeout: 1_200_000 },
  async (t) => {
    const asked: string[] = [];
    const query = pg.Client.prototype.query;
    pg.Client.prototype.query = function (this: pg.Client, ...args: unknown[]) {
      const [first] = args as [string | { text?: string }];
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
      });
    });
  },
);
