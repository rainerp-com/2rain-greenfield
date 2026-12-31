// postgres-suite: postgres-910 (estimate 340 s)
/**
 * UPGRADE-REPAIR-1, slice 1: while a new version of ours is refused, or waits
 * for a yes, a company goes on changing its design on the version it has. What
 * was prepared before such a change is prepared again.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { layoutCommand } from '../../packages/customization/src/layout-revision.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import {
  defaultBoardChoices,
  draftBoardRevision,
} from '../../packages/customization/src/board-revision.js';
import { ITEM, shippedVersion, withOurs } from '../helpers/shipped-version.js';

/** Every version of ours says this number: which is newer, the store knows. */
const SHIPPED = '1.0.0';
const text = (label: string) => ({
  kind: 'addField',
  entity: ITEM,
  screens: 'record',
  field: { type: 'text', label },
});

test('a refused and a waiting platform upgrade stop no change of the company', async () => {
  await withEphemeralPostgres(
    'upgrade-not-locked-out',
    async ({ connection, pool }) => {
      const options = {
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: 'goes-on',
      };
      type Service = Awaited<ReturnType<typeof openCustomizeService>>;
      const publish = async ({ service }: Service, change: unknown) => {
        const drafted = await service.draft(change, 'visualBuilder');
        assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        await service.approve(drafted.patchId);
        await service.activate(drafted.patchId);
        return drafted.patchId;
      };
      const baseOf = async (patchId: string) =>
        (
          await pool.query<{ root: string }>(
            'SELECT base_release_root AS root FROM platform.customization_patches WHERE patch_id = $1',
            [patchId],
          )
        ).rows[0]!.root;

      const first = shippedVersion(withOurs([], SHIPPED));
      const starts = { ...options, compiledApplication: first.envelope };
      const runtime = await openComposedApplicationRuntime(starts);
      const before = await openCustomizeService(starts);
      let oldBase: string;
      try {
        oldBase = await baseOf(await publish(before, text('Crate count')));
        // A type with stages of its own, for a board.
        await publish(before, {
          kind: 'changeSet',
          patches: [
            {
              kind: 'addRecordType',
              label: 'Oven',
              companyOwnership: 'entityOwned',
              fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
              kind: 'declareLifecycle',
              entity: 'northstar.app:entity.custom_oven',
              initial: 'Cold',
              states: [
                { label: 'Cold', role: 'inProgress' },
                { label: 'Hot', role: 'success' },
              ],
              transitions: [{ from: 'Cold', to: 'Hot', label: 'Heat' }],
            },
          ],
        });
      } finally {
        await before.close();
        await runtime.close();
      }

      // Ours brings a field of the same name: refused, and nobody is stopped.
      const clash = shippedVersion(
        withOurs([{ label: 'Crate count' }], SHIPPED),
        first,
      );
      const refusedAt = { ...options, compiledApplication: clash.envelope };
      const second = await openComposedApplicationRuntime(refusedAt);
      const during = await openCustomizeService(refusedAt);
      try {
        const refused = second.customizationUpgrade;
        assert.ok(
          refused && 'code' in refused && refused.code === 'FIELD_COLLISION',
          JSON.stringify(refused),
        );
        const shelf = await publish(during, text('Shelf'));
        assert.equal(await baseOf(shelf), oldBase, 'the base it stands on');
        const status = await during.service.status();
        assert.equal(status.activeChain.length, 3);
        assert.equal(
          status.upgradeRefusal?.code,
          'FIELD_COLLISION',
          'the report is made again for the design that is live now',
        );
        assert.equal(
          status.upgradeRefusal.sourceReleaseId,
          status.activeReleaseId,
        );
        await during.service.rollback();
        assert.equal((await during.service.status()).activeChain.length, 2);
      } finally {
        await during.close();
        await second.close();
      }

      // One that fits: it waits, a change goes live, and it is prepared again.
      const fits = shippedVersion(
        withOurs([{ label: 'Dock note' }], SHIPPED),
        first,
      );
      const waitsAt = { ...options, compiledApplication: fits.envelope };
      const third = await openComposedApplicationRuntime(waitsAt);
      const waiting = await openCustomizeService(waitsAt);
      try {
        const prepared = third.customizationUpgrade;
        assert.ok(prepared?.status === 'drafted', JSON.stringify(prepared));
        // Drafted while it waits, and live after it went: "draft it again".
        const late = await waiting.service.draft(text('Late'), 'visualBuilder');
        assert.ok(late.status === 'drafted');
        // What binds itself to the page, the stages and the act it stands on.
        const targets = await waiting.service.targets();
        const part = await waiting.service.draft(
          layoutCommand(
            targets.layouts!.find(
              ({ body }) =>
                body.surfaceId === 'northstar.app:surface.item_detail' &&
                body.mode === 'detail',
            )!,
            { action: 'create', label: 'Baking' },
          ),
          'visualBuilder',
        );
        const board = targets.boards!.find(({ retireOnly }) => !retireOnly)!;
        const act = targets.popupActions!.find(
          ({ fields, idle, target }) =>
            !idle && target.kind === 'update' && fields.length,
        )!;
        // Approved, and not live yet when another change goes live before it.
        await waiting.service.approve(prepared.upgradeId);
        assert.deepEqual((await waiting.service.status()).upgradeStands, {
          state: 'approved',
          storage: true,
        });
        assert.ok(part.status === 'drafted', JSON.stringify(part));
        await waiting.service.approve(part.patchId);
        // What prepares it again fails: the change is live all the same.
        await pool.query(
          'ALTER TABLE platform.customization_upgrades ADD CONSTRAINT made_up CHECK (false) NOT VALID',
        );
        await waiting.service.activate(part.patchId);
        const failed = await waiting.service.status();
        assert.equal(failed.activeChain.at(-1)?.patchId, part.patchId);
        assert.deepEqual(failed.upgradeStands, { state: 'preparing' });
        await pool.query(
          'ALTER TABLE platform.customization_upgrades DROP CONSTRAINT made_up',
        );
        await assert.rejects(waiting.service.activate(prepared.upgradeId));
        const ready = async () =>
          (await waiting.service.status()).upgrades.filter(
            ({ state }) => state === 'drafted',
          ).length;
        // Not at every pass, and then again.
        await waiting.service.stageDraftedUpgrades();
        assert.equal(await ready(), 0);
        await waiting.service.stageDraftedUpgrades({
          now: () => performance.now() + 60_000,
        });
        assert.equal(await ready(), 1);
        // This worker was given no login that may put it up.
        assert.deepEqual((await waiting.service.status()).upgradeStands, {
          state: 'notPutUp',
        });
        const own = [
          part.patchId,
          await publish(
            waiting,
            draftBoardRevision(board, 'Stages', defaultBoardChoices(board)),
          ),
          await publish(
            waiting,
            popupCommand([act], {
              option: popupOptionId(act),
              label: 'Change it',
              inputs: act.fields.map(({ id }) => ({
                binding: id,
                source: 'entry',
              })),
            }),
          ),
        ];
        // One whose check breaks after the switch, and is then found good: the
        // new version is prepared again on it as well.
        const checked = await waiting.service.draft(
          text('Bin'),
          'visualBuilder',
        );
        assert.ok(checked.status === 'drafted', JSON.stringify(checked));
        const bin = checked.patchId;
        await waiting.service.approve(bin);
        await pool.query(`
          ALTER FUNCTION platform.read_tenant_release_artifacts(uuid) RENAME TO read_all_test_artifacts;
          CREATE FUNCTION platform.read_tenant_release_artifacts(uuid)
          RETURNS TABLE (artifact_kind text, content_hash text, domain_tag text, media_type text, canonical_bytes bytea)
          LANGUAGE sql STABLE AS $fn$
            SELECT artifact.* FROM platform.read_all_test_artifacts($1) AS artifact
             WHERE artifact.artifact_kind <> 'releaseManifest' OR NOT EXISTS (
               SELECT FROM platform.active_release_pointers p JOIN platform.tenant_releases r USING (tenant_id, environment_id, release_id)
                WHERE r.release_id=$1 AND r.content_hash='${checked.releaseRoot}') $fn$`);
        await assert.rejects(
          waiting.service.activate(bin),
          /SWAPPED_VERIFICATION_FAILED/u,
        );
        await pool.query(`
          DROP FUNCTION platform.read_tenant_release_artifacts(uuid);
          ALTER FUNCTION platform.read_all_test_artifacts(uuid) RENAME TO read_tenant_release_artifacts`);
        await waiting.service.recover();
        assert.equal(await ready(), 1);
        // Where what is live cannot be read, nothing is said of a new version.
        const altered = async (sql: string, ...values: unknown[]) => {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query('SET LOCAL session_replication_role = replica');
            await client.query(sql, [bin, ...values]);
            await client.query('COMMIT');
          } finally {
            client.release();
          }
        };
        const asItWas = (
          await pool.query<{ payload: Buffer; payload_digest: string }>(
            'SELECT payload, payload_digest FROM platform.customization_patches WHERE patch_id=$1',
            [bin],
          )
        ).rows[0]!;
        await altered(
          `UPDATE platform.customization_patches SET payload=payload||convert_to(' ','UTF8'),
             payload_digest=encode(sha256(payload||convert_to(' ','UTF8')),'hex') WHERE patch_id=$1`,
        );
        const unread = await waiting.service.status();
        assert.equal(unread.historyUnavailable, true);
        assert.equal(unread.upgradeStands, undefined);
        await altered(
          'UPDATE platform.customization_patches SET payload=$2, payload_digest=$3 WHERE patch_id=$1',
          asItWas.payload,
          asItWas.payload_digest,
        );
        for (const one of [...own, bin])
          assert.equal(await baseOf(one), oldBase);
        const { upgrades } = await waiting.service.status();
        assert.equal(
          upgrades.find(({ upgradeId }) => upgradeId === prepared.upgradeId)
            ?.state,
          'stale',
        );
        const again = upgrades.filter(({ state }) => state === 'drafted');
        assert.equal(again.length, 1);
        for (const one of [...own, bin])
          assert.ok(again[0]!.patchIds.includes(one as never));
        await assert.rejects(waiting.service.approve(prepared.upgradeId), {
          code: 'CUSTOMIZE_DRAFT_STALE',
        });
        await waiting.service.approve(again[0]!.upgradeId);
        await waiting.service.activate(again[0]!.upgradeId);
        const after = await waiting.service.status();
        assert.deepEqual(
          after.activeChain.slice(2).map(({ patchId }) => patchId),
          [...own, bin],
        );
        assert.equal(after.upgradeStands, undefined);
        await assert.rejects(waiting.service.approve(late.patchId), {
          code: 'CUSTOMIZE_DRAFT_STALE',
        });
        const next = await publish(waiting, text('Rack'));
        assert.notEqual(await baseOf(next), oldBase);
      } finally {
        await waiting.close();
        await third.close();
      }

      // One more, that only names a field otherwise, so that there is a way back.
      const renamed = withOurs([{ label: 'Dock note' }], SHIPPED);
      const later = shippedVersion(
        {
          ...renamed,
          fields: (renamed.fields as Record<string, unknown>[]).map((field) =>
            field.fieldId === 'northstar.app:field.item_name'
              ? { ...field, label: 'Product' }
              : field,
          ),
        },
        fits,
      );
      const newest = { ...options, compiledApplication: later.envelope };
      const fourth = await openComposedApplicationRuntime(newest);
      const last = await openCustomizeService(newest);
      try {
        const prepared = fourth.customizationUpgrade;
        assert.ok(prepared?.status === 'drafted', JSON.stringify(prepared));
        await last.service.approve(prepared.upgradeId);
        await last.service.activate(prepared.upgradeId);
      } finally {
        await last.close();
        await fourth.close();
      }

      // The server before is started again. It has the same number, and this
      // company was given it first: it changes nothing and goes back to nothing.
      const versions = async () =>
        (
          await pool.query<{ rows: number }>(
            'SELECT count(*)::int AS rows FROM platform.customization_upgrades',
          )
        ).rows[0]!.rows;
      const old = await openCustomizeService(waitsAt);
      const had = await versions();
      try {
        await assert.rejects(
          old.service.draft(text('Too old'), 'visualBuilder'),
          { code: 'CUSTOMIZE_BASE_MOVED', message: /older version/u },
        );
        assert.deepEqual(await old.service.stageDraftedUpgrades(), []);
        assert.equal(await versions(), had);
        // A start of its own prepares the way back; no worker puts it up.
        assert.equal((await old.service.prepareUpgrade()).status, 'drafted');
        assert.deepEqual(
          (await old.service.stageDraftedUpgrades()).map((one) =>
            'code' in one ? one.code : one.status,
          ),
          ['CUSTOMIZE_UPGRADE_DOWNGRADE'],
        );
        assert.equal((await old.service.status()).upgradeStands, undefined);
      } finally {
        await old.close();
      }

      // One this company was never given, whatever its number: nothing either.
      const never = shippedVersion(
        withOurs([{ label: 'Dock note' }, { label: 'Oven note' }], '9.0.0'),
        fits,
      );
      const unknown = await openCustomizeService({
        ...options,
        compiledApplication: never.envelope,
      });
      try {
        await assert.rejects(
          unknown.service.draft(text('Never seen'), 'visualBuilder'),
          { code: 'CUSTOMIZE_BASE_MOVED', message: /never set up/u },
        );
        assert.deepEqual(await unknown.service.stageDraftedUpgrades(), []);
        assert.equal((await unknown.service.status()).upgradeStands, undefined);
      } finally {
        await unknown.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
