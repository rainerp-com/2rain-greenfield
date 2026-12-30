// postgres-suite: postgres-653 (estimate 10 s)
/**
 * BANK-RULES-1: "has these words" and "from day 1 to 7 of its month" keep the
 * same rows in SQL as in the program, on texts of several scripts.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  conditionTruth,
  conditionWords,
} from '../../packages/canonical-model/src/condition.js';
import { conditionSql } from '../../packages/postgres-provider/src/condition-sql.js';
import { WORD_CONDITIONS, WORD_ROWS } from '../helpers/condition-words-rows.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { NOTE } from '../helpers/view-condition-fixture.js';

test('both halves keep the same rows', async () => {
  await withEphemeralPostgres('condition-words', async ({ pool }) => {
    let kept = 0;
    for (const where of WORD_CONDITIONS) {
      const values: unknown[] = [JSON.stringify(WORD_ROWS)];
      const sql = conditionSql(where, {
        bind: (one) => `$${String(values.push(one))}`,
        days: [],
        column: (operand) =>
          operand.kind === 'field' && operand.fieldId === NOTE
            ? { sql: '(r.v->>0)', as: 'text' }
            : { sql: '(r.v->>1)::date', as: 'day' },
        refuse: (message) => {
          throw new Error(message);
        },
      });
      const { rows } = await pool.query<{ kept: boolean }>(
        `SELECT ${sql} AS kept FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY r(v, at) ORDER BY at`,
        values,
      );
      const said = WORD_ROWS.map(
        ([words, day]) =>
          conditionTruth(
            where,
            (operand) => {
              const [kind, one] =
                operand.kind === 'field' && operand.fieldId === NOTE
                  ? (['text', words] as const)
                  : (['date', day] as const);
              return one === null ? null : { kind, value: one };
            },
            null,
          ) === 'true',
      );
      kept += said.filter(Boolean).length;
      assert.deepEqual(
        rows.map((row) => row.kept),
        said,
        `${conditionWords(where, [])} ${JSON.stringify(where)}`,
      );
    }
    assert.ok(kept > 40, `only ${String(kept)} rows were kept`);
  });
});
