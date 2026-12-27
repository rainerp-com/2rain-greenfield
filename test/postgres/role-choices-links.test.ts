// postgres-suite: postgres-266 (estimate 386 s)
/**
 * ROLE-CHOICES-1: a link the company added to a shared list says anything it
 * likes ("Do not supply"), so a tick shows it no more than a field the company
 * added: not on the page, in the list, by a sort or a filter, nor from the
 * other end. The person may read the linked type everywhere.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  roleChoiceGrants,
  type RoleChoice,
} from '../../packages/canonical-model/src/index.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';

const NS = 'northstar.app:';
const RISK = 'custom_risk_class';
const SECRET = 'Do not supply';
const linkOf = (type: string) => `${NS}relation.custom_${type}_supply_rule`;
type Args = Readonly<Record<string, ImmutableJsonValue>>;

test(
  'a link the company added to a shared list is not shown by a tick',
  { timeout: 1_700_000 },
  async (t) => {
    await withCustomerLink('role-choices-links', async (f) => {
      const { pool } = f;
      const { tenantId, environmentId } = f.staff;
      // The contacts take a link once they have an own field.
      await f.live({
        kind: 'changeSet',
        patches: [
          {
            kind: 'addRecordType',
            label: 'Risk class',
            companyOwnership: 'tenantShared',
            fields: [{ label: 'Name', type: 'text', required: true }],
          },
          {
            kind: 'addField',
            entity: `${NS}entity.party`,
            field: { label: 'IBAN', type: 'text' },
          },
        ],
      });
      await f.live({
        kind: 'changeSet',
        patches: ['party', 'item'].map((type) => ({
          kind: 'addLink',
          entity: `${NS}entity.${type}`,
          target: `${NS}entity.${RISK}`,
          label: 'Supply rule',
          required: false,
        })),
      });
      const made = async (
        type: string,
        values: Record<string, string>,
        relations: Record<string, string> = {},
      ) => {
        const recordId = randomUUID();
        const done = await f.world.invoke(`${type}_create`, {
          recordId,
          values: Object.fromEntries(
            Object.entries(values).map(([name, value]) => [
              `${NS}field.${type}_${name}`,
              value,
            ]),
          ),
          relations,
        });
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return recordId;
      };
      const risk = await made(RISK, { name: SECRET });
      const records = {
        party: await made(
          'party',
          {
            name: 'Zinnia Trading',
            number: 'C-771',
            contact_summary: 'By phone',
          },
          { [linkOf('party')]: risk },
        ),
        item: await made(
          'item',
          {
            name: 'Zinnia gasket',
            sku: 'ZG-1',
            base_unit: 'EA',
            inventory_policy: `${NS}option.item_inventory_policy_stocked`,
          },
          { [linkOf('item')]: risk },
        ),
      };

      const headers = { cookie: 'northstar-demo-actor=buyer' };
      const as = <T>(work: Parameters<typeof f.app.runtime.entry.run<T>>[1]) =>
        f.app.runtime.entry.run({ headers }, work);
      const person = await as((view) => Promise.resolve(view.principalId));
      const { app: live } = (
        await pool.query<{ app: Record<string, unknown> }>(
          'SELECT platform.document_app($1,$2) AS app',
          [tenantId, environmentId],
        )
      ).rows[0]!;
      const permissions = live.permissions as {
        permissionId: string;
        resource: { targetId: string };
      }[];
      const hold = async (
        reads: readonly string[],
        choices: readonly RoleChoice[],
        at: string | null,
      ) => {
        const role = randomUUID();
        await pool.query(
          'INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1, $2, $3, $4)',
          [tenantId, environmentId, role, `links-${role}`],
        );
        const named = reads.map((type) => `${NS}permission.${type}_read`);
        for (const [permission, resource] of [
          ...(
            [
              ['semantic-query-boundary', 'gateway.semantic-query'],
              ['semantic-operation-boundary', 'gateway.semantic-operation'],
              ['legal-entity-read-scope', 'scope.legal-entity'],
            ] as const
          ).map(([name, resource]) => [
            `northstar.runtime:permission.${name}`,
            `northstar.runtime:${resource}`,
          ]),
          ...permissions
            .filter((one) => named.includes(one.permissionId))
            .map((one) => [one.permissionId, one.resource.targetId]),
          ...roleChoiceGrants(live, { applicationPermissions: named, choices }),
        ])
          await pool.query(
            'INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1, $2, $3, $4, $5)',
            [tenantId, environmentId, role, permission, resource],
          );
        await pool.query(
          `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
           VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`,
          [tenantId, environmentId, person, role, at],
        );
      };
      const invoke = (query: string, args: Args) =>
        as((view) =>
          f.app.runtime.queryGateway.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: `${NS}query.${query}`,
            arguments: args,
          }),
        );
      const list = (type: string, more: Args = {}) =>
        invoke(`${type}_list`, {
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
        });
      const label = (type: string) => ({
        relationLabels: [
          {
            relationId: linkOf(type),
            queryId: `${NS}query.${RISK}_list`,
            fieldId: `${NS}field.${RISK}_name`,
          },
        ],
      });
      const refused = (work: Promise<unknown>, message: string) =>
        assert.rejects(work, SemanticQueryPolicyDeniedError, message);
      const page = async (parameters: Record<string, string>) => {
        const response = await fetch(
          `${f.app.baseUrl}/?${new URLSearchParams(parameters)}`,
          { headers },
        );
        return { html: await response.text(), status: response.status };
      };

      // Who may read the lists themselves sees the link: it is there to see.
      const [first] = (
        await list('party', { ...label('party'), search: 'Zinnia' })
      ).records;
      assert.equal(first!.relationLabels![linkOf('party')]!.label, SECRET);

      await pool.query(
        `UPDATE platform.current_policy_memberships SET revoked_at = now()
          WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
        [tenantId, environmentId, person],
      );
      await hold(['sales_order'], ['customers', 'items'], company);
      await hold([RISK], [], null);
      assert.equal((await list(RISK)).records.length, 1);

      for (const type of ['party', 'item'] as const) {
        const link = linkOf(type);
        await t.test(
          `${type}: not in the list, by a sort or a filter`,
          async () => {
            assert.equal(
              (await list(type, { search: 'Zinnia' })).records.length,
              1,
            );
            await refused(list(type, label(type)), 'the column');
            await refused(
              list(type, {
                ...label(type),
                sort: [{ fieldId: link, direction: 'ascending' }],
              }),
              'the order',
            );
            await refused(
              list(type, { parentScope: { relationId: link, recordId: risk } }),
              'the records of one class',
            );
            await refused(
              list(RISK, {
                relatedFilter: {
                  queryId: `${NS}query.${type}_list`,
                  relationId: link,
                  fieldFilters: [
                    {
                      fieldId: `${NS}field.${type}_name`,
                      value:
                        type === 'party' ? 'Zinnia Trading' : 'Zinnia gasket',
                    },
                  ],
                },
              }),
              'the class, asked from the other end',
            );
          },
        );
        await t.test(`${type}: not on the record`, async () => {
          const { records: read } = await invoke(`${type}_get`, {
            recordId: records[type],
            relationTargets: [link],
          });
          assert.equal(read.length, 1);
          assert.ok(!JSON.stringify(read).includes(risk));
          assert.ok(!JSON.stringify(read).includes(link));
        });
        await t.test(`${type}: the pages work and leave it out`, async () => {
          for (const parameters of [
            { surface: `${NS}surface.${type}_list`, q: 'Zinnia' },
            {
              surface: `${NS}surface.${type}_detail`,
              record: records[type],
            },
          ]) {
            const shown = await page(parameters);
            assert.equal(shown.status, 200, shown.html.slice(0, 1500));
            assert.match(shown.html, /Zinnia (?:Trading|gasket)/u);
            assert.ok(!shown.html.includes(SECRET), 'the class is on the page');
            assert.ok(!shown.html.includes(risk), 'its ID is on the page');
          }
        });
      }
    });
  },
);
