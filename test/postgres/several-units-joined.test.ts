// postgres-suite: postgres-557 (estimate 600 s)
/**
 * SEVERAL-UNITS-1 beside BATCH-271 to 273 on PostgreSQL: an order with units,
 * a deposit and an agreed part billed in shares, through issue, both ways of
 * voiding and billing again. What a void let go is billed by nobody, and it
 * holds up no other unit.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { billAgain, letGo, voided } from '../helpers/let-go.js';
import { later, wall } from '../helpers/proof-hire-price.js';
import { field, relation, type Json } from '../helpers/proof-names.js';
import { HOUR, when, withProofWorld } from '../helpers/proof-world.js';
import {
  INVOICE,
  OPEN_STEPS,
  ORDER,
  PART,
  deposit,
  openOrders,
  sections,
} from '../helpers/several-units.js';

const STEPS = [...OPEN_STEPS, ...sections];

test('units beside what else an order bills', { timeout: 1_200_000 }, (t) =>
  withProofWorld('several-units-joined', STEPS, async (w) => {
    const s = await openOrders(w);
    const { ordered, cents, invoicesOf, generate } = s;
    const issue = async (invoice: string, on: string) =>
      assert.equal(await w.issue(INVOICE, invoice, on), 'succeeded');
    await w.clock('2026-06-01T09:00');
    const priced = await s.order(s.alder, 'Prices');
    await s.prices(
      (await priced.unit('2026-06-02T09:00', '2026-06-03T09:00')).line,
    );

    await t.test(
      'a unit let go by a void, whose hand-over is then taken back, stops no other unit',
      async () => {
        const hour = (n: number) => wall(Date.now() + n * HOUR);
        await w.clock(Date.now() - 2 * HOUR);
        const o = await ordered([hour(-1), hour(240)], [hour(-1), hour(240)]);
        const [x, y] = o.units as [(typeof o.units)[0], (typeof o.units)[0]];
        for (const unit of o.units) {
          await w.clock(Date.now());
          await unit.out();
        }
        await w.clock(Date.now());
        await x.back();
        assert.equal(await generate(o.id), 'succeeded');
        const [invoice] = await invoicesOf(x.line);
        await issue(invoice!, new Date().toISOString().slice(0, 10));
        await letGo(w.world, INVOICE, invoice!);
        await s.neverOut(x.line);
        await w.clock(Date.now());
        await y.back();
        assert.match(
          await s.preview(o.id),
          /Left out: Unit 1.*never handed over/u,
        );
        assert.equal(await generate(o.id), 'succeeded');
        // What was let go keeps its line on the void invoice, and only there.
        assert.deepEqual(await invoicesOf(x.line), [invoice]);
        const [drafted] = await invoicesOf(y.line);
        assert.notEqual(drafted, invoice);
        assert.equal((await s.said(drafted!)).length, 1);
        const page = await s.soFar(ORDER, o.id);
        assert.ok(page.status === 'charge', JSON.stringify(page));
        assert.equal(page.unbilled, '0.00');
      },
    );

    await t.test(
      '720.00 voided and not billed again: only the third unit is drafted, and the page agrees',
      async () => {
        const start = '2027-06-01T09:00';
        await w.clock('2027-05-31T09:00');
        const o = await ordered(
          [start, later(start, 3)],
          [start, later(start, 5)],
          [later(start, 6), later(start, 8)],
        );
        const lines = o.units.map((unit) => unit.line);
        await w.clock(start);
        await o.units[0]!.out();
        await o.units[1]!.out();
        await w.clock(later(start, 3));
        await o.units[0]!.back();
        await w.clock(later(start, 5));
        await o.units[1]!.back();
        assert.equal(await generate(o.id), 'succeeded');
        const [invoice] = await invoicesOf(...lines);
        await issue(invoice!, '2027-06-06');
        await letGo(w.world, INVOICE, invoice!);
        await w.clock(later(start, 6));
        await o.units[2]!.out();
        await w.clock(later(start, 8));
        await o.units[2]!.back();
        const before = await s.soFar(ORDER, o.id);
        assert.ok(before.status === 'charge', JSON.stringify(before));
        assert.equal(before.unbilled, '180.00');
        assert.equal(await generate(o.id), 'succeeded');
        assert.deepEqual(await cents(lines[2]!), ['18000']);
        const [third] = await invoicesOf(lines[2]!);
        assert.notEqual(third, invoice);
        assert.deepEqual(
          (await s.said(third!)).map((line) => line.split(' = ')[1]),
          ['180.00'],
        );
        const after = await s.soFar(ORDER, o.id);
        assert.ok(after.status === 'charge' && after.unbilled === '0.00');
        // It is void already, so nobody is sent to void it.
        assert.match(
          await o.units[0]!.remove(),
          /This line cannot be archived: voided .* left it marked as not to be billed again\. Open that invoice and choose “Bill it again” first/u,
        );
        await billAgain(w.world, INVOICE, invoice!);
        assert.equal(await generate(o.id), 'succeeded');
        assert.deepEqual(await Promise.all(lines.map(cents)), [
          ['27000'],
          ['45000'],
          ['18000'],
        ]);
        assert.deepEqual(await invoicesOf(...lines), [third]);
      },
    );

    await t.test(
      'a share, a deposit and two units: two drafts that leave each other alone, issued, voided both ways, billed again',
      async () => {
        await w.ship([deposit]);
        const start = '2027-08-02T09:00';
        await w.clock('2027-08-01T09:00');
        const o = await ordered(
          [start, later(start, 3)],
          [start, later(start, 5)],
        );
        await w.edit(ORDER, o.id, {
          from: when(start),
          until: when(later(start, 5)),
        });
        await w.publish(ORDER, o.id, 'Deposit', { price: '200' });
        const part = randomUUID();
        await w.press(`${PART}_create`, {
          recordId: part,
          legalEntityId: COMPANY,
          values: {
            [field(`${PART}_line_number`)]: '1',
            [field(`${PART}_part`)]: 'Plan',
            [field(`${PART}_agreed`)]: '1000',
          },
          relations: { [relation(`${PART}_parent`)]: o.id },
        });
        const button = (w.authored().documentGenerations as Json[]).find(
          (g) => (g.target as Json).kind === 'bill',
        )!;
        const share = async (upTo: string) => {
          const done = await w.press(
            String(button.operationId).split(':operation.')[1]!,
            {
              ...(await w.onRecord(ORDER, o.id)),
              shares: [{ lineId: part, upTo }],
            },
          );
          return (done.capabilityResult as { documentId: string }).documentId;
        };
        await w.clock(start);
        for (const unit of o.units) await unit.out();
        await w.clock(later(start, 3));
        await o.units[0]!.back();
        await w.clock(later(start, 5));
        await o.units[1]!.back();
        const records = [o.id, ...o.units.map((unit) => unit.line)];
        const once = [['20000'], ['27000'], ['45000']];
        const total = async (invoice: string) =>
          (await s.said(invoice)).map((line) => line.split(' = ')[1]).sort();
        const shared = await share('40');
        assert.equal(await generate(o.id), 'succeeded');
        const [rent, ...more] = await invoicesOf(...records);
        assert.equal(more.length, 0);
        assert.notEqual(
          rent,
          shared,
          'the charges joined the draft of the shares',
        );
        // Pressed again, the other way round: neither takes the other's lines.
        await assert.rejects(share('40'), /Nothing new to bill/u);
        assert.equal(await generate(o.id), 'succeeded');
        assert.deepEqual(await total(shared), ['400.00']);
        assert.deepEqual(await Promise.all(records.map(cents)), once);
        const day = later(start, 5).slice(0, 10);
        await issue(shared, day);
        await issue(rent!, day);
        await voided(w.world, INVOICE, rent!);
        assert.equal(await generate(o.id), 'succeeded');
        assert.deepEqual(await Promise.all(records.map(cents)), once);
        const [second] = await invoicesOf(...records);
        await issue(second!, day);
        await letGo(w.world, INVOICE, second!);
        await w.tried(
          `${ORDER}_billing_generate`,
          await w.onRecord(ORDER, o.id),
        );
        assert.deepEqual(
          await invoicesOf(...records),
          [second],
          'what was let go was drafted again',
        );
        await billAgain(w.world, INVOICE, second!);
        assert.equal(await generate(o.id), 'succeeded');
        assert.deepEqual(await Promise.all(records.map(cents)), once);
        assert.deepEqual(await total(shared), ['400.00']);
      },
    );
  }),
);
