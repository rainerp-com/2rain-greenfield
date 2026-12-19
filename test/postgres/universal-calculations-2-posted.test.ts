// postgres-suite: postgres-116 (estimate 120 s)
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
  NOTE,
  NOTE_ACCOUNT,
  NOTE_LINES_PARENT,
  receipt,
  RECEIPT_ACCOUNT,
} from '../helpers/open-item-fixture.js';
import { postedFormulasApplication } from '../helpers/posted-amounts-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { escapeIdentifier } from 'pg';

interface StoragePlan {
  readonly entities: readonly {
    readonly entityId: string;
    readonly physicalTableName: string;
    readonly columns: readonly {
      readonly canonicalFieldId: string;
      readonly physicalName: string;
    }[];
  }[];
}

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
      async ({ connection, pool }) => {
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
          const storagePlan = async () =>
            (
              await pool.query<{ plan: StoragePlan }>(
                `SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
                     FROM platform.active_release_pointers p
                     JOIN platform.tenants tn ON tn.id = p.tenant_id
                     JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
                     JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                     JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                       AND blob.artifact_kind = 'projectionChunk'
                    WHERE tn.slug = $1
                      AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`,
                [tenantSlug],
              )
            ).rows[0]!.plan;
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

          await t.test(
            'once issued, a new line created under it is refused by the platform; nothing is added',
            async () => {
              const created = await codeOf(() =>
                world.invoke('custom_fee_note_lines_create', {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: {
                    [line('line_number')]: '2',
                    [line('item')]: 'Late service',
                    [line('amount')]: '5',
                    [line('units')]: '1',
                  },
                  relations: { [NOTE_LINES_PARENT]: noteId },
                }),
              );
              assert.equal(
                created,
                'MODULE_POSTED_AMOUNT_FROZEN',
                'a line was created, with its stored amount computed, under an issued document',
              );
            },
          );

          await t.test(
            'settlement still works on the issued note: an apply, an unapply and a void succeed and leave every stored formula value unchanged',
            async () => {
              const frozen = async () => [
                (await stored('custom_fee_note', noteId)).values[
                  note('labour')
                ],
                (await stored('custom_fee_note_lines', lineId)).values[
                  line('double_units')
                ],
              ];
              const before = await frozen();
              assert.deepEqual(before, ['30', '6']);
              const money = await world.invoke('custom_receipt_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [receipt('name')]: 'Bank transfer',
                  [receipt('currency')]: 'CAD',
                  [receipt('amount')]: '5',
                },
                relations: { [RECEIPT_ACCOUNT]: account.readBack!.recordId },
              });
              assert.equal(money.outcome, 'succeeded', JSON.stringify(money));
              const moneyId = money.readBack!.recordId;
              const issuedMoney = await world.invoke(
                'custom_receipt_action_issue',
                {
                  recordId: moneyId,
                  expectedRevision: (await stored('custom_receipt', moneyId))
                    .revision,
                  arguments: { total: '5.00' },
                },
              );
              assert.equal(
                issuedMoney.outcome,
                'succeeded',
                JSON.stringify(issuedMoney),
              );
              const applicationId = randomUUID();
              const applied = await codeOf(async () =>
                world.invoke('custom_receipt_application_create', {
                  recordId: moneyId,
                  expectedRevision: (await stored('custom_receipt', moneyId))
                    .revision,
                  arguments: {
                    lines: [{ applicationId, target: noteId, amount: '5.00' }],
                  },
                }),
              );
              assert.equal(
                applied,
                'succeeded',
                'an apply to an issued document was refused',
              );
              assert.deepEqual(await frozen(), before);
              const unapplied = await codeOf(async () =>
                world.invoke('custom_receipt_application_archive', {
                  recordId: moneyId,
                  expectedRevision: (await stored('custom_receipt', moneyId))
                    .revision,
                  arguments: { applicationIds: [applicationId] },
                }),
              );
              assert.equal(
                unapplied,
                'succeeded',
                'an unapply of an issued document was refused',
              );
              assert.deepEqual(await frozen(), before);
              const voided = await codeOf(async () =>
                world.invoke('custom_fee_note_action_void', {
                  recordId: noteId,
                  expectedRevision: (await stored('custom_fee_note', noteId))
                    .revision,
                  arguments: {},
                }),
              );
              assert.equal(
                voided,
                'succeeded',
                'a void of an issued document was refused',
              );
              assert.deepEqual(
                await frozen(),
                before,
                'a settlement write recalculated a stored formula',
              );
            },
          );

          await t.test(
            'a line write racing an issue waits for it under the header lock, then is refused',
            async () => {
              const draft = await world.invoke('custom_fee_note_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [note('name')]: 'Race',
                  [note('currency')]: 'CAD',
                },
                relations: { [NOTE_ACCOUNT]: account.readBack!.recordId },
              });
              assert.equal(draft.outcome, 'succeeded', JSON.stringify(draft));
              const raceNote = draft.readBack!.recordId;
              const raceLine = await world.invoke(
                'custom_fee_note_lines_create',
                {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: {
                    [line('line_number')]: '1',
                    [line('item')]: 'Service',
                    [line('amount')]: '10',
                    [line('units')]: '1',
                  },
                  relations: { [NOTE_LINES_PARENT]: raceNote },
                },
              );
              assert.equal(
                raceLine.outcome,
                'succeeded',
                JSON.stringify(raceLine),
              );
              const lineId2 = raceLine.readBack!.recordId;
              const revision = (await stored('custom_fee_note_lines', lineId2))
                .revision;
              // The issue's commit, as the core makes it: the document row is
              // moved out of draft inside a transaction that holds its lock.
              const plan = await storagePlan();
              const entity = plan.entities.find(
                (entry) => entry.entityId === NOTE,
              )!;
              const stateColumn = entity.columns.find(
                (entry) =>
                  entry.canonicalFieldId ===
                  'northstar.app:derived_state_field.machine.custom_fee_note',
              )!.physicalName;
              const issuing = await pool.connect();
              try {
                await issuing.query('BEGIN');
                await issuing.query(
                  `UPDATE north_star_module.${escapeIdentifier(entity.physicalTableName)}
                      SET ${escapeIdentifier(stateColumn)} = $2
                    WHERE record_id = $1`,
                  [raceNote, 'northstar.app:state.custom_fee_note_open'],
                );
                let settled = false;
                const racing = codeOf(() =>
                  world.invoke('custom_fee_note_lines_update', {
                    recordId: lineId2,
                    expectedRevision: revision,
                    patch: { [line('units')]: '7' },
                  }),
                ).finally(() => {
                  settled = true;
                });
                await new Promise((resolve) => setTimeout(resolve, 1_500));
                const waited = !settled;
                await issuing.query('COMMIT');
                const result = await racing;
                assert.ok(
                  waited && result === 'MODULE_POSTED_AMOUNT_FROZEN',
                  `a line write read the document as draft while its issue committed (${String(result)}, waited: ${String(waited)})`,
                );
              } finally {
                issuing.release();
              }
              assert.equal(
                (await stored('custom_fee_note_lines', lineId2)).values[
                  line('double_units')
                ],
                '2',
              );
            },
          );

          await t.test(
            "a line created in one company naming another company's issued document is refused as not found, never FROZEN, and that document is never locked",
            async () => {
              const second = randomUUID();
              const company = await world.invoke('legal_entity_create', {
                recordId: second,
                values: {
                  'northstar.app:field.legal_entity_code': 'UC2P-B',
                  'northstar.app:field.legal_entity_name': 'Second company',
                  'northstar.app:field.legal_entity_is_default': false,
                  'northstar.app:field.legal_entity_status':
                    'northstar.app:option.legal_entity_status_active',
                },
              });
              assert.equal(
                company.outcome,
                'succeeded',
                JSON.stringify(company),
              );
              const other = worldOver(
                runtime,
                String(connection.database),
                databaseUrl,
                tenantSlug,
                second,
              );
              const foreignNote = await other.invoke('custom_fee_note_create', {
                recordId: randomUUID(),
                legalEntityId: second,
                values: {
                  [note('name')]: 'Foreign',
                  [note('currency')]: 'CAD',
                  [note('hours')]: '1',
                  [note('hour_rate')]: '10',
                },
                relations: { [NOTE_ACCOUNT]: account.readBack!.recordId },
              });
              assert.equal(
                foreignNote.outcome,
                'succeeded',
                JSON.stringify(foreignNote),
              );
              const foreignId = foreignNote.readBack!.recordId;
              const foreignLine = await other.invoke(
                'custom_fee_note_lines_create',
                {
                  recordId: randomUUID(),
                  legalEntityId: second,
                  values: {
                    [line('line_number')]: '1',
                    [line('item')]: 'Service',
                    [line('amount')]: '10',
                    [line('units')]: '1',
                  },
                  relations: { [NOTE_LINES_PARENT]: foreignId },
                },
              );
              assert.equal(
                foreignLine.outcome,
                'succeeded',
                JSON.stringify(foreignLine),
              );
              const foreignLineId = foreignLine.readBack!.recordId;
              const foreignIssued = await other.invoke(
                'custom_fee_note_action_issue',
                {
                  recordId: foreignId,
                  expectedRevision: (
                    await other.read('custom_fee_note', foreignId)
                  ).revision,
                  arguments: {
                    total: '10.00',
                    lineSetDigest: openItemLineSetDigest([
                      {
                        recordId: foreignLineId,
                        revision: (
                          await other.read(
                            'custom_fee_note_lines',
                            foreignLineId,
                          )
                        ).revision,
                      },
                    ]),
                  },
                },
              );
              assert.equal(
                foreignIssued.outcome,
                'succeeded',
                JSON.stringify(foreignIssued),
              );
              // Company B's document is held by another transaction for the
              // whole of company A's write: if A's write locked it, A waits.
              const holding = await pool.connect();
              try {
                await holding.query('BEGIN');
                const plan = await storagePlan();
                const entity = plan.entities.find(
                  (entry) => entry.entityId === NOTE,
                )!;
                await holding.query(
                  `SELECT 1 FROM north_star_module.${escapeIdentifier(entity.physicalTableName)}
                    WHERE record_id = $1 FOR UPDATE`,
                  [foreignId],
                );
                let settled = false;
                const crossing = codeOf(() =>
                  world.invoke('custom_fee_note_lines_create', {
                    recordId: randomUUID(),
                    legalEntityId: COMPANY,
                    values: {
                      [line('line_number')]: '2',
                      [line('item')]: 'Service',
                      [line('amount')]: '10',
                      [line('units')]: '4',
                    },
                    relations: { [NOTE_LINES_PARENT]: foreignId },
                  }),
                ).finally(() => {
                  settled = true;
                });
                await new Promise((resolve) => setTimeout(resolve, 1_500));
                const waited = !settled;
                await holding.query('ROLLBACK');
                const result = await crossing;
                assert.ok(
                  !waited &&
                    result !== 'MODULE_POSTED_AMOUNT_FROZEN' &&
                    result !== 'succeeded' &&
                    /NOT_FOUND/u.test(String(result)),
                  `a write in one company read or locked another company's document (${String(result)}, waited: ${String(waited)})`,
                );
              } finally {
                holding.release();
              }
            },
          );

          await t.test(
            "fix round 4 (C3): a line of an issued document whose record id also names another company's draft line is still refused FROZEN",
            async () => {
              const third = randomUUID();
              const company = await world.invoke('legal_entity_create', {
                recordId: third,
                values: {
                  'northstar.app:field.legal_entity_code': 'UC2P-C',
                  'northstar.app:field.legal_entity_name': 'Third company',
                  'northstar.app:field.legal_entity_is_default': false,
                  'northstar.app:field.legal_entity_status':
                    'northstar.app:option.legal_entity_status_active',
                },
              });
              assert.equal(
                company.outcome,
                'succeeded',
                JSON.stringify(company),
              );
              const other = worldOver(
                runtime,
                String(connection.database),
                databaseUrl,
                tenantSlug,
                third,
              );
              const shared = randomUUID();
              const noteIn = async (
                at: typeof world,
                legalEntityId: string,
              ) => {
                const made = await at.invoke('custom_fee_note_create', {
                  recordId: randomUUID(),
                  legalEntityId,
                  values: {
                    [note('name')]: 'Collide',
                    [note('currency')]: 'CAD',
                  },
                  relations: { [NOTE_ACCOUNT]: account.readBack!.recordId },
                });
                assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
                const id = made.readBack!.recordId;
                const added = await at.invoke('custom_fee_note_lines_create', {
                  recordId: shared,
                  legalEntityId,
                  values: {
                    [line('line_number')]: '1',
                    [line('item')]: 'Service',
                    [line('amount')]: '10',
                    [line('units')]: '1',
                  },
                  relations: { [NOTE_LINES_PARENT]: id },
                });
                assert.equal(added.outcome, 'succeeded', JSON.stringify(added));
                return id;
              };
              // The other company's DRAFT note holds a line with the same
              // record id, stored first, archived (one live record per id
              // answers a write; the stored row is still there to collide).
              await noteIn(other, third);
              const foreignArchived = await other.invoke(
                'custom_fee_note_lines_archive',
                {
                  recordId: shared,
                  expectedRevision: (
                    await other.read('custom_fee_note_lines', shared)
                  ).revision,
                },
              );
              assert.equal(
                foreignArchived.outcome,
                'succeeded',
                JSON.stringify(foreignArchived),
              );
              const ownNote = await noteIn(world, COMPANY);
              const issued = await world.invoke(
                'custom_fee_note_action_issue',
                {
                  recordId: ownNote,
                  expectedRevision: (await stored('custom_fee_note', ownNote))
                    .revision,
                  arguments: {
                    total: '10.00',
                    lineSetDigest: openItemLineSetDigest([
                      {
                        recordId: shared,
                        revision: (
                          await stored('custom_fee_note_lines', shared)
                        ).revision,
                      },
                    ]),
                  },
                },
              );
              assert.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
              const refused = await codeOf(async () =>
                world.invoke('custom_fee_note_lines_update', {
                  recordId: shared,
                  expectedRevision: (
                    await stored('custom_fee_note_lines', shared)
                  ).revision,
                  patch: { [line('units')]: '9' },
                }),
              );
              assert.equal(
                refused,
                'MODULE_POSTED_AMOUNT_FROZEN',
                "an issued document's line was recalculated: its document was looked up through another company's line",
              );
              assert.equal(
                (await stored('custom_fee_note_lines', shared)).values[
                  line('double_units')
                ],
                '2',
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
