// postgres-suite: postgres-912 (estimate 300 s)
/**
 * UPGRADE-REPAIR-1, slice 2: no design goes live in which something that is
 * under way could not be ended any more. The live design is asked and the next
 * one; nothing here knows what kind of change makes the difference. Shown on
 * types that are made up here, by their own people and buttons.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { timeEntriesChange } from '../../packages/customization/src/time-clock.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { timeClockRelease } from '../helpers/time-clock-fixture.js';
import { timeWorld } from '../helpers/time-clock-world.js';

const KILN = 'custom_kiln';
const kiln = `${NS}:entity.${KILN}`;
const field = (label: string) => ({
  kind: 'addField',
  entity: kiln,
  screens: 'record',
  field: { type: 'text', label },
});

test('what is under way keeps a design that could not end it from going live', async () => {
  const compiledApplication = timeClockRelease();
  const w = await timeWorld('under-way-kept', compiledApplication);
  // The clock of the test world is a table beside the design; the real one here.
  await w.admin.query(`
    CREATE OR REPLACE FUNCTION north_star_internal.time_now() RETURNS timestamptz
      LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS
      $$ BEGIN RETURN clock_timestamp(); END $$;
    DROP TABLE public.time_test_clock`);
  const { service, close } = await openCustomizeService({
    databaseUrl: w.world.databaseUrl,
    tenantSlug: w.world.tenantSlug,
    compiledApplication,
  });
  const drafted = async (change: unknown) => {
    const draft = await service.draft(change, 'visualBuilder');
    assert.ok(
      draft.status === 'drafted',
      JSON.stringify(draft).slice(0, 1_500),
    );
    await service.approve(draft.patchId);
    return draft.patchId;
  };
  const publish = async (change: unknown) =>
    service.activate(await drafted(change));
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
          transitions: [{ from: 'Cold', to: 'Hot', label: 'Fire' }],
        },
        { kind: 'requireApproval', entity: kiln, action: 'Fire' },
      ],
    });
    const record = await w.record(KILN, 'Big kiln');

    // Somebody asks for a yes. A change that leaves that step alone goes live;
    // the one that takes the yes away does not while somebody waits for it.
    const { revision } = await w.world.read(KILN, record);
    await w.run('buyer', (view) =>
      w.world.runtime.recordApprovals.submit(
        view,
        `${NS}:operation.${KILN}_action_fire`,
        { recordId: record, expectedRevision: revision },
        COMPANY,
      ),
    );
    const without = await drafted({
      kind: 'requireApproval',
      entity: kiln,
      action: 'Fire',
      required: false,
    });
    const before = await live();
    await assert.rejects(service.activate(without), {
      code: 'CUSTOMIZE_UNDER_WAY',
      message:
        '1 record waits for a yes, and nobody could answer any more. Whoever may approve it answers first, on the page Approvals.',
    });
    assert.equal(await live(), before);
    await publish(field('Shelf'));
    // That go-live ended the request, as each does: nobody can answer it now,
    // so it stops nothing any more.
    await publish({
      kind: 'requireApproval',
      entity: kiln,
      action: 'Fire',
      required: false,
    });

    // Somebody is on the clock of a type that got its clock from the company.
    const design = await w.admin.query<{ design: Buffer }>(
      `SELECT v.desired_state AS design FROM platform.tenant_releases r
         JOIN platform.app_package_revisions v ON (v.tenant_id,v.revision_id)=(r.tenant_id,r.app_package_revision_id)
        WHERE r.release_id=$1`,
      [await live()],
    );
    await publish(
      timeEntriesChange(
        JSON.parse(design.rows[0]!.design.toString('utf8')) as never,
        { entityId: kiln },
      ),
    );
    await w.link(w.ana);
    const { entryId } = await w.clockIn(w.ana, KILN, record);
    // The step back would leave her on a clock that no button stops.
    const clocked = await live();
    await assert.rejects(
      service.rollback(),
      {
        code: 'CUSTOMIZE_UNDER_WAY',
        message: /^1 person is on the clock now, and could not clock out/u,
      },
      'somebody was left on a clock that no button stops',
    );
    assert.equal(await live(), clocked);
    await w.clockOut(w.ana, KILN, record, String(entryId), 1);
    await service.rollback();
    assert.notEqual(await live(), clocked);
  } finally {
    await close();
    await w.close();
  }
});
