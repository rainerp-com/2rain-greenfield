// postgres-suite: postgres-314 (estimate 123 s)
/**
 * SHARED-NAMES-1: the mark "sees shared names" on a role held in one company
 * opens the name and what identifies a record every company shares, and no
 * other field, on every read path; without the mark nothing changes. Real
 * grants and real pages; the mark is given and taken as its live grant.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import {
  SHARED_NAMES_PERMISSION_ID,
  SHARED_NAMES_RESOURCE_ID,
} from '../../packages/canonical-model/src/index.js';
import { NAME_NOT_SHOWN } from '../../apps/web/src/withheld-names.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  currentPolicyBindingsFromPermissions,
  PostgresCurrentPolicyGateway,
} from '../../packages/postgres-provider/src/current-policy.js';
import {
  authorizeCurrentPolicy,
  type ImmutableJsonValue,
} from '../../packages/runtime/src/request-runtime-view.js';
import { mayReadAddressee } from '../../packages/runtime/src/document-send-operations.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';

const ns = 'northstar.app';
const CUSTOMER = '71000000-0000-4000-8000-000000000001';
const field = (local: string) => `${ns}:field.${local}`;

test('a one-company role that sees shared names sees names, codes and units, and nothing else', async (t) => {
  await withOrderEntryFixture(
    async (fixture) => {
      const { app, pool, scope } = fixture;
      const { tenantId, environmentId } = app.runtime.identity;
      const headers = { cookie: 'northstar-demo-actor=buyer' };
      const other = await fixture.create(
        'legal_entity',
        {
          code: 'OTHER',
          name: 'Other company',
          status: `${ns}:option.legal_entity_status_active`,
          is_default: false,
        },
        {},
        false,
      );
      const principalId = await app.runtime.entry.run(
        { headers },
        (view) => view.principalId,
      );
      const page = async (parameters: Record<string, string>) => {
        const response = await fetch(
          `${app.baseUrl}/?${new URLSearchParams(parameters)}`,
          { headers },
        );
        return { html: await response.text(), status: response.status };
      };
      const invoke = (
        queryId: string,
        args: Record<string, ImmutableJsonValue>,
        names = true,
      ) =>
        app.runtime.entry.run({ headers }, (view) =>
          app.runtime.queryGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: `${ns}:query.${queryId}`,
              arguments: args,
            },
            names ? { acceptNamesOnly: true } : {},
          ),
        );
      const list = (
        queryId: string,
        more: Record<string, ImmutableJsonValue> = {},
        names = true,
      ) =>
        invoke(
          queryId,
          {
            includeArchived: false,
            list: {
              cursor: null,
              matchMode: 'substring',
              pageSize: 20,
              relationLabels: [],
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              search: '',
              sort: [],
              ...more,
            },
          },
          names,
        );
      const orders = (more: Record<string, string> = {}) =>
        page({
          surface: `${ns}:surface.sales_order_list`,
          [`${ns}:parameter.sales_order_list_legal_entity_scope`]: scope,
          view: 'all',
          ...more,
        });
      const whole = await invoke('party_get', { recordId: CUSTOMER }, false);
      const customer = whole.records[0]!;
      const name = String(customer.values[field('party_name')]);
      const summary = String(customer.values[field('party_contact_summary')]);
      assert.ok(name.length > 3 && summary.length > 3);
      assert.ok(!('namesOnly' in customer), 'a whole read is not names only');

      const moved = await pool.query<{ role_id: string }>(
        `UPDATE platform.current_policy_memberships SET legal_entity_id = $4
          WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3
            AND revoked_at IS NULL RETURNING role_id`,
        [tenantId, environmentId, principalId, scope],
      );
      const roles = moved.rows.map((row) => row.role_id);
      assert.ok(roles.length);
      const holding = await pool.query<{ role_id: string }>(
        `SELECT DISTINCT role_id FROM platform.current_policy_permission_grants
          WHERE tenant_id = $1 AND environment_id = $2 AND role_id = ANY($3)
            AND permission_id = $4 AND revoked_at IS NULL`,
        [tenantId, environmentId, roles, `${ns}:permission.party_read`],
      );
      assert.ok(holding.rows.length);
      const mark = (ids: readonly string[]) =>
        pool.query(
          `INSERT INTO platform.current_policy_permission_grants
             (tenant_id, environment_id, role_id, permission_id, resource_id)
           SELECT $1, $2, id, $4, $5 FROM unnest($3::uuid[]) id`,
          [
            tenantId,
            environmentId,
            ids,
            SHARED_NAMES_PERMISSION_ID,
            SHARED_NAMES_RESOURCE_ID,
          ],
        );
      const unmark = () =>
        pool.query(
          `UPDATE platform.current_policy_permission_grants
              SET revoked_at = transaction_timestamp()
            WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3
              AND revoked_at IS NULL`,
          [tenantId, environmentId, SHARED_NAMES_PERMISSION_ID],
        );
      const SHARED = ['item', 'party', 'location'] as const;
      /** BATCH-257: whether "Sent to" is told of a document for a contact. */
      const addressee = () =>
        app.runtime.entry.run({ headers }, (view) =>
          mayReadAddressee(
            view,
            app.runtime.queryGateway,
            { counterpartyEntityId: `${ns}:entity.party` } as never,
            [scope],
          ),
        );

      await t.test(
        'without the mark every shared read is refused',
        async () => {
          for (const type of SHARED) {
            await assert.rejects(
              list(`${type}_list`),
              SemanticQueryPolicyDeniedError,
            );
            const refused = await page({
              surface: `${ns}:surface.${type}_list`,
            });
            assert.doesNotMatch(refused.html, /data-shared-names-only/u);
            assert.ok(!refused.html.includes(name));
          }
          const shown = await orders();
          assert.match(shown.html, /data-name-withheld/u);
          assert.ok(!shown.html.includes(name));
          assert.equal(
            await addressee(),
            false,
            'to whom a document was sent is told to somebody without the customer’s name',
          );
        },
      );

      await t.test(
        'the mark in one role never opens the reads of another role',
        async () => {
          const lone = (
            await pool.query<{ role_id: string }>(
              `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
               VALUES ($1, $2, gen_random_uuid(), 'names-alone') RETURNING role_id`,
              [tenantId, environmentId],
            )
          ).rows[0]!.role_id;
          await pool.query(
            `INSERT INTO platform.current_policy_memberships
               (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
             VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`,
            [tenantId, environmentId, principalId, lone, scope],
          );
          await mark([lone]);
          for (const type of SHARED)
            await assert.rejects(
              list(`${type}_list`),
              SemanticQueryPolicyDeniedError,
            );
          // The page decides from grants it read once: the same rule there.
          assert.ok(
            !(await orders()).html.includes(name),
            'the page opened the reads of another role',
          );
          await unmark();
        },
      );

      await mark(roles);

      await t.test('names, codes and units are answered alone', async () => {
        const expected = {
          item: ['item_base_unit', 'item_name', 'item_sku'],
          location: ['location_code', 'location_name'],
          party: ['party_name', 'party_number'],
        };
        for (const type of SHARED) {
          const answer = await list(`${type}_list`);
          assert.ok(answer.records.length > 0);
          for (const record of answer.records) {
            assert.equal(record.namesOnly, true);
            for (const values of [record.values, record.displayValues ?? {}])
              assert.deepEqual(
                Object.keys(values).sort(),
                expected[type].map(field),
              );
            assert.deepEqual(
              Object.keys(record).sort(),
              [
                'archived',
                'displayValues',
                'entityId',
                'namesOnly',
                'recordId',
                'revision',
                'values',
              ].filter(
                (key) => key !== 'displayValues' || record.displayValues,
              ),
            );
          }
        }
        const one = await invoke('party_get', { recordId: CUSTOMER });
        assert.deepEqual(one.records[0]!.values, {
          [field('party_name')]: name,
          [field('party_number')]: customer.values[field('party_number')],
        });
      });

      await t.test(
        'a direct request for the record stays refused, as does its company',
        async () => {
          for (const [queryId, args] of [
            ['party_get', { recordId: CUSTOMER }],
            ['party_resolve', { text: name }],
            ['party_search', { text: name }],
          ] as const)
            await assert.rejects(
              invoke(queryId, args, false),
              SemanticQueryPolicyDeniedError,
            );
          for (const queryId of [
            'party_address_list',
            'party_role_list',
            'price_list_entry_list',
          ])
            await assert.rejects(list(queryId), SemanticQueryPolicyDeniedError);
          await assert.rejects(
            invoke('legal_entity_get', { recordId: other.recordId }),
            SemanticQueryPolicyDeniedError,
          );
          // Another company's own records stay closed.
          await assert.rejects(
            invoke('sales_order_list', {
              includeArchived: false,
              [`${ns}:parameter.sales_order_list_legal_entity_scope`]:
                other.recordId,
            }),
            SemanticQueryPolicyDeniedError,
          );
        },
      );

      await t.test(
        'a hidden field is not searched, sorted, narrowed or added up',
        async () => {
          assert.equal(
            (await list('party_list', { search: name })).records.length,
            1,
          );
          assert.equal(
            (await list('party_list', { search: summary })).records.length,
            0,
            'the search looked in a hidden field',
          );
          assert.equal(
            (await invoke('party_search', { text: summary })).records.length,
            0,
          );
          const limit = field('party_credit_limit');
          for (const more of [
            { sort: [{ fieldId: limit, direction: 'ascending' }] },
            {
              fieldFilters: [
                { fieldId: field('party_credit_hold'), value: 'true' },
              ],
            },
          ])
            await assert.rejects(list('party_list', more));
          await assert.rejects(
            list('item_list', { sumField: field('item_price_cad') }),
            SemanticQueryPolicyDeniedError,
          );
          await assert.rejects(
            invoke('party_get', {
              recordId: CUSTOMER,
              relationTargets: [`${ns}:relation.location_parent`],
            }),
            SemanticQueryPolicyDeniedError,
          );
          await assert.rejects(
            list('sales_order_list', {
              relationLabels: [
                {
                  relationId: `${ns}:relation.sales_order_party`,
                  fieldId: limit,
                  queryId: `${ns}:query.party_list`,
                },
              ],
            }),
          );
        },
      );

      await t.test(
        'the decision stays a refusal, for a read alone, and a workflow needs the mark approved',
        async () => {
          const runtime = new pg.Pool({
            ...pool.options,
            max: 2,
            user: 'north_star_runtime',
          });
          try {
            const permissionId = `${ns}:permission.party_read`;
            const bindings = currentPolicyBindingsFromPermissions([
              {
                action: 'read',
                permissionId,
                resource: { targetId: `${ns}:entity.party` },
              },
            ]);
            const decide = (
              kind: string,
              ceiling?: ConstructorParameters<
                typeof PostgresCurrentPolicyGateway
              >[3],
            ) =>
              app.runtime.entry.run({ headers }, async (view) => {
                const { decision, namesOnly } = await authorizeCurrentPolicy(
                  new PostgresCurrentPolicyGateway(
                    runtime,
                    bindings,
                    [],
                    ceiling,
                  ),
                  view,
                  permissionId,
                  { kind, arguments: {} },
                );
                return [decision, namesOnly ?? false];
              });
            const read = 'registeredSemanticQueryPolicyInput';
            assert.deepEqual(await decide(read), ['DENY', true]);
            for (const kind of [
              'semanticOperationEligibilityPolicyInput',
              'registeredSemanticOperationPolicyInput',
              'registeredSemanticDependentReadPolicyInput',
              'registeredSemanticListFiguresPolicyInput',
            ])
              assert.deepEqual(await decide(kind), ['DENY', false], kind);
            assert.deepEqual(
              await decide(
                read,
                ({ permissionId: asked }) =>
                  asked !== SHARED_NAMES_PERMISSION_ID,
              ),
              ['DENY', false],
              'a ceiling that lacks the mark was given the names',
            );
            for (const operation of ['party_update', 'item_create'])
              assert.equal(
                await app.runtime.entry.run({ headers }, (view) =>
                  app.runtime.operationGateway.previewEligibility(
                    view,
                    [`${ns}:operation.${operation}`],
                    null,
                  ),
                ),
                'ineligible',
                operation,
              );
          } finally {
            await runtime.end();
          }
        },
      );

      await t.test('lists and pages show names and hide the rest', async () => {
        const shown = await orders();
        assert.equal(shown.status, 200);
        assert.ok(shown.html.includes(name), 'the order list hides the name');
        assert.equal(await addressee(), true);
        const file = await orders({ export: 'csv' });
        assert.ok(file.html.includes(name));
        const contacts = await page({ surface: `${ns}:surface.party_list` });
        const record = await page({
          surface: `${ns}:surface.party_detail`,
          record: CUSTOMER,
        });
        // A product's page asks for a company for its stock; its names do not.
        const answered = await list('item_list');
        const item = answered.records[0]!;
        const product = await page({
          surface: `${ns}:surface.item_detail`,
          record: item.recordId,
        });
        assert.equal(product.status, 200);
        assert.match(product.html, /data-shared-names-only/u);
        assert.ok(
          product.html.includes(String(item.values[field('item_sku')])),
        );
        for (const [at, opened] of [
          ['list', contacts],
          ['record', record],
        ] as const) {
          assert.equal(opened.status, 200, at);
          assert.match(opened.html, /data-shared-names-only/u, at);
          assert.ok(opened.html.includes(name), at);
          assert.ok(opened.html.includes(NAME_NOT_SHOWN), at);
          assert.ok(!opened.html.includes(summary), at);
          assert.doesNotMatch(opened.html, /net_30|Net 30/u, at);
        }
      });

      await t.test(
        'taking the mark away closes the names at once',
        async () => {
          await unmark();
          await assert.rejects(
            list('party_list'),
            SemanticQueryPolicyDeniedError,
          );
          assert.ok(!(await orders()).html.includes(name));
        },
      );
    },
    'demo',
    0,
    3,
  );
});
