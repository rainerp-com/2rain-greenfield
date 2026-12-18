// postgres-suite: postgres-102 (estimate 90 s)
/**
 * UNIVERSAL-CALCULATIONS-2 fix (S3, S4) on PostgreSQL: an issued open item
 * (a fee note) and its lines carry stored formulas. While the note is a
 * draft every edit recalculates them; once issued, a write that would
 * recalculate one is refused by the platform by name
 * (MODULE_POSTED_AMOUNT_FROZEN), on the ordinary update path of the header
 * and of a line, before any owner's or compiler's guard answers. Each
 * silent-harm assertion names its control
 * (test/evidence/UNIVERSAL-CALCULATIONS-2.expected-red.json).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import {
  line,
  note,
  NOTE_ACCOUNT,
  NOTE_LINES_PARENT,
} from '../helpers/open-item-fixture.js';
import { postedFormulasApplication } from '../helpers/posted-amounts-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const canonical = (value: unknown) =>
  typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : value;

test(
  "UNIVERSAL-CALCULATIONS-2: an issued document's stored formulas are never recalculated",
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'universal-calculations-2-posted',
      async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'uc2-posted';
        const runtime = await createComposedApplicationRuntime({
          queryPolicyNarrowing: 'none',
          capabilityOperationExecutorFactories: [
            INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
          ],
          compiledApplication: postedFormulasApplication(),
          databaseUrl,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          localDemoIdentity: true,
          migrationsDirectory,
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
          tenantSlug,
        });
        try {
          const world = worldOver(
            runtime,
            String(connection.database),
            databaseUrl,
            tenantSlug,
          );
          const codeOf = async (run: () => Promise<{ outcome: string }>) => {
            try {
              const result = await run();
              return result.outcome;
            } catch (error) {
              return (error as { code?: string }).code ?? String(error);
            }
          };
          const stored = async (entity: string, recordId: string) => {
            const record = await world.read(entity, recordId);
            return {
              revision: record.revision,
              values: Object.fromEntries(
                Object.entries(record.values).map(([key, value]) => [
                  key,
                  canonical(value),
                ]),
              ) as Record<string, unknown>,
            };
          };
          const account = await world.invoke('custom_account_create', {
            recordId: randomUUID(),
            relations: {},
            values: { 'northstar.app:field.custom_account_name': 'Harbour' },
          });
          assert.equal(account.outcome, 'succeeded', JSON.stringify(account));
          const created = await world.invoke('custom_fee_note_create', {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [note('name')]: 'Visit',
              [note('currency')]: 'CAD',
              [note('hours')]: '2',
              [note('hour_rate')]: '10',
            },
            relations: { [NOTE_ACCOUNT]: account.readBack!.recordId },
          });
          assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
          const noteId = created.readBack!.recordId;
          const added = await world.invoke('custom_fee_note_lines_create', {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [line('line_number')]: '1',
              [line('item')]: 'Service',
              [line('amount')]: '40',
              [line('units')]: '3',
            },
            relations: { [NOTE_LINES_PARENT]: noteId },
          });
          assert.equal(added.outcome, 'succeeded', JSON.stringify(added));
          const lineId = added.readBack!.recordId;

          await t.test(
            'a draft recalculates its stored formulas on every edit',
            async () => {
              assert.equal(
                (await stored('custom_fee_note', noteId)).values[
                  note('labour')
                ],
                '20',
              );
              const before = await stored('custom_fee_note', noteId);
              const edited = await world.invoke('custom_fee_note_update', {
                recordId: noteId,
                expectedRevision: before.revision,
                patch: { [note('hours')]: '3' },
              });
              assert.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
              assert.equal(
                (await stored('custom_fee_note', noteId)).values[
                  note('labour')
                ],
                '30',
              );
              assert.equal(
                (await stored('custom_fee_note_lines', lineId)).values[
                  line('double_units')
                ],
                '6',
              );
            },
          );

          await t.test(
            'once issued, a write that would recalculate a stored amount is refused by the platform, header and line',
            async () => {
              const lineRecord = await stored('custom_fee_note_lines', lineId);
              const issued = await world.invoke(
                'custom_fee_note_action_issue',
                {
                  recordId: noteId,
                  expectedRevision: (await stored('custom_fee_note', noteId))
                    .revision,
                  arguments: {
                    total: '40.00',
                    lineSetDigest: openItemLineSetDigest([
                      { recordId: lineId, revision: lineRecord.revision },
                    ]),
                  },
                },
              );
              assert.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
              const header = await stored('custom_fee_note', noteId);
              const refused = await codeOf(() =>
                world.invoke('custom_fee_note_update', {
                  recordId: noteId,
                  expectedRevision: header.revision,
                  patch: { [note('hours')]: '5' },
                }),
              );
              assert.equal(
                refused,
                'MODULE_POSTED_AMOUNT_FROZEN',
                "an issued document's stored amount was recalculated",
              );
              const lineNow = await stored('custom_fee_note_lines', lineId);
              const lineRefused = await codeOf(() =>
                world.invoke('custom_fee_note_lines_update', {
                  recordId: lineId,
                  expectedRevision: lineNow.revision,
                  patch: { [line('units')]: '9' },
                }),
              );
              assert.equal(
                lineRefused,
                'MODULE_POSTED_AMOUNT_FROZEN',
                'a line of an issued document had its stored amount recalculated',
              );
              // Nothing moved.
              assert.equal(
                (await stored('custom_fee_note', noteId)).values[
                  note('labour')
                ],
                '30',
              );
              assert.equal(
                (await stored('custom_fee_note_lines', lineId)).values[
                  line('double_units')
                ],
                '6',
              );
            },
          );
        } finally {
          await runtime.close();
        }
      },
    );
  },
);
