// postgres-suite: postgres-175 (estimate 200 s)
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import type pg from 'pg';
import {
  DECISION_TITLE_READS,
  StaffIdentity,
} from '../../apps/api/src/staff-identity.js';
import { csrf, digest } from '../../apps/api/src/staff-protocol.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { planningSession } from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';

// BATCH-250B (OWNER-JOURNEYS-5 review R9). Decisions names each pending
// Customize design by reading the terms this person's review would show. The
// read takes a share lock on the release pointer; it must end with that read
// (a release switch is never held off for a whole listing), and one listing
// titles at most DECISION_TITLE_READS designs; the others keep the
// database's label.
test('Decisions titles at most a bounded number of pending designs and holds no release lock between title reads', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await planningSession(f);
      const { pool, handle, visit, builder, tenantId, environmentId } = session;
      const owner = session.actor.principalId;
      const count = DECISION_TITLE_READS + 1;
      for (let i = 1; i <= count; i++) {
        const form = new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field((await visit(builder)).html, 'previewBase'),
          previewLabel: `Bill ${String(i)}`,
          previewType: 'text',
          previewPayableTarget: ns + 'entity.party',
          previewBillPrefix: 'B' + String.fromCharCode(64 + i),
          previewPayment: `Payment ${String(i)}`,
          previewPaymentPrefix: 'P' + String.fromCharCode(64 + i),
          previewAllocation: `Allocation ${String(i)}`,
        });
        const preview = await visit(builder, form);
        form.set('previewSave', field(preview.html, 'previewSave'));
        const saved = await visit(builder, form);
        form.delete('previewSave');
        form.set('previewReview', field(saved.html, 'previewReview'));
        assert.match((await visit(builder, form)).html, /Sent for review/u);
      }

      // The owner's identity session, as the passkey sign-in stores it.
      const identityHandle = randomBytes(32).toString('base64url');
      await pool.query(
        `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
         VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`,
        [
          tenantId,
          environmentId,
          owner,
          digest(identityHandle),
          randomBytes(32),
          randomBytes(32),
        ],
      );

      // Between title reads, another session can lock the release pointer
      // for an update at once (NOWAIT): the read's share lock has ended.
      const between: string[] = [];
      const probe = async () => {
        const other = await pool.connect();
        try {
          await other.query('BEGIN');
          await other.query(
            `SELECT 1 FROM platform.active_release_pointers
              WHERE tenant_id=$1 AND environment_id=$2 FOR UPDATE NOWAIT`,
            [tenantId, environmentId],
          );
          between.push('free');
        } catch (error) {
          between.push((error as Error).message);
        } finally {
          await other.query('ROLLBACK');
          other.release();
        }
      };
      const watched = new Proxy(f.identity.pool, {
        get(target, key) {
          if (key === 'connect')
            return async () => {
              const client = await target.connect();
              return new Proxy(client, {
                get(inner, name) {
                  if (name === 'query')
                    return async (
                      ...args: Parameters<pg.PoolClient['query']>
                    ) => {
                      const result = await (
                        inner.query as (...a: unknown[]) => Promise<unknown>
                      )(...args);
                      if (
                        typeof args[0] === 'string' &&
                        /SAVEPOINT change_title$/u.test(args[0]) &&
                        args[0].startsWith('RELEASE')
                      )
                        await probe();
                      return result;
                    };
                  const value: unknown = Reflect.get(inner, name);
                  return typeof value === 'function'
                    ? (value as (...a: unknown[]) => unknown).bind(inner)
                    : value;
                },
              });
            };
          const value: unknown = Reflect.get(target, key);
          return typeof value === 'function'
            ? (value as (...a: unknown[]) => unknown).bind(target)
            : value;
        },
      });
      const identity = new StaffIdentity(watched, f.realm, randomBytes(32));
      const rows = (await identity.choices(identityHandle)).filter(
        (row) => row.kind === 'customize',
      );
      assert.equal(rows.length, count, 'every pending design is listed');
      const titled = rows.filter((row) =>
        /^Bill \d+: new record types? and \d+ more changes?$|^Bill \d+ and .*: new record types/u.test(
          row.label,
        ),
      );
      assert.equal(
        titled.length,
        DECISION_TITLE_READS,
        'titled ' + JSON.stringify(rows.map((row) => row.label)),
      );
      assert.deepEqual(
        between,
        Array.from({ length: DECISION_TITLE_READS }, () => 'free'),
        'a title read kept its lock on the release pointer',
      );
    },
    { drafts: true },
  );
});
