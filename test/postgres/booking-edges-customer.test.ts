// postgres-suite: postgres-235 (estimate 240 s)
/**
 * BOOKING-EDGES-1, round 6 (B1): the customer's answer on a link moves a
 * record by its own door (`platform.contact_decide`), and that record may have
 * a unit. It goes on having it, or lets go when the answer cancels it. A job
 * takes a machine in, the customer answers the estimate on the phone; then a
 * press by hand and a second job that finishes must not free the machine.
 * The customer reads and gets nothing of it.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';

import { digest } from '../../apps/api/src/staff-protocol.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  bookingRuleTargets,
  lifecycleStateField,
} from '../../packages/customization/src/booking-rules.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { edgesOver, op } from '../helpers/booking-edges-world.js';
import type { World } from '../helpers/booking-slot-ui-world.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';

const NS = 'northstar.app';
const UNIT = 'custom_machines';
const JOB = 'custom_jobs';
const HIRE = 'custom_hires';
const entity = (type: string) => `${NS}:entity.${type}`;
const named = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const lifecycle = (
  type: string,
  edges: readonly (readonly [string, string, string, 'cancels'?])[],
) => ({
  kind: 'declareLifecycle',
  entity: entity(type),
  initial: edges[0]![1],
  states: [...new Set(edges.flatMap(([, from, to]) => [from, to]))].map(
    (label) => ({ label, role: 'inProgress' }),
  ),
  transitions: edges.map(([label, from, to, cancels]) => ({
    label,
    from,
    to,
    ...(cancels ? { cancels: true } : {}),
  })),
});
const refusal = (run: Promise<unknown>) =>
  run.then(
    () => null,
    (error: unknown) => error as Error & { code?: string },
  );

test(
  'a job whose customer answers still has its unit, and lets go of it when the answer cancels the job',
  { timeout: 900_000 },
  async () => {
    await withCustomerLink('booking-edges-customer', async (f) => {
      await f.enroll();
      const { tenantId, environmentId } = f.staff;
      const definition = async () =>
        customization.applyCustomizationPatches(
          JSON.parse(
            JSON.stringify(
              (
                await f.pool.query<{ app: Record<string, unknown> }>(
                  'SELECT platform.document_app($1,$2) AS app',
                  [tenantId, environmentId],
                )
              ).rows[0]!.app,
            ),
          ) as Record<string, unknown>,
          [],
        );
      const design = async () => {
        const read = await definition();
        assert.ok(read.status === 'applied', JSON.stringify(read));
        return read.authored as never;
      };
      const sheet = {
        kind: 'addDocumentTemplateRevision',
        schemaVersion: 'northstar.document-template-revision/v1',
        templateId: `${NS}:template.custom_job_estimate`,
        revisionId: `${NS}:revision.custom_job_estimate_1`,
        previousRevisionId: null,
        entityId: entity(JOB),
        label: 'Estimate',
        documentKind: 'quote',
        headerQueryId: `${NS}:query.${JOB}_get`,
        identityFieldId: `${NS}:field.${JOB}_name`,
        currencyFieldId: null,
        format: {
          locale: 'en-CA',
          timeZone: 'America/Edmonton',
          currency: 'CAD',
          dateStyle: 'medium',
          numberGrouping: true,
          pageSize: 'LETTER',
        },
        layout: [
          { kind: 'heading', text: 'Estimate' },
          { kind: 'field', label: 'Job', fieldId: `${NS}:field.${JOB}_name` },
        ],
        pageNumbers: true,
      };
      await f.live({
        kind: 'changeSet',
        patches: [
          named('Machines'),
          named('Jobs'),
          named('Hires'),
          lifecycle(UNIT, [
            ['Send to repair', 'Available', 'In repair'],
            ['Back in service', 'In repair', 'Available'],
          ]),
          lifecycle(JOB, [
            ['Take unit in', 'New', 'Estimate sent'],
            ['Accept', 'Estimate sent', 'Accepted'],
            ['Turn down', 'Estimate sent', 'Turned down', 'cancels'],
            ['Finish', 'Accepted', 'Done'],
          ]),
          {
            kind: 'addLink',
            entity: entity(JOB),
            label: 'Machine',
            target: entity(UNIT),
            required: false,
          },
          {
            kind: 'addLink',
            entity: entity(JOB),
            target: entity('party'),
            label: 'Approver',
            recipientScope: 'tenantShared',
            required: false,
          },
          sheet,
        ],
      });
      const now = await design();
      const resources = customization.bookableResourceTargets(now);
      const resource = customization.draftBookableResource(resources, {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: entity(UNIT) },
      });
      await f.live({
        kind: 'changeSet',
        patches: [
          resource,
          customization.draftBookingSlot(
            resources,
            customization.bookingOwnerTargets(now),
            {
              kind: 'declareBookingSlot',
              bookingSlot: {
                action: 'declare',
                ownerEntityId: entity(HIRE),
                resourceEntityId: entity(UNIT),
                role: 'machine',
                roleLabel: 'Machine',
              },
            },
            [resource],
          ),
        ],
      });
      const link = draftCustomerLink(
        (await f.customize.service.targets()).customerLinkTargets ?? [],
        {
          kind: 'declareCustomerLink',
          revisionId: sheet.revisionId,
          label: 'Answer estimate',
          contactRelationId: `${NS}:relation.${JOB}_approver`,
          maximumLifetimeHours: 2,
          approveOperationId: op(`${JOB}_action_accept`),
          declineOperationId: op(`${JOB}_action_turn_down`),
        },
      );
      const booked = await design();
      const machine = (
        booked as {
          stateMachines: { machineId: string; entity: { targetId: string } }[];
        }
      ).stateMachines.find((m) => m.entity.targetId === entity(UNIT))!;
      const step = (action: string, move: string) => ({
        kind: 'addLinkedStep',
        entity: entity(JOB),
        action,
        link: `${NS}:relation.${JOB}_machine`,
        operation: op(`${UNIT}_action_${move}`),
      });
      await f.live({
        kind: 'changeSet',
        patches: [
          customization.draftResourceBlock(bookingRuleTargets(booked), {
            kind: 'declareResourceBlock',
            resourceBlock: {
              action: 'declare',
              resourceEntity: entity(UNIT),
              fieldId: lifecycleStateField(machine.machineId),
              values: [`${NS}:state.${UNIT}_in_repair`],
            },
          }),
          step('Take unit in', 'send_to_repair'),
          step('Finish', 'back_in_service'),
          link,
        ],
      });
      const disclosed = `${NS}:field.${JOB}_name`;
      await f.pool.query(
        `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
         WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
        [
          tenantId,
          environmentId,
          f.principalId,
          disclosed.replace(':field.', ':permission.customer_disclose_'),
          disclosed,
        ],
      );

      const w = edgesOver(f.world as unknown as World);
      const job = async (name: string, unit: string) =>
        (
          await f.world.create(
            JOB,
            { name },
            { machine: unit, approver: f.morgan },
          )
        ).recordId;
      const press = async (id: string, action: string, outcome: string) => {
        const reviewed = await w.review(JOB, id, action);
        const line = reviewed.review.moveLines?.[0];
        assert.equal(
          line?.outcome,
          outcome,
          `${action}: ${JSON.stringify(line)}`,
        );
        await w.confirm(JOB, action, reviewed);
      };
      /** The customer opens the issued estimate and answers on the phone. */
      const answer = async (id: string, choice: 'approve' | 'decline') => {
        const { versionId } = await f.publish(id, JOB, sheet.templateId);
        const issued = await f.staffAction(
          'issue',
          id,
          versionId,
          null,
          company,
          link.definitionId,
        );
        assert.ok(issued.contactInvitation);
        const token = new URLSearchParams(
          new URL(issued.contactInvitation).hash.slice(1),
        ).get('invite')!;
        const claims = f.identity.invitations.read(token, f.realm.origin);
        const handle = await f.redeem(
          { url: issued.contactInvitation, claims },
          await f.account(f.morgan),
        );
        assert.ok(handle, 'the named contact redeems the invitation');
        const { rows } = await f.pool.query<{ digest: string }>(
          'SELECT digest FROM platform.contact_grants WHERE grant_id=$1',
          [claims.grant],
        );
        const proof = digest(randomBytes(32).toString('base64url'));
        const session = [
          tenantId,
          environmentId,
          digest(handle),
          f.realm.generation,
          claims.grant,
        ];
        await f.reader.query(
          'SELECT platform.contact_decision_open($1,$2,$3,$4,$5,$6,$7)',
          [...session, proof, digest(randomBytes(32).toString('base64url'))],
        );
        const decided = await f.reader.query<Record<string, unknown>>(
          'SELECT * FROM platform.contact_decide($1,$2,$3,$4,$5,$6,$7,$8,$9)',
          [...session, randomUUID(), choice, rows[0]!.digest, proof],
        );
        assert.equal(decided.rows.length, 1, 'the customer could not answer');
        // What the customer gets back is what it was before holds.
        assert.deepEqual(Object.keys(decided.rows[0]!).sort(), [
          'decided_at',
          'decision',
          'digest',
          'outcome',
          'to_state',
          'version',
        ]);
      };
      const open = async (unit: string) =>
        (
          await f.pool.query<{ holder: string }>(
            `SELECT holder_id::text AS holder FROM platform.record_holds
              WHERE held_id=$1 AND let_go_at IS NULL ORDER BY taken_at`,
            [unit],
          )
        ).rows.map((row) => row.holder);
      const freed = async (unit: string) =>
        (await refusal(w.move(UNIT, unit, 'back_in_service')))?.code ?? 'freed';

      const unit = (await f.world.create(UNIT, { name: 'Loader 1' }, {}))
        .recordId;
      const first = await job('Job A', unit);
      await press(first, 'take_unit_in', 'move');
      await answer(first, 'approve');
      assert.equal(await w.state(JOB, first), 'accepted');
      assert.equal(await w.state(UNIT, unit), 'in_repair');
      assert.equal(
        await freed(unit),
        'MODULE_RECORD_STILL_HELD',
        'a unit in repair was freed by hand after its customer answered',
      );
      // A second job on the machine finishes: it stays, the first has it.
      const second = await job('Job B', unit);
      await press(second, 'take_unit_in', 'alreadyMoved');
      await answer(second, 'approve');
      await press(second, 'finish', 'stillHeld');
      assert.equal(await w.state(UNIT, unit), 'in_repair');
      assert.deepEqual(await open(unit), [first]);
      await press(first, 'finish', 'move');
      assert.equal(await w.state(UNIT, unit), 'available');

      // An answer that cancels the job lets go; the machine stays where it is.
      const third = await job('Job C', unit);
      await press(third, 'take_unit_in', 'move');
      assert.deepEqual(await open(unit), [third]);
      await answer(third, 'decline');
      assert.equal(await w.state(JOB, third), 'turned_down');
      assert.equal(await w.state(UNIT, unit), 'in_repair');
      assert.deepEqual(
        await open(unit),
        [],
        'a job the customer cancelled still has its unit',
      );
      assert.equal(await freed(unit), 'freed');

      // The customer's login may neither read nor write who has a unit.
      for (const statement of [
        'SELECT 1 FROM platform.record_holds',
        `SELECT north_star_internal.record_hold_answered('${tenantId}','${environmentId}','{}','{}','x','${first}','x')`,
        `SELECT north_star_internal.record_hold_own_move('${tenantId}','${environmentId}','{}','x','${first}','x',true)`,
        `SELECT platform.record_hold_write('${first}','moved','x','${first}',null,'x')`,
      ])
        assert.equal(
          (await refusal(f.reader.query(statement)))?.code,
          '42501',
          statement,
        );
    });
  },
);
