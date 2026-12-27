// postgres-suite: postgres-340 (estimate 133 s)
/**
 * SHARED-LISTS-2: a role held in one company opens the lists of its own work,
 * with the names it may not read marked as such, and opens home in its own
 * company. Real grants, real pages; nobody is given a new permission.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { NAME_NOT_SHOWN } from '../../apps/web/src/withheld-names.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';

const ns = 'northstar.app';
const CUSTOMER = '71000000-0000-4000-8000-000000000001';

test('a one-company role opens its lists without the names it may not read, and home in its own company', async (t) => {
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
        return {
          html: await response.text(),
          status: response.status,
          url: new URL(response.url),
        };
      };
      const orders = (more: Record<string, string> = {}) =>
        page({
          surface: `${ns}:surface.sales_order_list`,
          [`${ns}:parameter.sales_order_list_legal_entity_scope`]: scope,
          view: 'all',
          ...more,
        });
      const before = await orders();
      assert.equal(before.status, 200);
      const column = [
        ...before.html.matchAll(/data-sort-column="([^"]*)"[^>]*>Customer /gu),
      ].map((match) => match[1]!)[0];
      assert.ok(
        column,
        'the customer column is not sortable: ' +
          before.html.replace(/[\s\S]*<main/u, '').slice(0, 3000),
      );
      const names = [
        ...before.html.matchAll(
          /data-column-label="Customer"[^>]*>(?:<[^>]+>)*([^<]+)/gu,
        ),
      ].map((match) => match[1]!);
      assert.ok(names.length >= 3 && !names.includes(NAME_NOT_SHOWN));

      // The same person, now holding every role in one company alone.
      const moved = await pool.query(
        `UPDATE platform.current_policy_memberships SET legal_entity_id = $4
          WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3
            AND revoked_at IS NULL`,
        [tenantId, environmentId, principalId, scope],
      );
      assert.ok(moved.rowCount);
      // Denials recorded for the names' own list. (The order list also reads
      // stock figures it can do without, and records those as before.)
      const denials = async () =>
        (
          await pool.query<{ action_id: string }>(
            `SELECT action_id FROM platform.trust_action_invocations
              WHERE tenant_id = $1 AND environment_id = $2
                AND outcome = 'DENIED' AND action_id = $3`,
            [tenantId, environmentId, `${ns}:query.party_list`],
          )
        ).rows.length;
      const list = (
        queryId: string,
        company: string,
        relationLabels: ImmutableJsonValue = [],
      ) =>
        app.runtime.entry.run({ headers }, (view) => {
          const definition = (
            view.projections.query.payload as {
              queries: {
                queryId: string;
                legalEntityScope?: { operand: { parameterId: string } };
              }[];
            }
          ).queries.find(
            (entry) => entry.queryId === `${ns}:query.${queryId}`,
          )!;
          return app.runtime.queryGateway.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: definition.queryId,
            arguments: {
              includeArchived: false,
              ...(definition.legalEntityScope
                ? { [definition.legalEntityScope.operand.parameterId]: company }
                : {}),
              list: {
                cursor: null,
                matchMode: 'substring',
                pageSize: 20,
                relationLabels,
                schemaVersion: SHARED_LIST_QUERY_VERSION,
                search: '',
                sort: [],
              },
            },
          });
        });

      await t.test('the list opens and marks each hidden name', async () => {
        const recorded = await denials();
        const shown = await orders();
        assert.equal(shown.status, 200);
        assert.equal(shown.html.match(/data-name-withheld/gu)?.length, 6);
        assert.match(shown.html, /3 matching records/u);
        assert.match(shown.html, /data-list-names-withheld/u);
        for (const name of names)
          assert.ok(!shown.html.includes(name), 'the page shows ' + name);
        assert.ok(!shown.html.includes(CUSTOMER), 'the page shows the ID');
        assert.equal(
          await denials(),
          recorded,
          'opening the list wrote a denial',
        );
        // The names themselves stay refused: nobody was given a read.
        await assert.rejects(
          list('party_list', scope),
          SemanticQueryPolicyDeniedError,
        );
      });

      await t.test(
        'sorting and searching by a hidden name is refused',
        async () => {
          for (const asked of [{ sort: column }, { q: names[0]! }]) {
            const refused = await orders(asked);
            assert.match(
              refused.html,
              /data-diagnostic-code="QUERY_PERMISSION_DENIED"/u,
            );
            assert.doesNotMatch(refused.html, /data-record-id=/u);
            assert.match(refused.html, /Show this list without searching/u);
          }
        },
      );

      await t.test('the export leaves the names out and says so', async () => {
        const file = await orders({ export: 'csv' });
        const [heading, ...rows] = file.html.trim().split('\r\n');
        assert.match(heading!, /Customer(?:, \w+)*: not shown to you"?$/u);
        assert.equal(rows.length, 3);
        for (const name of [...names, CUSTOMER])
          assert.ok(!file.html.includes(name), 'the file holds ' + name);
      });

      await t.test(
        'a link to a record of the own company shows its name, in that company only',
        async () => {
          const label = [
            {
              relationId: `${ns}:relation.inventory_transaction_line_transaction`,
              fieldId: `${ns}:field.inventory_transaction_number`,
              queryId: `${ns}:query.inventory_transaction_list`,
            },
          ];
          const lines = await list(
            'inventory_transaction_line_list',
            scope,
            label,
          );
          assert.equal(lines.outcome, 'exact');
          assert.ok(lines.records.length > 0);
          for (const line of lines.records)
            assert.match(
              String(line.relationLabels?.[label[0]!.relationId]?.label),
              /\w/u,
            );
          await assert.rejects(
            list('inventory_transaction_line_list', other.recordId, label),
            SemanticQueryPolicyDeniedError,
          );
        },
      );

      await t.test('home opens in the own company alone', async () => {
        const revoked = await pool.query(
          `UPDATE platform.current_policy_permission_grants
              SET revoked_at = transaction_timestamp()
            WHERE tenant_id = $1 AND environment_id = $2 AND revoked_at IS NULL
              AND permission_id = $3`,
          [
            tenantId,
            environmentId,
            `${ns}:permission.posted_stock_balance_read`,
          ],
        );
        assert.ok(revoked.rowCount);
        const home = await page({ surface: `${ns}:surface.inventory_today` });
        assert.equal(home.status, 200);
        assert.match(home.html, /data-launcher-tile=/u);
        assert.ok(
          [...home.url.searchParams.values()].includes(scope),
          'home did not open in the own company: ' + home.url.href,
        );
        assert.ok(
          !home.html.includes('Other company'),
          'home offers a company the person has no role in',
        );
        assert.ok(!home.html.includes(other.recordId));
        const parameter = [...home.url.searchParams].find(
          ([, value]) => value === scope,
        )![0];
        const foreign = await page({
          surface: `${ns}:surface.inventory_today`,
          [parameter]: other.recordId,
        });
        assert.equal(foreign.status, 422);
        assert.match(
          foreign.html,
          /data-diagnostic-code="WORKSPACE_COMPANY_UNAVAILABLE"/u,
        );
        // Entering home gave no read: the stock list is still refused.
        await assert.rejects(
          list('posted_stock_balance_list', scope),
          SemanticQueryPolicyDeniedError,
        );
      });
    },
    'demo',
    0,
    3,
  );
});
