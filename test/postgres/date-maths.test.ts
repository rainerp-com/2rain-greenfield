// postgres-suite: postgres-38 (estimate 120 s)
/**
 * X7-DATE-MATHS on PostgreSQL: a document line whose stored derived values
 * read and write dates and date-times. The declaring release is installed, so
 * release verification runs on the date maths and on the date-time rule. One
 * write derives every value, each stored at its own scale; one update
 * recomputes them; an absent operand withholds them; the rule compares two
 * instants. The zone is America/Toronto and the rental spans the fall-back
 * change (2026-11-01), so elapsed hours and civil days differ.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  BACK,
  CHARGE,
  dateMathsAuthored,
  DAYS_CHARGED,
  DUE_BACK,
  HOURLY_RATE,
  HOURS,
  OUT,
  SOLD,
  WARRANTY_DAYS,
  WARRANTY_END,
} from '../helpers/date-maths-fixture.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  h,
  l,
  LINES,
  NS,
  PARENT,
  rentalApplication,
} from '../helpers/line-totals-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const civil = (text: string) => ({
  schemaVersion: 'northstar.date-time-value/v1',
  civil: text,
});

test(
  'X7 date maths: one write derives hours, civil days, a charge, a warranty end and a due-back time, each stored at its scale; an update recomputes them; an absent operand withholds them',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'date-maths',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        // Installing runs release verification on the declaring release.
        const runtime = await startRuntime(databaseUrl, 'date-maths', {
          compiledApplication: rentalApplication(dateMathsAuthored()),
        }).catch((error: unknown) =>
          assert.fail(
            `the date-maths release failed to install: ${String(
              (error as { code?: string }).code,
            )} ${(error as Error).message} ${JSON.stringify(error)} ${String((error as Error).stack).slice(0, 3000)}`,
          ),
        );
        try {
          await seedBusinessCalendar(pool, {
            tenantId: null,
            timeZone: 'America/Toronto',
          });
          const world = worldOver(runtime, String(connection.database));
          const created = await world.invoke('custom_rental_contract_create', {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: { [h('name')]: 'Autumn hire', [h('currency')]: 'USD' },
          });
          assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
          const header = created.readBack!;
          let number = 0;
          const line = (values: Record<string, ImmutableJsonValue>) =>
            world.invoke('custom_rental_contract_lines_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [l('line_number')]: String(++number),
                [l('item')]: 'Excavator',
                ...values,
              },
              relations: { [PARENT]: header.recordId },
            });
          const read = async (recordId: string) => {
            const result = await world.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                world.runtime.queryGateway.invoke(view, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: `${NS}:query.custom_rental_contract_lines_get`,
                  arguments: {
                    recordId,
                    [`${NS}:parameter.custom_rental_contract_lines_get_legal_entity_scope`]:
                      COMPANY,
                  },
                }),
            );
            assert.equal(result.records.length, 1, JSON.stringify(result));
            return result.records[0]!.values;
          };

          // 09:00 EDT Oct 31 to 10:20 EST Nov 1: 26 h 20 min elapsed
          // (26.33 h), one civil day and 1 h 20 min on the clock (2 days
          // charged, a part day counting whole); 26.33 x 12.50 = 329.125.
          const first = await line({
            [OUT]: civil('2026-10-31T09:00'),
            [BACK]: civil('2026-11-01T10:20'),
            [HOURLY_RATE]: '12.5',
            [SOLD]: '2026-03-01',
            [WARRANTY_DAYS]: '365',
          });
          assert.equal(first.outcome, 'succeeded', JSON.stringify(first));
          const values = await read(first.readBack!.recordId);
          assert.deepEqual(
            [values[HOURS], values[DAYS_CHARGED], values[CHARGE]],
            ['26.33', '2', '329.13'],
            `a duration or the charge reading it was not derived and stored at its scale: ${JSON.stringify(values)}`,
          );
          assert.equal(values[WARRANTY_END], '2027-03-01');
          const due = values[DUE_BACK] as {
            instant: string;
            civil: string;
            zone: string;
          };
          // Two civil days after 09:00 EDT is 09:00 EST, 14:00 UTC.
          assert.equal(due.instant, '2026-11-02T14:00:00.000Z');
          assert.equal(due.civil, '2026-11-02T09:00:00.000');
          assert.equal(due.zone, 'America/Toronto');

          // One update recomputes every value from the new return, in one
          // UPDATE: 24 h elapsed, 23 h on the clock (1 day), 24 x 12.50.
          const updated = await world.invoke(
            'custom_rental_contract_lines_update',
            {
              recordId: first.readBack!.recordId,
              expectedRevision: first.readBack!.revision,
              patch: { [BACK]: civil('2026-11-01T08:00') },
            },
          );
          assert.equal(updated.outcome, 'succeeded', JSON.stringify(updated));
          assert.equal(
            updated.readBack!.revision,
            first.readBack!.revision + 1,
          );
          const after = await read(first.readBack!.recordId);
          assert.deepEqual(
            [after[HOURS], after[DAYS_CHARGED], after[CHARGE]],
            ['24.00', '1', '300.00'],
            `an update did not recompute the durations from the new return: ${JSON.stringify(after)}`,
          );
          assert.equal(
            (after[DUE_BACK] as { instant: string }).instant,
            '2026-11-02T14:00:00.000Z',
          );

          // F2 (X7 fix round): a stored derived value is recomputed only
          // when one of its operands changes in the write. The stored warranty
          // end and days charged are set as if derived under other rules (a
          // tz database upgrade); an edit of only the item keeps them, and
          // an edit of an operand recomputes them.
          const table = physicalNameFor('table', LINES);
          await pool.query(
            `UPDATE north_star_module.${table}
                SET ${physicalNameFor('column', WARRANTY_END)} = DATE '2030-01-01',
                    ${physicalNameFor('column', DAYS_CHARGED)} = 7
              WHERE ${physicalNameFor('column', l('item'))} = $1
                AND ${physicalNameFor('column', SOLD)} = DATE '2026-03-01'`,
            ['Excavator'],
          );
          const renamed = await world.invoke(
            'custom_rental_contract_lines_update',
            {
              recordId: first.readBack!.recordId,
              expectedRevision: updated.readBack!.revision,
              patch: { [l('item')]: 'Excavator (blue)' },
            },
          );
          assert.equal(renamed.outcome, 'succeeded', JSON.stringify(renamed));
          const kept = await read(first.readBack!.recordId);
          assert.deepEqual(
            [kept[WARRANTY_END], kept[DAYS_CHARGED]],
            ['2030-01-01', '7'],
            `an edit of an unrelated field recomputed a stored derived value: ${JSON.stringify(kept)}`,
          );
          const resold = await world.invoke(
            'custom_rental_contract_lines_update',
            {
              recordId: first.readBack!.recordId,
              expectedRevision: renamed.readBack!.revision,
              patch: { [SOLD]: '2026-03-02' },
            },
          );
          assert.equal(resold.outcome, 'succeeded', JSON.stringify(resold));
          // The sale date's own value recomputes; days charged reads no
          // changed operand and keeps its stored value.
          const moved = await read(first.readBack!.recordId);
          assert.deepEqual(
            [moved[WARRANTY_END], moved[DAYS_CHARGED]],
            ['2027-03-02', '7'],
            `an edit recomputed a value none of whose operands changed: ${JSON.stringify(moved)}`,
          );
          const reback = await world.invoke(
            'custom_rental_contract_lines_update',
            {
              recordId: first.readBack!.recordId,
              expectedRevision: resold.readBack!.revision,
              patch: {
                [SOLD]: '2026-04-01',
                [BACK]: civil('2026-11-01T08:30'),
              },
            },
          );
          assert.equal(reback.outcome, 'succeeded', JSON.stringify(reback));
          const recomputed = await read(first.readBack!.recordId);
          assert.deepEqual(
            [recomputed[WARRANTY_END], recomputed[DAYS_CHARGED]],
            ['2027-04-01', '1'],
            `an edit of an operand did not recompute: ${JSON.stringify(recomputed)}`,
          );

          // N1 (X7 fix round): an absent derived value on a create is an
          // explicit NULL, never the column's SQL default.
          await pool.query(
            `ALTER TABLE north_star_module.${table}
               ALTER COLUMN ${physicalNameFor('column', WARRANTY_END)}
               SET DEFAULT DATE '1970-01-01'`,
          );
          const unsold = await line({ [OUT]: civil('2026-10-31T09:00') });
          assert.equal(unsold.outcome, 'succeeded', JSON.stringify(unsold));
          assert.equal(
            (await read(unsold.readBack!.recordId))[WARRANTY_END],
            null,
            'an absent derived date took the column default',
          );
          await pool.query(
            `ALTER TABLE north_star_module.${table}
               ALTER COLUMN ${physicalNameFor('column', WARRANTY_END)}
               DROP DEFAULT`,
          );

          // No return yet: every value reading it is withheld, never zero.
          const open = await line({
            [OUT]: civil('2026-10-31T09:00'),
            [HOURLY_RATE]: '12.5',
          });
          assert.equal(open.outcome, 'succeeded', JSON.stringify(open));
          const pending = await read(open.readBack!.recordId);
          assert.deepEqual(
            [pending[HOURS], pending[DAYS_CHARGED], pending[CHARGE]],
            [null, null, null],
            `an absent return was priced: ${JSON.stringify(pending)}`,
          );
          assert.equal(pending[WARRANTY_END], null);

          // The rule compares instants: a return before the hand-out refuses.
          await assert.rejects(
            line({
              [OUT]: civil('2026-10-31T09:00'),
              [BACK]: civil('2026-10-31T08:59'),
            }),
            { code: 'MODULE_VALIDATION_REFUSED' },
            'a return before the hand-out was admitted',
          );
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
