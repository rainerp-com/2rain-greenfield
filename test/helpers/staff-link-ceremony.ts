import { generateKeyPairSync, sign } from 'node:crypto';
import type pg from 'pg';
import type { StaffIdentity } from '../../apps/api/src/staff-identity.js';
import { scoped } from '../../apps/api/src/staff-identity.js';
import { digest, secret } from '../../apps/api/src/staff-protocol.js';

type Realm = ConstructorParameters<typeof StaffIdentity>[1];

/**
 * A finished passkey ceremony for one owner act (X6 W2): the owner's own
 * session begins the intent, a fresh P-256 key signs the server's challenge,
 * and `StaffIdentity.finish` runs the same manage path production does.
 */
export async function ownerCeremony(
  db: pg.Pool,
  identity: StaffIdentity,
  realm: Realm,
  actor: { principal: string; token: string },
  input: Record<string, unknown>,
): Promise<() => Promise<unknown>> {
  const key = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const point = key.publicKey.export({ format: 'jwk' });
  const cose = Buffer.concat([
    Buffer.from('a5010203262001215820', 'hex'),
    Buffer.from(point.x!, 'base64url'),
    Buffer.from('225820', 'hex'),
    Buffer.from(point.y!, 'base64url'),
  ]);
  const credential = secret();
  const account = await db.query<{ user_handle: Buffer }>(
    'SELECT user_handle FROM platform.staff_accounts WHERE principal_id=$1',
    [actor.principal],
  );
  await db.query(
    `INSERT INTO platform.staff_credentials(tenant_id,environment_id,principal_id,method,credential_id,public_key,sign_count,backup_eligible,backed_up,transports)
    VALUES($1,$2,$3,'webauthn',$4,$5,0,false,false,'{}')`,
    [realm.tenantId, realm.environmentId, actor.principal, credential, cose],
  );
  const flow = secret();
  const options = await identity.begin(flow, input, actor.token);
  const clientData = Buffer.from(
    JSON.stringify({
      type: 'webauthn.get',
      origin: realm.identityOrigin,
      challenge: options.challenge,
    }),
  );
  const authenticator = Buffer.concat([
    digest(realm.rpId),
    Buffer.from([5, 0, 0, 0, 1]),
  ]);
  const reply = {
    id: credential,
    rawId: credential,
    type: 'public-key' as const,
    clientExtensionResults: {},
    response: {
      clientDataJSON: clientData.toString('base64url'),
      authenticatorData: authenticator.toString('base64url'),
      userHandle: account.rows[0]!.user_handle.toString('base64url'),
      signature: sign(
        'sha256',
        Buffer.concat([authenticator, digest(clientData.toString())]),
        key.privateKey,
      ).toString('base64url'),
    },
  };
  return () => identity.finish(flow, reply, actor.token);
}

/**
 * Test-only direct call of the link function with a session handle and no
 * passkey ceremony. Production has no such path (`StaffIdentity.finish` is the
 * only caller); controls use this to reach the database rules alone.
 */
export async function changeRecordLink(
  pool: pg.Pool,
  realm: Realm,
  session: string,
  subject: string,
  record: string,
  assigning: boolean,
): Promise<void> {
  await scoped(pool, realm, (c) =>
    c.query('SELECT platform.staff_change_record_link($1,$2,$3,$4)', [
      digest(session),
      subject,
      record,
      assigning,
    ]),
  );
}
