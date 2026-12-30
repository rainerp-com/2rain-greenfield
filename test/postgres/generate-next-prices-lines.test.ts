// postgres-suite: postgres-798 (estimate 270 s)
/**
 * DATES-CREDIT-2 on PostgreSQL: a line of a record that turned out to be billed
 * too much never holds back the others on their one invoice. It is named with its
 * reason, and the record stands once in the day's list.
 *
 * Worked out by hand: 900.00 for 28 days, 800.00 agreed on one line since. Orders
 * and pumps are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import {
  PREPARED_DRAFTS_SOURCE,
  PREPARED_LEFT_SOURCE,
} from '../../packages/canonical-model/src/prepared-source.js';
import {
  draftPriceRule,
  draftSettlement,
} from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { put } from '../helpers/hire-corrections.js';
import { preparing } from '../helpers/prepared-bills.js';
import { later } from '../helpers/proof-hire-price.js';
import { entity, field, relation } from '../helpers/proof-names.js';
import { withProofWorld, words } from '../helpers/proof-world.js';
import { readyToCheck } from '../helpers/ready-to-check.js';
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
import { readyList } from '../helpers/source-lists.js';

const CREDIT = 'custom_order_credit';
/** The orders of SEVERAL-UNITS-1, whose lines can have a price of their own.
 * Without stock, which takes no hand-over by a clock that is set forward. */
const STEPS: typeof OPEN_STEPS = [
  ...OPEN_STEPS.filter(
    ({ name }) =>
      !/move the pump in stock|The price rule of a unit/u.test(name),
  ),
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
  { name: 'Ready to check', draft: readyList(PREPARED_DRAFTS_SOURCE) },
  { name: 'Not prepared', draft: readyList(PREPARED_LEFT_SOURCE) },
];
const START = '2027-06-01T09:00';
const unnumbered = (said: string) => said.replace(/\b(O[IC])-\d+/gu, '$1');
/** What is said of one line that is billed 100.00 too much. */
const tooMuch = (name: string) =>
  `${name}: CAD 900.00 is invoiced (OI CAD 900.00 still stands). It costs CAD 800.00, and CAD 900.00 stands billed. That is CAD 100.00 too much: OI, 1 to 29 June 2027, 100.00 too much. For it, A credit for CAD 100.00 is drafted, not issued yet.`;
const TOTAL =
  'These charges are drafted onto one invoice. Total CAD 900.00. They replace CAD 900.00 already on a draft invoice.';
const WAITS = 'Left out: Unit 3. It is not handed over yet.';

test(
  'DATES-CREDIT-2: a line billed too much holds back no other line',
  { timeout: 1_200_000 },
  (t) =>
    withProofWorld('generate-next-prices-lines', STEPS, async (w) => {
      const s = await openOrders(w);
      type Order = Awaited<ReturnType<typeof s.ordered>>;
      const lists = readyToCheck(w.app.baseUrl, INVOICE);
      /** The list works out a page in two seconds and says of what is left "Open
       * the record" (`PAGE_MS`, held by ready-to-bill.test.ts). What it says when
       * it has the time is asked here, not how fast this machine is. */
      const left = async ({ id }: Order) => {
        const clock = performance.now.bind(performance);
        const began = clock();
        const slow = t.mock.method(
          performance,
          'now',
          () => began + (clock() - began) / 20,
        );
        try {
          return lists.rowsOf(await lists.list('left'), id);
        } finally {
          slow.mock.restore();
        }
      };
      const cents = ({ units }: Order) =>
        Promise.all(units.map(({ line }) => s.cents(line)));
      /** The sentences of Generate, before the rows of its table. */
      const said = async ({ id }: Order) =>
        unnumbered((await s.preview(id)).split('\n')[0]!);
      /** The hand-over of a line was really on the 29th day. */
      const right = async (line: string) => {
        const url = w.urlOf(UNIT, line);
        const form = await put(
          {
            post: async (values: Record<string, string>) => {
              const answer = await fetch(url, {
                method: 'POST',
                redirect: 'manual',
                headers: {
                  cookie: 'northstar-demo-actor=manager',
                  origin: url.origin,
                },
                body: new URLSearchParams(values),
              });
              return { status: answer.status, html: await answer.text() };
            },
          } as never,
          'handOver',
          '2027-06-29T10:00',
          `${UNIT}_pump`,
        );
        assert.match(form.shown, /That is CAD 100\.00 too much/u);
        assert.match(await form.press(), /Correct when [^:]*: done/u);
      };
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

      await w.clock('2027-05-31T09:00');
      const whole = [START, later(START, 60)] as const;
      const rest = [later(START, 28), later(START, 60)] as const;
      const byHand = await s.ordered(whole, rest, rest);
      const byRun = await s.ordered(whole, rest, rest);
      const both = await s.ordered(whole, whole);
      await w.publish(UNIT, byHand.units[0]!.line, RULE, {
        day: '500',
        week: '900',
        fourWeek: '900',
      });
      const such = [byHand.units[0]!, byRun.units[0]!, ...both.units];
      const p = await preparing(w);
      try {
        const { scheduleId } = await p.setUp(await p.owner(), ORDER);
        const generated = async () => {
          for (const one of [byHand, both])
            assert.equal(await s.generate(one.id), 'succeeded');
          await p.run(scheduleId);
        };
        await w.clock(START);
        for (const unit of such) await unit.out();
        await w.clock('2027-06-29T10:00');
        await generated();
        const notes = new Map<Order, string>();
        for (const one of [byHand, byRun, both]) {
          const lines = (
            await Promise.all(
              one.units.map(({ line }) => w.charges(line, INVOICE)),
            )
          ).flat();
          const [invoice, ...more] = new Set(lines.map((l) => l.invoice));
          assert.equal(more.length, 0);
          assert.equal(
            await w.issue(INVOICE, invoice!, '2027-06-29'),
            'succeeded',
          );
          notes.set(
            one,
            await credited(
              invoice!,
              lines.map(({ line }) => line),
            ),
          );
        }
        for (const one of [byHand, byRun]) await one.units[1]!.out();
        await w.clock('2027-07-01T21:00');
        for (const unit of such) await unit.back();
        await w.clock('2027-07-01T22:00');
        await generated();
        for (const one of [byHand, byRun]) {
          assert.deepEqual(await cents(one), [['90000', '90000'], [], []]);
          await one.units[1]!.back();
        }
        for (const { line } of such)
          await w.publish(
            UNIT,
            line,
            RULE,
            { day: '500', week: '800', fourWeek: '800' },
            // From the first day that is not invoiced, as the form says it.
            { own: true, from: '2027-06-29T15:00:00.000Z' },
          );
        await w.clock('2027-07-02T00:00');
        for (const { line } of such) await right(line);

        /** Once in the day's list, each line with its reason, and the credit. */
        const listed = async (one: Order, names: readonly string[]) => {
          const [row, ...more] = await left(one);
          assert.equal(more.length, 0);
          for (const name of names)
            assert.ok(unnumbered(words(row!)).includes(tooMuch(name)));
          assert.ok(row!.includes(notes.get(one)!));
        };
        await t.test(
          'by hand: 900.00 of the second line is asked, the third is left out, and the first is named with its 100.00 too much',
          async () => {
            assert.equal(
              await said(byHand),
              `${TOTAL} ${WAITS} ${tooMuch('Unit 1, M-11')}`,
            );
          },
        );
        await t.test(
          'the day’s run bills the second line on the draft of the record, and the draft of the first comes off',
          async () => {
            assert.equal(
              await said(byRun),
              `${TOTAL} ${WAITS} ${tooMuch('Unit 1, M-21')}`,
            );
            await p.run(scheduleId);
            assert.deepEqual(await cents(byRun), [['90000'], ['90000'], []]);
            assert.equal(
              (await p.itemsOf(scheduleId, byRun.id)).at(-1)!.state,
              'done',
            );
            assert.deepEqual(await left(byRun), []);
          },
        );
        await t.test(
          'two lines billed too much, one credit drafted for both: the day’s list names the record once',
          async () => {
            assert.equal(
              await said(both),
              `CAD 1800.00 already on a draft invoice is taken off it, because it is not due now. ${tooMuch('Unit 1, M-31')} ${tooMuch('Unit 2, M-32')}`,
            );
            assert.deepEqual(await cents(both), [
              ['90000', '90000'],
              ['90000', '90000'],
            ]);
            await listed(both, ['Unit 1, M-31', 'Unit 2, M-32']);
          },
        );
        await t.test(
          'pressed by hand: 900.00 for the second line, nothing for one that is billed too much, and each is named',
          async () => {
            for (const one of [byHand, both])
              assert.equal(await s.generate(one.id), 'succeeded');
            assert.deepEqual(await cents(byHand), [['90000'], ['90000'], []]);
            assert.deepEqual(await cents(both), [['90000'], ['90000']]);
            assert.equal(
              await said(byHand),
              `There is something to do by hand, and nothing to draft. ${WAITS} ${tooMuch('Unit 1, M-11')}`,
            );
          },
        );
        await t.test(
          'the next day each stands in the list; one credit for two lines is one row',
          async () => {
            await p.run(scheduleId);
            await listed(byHand, ['Unit 1, M-11']);
            await listed(byRun, ['Unit 1, M-21']);
            await listed(both, ['Unit 1, M-31', 'Unit 2, M-32']);
          },
        );
        await t.test('and goes when the credit is issued', async () => {
          assert.equal(
            await w.issue(CREDIT, notes.get(both)!, '2027-07-02'),
            'succeeded',
          );
          assert.deepEqual(await left(both), []);
          assert.deepEqual(await cents(both), [['90000'], ['90000']]);
          assert.equal((await left(byHand)).length, 1);
        });
      } finally {
        await p.close();
      }
    }),
);
