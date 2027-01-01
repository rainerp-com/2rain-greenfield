/**
 * PEOPLE-1. An isolated application and invented accounts. Only the fixture
 * has the combined read and supplies the company label. The role assignments,
 * their review and verification, the deactivation guard, owner session and
 * identity pages are the product's. The passkey, transport and account rows
 * are fixtures. The worker has its own unit test.
 */
import assert from 'node:assert/strict';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import test from 'node:test';
import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { scoped } from '../../apps/api/src/staff-identity.js';
import { identityHandler } from '../../apps/api/src/staff-identity-http.js';
import { staffPeopleCheck } from '../../apps/api/src/staff-people-check.js';
import { csrf, secret } from '../../apps/api/src/staff-protocol.js';
import { checkedPeople } from '../../packages/postgres-provider/src/setup-people.js';
import {
  readStaffRoster,
  type StaffReader,
  type StaffScope,
} from '../../packages/postgres-provider/src/staff-roster.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { withStaffOwner } from '../helpers/staff-role-assignment.js';

test(
  'the owner is warned before a role is taken away and before departure, until another person can approve',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'staff-people',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'staff-people',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const { service } = opened;
          const publish = async (patch: unknown) => {
            const drafted = await service.draft(
              patch as Parameters<typeof service.draft>[0],
              'visualBuilder',
            );
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await service.approve(drafted.patchId);
            const live = await service.activate(drafted.patchId);
            assert.equal(live.status, 'activated', JSON.stringify(live));
          };
          const entity = `${NS}:entity.custom_quote`;
          // No named approver. This step cannot use the sole-owner exception.
          await publish({
            kind: 'changeSet',
            patches: [
              {
                kind: 'addRecordType',
                label: 'Quote',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text' }],
              },
              {
                kind: 'declareLifecycle',
                entity,
                initial: 'Draft',
                states: [{ label: 'Draft' }, { label: 'Sent' }],
                transitions: [{ label: 'Approve', from: 'Draft', to: 'Sent' }],
              },
              { kind: 'requireApproval', entity, action: 'Approve' },
            ],
          });
          await publish({
            kind: 'saveStaffRole',
            role: {
              roleKey: 'quote-desk',
              label: 'Quote desk',
              applicationPermissions: [
                `${NS}:permission.custom_quote_approve_approve`,
                `${NS}:permission.custom_quote_read`,
              ],
            },
          });
          const ids = await app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=buyer' } },
            async (view) => ({
              tenantId: view.tenantId,
              environmentId: view.environmentId,
            }),
          );
          const args = [ids.tenantId, ids.environmentId];
          await withStaffOwner(
            pool,
            connection,
            ids,
            async ({ owner, account, give, take, signedIn }) => {
              const { identity, handle } = signedIn;
              const subject = await account('Invented keeper');
              await give(subject, 'Quote desk');
              const context = async (): Promise<StaffScope> => {
                const {
                  rows: [pin],
                } = await pool.query<
                  Pick<
                    StaffScope,
                    'pointerId' | 'releaseId' | 'fence' | 'policyEpoch'
                  >
                >(
                  `SELECT p.pointer_id AS "pointerId",p.release_id AS "releaseId",
                 p.fence::integer, e.policy_version::text AS "policyEpoch"
               FROM platform.active_release_pointers p JOIN platform.current_policy_epochs e
               USING(tenant_id,environment_id) WHERE p.tenant_id=$1 AND p.environment_id=$2`,
                  args,
                );
                assert.ok(pin);
                return {
                  ...pin,
                  companies: new Map([[COMPANY, { name: 'East & West' }]]),
                  hidden: () => false,
                };
              };
              const who = { ...ids, principal: owner };
              const present = { kind: 'present' } as const;
              const pinned = await context();
              const read: StaffReader = async (actor, change) =>
                readStaffRoster(pool, actor, change, await context());
              const fresh = await readStaffRoster(pool, who, present, pinned);
              assert.ok(fresh, 'missing verification or owner');
              const projected = JSON.stringify(fresh.job.companies);
              assert.ok(
                !projected.includes(subject) &&
                  !projected.includes(owner) &&
                  !projected.includes('Invented keeper'),
              );
              assert.match(projected, /quote-desk/u);
              assert.equal(
                await readStaffRoster(
                  pool,
                  { ...who, principal: subject },
                  present,
                  pinned,
                ),
                null,
              );
              assert.equal(
                await readStaffRoster(pool, who, present, {
                  ...pinned,
                  fence: pinned.fence + 1,
                }),
                null,
              );
              const check = staffPeopleCheck(
                identity,
                read,
                async (data) => {
                  assert.ok(!('byteLength' in data));
                  return checkedPeople(data);
                },
                30_000,
              );
              const send = async (
                path: string,
                body?: object,
                enabled = true,
              ) => {
                const serve = identityHandler(
                  identity,
                  [],
                  undefined,
                  enabled ? check : undefined,
                );
                const flow = secret();
                const origin = identity.realm.identityOrigin;
                const req = Object.assign(
                  Readable.from(
                    body ? [Buffer.from(JSON.stringify(body))] : [],
                  ),
                  {
                    url: path,
                    method: body ? 'POST' : 'GET',
                    socket: { remoteAddress: '127.0.0.1' },
                    headers: {
                      host: new URL(origin).host,
                      origin,
                      'content-type': 'application/json',
                      'x-erp-csrf': csrf(flow),
                      cookie: `__Host-identity-session=${handle}; __Host-identity-flow=${flow}`,
                    },
                  },
                );
                let text = '';
                const res = {
                  statusCode: 200,
                  setHeader: () => {},
                  end: (value: string) => {
                    text = value;
                  },
                };
                await serve(
                  req as unknown as IncomingMessage,
                  res as unknown as ServerResponse,
                );
                assert.equal(res.statusCode, 200);
                return text;
              };
              const warnings = async (path: string, body: object) => {
                const result = JSON.parse(await send(path, body)) as {
                  staffWarnings?: string[];
                  digest?: string;
                  challenge?: string;
                };
                const words = result.staffWarnings?.join(' ') ?? '';
                assert.match(
                  words,
                  /In East & West, this change.*Quote.*Approve/u,
                );
                assert.ok(
                  !words.includes(subject) &&
                    !words.includes('Invented keeper'),
                );
                return result;
              };
              const revoke = {
                company: COMPANY,
                kind: 'revoke',
                outcome: 'revoke',
                targets: [subject],
              };
              const before = await identity.review(revoke, handle);
              const closed = await send('/review', revoke, false);
              assert.doesNotMatch(closed, /staffWarnings/u);
              assert.equal(
                (await warnings('/review', revoke)).digest,
                before.digest,
              );
              assert.doesNotMatch(
                await send('/staff'),
                /data-staff-warning>In East &amp; West,.*Quote/u,
              );
              await take(subject);
              assert.equal(
                await readStaffRoster(pool, who, present, pinned),
                null,
                'stale reader accepted after a policy change',
              );
              assert.match(
                await send('/staff'),
                /data-staff-warning>In East &amp; West,.*Quote.*Approve/u,
              );
              await give(subject, 'Quote desk');
              assert.doesNotMatch(
                await send('/staff'),
                /data-staff-warning>In East &amp; West,.*Quote/u,
              );
              const leave = {
                action: 'deactivate',
                subject,
                reason: 'Invented example',
              };
              assert.ok((await warnings('/begin', leave)).challenge);
              await scoped(identity.pool, identity.realm, async (c) => {
                await c.query(
                  'SELECT platform.staff_disable_memberships($1,$2,$3,$4)',
                  [...args, subject, owner],
                );
                await c.query(
                  `UPDATE platform.staff_accounts SET status='inactive'
              WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)`,
                  [...args, subject],
                );
              });
              assert.match(
                await send('/decisions'),
                /data-staff-warning>In East &amp; West,.*Quote.*Approve/u,
              );
              await give(
                await account('Another invented keeper'),
                'Quote desk',
              );
              assert.doesNotMatch(
                await send('/staff'),
                /data-staff-warning>In East &amp; West,.*Quote/u,
              );
            },
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
