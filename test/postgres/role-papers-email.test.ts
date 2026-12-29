// postgres-suite: postgres-777 (estimate 120 s)
/**
 * ROLE-PDF-1 (the review's owed test): a role from which a printed field is
 * hidden may send this document by email. It can send no paper that shows the
 * field: not one it makes, and not one that somebody else made, though it
 * names that file and types an address of its own.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { placeEvery } from '../helpers/as-saved.js';
import { COMPANY } from '../agent/agent-world.js';
import { EMAIL, quoteEmail } from '../helpers/document-email-changes.js';
import { emailTypes } from '../helpers/document-email-fixture.js';
import { openEmailWorld } from '../helpers/document-email-world.js';
import { NS, openItemApplication } from '../helpers/open-item-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const field = (local: string) => `${NS}:field.custom_${local}`;
const permission = (local: string) => `${NS}:permission.custom_${local}`;
const BUYER = 'northstar-demo-actor=buyer';
const SECRET = 'Agreed at 451.25';

test(
  'a role sends no paper by email that shows what is hidden from it',
  { timeout: 600_000 },
  async () =>
    withEphemeralPostgres('role-papers-email', async ({ connection, pool }) => {
      const reads = ['quote', 'quote_lines', 'client'].map((one) =>
        permission(`${one}_read`),
      );
      const w = await openEmailWorld({
        connection,
        pool,
        slug: 'role-papers-email',
        application: openItemApplication(
          {
            customize: [
              ...emailTypes(),
              quoteEmail(),
              {
                kind: 'saveStaffRole',
                role: {
                  roleKey: 'sender',
                  label: 'Sender',
                  applicationPermissions: reads,
                },
              },
              {
                kind: 'declareRoleReads',
                roleKey: 'sender',
                entity: EMAIL.quote,
                hiddenFields: [field('quote_notes')],
              },
            ],
          },
          placeEvery('emailPaper'),
        ),
      });
      try {
        const [tenantId, environmentId] = w.scope;
        const buyer = await w.runtime.entry.run(
          { headers: { cookie: BUYER } },
          (view) => Promise.resolve(view.principalId),
        );
        const { rows } = await pool.query<{
          app: {
            operations: {
              operationId: string;
              permission: { targetId: string };
            }[];
            permissions: {
              permissionId: string;
              resource: { targetId: string };
            }[];
          };
        }>('SELECT platform.document_app($1,$2) AS app', [
          tenantId,
          environmentId,
        ]);
        const { app } = rows[0]!;
        const offers = app.operations.find(
          ({ operationId }) => operationId === EMAIL.quoteFinal,
        )!.permission.targetId;
        /** The person holds this one role, everywhere, with files and email. */
        const hold = async (key: string) => {
          await pool.query(
            `UPDATE platform.current_policy_memberships SET revoked_at=now()
              WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`,
            [tenantId, environmentId, buyer],
          );
          const role = randomUUID();
          await pool.query(
            'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
            [tenantId, environmentId, role, `staff-business:${key}:${role}`],
          );
          const named = [
            ...reads,
            offers,
            `${NS}:permission.legal_entity_read`,
          ];
          for (const [one, resource] of [
            ...[
              ['semantic-query-boundary', 'gateway.semantic-query'],
              ['semantic-operation-boundary', 'gateway.semantic-operation'],
              ['legal-entity-read-scope', 'scope.legal-entity'],
            ].map(([a, b]) => [
              `northstar.runtime:permission.${a}`,
              `northstar.runtime:${b}`,
            ]),
            ...app.permissions
              .filter(({ permissionId }) => named.includes(permissionId))
              .map((one) => [one.permissionId, one.resource.targetId]),
            ...['view', 'download', 'upload'].map((one) => [
              `northstar.documents:permission.${one}`,
              'northstar.documents:resource.attachments',
            ]),
            [`${NS}:permission.document_attach_custom_quote`, EMAIL.quote],
          ])
            await pool.query(
              'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,$5)',
              [tenantId, environmentId, role, one, resource],
            );
          await pool.query(
            `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
             VALUES($1,$2,gen_random_uuid(),$3,$4,NULL)`,
            [tenantId, environmentId, buyer, role],
          );
        };

        const client = (
          await w.invoke('custom_client_create', {
            recordId: randomUUID(),
            relations: {},
            values: {
              [field('client_name')]: 'Birch Yard',
              [EMAIL.address]: 'office@birch.test',
            },
          })
        ).recordId;
        const { recordId } = await w.invoke('custom_quote_create', {
          recordId: randomUUID(),
          legalEntityId: COMPANY,
          values: {
            [field('quote_name')]: 'Gate',
            [field('quote_notes')]: SECRET,
          },
          relations: { [EMAIL.quoteClient]: client },
        });
        await w.invoke('custom_quote_action_offer', {
          recordId,
          expectedRevision: (await w.read('quote', recordId)).revision,
        });
        const at = w.path('quote', recordId);
        // The manager has the file made; nothing was sent yet.
        const theirs = await w.prepare(at);
        assert.equal(theirs.status, 200, theirs.html.slice(0, 2000));
        const form = {
          ...w.formOf(theirs.html, 'review'),
          to: 'elsewhere@else.test',
        };

        // Read by the manager: a yes that names the manager's file.
        const read = await w.page(at, form);
        const yes = w.formOf(read.html, 'confirm');
        assert.ok(yes.stepProof, read.html.slice(0, 2000));

        // A role that sees the field: the same request is shown for the yes.
        await hold('desk');
        const seen = await w.page(at, form, BUYER);
        assert.equal(seen.status, 200, seen.html.slice(0, 2000));
        assert.ok(seen.html.includes('elsewhere@else.test'));

        await hold('sender');
        const page = await w.page(at, undefined, BUYER);
        assert.equal(page.status, 200);
        assert.ok(!page.html.includes(SECRET), 'the field is not hidden');
        const press = { ...form, stepKey: randomUUID() };
        for (const [what, sent] of [
          ['what somebody else typed', form],
          ['the file of somebody else', yes],
          ['a file of its own', press],
        ] as const) {
          const refused = await w.page(at, sent, BUYER);
          assert.ok(!refused.sent, what);
          assert.ok(!refused.html.includes(' data-step-review'), what);
          assert.match(refused.html, / data-step-refused/u, what);
          // Not even opened for them: the writer refuses such a file as well.
          assert.match(refused.html, /cannot be made or read now/u, what);
          assert.ok(!refused.html.includes('451.25'), what);
        }
        assert.deepEqual(await w.outbox(recordId), []);
      } finally {
        await w.close();
      }
    }),
);
