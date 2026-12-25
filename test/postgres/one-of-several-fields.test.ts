// postgres-suite: postgres-422 (estimate 200 s)
/**
 * SMALL-GAPS-271, REPAIR S3 on PostgreSQL: "at least one of these fields" over
 * five and over four texts goes live through Customize, in two trades. A
 * record with none of them is refused in the owner's words, one of them is
 * enough, and emptying the last one is refused.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  contactRule,
  equipmentRule,
  MACHINE,
  REACHED,
  RECOGNISED,
  severalSteps,
  SITE,
} from '../helpers/one-of-several.js';
import { withProofWorld, type Json } from '../helpers/proof-world.js';

test('at least one of several texts', { timeout: 900_000 }, (t) =>
  withProofWorld(
    'one-of-several',
    severalSteps([equipmentRule(5), contactRule(SITE)]),
    async (w) => {
      const refused = (run: Promise<unknown>, message: string) =>
        assert.rejects(run, { code: 'MODULE_VALIDATION_REFUSED', message });
      for (const { type, one, other, message } of [
        { type: MACHINE, one: 'plate', other: 'colour', message: RECOGNISED },
        { type: SITE, one: 'mail', other: 'phone', message: REACHED },
      ])
        await t.test(type, async () => {
          const add = (values: Json) =>
            w.create(type, { name: `${type} A`, ...values });
          await refused(add({}), message);
          const record = await add({ [one]: 'KX 204' });
          await refused(w.edit(type, record, { [one]: null }), message);
          // Another one in its place is as good.
          await w.edit(type, record, { [one]: null, [other]: 'Blue' });
          await refused(w.edit(type, record, { [other]: null }), message);
          assert.equal(await w.revision(type, record), 2);
          await w.press(`${type}_archive`, await w.onRecord(type, record));
        });
    },
  ),
);
