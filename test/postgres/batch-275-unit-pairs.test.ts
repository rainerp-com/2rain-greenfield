// postgres-suite: postgres-600 (estimate 240 s)
/**
 * BATCH-275: two units of one order (SEVERAL-UNITS-1), each with its delivery
 * and its collection in one list of jobs (RECORD-FOLLOWS-2): four jobs, never
 * five. A unit that is taken off calls off its own two and no other.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { pressFollowed } from '../helpers/press-followed.js';
import { N, field, relation } from '../helpers/proof-names.js';
import { when, withProofWorld } from '../helpers/proof-world.js';
import { OPEN_STEPS, UNIT, openOrders } from '../helpers/several-units.js';
import { JOBS, unitPairSteps } from '../helpers/unit-pair-steps.js';

test('two units, four jobs in one list', { timeout: 1_200_000 }, (t) =>
  withProofWorld(
    'batch-275-unit-pairs',
    [...OPEN_STEPS, ...unitPairSteps],
    async (w) => {
      const s = await openOrders(w);
      const { runtime } = w.world;
      /** Every job in the list, as "unit direction stage day". */
      const jobs = async () =>
        (await w.world.list(`${N}query.${JOBS}_list`))
          .map(({ values }) => {
            const part = (of: string) =>
              Object.values(values)
                .map(String)
                .find((v) => v.includes(of))
                ?.split(of)[1];
            return [
              values[field(`${JOBS}_name`)],
              part(`:option.${JOBS}_direction_`),
              part(`:state.${JOBS}_`),
              values[field(`${JOBS}_day`)],
            ].join(' ');
          })
          .sort();
      const order = await s.order(s.alder, 'Two units');
      const unit = async (number: string, from: string, to: string) => {
        const line = randomUUID();
        const read = await pressFollowed(
          runtime,
          `${N}operation.${UNIT}_create`,
          {
            recordId: line,
            legalEntityId: COMPANY,
            values: {
              [field(`${UNIT}_line_number`)]: number,
              [field(`${UNIT}_what`)]: `Unit ${number}`,
              [field(`${UNIT}_starts_at`)]: when(from),
              [field(`${UNIT}_ends_at`)]: when(to),
              [field(`${UNIT}_amount`)]: '5',
            },
            relations: { [relation(`${UNIT}_parent`)]: order.id },
          } as never,
        );
        assert.equal(read.length, 2, read.join('\n'));
        return line;
      };
      const one = await unit('1', '2027-06-01T09:00', '2027-06-04T09:00');
      const two = await unit('2', '2027-06-02T09:00', '2027-06-09T09:00');
      const planned = [
        'Unit 1 back planned 2027-06-04',
        'Unit 1 out planned 2027-06-01',
        'Unit 2 back planned 2027-06-09',
        'Unit 2 out planned 2027-06-02',
      ];

      await t.test('each unit has its own two, in one list', async () => {
        assert.deepEqual(await jobs(), planned);
      });

      await t.test(
        'another last day of one unit moves its collection alone, and makes none',
        async () => {
          const patched = async (patch: object) =>
            pressFollowed(runtime, `${N}operation.${UNIT}_update`, {
              ...(await w.onRecord(UNIT, two)),
              patch,
            } as never);
          const read = await patched({
            [field(`${UNIT}_ends_at`)]: when('2027-06-11T09:00'),
          });
          assert.equal(read.length, 1, read.join('\n'));
          assert.match(read[0]!, /\(Back\).* moves from 9 June 2027 to 11/u);
          // A save that changes no day makes and moves nothing.
          assert.deepEqual(
            await patched({ [field(`${UNIT}_what`)]: 'Unit two' }),
            [],
          );
          planned[2] = 'Unit 2 back planned 2027-06-11';
          assert.deepEqual(await jobs(), planned);
        },
      );

      await t.test(
        'one unit taken off: its two are called off, the other two stay',
        async () => {
          const read = await pressFollowed(
            runtime,
            `${N}operation.${UNIT}_archive`,
            (await w.onRecord(UNIT, one)) as never,
          );
          assert.equal(read.length, 2, read.join('\n'));
          for (const sentence of read) assert.match(sentence, /called off/u);
          assert.deepEqual(await jobs(), [
            'Unit 1 back not_needed 2027-06-04',
            'Unit 1 out not_needed 2027-06-01',
            ...planned.slice(2),
          ]);
        },
      );
    },
  ),
);
