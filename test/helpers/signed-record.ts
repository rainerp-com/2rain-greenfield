/**
 * SIGNED-MOVE-1: request, sign and void a signature on a record of any type,
 * over the customer-link fixture. The database suite supplies the passkey
 * verifier's result, as contract-signatures.test.ts does; the statements are
 * the ones the staff and contact services run.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import type pg from 'pg';

import { scoped } from '../../apps/api/src/staff-identity.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { canonicalize } from '../../packages/canonical-model/src/canonicalize.js';
import {
  intentText,
  sha256Hex,
} from '../../packages/postgres-provider/src/signature-receipt.js';
import { company, type withCustomerLink } from './customer-link-fixture.js';

type Fixture = Parameters<Parameters<typeof withCustomerLink>[1]>[0];
const b64u = (bytes: Buffer) => bytes.toString('base64url');

export function signerOf(f: Fixture) {
  const { tenantId, environmentId } = f.staff;
  const staffDigest = digest(f.staffSession);
  const terms = async (
    c: pg.PoolClient,
    choice: {
      action: 'request-signature' | 'void-signature';
      definition: string;
      record: string;
      version?: string;
      outcome?: string;
      reason?: string;
      requestId: string;
    },
  ) =>
    (
      await c.query<{ terms: Record<string, unknown> | null }>(
        'SELECT platform.signature_staff_terms($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) AS terms',
        [
          tenantId,
          environmentId,
          staffDigest,
          company,
          choice.definition,
          choice.record,
          choice.version ?? null,
          choice.action,
          choice.outcome ?? null,
          f.realm.generation,
          choice.requestId,
          choice.reason ?? null,
        ],
      )
    ).rows[0]!.terms;

  /** Staff ask the record's contact to sign one published version. */
  const request = async (
    definition: string,
    record: string,
    version: string,
  ) => {
    const claims = await scoped(f.identityPool, f.staff, async (c) => {
      const requestId = randomUUID();
      const found = await terms(c, {
        action: 'request-signature',
        definition,
        record,
        version,
        requestId,
      });
      assert.ok(found, 'staff may request a signature');
      return (
        await c.query<{
          result: {
            grant: string;
            issuer: string;
            aud: string;
            exp: number;
            kid: string;
          } | null;
        }>(
          `SELECT platform.signature_staff_commit($1,$2,$3,$4,$5,NULL,$6,
             to_timestamp(floor(extract(epoch FROM platform.staff_observed_time()))+3600),$7) AS result`,
          [
            tenantId,
            environmentId,
            staffDigest,
            JSON.stringify(found),
            Buffer.from(canonicalize(found.consent)),
            f.identity.invitations.keyId,
            requestId,
          ],
        )
      ).rows[0]!.result;
    });
    assert.ok(claims, 'the signature is requested');
    const handle = await f.redeem(
      { url: '', claims } as never,
      await f.account(f.morgan),
    );
    assert.ok(handle, 'the contact opens the invitation');
    return { handle, grant: claims.grant };
  };

  /** The contact reads the document, types a name and signs; the outcome ID. */
  const sign = async (invite: { handle: string; grant: string }) => {
    const scope = [
      tenantId,
      environmentId,
      digest(invite.handle),
      f.realm.generation,
      invite.grant,
    ];
    const typed = 'Morgan Ellison';
    await f.read(invite.handle);
    const context = (
      await f.reader.query<{ context: Record<string, unknown> }>(
        'SELECT platform.contact_signature_context($1,$2,$3,$4,$5) AS context',
        scope,
      )
    ).rows[0]!.context;
    const intent = intentText({
      grantId: invite.grant,
      obligationId: String(context.obligationId),
      pointerRevision: Number(context.pointerRevision),
      position: Number(context.position),
      versionId: String(context.versionId),
      pdfSha256: String(context.pdfSha256),
      consentDigest: String(context.consentDigest),
      outcome: 'sign',
      captureDigest: sha256Hex(Buffer.from(typed, 'utf8')),
      nonce: b64u(randomBytes(32)),
    });
    const { challenge } = (
      await f.reader.query<{ challenge: Buffer }>(
        'SELECT platform.contact_signature_open($1,$2,$3,$4,$5,$6,$7,$8) AS challenge',
        [...scope, 'sign', typed, Buffer.from(intent, 'utf8')],
      )
    ).rows[0]!;
    const auth = await scoped(f.identityPool, f.staff, async (c) => {
      const browser = digest(randomBytes(16).toString('hex'));
      const { authentication_id: begun } = (
        await c.query<{ authentication_id: string }>(
          'SELECT * FROM platform.contact_sign_ceremony_begin($1,$2,$3,$4,$5)',
          [tenantId, environmentId, digest(invite.handle), browser, challenge],
        )
      ).rows[0]!;
      await c.query(
        'SELECT * FROM platform.contact_sign_ceremony_answer($1,$2,$3,$4,$5,$6,$7)',
        [
          tenantId,
          environmentId,
          begun,
          browser,
          randomBytes(37),
          Buffer.from(
            JSON.stringify({
              type: 'webauthn.get',
              challenge: b64u(challenge),
              origin: f.realm.origin,
            }),
          ),
          randomBytes(64),
        ],
      );
      await c.query(
        'SELECT platform.contact_ceremony_verified($1,$2,$3,1) AS ok',
        [tenantId, environmentId, begun],
      );
      return begun;
    });
    const { draft, at } = (
      await f.reader.query<{ draft: Record<string, unknown>; at: string }>(
        `SELECT platform.contact_signature_draft($1,$2,$3,$4,$5,$6,$7,$8) AS draft,
          platform.signature_proposed_time() AS at`,
        [...scope, challenge, auth, typed],
      )
    ).rows[0]!;
    const receipt = Buffer.from(
      canonicalize({ ...draft, receiptId: randomUUID(), occurredAt: at }),
      'utf8',
    );
    const signed = (
      await f.reader.query<{ outcome: string }>(
        'SELECT * FROM platform.contact_sign($1,$2,$3,$4,$5,$6,$7,$8,$9)',
        [...scope, randomUUID(), challenge, receipt, auth],
      )
    ).rows[0];
    assert.ok(signed, 'the contact signed');
    return signed.outcome;
  };

  /** Staff void a signature; `beforeCommit` runs with the void uncommitted. */
  const voidSignature = (
    definition: string,
    record: string,
    outcome: string,
    beforeCommit: () => Promise<void> = () => Promise.resolve(),
  ) =>
    scoped(f.identityPool, f.staff, async (c) => {
      const requestId = randomUUID();
      const found = await terms(c, {
        action: 'void-signature',
        definition,
        record,
        outcome,
        reason: 'Signed by mistake',
        requestId,
      });
      assert.ok(found, 'staff may void the signature');
      const { at } = (
        await c.query<{ at: string }>(
          'SELECT platform.signature_proposed_time() AS at',
        )
      ).rows[0]!;
      const { result } = (
        await c.query<{ result: { voided: boolean } | null }>(
          'SELECT platform.signature_staff_commit($1,$2,$3,$4,NULL,$5,NULL,NULL,$6) AS result',
          [
            tenantId,
            environmentId,
            staffDigest,
            JSON.stringify(found),
            Buffer.from(
              canonicalize({
                ...(found.receipt as Record<string, unknown>),
                receiptId: randomUUID(),
                occurredAt: at,
              }),
            ),
            requestId,
          ],
        )
      ).rows[0]!;
      assert.equal(result?.voided, true);
      await beforeCommit();
    });
  return { request, sign, voidSignature };
}
