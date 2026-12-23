// postgres-suite: postgres-220 (estimate 320 s)
/**
 * COMBINED-BUSINESS-1, operating shard: the rental quote's approval. On the
 * combined rental, repair and distribution application (all fifteen
 * publishable changes installed) the owner names the quote's approver in
 * Customize (OWNER-APPROVER-1: a staff role, published through draft,
 * independent approval and go-live), the named approver decides the request
 * on the record page, and the quote is accepted and reserved. The unit goes
 * out and back in combined-business-rental.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import pg from 'pg';

import { COMPANY, NS } from '../agent/agent-world.js';
import {
  assertGapsSeen,
  ORDER,
  rentalOrder,
} from '../helpers/combined-business-rental.js';
import {
  combinedBatches,
  withCombinedBusiness,
} from '../helpers/combined-business-world.js';
import { withStaffOwner } from '../helpers/staff-role-assignment.js';

const APPROVE_RIGHT = `${NS}:permission.${ORDER}_approve_approve`;
const READ_RIGHT = `${NS}:permission.${ORDER}_read`;

test(
  'the combined business approves a rental quote',
  { timeout: 470_000 },
  async (t) => {
    const batches = combinedBatches();
    await withCombinedBusiness(
      'combined-rental-approval',
      { from: batches.length, to: batches.length },
      async (w) => {
        const { app } = w;
        const observed = new Set<string>();
        const { order, move, viewAs, ask } = await rentalOrder(w);

        await t.test(
          'the owner names the approver; the named approver decides on the record page; then accepted and reserved',
          async () => {
            await assert.rejects(
              move('approve', order),
              /This action needs an approval of the current version of the record\./u,
            );
            // The owner, in Customize: a "Rental desk" staff role holding the
            // approve right, named as the quote's approver; published through
            // draft, an independent approval and go-live.
            const publish = async (
              change: Parameters<typeof w.customize.draft>[0],
            ) => {
              const drafted = await w.customize.draft(change, 'visualBuilder');
              assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
              const patchId = (drafted as { patchId: string }).patchId;
              await w.customize.approve(patchId);
              const live = await w.customize.activate(patchId);
              assert.equal(live.status, 'activated', JSON.stringify(live));
            };
            // One set, one go-live (as named-approver publishes them): two
            // took 282 s of the 470 on a slow runner.
            await publish({
              kind: 'changeSet',
              patches: [
                {
                  kind: 'saveStaffRole',
                  role: {
                    roleKey: 'rental-desk',
                    label: 'Rental desk',
                    applicationPermissions: [APPROVE_RIGHT, READ_RIGHT],
                  },
                },
                {
                  kind: 'requireApproval',
                  entity: `${NS}:entity.${ORDER}`,
                  action: 'Approve',
                  approver: { kind: 'role', roleKey: 'rental-desk' },
                },
              ],
            } as Parameters<typeof w.customize.draft>[0]);
            // The owner gives the manager that role in the company, by a signed
            // staff decision. Disclosed fixtures: the accounts and the owner's
            // session are rows, and the manager and buyer act by demo cookie.
            const [tenantId, environmentId, managerId] = await viewAs(
              'manager',
              async (view) => [
                view.tenantId,
                view.environmentId,
                view.principalId,
              ],
            );
            const admin = new pg.Pool({ ...w.database.connection, max: 2 });
            try {
              await withStaffOwner(
                admin,
                w.database.connection,
                { tenantId, environmentId },
                async ({ account, give }) =>
                  give(await account('Mo Manager', managerId), 'Rental desk'),
              );
              const approvalId = await ask();
              const recordPage = new URL('/', app.baseUrl);
              recordPage.searchParams.set(
                'surface',
                `${NS}:surface.${ORDER}_detail`,
              );
              recordPage.searchParams.set('record', order);
              recordPage.searchParams.set(
                `${NS}:parameter.${ORDER}_get_legal_entity_scope`,
                COMPANY,
              );
              const pageOf = async (actor: 'manager' | 'buyer') =>
                (
                  await fetch(recordPage, {
                    headers: { cookie: `northstar-demo-actor=${actor}` },
                  })
                ).text();
              const offered = (html: string) =>
                html.includes('data-record-approval-decide') &&
                html.includes(`name="approvalId" value="${approvalId}"`);
              assert.equal(
                offered(await pageOf('buyer')),
                false,
                'the record page offers the decision to someone the owner did not name',
              );
              assert.ok(
                offered(await pageOf('manager')),
                'the named approver sees the request on the record page',
              );
              const decisions = new URL('/?recordApprovals', app.baseUrl);
              const press = await fetch(decisions, {
                method: 'POST',
                headers: {
                  origin: decisions.origin,
                  cookie: 'northstar-demo-actor=manager',
                },
                body: new URLSearchParams({
                  approvalId,
                  decision: 'APPROVED',
                  reason: 'Rate and dates checked',
                }),
              });
              assert.equal(press.status, 200);
              const decided = (
                await admin.query<{ decided_by: string; decided_as: string }>(
                  `SELECT d.decided_by::text, d.decided_as
                     FROM platform.record_move_approval_decisions d
                    WHERE d.approval_id = $1`,
                  [approvalId],
                )
              ).rows;
              assert.deepEqual(decided, [
                { decided_by: managerId, decided_as: 'named-approver' },
              ]);
            } finally {
              await admin.end();
            }
            // The form that names an approver by clicking is walked in
            // owner-clicks-approval-people; here the change is drafted.
            observed.add('G11-rental-approval');
            await move('approve', order);
            await move('accept', order);
            await move('reserve', order);
          },
        );
        assertGapsSeen(
          'postgres/combined-business-rental-approval.test.ts',
          observed,
        );
      },
    );
  },
);
