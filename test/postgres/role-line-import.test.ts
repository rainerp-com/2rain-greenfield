// postgres-suite: postgres-732 (estimate 80 s)
/**
 * ROLE-LINE-1: an imported row is judged as a typed record is. The rule reads
 * the name of the linked item: by the tick of the person's role the rows are
 * ready, without it each row says what it needs and that it is not shown.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { sharedRecordPermissionId } from '../../packages/canonical-model/src/role-choices.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  customer,
  field,
  importApplication,
  taskId,
} from '../helpers/record-import-fixture.js';

const NS = 'northstar.app:';
const ITEM = `${NS}entity.item`;
const PRODUCT = `${NS}relation.${customer}_product`;
const rule = {
  kind: 'addValidation',
  rule: {
    kind: 'validationRule',
    schemaVersion: 'v6',
    ruleId: `${NS}rule.custom_import_item_said`,
    targetId: `${NS}entity.${customer}`,
    boundOperationIds: ['create', 'update'].map(
      (verb) => `${NS}operation.${customer}_${verb}`,
    ),
    trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
    absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: 'That is not the name of this product.',
    fieldAnchors: [field(customer, 'item_said')],
    predicate: {
      kind: 'comparison',
      schemaVersion: 'v6',
      operator: 'equal',
      left: {
        kind: 'field',
        schemaVersion: 'v6',
        fieldId: field(customer, 'item_said'),
        select: 'value',
      },
      right: {
        kind: 'path',
        schemaVersion: 'v6',
        relationIds: [PRODUCT],
        fieldId: `${NS}field.item_name`,
      },
    },
  },
};

test('a row of an import reads for its rule what the tick of the role shows', () =>
  withEphemeralPostgres(
    'role-line-import',
    async ({ connection: c, pool }) => {
      await pool.query(
        "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
      );
      const app = await startComposedApplication({
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: 'role-line-import',
        port: 0,
        compiledApplication: importApplication({
          columns: ['item_said'],
          also: [
            {
              kind: 'addField',
              entity: `${NS}entity.${customer}`,
              field: { label: 'Item said', type: 'text' },
            },
            {
              kind: 'addLink',
              entity: `${NS}entity.${customer}`,
              target: ITEM,
              label: 'Product',
              required: false,
            },
            rule,
          ],
        }),
        documentDemoScanner: true,
      });
      try {
        const as = <T>(body: (view: never) => Promise<T>) =>
          app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            body as never,
          ) as Promise<T>;
        const imports = app.runtime.recordImports!;
        const submit = (form: Record<string, string>) =>
          as((view) =>
            imports.submit(
              view,
              taskId(customer),
              COMPANY,
              form,
              app.runtime.operationMediation.issueInvocation(view, 'UI'),
            ),
          );
        const { tenantId, environmentId } = app.runtime.identity;
        const principal = await as((view) =>
          Promise.resolve((view as { principalId: string }).principalId),
        );
        // This person's role no longer reads the list of items.
        await pool.query(
          `UPDATE platform.current_policy_permission_grants g SET revoked_at = now()
             FROM platform.current_policy_memberships m
            WHERE (g.tenant_id, g.environment_id, g.role_id) = (m.tenant_id, m.environment_id, m.role_id)
              AND (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
              AND g.permission_id = $4 AND g.revoked_at IS NULL`,
          [tenantId, environmentId, principal, `${NS}permission.item_read`],
        );
        const review = async (code: string) => {
          const job = await submit({
            importAction: 'upload',
            artifact: Buffer.from(
              `Customer Code,Trading Name,Item said\r\n${code},Ruben Oak,Fuel pump\r\n`,
            ).toString('base64'),
          });
          await submit({
            importAction: 'rehearse',
            ...job,
            revision: '1',
            ...Object.fromEntries(
              ['customer_code', 'trading_name', 'item_said'].map((key, at) => [
                `column-${String(at + 1)}`,
                field(customer, key),
              ]),
            ),
          });
          return JSON.stringify(
            await as((view) =>
              imports.read(view, taskId(customer), COMPANY, job.jobId),
            ),
          );
        };
        assert.match(
          await review('I-1'),
          /This needs “Item name” of the linked “Product”, which you may not see\. Nothing was saved\./u,
        );
        await pool.query(
          `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
           SELECT DISTINCT tenant_id, environment_id, role_id, $4, $5 FROM platform.current_policy_memberships
            WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
          [
            tenantId,
            environmentId,
            principal,
            sharedRecordPermissionId(ITEM),
            ITEM,
          ],
        );
        const ready = await review('I-2');
        assert.match(ready, /"stage":"review"/u);
        assert.doesNotMatch(ready, /may not see|refused/u);
      } finally {
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ));
