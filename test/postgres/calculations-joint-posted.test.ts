// postgres-suite: postgres-117 (estimate 150 s)
/**
 * CALCULATIONS-JOINT-1 (M4a) on PostgreSQL: an approved calculation sets a
 * fee note's Hour rate from its Visits, and the platform's Labour = Hours x
 * Hour rate is calculated after it. While the note is a draft an edit of
 * Visits moves both; once it is issued, the same edit is refused by the
 * platform by name (MODULE_POSTED_AMOUNT_FROZEN) and nothing moves. No
 * formula reads Visits, so only the derivation after the calculation can
 * answer (test/evidence/CALCULATIONS-JOINT-1.expected-red.json).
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
import { postedBlockApplication } from '../helpers/posted-amounts-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const canonical = (value: unknown) =>
  typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : (value ?? null);

test(
  "CALCULATIONS-JOINT-1: a calculation never recalculates an issued document's stored formulas",
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'calculations-joint-posted',
      async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'joint-posted';
        const runtime = await createComposedApplicationRuntime({
          queryPolicyNarrowing: 'none',
          capabilityOperationExecutorFactories: [
            INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
          ],
          compiledApplication: postedBlockApplication(),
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
              return (await run()).outcome;
            } catch (error) {
              return (error as { code?: string }).code ?? String(error);
            }
          };
          const created = async (
            operation: string,
            input: Record<string, unknown>,
          ) => {
            const result = await world.invoke(operation, {
              recordId: randomUUID(),
              ...input,
            } as never);
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!.recordId;
          };
          const account = await created('custom_account_create', {
            relations: {},
            values: { 'northstar.app:field.custom_account_name': 'Harbour' },
          });
          const noteId = await created('custom_fee_note_create', {
            legalEntityId: COMPANY,
            values: {
              [note('name')]: 'Visit',
              [note('currency')]: 'CAD',
              [note('hours')]: '2',
              [note('visits')]: '1',
            },
            relations: { [NOTE_ACCOUNT]: account },
          });
          const lineId = await created('custom_fee_note_lines_create', {
            legalEntityId: COMPANY,
            values: {
              [line('line_number')]: '1',
              [line('item')]: 'Service',
              [line('amount')]: '40',
            },
            relations: { [NOTE_LINES_PARENT]: noteId },
          });
          const noteNow = async () => {
            const { revision, values } = await world.read(
              'custom_fee_note',
              noteId,
            );
            return {
              revision,
              rate: canonical(values[note('hour_rate')]),
              labour: canonical(values[note('labour')]),
            };
          };
          const visits = async (count: string) => {
            const { revision } = await noteNow();
            return codeOf(() =>
              world.invoke('custom_fee_note_update', {
                recordId: noteId,
                expectedRevision: revision,
                patch: { [note('visits')]: count },
              }),
            );
          };
          const amounts = async () => {
            const { rate, labour } = await noteNow();
            return { rate, labour };
          };
          assert.deepEqual(await amounts(), { rate: '10', labour: '20' });
          // A draft: three visits take the calculation's lower rate.
          assert.equal(await visits('3'), 'succeeded');
          assert.deepEqual(await amounts(), { rate: '8', labour: '16' });

          const issued = await world.invoke('custom_fee_note_action_issue', {
            recordId: noteId,
            expectedRevision: (await noteNow()).revision,
            arguments: {
              total: '40.00',
              lineSetDigest: openItemLineSetDigest([
                {
                  recordId: lineId,
                  revision: (await world.read('custom_fee_note_lines', lineId))
                    .revision,
                },
              ]),
            },
          });
          assert.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
          assert.equal(
            await visits('1'),
            'MODULE_POSTED_AMOUNT_FROZEN',
            "a calculation recalculated an issued document's stored formula",
          );
          assert.deepEqual(await amounts(), { rate: '8', labour: '16' });
        } finally {
          await runtime.close();
        }
      },
    );
  },
);
