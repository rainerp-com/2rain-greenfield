// postgres-suite: postgres-245 (estimate 81 s)
/**
 * SHARED-NAMES-1, review round 1: the mark "sees shared names" opens no record
 * type the owner built, and no line table: its title may be an address or a
 * phone. A shared "Job site" named by its Address, its line table "People"
 * whose first text is a Phone, and a company's own "Visit" that links to it.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  SHARED_NAMES_PERMISSION_ID,
  SHARED_NAMES_RESOURCE_ID,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';

const ns = 'northstar.app';
const SITE = 'custom_job_site';
const PEOPLE = `${SITE}_lines`;
const ADDRESS = '14 Harbour Lane';
const PHONE = '555-0177';
const COST = '87.65';
const ITEM = '71000000-0000-4000-8000-000000000011';

function application() {
  const result = applyCustomizationPatches(
    JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
    [
      {
        kind: 'addRecordType',
        label: 'Job site',
        fields: [
          { label: 'Address', type: 'text', required: true },
          { label: 'Access code', type: 'text' },
        ],
      },
      {
        kind: 'addLineTable',
        entity: `${ns}:entity.${SITE}`,
        label: 'People',
        fields: [
          { label: 'Order', type: 'number' },
          { label: 'Phone', type: 'text' },
        ],
      },
      {
        kind: 'addRecordType',
        label: 'Visit',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLink',
        entity: `${ns}:entity.custom_visit`,
        label: 'Site',
        target: `${ns}:entity.${SITE}`,
      },
    ].map((change) => CustomizationPatchSchema.parse(change)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return rentalApplication(result.authored, result.permissionBindings);
}

test('the mark opens no record type the owner built and no line table', async (t) => {
  await withOrderEntryFixture(
    async (fixture) => {
      const { app, pool, scope } = fixture;
      const { tenantId, environmentId } = app.runtime.identity;
      const headers = { cookie: 'northstar-demo-actor=buyer' };
      const site = await fixture.create(
        SITE,
        { address: ADDRESS, access_code: 'gate-9' },
        {},
        false,
      );
      const person = await fixture.create(
        PEOPLE,
        { line_number: '1', order: '1', phone: PHONE },
        { parent: site.recordId },
        false,
      );
      await fixture.create(
        'custom_visit',
        { name: 'Visit one' },
        { site: site.recordId },
      );
      const page = async (parameters: Record<string, string>) => {
        const response = await fetch(
          `${app.baseUrl}/?${new URLSearchParams(parameters)}`,
          { headers },
        );
        return response.text();
      };
      const visits = () =>
        page({
          surface: `${ns}:surface.custom_visit_list`,
          [`${ns}:parameter.custom_visit_list_legal_entity_scope`]: scope,
        });
      const invoke = (
        queryId: string,
        args: Record<string, ImmutableJsonValue>,
      ) =>
        app.runtime.entry.run({ headers }, (view) =>
          app.runtime.queryGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: `${ns}:query.${queryId}`,
              arguments: args,
            },
            { acceptNamesOnly: true },
          ),
        );
      const list = (
        queryId: string,
        company: Record<string, ImmutableJsonValue> = {},
      ) =>
        invoke(queryId, {
          ...company,
          includeArchived: false,
          list: {
            cursor: null,
            matchMode: 'substring',
            pageSize: 20,
            relationLabels: [],
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            search: '',
            sort: [],
          },
        });
      // Read whole by someone who may: the records and their queries exist.
      assert.equal((await list(`${SITE}_list`)).records.length, 1);
      assert.equal((await list(`${PEOPLE}_list`)).records.length, 1);
      assert.ok((await visits()).includes(ADDRESS), 'the link shows no name');
      const before = (await invoke('item_get', { recordId: ITEM })).records[0]!;
      await fixture.invoke('item_update', {
        recordId: ITEM,
        expectedRevision: before.revision,
        patch: { [`${ns}:field.item_standard_cost_cad`]: COST },
      });

      const principalId = await app.runtime.entry.run(
        { headers },
        (view) => view.principalId,
      );
      const moved = await pool.query<{ role_id: string }>(
        `UPDATE platform.current_policy_memberships SET legal_entity_id = $4
          WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3
            AND revoked_at IS NULL RETURNING role_id`,
        [tenantId, environmentId, principalId, scope],
      );
      const roles = moved.rows.map((row) => row.role_id);
      const holding = await pool.query<{ permission_id: string }>(
        `SELECT DISTINCT permission_id FROM platform.current_policy_permission_grants
          WHERE tenant_id = $1 AND environment_id = $2 AND role_id = ANY($3)
            AND permission_id = ANY($4) AND revoked_at IS NULL`,
        [
          tenantId,
          environmentId,
          roles,
          [SITE, PEOPLE].map((type) => `${ns}:permission.${type}_read`),
        ],
      );
      assert.equal(holding.rows.length, 2, 'the role names both reads');
      await pool.query(
        `INSERT INTO platform.current_policy_permission_grants
           (tenant_id, environment_id, role_id, permission_id, resource_id)
         SELECT $1, $2, id, $4, $5 FROM unnest($3::uuid[]) id`,
        [
          tenantId,
          environmentId,
          roles,
          SHARED_NAMES_PERMISSION_ID,
          SHARED_NAMES_RESOURCE_ID,
        ],
      );
      // The mark is live: a built-in shared type answers with its names.
      assert.ok((await list('party_list')).records.length > 0);

      await t.test(
        'neither type is listed, opened, searched or resolved',
        async () => {
          for (const [type, record, text] of [
            [SITE, site.recordId, ADDRESS],
            [PEOPLE, person.recordId, PHONE],
          ] as const) {
            await assert.rejects(
              list(`${type}_list`),
              SemanticQueryPolicyDeniedError,
              `${type} was listed`,
            );
            for (const [query, args] of [
              ['get', { recordId: record }],
              ['search', { text }],
              ['resolve', { text }],
            ] as const)
              await assert.rejects(
                invoke(`${type}_${query}`, args),
                SemanticQueryPolicyDeniedError,
                `${type}_${query} was answered`,
              );
          }
        },
      );

      await t.test(
        'no page and no link shows the address or a phone',
        async () => {
          for (const parameters of [
            { surface: `${ns}:surface.${SITE}_list` },
            { surface: `${ns}:surface.${SITE}_detail`, record: site.recordId },
            { surface: `${ns}:surface.${PEOPLE}_list` },
          ]) {
            const html = await page(parameters);
            assert.doesNotMatch(html, /data-shared-names-only/u);
            assert.ok(
              !html.includes(ADDRESS) && !html.includes(PHONE),
              `${parameters.surface} shows what an owner-built type holds`,
            );
          }
          const own = await visits();
          assert.ok(
            own.includes('Visit one'),
            'the company’s own list is open',
          );
          assert.ok(!own.includes(ADDRESS), 'the link shows the address');
          assert.match(own, /data-name-withheld/u);
        },
      );

      // Older than the mark and not changed by it; the words say it
      // (`sharedNamesOpens`: "except on ...").
      await t.test(
        'the item lists of the role’s company answer whole, as the words say',
        async () => {
          for (const id of ['item_stock_list', 'item_buying_list']) {
            const answer = await list(id, {
              [`${ns}:parameter.${id}_legal_entity_scope`]: scope,
            });
            const item = answer.records.find((row) => row.recordId === ITEM)!;
            assert.equal(
              Number(item.values[`${ns}:field.item_standard_cost_cad`]),
              Number(COST),
              id,
            );
          }
          // Not named in the words, because it is refused.
          await assert.rejects(
            list('inventory_value_list', {
              [`${ns}:parameter.inventory_value_list_company`]: scope,
            }),
            SemanticQueryPolicyDeniedError,
          );
        },
      );
    },
    'demo',
    0,
    0,
    application(),
  );
});
