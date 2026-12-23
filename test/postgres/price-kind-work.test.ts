// postgres-suite: postgres-302 (estimate 200 s)
/**
 * PRICE-KIND-1, the second trade on PostgreSQL: a planned visit of an hour of
 * work, billed for its agreed hours at the price of its kind of work, which is
 * a link of the visit itself; nothing is booked and nothing goes out. (Hours
 * people clock are billed by another road, which reads a rate from a linked
 * record already.) Then what must never happen to money: two people at once,
 * the same press twice, a price for another company or another record, and a
 * release from before.
 *
 * Visits and trades are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  cents,
  confirm,
  enter,
  named,
  percentOff,
  publish,
  PUMPS,
  SMALL,
} from '../helpers/price-kind.js';
import {
  controls,
  DAY,
  HOUR,
  VISITS,
  withHires,
  words,
} from '../helpers/rate-hires.js';

const NS = 'northstar.app:';
const RULE = { ...PUMPS, later: true } as const;
/** `types[0]` brings the invoice, so it is never the later rule. */
const FIRST = {
  ...PUMPS,
  local: 'custom_tool_hires',
  label: 'Tool hires',
  tools: 'Tools',
  kinds: 'Shapes',
  rule: 'Tool rates',
} as const;

test(
  'PRICE-KIND-1: an hour of work by its kind; once, for one company and one record, whoever presses',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'price-kind-work',
      [FIRST, RULE],
      false,
      async (world) => {
        const { hire, pool, world: ops, customer } = world;
        const visit = async (kind: string, hours: number, party?: string) =>
          hire(VISITS, '2026-05-04T09:00', hours / 24, party, {
            [`${NS}relation.${VISITS.local}_kind_of_work`]: kind,
          });
        const electrical = await named(world, 'work', 'Electrical work');
        const painting = await named(world, 'work', 'Painting');

        await t.test(
          'an hour costs what its kind of work costs, and the line names it',
          async () => {
            const first = await visit(electrical, 3);
            await publish(first, 'group', ['85.00']);
            await publish(await visit(painting, 3), 'group', ['40.00']);
            await first.elapsed(DAY);
            const shown = await first.generate();
            assert.match(shown, /Price for Electrical work\./u);
            assert.deepEqual(await cents(first), ['25500']);
            assert.deepEqual(await first.reasons(), [
              'Price for Electrical work.',
            ]);
            const second = await visit(painting, 5);
            await second.generate();
            assert.deepEqual(await cents(second), ['20000']);
          },
        );

        await t.test(
          'a customer’s own hour, and ten per cent off one visit',
          async () => {
            const party = await customer('Regular');
            const own = await visit(electrical, 2, party);
            await publish(own, 'customerGroup', ['75.00']);
            await own.generate();
            assert.deepEqual(await cents(own), ['15000']);
            const off = await visit(electrical, 2);
            await confirm(off, await percentOff(off, '12.5'));
            await off.generate();
            assert.deepEqual(await cents(off), ['14876'], '74.38 x 2');
          },
        );

        await t.test(
          'the same press twice publishes one price; the same charge pressed twice bills once',
          async () => {
            const on = await visit(electrical, 1);
            const shown = await enter(on, 'record', ['10.00']);
            const form = controls(shown.html, 'confirmationGrant');
            const sent = await Promise.all([on.post(form), on.post(form)]);
            assert.ok(sent.some(({ status }) => status === 303));
            const again = await on.post(form);
            assert.ok([303, 422, 503].includes(again.status));
            const { rows } = await pool.query<{ n: number }>(
              `SELECT count(*)::int AS n FROM platform.billing_rate_tables
                WHERE selector->>'recordId'=$1`,
              [on.recordId],
            );
            assert.equal(rows[0]!.n, 1, 'one press published twice');
            const { press } = await on.prepare();
            await Promise.all([press(), press()]);
            assert.deepEqual(await cents(on), ['1000']);
          },
        );

        await t.test(
          'two people at once: a price published after the review stops the confirmation, and a bill made meanwhile keeps its price',
          async () => {
            const on = await visit(electrical, 1);
            const shown = await percentOff(on, '10');
            assert.match(words(shown.html), /which is CAD 76\.50 per hour/u);
            const other = await visit(electrical, 1);
            await publish(other, 'group', ['90.00']);
            const late = await on.post(
              controls(shown.html, 'confirmationGrant'),
            );
            assert.equal(late.status, 422, words(late.html));
            assert.match(words(late.html), /published since this review/u);
            // Billed and issued in between: the reviewed price would reach
            // billed time, so the database refuses it and says what to do.
            const billed = await visit(painting, 1);
            const review = await enter(billed, 'record', ['1.00']);
            await billed.generate();
            await billed.issue();
            const refused = await billed.post(
              controls(review.html, 'confirmationGrant'),
            );
            assert.notEqual(refused.status, 303, 'a price for billed time');
            // Past the page, the database itself refuses the reviewed price.
            const past = await ops
              .invoke('custom_visits_work_rate_billing_override', {
                recordId: billed.recordId,
                expectedRevision: (
                  await ops.read(VISITS.local, billed.recordId)
                ).revision,
              })
              .then(
                (r) => r.outcome,
                (error: unknown) => String(error),
              );
            assert.match(
              past,
              /billed time keeps its price/u,
              'a price for billed time was published',
            );
            assert.deepEqual(await cents(billed), ['4000']);
          },
        );

        await t.test(
          'the database refuses a price for another record, another company, something this rule does not price, and by the wrong action',
          async () => {
            const on = await visit(electrical, 1);
            const elsewhere = await visit(electrical, 1);
            const field = `${NS}field.${VISITS.local}_work_rate_billing_proposal`;
            const good = await enter(on, 'record', ['33.00']);
            assert.equal(good.status, 200);
            const stored = JSON.parse(
              String((await ops.read(VISITS.local, on.recordId)).values[field]),
            ) as Record<string, unknown>;
            const send = async (
              action: 'publish' | 'override',
              change: Record<string, unknown>,
            ) => {
              const edited = await ops.invoke(`${VISITS.local}_update`, {
                recordId: on.recordId,
                expectedRevision: (await ops.read(VISITS.local, on.recordId))
                  .revision,
                patch: {
                  [field]: JSON.stringify({
                    ...stored,
                    version: randomUUID(),
                    ...change,
                  }),
                },
              });
              assert.equal(edited.outcome, 'succeeded');
              return ops
                .invoke(`custom_visits_work_rate_billing_${action}`, {
                  recordId: on.recordId,
                  expectedRevision: edited.readBack!.revision,
                })
                .then(
                  (r) => r.outcome,
                  (error: unknown) => String(error),
                );
            };
            const { agreedFor, ...plain } = stored;
            assert.ok(agreedFor);
            const kind = { kind: 'group', groupId: painting };
            const count = async () =>
              (
                await pool.query<{ n: number }>(
                  'SELECT count(*)::int AS n FROM platform.billing_rate_tables',
                )
              ).rows[0]!.n;
            const before = await count();
            const forged = { agreedFor: undefined };
            for (const [action, change, why] of [
              [
                'override',
                { selector: { kind: 'record', recordId: elsewhere.recordId } },
                'another record’s price',
              ],
              [
                'override',
                { ...forged, selector: kind },
                'a price for everyone by the action for one customer',
              ],
              [
                'publish',
                {
                  ...forged,
                  selector: { kind: 'group', groupId: randomUUID() },
                },
                'a kind that is no record of this company',
              ],
              [
                'publish',
                {
                  ...forged,
                  selector: { kind: 'item', itemId: electrical },
                },
                'something this rule does not price by',
              ],
              [
                'override',
                {
                  ...forged,
                  selector: { kind: 'customer', customerId: randomUUID() },
                },
                'a customer’s price for everything',
              ],
            ] as const)
              assert.notEqual(await send(action, change), 'succeeded', why);
            assert.equal(await count(), before, 'a refused price was stored');
            assert.ok(plain);
            assert.equal(
              await send('publish', { ...forged, selector: kind }),
              'succeeded',
            );
          },
        );

        await t.test(
          'a unit of another company is never priced, and the reads that know only the customer refuse such a rule',
          async () => {
            const { rows } = await pool.query<{ src: string }>(
              `SELECT p.prosrc AS src FROM pg_proc p WHERE p.proname IN ('billing_quote_terms','billing_quote_terms_page')`,
            );
            assert.equal(rows.length, 2);
            for (const { src } of rows)
              assert.match(src, /BILLING_TERMS_PRICED_BY/u);
            const on = await visit(electrical, 1);
            const other = randomUUID();
            await pool.query(
              `DO $$ DECLARE tab text; BEGIN
                 FOR tab IN SELECT table_name FROM information_schema.columns
                   WHERE table_schema='north_star_module' AND column_name='legal_entity_id' LOOP
                   EXECUTE format('ALTER TABLE north_star_module.%I DISABLE TRIGGER ALL',tab);
                   EXECUTE format('UPDATE north_star_module.%I SET legal_entity_id=''${other}'' WHERE record_id=''${on.recordId}''',tab);
                   EXECUTE format('ALTER TABLE north_star_module.%I ENABLE TRIGGER ALL',tab);
                 END LOOP; END $$`,
            );
            assert.doesNotMatch(await on.get(true), /85\.00|90\.00/u);
          },
        );

        await t.test(
          'the rule rolled back and made again: the older release reads none of the new prices, and the same rule has them again',
          async () => {
            const kind = await named(world, 'kinds', 'Small pumps');
            const on = await hire(RULE, '2026-05-04T09:00', 3);
            on.next.kind = kind;
            on.next.booking = await on.book();
            await publish(on, 'group', SMALL);
            const count = async () =>
              (
                await pool.query<{ n: number }>(
                  `SELECT count(*)::int AS n FROM platform.billing_rate_tables WHERE selector->>'groupId'=$1`,
                  [kind],
                )
              ).rows[0]!.n;
            assert.equal(await count(), 1);
            await world.remake([FIRST, RULE]);
            assert.equal(await count(), 1, 'a published price was lost');
            await on.out(2 * DAY + HOUR);
            await on.generate();
            assert.deepEqual(await cents(on), ['27000']);
          },
        );
      },
      { visits: true },
    );
  },
);
