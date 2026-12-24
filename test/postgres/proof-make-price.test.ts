// postgres-suite: postgres-328 (estimate 370 s)
/**
 * PROOF-1, SCENARIOS-MAKE.md 3 to 9, 14, 15 and 18: hours, sizes, prices of
 * parts, a section priced or typed, extras, and how long a section takes, on
 * PostgreSQL. Every expected figure is the scenario's own. JOB-RIGHT-1 cured 9
 * and 14: the owner says that a labour type can end, and what stays agreed.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  JOB,
  LABOUR,
  LIBRARY,
  MATERIAL,
  OUTSIDE,
  PART,
  PRICE_STEPS,
  SECTION,
  SIZED,
  STOCK_LIST,
  TASK,
  reads,
} from '../helpers/proof-make-price.js';
import { refusal } from '../helpers/proof-hire-stock.js';
import { withProofWorld, type Json } from '../helpers/proof-world.js';

test('making to order, prices', { timeout: 900_000 }, async (t) => {
  await withProofWorld('proof-make-price', PRICE_STEPS, async (w) => {
    const { fill, shown, lines } = reads(w);
    const customer = await w.party('Alder');
    const job = (name: string) => w.create(JOB, { name }, { customer });
    const section = async (of: string, values: Json) =>
      w.create(SECTION, { name: 'Section', ...values }, { job: of });
    let next = 0;
    const line = (
      type: string,
      parent: string,
      values: Json,
      links: Record<string, string> = {},
    ) =>
      w.create(
        type,
        { line_number: String((next += 1)), ...values },
        { parent, ...links },
      );
    const remove = async (type: string, id: string) =>
      w.tried(`${type}_archive`, await w.onRecord(type, id));
    const money = async (type: string, id: string, name: string) =>
      Number(await shown(type, id, name)).toFixed(2);
    const priceOf = (id: string) => money(SECTION, id, 'section_price');
    const jobPrice = (id: string) => money(JOB, id, 'job_price');
    const gate = await job('Gate');

    await t.test('3 hours and labour price', async () => {
      const s = await section(gate, {});
      const weld = await line(TASK, s, {
        task: 'Weld',
        quantity: '24',
        hours_each: '0.35',
        rate: '62.5',
      });
      const fit = await line(TASK, s, {
        task: 'Fit',
        quantity: '5',
        hours_each: '0.25',
        rate: '47.3',
      });
      const row = async (id: string) => [
        await shown(TASK, id, 'hours'),
        await shown(TASK, id, 'price'),
      ];
      assert.deepEqual(await row(weld), ['8.40', '525.00']);
      assert.deepEqual(await row(fit), ['1.25', '59.13']);
      await w.edit(TASK, weld, { quantity: '0' });
      assert.deepEqual(await row(weld), ['0.00', '0.00']);
      await w.edit(TASK, weld, { quantity: '24' });
      assert.deepEqual(await row(weld), ['8.40', '525.00']);
    });

    // The library section "Rail", its tasks and its material.
    const lib = await w.create(LIBRARY, { name: 'Rail' });
    const list = await w.create(STOCK_LIST, { name: 'Rail' });
    const entry = (values: Json) =>
      line(`${LIBRARY}_lines`, lib, { rate: '62.5', ...values });
    const weld = await entry({ task: 'Weld', per_metre: '0.35' });
    await entry({ task: 'Set-up', fixed_hours: '2' });
    await entry({ task: 'End caps', per_cap: '0.1' });
    const tube = await line(`${STOCK_LIST}_lines`, list, {
      material: 'Tube',
      per_metre: '1.25',
      price_each: '3.2',
    });
    const rail = async () => {
      const s = await w.create(
        SIZED,
        { name: 'Rail', metres: '24', caps: '6', times: '1' },
        { from_the_library: lib, materials_from: list },
      );
      await fill(SIZED, s, 'from_the_library');
      await fill(SIZED, s, 'materials_from');
      return s;
    };
    const cells = async (
      type: string,
      id: string,
      names: readonly string[],
    ) => {
      const rows = await lines(type, id);
      return Promise.all(
        rows.map(async (row) =>
          (
            await Promise.all(
              names.map((name) => shown(type, row.recordId, name)),
            )
          ).join(' '),
        ),
      ).then((all) => all.sort());
    };
    const sized = async (s: string) => [
      ...(await cells(`${SIZED}_lines`, s, ['task', 'hours'])),
      ...(await cells(`${SIZED}_materials`, s, ['quantity', 'price'])),
    ];
    const at24 = ['End caps 0.60', 'Set-up 2.00', 'Weld 8.40'];

    await t.test('4 sizes fill the tasks and materials', async () => {
      const s = await rail();
      assert.deepEqual(await sized(s), [...at24, '30.0000 96.00']);
      await w.edit(SIZED, s, { metres: '26' });
      assert.deepEqual(await sized(s), [
        'End caps 0.60',
        'Set-up 2.00',
        'Weld 9.10',
        '32.5000 104.00',
      ]);
      // Undo: 24 again, and a price typed on a line stays as typed.
      const [material] = await lines(`${SIZED}_materials`, s);
      await w.edit(`${SIZED}_materials`, material!.recordId, {
        price_each: '4',
      });
      await w.edit(SIZED, s, { metres: '24' });
      assert.deepEqual(await sized(s), [...at24, '30.0000 120.00']);
      // Pressed twice by mistake: nothing is added.
      assert.match(
        await refusal(fill(SIZED, s, 'from_the_library')),
        /lineFill\.sourceAlreadyFilled/u,
      );
      // Removed line by line, then the section; the library is untouched.
      for (const type of [`${SIZED}_lines`, `${SIZED}_materials`])
        for (const { recordId } of await lines(type, s))
          assert.equal(await remove(type, recordId), 'succeeded');
      assert.equal(await remove(SIZED, s), 'succeeded');
      assert.equal((await lines(`${LIBRARY}_lines`, lib)).length, 3);
    });

    await t.test('5 prices stay as quoted', async () => {
      const amounts = async (s: string) => [
        ...(await cells(`${SIZED}_lines`, s, ['task', 'price'])).filter((one) =>
          one.startsWith('Weld'),
        ),
        ...(await cells(`${SIZED}_materials`, s, ['price'])),
      ];
      const first = await rail();
      await w.edit(`${LIBRARY}_lines`, weld, { rate: '70' });
      await w.edit(`${STOCK_LIST}_lines`, tube, { price_each: '4' });
      for (const row of await lines(`${SIZED}_lines`, first))
        await w.edit(`${SIZED}_lines`, row.recordId, { note: 'By hand' });
      assert.deepEqual(await amounts(first), ['Weld 525.00', '96.00']);
      const second = await rail();
      assert.deepEqual(await amounts(second), ['Weld 588.00', '120.00']);
      // Undo: the old prices again; the second quote keeps its own.
      await w.edit(`${LIBRARY}_lines`, weld, { rate: '62.5' });
      await w.edit(`${STOCK_LIST}_lines`, tube, { price_each: '3.2' });
      assert.deepEqual(await amounts(await rail()), ['Weld 525.00', '96.00']);
      assert.deepEqual(await amounts(second), ['Weld 588.00', '120.00']);
    });

    await t.test('6 which price a part gets', async () => {
      const part = (cost: string, listed?: string, own?: string) =>
        w.create(PART, {
          name: 'Part',
          cost,
          ...(listed && { list_price: listed }),
          ...(own && { customer_price: own }),
        });
      const latch = await part('10', '16', '18');
      for (const [id, price] of [
        [latch, '18.00'],
        [await part('10', '12'), '15.00'],
        [await part('40', '55'), '55.00'],
        [await part('150'), '150.00'],
        [await part('20'), '30.00'],
        [await part('20.01'), '26.01'],
      ] as const)
        assert.equal(await money(PART, id, 'price'), price);
      await w.edit(PART, latch, { customer_price: null });
      assert.equal(await money(PART, latch, 'price'), '16.00');
    });

    await t.test('7 outside work has its own cost and price', async () => {
      const s = await section(gate, {});
      const both = async () => [
        await priceOf(s),
        await money(SECTION, s, 'outside_cost'),
      ];
      const work = await line(OUTSIDE, s, {
        work: 'Coating',
        cost: '102',
        price: '140',
      });
      assert.deepEqual(await both(), ['140.00', '102.00']);
      await w.edit(OUTSIDE, work, { cost: '110' });
      assert.deepEqual(await both(), ['140.00', '110.00']);
      await w.edit(OUTSIDE, work, { cost: '102', price: '150' });
      assert.deepEqual(await both(), ['150.00', '102.00']);
      assert.equal(await remove(OUTSIDE, work), 'succeeded');
      assert.deepEqual(await both(), ['0.00', '0.00']);
    });

    await t.test('8 a section price, worked out or typed', async () => {
      const two = await job('Two sections');
      const s = await section(two, {});
      await line(TASK, s, {
        task: 'Weld',
        quantity: '24',
        hours_each: '0.35',
        rate: '62.5',
      });
      await line(MATERIAL, s, {
        material: 'Hinge',
        quantity: '2',
        price_each: '45',
      });
      await line(MATERIAL, s, {
        material: 'Tube',
        quantity: '30',
        price_each: '3.2',
      });
      await line(OUTSIDE, s, { work: 'Coating', cost: '102', price: '140' });
      for (const [typed, price] of [
        [undefined, '851.00'],
        ['800', '800.00'],
        ['0', '0.00'],
        [null, '851.00'],
      ] as const) {
        if (typed !== undefined)
          await w.edit(SECTION, s, { typed_price: typed });
        assert.equal(await priceOf(s), price);
      }
      await w.move(SECTION, s, 'include');
      const second = await section(two, { typed_price: '400' });
      await w.move(SECTION, second, 'include');
      assert.equal(await jobPrice(two), '1251.00');
      const said = await remove(SECTION, second);
      t.diagnostic(`8, archiving an included section: ${said}`);
      assert.equal(said, 'succeeded');
      assert.equal(await jobPrice(two), '851.00');
    });

    await t.test('9 a labour type ends without changing old work', async () => {
      const bench = await w.create(LABOUR, { name: 'Bench', rate: '62.5' });
      t.diagnostic(
        `9, a second Bench: ${await refusal(w.create(LABOUR, { name: 'Bench', rate: '70' }))}`,
      );
      assert.notEqual(
        await refusal(w.create(LABOUR, { name: 'Bench', rate: '70' })),
        'done',
      );
      const s = await section(gate, {});
      const use = (task: string) =>
        line(
          TASK,
          s,
          { task, quantity: '24', hours_each: '0.35', rate: '62.5' },
          { labour_type: bench },
        );
      const quoted = await use('Weld');
      const { revision } = await w.world.read(LABOUR, bench);
      const archived = await remove(LABOUR, bench);
      t.diagnostic(`9, archiving a labour type in use: ${archived}`);
      assert.equal(await shown(TASK, quoted, 'price'), '525.00');
      assert.equal(archived, 'succeeded');
      // Nobody can choose it for a new line; the old one is still worked with.
      assert.match(await refusal(use('Grind')), /MODULE_RELATION_VIOLATION/u);
      await w.edit(TASK, quoted, { quantity: '48' });
      assert.equal(await shown(TASK, quoted, 'price'), '1050.00');
      assert.match(await w.page(SECTION, s), /Bench/u);
      await w.edit(TASK, quoted, { quantity: '24' });
      // A line taken off by mistake comes back with it.
      const stood = await w.revision(TASK, quoted);
      assert.equal(await remove(TASK, quoted), 'succeeded');
      assert.equal(
        await w.tried(`${TASK}_restore`, {
          recordId: quoted,
          expectedRevision: stood + 1,
        }),
        'succeeded',
      );
      assert.equal(await shown(TASK, quoted, 'price'), '525.00');
      assert.equal(
        await w.tried(`${LABOUR}_restore`, {
          recordId: bench,
          expectedRevision: revision + 1,
        }),
        'succeeded',
      );
      await use('Grind');
    });

    const agreed = async () => {
      const id = await job('Agreed');
      const north = await section(id, { typed_price: '10000' });
      await w.move(SECTION, north, 'include');
      await w.move(JOB, id, 'agree');
      return { id, north };
    };
    await t.test('15 an extra is asked, approved or declined', async () => {
      const { id } = await agreed();
      const extra = await section(id, { typed_price: '700' });
      for (const [move, price] of [
        ['ask', '10000.00'],
        ['approve', '10700.00'],
        ['back_to_waiting', '10000.00'],
        ['decline', '10000.00'],
        ['ask_again', '10000.00'],
        ['approve', '10700.00'],
      ] as const) {
        await w.move(SECTION, extra, move);
        assert.equal(await jobPrice(id), price, move);
      }
    });

    await t.test('14 what was agreed is locked', async () => {
      const { id, north } = await agreed();
      const said = {
        price: await refusal(w.edit(SECTION, north, { typed_price: '9000' })),
        ordinary: await refusal(
          (async () =>
            w.move(
              SECTION,
              await section(id, { typed_price: '1' }),
              'include',
            ))(),
        ),
      };
      t.diagnostic(`14: ${JSON.stringify(said)}`);
      assert.notEqual(said.price, 'done');
      assert.match(said.ordinary, /MODULE_/u);
      assert.equal(await jobPrice(id), '10000.00');
      // Undo: back to a quote.
      await w.move(JOB, id, 'back_to_quote');
      await w.move(SECTION, await section(id, { typed_price: '1' }), 'include');
      assert.equal(await jobPrice(id), '10001.00');
    });
    await t.test('14 an agreed section cannot be removed', async () => {
      const { id, north } = await agreed();
      const task = await refusal(
        line(TASK, north, {
          task: 'Weld',
          quantity: '1',
          hours_each: '1',
          rate: '1',
        }),
      );
      const said = await remove(SECTION, north);
      t.diagnostic(`14, archiving an agreed section: ${said}`);
      for (const one of [said, task])
        assert.match(one, /MODULE_RECORD_KEPT.*stays as it was agreed/su);
      assert.equal(await jobPrice(id), '10000.00');
      // Undo: a quote again, and it can be taken off.
      await w.move(JOB, id, 'back_to_quote');
      assert.equal(await remove(SECTION, north), 'succeeded');
      assert.equal(await jobPrice(id), '0.00');
    });

    await t.test('18 how long a section takes', async () => {
      const days = async (s: string) => Number(await shown(SECTION, s, 'days'));
      for (const [hours, people, aDay, typed, expected] of [
        ['26', '2', '8', null, 2],
        ['3', '1', '8', null, 1],
        ['30', '2', '7.5', null, 2],
        ['26', '2', '8', '5', 5],
      ] as const) {
        const s = await section(gate, {
          people,
          hours_a_day: aDay,
          ...(typed && { typed_days: typed }),
        });
        await line(TASK, s, {
          task: 'Work',
          quantity: '1',
          hours_each: hours,
          rate: '1',
        });
        assert.equal(await days(s), expected);
        if (!typed) continue;
        await w.edit(SECTION, s, { typed_days: null });
        assert.equal(await days(s), 2);
      }
    });
  });
});
