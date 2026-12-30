// postgres-suite: postgres-composed-relation-install
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { ModuleRuntimeInterpreterError } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { type ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { RequestRuntimeViewLoadError } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  appendCompanyColumnSuccessor,
  appendRelationSuccessor,
  assertColumnUpdateGranted,
  assertFreshInstallLineageEvidence,
  assertPurchaseOrderParentGuard,
  assertSyntheticReplayConvergesOnRecordedHeadSchema,
  companyColumnTarget,
  compiledArtifactPath,
  connectionUrl,
  copyRelationFixtureRow,
  createRuntime,
  installedRelationId,
  projectionPayload,
  quoteSqlIdentifier,
  relationInstallBase,
  RETIRED_PURCHASE_ORDER_IDS,
  storageTarget,
} from '../helpers/composed-application-suite.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

// ADR-0066 allows re-baselining the recorded lineage. Whatever its current
// length, appendCompanyColumnSuccessor adds one optional field to a
// company-scoped entity after the recorded head. This always exercises:
//   - a first tenant's fresh install crosses more than one edge, and every
//     non-serving release -- the recorded head included -- refuses serving and
//     is bound to its exact edge;
//   - that install applies an `addColumn` to a company-scoped table, whose
//     UPDATE grant is per column (SALES-PARITY `added-company-column-...`);
//   - a second tenant replays the recorded head's create beneath the column the
//     first tenant's serving release added, and that column keeps its grant
//     (SALES-PARITY `replayed-create-keeps-later-column-grants`).
test(
  'a fresh install replays a synthetic storage history: every intermediate refuses serving, an added company column is granted, and a second tenant replaying the earlier create keeps that grant',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'rebaseline-storage-history',
      async ({ connection, pool }) => {
        const compiledApplication = readCompiledRelease(
          compiledArtifactPath,
        ) as unknown;
        const recorded = parseCompiledApplication(compiledApplication);
        const lineage = appendCompanyColumnSuccessor(compiledApplication);
        const parsed = parseCompiledApplication(lineage);
        // The construction is the control: the recorded head is retained as
        // an intermediate, and the only storage change after it is the column.
        assert.equal(
          parsed.applications.length,
          recorded.applications.length + 1,
        );
        assert.equal(
          parsed.applications.at(-2)!.compiled.releaseRoot,
          recorded.application.compiled.releaseRoot,
        );
        // The column, and (compiler profile v4, LIST-SEARCH-1) the deferred
        // rebuild of the grown search key on the same table.
        const added = companyColumnTarget(lineage);
        const elements = projectionPayload<{
          elements: { kind: string; physicalObjectName: string }[];
        }>(
          parsed.application.compiled,
          PROJECTION_FAMILY_IDS.storageTransition,
        ).elements;
        assert.deepEqual(
          elements.map((element) => element.kind),
          ['addColumn', 'addColumn'],
        );
        assert.ok(
          elements.some(
            (element) => element.physicalObjectName === added.column,
          ),
          'one element adds the company column',
        );
        const databaseUrl = connectionUrl(connection);

        const refusedIntermediateRoots: string[] = [];
        const first = await createRuntime(
          lineage,
          databaseUrl,
          'storage-history-first',
          undefined,
          async (observation) => {
            await assert.rejects(
              observation.loadActiveRuntimeDefinition,
              (error: unknown) => {
                assert.ok(error instanceof RequestRuntimeViewLoadError);
                assert.equal(error.code, 'ACTIVE_RELEASE_NOT_ADMITTED');
                return true;
              },
            );
            refusedIntermediateRoots.push(observation.releaseRoot);
          },
        );
        try {
          assert.equal(
            first.releaseRoot,
            parsed.application.compiled.releaseRoot,
          );
          assert.deepEqual(
            refusedIntermediateRoots,
            [parsed.bootstrap, ...parsed.applications]
              .slice(0, -1)
              .map((release) => release.compiled.releaseRoot),
            'every intermediate, the recorded head included, refuses request serving until semantic admission',
          );
          await assertFreshInstallLineageEvidence(
            pool,
            first,
            lineage,
            connection,
          );
          await assertColumnUpdateGranted(
            pool,
            added,
            'the addColumn edge grants the column UPDATE, as the table creation grants its other mutable columns',
          );
          await assertSyntheticReplayConvergesOnRecordedHeadSchema(
            pool,
            added.column,
          );

          // A released parent refuses every change to its lines; a draft one
          // admits them. Proven on the serving release of this same tenant.
          await assertPurchaseOrderParentGuard(pool, first, lineage);

          const second = await createRuntime(
            lineage,
            databaseUrl,
            'storage-history-second',
          );
          try {
            assert.equal(
              second.releaseRoot,
              parsed.application.compiled.releaseRoot,
            );
          } finally {
            await second.close();
          }
          await assertColumnUpdateGranted(
            pool,
            added,
            "replaying the recorded head's create for a second tenant keeps the grant the first tenant's serving release added",
          );
        } finally {
          await first.close();
        }
      },
      // Replaying the whole lineage plus the synthetic successor for two
      // tenants filled the default 256 MB volume (SQLSTATE 53100).
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'relation install advances a released company table with nullable storage, scoped FK and index, exact grants and governed writes',
  { timeout: 300_000 },
  async () => {
    await withEphemeralPostgres(
      'relation-install',
      async ({ connection, pool }) => {
        const base = relationInstallBase(
          readCompiledRelease(compiledArtifactPath) as unknown,
        );
        const head = appendRelationSuccessor(base);
        const storage = storageTarget(
          parseCompiledApplication(head).application.compiled,
        );
        const relation = storage.relations.find(
          (candidate) => candidate.relationId === installedRelationId,
        )!;
        assert.ok(relation);
        const source = storage.entities.find(
          (candidate) => candidate.entityId === relation.sourceEntityId,
        )!;
        const target = storage.entities.find(
          (candidate) => candidate.entityId === relation.targetEntityId,
        )!;
        assert.ok(source.legalEntity);
        const column = relation.relationColumn.physicalName;
        const index = source.indexes.find(
          (candidate) =>
            candidate.indexKind === 'relation' &&
            candidate.columnNames.includes(column),
        )!;
        assert.ok(index);
        const transition = projectionPayload<{ elements: { kind: string }[] }>(
          parseCompiledApplication(head).application.compiled,
          PROJECTION_FAMILY_IDS.storageTransition,
        );
        assert.deepEqual(
          transition.elements.map((element) => element.kind).toSorted(),
          ['addColumn', 'addForeignKey', 'createIndex'].toSorted(),
        );
        const databaseUrl = connectionUrl(connection);
        let runtime = await createRuntime(
          base,
          databaseUrl,
          'relation-install',
        );
        const invoke = (local: string, input: ImmutableJsonValue) =>
          runtime.entry.run({ headers: {} }, (view) =>
            runtime.operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: `northstar.app:operation.${local}`,
                input,
                idempotencyKey: randomUUID(),
                confirmationGrant: null,
              },
              runtime.operationMediation.issueInvocation(view, 'UI'),
            ),
          );
        const company = COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
        const orderId = randomUUID();
        const oldLineId = randomUUID();
        const createLine = (
          recordId: string,
          number: string,
          extra: Record<string, string> = {},
        ) =>
          invoke('purchase_order_line_create', {
            recordId,
            legalEntityId: company,
            values: {
              'northstar.app:field.purchase_order_line_line_number': number,
              'northstar.app:field.purchase_order_line_item_id':
                'RELATION-ITEM',
              'northstar.app:field.purchase_order_line_ordered_quantity': '5',
              'northstar.app:field.purchase_order_line_unit_price': '7',
            },
            relations: {
              [RETIRED_PURCHASE_ORDER_IDS.lineRelationId]: orderId,
              ...extra,
            },
          });
        const readLink = async (recordId: string) =>
          (
            await pool.query<{ link: string | null }>(
              `SELECT ${quoteSqlIdentifier(column)}::text AS link FROM north_star_module.${quoteSqlIdentifier(source.physicalTableName)}
          WHERE tenant_id = $1 AND environment_id = $2 AND record_id = $3`,
              [
                runtime.identity.tenantId,
                runtime.identity.environmentId,
                recordId,
              ],
            )
          ).rows[0]?.link;
        try {
          await invoke('purchase_order_create', {
            recordId: orderId,
            legalEntityId: company,
            relations: {},
            values: {
              'northstar.app:field.purchase_order_supplier_party_id':
                'RELATION-SUPPLIER',
              'northstar.app:field.purchase_order_currency': 'CAD',
              'northstar.app:field.purchase_order_order_date':
                '2026-10-04T00:00:00.000Z',
              'northstar.app:field.purchase_order_expected_date':
                '2026-10-05T00:00:00.000Z',
              'northstar.app:field.purchase_order_notes':
                'relation install fixture',
            },
          });
          await createLine(oldLineId, '1');
          const before = await pool.query<{ present: boolean }>(
            `SELECT EXISTS (
          SELECT 1 FROM information_schema.columns WHERE table_schema = 'north_star_module' AND table_name = $1 AND column_name = $2
        ) AS present`,
            [source.physicalTableName, column],
          );
          assert.equal(
            before.rows[0]?.present,
            false,
            'the released base must not already contain the new relation column',
          );
          await runtime.close();
          try {
            runtime = await createRuntime(
              head,
              databaseUrl,
              'relation-install',
            );
          } catch (error) {
            const code = (error as { code?: unknown } | null)?.code;
            if (error instanceof Error && typeof code === 'string')
              throw new Error(`${code}: ${error.message}`, { cause: error });
            throw error;
          }
          // A refused upgrade keeps the verified release live and records only
          // CUSTOMIZE_UPGRADE_FAILED, so the install's cause never reaches the
          // caller. A fresh tenant crossing the same edge has no live release
          // to keep: it throws that cause, which is named here.
          const headRoot =
            parseCompiledApplication(head).application.compiled.releaseRoot;
          if (runtime.releaseRoot !== headRoot) {
            const upgrade = runtime.customizationUpgrade;
            const refused =
              upgrade && 'code' in upgrade ? upgrade.code : 'no refusal code';
            try {
              const diagnosis = await createRuntime(
                head,
                databaseUrl,
                'relation-install-diagnosis',
              );
              await diagnosis.close();
            } catch (error) {
              const code = (error as { code?: unknown } | null)?.code;
              throw new Error(
                `relation install did not advance (${refused}); a fresh tenant crossing the edge fails with ${typeof code === 'string' ? `${code}: ` : ''}${error instanceof Error ? error.message : String(error)}`,
                { cause: error },
              );
            }
            assert.fail(
              `relation install did not advance (${refused}) although a fresh tenant crosses the same edge`,
            );
          }
          const columns = await pool.query<{
            data_type: string;
            is_nullable: string;
            column_default: string | null;
          }>(
            `SELECT data_type, is_nullable, column_default FROM information_schema.columns
            WHERE table_schema = 'north_star_module' AND table_name = $1 AND column_name = $2`,
            [source.physicalTableName, column],
          );
          assert.deepEqual(columns.rows, [
            { data_type: 'uuid', is_nullable: 'YES', column_default: null },
          ]);
          assert.equal(
            await readLink(oldLineId),
            null,
            'install leaves pre-existing business rows unlinked',
          );
          const fk = await pool.query<{ definition: string; target: string }>(
            `SELECT pg_get_constraintdef(oid) AS definition, confrelid::regclass::text AS target
             FROM pg_constraint WHERE conrelid = $1::regclass AND conname = $2`,
            [
              `north_star_module.${quoteSqlIdentifier(source.physicalTableName)}`,
              relation.foreignKey.physicalName,
            ],
          );
          assert.equal(fk.rows.length, 1);
          assert.equal(
            fk.rows[0]!.target,
            `north_star_module.${target.physicalTableName}`,
          );
          assert.match(
            fk.rows[0]!.definition,
            /FOREIGN KEY \(tenant_id, environment_id, legal_entity_id,/u,
            'the added FK retains company scope',
          );
          assert.match(
            fk.rows[0]!.definition,
            /REFERENCES .*\(tenant_id, environment_id, legal_entity_id, record_id\) ON UPDATE RESTRICT ON DELETE RESTRICT/u,
          );
          const installedIndex = await pool.query<{
            definition: string;
            indisvalid: boolean;
          }>(
            `SELECT pg_get_indexdef(i.indexrelid) AS definition, i.indisvalid FROM pg_index i
           JOIN pg_class c ON c.oid = i.indexrelid WHERE i.indrelid = $1::regclass AND c.relname = $2`,
            [
              `north_star_module.${quoteSqlIdentifier(source.physicalTableName)}`,
              index.physicalName,
            ],
          );
          assert.equal(installedIndex.rows.length, 1);
          assert.equal(installedIndex.rows[0]!.indisvalid, true);
          assert.ok(
            installedIndex.rows[0]!.definition.includes(
              `(tenant_id, environment_id, legal_entity_id, ${column})`,
            ),
          );
          await assertColumnUpdateGranted(
            pool,
            { table: source.physicalTableName, column },
            'the added relation gets column UPDATE, never table UPDATE',
          );
          const originalRelation = storage.relations.find(
            (candidate) =>
              candidate.relationId ===
              RETIRED_PURCHASE_ORDER_IDS.lineRelationId,
          )!;
          const grants = await pool.query<{
            column_name: string;
            privilege_type: string;
            is_grantable: string;
          }>(
            `SELECT column_name, privilege_type, is_grantable FROM information_schema.column_privileges
           WHERE table_schema = 'north_star_module' AND table_name = $1 AND grantee = 'north_star_module_runtime'
             AND column_name = ANY($2::text[]) ORDER BY column_name, privilege_type`,
            [
              source.physicalTableName,
              [column, originalRelation.relationColumn.physicalName],
            ],
          );
          const privileges = (name: string) =>
            grants.rows
              .filter((row) => row.column_name === name)
              .map(({ privilege_type, is_grantable }) => ({
                privilege_type,
                is_grantable,
              }));
          assert.deepEqual(
            privileges(column),
            privileges(originalRelation.relationColumn.physicalName),
            'added and creation-time relation columns have identical privileges',
          );
          const linkedLineId = randomUUID();
          const result = await createLine(linkedLineId, '2', {
            [installedRelationId]: orderId,
          });
          assert.equal(result.outcome, 'succeeded');
          assert.equal(
            await readLink(linkedLineId),
            orderId,
            'a governed gateway write persists the installed relation',
          );

          const foreignCompany = randomUUID();
          const foreignOrder = randomUUID();
          const master = storage.entities.find(
            (candidate) => candidate.legalEntityMaster !== undefined,
          )!;
          const code = master.legalEntityMaster!.fieldColumns.code;
          await copyRelationFixtureRow(
            pool,
            master.physicalTableName,
            company,
            {
              record_id: foreignCompany,
              [code]: 'REL-FOREIGN',
              [master.legalEntityMaster!.fieldColumns.isDefault]: false,
            },
          );
          const number = target.columns.find(
            (candidate) =>
              candidate.canonicalFieldId ===
              'northstar.app:field.purchase_order_number',
          )!.physicalName;
          await copyRelationFixtureRow(
            pool,
            target.physicalTableName,
            orderId,
            {
              record_id: foreignOrder,
              legal_entity_id: foreignCompany,
              [number]: 'REL-FOREIGN-PO',
            },
          );
          const refusedLineId = randomUUID();
          await assert.rejects(
            createLine(refusedLineId, '3', {
              [installedRelationId]: foreignOrder,
            }),
            (error: unknown) => {
              assert.ok(error instanceof ModuleRuntimeInterpreterError);
              // G16 A3: a foreign-company target refuses as an unknown id
              // does, by the installed link's name.
              assert.equal(error.code, 'MODULE_RELATION_TARGET_NOT_FOUND');
              assert.equal(error.subjectId, installedRelationId);
              return true;
            },
          );
          assert.equal(
            await readLink(refusedLineId),
            undefined,
            'foreign-company gateway refusal writes no line',
          );
          await assert.rejects(
            pool.query(
              `UPDATE north_star_module.${quoteSqlIdentifier(source.physicalTableName)} SET ${quoteSqlIdentifier(column)} = $1 WHERE record_id = $2`,
              [foreignOrder, linkedLineId],
            ),
            (error: unknown) => (error as { code?: string }).code === '23503',
            'the persisted FK refuses a foreign-company target independently of the gateway',
          );
          assert.equal(
            await readLink(linkedLineId),
            orderId,
            'the rejected FK write leaves the valid link unchanged',
          );
        } finally {
          await runtime.close();
        }
      },
      // As above: the design grew past the default 256 MB (53100, batch 286).
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
