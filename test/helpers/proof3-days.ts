/**
 * PROOF-3: the days (a) to (i) of one company, one after the other, by the
 * operations its pages press: those that repair and bill, those that build and
 * those that hire out, each on a database of their own. What the program does otherwise
 * than expected is asserted as it is today, under a name that says so; what
 * was expected stands beside it. Figures are worked out by hand first.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { workDayAfter } from '../../packages/canonical-model/src/index.js';
import type { WorkPlanPage } from '../../packages/canonical-model/src/work-plan-page.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { pageOf } from './booking-edges-world.js';
import { COMPANY } from '../agent/agent-world.js';
import { openStockDifferences } from './count-books-world.js';
import { placedButton, pressOnPage } from './engine-press.js';
import { transfers } from './transfer-books.js';
import { later, wall } from './proof-hire-price.js';
import {
  CHECK,
  HIRE,
  JOB as DELIVERY,
  PUMP,
  refusal,
  stocked,
} from './proof-hire-stock.js';
import { BILL as JOB_BILL, JOB, PART_LINE, RATE } from './proof-jobs.js';
import { N, field, type Json } from './proof-world.js';
import { DEAL, PRICE } from './proof2-make-contract.js';
import { day, workshop, type Workshop } from './proof2-repair-shop.js';
import {
  BILL,
  COST,
  DECISION,
  ESTIMATE,
  JOB_TASK,
  KIND,
  KIT,
  MIXED,
  MIXED_CREDIT,
  NO_SALE,
  OFFICE,
  OTHER_INCOME,
  READY,
  REPORT,
  REVENUE,
  SALE,
  SALE_BOXES,
  ROLES,
  SECTION,
  SECTION_KIT,
  SECTION_TASK,
  STATION,
  TASK,
  TAXED,
  TECHNICIAN,
  drawn,
} from './proof3-company.js';
import type { Company } from './proof3-world.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const DENIED = /^SEMANTIC_OPERATION_POLICY_DENIED /u;
const H = 3600;

/** The workshop of a company, its clock, and what a page says of a record. */
async function shopOf({ w, company }: Company) {
  const s: Workshop = await workshop(company);
  /** What the accounts moved by from here on. */
  const since = async () => {
    const before = await s.ledger();
    return async () =>
      Object.fromEntries(
        Object.entries(await s.ledger())
          .map(
            ([code, net]) =>
              [
                code,
                (Number(net) - Number(before[code] ?? 0)).toFixed(2),
              ] as const,
          )
          .filter(([, net]) => Number(net) !== 0),
      );
  };
  return {
    s,
    since,
    now: () => w.clock(Date.now()),
    text: async (type: string, id: string) => {
      const page = await s.recordPage(type, id);
      return page.slice(page.indexOf('Technical details'));
    },
  };
}

/** (a), (b), (e) and (i): it repairs, sells and bills. */
export async function repairDays(t: TestContext, c: Company) {
  const { w, made, edited, role } = c;
  await t.test('the form of a role takes both roles as they are', () => {
    for (const one of ROLES)
      assert.ok(one.draft(w.authored() as Json), one.name);
  });
  const { s, since, text } = await shopOf(c);
  const filter = await s.item('Filter');
  await s.buy(filter, '20', '7.5');

  await t.test(
    '(a) the office changes no price and no cost, the technician refuses no estimate and changes no hours, the office changes the completed job',
    async () => {
      const job = await s.job('Boiler', [
        { item: filter, needed: '2', price: '18' },
      ]);
      await s.setRates(job.id, '64', '30');
      await s.take(job.id);
      await s.clocked(job.id, 60);
      await s.move(JOB, job.id, 'complete');
      const estimate = await s.create(
        ESTIMATE,
        { name: 'Boiler again', currency: 'CAD' },
        { customer: s.customer },
      );
      const refuse = async () =>
        s.tried(
          `${ESTIMATE}_action_refuse`,
          await s.onRecord(ESTIMATE, estimate),
          'buyer',
        );
      const reprice = async (price: string, charge: string) =>
        s.tried(
          `${PART_LINE}_update`,
          await edited(PART_LINE, job.lines[0]!, { price, charge }),
          'buyer',
        );
      const { rows } = await s.pool.query<{ id: string; revision: number }>(
        'SELECT entry_id::text AS id, revision::int AS revision FROM platform.time_entry_heads WHERE record_id=$1',
        [job.id],
      );
      await role(OFFICE);
      assert.match(
        await s.tried(
          `${RATE}_create`,
          made(RATE, { name: 'Ana', rate_per_hour: '72' }, { person: s.ana }),
          'buyer',
        ),
        DENIED,
      );
      assert.match(
        await s.tried(
          `${JOB}_set_rate`,
          {
            recordId: job.id,
            arguments: {
              workerRecordId: s.ana,
              effectiveFrom: '2026-01-02',
              rate: '33',
              currency: 'CAD',
            },
          },
          'buyer',
        ),
        DENIED,
      );
      await role(TECHNICIAN);
      assert.match(await refuse(), DENIED);
      assert.equal(await s.state(ESTIMATE, estimate), 'draft');
      assert.match(
        await s.tried(
          `${JOB}_correct_time`,
          {
            recordId: job.id,
            arguments: {
              act: 'remove',
              entryId: rows[0]!.id,
              entryRevision: rows[0]!.revision,
              reason: 'Mine',
            },
          },
          'buyer',
        ),
        DENIED,
      );
      assert.match(await reprice('1', '2'), DENIED);
      await role(OFFICE);
      assert.equal(await reprice('20', '40'), 'succeeded');
      assert.equal(await refuse(), 'succeeded');
      assert.equal(await s.state(ESTIMATE, estimate), 'refused');
      // The cost and the price of the hour are the old ones: 2 x 20.00 and
      // 1 x 64.00 are billed, and the hour costs 30.00.
      const { draft } = await s.bill(job.id);
      assert.equal(await s.totalOf(JOB_BILL, draft!), '104.00');
      assert.match(
        await text(JOB, job.id),
        /Labour \(not posted\) CAD 30\.00/u,
      );
    },
  );

  await t.test(
    '(b) a sale to a customer on hold, one no longer active, one who may only hire: written, not opened',
    async () => {
      for (const box of SALE_BOXES) {
        const customer = await s.party(`Cedar ${box}`);
        const tick = async (on: boolean) =>
          s.press('party_update', {
            ...(await s.onRecord('party', customer)),
            patch: { [field(`custom_party_${box}`)]: on },
          });
        await tick(true);
        const sale = await s.create(
          SALE,
          { name: `Sale ${box}`, currency: 'CAD' },
          { customer, location: s.main },
        );
        const open = async () =>
          s.tried(`${SALE}_action_open`, await s.onRecord(SALE, sale));
        assert.ok((await open()).includes(NO_SALE), box);
        assert.equal(await s.state(SALE, sale), 'draft');
        // Undo: the box taken off.
        await tick(false);
        assert.equal(await open(), 'succeeded', box);
      }
    },
  );

  await t.test(
    '(e) since OPENED-FILLS-1 a job with two open tasks asks which one, and takes time itself once both are done',
    async () => {
      const { id } = await s.job('With tasks', []);
      const drain = await s.create(JOB_TASK, { name: 'Drain' }, { job: id });
      const weld = await s.create(JOB_TASK, { name: 'Weld' }, { job: id });
      await assert.rejects(s.clocked(id, 30), /timeClock\.workOpen/u);
      // The question stands above the part that `text` reads.
      const asked = await s.recordPage(JOB, id);
      assert.match(
        asked,
        /goes on its Job tasks while one is open\. Which one do you work on\? Open it to clock in there: (?:Drain Weld|Weld Drain)/u,
      );
      assert.doesNotMatch(asked, /Clock in as/u);
      await s.clocked(drain, 30, JOB_TASK);
      await s.move(JOB_TASK, drain, 'finish');
      await assert.rejects(s.clocked(id, 30), /timeClock\.workOpen/u);
      await s.move(JOB_TASK, weld, 'finish');
      await s.clocked(id, 30);
      assert.match(await text(JOB, id), /Labour \(not posted\) CAD 15\.00/u);
    },
  );

  await t.test(
    '(i) another cost, 2.5 x 40.00: worked out and billed at 100.00',
    async () => {
      const { id } = await s.job('Costs', []);
      const cost = await s.create(
        COST,
        {
          line_number: '1',
          cost: 'Travel',
          paid: '60',
          quantity: '2.5',
          price_each: '40',
        },
        { parent: id },
      );
      assert.equal(await s.value(COST, cost, 'sold_at'), '100.00');
      const { documentId } = await s.button(
        id,
        `${JOB}_job_invoice_from_jobs_other_costs_generate`,
      );
      assert.equal(await s.totalOf(JOB_BILL, documentId!), '100.00');
    },
  );
  await t.test(
    '(i) 200.00 less 10 % with 5 % tax: 180.00, 9.00, 189.00',
    async () => {
      await s.registerTax();
      const bill = await s.create(
        TAXED,
        { name: 'Taxed', currency: 'CAD', document_date: day() },
        { customer: s.customer },
      );
      await s.create(
        `${TAXED}_lines`,
        {
          line_number: '1',
          item: 'Work',
          full_price: '200',
          percent_off: '10',
          tax_code: 'GST',
        },
        { parent: bill },
      );
      const posted = await since();
      await s.post(`${TAXED}_action_issue`, bill);
      assert.deepEqual(
        await Promise.all(
          ['subtotal', 'tax', 'total'].map((one) => s.value(TAXED, bill, one)),
        ),
        ['180.00', '9.00', '189.00'],
      );
      assert.deepEqual(await posted(), {
        '1100': '189.00',
        '2100': '-9.00',
        '4000': '-180.00',
      });
    },
  );
  await t.test(
    '(i) a bill of 100.00 and 50.00 on two income accounts, lowered by 30.00 and 15.00: each off its own (CREDIT-LINE-ACCOUNT-1)',
    async () => {
      const bill = await s.create(
        MIXED,
        { name: 'Mixed', currency: 'CAD', document_date: day() },
        { customer: s.customer },
      );
      const billedLines: string[] = [];
      for (const [n, item, amount, account] of [
        ['1', 'Work', '100', REVENUE],
        ['2', 'Hall', '50', OTHER_INCOME],
      ] as const)
        billedLines.push(
          await s.create(
            `${MIXED}_lines`,
            { line_number: n, item, amount, posting_role: account },
            { parent: bill },
          ),
        );
      const billed = await since();
      await s.post(`${MIXED}_action_issue`, bill);
      assert.deepEqual(await billed(), {
        '1100': '150.00',
        '4000': '-100.00',
        '4500': '-50.00',
      });
      const credit = await s.create(
        MIXED_CREDIT,
        { name: 'Less', currency: 'CAD', document_date: day() },
        { customer: s.customer, invoice: bill },
      );
      for (const [n, item, amount] of [
        ['1', 'Work', '30'],
        ['2', 'Hall', '15'],
      ] as const)
        await s.create(
          `${MIXED_CREDIT}_lines`,
          { line_number: n, item, amount },
          { parent: credit, invoice_line: billedLines[Number(n) - 1]! },
        );
      const lowered = await since();
      await s.post(`${MIXED_CREDIT}_action_issue`, credit);
      await s.press(
        'custom_mixed_credit_uses_create',
        await s.onRecord(MIXED_CREDIT, credit, {
          lines: [{ applicationId: randomUUID(), target: bill, amount: '45' }],
        }),
      );
      assert.equal(await s.value(MIXED, bill, 'balance'), '105.00');
      assert.deepEqual(await lowered(), {
        '1100': '-45.00',
        '4000': '30.00',
        '4500': '15.00',
      });
    },
  );
}

/** (c), (d) and (i): it builds sections, by a plan of the shop. */
export async function buildingDays(t: TestContext, c: Company) {
  const { runtime } = c.w.app;
  const { s, since, text } = await shopOf(c);
  const project = await s.create(
    DEAL,
    { name: 'Gate', currency: 'CAD' },
    { customer: s.customer },
  );
  await t.test(
    '(c) two of a ready-made section: crew, days, machine, 8.00 h, a kit of 4 and 16; its prices are typed; its job asks for 3 and 16 more',
    async () => {
      const latch = await s.item('Latch');
      const bolt = await s.item('Bolt');
      await s.buy(latch, '1', '10');
      const ready = await s.create(READY, {
        name: 'Gate section',
        crew: '2',
        days: '3',
        machine: 'Saw 1',
        outside_cost: '102',
      });
      await s.create(
        `${READY}_lines`,
        { line_number: '1', task: 'Weld', planned: '4' },
        { parent: ready },
      );
      for (const [n, what, quantity, product] of [
        ['1', 'Latch', '2', latch],
        ['2', 'Bolt', '8', bolt],
      ] as const)
        await s.create(
          KIT,
          { line_number: n, what, quantity },
          { parent: ready, product },
        );
      const section = await s.create(
        SECTION,
        { name: 'North', currency: 'CAD', price: '851', how_many: '2' },
        {
          project,
          customer: s.customer,
          ready_made: ready,
          kit_of: ready,
          location: s.main,
        },
      );
      for (const [name, value] of [
        ['crew', '2'],
        ['days', '3'],
        ['machine', 'Saw 1'],
        ['outside_cost', '102.00'],
      ] as const)
        assert.equal(await s.value(SECTION, section, name), value, name);
      // Each fill shows its lines first; the yes is to those.
      for (const from of ['ready_made', 'kit_of']) {
        const shown = await runtime.entry.run(MANAGER, (view) =>
          runtime.operationGateway.previewLineFill(
            view,
            `${N}operation.${SECTION}_fill_${from}`,
            section,
          ),
        );
        await s.press(
          `${SECTION}_fill_${from}`,
          (shown as unknown as { input: Json }).input,
        );
      }
      const [weld, ...others] = await s.linesOf(SECTION_TASK, section);
      assert.equal(others.length, 0);
      assert.equal(weld!.values[field(`${SECTION_TASK}_planned`)], '8.00');
      const kit = await s.linesOf(SECTION_KIT, section);
      const of = (name: string) =>
        kit.map(({ values }) => values[field(`${SECTION_KIT}_${name}`)]).sort();
      assert.deepEqual(of('quantity'), ['16.00', '4.00']);
      // A GAP: no price comes with the kit, and without one no job is made.
      assert.deepEqual(of('price'), [null, null]);
      const makeJob = async () =>
        s.tried(`${SECTION}_jobs_generate`, await s.onRecord(SECTION, section));
      assert.match(await makeJob(), /^MODULE_REQUIRED_FIELD_MISSING /u);
      for (const one of kit)
        await s.edit(SECTION_KIT, one.recordId, {
          price: '16',
          charge: String(
            16 * Number(one.values[field(`${SECTION_KIT}_quantity`)]),
          ),
        });
      assert.equal(await makeJob(), 'succeeded');
      assert.match(await makeJob(), /this record already raised one/u);
      const job = (await s.all(JOB)).find(
        ({ values }) => values[field(`${JOB}_name`)] === 'North',
      )!.recordId;
      await s.move(JOB, job, 'open');
      const asks = await text(JOB, job);
      assert.match(asks, /Latch: 1 EA here and held for this record\./u);
      assert.match(asks, /Latch: 3 EA still to order\./u);
      assert.match(asks, /Bolt: 16 EA still to order\./u);
      // Ordered for its lines and arrived: held, and nothing is asked for.
      const lines = await s.linesOf(PART_LINE, job);
      const line = (name: string) =>
        lines.find(
          ({ values }) => values[field(`${PART_LINE}_description`)] === name,
        )!.recordId;
      const order = await s.order([
        { item: latch, count: '3', cost: '10', forLine: line('Latch') },
        { item: bolt, count: '16', cost: '2', forLine: line('Bolt') },
      ]);
      await order.receive();
      const served = await text(JOB, job);
      assert.match(served, /Latch: 4 EA here and held for this record\./u);
      assert.match(served, /Bolt: 16 EA here and held for this record\./u);
      assert.doesNotMatch(served, /still to order/u);
    },
  );
  await t.test(
    '(c) A GAP: an extra without a price, and one without work, are sent for a yes',
    async () => {
      for (const [name, price, task] of [
        ['No price', '0', true],
        ['No work', '700', false],
      ] as const) {
        const extra = await s.create(
          SECTION,
          { name, currency: 'CAD', price },
          { project, customer: s.customer },
        );
        if (task)
          await s.create(
            SECTION_TASK,
            { line_number: '1', task: 'Cut', planned: '1' },
            { parent: extra },
          );
        await s.move(SECTION, extra, 'ask');
        // Expected: refused, "give it a price" and "give it work" first.
        assert.equal(await s.state(SECTION, extra), 'waiting', name);
      }
    },
  );

  const { surfaceId, revisionId, body } = drawn.revision!;
  const TODAY = day();
  const weekday = (new Date(`${TODAY}T00:00:00Z`).getUTCDay() + 6) % 7;
  const MONDAY = workDayAfter(TODAY, 14 - weekday);
  const d = (n: number) => workDayAfter(MONDAY, n);
  const plan = async (date = MONDAY): Promise<WorkPlanPage> => {
    const read = await runtime.entry.run(MANAGER, (view) =>
      runtime.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: body.listQuery.queryId,
        arguments: {
          [`${N}parameter.${TASK}_list_legal_entity_scope`]: s.company,
          timelinePage: {
            surfaceId,
            revisionId,
            company: s.company,
            date,
            days: 14,
            filters: {},
          },
        },
      }),
    );
    assert.ok(read.timelinePage?.plan, JSON.stringify(read).slice(0, 400));
    return read.timelinePage.plan;
  };
  /** What a station does, as `day: name hours`. */
  const table = (page: WorkPlanPage, station: string) => {
    const names = new Map(page.lines.map((l) => [l.recordId, l.label]));
    return page.rows
      .find((r) => r.recordId === station)!
      .days.flatMap(({ work }, n) =>
        work.length
          ? [
              `${String(n)}: ${work.map((x) => `${names.get(x.recordId)!} ${String(x.seconds / H)}`).join(', ')}`,
            ]
          : [],
      );
  };
  const hours = (page: WorkPlanPage, station: string) =>
    page.rows
      .find((r) => r.recordId === station)!
      .days.flatMap(({ work }) => work)
      .reduce((sum, { seconds }) => sum + seconds / H, 0);
  const station = (name: string) =>
    s.create(STATION, {
      name,
      hours_a_day: '8',
      status: `${N}option.${STATION}_status_ready`,
    });
  const task = async (
    on: string,
    name: string,
    needed: string,
    more: Json = {},
  ) => {
    const id = await s.create(
      TASK,
      { name, hours_needed: needed, not_before: MONDAY, ...more },
      { station: on },
    );
    await s.move(TASK, id, 'accept');
    return id;
  };
  await t.test(
    '(d) a high priority goes first, the pinned one keeps Wednesday, two due on Thursday come after',
    async () => {
      const saw = await station('Saw 1');
      const first = await task(saw, 'A', '12', { priority: '1' });
      await task(saw, 'B', '6', { fixed_date: d(2) });
      await task(saw, 'C', '4', { due: d(3) });
      await task(saw, 'D', '4', { due: d(3) });
      const page = await plan();
      assert.deepEqual(table(page, saw), [
        '0: A 8',
        '1: A 4, C 4',
        '2: B 6, D 2',
        '3: D 2',
      ]);
      const spare = (name: string) =>
        page.lines.find(({ label }) => label === name)!.spare;
      assert.deepEqual([spare('C'), spare('D')], [2, 0]);
      // Undo: without its priority the two with a due date go before it.
      await s.edit(TASK, first, { priority: null });
      assert.deepEqual(table(await plan(), saw), [
        '0: C 4, D 4',
        '1: A 8',
        '2: B 6, A 2',
        '3: A 2',
      ]);
    },
  );
  await t.test(
    '(d) 8 h, 5 clocked and finished: out of the plan; opened again: 3 h',
    async () => {
      const saw = await station('Saw 2');
      const one = await task(saw, 'E', '8', { not_before: null });
      await s.move(TASK, one, 'start');
      await s.clocked(one, 300, TASK);
      assert.equal(hours(await plan(TODAY), saw), 3);
      await s.move(TASK, one, 'finish');
      assert.equal(hours(await plan(TODAY), saw), 0);
      await s.move(TASK, one, 'open_again');
      assert.equal(hours(await plan(TODAY), saw), 3);
    },
  );
  await t.test(
    '(d) a passed day is said, a fixed one and since OPENED-FILLS-1 a “not before” one',
    async () => {
      const saw = await station('Saw 3');
      const passed = workDayAfter(TODAY, -3);
      await task(saw, 'F', '6', { not_before: null, fixed_date: passed });
      await task(saw, 'G', '6', { not_before: passed });
      const page = await plan(TODAY);
      const line = (name: string) =>
        page.lines.find(({ label }) => label === name)!;
      assert.deepEqual(line('F').marks, ['fixedPassed']);
      for (const name of ['F', 'G'])
        assert.ok(line(name).start! >= TODAY, `${name} on a day gone by`);
      assert.deepEqual(line('G').marks, ['earliestPassed']);
      const shown = await s.page(surfaceId.split('surface.')[1]!, {
        [`${N}parameter.${TASK}_list_legal_entity_scope`]: s.company,
      });
      assert.match(shown, /F Its fixed date has passed/u);
      assert.match(
        shown,
        /G Its “not before” day has passed and nothing has begun/u,
      );
    },
  );

  await t.test(
    '(i) a section of 600.00 is billed to the income account of the sections, 4500',
    async () => {
      const section = await s.create(
        SECTION,
        { name: 'East', currency: 'CAD', price: '600' },
        { project, customer: s.customer },
      );
      const line = await s.create(
        PRICE,
        { line_number: '1', work: 'East', agreed: '600' },
        { parent: section },
      );
      await s.move(SECTION, section, 'include');
      await s.move(SECTION, section, 'start_work');
      const posted = await since();
      const { capabilityResult } = await s.press(`${SECTION}_bill_generate`, {
        ...(await s.onRecord(SECTION, section)),
        shares: [{ lineId: line, upTo: '100' }],
      });
      const { documentId } = capabilityResult as unknown as {
        documentId: string;
      };
      assert.equal(await s.issue(BILL, documentId), '600.00');
      assert.match(await text(BILL, documentId), /Not sent yet\./u);
      assert.deepEqual(await posted(), { '1100': '600.00', '4500': '-600.00' });
    },
  );
}

/** (f) to (h): it hires out, exchanges, takes back and moves a pump. */
export async function hiringDays(t: TestContext, c: Company) {
  const { w } = c;
  const { s, now, text } = await shopOf(c);
  // The place of stock is put right on the real day, so the hire runs now.
  await now();
  const small = await s.create(KIND, { name: 'Small' });
  const large = await s.create(KIND, { name: 'Large' });
  const y = await stocked(w, {
    code: '-F',
    bought: { depot: s.main, buy: (item) => s.buy(item, '3', '4000') },
  });
  const pump = (name: string, kind: string) =>
    s.create(
      PUMP,
      { name },
      { stock_item: y.item, kept_at: s.main, out_at: y.out, kind },
    );
  const [s1, s2, big] = [
    await pump('S-1', small),
    await pump('S-2', small),
    await pump('L-1', large),
  ];
  const minute = (Math.floor(Date.now() / 60_000) + 1) * 60_000;
  const start = wall(minute);
  const alder = await s.party('Alder');
  const hire = await y.hire(alder, start, later(start, 10));
  const checks = async () => {
    const all = (await s.all(CHECK)).filter(
      ({ values }) => values[field(`${CHECK}_name`)] === `Hire from ${start}`,
    );
    return Promise.all(
      all.map(async ({ recordId }) => ({
        id: recordId,
        state: await s.state(CHECK, recordId),
        page: await text(CHECK, recordId),
      })),
    );
  };
  await t.test(
    '(f) since OPENED-FILLS-1 confirming a hire opens a check that names the hire and the pump',
    async () => {
      await hire.move('agree');
      await hire.hold(s1);
      assert.equal((await checks()).length, 0);
      await hire.confirm();
      const [check, ...more] = await checks();
      assert.equal(more.length, 0);
      assert.equal(check!.state, 'new');
      assert.match(check!.page, new RegExp(`Hire Hire from ${start}`, 'u'));
      assert.match(check!.page, /Pump S-1/u);
    },
  );
  await t.test(
    '(f) nobody signed: it goes out all the same, 2/1, and the page says so before the yes',
    async () => {
      await sleep(Math.max(0, minute + 500 - Date.now()));
      await now();
      // EXCHANGE-ASKS-1: read, not refused.
      const task = pageOf(w.world as never, HIRE, hire.id);
      await task.post('pump_start');
      assert.match(
        await task.post('pump_start', { taskStage: 'prepare' }),
        /“Customer signature” is not signed\. You can still confirm\./u,
      );
      await hire.out();
      assert.equal(await y.pieces(), '2/1');
      const page = await text(HIRE, hire.id);
      assert.match(page, /S-1 since /u);
    },
  );
  await t.test(
    '(g) the decision starts as the technician’s report says, and the office decides otherwise',
    async () => {
      const report = await s.create(
        REPORT,
        { name: 'Broke', rent: 'Rent stops', what_happened: 'Shaft' },
        { hire: hire.id },
      );
      const decision = await s.create(
        DECISION,
        { name: 'Decision' },
        { report },
      );
      const rent = () => s.value(DECISION, decision, 'rent');
      assert.equal(await rent(), 'Rent stops');
      await s.edit(DECISION, decision, { rent: 'Customer pays on' });
      assert.equal(await rent(), 'Customer pays on');
      assert.equal(
        await s.value(DECISION, decision, 'rent_comes_from'),
        'Chosen by a person, not “Rent of Report”',
      );
      // The report itself says what the technician said.
      assert.equal(await s.value(REPORT, report, 'rent'), 'Rent stops');
    },
  );
  await t.test(
    '(g) exchanged for one of the same kind, 2/1; one of another kind, or without a reason, is refused',
    async () => {
      await now();
      const swap = (other: string, reason: string | null) =>
        hire.step(
          'exchange',
          { ...hire.now(), replacementResourceId: other, reason },
          other,
        );
      assert.match(
        await refusal(swap(s2, null)),
        /booking\.exchangeReasonRequired/u,
      );
      await swap(s2, 'The shaft broke');
      assert.equal(await y.pieces(), '2/1');
      assert.equal(await s.state(PUMP, s1), 'in_check');
      await now();
      // A Large for a Small.
      assert.match(
        await refusal(swap(big, 'It is there')),
        /booking\.exchangeOtherKind/u,
      );
      assert.equal(await y.pieces(), '2/1');
      assert.match(await text(HIRE, hire.id), /S-2 since /u);
      // Above what `text` reads: beside the buttons of the page.
      assert.match(
        await w.page(HIRE, hire.id),
        /S-2 took the place of S-1\. Reason: The shaft broke/u,
      );
    },
  );
  await t.test(
    '(g) no delivery and no collection job by itself: this company writes no exchange down (exchange-asks has one that does)',
    async () => {
      assert.deepEqual(await s.all(DELIVERY), []);
    },
  );
  await t.test(
    '(h) it is back, 3/0, and each check asks for photos; A GAP: without the rule it is in order without one',
    async () => {
      await now();
      await hire.back();
      assert.equal(await y.pieces(), '3/0');
      const open = (await checks()).filter(
        ({ state }) => state === 'being_checked',
      );
      // S-1 by the exchange, S-2 by its return.
      assert.equal(open.length, 2);
      for (const one of open)
        assert.match(one.page, /Photos Up to 2 images, JPG or PNG/u);
      await s.move(CHECK, open[0]!.id, 'in_order');
      assert.equal(await s.state(CHECK, open[0]!.id), 'in_order');
    },
  );
  await t.test(
    '(h) put right to the second yard since MOVE-IN-BOOKS-1: its stock by a transfer, then its place on its page, 1 and 2',
    async () => {
      const yard = await s.place('YARD2');
      const worth = (await s.ledger())['1200'];
      // Its place alone: refused while no stock was moved.
      const change = async (form: Readonly<Record<string, string>>) => {
        const url = new URL('/', w.app.baseUrl);
        url.searchParams.set('surface', `${N}surface.${PUMP}_detail`);
        url.searchParams.set('record', big);
        url.searchParams.set(
          `${N}parameter.${PUMP}_get_legal_entity_scope`,
          COMPANY,
        );
        const answer = await fetch(url, {
          method: 'POST',
          redirect: 'manual',
          headers: { ...MANAGER.headers, origin: url.origin },
          body: new URLSearchParams(form),
        });
        return { status: answer.status, html: await answer.text() };
      };
      const confirmed = async () => {
        const { asked, done } = await pressOnPage(
          change,
          placedButton('changeLink', PUMP, 'detail'),
          { link: `${N}relation.${PUMP}_kept_at`, to: yard },
        );
        if (done !== asked) {
          assert.equal(asked.status, 200, asked.html);
          assert.match(
            asked.html,
            /<td><a [^>]*>MAIN[^<]*<\/a><\/td><td><a [^>]*>YARD2/u,
          );
          assert.match(asked.html, /No stock moves/u);
        }
        return done;
      };
      const early = await confirmed();
      assert.equal(early.status, 422);
      // Six pumps are written down here for three pieces, so what stops it is
      // that no piece stands in the second yard.
      assert.match(early.html, /No stock of it stands free at the new place/u);
      assert.match(await text(PUMP, big), /Kept at MAIN/u);

      await openStockDifferences(w.pool as never, true, 'stockTransfers');
      const move = transfers({ world: w.world, ns: N } as never);
      await now();
      const step = await move([{ item: y.item, from: s.main, to: yard }]);
      await s.press('inventory_transaction_post', {
        recordId: step.recordId,
        expectedRevision: step.expectedRevision,
      });
      assert.deepEqual(
        [await s.at(y.item, yard), await s.at(y.item, s.main)],
        [1, 2],
      );
      assert.equal(
        (await s.ledger())['1200'],
        worth,
        'the stock account moved',
      );
      assert.equal((await confirmed()).status, 200);
      assert.match(await text(PUMP, big), /Kept at YARD2/u);
    },
  );
}
