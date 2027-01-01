/** READ-PARTS-2-PRESS, 5: an ordinary press, no part with a width; 1 and 16 people.
 * Run on the base and on the piece in turn (it imports nothing of the piece). */
import test from 'node:test';
import { randomUUID } from 'node:crypto';

import { COMPANY as A } from '../../test/agent/agent-world.js';
import {
  followsRelease,
  id,
  type,
} from '../../test/helpers/record-follows-fixture.js';
import { followsWorld } from '../../test/helpers/record-follows-world.js';

test('cost', () =>
  followsWorld(
    async (w) => {
      const one = () =>
        w.press(
          id('operation', 'kite_note_create'),
          {
            recordId: randomUUID(),
            legalEntityId: A,
            relations: {},
            values: { [id('field', 'kite_note_name')]: 'n' },
          },
          { yes: 'none' },
        );
      for (let n = 0; n < 60; n += 1) await one();
      const out: string[] = [];
      for (const people of [1, 16, 1, 16]) {
        const took: number[] = [];
        const from = performance.now();
        const {
          rows: [a],
        } = await w.admin.query<{ n: string }>(
          'SELECT xact_commit::text n FROM pg_stat_database WHERE datname=current_database()',
        );
        void a;
        await Promise.all(
          Array.from({ length: people }, async () => {
            for (let n = 0; n < (people === 1 ? 200 : 40); n += 1) {
              const at = performance.now();
              await one();
              took.push(performance.now() - at);
            }
          }),
        );
        took.sort((x, y) => x - y);
        out.push(
          `${String(people)}: half ${took[took.length >> 1]!.toFixed(1)}, 95% ${took[Math.floor(took.length * 0.95)]!.toFixed(1)} ms, ${(took.length / ((performance.now() - from) / 1000)).toFixed(0)}/s`,
        );
      }
      console.log(`# ${out.join(' | ')}`);
    },
    'press-cost',
    followsRelease([type('Kite note', [])] as never),
  ));
