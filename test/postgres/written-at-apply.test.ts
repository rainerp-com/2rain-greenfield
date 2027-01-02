// postgres-suite: postgres-591 (estimate 168 s)
/**
 * WRITTEN-AT-APPLY-1: a company is never locked out of Customize because we
 * reworded something a change writes. A change is proved once, when it is
 * approved; from then on the stored release is where the next one starts, and
 * what is stored must still be what was approved.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import type pg from 'pg';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import type { PostgresCustomizationService } from '../../packages/postgres-provider/src/customization-service.js';
import { olderWords, REWORDED } from '../helpers/older-words.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const recordType = (label: string) => ({
  kind: 'addRecordType',
  label,
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const note = (label: string) => ({
  kind: 'addField',
  entity: 'northstar.app:entity.location',
  field: { type: 'text', label },
  screens: 'record',
});
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

async function drafted(service: PostgresCustomizationService, change: unknown) {
  const outcome = await service.draft(change, 'declarativeEditor');
  assert.ok(outcome.status === 'drafted', JSON.stringify(outcome));
  return outcome;
}
async function live(service: PostgresCustomizationService, change: unknown) {
  const draft = await drafted(service, change);
  await service.approve(draft.patchId);
  await service.activate(draft.patchId);
  return draft;
}

/** One row changed behind the database's own rule, and put back after `run`. */
async function altered(
  pool: pg.Pool,
  table: string,
  change: { readonly set: string; readonly values: readonly unknown[] },
  where: string,
  run: () => Promise<void>,
) {
  const client = await pool.connect();
  const rule = `${table}_reject_update`;
  const names = change.set.split(',').map((one) => one.split('=')[0]!.trim());
  const back = names.map((name, index) => `${name} = $${String(index + 1)}`);
  const before = (
    await client.query<Record<string, unknown>>(
      `SELECT ${names.join(', ')} FROM platform.${table} WHERE ${where}`,
    )
  ).rows;
  assert.equal(before.length, 1, `${where} names one row`);
  const write = async (sql: string, values: readonly unknown[]) => {
    await client.query('BEGIN');
    // Its owner alone can do this; no login of the platform can.
    await client.query(`ALTER TABLE platform.${table} DISABLE RULE ${rule}`);
    await client.query("SET LOCAL session_replication_role = 'replica'");
    const { rowCount } = await client.query(sql, [...values]);
    assert.equal(rowCount, 1);
    await client.query(`ALTER TABLE platform.${table} ENABLE RULE ${rule}`);
    await client.query('COMMIT');
  };
  try {
    await write(
      `UPDATE platform.${table} SET ${change.set} WHERE ${where}`,
      change.values,
    );
    await run();
  } finally {
    await write(
      `UPDATE platform.${table} SET ${back.join(', ')} WHERE ${where}`,
      names.map((name) => before[0]![name]),
    );
    client.release();
  }
}

test(
  'a company whose live design carries our older words saves, reviews and publishes as before, and an altered row is refused',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'written-at-apply',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'older-words',
        };
        const runtime = await openComposedApplicationRuntime(options);
        const older = await openCustomizeService({
          ...options,
          sandboxLaunch: olderWords,
        });
        const today = await openCustomizeService(options);
        const { service } = today;
        const design = async () => {
          const { rows } = await pool.query<{
            release: string;
            revision: string;
            root: string;
            design: Buffer;
          }>(
            `SELECT r.release_id::text AS release, v.revision_id::text AS revision,
                    r.content_hash AS root, v.desired_state AS design
               FROM platform.active_release_pointers p
               JOIN platform.tenant_releases r USING (tenant_id, environment_id, release_id)
               JOIN platform.app_package_revisions v
                 ON v.tenant_id = r.tenant_id AND v.revision_id = r.app_package_revision_id`,
          );
          return { ...rows[0]!, text: rows[0]!.design.toString('utf8') };
        };
        const refusedAs = (reason: RegExp) => ({
          code: 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
          message: reason,
        });
        try {
          const crane = await live(older.service, recordType('Crane'));
          const before = await design();
          for (const { before: word } of Object.values(REWORDED))
            assert.ok(before.text.includes(word), `${word} is not live`);
          const waiting = await drafted(older.service, recordType('Crate'));

          // Saved with today's words: only what this change adds is new.
          const dock = await live(service, note('Dock note'));
          assert.doesNotMatch(dock.renderedDiff, /Crane|Own records|Custom\b/u);
          const after = await design();
          assert.equal(
            after.text.split(REWORDED.group.before).length,
            before.text.split(REWORDED.group.before).length,
            'the live design was reworded by a change that says nothing of it',
          );

          // A draft that waited on the live design of before is out of date.
          await assert.rejects(service.approve(waiting.patchId), {
            code: 'CUSTOMIZE_DRAFT_STALE',
          });
          // One that did not: only it is refused, and drafting it again gives
          // a new draft, which goes live.
          const old = await drafted(older.service, recordType('Crate'));
          await assert.rejects(
            service.reviewChange(old.patchId),
            refusedAs(/Draft it again/u),
            'a draft whose result differs was shown for review',
          );
          await assert.rejects(
            service.approve(old.patchId),
            refusedAs(/Draft it again/u),
            'a draft whose result differs was approved',
          );
          const again = await drafted(service, recordType('Crate'));
          assert.notEqual(again.patchId, old.patchId);
          assert.notEqual(again.releaseRoot, old.releaseRoot);
          await service.approve(again.patchId);
          await service.activate(again.patchId);
          const now = await design();
          assert.ok(now.text.includes('"label":"Crane detail page"'));
          assert.ok(now.text.includes('"label":"Crate detail"'));

          // What is live must be what was approved.
          const words = Buffer.from(
            now.text.replace('"label":"Crane"', '"label":"Drone"'),
          );
          assert.notEqual(sha(words), sha(now.design));
          const pending = await drafted(service, note('Gate note'));
          const refusesAll = async (reason: RegExp, claim: string) => {
            await assert.rejects(
              service.draft(note('Yard note'), 'declarativeEditor'),
              refusedAs(reason),
              claim,
            );
            await assert.rejects(
              service.approve(pending.patchId),
              refusedAs(reason),
              claim,
            );
          };
          const revision = `revision_id = '${now.revision}'`;
          const release = `release_id = '${now.release}'`;
          await altered(
            pool,
            'app_package_revisions',
            { set: 'desired_state = $1', values: [words] },
            revision,
            () =>
              refusesAll(
                /not the one its release was made from/u,
                'an altered live design was built on',
              ),
          );
          const { designDigestOf } =
            await import('../../packages/postgres-provider/src/stored-release-proof.js');
          await altered(
            pool,
            'app_package_revisions',
            {
              set: 'desired_state = $1, content_hash = $2',
              values: [words, designDigestOf(words)],
            },
            revision,
            () =>
              refusesAll(
                /not the one its release was made from/u,
                'a live design altered with its digest was built on',
              ),
          );
          const { rows: parts } = await pool.query<{ hash: string }>(
            `SELECT l.content_hash AS hash FROM platform.tenant_release_artifact_links l
              WHERE l.${release} AND l.artifact_kind = 'projectionChunk'
                AND l.content_hash NOT IN (SELECT content_hash FROM platform.tenant_release_artifact_links o
                  WHERE o.environment_id = l.environment_id AND o.release_id <> l.release_id) ORDER BY 1 LIMIT 1`,
          );
          await altered(
            pool,
            'release_artifact_blobs',
            {
              set: 'canonical_bytes = $1, byte_length = $2',
              values: [Buffer.from('{}'), 2],
            },
            `content_hash = '${parts[0]!.hash}'`,
            () =>
              refusesAll(
                /a stored part of the recorded release was altered/u,
                'an altered part of the live release was built on',
              ),
          );
          // Another release of the same company, whole and honest in itself.
          await altered(
            pool,
            'tenant_releases',
            { set: 'content_hash = $1', values: [again.releaseRoot] },
            `release_id = '${String(dock.releaseId)}'`,
            () =>
              refusesAll(
                /is not the one approved/u,
                'a release nobody approved here was built on',
              ),
          );

          // A recorded change of the live design, altered with its digest.
          const { rows: recorded } = await pool.query<{ payload: Buffer }>(
            'SELECT payload FROM platform.customization_patches WHERE patch_id = $1',
            [crane.patchId],
          );
          const other = Buffer.from(
            recorded[0]!.payload.toString('utf8').replace('Crane', 'Drone'),
          );
          await altered(
            pool,
            'customization_patches',
            {
              set: 'payload = $1, payload_digest = $2',
              values: [other, sha(other)],
            },
            `patch_id = '${crane.patchId}'`,
            () =>
              refusesAll(
                /is not the one that was approved/u,
                'an altered live change was taken for the approved one',
              ),
          );
          // The draft itself: its result is no longer the reviewed one.
          const gate = Buffer.from(
            (
              await pool.query<{ payload: Buffer }>(
                'SELECT payload FROM platform.customization_patches WHERE patch_id = $1',
                [pending.patchId],
              )
            ).rows[0]!.payload.toString('utf8').replace(
              'Gate note',
              'Date note',
            ),
          );
          await altered(
            pool,
            'customization_patches',
            {
              set: 'payload = $1, payload_digest = $2',
              values: [gate, sha(gate)],
            },
            `patch_id = '${pending.patchId}'`,
            () =>
              assert.rejects(
                service.approve(pending.patchId),
                refusedAs(/Draft it again/u),
                'a draft whose result differs was approved',
              ),
          );

          // A change put beside the approved one, dated before it, is never
          // taken for it: nothing is locked and nothing is believed.
          await pool.query(
            `INSERT INTO platform.customization_patches
             SELECT (jsonb_populate_record(p, jsonb_build_object('patch_id', gen_random_uuid(),
                      'payload', '\\x' || encode($2::bytea, 'hex'), 'payload_digest', $3::text,
                      'created_at', p.created_at - interval '1 day'))).*
               FROM platform.customization_patches p WHERE p.patch_id = $1`,
            [crane.patchId, other, sha(other)],
          );
          await service.approve(pending.patchId);

          // Approved, then its stored result is altered: it does not go live.
          const { rows: next } = await pool.query<{
            revision: string;
            design: Buffer;
          }>(
            `SELECT v.revision_id::text AS revision, v.desired_state AS design
               FROM platform.tenant_releases r JOIN platform.app_package_revisions v
                 ON v.tenant_id = r.tenant_id AND v.revision_id = r.app_package_revision_id
              WHERE r.release_id = $1`,
            [pending.releaseId],
          );
          await altered(
            pool,
            'app_package_revisions',
            {
              set: 'desired_state = $1',
              values: [
                Buffer.from(
                  next[0]!.design
                    .toString('utf8')
                    .replace('"label":"Gate note"', '"label":"Date note"'),
                ),
              ],
            },
            `revision_id = '${next[0]!.revision}'`,
            () =>
              assert.rejects(
                service.activate(pending.patchId),
                refusedAs(/not the one its release was made from/u),
                'an altered release went live',
              ),
          );
          await service.activate(pending.patchId);
          assert.equal((await design()).release, String(pending.releaseId));

          // Taken back, the design before it is live, and the next save works.
          await service.rollback();
          assert.equal((await design()).release, now.release);
          // (No storage: a column a rolled back change left on a built-in table
          // stops the next storage change; that was so before, filed.)
          await live(service, {
            kind: 'arrangeLayout',
            surface: 'northstar.app:surface.item_list',
            relabel: [
              { field: 'northstar.app:field.item_name', label: 'Article' },
            ],
          });

          // The approval names what it approved, whoever wrote the row.
          const { rows: named } = await pool.query<{ patches: string[] }>(
            `SELECT array(SELECT jsonb_array_elements(approved_changes)->>'patch') AS patches
               FROM platform.release_approvals WHERE target_release_id = $1`,
            [again.releaseId],
          );
          assert.ok(named.length > 0);
          assert.deepEqual(
            named.map(({ patches }) => patches),
            named.map(() => [again.patchId]),
          );
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            const forged = await client.query<{ kept: { patch: string }[] }>(
              `INSERT INTO platform.release_approvals
               SELECT (jsonb_populate_record(a, jsonb_build_object('approval_id', gen_random_uuid(),
                        'activation_attempt_id', gen_random_uuid(),
                        'approved_changes', '[{"patch":"forged","digest":"00"}]'::jsonb))).*
                 FROM platform.release_approvals a WHERE a.target_release_id = $1 LIMIT 1
               RETURNING approved_changes AS kept`,
              [again.releaseId],
            );
            assert.deepEqual(
              forged.rows[0]?.kept.map(({ patch }) => patch),
              [again.patchId],
              'the writer of an approval said itself what was approved',
            );
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        } finally {
          await today.close();
          await older.close();
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
