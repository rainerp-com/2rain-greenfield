// postgres-suite: postgres-743 (estimate 120 s)
/**
 * OUTSIDE-1 on PostgreSQL: no price of the time where a meter goes with it, for
 * a record of another company, or for somebody without the prices.
 *
 * Agreements and fee notes are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { TIME_PRICE_SOURCE } from '../../packages/canonical-model/src/time-price-source.js';
import { COMPANY } from '../agent/agent-world.js';
import { withBillingDraftsWorld } from '../helpers/billing-drafts-world.js';
import { permissionGrant } from '../helpers/charge-so-far-reads.js';
import {
  askedPrice,
  everyday,
  partsOf,
  told,
  totalOf,
} from '../helpers/price-of-time-reads.js';
import { placedWords } from '../helpers/record-part-pages.js';
import { AGREEMENT } from '../helpers/role-binding-fixture.js';

const NS = 'northstar.app:';

test(
  'OUTSIDE-1: a price that also goes by a meter is not told',
  { timeout: 900_000 },
  async (t) => {
    await withBillingDraftsWorld(
      'price-of-time-meter',
      { possession: { meter: true } },
      { daily: '30', hourly: '10', included: '40' },
      async (w) => {
        const { runtime } = w.world;
        const table = w.physical(AGREEMENT);
        const made = async (name: string) => {
          const { hire } = await w.service(name, undefined, {
            starts: 3,
            ends: 10,
          });
          const {
            rows: [row],
          } = await w.pool.query<{ revision: number }>(
            `SELECT revision::int AS revision FROM ${table.table} WHERE record_id = $1`,
            [hire.recordId],
          );
          return { recordId: hire.recordId, revision: row!.revision };
        };
        const ask = (
          record: Awaited<ReturnType<typeof made>>,
          company?: string,
        ) => askedPrice(runtime, 'custom_agreement', record, company);
        const placed = (record: Awaited<ReturnType<typeof made>>) =>
          runtime.entry.run(
            everyday,
            async (view) =>
              (
                await placedWords(
                  {
                    view,
                    engines: runtime,
                    company: COMPANY,
                    record: { entityId: AGREEMENT, ...record },
                  },
                  TIME_PRICE_SOURCE,
                )
              )[TIME_PRICE_SOURCE],
          );
        const aspen = await made('Aspen');

        await t.test('the meter is named, and there is no amount', async () => {
          const asked = told(await ask(aspen));
          assert.equal(totalOf(asked), null, 'a meter is left unsaid');
          assert.match(
            partsOf(asked).join('\n'),
            /Its price also goes by a meter \(“[^”]+”(?:, “[^”]+”)*\)\. What that will read is not known yet/u,
          );
          assert.doesNotMatch(JSON.stringify(asked), /\d\.\d\d/u);
          assert.match((await placed(aspen))!, /goes by a meter/u);
        });

        await t.test('a record of another company', async () => {
          const other = randomUUID();
          const created = await w.world.invoke('legal_entity_create', {
            recordId: other,
            relations: {},
            values: {
              [`${NS}field.legal_entity_name`]: 'Second company',
              [`${NS}field.legal_entity_code`]: 'SECOND',
              [`${NS}field.legal_entity_is_default`]: false,
              [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
            },
          });
          assert.equal(created.outcome, 'succeeded');
          const moved = await made('Cedar');
          await w.pool.query(
            `UPDATE ${table.table} SET ${table.company} = $1 WHERE record_id = $2`,
            [other, moved.recordId],
          );
          for (const [record, company] of [
            [moved, COMPANY],
            [aspen, other],
          ] as const)
            assert.deepEqual(await ask(record, company), {
              status: 'refused',
              parts: [],
              said: [
                'Not everything on this record is shown to you, so there is no total.',
              ],
            });
        });

        await t.test('without the prices nothing is told', async () => {
          await permissionGrant(w, 'custom_agreement_billing_quote', true);
          try {
            assert.deepEqual(await ask(aspen), { status: 'withheld' });
            assert.equal(await placed(aspen), 'Not shown to you.');
          } finally {
            await permissionGrant(w, 'custom_agreement_billing_quote', false);
          }
        });
      },
    );
  },
);
