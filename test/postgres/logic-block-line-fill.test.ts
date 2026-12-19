// postgres-suite: postgres-142 (estimate 120 s)
/**
 * SANDBOXED-LOGIC-2 on PostgreSQL, line fill: an approved calculation is used
 * on the line record type a line fill creates. It reads the amount the fill
 * scales from the source, sets a second ordinary field of the line on every
 * save, and guards the amount. Line fill writes each line through the one
 * shared preparation site (`applyLogicBlocksToWrite`), so every filled line
 * carries the calculated value, and a filled line whose guard is false
 * refuses the whole fill: no line is stored.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { escapeIdentifier } from 'pg';

import {
  LogicBlockDefinitionSchema,
  type LogicBlockDefinition,
} from '../../packages/canonical-model/src/index.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { fill, fillFixture, field, id } from '../helpers/line-fill-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { tableHolding } from '../helpers/line-totals-suite.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const LINES = id('entity', 'sheet_lines');
const GUARD_MESSAGE = 'A filled line is at most 100.00.';
/** Doubles each line's amount, and allows at most 100.00 on a line. */
const LINE_CHECK: LogicBlockDefinition = LogicBlockDefinitionSchema.parse({
  logicBlockId: 'sheet-line-check',
  label: 'Sheet line check',
  description:
    'Doubles the line amount into Doubled; a line amount above 100.00 is refused.',
  inputs: [{ key: 'amount', label: 'Amount (cents)', type: 'integer' }],
  outputs: [
    { key: 'allowed', label: 'Allowed', type: 'boolean' },
    { key: 'doubled', label: 'Doubled (cents)', type: 'integer' },
  ],
  body: 'return { allowed: input.amount <= 10000, doubled: input.amount * 2 };',
  examples: [
    {
      label: 'A small line',
      input: { amount: 563 },
      output: { allowed: true, doubled: 1126 },
    },
    {
      label: 'A line over the limit',
      input: { amount: 12500 },
      output: { allowed: false, doubled: 25000 },
    },
  ],
  uses: [
    {
      entityId: LINES,
      inputs: [
        { port: 'amount', fieldId: field('sheet_lines_amount'), decimals: 2 },
      ],
      sets: [
        {
          port: 'doubled',
          fieldId: field('sheet_lines_doubled'),
          when: 'always',
          decimals: 2,
        },
      ],
      guards: [{ port: 'allowed', message: GUARD_MESSAGE }],
    },
  ],
});

test(
  'line fill runs the calculation and its guard on every line it creates',
  { timeout: 900_000 },
  async () => {
    const slug = 'logic-block-line-fill';
    await withEphemeralPostgres(
      slug,
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const fixture = fillFixture(false, {}, [
          {
            kind: 'addField',
            entity: LINES,
            field: { label: 'Doubled', type: 'decimal', scale: 2 },
          },
          { kind: 'saveLogicBlock', block: LINE_CHECK },
        ]);
        const blocks = (fixture.authored as { logicBlocks?: unknown[] })
          .logicBlocks;
        assert.equal(blocks?.length, 1, 'the block was not saved on the app');
        const authored = {
          ...fixture.authored,
          logicBlocks: [
            { ...LINE_CHECK, compiled: compileLogicBlock(LINE_CHECK) },
          ],
        };
        const compiledApplication = rentalApplication(
          authored,
          fixture.bindings,
        );
        const runtime = await startRuntime(databaseUrl, slug, {
          compiledApplication,
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const preview = (record: string) =>
            runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                runtime.operationGateway.previewLineFill(view, fill.id, record),
            );
          const pattern = (
            await world.invoke('custom_pattern_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [field('pattern_name')]: 'Pattern',
                [field('pattern_batch')]: '4',
              },
            })
          ).readBack!.recordId;
          for (const number of [1, 2, 3])
            await world.invoke('custom_pattern_lines_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [field('pattern_lines_note')]: 'Strip',
                [field('pattern_lines_amount')]: '2.5',
                [field('pattern_lines_line_number')]: String(number),
              },
              relations: { [fill.sourceLines]: pattern },
            });
          const sheet = async (ordered: string) =>
            (
              await world.invoke('custom_sheet_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [field('sheet_name')]: 'Sheet',
                  [field('sheet_ordered')]: ordered,
                },
                relations: { [fill.sourceLink]: pattern },
              })
            ).readBack!.recordId;

          // 9 ordered from a batch of 4: each line is 2.5 x 9 / 4 = 5.63.
          const target = await sheet('9');
          const reviewed = await preview(target);
          assert.equal(reviewed.rows.length, 3);
          assert.equal(
            reviewed.rows[0]?.values[field('sheet_lines_amount')],
            '5.63',
          );
          const receipt = await world.invoke(
            'custom_sheet_fill',
            reviewed.input,
          );
          assert.equal(receipt.outcome, 'succeeded');
          const generated = (receipt.capabilityResult as { lines: string[] })
            .lines;
          assert.equal(generated.length, 3);
          const table = await tableHolding(pool, generated[0]!);
          // Archiving runs no calculation: its read-back is what the fill
          // stored on each line.
          const stored: unknown[] = [];
          for (const recordId of generated)
            stored.push(
              (
                await world.invoke('custom_sheet_lines_archive', {
                  recordId,
                  expectedRevision: 1,
                })
              ).readBack!.values[field('sheet_lines_doubled')],
            );
          assert.deepEqual(
            stored,
            ['11.26', '11.26', '11.26'],
            'line fill stored a line without its calculated value',
          );

          // 200 ordered from a batch of 4: each line is 125.00, over the
          // guard's limit; the whole fill is refused and stores no line.
          const over = await sheet('200');
          const overReview = await preview(over);
          assert.equal(
            overReview.rows[0]?.values[field('sheet_lines_amount')],
            '125',
          );
          const count = async () =>
            Number(
              (
                await pool.query<{ n: string }>(
                  `SELECT count(*) AS n FROM north_star_module.${escapeIdentifier(table)}`,
                )
              ).rows[0]?.n,
            );
          const before = await count();
          await assert.rejects(
            world.invoke('custom_sheet_fill', overReview.input),
            { code: 'MODULE_LOGIC_GUARD_REFUSED', message: GUARD_MESSAGE },
            'line fill skipped the guard',
          );
          assert.equal(await count(), before, 'line fill skipped the guard');
          // Nothing was claimed: the refused target still reviews as empty.
          assert.equal((await preview(over)).rows.length, 3);
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
