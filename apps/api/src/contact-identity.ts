import {
  createHash,
  randomUUID,
  createPublicKey,
  sign,
  verify,
  type KeyObject,
} from 'node:crypto';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { z } from 'zod';
import type pg from 'pg';
import {
  check,
  digest,
  opaque,
  secret,
  validateRealm,
  type StaffRealm,
} from './staff-protocol.js';
import { scoped, type StaffIdentity } from './staff-identity.js';

export interface ContactRealm {
  origin: string;
  rpId: string;
  generation: string;
}
export function validateContactRealm(staff: StaffRealm, contact: ContactRealm) {
  validateRealm({
    ...staff,
    identityOrigin: contact.origin,
    rpId: contact.rpId,
  });
  const host = new URL(contact.origin).hostname;
  const staffHost = new URL(staff.identityOrigin).hostname;
  check(
    staffHost !== host &&
      new URL(staff.erpOrigin).hostname !== host &&
      staff.rpId !== contact.rpId &&
      !host.endsWith('.' + staff.rpId) &&
      host !== staff.rpId &&
      !staffHost.endsWith('.' + contact.rpId) &&
      staffHost !== contact.rpId,
  );
  z.uuid().parse(contact.generation);
}

const claimsSchema = z.strictObject({
  grant: z.uuid(),
  issuer: z.uuid(),
  aud: z.string(),
  exp: z.int().positive(),
  kid: z.string().min(1).max(80),
});
type Claims = z.infer<typeof claimsSchema>;
export class ContactInvitations {
  readonly keyId: string;
  constructor(private readonly privateKey: KeyObject) {
    check(
      privateKey.type === 'private' &&
        privateKey.asymmetricKeyType === 'ed25519',
    );
    // Public key fingerprint selects the permitted signing key. No algorithm
    // or verification key can be supplied by the person holding the link.
    this.keyId = createHash('sha256')
      .update(
        createPublicKey(privateKey).export({ type: 'spki', format: 'der' }),
      )
      .digest('hex');
  }
  issue(claims: Claims) {
    check(claims.kid === this.keyId);
    const payload = Buffer.from(
      JSON.stringify(claimsSchema.parse(claims)),
    ).toString('base64url');
    const signed = 'contact-view-v1.' + payload;
    return (
      signed +
      '.' +
      sign(null, Buffer.from(signed), this.privateKey).toString('base64url')
    );
  }
  read(value: unknown, audience: string) {
    check(typeof value === 'string' && value.length <= 2048);
    const parts =
      /^contact-view-v1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{86})$/u.exec(value);
    check(
      parts &&
        verify(
          null,
          Buffer.from('contact-view-v1.' + parts[1]),
          createPublicKey(this.privateKey),
          Buffer.from(parts[2]!, 'base64url'),
        ),
    );
    const claims = claimsSchema.parse(
      JSON.parse(Buffer.from(parts[1]!, 'base64url').toString('utf8')),
    );
    check(claims.kid === this.keyId && claims.aud === audience);
    return claims;
  }
}

const staffChoice = z.strictObject({
  action: z.enum(['enroll-start', 'recover', 'issue', 'reissue', 'revoke']),
  company: z.uuid(),
  definition: z.string().max(180),
  record: z.uuid(),
  version: z.uuid().nullable(),
  predecessor: z.uuid().nullable(),
});
export type StaffContactChoice = z.infer<typeof staffChoice>;
export const parseContactChoice = (value: unknown) => staffChoice.parse(value);

export class ContactIdentity {
  constructor(
    readonly pool: pg.Pool,
    readonly staff: StaffRealm,
    readonly realm: ContactRealm,
    readonly invitations: ContactInvitations,
  ) {
    validateContactRealm(staff, realm);
  }
  async assertProvisioned() {
    const result = await scoped(this.pool, this.staff, (c) =>
      c.query(
        'SELECT FROM platform.contact_realms WHERE origin=$1 AND rp_id=$2 AND restore_generation=$3',
        [this.realm.origin, this.realm.rpId, this.realm.generation],
      ),
    );
    check(result.rowCount === 1);
  }
  async review(
    c: pg.PoolClient,
    session: string,
    choice: StaffContactChoice,
    deadline?: number,
    requestId: string = randomUUID(),
  ) {
    const { rows } = await c.query<{
      terms: Record<string, unknown> | null;
      now: number;
    }>(
      'SELECT platform.contact_staff_terms($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS terms, floor(extract(epoch FROM platform.staff_observed_time()))::double precision AS now',
      [
        this.staff.tenantId,
        this.staff.environmentId,
        digest(session),
        choice.company,
        choice.definition,
        choice.record,
        choice.version,
        choice.action,
        choice.predecessor,
        this.realm.generation,
        requestId,
      ],
    );
    const row = rows[0];
    check(row?.terms && row.now);
    const lifetime =
      choice.action === 'recover' || choice.action === 'enroll-start'
        ? 900
        : Number(row.terms.hours) * 3600;
    const exp =
      choice.action === 'revoke'
        ? Number(row.terms.expires)
        : (deadline ?? row.now + lifetime);
    check(
      Number.isSafeInteger(exp) &&
        (choice.action === 'revoke'
          ? deadline === undefined || exp === deadline
          : exp > row.now && exp <= row.now + lifetime),
    );
    const reviewed = digest(
      JSON.stringify([requestId, row.terms, exp]),
    ).toString('hex');
    return { terms: row.terms, deadline: exp, reviewed, requestId };
  }
  async confirm(
    c: pg.PoolClient,
    session: string,
    choice: StaffContactChoice,
    deadline: number,
    reviewed: string,
    requestId: string,
  ) {
    const fresh = await this.review(c, session, choice, deadline, requestId);
    check(fresh.reviewed === reviewed);
    const token = secret();
    const { rows } = await c.query<{
      result: Claims | { enrollment?: boolean; revoked?: boolean } | null;
    }>(
      'SELECT platform.contact_staff_commit($1,$2,$3,$4,$5,$6,to_timestamp($7),$8) AS result',
      [
        this.staff.tenantId,
        this.staff.environmentId,
        digest(session),
        JSON.stringify(fresh.terms),
        digest(token),
        this.invitations.keyId,
        deadline,
        requestId,
      ],
    );
    const result = rows[0]?.result;
    check(result);
    if ('grant' in result)
      return {
        contactInvitation:
          this.realm.origin + '/#invite=' + this.invitations.issue(result),
      };
    if (result.enrollment)
      return {
        contactEnrollment: this.realm.origin + '/enroll#enroll=' + token,
      };
    check(result.revoked);
    return { revoked: true };
  }
  // A browser flow admits only a passkey ceremony. Staff membership is never
  // consulted or assigned on this origin.
  async begin(flow: string, selection: unknown, enrollment: boolean) {
    const invite = enrollment
      ? null
      : this.invitations.read(selection, this.realm.origin);
    const token = enrollment ? digest(opaque(selection)) : null;
    return scoped(this.pool, this.staff, async (c) => {
      const subject = token
        ? (
            await c.query<{ user_handle: Buffer; contact_id: string }>(
              `SELECT a.user_handle,a.contact_id FROM platform.contact_enrollments i JOIN platform.contact_accounts a
          USING(tenant_id,environment_id,company_id,account_id,generation)
          WHERE i.token_digest=$1 AND i.restore_generation=$2 AND i.consumed_at IS NULL
            AND platform.staff_observed_time()>=i.issued_at AND platform.staff_observed_time()<i.expires_at`,
              [token, this.realm.generation],
            )
          ).rows[0]
        : null;
      check(!enrollment || subject);
      const options = subject
        ? await generateRegistrationOptions({
            rpID: this.realm.rpId,
            rpName: 'Customer updates',
            userName: subject.contact_id,
            userID: new Uint8Array(subject.user_handle),
            attestationType: 'none',
            authenticatorSelection: {
              residentKey: 'required',
              userVerification: 'required',
            },
            timeout: 300000,
          })
        : await generateAuthenticationOptions({
            rpID: this.realm.rpId,
            userVerification: 'required',
            timeout: 300000,
          });
      // Serialize repeat prompts from the same page, retaining completed ceremonies for audit.
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        digest(flow).toString('hex'),
      ]);
      await c.query(
        'UPDATE platform.contact_ceremonies SET consumed_at=platform.staff_observed_time() WHERE browser_digest=$1 AND consumed_at IS NULL',
        [digest(flow)],
      );
      await c.query(
        `INSERT INTO platform.contact_ceremonies(tenant_id,environment_id,browser_digest,challenge,enrollment_digest,grant_id,
        restore_generation,issued_at,expires_at) SELECT $1,$2,$3,$4,$5,$6,$7,n,n+interval '5 minutes' FROM platform.staff_observed_time() n`,
        [
          this.staff.tenantId,
          this.staff.environmentId,
          digest(flow),
          options.challenge,
          token,
          invite?.grant ?? null,
          this.realm.generation,
        ],
      );
      return options;
    });
  }
  async finish(
    flow: string,
    selection: unknown,
    reply: RegistrationResponseJSON | AuthenticationResponseJSON,
    limits: Pick<StaffIdentity, 'spend'>,
  ) {
    check(reply && typeof reply.id === 'string' && reply.id.length <= 1400);
    const { challenge } = z
      .object({ challenge: z.string() })
      .parse(
        JSON.parse(
          Buffer.from(reply.response.clientDataJSON, 'base64url').toString(
            'utf8',
          ),
        ),
      );
    const tx = (
      await scoped(this.pool, this.staff, (c) =>
        c.query<{
          challenge: string;
          authentication_id: string;
          enrollment_digest: Buffer | null;
          grant_id: string | null;
          expires_at: Date;
        }>(
          `UPDATE platform.contact_ceremonies SET consumed_at=platform.staff_observed_time() WHERE browser_digest=$1 AND restore_generation=$2 AND challenge=$3
        AND consumed_at IS NULL AND issued_at<=platform.staff_observed_time() AND expires_at>platform.staff_observed_time() RETURNING *`,
          [digest(flow), this.realm.generation, challenge],
        ),
      )
    ).rows[0];
    check(tx);
    await limits.spend(
      'contact-completion',
      tx.grant_id ?? tx.enrollment_digest!.toString('hex'),
      8,
    );
    const expected = {
      expectedRPID: this.realm.rpId,
      expectedOrigin: this.realm.origin,
      expectedChallenge: tx.challenge,
      requireUserVerification: true,
    };
    const result = await scoped(this.pool, this.staff, async (c) => {
      if (tx.enrollment_digest) {
        const proof = await verifyRegistrationResponse({
          ...expected,
          response: reply as RegistrationResponseJSON,
          requireUserPresence: true,
        });
        check(proof.verified && proof.registrationInfo);
        const { credential, credentialDeviceType } = proof.registrationInfo;
        const result = await c.query(
          'SELECT platform.contact_complete_enrollment($1,$2,$3,$4,$5,$6,$7,$8) AS ok WHERE platform.staff_observed_time()<$9',
          [
            this.staff.tenantId,
            this.staff.environmentId,
            tx.enrollment_digest,
            this.realm.generation,
            credential.id,
            Buffer.from(credential.publicKey),
            credential.counter,
            credentialDeviceType === 'multiDevice',
            tx.expires_at,
          ],
        );
        check(result.rows[0]?.ok);
        return { enrolled: true } as const;
      }
      const claims = this.invitations.read(selection, this.realm.origin);
      check(claims.grant === tx.grant_id);
      const stored = (
        await c.query<{
          company_id: string;
          account_id: string;
          user_handle: Buffer;
          public_key: Buffer;
          sign_count: string;
          backup_eligible: boolean;
        }>(
          `SELECT k.company_id,k.account_id,a.user_handle,k.public_key,k.sign_count,k.backup_eligible FROM platform.contact_credentials k JOIN platform.contact_accounts a
        USING(tenant_id,environment_id,company_id,account_id,generation) WHERE credential_id=$1 AND k.restore_generation=$2 FOR UPDATE OF k`,
          [reply.id, this.realm.generation],
        )
      ).rows[0];
      const assertion = reply as AuthenticationResponseJSON;
      check(
        stored &&
          assertion.response.userHandle ===
            stored.user_handle.toString('base64url'),
      );
      const proof = await verifyAuthenticationResponse({
        ...expected,
        response: assertion,
        credential: {
          id: reply.id,
          publicKey: new Uint8Array(stored.public_key),
          counter: Number(stored.sign_count),
        },
      });
      check(
        proof.verified &&
          stored.backup_eligible ===
            (proof.authenticationInfo.credentialDeviceType === 'multiDevice'),
      );
      const session = secret();
      const redeemed = await c.query(
        `SELECT platform.contact_redeem($1,$2,$3,$4,$5,$6,$7,$8,$9,to_timestamp($10),$11,$12) AS ok
          WHERE platform.staff_observed_time()<$13`,
        [
          this.staff.tenantId,
          this.staff.environmentId,
          stored.company_id,
          stored.account_id,
          claims.grant,
          this.realm.generation,
          claims.issuer,
          claims.aud,
          claims.kid,
          claims.exp,
          digest(session),
          tx.authentication_id,
          tx.expires_at,
        ],
      );
      if (!redeemed.rows[0]?.ok) return null;
      await c.query(
        'UPDATE platform.contact_credentials SET sign_count=$2 WHERE credential_id=$1',
        [reply.id, proof.authenticationInfo.newCounter],
      );
      return { session, grant: claims.grant } as const;
    });
    check(result);
    return result;
  }
}
