// postgres-suite: postgres-276 (estimate 12 s)
/**
 * STAFF-PICKERS-1. The refusals behind choosing by name, on the real identity
 * handler and database: a vouched name works for its own ID and person only,
 * the people offered are the ones the Decisions list offers, and the wait is
 * said from the network address's own count and from nothing else.
 * Expected reds: test/evidence/STAFF-PICKERS-1.expected-red.json.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer, request } from 'node:http';
import test from 'node:test';
import pg from 'pg';
import { identityHandler } from '../../apps/api/src/staff-identity-http.js';
import { StaffIdentity } from '../../apps/api/src/staff-identity.js';
import {
  attemptBucket,
  csrf,
  digest,
  secret,
} from '../../apps/api/src/staff-protocol.js';
import { ownerCeremony } from '../helpers/staff-link-ceremony.js';
import {
  PARTY_IDS,
  partyModuleDefinition,
} from '../fixtures/g2/party/definition.js';
import {
  invokePartyOperation,
  PARTY_TEST_SCOPE,
  withRealPartyRuntime,
} from '../fixtures/g2/party/runtime-harness.js';

const ids = PARTY_IDS;
const PLAIN = { message: 'Staff access could not be verified.' };
interface Answer {
  status: number;
  body: Record<string, unknown>;
}

test('a chosen name stands for the signed ID and its own person only, and the wait never tells that an account exists', async () => {
  await withRealPartyRuntime(
    'staff-names',
    async (runtime) => {
      const db = runtime.adminPool;
      const { tenantId: t, environmentId: e } = PARTY_TEST_SCOPE.a;
      const realm = {
        tenantId: t,
        environmentId: e,
        rpId: 'localhost',
        identityOrigin: 'https://localhost:6100',
        erpOrigin: 'https://erp.localhost:6101',
      };
      const pool = new pg.Pool({ ...db.options, user: 'north_star_identity' });
      const rateKey = randomBytes(32);
      const identity = new StaffIdentity(pool, realm, rateKey);
      const server = createServer(identityHandler(identity, ['127.0.0.1']));
      try {
        await new Promise<void>((resolve) =>
          server.listen(0, '127.0.0.1', resolve),
        );
        const address = server.address();
        assert.ok(address && typeof address === 'object');
        const send = (
          path: string,
          body: unknown,
          headers: Record<string, string>,
        ) =>
          new Promise<Answer>((resolve, reject) => {
            const req = request(
              {
                host: '127.0.0.1',
                port: address.port,
                path,
                method: 'POST',
                headers: {
                  host: 'localhost:6100',
                  'content-type': 'application/json',
                  ...headers,
                },
              },
              (res) => {
                let text = '';
                res.setEncoding('utf8').on('data', (part: string) => {
                  text += part;
                });
                res.on('end', () =>
                  resolve({
                    status: res.statusCode ?? 0,
                    body: JSON.parse(text) as Record<string, unknown>,
                  }),
                );
              },
            );
            req.on('error', reject);
            req.end(JSON.stringify(body));
          });
        /** A browser at `from`; signed in when `token` is given. */
        const browser =
          (from: string, token?: string, flow = secret()) =>
          (path: string, body: unknown) =>
            send(path, body, {
              origin: realm.identityOrigin,
              'x-real-ip': from,
              'x-erp-csrf': csrf(flow),
              cookie:
                '__Host-identity-flow=' +
                flow +
                (token ? '; __Host-identity-session=' + token : ''),
            });
        const account = async (
          role: string,
          name: string,
          status = 'active',
        ) => {
          const principal = randomUUID(),
            token = secret(),
            erp = secret();
          await db.query(
            `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
             VALUES($1,$2,$3,$4,$5,'attended',$6)`,
            [t, e, principal, randomBytes(32), name, status],
          );
          await db.query(
            'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,gen_random_uuid(),$3) ON CONFLICT DO NOTHING',
            [t, e, role],
          );
          await db.query(
            `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id)
             SELECT $1,$2,gen_random_uuid(),$3,role_id FROM platform.current_policy_roles WHERE tenant_id=$1 AND environment_id=$2 AND role_key=$4`,
            [t, e, principal, role],
          );
          await db.query(
            `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,
             identity_digest,application_digest,handoff_deadline,browser_binding)
             VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`,
            [t, e, principal, digest(token), digest(erp), randomBytes(32)],
          );
          return { principal, token, erp };
        };
        const owner = await account('staff-owner', 'Olive Owner'),
          second = await account('staff-owner', 'Otto Owner'),
          sam = await account('staff-member', 'Sam Lee'),
          otherSam = await account('staff-member', 'Sam Lee');
        const waiting = await account('staff-member', 'Sam Pending', 'pending'),
          gone = await account('staff-member', 'Sam Gone', 'inactive');
        // As the install step does: the owner may decide about staff.
        await db.query(
          'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)',
          [t, owner.principal, randomUUID(), randomUUID()],
        );
        const contact = async (number: string) => {
          const recordId = randomUUID();
          const created = await invokePartyOperation(
            runtime,
            runtime.views.a,
            'party_create',
            {
              recordId,
              values: {
                [ids.fieldIds.name]: 'Sam Lee',
                [ids.fieldIds.number]: number,
              },
            },
          );
          assert.equal(created.outcome, 'succeeded');
          const role = await invokePartyOperation(
            runtime,
            runtime.views.a,
            'party_role_create',
            {
              recordId: randomUUID(),
              values: {
                [ids.fieldIds.roleKind]: ids.namespace + ':option.worker',
                [ids.fieldIds.roleStatus]: ids.namespace + ':option.active',
              },
              relations: { [ids.relationIds.roleParty]: recordId },
            },
          );
          assert.equal(role.outcome, 'succeeded');
          return {
            kind: 'contact',
            id: recordId,
            name: 'Sam Lee',
            detail: number,
          };
        };
        const first = await contact('W-01'),
          other = await contact('W-02');
        const links = async () =>
          (
            await db.query<{ who: string; record: string }>(
              'SELECT principal_id::text AS who,record_id::text AS record FROM platform.staff_record_links WHERE unlinked_at IS NULL',
            )
          ).rows;

        // People: active staff the Decisions list offers, told apart by ID.
        const o = browser('192.0.2.1', owner.token);
        const listed = await o('/people', { search: 'sam', after: '' });
        assert.equal(listed.status, 200, JSON.stringify(listed));
        const offered = (
          listed.body.people as { id: string; name: string }[]
        ).map(({ id, name }) => name + ' ' + id);
        assert.deepEqual(
          offered.toSorted(),
          [sam, otherSam].map((s) => 'Sam Lee ' + s.principal).toSorted(),
          'the list offers somebody the Decisions list withholds',
        );
        for (const hidden of [waiting, gone])
          assert.ok(!JSON.stringify(listed).includes(hidden.principal));
        const nobody = await browser('192.0.2.2', sam.token)('/people', {
          search: '',
          after: '',
        });
        assert.deepEqual(nobody.body, { people: [], next: null });
        assert.equal((await browser('192.0.2.3')('/people', {})).status, 403);

        // Only the ERP's server vouches, and only with a live ERP session.
        const vouch = (session: string, names: unknown, headers = {}) =>
          send('/seal-names', { session, names }, headers);
        assert.equal(
          (await vouch(owner.erp, [first], { origin: realm.identityOrigin }))
            .status,
          403,
          'a browser could vouch for a name',
        );
        assert.equal((await vouch(secret(), [first])).status, 403);
        assert.equal((await vouch(owner.token, [first])).status, 403);
        const vouched = await vouch(owner.erp, [first, other]);
        assert.equal(vouched.status, 200, JSON.stringify(vouched));
        const [chosen, chosenOther] = vouched.body.sealed as [string, string];
        assert.deepEqual((await o('/chosen', { chosen })).body, first);
        assert.equal(
          (await browser('192.0.2.4', second.token)('/chosen', { chosen }))
            .status,
          403,
          'a name vouched for one person was used by another',
        );
        const [payload, mark] = chosen.split('.') as [string, string];
        const renamed = Buffer.from(
          JSON.stringify({
            ...(JSON.parse(
              Buffer.from(payload, 'base64url').toString(),
            ) as object),
            id: other.id,
          }),
        ).toString('base64url');
        assert.equal(
          (await o('/chosen', { chosen: renamed + '.' + mark })).status,
          403,
          'a changed choice was accepted',
        );

        // The words are for the IDs in the request, and the passkey ceremony
        // starts only for the choice those words showed.
        const pick = {
          action: 'link-record',
          subject: otherSam.principal,
          record: first.id,
          chosen,
        };
        const reviewed = await o('/link-review', pick);
        assert.equal(reviewed.status, 200, JSON.stringify(reviewed));
        assert.equal(
          reviewed.body.words,
          `Link the sign-in of Sam Lee (Staff ID ${otherSam.principal}) to the contact Sam Lee (W-01 · ID ${first.id}).`,
        );
        assert.equal(
          (await o('/link-review', { ...pick, record: other.id })).status,
          403,
          'a name was shown beside another ID',
        );
        const sign = (input: Record<string, unknown>) =>
          ownerCeremony(db, identity, realm, owner, input);
        const digestShown = reviewed.body.digest;
        for (const [changed, why] of [
          [{ record: other.id }, 'the name of one contact signed another'],
          [
            { record: other.id, chosen: chosenOther },
            'another contact than the one shown was signed',
          ],
          [
            { subject: sam.principal },
            'another person of the same name than the one shown was signed',
          ],
          [{ action: 'unlink-record' }, 'another act was signed'],
        ] as const)
          await assert.rejects(
            sign({ ...pick, reviewed: digestShown, ...changed }),
            /Staff access could not be verified/u,
            why,
          );
        await assert.rejects(
          sign(pick),
          /Staff access could not be verified/u,
          'a choice by name was signed without its words',
        );
        assert.deepEqual(await links(), []);
        await (
          await sign({ ...pick, reviewed: digestShown })
        )();
        assert.deepEqual(await links(), [
          { who: otherSam.principal, record: first.id },
        ]);

        // A sign-in refused for an account says nothing about waiting: the
        // same bytes for a real passkey, past its own limit, and for none.
        const binding = randomBytes(32);
        await db.query(
          `INSERT INTO platform.staff_login_transactions(tenant_id,environment_id,binding,expires_at)
           VALUES($1,$2,$3,now()+interval '10 minutes')`,
          [t, e, binding],
        );
        const known = (
          await db.query<{ credential_id: string }>(
            'SELECT credential_id FROM platform.staff_credentials WHERE principal_id=$1 LIMIT 1',
            [owner.principal],
          )
        ).rows[0]!.credential_id;
        const attempt = async (from: string, credential: string) => {
          const b = browser(from);
          const begun = await b('/begin', {
            action: 'signin',
            binding: binding.toString('base64url'),
          });
          if (begun.status !== 200) return begun;
          return b('/finish', {
            credential: {
              id: credential,
              rawId: credential,
              type: 'public-key',
              clientExtensionResults: {},
              response: {
                clientDataJSON: secret(),
                authenticatorData: secret(),
                signature: secret(),
              },
            },
          });
        };
        const unknown = secret();
        for (let i = 0; i < 7; i++) {
          // Two addresses, so only the account's own limit is reached.
          const real = await attempt('192.0.2.10', known);
          const none = await attempt('192.0.2.11', unknown);
          assert.deepEqual(
            [real, none],
            [
              { status: 403, body: PLAIN },
              { status: 403, body: PLAIN },
            ],
            'a refused sign-in told a stranger about an account',
          );
        }
        for (const key of [owner.principal, unknown])
          assert.equal(
            (
              await db.query<{ attempts: number }>(
                'SELECT attempts FROM platform.staff_attempts WHERE bucket=$1',
                [attemptBucket(rateKey, 'completion', key)],
              )
            ).rows[0]?.attempts,
            5,
            'the account limit was not reached',
          );

        // The address's own limit says how long, whoever asks for whom.
        for (const [from, credential] of [
          ['192.0.2.20', known],
          ['192.0.2.21', unknown],
        ] as const) {
          for (let i = 0; i < 15; i++)
            assert.deepEqual((await attempt(from, credential)).body, PLAIN);
          assert.deepEqual(await attempt(from, credential), {
            status: 403,
            body: {
              message:
                'Too many requests came from this network address. Wait 15 minutes, then try again.',
              wait: true,
            },
          });
        }
        await db.query(
          "UPDATE platform.staff_attempts SET window_start=window_start-interval '10 minutes'",
        );
        for (const [from, credential] of [
          ['192.0.2.20', known],
          ['192.0.2.21', unknown],
        ] as const)
          assert.equal(
            (await attempt(from, credential)).body.message,
            'Too many requests came from this network address. Wait 5 minutes, then try again.',
          );
        // Choosing names never uses up the requests that sign in or decide.
        for (let i = 0; i < 31; i++) await o('/people', { search: 'x' });
        assert.equal((await o('/people', { search: 'x' })).body.wait, true);
        assert.equal((await o('/choices', {})).status, 200);
      } finally {
        await new Promise((resolve) => server.close(resolve));
        await pool.end();
      }
    },
    partyModuleDefinition(ids.namespace, { salesMasterData: true }),
  );
});
