// postgres-suite: postgres-50 (estimate 381 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer, request } from 'node:http';
import test from 'node:test';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { scoped } from '../../apps/api/src/staff-identity.js';
import { contactHandler } from '../../apps/api/src/contact-http.js';
import { csrf, digest } from '../../apps/api/src/staff-protocol.js';

async function verify(behavior: string, run: () => Promise<void>) {
  try {
    await run();
  } catch (error) {
    throw new Error(
      behavior +
        ' · ' +
        (error instanceof Error ? error.message : String(error)),
      { cause: error },
    );
  }
}

type LinkFixture = Parameters<Parameters<typeof withCustomerLink>[1]>[0];

/**
 * PORTAL-S1: what the outside person's browser gets from the real contact
 * server, for the page and for the document of one address. Everything the
 * answer carries is returned, except the clock header.
 */
async function withContactPages(
  f: LinkFixture,
  run: (
    answer: (handle: string, grant: string) => Promise<unknown[]>,
  ) => Promise<void>,
) {
  const server = createServer(
    contactHandler(f.realm, f.reader, () =>
      Promise.reject(new Error('no passkey ceremony in this check')),
    ),
  );
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const send = (method: 'GET' | 'POST', path: string, handle: string) =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          host: '127.0.0.1',
          port: address.port,
          method,
          path,
          agent: false,
          headers: {
            host: new URL(f.realm.origin).host,
            cookie: '__Host-contact-session=' + handle,
            ...(method === 'POST' && {
              origin: f.realm.origin,
              'content-type': 'application/json',
              'x-contact-csrf': csrf(handle),
            }),
          },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('error', reject);
          res.on('end', () => {
            const headers = { ...res.headers };
            delete headers.date;
            resolve({
              status: res.statusCode,
              headers,
              body: Buffer.concat(chunks).toString('latin1'),
            });
          });
        },
      );
      req.on('error', reject);
      req.end(method === 'POST' ? '{}' : undefined);
    });
  try {
    await run(async (handle, grant) => [
      await send('GET', '/task/' + grant, handle),
      await send('POST', '/read/' + grant, handle),
    ]);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test(
  'one named contact reads one published version',
  { timeout: 600000 },
  async () => {
    await withCustomerLink('contact-view', async (f) => {
      await verify(
        'publishing a customer link gives nobody the right to share',
        async () => {
          // The fixture's operator inserts the sharing grants by SQL. What the
          // published design itself hands out is read from the two functions
          // that fill every staff role and the owner's seat.
          const { rows } = await f.pool.query<{
            who: string;
            grants: string[];
          }>(
            `SELECT role_key AS who, ARRAY(SELECT pair->>0 FROM jsonb_array_elements(grants) pair) AS grants
               FROM north_star_internal.staff_role_catalog($1,$2)
             UNION ALL
             SELECT 'owner seat', ARRAY(SELECT pair->>0 FROM jsonb_array_elements(
                 north_star_internal.staff_selected_grants(app.definition,
                   (SELECT jsonb_agg(p->>'permissionId') FROM jsonb_array_elements(app.definition->'permissions') p
                     WHERE p->>'lifecycle'='active'),false)) pair)
               FROM north_star_internal.staff_verified_app($1,$2) app
              WHERE EXISTS(SELECT FROM jsonb_array_elements(app.definition->'customerLinks') link
                WHERE link->>'definitionId'=$3)`,
            [f.staff.tenantId, f.staff.environmentId, f.link.definitionId],
          );
          assert.ok(rows.some((row) => row.who === 'admin'));
          const seat = rows.find((row) => row.who === 'owner seat');
          assert.ok(seat && seat.grants.length > 200);
          for (const row of rows)
            assert.deepEqual(
              row.grants.filter((id) =>
                /^northstar\.contacts:|:permission\.customer_disclose_/u.test(
                  id,
                ),
              ),
              [],
              row.who + ' received the right to share outside by itself',
            );
        },
      );
      await f.enroll();
      // Reassignment can precede enrollment of the new contact.
      const displaced = await f.issue();
      const relation = (
        await f.pool.query(
          `SELECT ent->>'physicalTableName' AS tab, rel #>> '{relationColumn,physicalName}' AS col,
          ent #>> '{legalEntity,column}' AS company FROM platform.document_storage($1,$2) storage,
          jsonb_array_elements(storage->'entities') ent,jsonb_array_elements(storage->'relations') rel
          WHERE ent->>'entityId'=$3 AND rel->>'relationId'=$4`,
          [
            f.staff.tenantId,
            f.staff.environmentId,
            f.link.entityId,
            f.link.contactRelationId,
          ],
        )
      ).rows[0];
      for (const identifier of Object.values(relation))
        assert.match(String(identifier), /^[a-z][a-z0-9_]+$/u);
      const assign = (person: string) =>
        f.pool.query(
          `UPDATE north_star_module."${relation.tab}" SET "${relation.col}"=$1
          WHERE tenant_id=$2 AND environment_id=$3 AND "${relation.company}"=$4 AND record_id=$5`,
          [
            person,
            f.staff.tenantId,
            f.staff.environmentId,
            company,
            f.job.recordId,
          ],
        );
      await assign(f.taylor);
      const revoke = {
        action: 'revoke' as const,
        company,
        record: f.job.recordId,
        version: null,
        definition: f.link.definitionId,
        predecessor: displaced.claims.grant,
      };
      const preview = await scoped(f.identityPool, f.staff, (c) =>
        f.identity.review(c, f.staffSession, revoke),
      );
      assert.equal(preview.terms.recipient, f.morgan);
      assert.equal(preview.terms.version, f.publication.versionId);
      assert.equal(preview.deadline, displaced.claims.exp);
      const target = {
        surfaceId: 'northstar.app:surface.' + f.local + '_detail',
        recordId: f.job.recordId,
        companyId: company,
      };
      const recordPublication = () =>
        f.app.runtime.entry.run({}, async (view) => {
          const access = await f.app.runtime.documents!.contactAccess!(
            view,
            target,
          );
          return access.commands
            .flatMap((command) => command.grants)
            .find((grant) => grant.id === displaced.claims.grant)?.publication;
        });
      assert.equal(await recordPublication(), f.publication.fileName);
      assert.equal(preview.terms.file, f.publication.fileName);
      // The PDF uses company branding. Losing its source still permits withdrawal from the job.
      const policy = [
        f.staff.tenantId,
        f.staff.environmentId,
        'northstar.app:permission.legal_entity_read',
      ];
      const revoked = await f.pool.query<{ role_id: string }>(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
         WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3) AND revoked_at IS NULL
           AND role_id IN (SELECT role_id FROM platform.current_policy_memberships
             WHERE (tenant_id,environment_id,principal_id)=($1,$2,$4) AND revoked_at IS NULL)
         RETURNING role_id`,
        [...policy, f.principalId],
      );
      assert.ok(revoked.rowCount);
      try {
        const documents = await f.app.runtime.entry.run({}, (view) =>
          f.app.runtime.documents!.list(view, target),
        );
        assert.ok(
          !documents.some((doc) => doc.versionId === f.publication.versionId),
        );
        const restricted = await scoped(f.identityPool, f.staff, (c) =>
          f.identity.review(c, f.staffSession, revoke),
        );
        assert.deepEqual(
          { record: await recordPublication(), preview: restricted.terms.file },
          { record: f.publication.versionId, preview: f.publication.versionId },
          'withdrawal labels must hide the filename when the publication source is withheld',
        );
        await f.staffAction(
          'revoke',
          f.job.recordId,
          null,
          displaced.claims.grant,
        );
      } finally {
        await f.pool.query(
          `UPDATE platform.current_policy_permission_grants SET revoked_at=NULL
           WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3) AND role_id=ANY($4::uuid[])`,
          [...policy, revoked.rows.map((grant) => grant.role_id)],
        );
      }
      await assign(f.morgan);
      assert.equal(
        await f.redeem(displaced, await f.account(f.morgan)),
        null,
        'withdrawn invitation revived on reassignment',
      );
      await f.enroll(f.other.recordId);
      const recipient = await f.account(f.morgan),
        other = await f.account(f.taylor);
      await verify(
        'the independent scanner withholds rejected and unscanned publications',
        async () => {
          assert.ok(
            f.scan.inspected >= 2,
            'fixture PDFs never reached byte inspection',
          );
          const count = async () =>
            Number(
              (
                await f.pool.query(
                  'SELECT count(*) FROM platform.document_versions',
                )
              ).rows[0].count,
            );
          const before = await count();
          const upload = () =>
            f.app.runtime.entry.run({}, (view) =>
              f.app.runtime.documents!.upload(
                view,
                {
                  surfaceId: 'northstar.app:surface.' + f.local + '_detail',
                  recordId: f.job.recordId,
                  companyId: company,
                },
                {
                  retryKey: randomUUID(),
                  fileName: 'handoff.png',
                  fieldId: null,
                  categoryId: null,
                  contentType: 'image/png',
                },
                async () =>
                  Buffer.from(
                    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGOoBwAAgQCA05RTSgAAAABJRU5ErkJggg==',
                    'base64',
                  ),
                new AbortController().signal,
              ),
            );
          try {
            f.scan.reply = 'stream: CI fixture FOUND\0';
            const rejected = await upload().then(
              () => null,
              (error: unknown) => error,
            );
            assert.equal(
              await count(),
              before,
              'rejected upload created a version',
            );
            assert.ok(
              rejected &&
                typeof rejected === 'object' &&
                'status' in rejected &&
                rejected.status === 422,
            );
            f.scan.reply = 'stream: scanner unavailable ERROR\0';
            await assert.rejects(f.publish(f.job.recordId), { status: 503 });
            await assert.rejects(upload(), { status: 503 });
            assert.equal(
              await count(),
              before,
              'scanner outage published a PDF or upload',
            );
          } finally {
            f.scan.reply = 'stream: OK\0';
          }
        },
      );
      const choice = {
        action: 'issue' as const,
        company,
        definition: f.link.definitionId,
        record: f.job.recordId,
        version: f.publication.versionId,
        predecessor: null,
      };
      const review = await scoped(f.identityPool, f.staff, (c) =>
        f.identity.review(c, f.staffSession, choice),
      );
      const commit = () =>
        scoped(f.identityPool, f.staff, (c) =>
          f.identity.confirm(
            c,
            f.staffSession,
            choice,
            review.deadline,
            review.reviewed,
            review.requestId,
          ),
        );
      const first = await commit();
      const repeated = await commit();
      assert.deepEqual(
        repeated,
        first,
        'retrying one review issued a second invitation',
      );
      const invitation = await f.issue();
      const flow = 'a'.repeat(43);
      const token = new URLSearchParams(
        new URL(invitation.url).hash.slice(1),
      ).get('invite');
      const canceled = await f.identity.begin(flow, token, false);
      const retried = await f.identity.begin(flow, token, false);
      assert.notEqual(retried.challenge, canceled.challenge);
      const challenges = await f.pool.query(
        'SELECT challenge FROM platform.contact_ceremonies WHERE browser_digest=$1 AND consumed_at IS NULL',
        [digest(flow)],
      );
      assert.deepEqual(challenges.rows, [{ challenge: retried.challenge }]);
      await verify('forwarded invitation creates zero sessions', async () => {
        const forwarded = await f.issue();
        await f.redeem(forwarded, other);
        const sessions = await f.pool.query(
          'SELECT FROM platform.contact_sessions WHERE grant_id=$1',
          [forwarded.claims.grant],
        );
        assert.equal(
          sessions.rowCount,
          0,
          'forwarded invitation created a contact session',
        );
      });
      const co = randomUUID();
      assert.equal(
        await f.redeem(invitation, recipient, co),
        null,
        'a foreign company redeemed the invitation',
      );
      await assert.rejects(f.issue(f.other.recordId, f.publication.versionId));
      await assert.rejects(
        f.issue(f.job.recordId, f.otherPublication.versionId),
      );
      await verify(
        'one named person enrolled in two companies has separate accounts',
        async () => {
          const companyRecord = await f.world.invoke('legal_entity_create', {
            recordId: co,
            values: {
              'northstar.app:field.legal_entity_code': 'X14-B',
              'northstar.app:field.legal_entity_name': 'Other office',
              'northstar.app:field.legal_entity_is_default': false,
              'northstar.app:field.legal_entity_status':
                'northstar.app:option.legal_entity_status_active',
            },
          });
          assert.equal(companyRecord.outcome, 'succeeded');
          const job = f.job.recordId;
          const result = await f.world.invoke(f.local + '_create', {
            recordId: job,
            legalEntityId: co,
            values: { [f.statusField]: 'Second office only' },
            relations: { [f.link.contactRelationId]: f.morgan },
          });
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          await f.enroll(job, 'enroll-start', co);
          const otherAccount = await f.account(f.morgan, co);
          assert.notEqual(otherAccount, recipient);
          assert.equal(await f.redeem(invitation, otherAccount, co), null);
          assert.equal(await f.events(invitation.claims.grant, 'disclose'), 0);
        },
      );
      await verify(
        'staff activity follows the record and company',
        async () => {
          const access = async (co: string, record: string) =>
            f.app.runtime.entry.run({}, (v) =>
              f.app.runtime.documents!.contactAccess!(v, {
                surfaceId: 'northstar.app:surface.' + f.local + '_detail',
                recordId: record,
                companyId: co,
              }),
            );
          const observer = await f.pool.connect();
          try {
            await observer.query('BEGIN');
            await observer.query('SET LOCAL ROLE north_star_runtime');
            await observer.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
              [f.staff.tenantId, f.staff.environmentId, randomUUID()],
            );
            const outside = await observer.query(
              'SELECT * FROM platform.contact_record_activity($1,$2,$3)',
              [company, f.link.entityId, f.job.recordId],
            );
            assert.equal(
              outside.rowCount,
              0,
              'unassigned staff saw a contact access event',
            );
          } finally {
            await observer.query('ROLLBACK');
            observer.release();
          }
          const events = await access(company, f.job.recordId);
          assert.ok(
            events.events.some(
              (event) =>
                event.grant === invitation.claims.grant &&
                event.event === 'issue',
            ),
            'staff record did not show its issued grant',
          );
          assert.ok(
            !(await access(company, f.other.recordId)).events.some(
              (event) => event.grant === invitation.claims.grant,
            ),
          );
          const b = await access(co, f.job.recordId);
          assert.ok(b.events.some((e) => e.event === 'enroll'));
          assert.ok(
            !b.events.some((e) => e.grant === invitation.claims.grant),
            "company B saw company A's invitation",
          );
        },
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
      const proof = await f.pool.query(
        `SELECT k.account_id FROM platform.contact_access_events ev JOIN platform.contact_sessions s USING(authentication_id)
        JOIN platform.contact_ceremonies c USING(authentication_id) JOIN platform.contact_credentials k ON k.credential_id=s.credential_id
        WHERE ev.event_id=$1 AND c.grant_id=ev.grant_id AND c.consumed_at IS NOT NULL`,
        [allowed.receipt],
      );
      assert.equal(
        proof.rows[0]?.account_id,
        recipient,
        'the disclosure has no verified named-contact credential',
      );
      await verify(
        'two jobs for the same contact have independent versions and receipts',
        async () => {
          const sibling = await f.world.create(
            f.local,
            { name: 'Other repair for Morgan' },
            { recipient: f.morgan },
          );
          const published = await f.publish(sibling.recordId);
          await assert.rejects(f.issue(f.job.recordId, published.versionId));
          await assert.rejects(
            f.issue(sibling.recordId, f.publication.versionId),
          );
          const separate = await f.issue(sibling.recordId, published.versionId);
          const secondHandle = await f.redeem(separate, recipient);
          assert.ok(secondHandle);
          const own = (await f.read(secondHandle)).rows[0]!;
          const wrongRead = await f.reader.query(
            'SELECT * FROM platform.contact_read($1,$2,$3,$4,$5)',
            [
              f.staff.tenantId,
              f.staff.environmentId,
              digest(secondHandle),
              f.realm.generation,
              invitation.claims.grant,
            ],
          );
          assert.equal(
            wrongRead.rowCount,
            0,
            'the earlier Task read the other publication',
          );
          const wrongTask = await f.reader.query(
            'SELECT * FROM platform.contact_task($1,$2,$3,$4,$5)',
            [
              f.staff.tenantId,
              f.staff.environmentId,
              digest(secondHandle),
              f.realm.generation,
              invitation.claims.grant,
            ],
          );
          assert.equal(
            wrongTask.rowCount,
            0,
            'the earlier Task opened the other publication',
          );
          assert.equal(own.version, published.versionId);
          assert.match(documentPdfText(own.bytes), /Other repair for Morgan/u);
          assert.equal(await f.events(separate.claims.grant, 'disclose'), 1);
          assert.equal(await f.events(invitation.claims.grant, 'disclose'), 1);
        },
      );
      await assert.rejects(
        f.reader.query('SELECT * FROM platform.staff_sessions'),
        { code: '42501' },
      );
      await assert.rejects(
        f.reader.query('SELECT * FROM platform.document_blobs'),
        { code: '42501' },
      );
      await verify(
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
      await verify(
        'reassignment of the stored contact withholds an existing session',
        async () => {
          const setRecipient = async (recipient: string) => {
            const storage = (
              await f.pool.query(
                'SELECT platform.document_storage($1,$2) AS storage',
                [f.staff.tenantId, f.staff.environmentId],
              )
            ).rows[0].storage;
            const e = storage.entities.find(
              (v: { entityId: string }) => v.entityId === f.link.entityId,
            );
            const r = storage.relations.find(
              (v: { relationId: string }) =>
                v.relationId === f.link.contactRelationId,
            );
            const physical = (name: string) => {
              assert.match(name, /^[a-z][a-z0-9_]+$/u);
              return '"' + name + '"';
            };
            await f.pool.query(
              'UPDATE north_star_module.' +
                physical(e.physicalTableName) +
                ' SET ' +
                physical(r.relationColumn.physicalName) +
                '=$1 WHERE tenant_id=$2 AND environment_id=$3 AND record_id=$4 AND ' +
                physical(e.legalEntity.column) +
                '=$5',
              [
                recipient,
                f.staff.tenantId,
                f.staff.environmentId,
                f.job.recordId,
                company,
              ],
            );
          };
          await setRecipient(f.taylor);
          try {
            assert.equal(
              (await f.read(handle)).rowCount,
              0,
              'a reassigned recipient still received the publication',
            );
          } finally {
            await setRecipient(f.morgan);
          }
          assert.equal(await f.events(invitation.claims.grant, 'disclose'), 1);
        },
      );
      await verify(
        'the reader fixes tenant and environment at its own boundary',
        async () => {
          const secondTenant = randomUUID(),
            secondEnvironment = randomUUID();
          await f.pool.query(
            'INSERT INTO platform.tenants(id,slug) VALUES($1,$1::uuid::text)',
            [secondTenant],
          );
          const deployments = [
            [secondTenant, f.staff.environmentId],
            [f.staff.tenantId, secondEnvironment],
          ] as const;
          const before = await f.events(invitation.claims.grant, 'disclose');
          for (const [tenant, env] of deployments) {
            await f.pool.query(
              'INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,$2::uuid::text)',
              [tenant, env],
            );
            await f.pool.query(
              'INSERT INTO platform.contact_realms(tenant_id,environment_id,origin,rp_id,restore_generation) VALUES($1,$2,$3,$4,$5)',
              [tenant, env, f.realm.origin, f.realm.rpId, f.realm.generation],
            );
            assert.equal(
              (
                await f.reader.query(
                  'SELECT * FROM platform.contact_read($1,$2,$3,$4,$5)',
                  [
                    tenant,
                    env,
                    digest(handle),
                    f.realm.generation,
                    invitation.claims.grant,
                  ],
                )
              ).rowCount,
              0,
              'contact session crossed its deployment scope',
            );
          }
          assert.equal(
            await f.events(invitation.claims.grant, 'disclose'),
            before,
          );
        },
      );
      await verify('failed audit withholds the publication', async () => {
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
          await f.pool.query('DROP FUNCTION public.fail_contact_access()');
        }
        assert.equal(await f.events(invitation.claims.grant, 'disclose'), 1);
      });
      assert.equal((await f.read(handle, randomUUID())).rowCount, 0);
      await verify('one active predecessor yields one successor', async () => {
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
      await verify(
        'redemption racing revocation cannot leave a usable session',
        async () => {
          const contested = await f.issue();
          const [winner] = await Promise.all([
            f.redeem(contested, recipient),
            f.staffAction(
              'revoke',
              f.job.recordId,
              null,
              contested.claims.grant,
            ),
          ]);
          if (winner) assert.equal((await f.read(winner)).rowCount, 0);
          assert.equal(await f.redeem(contested, recipient), null);
          assert.equal(await f.events(contested.claims.grant, 'revoke'), 1);
          assert.equal(await f.events(contested.claims.grant, 'disclose'), 0);
        },
      );
      const fresh = await f.issue(),
        h = await f.redeem(fresh, recipient);
      assert.ok(h);
      await verify(
        'a withdrawn link answers as if it never existed',
        async () => {
          const sibling = await f.issue();
          await withContactPages(f, async (answer) => {
            // The harness reaches the real page while the link is live.
            assert.match(
              JSON.stringify(await answer(h, fresh.claims.grant)),
              /"status":200.*"status":200/u,
            );
            await f.staffAction(
              'revoke',
              f.job.recordId,
              null,
              fresh.claims.grant,
            );
            const unknown = await answer(h, randomUUID());
            assert.match(
              JSON.stringify(unknown),
              /"status":403.*"status":403/u,
            );
            assert.deepEqual(
              await answer(h, fresh.claims.grant),
              unknown,
              'a withdrawn link told its holder something',
            );
            assert.deepEqual(
              await answer(h, sibling.claims.grant),
              unknown,
              'a real address of another link answered differently from an invented one',
            );
          });
        },
      );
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
      const originalClock = (
        await f.pool.query(
          "SELECT pg_get_functiondef('platform.staff_observed_time()'::regprocedure) AS sql",
        )
      ).rows[0].sql;
      try {
        const deadline = '2099-12-01 10:00:00+00';
        await f.pool.query(
          "UPDATE platform.contact_grants SET issued_at=$2::timestamptz-interval '1 hour',expires_at=$2 WHERE grant_id=$1",
          [timed.claims.grant, deadline],
        );
        await f.pool.query(
          "UPDATE platform.contact_sessions SET expires_at=$2::timestamptz+interval '1 hour' WHERE grant_id=$1",
          [timed.claims.grant, deadline],
        );
        const expired: unknown[] = [];
        for (const [time, count] of [
          ['09:59:59.999999', 1],
          ['10:00:00', 0],
          ['10:00:00.000001', 0],
        ] as const) {
          await f.pool.query(
            `CREATE OR REPLACE FUNCTION platform.staff_observed_time() RETURNS timestamptz LANGUAGE sql AS $$ SELECT timestamptz '2099-12-01 ${time}+00' $$`,
          );
          assert.equal(
            (await f.read(live)).rowCount,
            count,
            count
              ? 'live grant was refused before expiry'
              : 'expired grant returned bytes',
          );
          if (!count)
            await withContactPages(f, async (answer) => {
              expired.push(await answer(live, timed.claims.grant));
              assert.deepEqual(
                expired.at(-1),
                await answer(live, randomUUID()),
                'an expired link told its holder something',
              );
            });
        }
        assert.equal(expired.length, 2);
      } finally {
        await f.pool.query(originalClock);
      }
      await verify(
        'a round trip to the original release keeps the old grant fenced',
        async () => {
          const issued = await f.issue(),
            session = await f.redeem(issued, recipient);
          assert.ok(session);
          const updated = await f.live({
            kind: 'addRecordType',
            label: 'Counter Ticket',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
          });
          assert.ok(updated);
          assert.equal((await f.read(session)).rowCount, 0);
          await f.customize.service.rollback();
          assert.equal(
            (await f.read(session)).rowCount,
            0,
            'rollback revived an earlier customer grant',
          );
          await assert.rejects(
            f.issue(
              f.job.recordId,
              f.publication.versionId,
              issued.claims.grant,
            ),
            'a fenced predecessor was reissued',
          );
        },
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
          await f.reader.query(
            'SELECT * FROM platform.contact_task($1,$2,$3,$4,$5)',
            [
              f.staff.tenantId,
              f.staff.environmentId,
              digest(fh),
              f.realm.generation,
              fenced.claims.grant,
            ],
          )
        ).rowCount,
        0,
      );
      const restored = (
        await f.pool.query(
          'SELECT restore_generation FROM platform.contact_realms WHERE tenant_id=$1 AND environment_id=$2',
          [f.staff.tenantId, f.staff.environmentId],
        )
      ).rows[0].restore_generation as ReturnType<typeof randomUUID>;
      assert.equal(
        (await f.read(fh, restored)).rowCount,
        0,
        'new restore generation admitted a retained session',
      );
      f.realm.generation = restored;
      await assert.rejects(
        f.issue(),
        'a restored credential authorized a new invitation',
      );
      await f.enroll(f.job.recordId, 'recover');
      assert.ok((await f.issue()).claims.grant);
      assert.equal(await f.events(fenced.claims.grant, 'disclose'), 0);
    });
  },
);
