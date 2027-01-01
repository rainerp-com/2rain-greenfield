// postgres-suite: postgres-619 (estimate 238 s)
/**
 * UPGRADE-REPAIR-1, slice 2: a design that this company never had live does not
 * go live while a clock runs that nobody could stop in it; a step back always
 * does, and says before the press what stays open; and an open request for a yes
 * that the design asks for no more is taken back by the change. Shown on types
 * that are made up here, by their own people and buttons, and with a version of
 * ours that leaves a clock out.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { renderSurfaceRuntimeWithData } from '../../apps/web/src/surface-runtime.js';
import { timeEntriesChange } from '../../packages/customization/src/time-clock.js';
import { takenBackWords } from '../../packages/runtime/src/record-approvals.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  timeClockRelease,
  timeClockReleaseWithoutDelivery,
} from '../helpers/time-clock-fixture.js';
import { timeWorld } from '../helpers/time-clock-world.js';

const KILN = 'custom_kiln';
const DELIVERY = 'custom_delivery';
const kiln = `${NS}:entity.${KILN}`;
const FIRE = `${NS}:operation.${KILN}_action_fire`;
const field = (label: string) => ({
  kind: 'addField',
  entity: kiln,
  screens: 'record',
  field: { type: 'text', label },
});
const yes = (required: boolean, action = 'Fire') => ({
  kind: 'requireApproval',
  entity: kiln,
  action,
  ...(required ? {} : { required }),
});

test('what is under way: a new design waits for it, a step back says it, a request for a yes is taken back', async () => {
  const compiledApplication = timeClockRelease();
  const w = await timeWorld('under-way-kept', compiledApplication);
  // The clock of the test world is a table beside the design; the real one here.
  await w.admin.query(`
    CREATE OR REPLACE FUNCTION north_star_internal.time_now() RETURNS timestamptz
      LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS
      $$ BEGIN RETURN clock_timestamp(); END $$;
    DROP TABLE public.time_test_clock`);
  const opened = (release: ReturnType<typeof timeClockRelease>) =>
    openCustomizeService({
      databaseUrl: w.world.databaseUrl,
      tenantSlug: w.world.tenantSlug,
      compiledApplication: release,
    });
  const { service, close } = await opened(compiledApplication);
  let closeNext: (() => Promise<void>) | undefined;
  const publish = async (change: unknown) => {
    const draft = await service.draft(change, 'visualBuilder');
    assert.ok(
      draft.status === 'drafted',
      JSON.stringify(draft).slice(0, 1_500),
    );
    await service.approve(draft.patchId);
    await service.activate(draft.patchId);
    return draft.patchId;
  };
  const live = async () => (await service.status()).activeReleaseId;
  try {
    await publish({
      kind: 'changeSet',
      patches: [
        {
          kind: 'addRecordType',
          label: 'Kiln',
          companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
          kind: 'declareLifecycle',
          entity: kiln,
          initial: 'Cold',
          states: [
            { label: 'Cold', role: 'inProgress' },
            { label: 'Hot', role: 'success' },
          ],
          transitions: [
            { from: 'Cold', to: 'Hot', label: 'Fire' },
            { from: 'Hot', to: 'Cold', label: 'Cool' },
          ],
        },
        yes(true),
        yes(true, 'Cool'),
      ],
    });
    const record = await w.record(KILN, 'Big kiln');
    const ask = async () => {
      const { revision } = await w.world.read(KILN, record);
      await w.run('buyer', (view) =>
        w.world.runtime.recordApprovals.submit(
          view,
          FIRE,
          { recordId: record, expectedRevision: revision },
          COMPANY,
        ),
      );
    };
    const requests = async () =>
      (
        await w.admin.query<{
          status: string;
          decided: string | null;
          by_design: boolean;
          open: boolean;
        }>(
          `SELECT status, decided_by::text AS decided, withdrawn_at IS NULL AS open,
                  coalesce(withdrawn_by_release::text=$2, false) AS by_design
             FROM platform.record_move_approvals WHERE record_id=$1 ORDER BY requested_at`,
          [record, await live()],
        )
      ).rows;
    const toldTo = (actor: 'buyer' | 'manager') =>
      w.run(actor, (view) =>
        w.world.runtime.recordApprovals.takenBack!(view, {
          entityId: kiln,
          recordId: record,
          companyId: COMPANY,
        }),
      );
    // What keeps the lines of a record from being moved (0360).
    const keeps = async () =>
      w.asRuntime('manager', async (client) =>
        (
          await client.query<{ what: string }>(
            'SELECT what FROM platform.lines_move_facts($1,$2,$3)',
            [COMPANY, [kiln], [record]],
          )
        ).rows
          .map(({ what }) => what)
          .filter((what) => what === 'approval'),
      );

    // Somebody asks for a yes. A change that leaves that step alone, and takes the
    // yes off another one, goes live and leaves the request there; the one that takes the yes away goes live
    // too, and takes back the request, though it is of an older generation.
    await ask();
    await publish({
      kind: 'changeSet',
      patches: [field('Shelf'), yes(false, 'Cool')],
    });
    assert.deepEqual(await requests(), [
      { status: 'PENDING', decided: null, by_design: false, open: true },
    ]);
    assert.deepEqual(await keeps(), ['approval']);
    const without = await service.draft(yes(false), 'visualBuilder');
    assert.ok(without.status === 'drafted', JSON.stringify(without));
    assert.deepEqual(
      (await service.status()).patches.find(
        ({ patchId }) => patchId === without.patchId,
      )?.underWay,
      [
        '1 request waits for a yes to “Fire”, and no yes to that is asked for any more. It is taken back when this goes live, by this change and not by a person; whoever asked reads it on the record.',
      ],
    );
    await service.approve(without.patchId);
    await service.activate(without.patchId);
    assert.deepEqual(
      await requests(),
      [{ status: 'PENDING', decided: null, by_design: true, open: false }],
      'a request that nobody can answer any more stays open for ever',
    );
    assert.deepEqual(await keeps(), []);
    const [told] = await toldTo('buyer');
    assert.equal(told?.operationId, FIRE);
    assert.equal(told.hadYes, false);
    assert.deepEqual(await toldTo('manager'), [], 'told to somebody else');
    const page = async (actor: 'buyer' | 'manager') => {
      const { html } = await w.run(actor, (view) =>
        renderSurfaceRuntimeWithData(
          view,
          `/?${new URLSearchParams({
            surface: `${NS}:surface.${KILN}_detail`,
            record,
            [`${NS}:parameter.${KILN}_get_legal_entity_scope`]: COMPANY,
          }).toString()}`,
          w.world.runtime as never,
        ),
      );
      assert.match(html, /Big kiln/u);
      return html;
    };
    assert.match(
      await page('buyer'),
      /data-requests-taken-back><h3>Taken back<\/h3><p>Your request for a yes to “Fire” was taken back on /u,
      'whoever asked does not read on the record that it was taken back',
    );
    assert.doesNotMatch(await page('manager'), /data-requests-taken-back/u);
    assert.match(
      takenBackWords({ label: 'Fire', asks: false }, 'Monday'),
      /^Your request for a yes to “Fire” was taken back on Monday, when the application was changed\. Nobody decided on it, .*you can do it yourself now, if you may\.$/u,
    );

    // The approval comes back, by the step back: nothing of the old request
    // does, and a new one can be made.
    await service.rollback();
    assert.equal((await requests())[0]?.open, false);
    await ask();
    assert.deepEqual(await toldTo('buyer'), []);
    assert.deepEqual(
      (await requests()).map(({ open }) => open),
      [false, true],
    );
    // Only one change of a record may wait; one that was taken back does not.
    const change = `INSERT INTO platform.record_move_approvals
        (tenant_id,environment_id,approval_id,approval_kind,record_type,record_id,legal_entity_id,operation_id,
         target_type,target_id,target_digest,staged_input,arguments_digest,release_id,pointer_fence,decider_permission_id,
         decider_resource_id,requester_may_decide,image_digest,requested_by)
      SELECT tenant_id,environment_id,gen_random_uuid(),'change',record_type,gen_random_uuid(),legal_entity_id,operation_id,
         record_type,record_id,image_digest,'{}',arguments_digest,release_id,pointer_fence,decider_permission_id,
         decider_resource_id,requester_may_decide,image_digest,requested_by
        FROM platform.record_move_approvals WHERE record_id=$1 LIMIT 1 RETURNING record_id`;
    const again = `INSERT INTO platform.record_move_approvals
        (tenant_id,environment_id,approval_id,approval_kind,record_type,record_id,legal_entity_id,operation_id,
         target_type,target_id,target_digest,staged_input,arguments_digest,release_id,pointer_fence,decider_permission_id,
         decider_resource_id,requester_may_decide,image_digest,requested_by)
      SELECT tenant_id,environment_id,gen_random_uuid(),approval_kind,record_type,record_id,legal_entity_id,operation_id,
         target_type,target_id,target_digest,staged_input,arguments_digest,release_id,pointer_fence,decider_permission_id,
         decider_resource_id,requester_may_decide,image_digest,requested_by
        FROM platform.record_move_approvals WHERE record_id=$1 LIMIT 1`;
    const staged = await w.admin.query<{ record_id: string }>(change, [record]);
    const header = staged.rows[0]!.record_id;
    await assert.rejects(w.admin.query(again, [header]), {
      constraint: 'record_move_approvals_pending_change',
    });
    await w.admin.query(
      `UPDATE platform.record_move_approvals SET withdrawn_at=clock_timestamp(),withdrawn_by_release=$2 WHERE record_id=$1`,
      [header, await live()],
    );
    await w.admin.query(again, [header]);
    await w.admin.query(
      `UPDATE platform.record_move_approvals SET withdrawn_at=clock_timestamp() WHERE record_id=$1 AND withdrawn_at IS NULL`,
      [header],
    );

    // A yes that was given and not used is taken back too, and nobody is told
    // that nobody decided; the same where another step waits beside it.
    await w.run('manager', async (view) => {
      const [waiting] = await w.world.runtime.recordApprovals.worklist(view);
      assert.equal(
        await w.world.runtime.recordApprovals.decide(
          view,
          waiting!.approvalId,
          'APPROVED',
          'Go ahead',
        ),
        'decided',
      );
    });
    await w.admin.query(
      `INSERT INTO platform.record_move_approvals
         (tenant_id,environment_id,approval_id,approval_kind,record_type,record_id,legal_entity_id,operation_id,transition_id,
          staged_input,arguments_digest,release_id,pointer_fence,decider_permission_id,decider_resource_id,requester_may_decide,
          image_digest,requested_by)
       SELECT tenant_id,environment_id,gen_random_uuid(),approval_kind,record_type,record_id,legal_entity_id,operation_id,transition_id,
          '{"approvalStep":{"step":2,"of":2,"inOrder":true}}',arguments_digest,release_id,pointer_fence,decider_permission_id,
          decider_resource_id,requester_may_decide,repeat('0',64),requested_by
         FROM platform.record_move_approvals WHERE record_id=$1 AND status='APPROVED'`,
      [record],
    );
    await service.approve(without.patchId);
    await service.activate(without.patchId);
    assert.deepEqual(
      (await requests()).map(({ status, open }) => [status, open]),
      [
        ['PENDING', false],
        ['APPROVED', false],
        ['PENDING', false],
      ],
    );
    const [both] = await toldTo('buyer');
    assert.equal(both?.hadYes, true);
    assert.match(
      await page('buyer'),
      /when the application was changed\. The yes that was given was not used, and nothing on this record was changed by it\. It needs no yes any more/u,
      'somebody is told that nobody decided on a yes that was given',
    );
    // They do it themselves now, and the note ends with that stage.
    const fired = await w.invoke('buyer', `${KILN}_action_fire`, {
      recordId: record,
      expectedRevision: (await w.world.read(KILN, record)).revision,
    });
    assert.equal(fired.outcome, 'succeeded', JSON.stringify(fired));
    assert.doesNotMatch(await page('buyer'), /data-requests-taken-back/u);

    // Somebody is on the clock of a type that got its clock from the company.
    // The step back goes through, and says it before the press.
    const design = await w.admin.query<{ design: Buffer }>(
      `SELECT v.desired_state AS design FROM platform.tenant_releases r
         JOIN platform.app_package_revisions v ON (v.tenant_id,v.revision_id)=(r.tenant_id,r.app_package_revision_id)
        WHERE r.release_id=$1`,
      [await live()],
    );
    const clocked = await publish(
      timeEntriesChange(
        JSON.parse(design.rows[0]!.design.toString('utf8')) as never,
        { entityId: kiln },
      ),
    );
    assert.equal((await service.status()).rollbackLeaves, undefined);
    await w.link(w.ana);
    const { entryId } = await w.clockIn(w.ana, KILN, record);
    assert.deepEqual((await service.status()).rollbackLeaves, [
      '1 person is on the clock of “Kiln” now and cannot clock out until the newer version is live again.',
    ]);
    assert.equal(
      (await service.rollback()).status,
      'rolledBack',
      'a step back was refused for a clock',
    );
    await service.approve(clocked);
    await service.activate(clocked);
    await w.clockOut(w.ana, KILN, record, String(entryId), 1);

    // A version of ours that leaves the clock of the Delivery out, which was
    // never live here: it waits until she has clocked out.
    const later = timeClockReleaseWithoutDelivery();
    const booted = await openComposedApplicationRuntime({
      databaseUrl: w.world.databaseUrl,
      tenantSlug: w.world.tenantSlug,
      compiledApplication: later,
    });
    const drafted = booted.customizationUpgrade;
    await booted.close();
    const next = await opened(later);
    closeNext = next.close;
    assert.ok(drafted?.status === 'drafted', JSON.stringify(drafted));
    const delivery = await w.record(DELIVERY, 'Van 3');
    const first = await w.clockIn(w.ana, DELIVERY, delivery);
    const refusal = {
      code: 'CUSTOMIZE_UNDER_WAY',
      message:
        '1 person is on the clock of “Delivery” now, and could not clock out any more. They clock out first.',
    };
    const before = await live();
    await assert.rejects(next.service.approve(drafted.upgradeId), refusal);
    await w.clockOut(w.ana, DELIVERY, delivery, String(first.entryId), 1);
    await next.service.approve(drafted.upgradeId);
    const second = await w.clockIn(w.ana, DELIVERY, delivery);
    await assert.rejects(next.service.activate(drafted.upgradeId), refusal);
    // And inside the pointer write itself, whoever writes it.
    const inside = await w.admin.connect();
    try {
      await inside.query('BEGIN');
      await assert.rejects(
        inside.query(
          `UPDATE platform.active_release_pointers p SET release_id=u.candidate_release_id, fence=p.fence+1
             FROM platform.customization_upgrades u WHERE u.upgrade_id=$1 AND u.tenant_id=p.tenant_id`,
          [drafted.upgradeId],
        ),
        { message: 'release.underWay' },
        'somebody was left on a clock that no button stops',
      );
    } finally {
      await inside.query('ROLLBACK');
      inside.release();
    }
    assert.equal(await live(), before);
    await w.clockOut(w.ana, DELIVERY, delivery, String(second.entryId), 1);
    assert.equal(
      (await next.service.activate(drafted.upgradeId)).status,
      'activated',
    );

    // Stepped back from, it goes live again as a new version and no way back.
    await next.service.rollback();
    const tried = async () => {
      const { entryId: open } = await w.clockIn(w.ana, DELIVERY, delivery);
      await assert.rejects(
        next.service.approve(drafted.upgradeId),
        refusal,
        'going forward again was taken for a step back',
      );
      await w.clockOut(w.ana, DELIVERY, delivery, String(open), 1);
    };
    await tried();
    // Its go-live fails after the switch: the way back is free, and its second
    // try is asked like the first.
    await next.service.approve(drafted.upgradeId);
    await w.admin.query(`
      ALTER FUNCTION platform.read_tenant_release_artifacts(uuid) RENAME TO read_all_test_artifacts;
      CREATE FUNCTION platform.read_tenant_release_artifacts(uuid)
      RETURNS TABLE (artifact_kind text, content_hash text, domain_tag text, media_type text, canonical_bytes bytea)
      LANGUAGE sql STABLE AS $fn$
        SELECT artifact.* FROM platform.read_all_test_artifacts($1) AS artifact
         WHERE artifact.artifact_kind <> 'releaseManifest' OR NOT EXISTS (
           SELECT FROM platform.active_release_pointers p JOIN platform.tenant_releases r USING (tenant_id, environment_id, release_id)
            WHERE r.release_id=$1 AND r.content_hash='${drafted.releaseRoot}') $fn$`);
    await assert.rejects(
      next.service.activate(drafted.upgradeId),
      /SWAPPED_VERIFICATION_FAILED/u,
    );
    await next.service.recover('revert');
    await w.admin.query(`
      DROP FUNCTION platform.read_tenant_release_artifacts(uuid);
      ALTER FUNCTION platform.read_all_test_artifacts(uuid) RENAME TO read_tenant_release_artifacts`);
    assert.equal(await live(), before);
    await tried();
  } finally {
    await closeNext?.();
    await close();
    await w.close();
  }
});
