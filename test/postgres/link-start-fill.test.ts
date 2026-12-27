// postgres-suite: postgres-705 (estimate 70 s)
/**
 * LINK-START-1 on PostgreSQL: a button that fills in lines still works once
 * the date with a time of a line starts from the record it stands on.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY, worldOver } from '../agent/agent-world.js';
import { memberFillId, memberFixture } from '../helpers/bom-fill-fixture.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { field, fill, id } from '../helpers/line-fill-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const moment = (of: string, label: string) => ({
  kind: 'addDateTimeField',
  schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId: id('entity', of) },
  fieldId: field(`${of}_${label.toLowerCase().replaceAll(' ', '_')}`),
  label,
  required: false,
  zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});
const FILL = memberFillId.split('.').at(-1)!;

test(
  'lines filled in by a button start at the hour of their record, as typed ones do',
  { timeout: 900_000 },
  () =>
    withEphemeralPostgres(
      'link-start-fill',
      async ({ connection: c }) => {
        const { authored, bindings } = memberFixture(undefined, [
          moment('sheet', 'Opens'),
          moment('sheet_lines', 'Starts at'),
          {
            kind: 'declareStartingValue',
            entity: id('entity', 'sheet_lines'),
            fieldId: field('sheet_lines_starts_at'),
            from: `${fill.targetLines} ${field('sheet_opens')}`,
          },
        ]);
        const runtime = await startRuntime(
          `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          'link-start-fill',
          { compiledApplication: rentalApplication(authored, bindings) },
        );
        try {
          const world = worldOver(runtime, String(c.database));
          const made = async (
            type: string,
            values: Record<string, unknown>,
            relations: Record<string, string> = {},
          ) => {
            const recordId = randomUUID();
            const done = await world.invoke(`custom_${type}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: Object.fromEntries(
                Object.entries(values).map(([key, value]) => [
                  field(`${type}_${key}`),
                  value,
                ]),
              ),
              relations,
            } as never);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return recordId;
          };
          const pattern = await made('pattern', { name: 'Kit', batch: '1' });
          for (const [at, note] of ['Boom', 'Bucket'].entries())
            await made(
              'pattern_lines',
              { line_number: String(at + 1), note, amount: '2' },
              { [fill.sourceLines]: pattern },
            );
          const sheet = await made(
            'sheet',
            {
              name: 'Hire',
              ordered: '1',
              opens: {
                schemaVersion: 'northstar.date-time-value/v1',
                civil: '2027-03-01T07:30',
              },
            },
            { [fill.sourceLink]: pattern },
          );
          const byHand = await made(
            'sheet_lines',
            { line_number: '9', note: 'By hand' },
            { [fill.targetLines]: await made('sheet', { name: 'Other' }) },
          );
          assert.ok(byHand);
          const { input } = await runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              runtime.operationGateway.previewLineFill(
                view,
                memberFillId,
                sheet,
              ),
          );
          const done = await world.invoke(FILL, input, {
            idempotencyKey: randomUUID(),
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          const { lines } = done.capabilityResult as { lines: string[] };
          const filled = (
            await world.list('northstar.app:query.custom_sheet_lines_list')
          ).filter(({ recordId }) => lines.includes(recordId));
          assert.deepEqual(
            filled
              .map(({ values }) => [
                values[field('sheet_lines_note')],
                (
                  values[field('sheet_lines_starts_at')] as {
                    civil?: string;
                  } | null
                )?.civil?.slice(0, 16),
                values[field('sheet_lines_starts_at_comes_from')],
              ])
              .sort(),
            ['Boom', 'Bucket'].map((note) => [
              note,
              '2027-03-01T07:30',
              'Opens of Parent',
            ]),
          );
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
