// postgres-suite: postgres-170 (estimate 616 s)
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';

import { digest } from '../../apps/api/src/staff-protocol.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { composedApplicationSeed } from '../../packages/domain/src/app/seed.js';
import { customerDecisionHeldBySlip } from '../../packages/postgres-provider/src/line-stock-guard.js';
import {
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import {
  ent,
  hostChange,
  lineStockMember,
  rel,
} from '../helpers/line-stock-fixture.js';
import { MANAGER } from '../helpers/line-stock-world.js';

const NS = 'northstar.app';
type Row = Record<string, unknown>;
const state = (local: string) => `${NS}:state.custom_repair_order_${local}`;

/**
 * HOLD-EDIT-1, orchestrator ruling 3b. A take-step edit strands a waiting
 * slip on a record, and the customer then decides on a link. The record
 * stands at Open, a take step, with a parts slip Ready; the customer's
 * Approve is the Parts used move (Open to Parts used, between two take
 * steps). The owner moves Take to Done only: Approve now leaves the take
 * steps but starts outside them, so the link stays (the narrowed rule), and
 * the customer decision door's own slip check (platform.contact_decide,
 * migration 0203) refuses it while the slip waits: nothing moves, staff read
 * why on the record, and once staff discard the slip the customer decides.
 *
 * Claim with an expected-red control (hold-edit-decide-slip-waits): the
 * door's one call to contact_decision_slip_waits refuses the decision.
 */
test(
  'HOLD-EDIT-1 ruling 3b: after a take-step edit strands a waiting slip, the customer decision is refused, nothing moves, staff read why, and it works once the slip is discarded',
  { timeout: 1_500_000 },
  async () => {
    await withCustomerLink('hold-edit-decide', async (f) => {
      await f.enroll();
      const { tenantId, environmentId } = f.staff;
      const ORDER = ent('repair_order');
      const LINES = rel('repair_order_lines_parent');
      const field = (local: string) => `${NS}:field.custom_${local}`;
      // The repair order, a customer to approve it, a Revised step, and
      // "Lines take stock" with Take at Open, Parts used and Revised.
      // Created in one change set, as Customize does for a new record type.
      const host = hostChange() as { kind: string; patches: Row[] };
      const lifecycle = host.patches.find(
        (p) => p.kind === 'declareLifecycle',
      )! as { states: Row[]; transitions: Row[] };
      lifecycle.states.push({ label: 'Revised', role: 'inProgress' });
      lifecycle.transitions.push({
        label: 'Revise',
        from: 'Open',
        to: 'Revised',
      });
      host.patches.push({
        kind: 'addLink',
        entity: ORDER,
        target: `${NS}:entity.party`,
        label: 'Approver',
        recipientScope: 'tenantShared',
        required: false,
      });
      await f.live(host);
      await f.live(
        lineStockMember(
          { noun: 'parts' },
          {
            take: {
              when: 'button',
              inStates: [state('open'), state('parts_used'), state('revised')],
            },
          },
        ),
      );
      const sheet = {
        kind: 'addDocumentTemplateRevision',
        schemaVersion: 'northstar.document-template-revision/v1',
        templateId: `${NS}:template.custom_repair_estimate`,
        revisionId: `${NS}:revision.custom_repair_estimate_1`,
        previousRevisionId: null,
        entityId: ORDER,
        label: 'Repair estimate',
        documentKind: 'quote',
        headerQueryId: `${NS}:query.custom_repair_order_get`,
        identityFieldId: field('repair_order_name'),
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
          {
            kind: 'field',
            label: 'Repair',
            fieldId: field('repair_order_name'),
          },
        ],
        pageNumbers: true,
      };
      await f.live(sheet);
      const targets =
        (await f.customize.service.targets()).customerLinkTargets ?? [];
      const offered = targets.find((x) => x.revisionId === sheet.revisionId)!;
      const moveOf = (label: string) =>
        offered.moves!.find((m) => m.label === label)!.operationId;
      const link = draftCustomerLink(targets, {
        kind: 'declareCustomerLink',
        revisionId: sheet.revisionId,
        label: 'Approve repair',
        contactRelationId: `${NS}:relation.custom_repair_order_approver`,
        maximumLifetimeHours: 2,
        approveOperationId: moveOf('Parts used'),
        declineOperationId: moveOf('Revise'),
      });
      await f.live(link);
      const disclosed = field('repair_order_name');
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

      // Stock at the van: the demo seed's item and location, ten on hand.
      const seed = composedApplicationSeed('distributor');
      const seeded = (kind: string) =>
        seed.find((r) => r.operationId === `${NS}:operation.${kind}_create`)!
          .recordId;
      const item = seeded('item'),
        van = seeded('location');
      const baseUnit = String(
        (await f.world.read('item', item)).values[`${NS}:field.item_base_unit`],
      );
      const opening = randomUUID();
      const at = new Date().toISOString();
      await f.world.create(
        'inventory_transaction',
        {
          actor_id: 'fixture',
          effective_at: at,
          recorded_at: at,
          reason_code: 'SETUP',
          reason_narrative: 'Opening balance',
          source_id: opening,
          source_type: 'inventoryTransaction',
          state: `${NS}:option.inventory_transaction_state_draft`,
          type: `${NS}:option.inventory_transaction_type_adjustment`,
        },
        {},
        opening,
      );
      await f.world.create(
        'inventory_transaction_line',
        {
          item_id: item,
          to_location_id: van,
          line_number: '1',
          quantity: '10',
          unit_id: baseUnit,
        },
        { transaction: opening },
      );
      {
        const post = `${NS}:operation.inventory_transaction_post`;
        const runtime = f.app.runtime;
        const needsReview = await runtime.entry.run(MANAGER, async (v) =>
          requiresIssueReview(v, post),
        );
        const result = needsReview
          ? await runtime.entry.run(MANAGER, async (v) => {
              const reviewed =
                await runtime.operationGateway.prepareIssueConfirmation(
                  v,
                  post,
                  opening,
                  company,
                );
              return runtime.operationGateway.invoke(
                v,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: post,
                  input: reviewed.review.input,
                  confirmationGrant: reviewed.grant,
                  idempotencyKey: randomUUID(),
                },
                runtime.operationMediation.issueInvocation(v, 'UI'),
              );
            })
          : await f.world.invoke('inventory_transaction_post', {
              recordId: opening,
              expectedRevision: 1,
            });
        assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
      }

      // A repair order at Open with one stocked line, and a slip waiting.
      const recordId = randomUUID();
      const made = await f.world.invoke('custom_repair_order_create', {
        recordId,
        legalEntityId: company,
        values: { [field('repair_order_name')]: 'RO-STRANDED' },
        relations: {
          [rel('repair_order_take_from')]: van,
          [rel('repair_order_approver')]: f.morgan,
        },
      });
      assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
      const line = await f.world.invoke('custom_repair_order_lines_create', {
        recordId: randomUUID(),
        legalEntityId: company,
        values: {
          [field('repair_order_lines_line_number')]: '1',
          [field('repair_order_lines_description')]: 'Hose',
          [field('repair_order_lines_qty')]: '1',
        },
        relations: {
          [LINES]: recordId,
          [rel('repair_order_lines_item')]: item,
        },
      });
      assert.equal(line.outcome, 'succeeded', JSON.stringify(line));
      const taken = await f.world.invoke(
        'custom_repair_order_lines_stock_draft_take',
        { recordId },
      );
      assert.equal(taken.outcome, 'succeeded', JSON.stringify(taken));

      // Physical names from the released plan, for reads only.
      const physical = async (entityId: string, machine: string) =>
        (
          await f.pool.query<{ tab: string; state: string }>(
            `SELECT ent->>'physicalTableName' AS tab,
               (SELECT c->>'physicalName' FROM jsonb_array_elements(ent->'columns') c
                 WHERE c->>'canonicalFieldId'=$4) AS state
             FROM platform.document_storage($1,$2) storage, jsonb_array_elements(storage->'entities') ent
             WHERE ent->>'entityId'=$3`,
            [
              tenantId,
              environmentId,
              entityId,
              `${NS}:derived_state_field.machine.custom_${machine}`,
            ],
          )
        ).rows[0]!;
      const header = await physical(ORDER, 'repair_order');
      const slipTable = await physical(
        ent('repair_order_lines_stock_slip'),
        'repair_order_lines_stock_slip',
      );
      const stateOf = async () =>
        (
          await f.pool.query<{ state: string }>(
            `SELECT "${header.state}" AS state FROM north_star_module."${header.tab}" WHERE record_id=$1`,
            [recordId],
          )
        ).rows[0]!.state;
      const slipOf = (
        await f.pool.query<{ relation: string; name: string }>(
          `SELECT (SELECT r #>> '{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r
                    WHERE r->>'relationId'=$3) AS relation,
                  (SELECT c->>'physicalName' FROM jsonb_array_elements(ent->'columns') c
                    WHERE c->>'canonicalFieldId'=$4) AS name
             FROM platform.document_storage($1,$2) storage, jsonb_array_elements(storage->'entities') ent
            WHERE ent->>'entityId'=$5`,
          [
            tenantId,
            environmentId,
            rel('repair_order_lines_stock_slip_repair_order'),
            field('repair_order_lines_stock_slip_name'),
            ent('repair_order_lines_stock_slip'),
          ],
        )
      ).rows[0]!;
      // This record's slips only.
      const slip = async () =>
        (
          await f.pool.query<{ id: string; name: string; state: string }>(
            `SELECT record_id::text AS id, "${slipOf.name}" AS name, "${slipTable.state}" AS state
               FROM north_star_module."${slipTable.tab}" WHERE "${slipOf.relation}"=$1 ORDER BY 2`,
            [recordId],
          )
        ).rows;
      const readied = await slip();
      assert.deepEqual(
        readied.map((r) => r.state),
        [`${NS}:state.custom_repair_order_lines_stock_slip_ready`],
        'Take readied one slip',
      );
      // The owner moves Take to Done only. Approve (Open to Parts used)
      // now leaves the take steps from outside them: the change applies.
      await f.live({
        kind: 'extendLifecycle',
        entity: ORDER,
        states: [],
        transitions: [],
        stock: { lines: LINES, takeIn: ['Done'] },
      });

      const waiting = (await slip())[0]!;
      assert.deepEqual(
        waiting,
        readied[0],
        'publishing the take-step edit left the slip as it was',
      );

      // Staff issue the estimate to the customer, who opens it.
      const versionId = (
        await f.publish(recordId, 'custom_repair_order', sheet.templateId)
      ).versionId;
      const issued = await f.staffAction(
        'issue',
        recordId,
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
      const grantDigest = (
        await f.pool.query<{ digest: string }>(
          'SELECT digest FROM platform.contact_grants WHERE grant_id=$1',
          [claims.grant],
        )
      ).rows[0]!.digest;
      const approve = async () => {
        const proof = digest(randomBytes(32).toString('base64url'));
        const opened = await f.reader.query<{ opened: boolean }>(
          'SELECT platform.contact_decision_open($1,$2,$3,$4,$5,$6,$7) AS opened',
          [
            tenantId,
            environmentId,
            digest(handle),
            f.realm.generation,
            claims.grant,
            proof,
            digest(randomBytes(32).toString('base64url')),
          ],
        );
        assert.equal(opened.rows[0]?.opened, true);
        return (
          await f.reader.query<{ to_state: string }>(
            'SELECT * FROM platform.contact_decide($1,$2,$3,$4,$5,$6,$7,$8,$9)',
            [
              tenantId,
              environmentId,
              digest(handle),
              f.realm.generation,
              claims.grant,
              randomUUID(),
              'approve',
              grantDigest,
              proof,
            ],
          )
        ).rows;
      };

      // Refused while the stranded slip waits: nothing moved.
      assert.deepEqual(
        await approve(),
        [],
        'a customer decision moved a record out of the take steps while its slip waits',
      );
      assert.equal(await stateOf(), state('open'));
      assert.equal(
        (await slip())[0]?.state,
        `${NS}:state.custom_repair_order_lines_stock_slip_ready`,
      );
      // Staff read why on the record, in plain words.
      const access = await f.app.runtime.entry.run({}, (v) =>
        f.app.runtime.documents!.contactAccess!(v, {
          surfaceId: `${NS}:surface.custom_repair_order_detail`,
          recordId,
          companyId: company,
        }),
      );
      assert.ok(access.events.some((e) => e.event === 'refuse'));
      const slipName = waiting.name;
      // Both moves of the link now leave the take steps from Open.
      assert.deepEqual(access.notices, [
        customerDecisionHeldBySlip(
          'Approve repair',
          'approve',
          'parts',
          slipName,
        ),
        customerDecisionHeldBySlip(
          'Approve repair',
          'decline',
          'parts',
          slipName,
        ),
      ]);

      // Staff discard the slip; the customer's decision now goes through.
      const discarded = await f.world.invoke(
        'custom_repair_order_lines_stock_slip_action_discard',
        {
          recordId: waiting.id,
          expectedRevision: (
            await f.world.read(
              'custom_repair_order_lines_stock_slip',
              waiting.id,
            )
          ).revision,
        },
      );
      assert.equal(discarded.outcome, 'succeeded', JSON.stringify(discarded));
      const decided = await approve();
      assert.equal(
        decided.length,
        1,
        'the customer decides once nothing waits',
      );
      assert.equal(decided[0]!.to_state, state('parts_used'));
      assert.equal(await stateOf(), state('parts_used'));
      const after = await f.app.runtime.entry.run({}, (v) =>
        f.app.runtime.documents!.contactAccess!(v, {
          surfaceId: `${NS}:surface.custom_repair_order_detail`,
          recordId,
          companyId: company,
        }),
      );
      assert.equal(after.notices, undefined);

      // BATCH-249A (review M1): a record the customer has already decided
      // on reads no notice, even with a slip Ready: the decision cannot be
      // made from Parts used. The slip is put back to Ready directly (Take
      // works only at Done now), so a slip really waits on this record.
      await f.pool.query(
        `UPDATE north_star_module."${slipTable.tab}" SET "${slipTable.state}"=$2 WHERE record_id=$1`,
        [waiting.id, `${NS}:state.custom_repair_order_lines_stock_slip_ready`],
      );
      assert.deepEqual(
        (await slip()).map((r) => r.state),
        [`${NS}:state.custom_repair_order_lines_stock_slip_ready`],
      );
      const decidedAccess = await f.app.runtime.entry.run({}, (v) =>
        f.app.runtime.documents!.contactAccess!(v, {
          surfaceId: `${NS}:surface.custom_repair_order_detail`,
          recordId,
          companyId: company,
        }),
      );
      assert.equal(
        decidedAccess.notices,
        undefined,
        'a record the customer already decided on read a customer-decision notice',
      );
    });
  },
);
