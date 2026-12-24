// postgres-suite: postgres-356 (estimate 200 s)
/**
 * LOOKUP-KEEP-1 on PostgreSQL: set up by the drafts of Customize, saved,
 * approved and made live. A job starts at its customer's hourly price, may be
 * typed over, and stays; a part sells at its cost with the owner's own
 * mark-up. Exact amounts throughout.
 *
 * Jobs, customers and parts are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  BANDS,
  CALLS,
  DOOR_STEPS,
  ENQUIRIES,
  field,
  HOURLY,
  JOBS,
  MATERIALS,
  PARTS,
  relation,
  STARTING_RULES,
  STARTING_SETUP,
} from '../helpers/starting-values-fixture.js';
import { startingWorld } from '../helpers/starting-values-world.js';
import { refusal } from '../helpers/proof-hire-stock.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { withProofWorld } from '../helpers/proof-world.js';

const FROM = 'Hourly price of Customer';

test('a field that starts from a linked record', { timeout: 900_000 }, (t) =>
  withProofWorld(
    'starting-values',
    [...STARTING_SETUP, ...DOOR_STEPS],
    async (w) => {
      const s = startingWorld(w);
      const agreed = await s.customer('Agreed', '85.00');
      const plain = await s.customer('Plain');
      const oldPriced = await s.job({ hourly_price: '70.00' }, agreed);
      const oldEmpty = await s.job({}, agreed);

      for (const rule of STARTING_RULES) await w.ship([rule]);

      await t.test(
        '85.00 for one customer, 95.00 for another, exact',
        async () => {
          assert.deepEqual(await s.hourly(await s.job({}, agreed)), [
            '85.00',
            '85.00',
            FROM,
          ]);
          assert.deepEqual(await s.hourly(await s.job({}, plain)), [
            '95.00',
            '95.00',
            'Set amount',
          ]);
          const free = await s.customer('Free', '0.00');
          assert.deepEqual(await s.hourly(await s.job({}, free)), [
            '0.00',
            '0.00',
            FROM,
          ]);
        },
      );

      await t.test('80.00 typed over it stays 80.00', async () => {
        const typed = await s.job({ hourly_price: '80.00' }, agreed);
        const over = ['80.00', '85.00', `Typed over: ${FROM}`];
        assert.deepEqual(await s.hourly(typed), over);
        await s.edit(JOBS, typed, { note: 'Called back' });
        assert.deepEqual(await s.hourly(typed), over);
        const later = await s.job({}, agreed);
        await s.edit(JOBS, later, { hourly_price: '80' });
        assert.deepEqual(await s.hourly(later), over);
        // The looked-up amount typed back in is the looked-up amount again.
        await s.edit(JOBS, later, { hourly_price: '85.00' });
        assert.deepEqual(await s.hourly(later), ['85.00', '85.00', FROM]);
      });

      await t.test('a later price changes no saved job', async () => {
        const kept = await s.job({ hours: '3' }, agreed);
        const typed = await s.job({ hourly_price: '80' }, agreed);
        await s.priceOf(agreed, '90.00');
        await s.edit(JOBS, kept, { note: 'Later', hours: '4' });
        await s.edit(JOBS, kept, { note: 'Again', hourly_price: '85' });
        assert.deepEqual(await s.hourly(kept), ['85.00', '85.00', FROM]);
        const { values } = await w.world.read(JOBS, kept);
        assert.equal(Number(values[field(`${JOBS}_labour`)]), 340);
        assert.equal((await s.hourly(typed))[0], '80.00');
        assert.equal((await s.hourly(await s.job({}, agreed)))[0], '90.00');
        // Emptied by a person: it is looked up again, as of now, and says so.
        await s.edit(JOBS, typed, { hourly_price: null });
        assert.deepEqual(await s.hourly(typed), ['90.00', '90.00', FROM]);
        await s.priceOf(agreed, '85.00');
      });

      await t.test('records from before the rule', async () => {
        assert.deepEqual(await s.hourly(oldPriced), ['70.00', null, null]);
        await s.edit(JOBS, oldPriced, { note: 'Old' });
        assert.equal((await s.hourly(oldPriced))[0], '70.00');
        assert.equal((await s.hourly(oldEmpty))[0], null);
        await s.edit(JOBS, oldEmpty, { note: 'Old' });
        assert.deepEqual(await s.hourly(oldEmpty), ['85.00', '85.00', FROM]);
      });

      await t.test('nobody writes the evidence', async () => {
        const forged = {
          [field(`${JOBS}_hourly_price_looked_up`)]: '1',
          [field(`${JOBS}_hourly_price_comes_from`)]: 'The boss said so',
        };
        const recordId = randomUUID();
        const create = await w.tried(`${JOBS}_create`, {
          recordId,
          legalEntityId: COMPANY,
          values: { [field(`${JOBS}_name`)]: 'Forged', ...forged },
          relations: { [relation(`${JOBS}_customer`)]: agreed },
        });
        // Both are saved, without what only the server writes.
        assert.equal(create, 'succeeded');
        assert.deepEqual(await s.hourly(recordId), ['85.00', '85.00', FROM]);
        const made = await s.job({}, agreed);
        const edit = await w.tried(`${JOBS}_update`, {
          ...(await w.onRecord(JOBS, made)),
          patch: { ...forged, [field(`${JOBS}_note`)]: 'Forged' },
        });
        assert.equal(edit, 'succeeded');
        assert.deepEqual(await s.hourly(made), ['85.00', '85.00', FROM]);
      });

      await t.test('the mark-up of the owner’s own table', async () => {
        const upTo50 = await s.band('60', '50.00');
        const above = await s.band('35');
        const cheap = await s.material('20.00');
        const dear = await s.material('100.00');
        const listed = await s.material('100.00', '140.00');
        const under = await s.material('100.00', '120.00');
        const on = await s.job({}, plain);
        const [a, b, c, d] = [
          await s.part(on, cheap),
          await s.part(on, dear),
          await s.part(on, listed),
          await s.part(on, under),
        ];
        assert.deepEqual(await s.selling(a), [
          '32.00',
          '32.00',
          'Cost of Material 20.00 plus 60 %',
        ]);
        assert.deepEqual(await s.selling(b), [
          '135.00',
          '135.00',
          'Cost of Material 100.00 plus 35 %',
        ]);
        assert.deepEqual(await s.selling(c), [
          '140.00',
          '140.00',
          'List price of Material',
        ]);
        assert.equal((await s.selling(d))[0], '135.00');
        const edge = await s.part(on, await s.material('50.00'));
        assert.equal((await s.selling(edge))[0], '80.00');
        const past = await s.part(on, await s.material('50.01'));
        assert.equal((await s.selling(past))[0], '67.51');
        const { values } = await w.world.read(JOBS, on);
        assert.equal(Number(values[field(`${JOBS}_parts_total`)]), 589.51);

        // New bands and a new cost change no line that is there.
        await s.edit(BANDS, upTo50, { percent: '10' });
        await s.edit(BANDS, above, { percent: '5' });
        await s.edit(MATERIALS, cheap, { cost: '30.00' });
        await s.edit(PARTS, a, { task: 'Fit twice' });
        assert.equal((await s.selling(a))[0], '32.00');
        assert.equal((await s.selling(b))[0], '135.00');
        const next = await s.part(on, cheap);
        assert.equal((await s.selling(next))[0], '33.00');

        // Two rows for one cost: refused, unless a person gives the amount.
        const twin = await s.band('99', '50');
        const says = await refusal(s.part(on, cheap));
        assert.match(
          says,
          /MODULE_STARTING_VALUE_REFUSED.*Two records of “Markups” have the same “Cost up to”/su,
        );
        assert.doesNotMatch(says, /30(?:\.0+)?\b/u);
        const typed = await s.part(on, cheap, { selling_price: '41.00' });
        assert.deepEqual(await s.selling(typed), ['41.00', null, 'Typed']);
        await w.press(`${BANDS}_archive`, await w.onRecord(BANDS, twin));
        assert.equal((await s.selling(await s.part(on, cheap)))[0], '33.00');

        // No row covers it: empty, and it says so.
        await w.press(`${BANDS}_archive`, await w.onRecord(BANDS, above));
        const none = await s.part(on, dear);
        assert.deepEqual(await s.selling(none), [
          null,
          null,
          'No record of “Markups” covers it',
        ]);
      });

      await t.test(
        'a button, a step and the assistant fill it in the same way',
        async () => {
          const enquiry = await w.create(
            ENQUIRIES,
            { name: 'Pump' },
            { customer: agreed },
          );
          const calls = async () =>
            (await w.world.list(`northstar.app:query.${CALLS}_list`)).map(
              ({ recordId }) => recordId,
            );
          const made = async (press: () => Promise<unknown>) => {
            const before = await calls();
            await press();
            const added = (await calls()).filter((id) => !before.includes(id));
            assert.equal(added.length, 1);
            return s.shown(CALLS, added[0]!, 'hourly_price');
          };
          const looked = ['85.00', '85.00', FROM];
          assert.deepEqual(
            await made(async () =>
              w.press(
                `${ENQUIRIES}_calls_generate`,
                await w.onRecord(ENQUIRIES, enquiry),
              ),
            ),
            looked,
          );
          assert.deepEqual(
            await made(() => w.move(ENQUIRIES, enquiry, 'accept')),
            looked,
          );
          // An action that asks for the price: what it says stays true.
          const price = field(`${CALLS}_hourly_price`);
          for (const [asked, basis] of [
            ['80', `Typed over: ${FROM}`],
            ['85', FROM],
          ] as const) {
            const call = await w.create(
              CALLS,
              { name: 'Asked' },
              { customer: agreed },
            );
            await w.move(CALLS, call, 'set_price', { [price]: asked });
            assert.deepEqual(await s.shown(CALLS, call, 'hourly_price'), [
              `${asked}.00`,
              '85.00',
              basis,
            ]);
          }
          const recordId = randomUUID();
          const { runtime } = w.app;
          await runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              runtime.operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: `northstar.app:operation.${JOBS}_create`,
                  input: {
                    recordId,
                    legalEntityId: COMPANY,
                    values: { [field(`${JOBS}_name`)]: 'By the assistant' },
                    relations: { [relation(`${JOBS}_customer`)]: agreed },
                  },
                  idempotencyKey: randomUUID(),
                  confirmationGrant: null,
                },
                runtime.operationMediation.issueInvocation(view, 'AGENT'),
              ),
          );
          assert.deepEqual(await s.hourly(recordId), looked);
        },
      );

      await t.test('the same press twice makes one job', async () => {
        const recordId = randomUUID();
        const input = {
          recordId,
          legalEntityId: COMPANY,
          values: { [field(`${JOBS}_name`)]: 'Once' },
          relations: { [relation(`${JOBS}_customer`)]: agreed },
        };
        const first = await w.tried(`${JOBS}_create`, input);
        assert.equal(first, 'succeeded');
        const second = await refusal(w.press(`${JOBS}_create`, input));
        assert.doesNotMatch(second, /^succeeded$/u);
        assert.equal((await s.hourly(recordId))[0], '85.00');
      });

      await t.test(
        'two people at once: one price or the other, with its evidence',
        async () => {
          for (let round = 0; round < 4; round += 1) {
            await s.priceOf(agreed, '85.00');
            const [made] = await Promise.all([
              s.job({}, agreed),
              s.priceOf(agreed, '90.00'),
            ]);
            const [value, kept, from] = await s.hourly(made);
            assert.ok(value === '85.00' || value === '90.00', String(value));
            assert.equal(kept, value);
            assert.equal(from, FROM);
          }
          // Two edits of one job at one revision: one of them stands.
          const one = await s.job({}, agreed);
          const at = await w.onRecord(JOBS, one);
          const answers = await Promise.all(
            ['80', '81'].map((price) =>
              w.tried(`${JOBS}_update`, { ...at, patch: { [HOURLY]: price } }),
            ),
          );
          assert.equal(answers.filter((a) => a === 'succeeded').length, 1);
          assert.match(String((await s.hourly(one))[0]), /^8[01]\.00$/u);
          await s.priceOf(agreed, '85.00');
        },
      );

      await t.test(
        'back to the release before, and it is as it was',
        async () => {
          const typed = await s.job({ hourly_price: '80' }, agreed);
          const looked = await s.job({}, agreed);
          await w.service.rollback();
          const read = async (id: string) =>
            Number((await w.world.read(JOBS, id)).values[HOURLY]);
          assert.equal(await read(typed), 80);
          assert.equal(await read(looked), 85);
          const bare = await s.job({}, agreed);
          assert.equal(
            (await w.world.read(JOBS, bare)).values[HOURLY] ?? null,
            null,
          );
          await s.edit(JOBS, looked, { note: 'Older release' });
          assert.equal(await read(looked), 85);
          // The mark-up, live before it, still answers: 10 % up to 50.00.
          const part = await s.part(bare, await s.material('20.00'));
          assert.equal((await s.selling(part))[0], '22.00');
        },
      );
    },
  ),
);
