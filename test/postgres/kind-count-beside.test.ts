// postgres-suite: postgres-656 (estimate 260 s)
/**
 * KIND-COUNT-1: a pick onto a second line of an order, beside a person who
 * bills that order, issues its invoice or changes that very line; and a return
 * that is taken back. The order has a price and a sum of its lines, so all of
 * them want the same rows. Nobody waits for ever, and what stands afterwards
 * is what the presses said.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { BY_KIND, PRICED_KIND_STEPS } from '../helpers/kind-count-steps.js';
import { kindYard } from '../helpers/kind-count-world.js';
import { put } from '../helpers/hire-corrections.js';
import { wall } from '../helpers/proof-hire-price.js';
import { HOUR, withProofWorld } from '../helpers/proof-world.js';
import { INVOICE, ORDER, RULE, SLOT, UNIT } from '../helpers/several-units.js';

const hour = (n: number) => wall(Date.now() + n * HOUR);
const known =
  /^succeeded$|changed|staleOwnerRevision|RECORD_REVISION|CONFLICT|SERIALIZATION|again|busy/iu;

test('a pick beside the others at the desk', { timeout: 900_000 }, (t) =>
  withProofWorld('kind-count-beside', PRICED_KIND_STEPS, async (w) => {
    const since = new Date(Date.now() - 6 * 86_400_000).toISOString();
    await w.clock(Date.now());
    let made = 0;
    /** Its machines belong to their kind since two hours ago. */
    const yard = async (code: string) => {
      await w.clock(Date.now() - 2 * HOUR);
      return kindYard(w, code, { stocked: '3', since, stages: false });
    };
    /** An order whose first line is out and priced, and whose second waits. */
    const ordered = async (y: Awaited<ReturnType<typeof yard>>) => {
      const one = await y.lineOf(
        `Alder ${String((made += 1))}`,
        hour(-1),
        hour(200),
      );
      await one.unit.hold(y.pumps[0]!);
      await one.unit.confirm();
      await w.clock(Date.now());
      await one.unit.out();
      await w.publish(UNIT, one.unit.line, RULE, {
        day: '90',
        week: '630',
        fourWeek: '2520',
      });
      const two = await one.order.unit(hour(1), hour(200));
      const asks = y.asks(two.line);
      assert.equal(await asks.hold('1', hour(1), hour(200)), 'succeeded');
      assert.equal(await asks.confirm(), 'succeeded');
      return { ...one, two, asks };
    };

    await t.test('Generate, an edit of the line, and Issue', async () => {
      const y = await yard('');
      const o = await ordered(y);
      await w.clock(Date.now());
      await o.unit.back();
      const beside = [
        () => w.generate(ORDER, o.order.id),
        () =>
          w.edit(UNIT, o.two.line, { what: 'Unit 2, second floor' }).then(
            () => 'succeeded',
            (error: Error) => error.message,
          ),
      ];
      const said = await Promise.all([
        o.asks.choose(y.pumps[1]!),
        ...beside.map((press) => press()),
      ]);
      for (const one of said) assert.match(one, known, said.join('\n'));
      assert.ok(!said.join().includes('deadlock'), said.join('\n'));
      // Whoever was told to try again does so, and it goes through.
      if (said[0] !== 'succeeded')
        assert.equal(await o.asks.choose(y.pumps[1]!), 'succeeded');
      if (said[1] !== 'succeeded')
        assert.equal(await w.generate(ORDER, o.order.id), 'succeeded');
      assert.equal(await y.live(o.two.line, BY_KIND), undefined);
      assert.equal((await y.live(o.two.line, SLOT))?.state, 'confirmed');

      const [{ invoice } = { invoice: '' }] = await w.charges(
        o.unit.line,
        INVOICE,
      );
      assert.ok(invoice, 'the first line is billed');
      const three = await o.order.unit(hour(1), hour(200));
      const asks = y.asks(three.line);
      assert.equal(await asks.hold('1', hour(1), hour(200)), 'succeeded');
      const [picked, issued] = await Promise.all([
        asks.choose(y.pumps[2]!),
        w.issue(INVOICE, invoice, wall(Date.now()).slice(0, 10)),
      ]);
      assert.match(picked, known);
      assert.equal(issued, 'succeeded');
      if (picked !== 'succeeded')
        assert.equal(await asks.choose(y.pumps[2]!), 'succeeded');
      assert.equal((await y.live(three.line, SLOT))?.state, 'hold');
    });

    await t.test(
      'a return taken back is a fact: whoever counted on it is named',
      async () => {
        const y = await yard('-R');
        const line = await y.lineOf('Cedar', hour(-1), hour(200));
        await line.unit.hold(y.pumps[0]!);
        await line.unit.confirm();
        await w.clock(Date.now());
        await line.unit.out();
        await w.clock(Date.now());
        await line.unit.back();
        const other = await y.lineOf('Dune', hour(2), hour(20));
        assert.equal(
          await other.asks.hold('3', hour(2), hour(20)),
          'succeeded',
        );
        const url = w.urlOf(UNIT, line.unit.line);
        const undo = async () => {
          await w.clock(Date.now());
          const taken = await put(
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
            'never',
            undefined,
            `${UNIT}_pump`,
          );
          return taken.press();
        };
        // It never came back: that is a fact, and is written down though
        // others count on it. Theirs is short then, and named.
        assert.match(await undo(), /: done/u);
        assert.equal((await y.live(line.unit.line, SLOT))?.state, 'inUse');
        assert.deepEqual(
          (await y.short(y.kind))?.lines.map((one) => [
            one.by.recordId,
            one.asked,
            one.missing,
          ]),
          [[other.unit.line, 3, 1]],
        );
        assert.equal(await y.free(hour(3), hour(4)), 0);
      },
    );

    await t.test(
      'two asked for, two bills of 270.00, nothing twice',
      async () => {
        const y = await yard('-M');
        const [from, to] = ['2027-06-01T09:00', '2027-06-04T09:00'];
        await w.clock('2027-05-31T09:00');
        const one = await y.lineOf('Elm', from, to);
        const two = await one.order.unit(from, to);
        const three = await one.order.unit(from, to);
        await w.publish(UNIT, one.unit.line, RULE, {
          day: '90',
          week: '630',
          fourWeek: '2520',
        });
        assert.equal(await one.asks.hold('2', from, to), 'succeeded');
        assert.equal(await one.asks.confirm(), 'succeeded');
        const only = y.asks(three.line);
        assert.equal(await only.hold('1', from, to), 'succeeded');
        assert.equal(await only.confirm(), 'succeeded');
        assert.match(await one.unit.page(), /A price shown here is for one/u);
        assert.equal(await one.asks.choose(y.pumps[0]!), 'succeeded');
        assert.equal(await one.asks.choose(y.pumps[1]!, two.line), 'succeeded');
        const lines = [one.unit.line, two.line, three.line];
        const billed = async () => {
          const cents = [];
          for (const line of lines)
            cents.push((await w.charges(line, INVOICE)).map((c) => c.cents));
          return cents;
        };
        await w.clock(from);
        for (const line of lines.slice(0, 2)) await y.handOver(line, 'start');
        assert.equal(await y.pieces(), '1/2');
        await w.clock(to);
        for (const line of lines.slice(0, 2)) await y.handOver(line, 'return');
        assert.equal(await y.pieces(), '3/0');
        assert.match(await y.preview(one.order.id), /Total CAD 540\.00/u);
        for (const press of ['once', 'again']) {
          const said = await w.generate(ORDER, one.order.id);
          if (press === 'once') assert.equal(said, 'succeeded');
          assert.deepEqual(await billed(), [['27000'], ['27000'], []], press);
        }
      },
    );
  }),
);
