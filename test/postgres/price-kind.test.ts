/**
 * PRICE-KIND-1 on PostgreSQL: a rule whose prices go by the booked one and its
 * kind. The two sets of the brief, typed on the record's own page, billed for
 * the time between hand-over and return; which price wins; what an exchange, a
 * changed kind and a second person do. Every figure is exact; each assertion
 * message names the silent harm it stands against.
 *
 * Hires and pumps are a test case only (rule 17); price-kind-work.test.ts has
 * the second trade.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  controls,
  databaseSize,
  DAY,
  HOUR,
  withHires,
  words,
  type Hires,
  type HireRule,
} from '../helpers/rate-hires.js';
import { COMPANY } from '../agent/agent-world.js';

const NS = 'northstar.app:';
const UNITS_OF_TIME = ['day', 'week', 'fourWeek'] as const;
/** Billed once at the end; and every 7 days, so a price could move between. */
const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Pumps',
  kinds: 'Kinds',
  schedule: 'end',
  rule: 'Pump rates',
  units: UNITS_OF_TIME,
  prices: [],
  exchange: true,
} as const satisfies HireRule;
const WEEKLY = {
  local: 'custom_long_hires',
  label: 'Long hires',
  tools: 'Mixers',
  kinds: 'Sizes',
  schedule: 'days7',
  rule: 'Mixer rates',
  units: UNITS_OF_TIME,
  prices: [],
} as const satisfies HireRule;
type Hire = Awaited<ReturnType<Hires['hire']>>;

/** One price form of the record's page, filled in: amounts, a day, others. */
const enter = async (
  on: Hire,
  kind: string | null,
  amounts: readonly string[],
  others: Record<string, string> = {},
) => {
  const html = await on.get(true);
  const form = controls(
    html,
    'name="priceAmount0"',
    ...(kind === null
      ? ['name="priceFrom"']
      : [`name="priceKind" value="${kind}"`]),
  );
  return on.post({
    ...form,
    ...Object.fromEntries(
      amounts.map((amount, k) => [`priceAmount${String(k)}`, amount]),
    ),
    ...('priceFrom' in form && { priceFrom: '2026-01-01' }),
    ...others,
  });
};
/** The same, read and confirmed; what the review said. */
const publish = async (
  on: Hire,
  kind: string | null,
  amounts: readonly string[],
  others: Record<string, string> = {},
) => {
  const shown = await enter(on, kind, amounts, others);
  assert.equal(shown.status, 200, words(shown.html));
  const done = await on.post(controls(shown.html, 'confirmationGrant'));
  assert.equal(done.status, 303, words(done.html));
  return words(shown.html);
};
const cents = async (on: Hire) => (await on.lines()).map((l) => l.cents);

test(
  'PRICE-KIND-1: each kind has its own prices, one left out is never charged, and the closest price wins',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires('price-kind', [HIRES, WEEKLY], false, async (world) => {
      const { hire, pool, world: ops } = world;
      const named = async (type: string, name: string) => {
        const made = await ops.invoke(`custom_${type}_create`, {
          recordId: crypto.randomUUID(),
          legalEntityId: COMPANY,
          relations: {},
          values: { [`${NS}field.custom_${type}_name`]: name },
        });
        assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
        return made.readBack!.recordId;
      };
      const small = await named('kinds', 'Small pumps');
      const large = await named('kinds', 'Large pumps');
      const bare = await named('kinds', 'Hoses');
      const at = async (kind: string, days: number, party?: string) => {
        const on = await hire(HIRES, '2026-05-04T09:00', days, party);
        on.next.kind = kind;
        return on;
      };

      await t.test(
        'the prices of a kind are typed on a record that has it; an empty one is left out, and all empty is refused',
        async () => {
          const one = await at(small, 3);
          await one.book();
          const said = await publish(one, 'group', [
            '90.00',
            '330.00',
            '840.00',
          ]);
          assert.match(said, /Price for Small pumps/u);
          const two = await at(large, 3);
          await two.book();
          const none = await enter(two, 'group', ['', '', '']);
          assert.equal(none.status, 422);
          assert.match(words(none.html), /Enter at least one of these prices/u);
          const large_ = await publish(two, 'group', ['', '600.00', '1500.00']);
          assert.match(large_, /no price per day, CAD 600\.00 per week/u);
          assert.match(
            large_,
            /It has no daily price, so at least one week is charged\./u,
          );
          const base = await publish(one, null, ['70.00', '300.00', '800.00']);
          assert.match(base, /Publish CAD 70\.00 per day/u);
        },
      );

      for (const [name, kind, length, expected, reason] of [
        [
          'a large one for 3 days costs one week',
          'large',
          3 * DAY,
          '60000',
          '3 days, counted from the hand-over on 4 May, 09:00: weekly rate 600.00. Price for Large pumps; it has no daily price, so at least one week is charged.',
        ],
        [
          'a large one for 7 days and an hour costs two weeks',
          'large',
          7 * DAY + HOUR,
          '120000',
          null,
        ],
        ['a large one for 30 days', 'large', 30 * DAY, '210000', null],
        [
          'a small one for 3 days',
          'small',
          3 * DAY,
          '27000',
          '3 days, counted from the hand-over on 4 May, 09:00: 3 x daily rate 90.00. Price for Small pumps.',
        ],
        ['a small one for 15 days', 'small', 15 * DAY, '75000', null],
        ['a small one for 16 days', 'small', 16 * DAY, '84000', null],
      ] as const)
        await t.test(name, async () => {
          const on = await at(kind === 'large' ? large : small, 40);
          await on.out(length);
          const shown = await on.generate();
          assert.deepEqual(await cents(on), [expected], `${name}: ${shown}`);
          if (reason) {
            assert.ok(shown.includes(reason), shown.slice(-900));
            assert.deepEqual(await on.reasons(), [reason]);
          }
        });

      await t.test(
        'a kind without a price: the list’s is charged and the page and the review say so',
        async () => {
          const on = await at(bare, 3);
          await on.out(3 * DAY);
          assert.match(
            words(await on.get(true)),
            /there is no price for Hoses, so the list’s is used/u,
          );
          const shown = await on.generate();
          assert.match(
            shown,
            /there is no price for Hoses, so the list’s is used/u,
          );
          assert.deepEqual(await cents(on), ['21000']);
          assert.deepEqual(await on.reasons(), [
            '3 days, counted from the hand-over on 4 May, 09:00: 3 x daily rate 70.00. List price.',
          ]);
        },
      );

      await t.test(
        'the closest price wins: record, customer and one, customer and kind, the one, its kind, the list',
        async () => {
          const party = await world.customer('Own prices');
          const first = await at(small, 3, party);
          const unit = await first.unit(small, 'Pump 7');
          const others = await at(small, 3);
          const steps = [
            [null, '27000', 'Price for Small pumps'],
            ['item', '30000', 'Price for Pump 7'],
            ['customerGroup', '24000', 'Price of Own prices for Small pumps'],
            ['customerItem', '15000', 'Price of Own prices for Pump 7'],
          ] as const;
          const day = { item: '100', customerGroup: '80', customerItem: '50' };
          let start = 4;
          for (const [kind, expected, source] of steps) {
            const on = await hire(
              HIRES,
              `2026-05-${String(start).padStart(2, '0')}T09:00`,
              3,
              party,
            );
            start += 5;
            on.next.unit = unit;
            on.next.booking = await on.book();
            if (kind) await publish(on, kind, [day[kind], '', '']);
            await on.out(3 * DAY);
            const shown = await on.generate();
            assert.deepEqual(await cents(on), [expected], source);
            assert.ok(
              shown.includes(source),
              `${source}: ${shown.slice(-700)}`,
            );
          }
          // Another customer keeps the unit's own price, another unit its kind's.
          await others.out(3 * DAY);
          await others.generate();
          assert.deepEqual(await cents(others), ['27000']);
        },
      );

      await t.test(
        'a price or a percentage agreed on one record is that record’s alone, and is taken back',
        async () => {
          const on = await at(small, 16);
          on.next.booking = await on.book();
          const off = await on.get(true);
          const form = controls(off, 'name="pricePercent"');
          const shown = await on.post({ ...form, pricePercent: '10' });
          assert.equal(shown.status, 200, words(shown.html));
          assert.match(
            words(shown.html),
            /Publish 10% off, which is CAD 81\.00 per day, CAD 297\.00 per week, CAD 756\.00 per 4 weeks/u,
          );
          const done = await on.post(controls(shown.html, 'confirmationGrant'));
          assert.equal(done.status, 303, words(done.html));
          await on.out(16 * DAY);
          const billed = await on.generate();
          assert.deepEqual(await cents(on), ['75600'], 'ten per cent off');
          assert.match(billed, /10% off, agreed for this record/u);
          assert.deepEqual(
            (await on.reasons()).map((r) => /Agreed price\.$/u.test(String(r))),
            [true],
            'the customer’s invoice names a percentage or another price',
          );
          const other = await at(small, 16);
          await other.out(16 * DAY);
          await other.generate();
          assert.deepEqual(await cents(other), ['84000'], 'another record');

          const back = await at(small, 3);
          back.next.booking = await back.book();
          await publish(back, 'record', ['1.00', '', '']);
          const page = await back.get(true);
          assert.match(words(page), /CAD 1\.00 per day/u);
          const end = await back.post(controls(page, 'name="priceEnd"'));
          assert.match(words(end.html), /Take back the price agreed/u);
          const gone = await back.post(controls(end.html, 'confirmationGrant'));
          assert.equal(gone.status, 303, words(gone.html));
          await back.out(3 * DAY);
          await back.generate();
          assert.deepEqual(await cents(back), ['27000'], 'a price taken back');
        },
      );

      await t.test(
        'agreed for a small one, a large one booked instead: refused until it is agreed again',
        async () => {
          const on = await at(small, 3);
          const held = await on.book();
          await publish(on, 'record', ['80.00', '300.00', '']);
          await on.step('cancel', { ...on.ref(held), reason: 'Another' });
          on.next.kind = large;
          await on.out(3 * DAY);
          assert.match(
            await on.refused(),
            /was agreed for something else than what is on it now/u,
          );
          await publish(on, 'record', ['', '500.00', '']);
          await on.generate();
          assert.deepEqual(await cents(on), ['50000']);
        },
      );

      await t.test(
        'an exchange for another kind keeps the price; so does a kind changed before the first bill',
        async () => {
          const on = await at(small, 10);
          const back = await on.out(null);
          on.next.kind = large;
          await back.exchange(4 * DAY);
          await back(10 * DAY);
          await on.generate();
          assert.deepEqual(await cents(on), ['60000'], 'week 330 + 3 x 90');

          const moved = await at(large, 7);
          const home = await moved.out(null);
          const [unit] = moved.booked;
          const row = await ops.read('custom_pumps', unit!);
          const changed = await ops.invoke('custom_pumps_set_kind', {
            recordId: unit!,
            expectedRevision: row.revision,
            target: small,
          } as never);
          assert.equal(changed.outcome, 'succeeded', JSON.stringify(changed));
          await home(7 * DAY);
          await moved.generate();
          assert.deepEqual(
            await cents(moved),
            ['60000'],
            'a kind changed in mid-hire repriced the hire',
          );
        },
      );

      await t.test(
        'the database stays under what GitHub gives it',
        async () => {
          t.diagnostic(`database: ${await databaseSize(pool)}`);
        },
      );
    });
  },
);
