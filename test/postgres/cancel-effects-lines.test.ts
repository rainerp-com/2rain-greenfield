// postgres-suite: postgres-302 (estimate 200 s)
/**
 * CANCEL-EFFECTS-1 review fixes on PostgreSQL, on a Visit whose line table
 * "Items" owns a booking role of its own ("Item unit"; Customize offers a
 * line table as a booking owner) and whose second cancelling move, Void
 * (Order -> Voided), needs a staff approval:
 * - ruling 6 / review M1.3: a line's open booking blocks Drop as the visit's
 *   own booking does (the one read, migration 0205, reads the record's lines);
 * - ruling 5 / review B2: the person pressing Drop on the record page sees
 *   the refusal's sentence, not the generic "cannot yet present" page;
 * - ruling 5: the same for the press after an approved request (Void), and
 *   the decision survives the refusal: once the booking is cancelled the
 *   same approval moves the visit.
 *
 * Controls (test/evidence/CANCEL-EFFECTS-1.expected-red.json):
 * cancel-effects-line-booking-ignored, cancel-effects-page-generic.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import {
  renderSurfaceRuntimeWithData,
  submitSurfaceRuntimeIntent,
} from '../../apps/web/src/surface-runtime.js';
import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  CANCEL_STATE,
  cancellingLinesRelease,
} from '../helpers/cancel-effects-fixture.js';
import {
  PAGE,
  SCOPE,
  hold,
  interval,
  manager,
  verb,
  visitWorld,
  type World,
} from '../helpers/booking-slot-ui-world.js';

const STATE_FIELD = `${NS}:derived_state_field.machine.custom_visit`;
const VOIDED = `${NS}:state.custom_visit_voided`;
const VOID = `${NS}:operation.custom_visit_action_void`;
const VOID_DECIDER = `${NS}:permission.custom_visit_approve_void`;
const stateOf = async (w: World, recordId: string) =>
  (await w.read('custom_visit', recordId)).values[STATE_FIELD];
const move = async (w: World, recordId: string, name: string) => {
  try {
    await w.invoke(`custom_visit_action_${name}`, {
      recordId,
      expectedRevision: (await w.read('custom_visit', recordId)).revision,
    });
    return 'succeeded';
  } catch (error) {
    const e = error as { code?: string; message?: string };
    return `${String(e.code)}: ${String(e.message)}`;
  }
};
const live = (admin: pg.Pool, recordId: string) =>
  admin
    .query<{ state: string }>(
      `SELECT c.state FROM platform.booking_commitments c
         JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE o.record_id=$1 AND c.state IN ('hold','confirmed','inUse')`,
      [recordId],
    )
    .then((r) => r.rows.map((row) => row.state));

/** The record page, and a press of one of its move buttons as a form post. */
function recordPage(w: World, recordId: string) {
  const pageUrl =
    '/?' +
    new URLSearchParams({ surface: PAGE, record: recordId, [SCOPE]: COMPANY });
  const gateways = {
    queryGateway: w.runtime.queryGateway,
    operationGateway: w.runtime.operationGateway,
    operationMediation: w.runtime.operationMediation,
  };
  const hidden = (html: string) =>
    Object.fromEntries(
      Array.from(
        html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu),
        (m) => [m[1]!, m[2]!.replaceAll('&quot;', '"')],
      ),
    );
  return async (label: string) => {
    const page = await w.runtime.entry.run(manager, (view) =>
      renderSurfaceRuntimeWithData(view, pageUrl, gateways),
    );
    assert.equal(page.statusCode, 200);
    const form = Array.from(
      page.html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/gu),
      (m) => m[1]!,
    ).find((f) => new RegExp(`>\\s*${label}\\s*</button>`, 'u').test(f));
    assert.ok(form, `the record page offers ${label}`);
    const fields: Record<string, string> = hidden(form);
    const button = new RegExp(
      `<button[^>]*\\bname="([^"]+)"[^>]*\\bvalue="([^"]*)"[^>]*>\\s*${label}\\s*</button>`,
      'u',
    ).exec(form);
    if (button) fields[button[1]!] = button[2]!;
    const press = (input: Record<string, string>) =>
      w.runtime.entry.run(manager, (view) =>
        submitSurfaceRuntimeIntent(view, pageUrl, input, gateways),
      );
    let answer = await press(fields);
    // A move a person confirms: confirm, as the page asks.
    if (answer.statusCode === 200 && /name="confirm/u.test(answer.html))
      answer = await press(hidden(answer.html));
    return answer;
  };
}
const SENTENCE = (move: string, listed: string) =>
  `<p data-move-refusal-sentence>${move} cannot go ahead while this record has an open booking: ${listed}. Cancel or return the booking first, then ${move} again. Nothing was changed.</p>`;

test('CANCEL-EFFECTS-1 review fixes: line bookings, the page sentence, the approved request', async (t) => {
  const { world: w, unit } = await visitWorld(
    'cancel-effects-lines',
    cancellingLinesRelease(),
  );
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const u1 = await unit('U-1');
    const u2 = await unit('U-2');
    const u3 = await unit('U-3');
    const at = async (name: string, steps: readonly string[]) => {
      const v = await w.create('custom_visit', { name });
      for (const step of steps)
        assert.equal(await move(w, v.recordId, step), 'succeeded', step);
      return v.recordId;
    };

    await t.test(
      "a line's open booking blocks Drop by its role's name; once cancelled, Drop goes ahead",
      async () => {
        const v = await w.create('custom_visit', { name: 'Visit L' });
        const line = await w.create(
          'custom_visit_lines',
          { name: 'Generator', line_number: '1' },
          { parent: v.recordId },
        );
        for (const step of ['accept', 'sign'])
          assert.equal(await move(w, v.recordId, step), 'succeeded', step);
        const held = (
          await w.invoke('custom_visit_lines_item_unit_hold', {
            recordId: line.recordId,
            expectedRevision: (
              await w.read('custom_visit_lines', line.recordId)
            ).revision,
            arguments: {
              resourceId: u1.recordId,
              quantity: '1',
              interval: interval('09:00', '12:00'),
            },
          })
        ).capabilityResult as { bookingId: string; revision: number };
        assert.deepEqual(await live(admin, line.recordId), ['hold']);
        assert.equal(
          await move(w, v.recordId, 'drop'),
          'MODULE_MOVE_BOOKINGS_OPEN: Drop cannot go ahead while this record has an open booking: Item unit (held). Cancel or return the booking first, then Drop again. Nothing was changed.',
        );
        assert.equal(await stateOf(w, v.recordId), CANCEL_STATE('contract'));
        await w.invoke('custom_visit_lines_item_unit_cancel', {
          recordId: line.recordId,
          expectedRevision: (await w.read('custom_visit_lines', line.recordId))
            .revision,
          arguments: {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
            reason: null,
          },
        });
        assert.equal(await move(w, v.recordId, 'drop'), 'succeeded');
        assert.equal(await stateOf(w, v.recordId), CANCEL_STATE('dropped'));
      },
    );

    await t.test(
      'pressing Drop on the record page shows the sentence, with the code as reference',
      async () => {
        const v = await at('Visit P', ['accept', 'sign']);
        await hold(
          w,
          await w.read('custom_visit', v),
          u2.recordId,
          '13:00',
          '14:00',
        );
        const answer = await recordPage(w, v)('Drop');
        assert.equal(answer.statusCode, 422, answer.html.slice(0, 2000));
        assert.ok(
          answer.html.includes(SENTENCE('Drop', 'Equipment (held)')),
          answer.html.slice(0, 4000),
        );
        assert.match(
          answer.html,
          /Reference: <code>MODULE_MOVE_BOOKINGS_OPEN<\/code>/u,
        );
        assert.ok(
          !answer.html.includes('cannot yet present in plain language'),
        );
        assert.equal(await stateOf(w, v), CANCEL_STATE('contract'));
      },
    );

    await t.test(
      'the press after an approved request shows the sentence too; the approval survives and moves the visit once the booking is cancelled',
      async () => {
        const v = await at('Visit R', ['accept']);
        const held = await hold(
          w,
          await w.read('custom_visit', v),
          u3.recordId,
          '15:00',
          '16:00',
        );
        const [tenantId, environmentId, managerId] = await w.runtime.entry.run(
          manager,
          async (view) => [view.tenantId, view.environmentId, view.principalId],
        );
        const contextFor = (principalId: string) =>
          new AuthenticatedRequestEntryAdapter(async () => ({
            tenantId,
            environmentId,
            principalId,
          })).enter({});
        // A second person holding the Void approval in this company.
        const approver = randomUUID();
        const roleId = randomUUID();
        await admin.query(
          `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
           VALUES ($1, $2, $3, $4)`,
          [tenantId, environmentId, roleId, `ce-${roleId.slice(0, 8)}`],
        );
        await admin.query(
          `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            tenantId,
            environmentId,
            roleId,
            VOID_DECIDER,
            `${NS}:entity.custom_visit`,
          ],
        );
        await admin.query(
          `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [tenantId, environmentId, randomUUID(), approver, roleId, COMPANY],
        );
        // The approval service runs on the unprivileged runtime login.
        const runtimeUrl = new URL(w.databaseUrl);
        runtimeUrl.username = 'north_star_runtime';
        const runtimePool = new pg.Pool({
          connectionString: runtimeUrl.toString(),
          max: 2,
        });
        try {
          const approvals = new PostgresMoveApprovalService(runtimePool);
          const asked = await w.runtime.entry.run(manager, async (view) =>
            approvals.request(view, await contextFor(managerId as string), {
              operationId: VOID,
              recordId: v,
              expectedRevision: (await w.read('custom_visit', v)).revision,
            }),
          );
          const approvalId = String(asked);
          assert.match(approvalId, /^[0-9a-f-]{36}$/u);
          assert.equal(
            await w.runtime.entry.run(manager, async (view) =>
              approvals.decide(view, await contextFor(approver), {
                operationId: VOID,
                recordId: v,
                approvalId,
                decision: 'APPROVED',
              }),
            ),
            'decided',
          );
        } finally {
          await runtimePool.end();
        }
        const press = recordPage(w, v);
        const refused = await press('Void');
        assert.equal(refused.statusCode, 422, refused.html.slice(0, 2000));
        assert.ok(
          refused.html.includes(SENTENCE('Void', 'Equipment (held)')),
          refused.html.slice(0, 4000),
        );
        assert.equal(await stateOf(w, v), CANCEL_STATE('order'));
        // The person cancels the booking; the same approval then voids.
        await verb(w, 'cancel', v, held.bookingId, held.revision);
        const voided = await press('Void');
        assert.notEqual(voided.statusCode, 422, voided.html.slice(0, 2000));
        assert.equal(await stateOf(w, v), VOIDED);
      },
    );
  } finally {
    await admin.end();
    await w.close();
  }
});
