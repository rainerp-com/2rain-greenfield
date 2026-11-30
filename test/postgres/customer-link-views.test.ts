// postgres-suite: postgres-30 (estimate 270 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { withCustomerLink } from '../helpers/customer-link-fixture.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { digest } from '../../apps/api/src/staff-protocol.js';

test(
  'one named contact reads one published version',
  { timeout: 600000 },
  async (t) => {
    await withCustomerLink('contact-view', async (f) => {
      await f.enroll();
      await f.enroll(f.other.recordId);
      const recipient = await f.account(f.morgan),
        other = await f.account(f.taylor);
      const invitation = await f.issue();
      await t.test('forwarded invitation creates zero sessions', async () => {
        await f.redeem(invitation, other);
        const sessions = await f.pool.query(
          'SELECT FROM platform.contact_sessions WHERE grant_id=$1',
          [invitation.claims.grant],
        );
        assert.equal(
          sessions.rowCount,
          0,
          'forwarded invitation created a contact session',
        );
      });
      const co = randomUUID();
      assert.equal(await f.redeem(invitation, recipient, co), null);
      await assert.rejects(f.issue(f.other.recordId, f.publication.versionId));
      await assert.rejects(
        f.issue(f.job.recordId, f.otherPublication.versionId),
      );
      const handles = await Promise.all([
        f.redeem(invitation, recipient),
        f.redeem(invitation, recipient),
      ]);
      assert.equal(
        handles.filter(Boolean).length,
        1,
        'two redemptions created more than one session',
      );
      const handle = handles.find((h): h is string => Boolean(h))!;
      const allowed = (await f.read(handle)).rows[0]!;
      assert.equal(allowed.version, f.publication.versionId);
      assert.match(documentPdfText(allowed.bytes), /Seal kit due Thursday/u);
      assert.equal(
        await f.events(invitation.claims.grant, 'disclose'),
        1,
        'a delivered PDF has no committed access event',
      );
      await assert.rejects(
        f.reader.query('SELECT * FROM platform.staff_sessions'),
        { code: '42501' },
      );
      await assert.rejects(
        f.reader.query('SELECT * FROM platform.document_blobs'),
        { code: '42501' },
      );
      await t.test(
        'withdrawn publication field returns zero bytes',
        async () => {
          const perm = f.statusField.replace(
            ':field.',
            ':permission.customer_disclose_',
          );
          const revoke = await f.pool.query(
            'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1',
            [perm],
          );
          assert.ok(revoke.rowCount);
          try {
            const rows = (await f.read(handle)).rows;
            assert.equal(
              rows.reduce((n, r) => n + r.bytes.length, 0),
              0,
              'reclassified job note disclosed the private marker',
            );
            assert.equal(
              await f.events(invitation.claims.grant, 'disclose'),
              1,
            );
          } finally {
            await f.pool.query(
              'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1',
              [perm],
            );
          }
        },
      );
      await t.test('failed audit withholds the publication', async () => {
        await f.pool.query(
          `CREATE FUNCTION public.fail_contact_access() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected audit failure'; END $$`,
        );
        await f.pool.query(
          "CREATE TRIGGER reject_read BEFORE INSERT ON platform.contact_access_events FOR EACH ROW WHEN(NEW.event_type='disclose') EXECUTE FUNCTION public.fail_contact_access()",
        );
        try {
          await assert.rejects(f.read(handle), /injected audit failure/u);
        } finally {
          await f.pool.query(
            'DROP TRIGGER reject_read ON platform.contact_access_events',
          );
        }
        assert.equal(await f.events(invitation.claims.grant, 'disclose'), 1);
      });
      assert.equal((await f.read(handle, randomUUID())).rowCount, 0);
      await t.test('one active predecessor yields one successor', async () => {
        const replacements = await Promise.allSettled([
          f.issue(
            f.job.recordId,
            f.publication.versionId,
            invitation.claims.grant,
          ),
          f.issue(
            f.job.recordId,
            f.publication.versionId,
            invitation.claims.grant,
          ),
        ]);
        assert.equal(
          replacements.filter((r) => r.status === 'fulfilled').length,
          1,
        );
        assert.equal(
          (await f.read(handle)).rowCount,
          0,
          'reissued predecessor returned bytes',
        );
      });
      const fresh = await f.issue(),
        h = await f.redeem(fresh, recipient);
      assert.ok(h);
      await f.staffAction('revoke', f.job.recordId, null, fresh.claims.grant);
      assert.equal(
        (await f.read(h)).rowCount,
        0,
        'revoked grant returned bytes',
      );
      const recovery = await f.issue(),
        old = await f.redeem(recovery, recipient);
      assert.ok(old);
      await f.enroll(f.job.recordId, 'recover');
      assert.equal(
        (await f.read(old)).rowCount,
        0,
        'recovered account kept an old session',
      );
      const timed = await f.issue(),
        live = await f.redeem(timed, recipient);
      assert.ok(live);
      await f.pool.query(
        "UPDATE platform.contact_grants SET issued_at=now()-interval '1 hour',expires_at=now() WHERE grant_id=$1",
        [timed.claims.grant],
      );
      assert.equal(
        (await f.read(live)).rowCount,
        0,
        'expired grant returned bytes',
      );
      const fenced = await f.issue(),
        fh = await f.redeem(fenced, recipient);
      assert.ok(fh);
      await f.pool.query(
        'UPDATE platform.contact_realms SET restore_generation=$1 WHERE tenant_id=$2 AND environment_id=$3',
        [randomUUID(), f.staff.tenantId, f.staff.environmentId],
      );
      assert.equal(
        (await f.read(fh)).rowCount,
        0,
        'restore revived an old session',
      );
      assert.equal(
        (
          await f.reader.query('SELECT * FROM platform.contact_task($1,$2)', [
            digest(fh),
            f.realm.generation,
          ])
        ).rowCount,
        0,
      );
      assert.equal(await f.events(fenced.claims.grant, 'disclose'), 0);
    });
  },
);
