// postgres-suite: postgres-125 (estimate 335 s)
/**
 * COMBINED-BUSINESS-1, operating shard: rental. The combined rental, repair
 * and distribution application (all fifteen publishable changes installed;
 * each is published through review and activation in its own publishing
 * shard, combined-business-publish-*) rents one unit out and back: the owner
 * names the quote's approver in Customize (OWNER-APPROVER-1: a staff role,
 * published through draft, independent approval and go-live), the named
 * approver decides the request on the record page, and the quote is
 * accepted and reserved; the tracked Unit
 * booking is held, confirmed, handed over and returned; the order moves Out
 * and Returned. Every step the combined business cannot do through
 * owner-configurable blocks is observed as a named gap
 * (test/helpers/combined-business-gaps.ts), never worked around.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import { DATE_TIME_VALUE_VERSION } from '../../packages/canonical-model/src/date-time-field.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { withStaffOwner } from '../helpers/staff-role-assignment.js';
import { ids, q } from '../agent/arrange.js';
import { COMBINED_BUSINESS_GAPS } from '../helpers/combined-business-gaps.js';
import {
  combinedBatches,
  withCombinedBusiness,
} from '../helpers/combined-business-world.js';

const fld = (local: string) => `${NS}:field.custom_${local}`;
const rel = (local: string) => `${NS}:relation.custom_${local}`;
const ORDER = 'custom_rental_order';
const APPROVE = `${NS}:operation.${ORDER}_action_approve`;
const APPROVE_RIGHT = `${NS}:permission.${ORDER}_approve_approve`;
const READ_RIGHT = `${NS}:permission.${ORDER}_read`;

/** Wall-clock minutes in the company's business calendar (America/Edmonton). */
function civil(at: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Edmonton',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

test(
  'the combined business rents a unit out and back',
  { timeout: 470_000 },
  async (t) => {
    const batches = combinedBatches();
    await withCombinedBusiness(
      'combined-rental',
      { from: batches.length, to: batches.length },
      async (w) => {
        const { world, app } = w;
        const { lethbridge } = ids();
        const observed = new Set<string>();
        const movements = async () =>
          (await world.list(q('inventory_movement_list'))).length;
        const startMovements = await movements();
        const employee = { actor: 'buyer' as const };
        const revision = async (recordId: string) =>
          (await world.read(ORDER, recordId)).revision;
        const move = async (action: string, recordId: string) => {
          const r = await world.invoke(
            `${ORDER}_action_${action}`,
            { recordId, expectedRevision: await revision(recordId) },
            employee,
          );
          assert.equal(r.outcome, 'succeeded', JSON.stringify(r));
        };

        // G10: no rate-plan binding survives into the combined application.
        assert.ok(
          batches
            .flatMap((b) => (b.kind === 'changeSet' ? b.patches : [b]))
            .every((m) => m.kind !== 'bindRatePlan'),
        );
        observed.add('G10-rental-charges');

        const unit = await world.create('custom_equipment', {
          name: 'Excavator 7',
          serial: 'EX-7',
          status: `${NS}:option.custom_equipment_status_ready`,
        });
        const order = randomUUID();
        const now = Date.now();
        const created = await world.invoke(
          `${ORDER}_create`,
          {
            recordId: order,
            legalEntityId: COMPANY,
            values: {
              [fld('rental_order_name')]: 'Excavator for a week',
              [fld('rental_order_currency')]: 'CAD',
              [fld('rental_order_start')]: {
                schemaVersion: DATE_TIME_VALUE_VERSION,
                civil: civil(new Date(now)),
              },
              [fld('rental_order_end')]: {
                schemaVersion: DATE_TIME_VALUE_VERSION,
                civil: civil(new Date(now + 7 * 86_400_000)),
              },
            },
            relations: { [rel('rental_order_customer')]: lethbridge },
          },
          employee,
        );
        assert.equal(created.outcome, 'succeeded', JSON.stringify(created));

        await t.test(
          'the owner names the approver; the named approver decides on the record page; then accepted and reserved',
          async () => {
            await assert.rejects(
              move('approve', order),
              /This action needs an approval of the current version of the record\./u,
            );
            const viewAs = <T>(
              actor: 'manager' | 'buyer',
              run: (view: RequestRuntimeView) => Promise<T>,
            ) =>
              app.runtime.entry.run(
                { headers: { cookie: `northstar-demo-actor=${actor}` } },
                run,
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
            await publish({
              kind: 'saveStaffRole',
              role: {
                roleKey: 'rental-desk',
                label: 'Rental desk',
                applicationPermissions: [APPROVE_RIGHT, READ_RIGHT],
              },
            } as Parameters<typeof w.customize.draft>[0]);
            await publish({
              kind: 'requireApproval',
              entity: `${NS}:entity.${ORDER}`,
              action: 'Approve',
              approver: { kind: 'role', roleKey: 'rental-desk' },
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
              // The employee asks, through the record approvals gateway.
              const approvalId = await viewAs('buyer', async (view) =>
                app.runtime.recordApprovals.submit(view, APPROVE, {
                  recordId: order,
                  expectedRevision: await revision(order),
                }),
              );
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
            // Still a gap: no form in Customize puts an approval on or names its
            // approver (the drafts above were made without clicks).
            observed.add('G11-rental-approval');
            await move('approve', order);
            await move('accept', order);
            await move('reserve', order);
          },
        );

        await t.test(
          'the unit is booked, handed over and returned; the order goes Out and back',
          async () => {
            const call = async (
              verb: string,
              args: Record<string, unknown>,
            ) => {
              const r = await world.invoke(
                `${ORDER}_unit_${verb}`,
                {
                  recordId: order,
                  expectedRevision: await revision(order),
                  arguments: args,
                } as never,
                employee,
              );
              assert.equal(r.outcome, 'succeeded', JSON.stringify(r));
              return r.capabilityResult as {
                bookingId: string;
                revision: number;
                state: string;
              };
            };
            // Booked from the next whole minute (a booking cannot start in
            // the past); the hand-over waits for it (it must fall inside the
            // agreed hours). The booking engine reads the database clock.
            const next = Math.ceil(Date.now() / 60_000) * 60_000;
            const from = next - Date.now() < 15_000 ? next + 60_000 : next;
            const held = await call('hold', {
              resourceId: unit.recordId,
              quantity: '1',
              interval: {
                kind: 'time',
                start: civil(new Date(from)),
                end: civil(new Date(from + 8 * 3_600_000)),
              },
            });
            assert.equal(held.state, 'hold');
            const confirmed = await call('confirm', {
              bookingId: held.bookingId,
              bookingRevision: held.revision,
            });
            assert.equal(confirmed.state, 'confirmed');
            await new Promise((done) =>
              setTimeout(done, Math.max(0, from - Date.now()) + 3_000),
            );
            const out = await call('start', {
              bookingId: held.bookingId,
              bookingRevision: confirmed.revision,
              effectiveAt: new Date(Date.now() - 1_000).toISOString(),
              reason: 'Handed over at the yard',
            });
            assert.equal(out.state, 'inUse');
            await move('send_out', order);
            const back = await call('return', {
              bookingId: held.bookingId,
              bookingRevision: out.revision,
              reason: null,
            });
            assert.equal(back.state, 'returned');
            await move('return', order);
            // G12: the unit went out and came back with no stock movement.
            assert.equal(await movements(), startMovements);
            observed.add('G12-rental-not-stock');
          },
        );

        assert.deepEqual(
          [...observed].sort(),
          COMBINED_BUSINESS_GAPS.filter(
            (g) => g.seenIn === 'postgres/combined-business-rental.test.ts',
          )
            .map((g) => g.id)
            .sort(),
        );
      },
    );
  },
);
