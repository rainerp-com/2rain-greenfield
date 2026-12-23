// postgres-suite: postgres-277 (estimate 110 s)
/**
 * FACTS-1 (migration 0257): what is left on every line of one record, asked
 * once, is what each line says asked alone, under the same rights.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { SALES_CHAIN } from '../fixtures/progress-chain.js';
import { COMPANY } from '../agent/agent-world.js';
import { inChain } from '../helpers/progress-chain-suite.js';

test(
  'every line of a record reads the same asked at once as asked alone',
  { timeout: 900_000 },
  (t) =>
    inChain(t, SALES_CHAIN, async (suite) => {
      const { sourceType, kinds, header, line, post, move, sqlRead } = suite;
      const parent = await header(sourceType);
      const add = (qty: string) => line(sourceType, parent, qty);
      const [billed, reversed, untouched, undone] = [
        await add('100'),
        await add('10'),
        await add('7.5'),
        await add('4'),
      ];
      const elsewhere = await suite.order('9');
      await post(kinds.receive, billed, '100');
      await post(kinds.giveBack, billed, '20');
      await post(kinds.bill, billed, '50');
      await post(kinds.credit, billed, '10');
      await post(kinds.receive, reversed, '10');
      await post(kinds.reverse, reversed, '4');
      await move(await post(kinds.receive, undone, '4'), 'reopen');
      const lines = [billed, reversed, untouched, undone];
      const whole = async (measure: string, company: string = COMPANY) =>
        (await sqlRead(measure, parent, company, {
          whole: true,
        })) as unknown as Record<string, Record<string, string>> | null;
      for (const measure of ['received', 'billed']) {
        const answer = await whole(measure);
        for (const one of lines) {
          const { unit, cap, consumed, remaining } = (await sqlRead(
            measure,
            one,
          ))!;
          assert.deepEqual(
            answer?.[one],
            { unit, cap, consumed, remaining },
            'a line asked with its whole record reads otherwise than asked alone',
          );
        }
        assert.deepEqual(Object.keys(answer!).sort(), [...lines].sort());
        assert.equal(answer![elsewhere], undefined);
      }
      // By hand: 100 received, 20 back, 50 billed, 10 credited; 10 less 4.
      const left = await whole('billed');
      assert.deepEqual(
        lines.map((one) => left![one]!.remaining),
        ['40', '6', '0', '0'],
      );
      // The same rights, in the same company.
      for (const type of [sourceType, kinds.reverse, `${kinds.giveBack}_lines`])
        await suite.withoutReadGrant(type, async () => {
          assert.equal(await sqlRead('billed', billed), null);
          assert.equal(
            await whole('billed'),
            null,
            `the lines were told without the right to read ${type}`,
          );
        });
      const other = await suite.createCompany('OTHER');
      assert.deepEqual((await whole('billed', other)) ?? {}, {});
    }),
);
