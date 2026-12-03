import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  ContactInvitations,
  validateContactRealm,
} from '../../apps/api/src/contact-identity.js';
import { secret } from '../../apps/api/src/staff-protocol.js';

test('the contact origin and passkey RP are distinct from both staff entry points', () => {
  const staff = {
    tenantId: randomUUID(),
    environmentId: randomUUID(),
    erpOrigin: 'https://erp.shop.test',
    identityOrigin: 'https://login.staff.test',
    rpId: 'staff.test',
  };
  const contact = {
    origin: 'https://contacts.customers.test',
    rpId: 'customers.test',
    generation: randomUUID(),
  };
  assert.doesNotThrow(() => validateContactRealm(staff, contact));
  for (const invalid of [
    { ...contact, origin: staff.identityOrigin, rpId: staff.rpId },
    { ...contact, origin: 'https://contact.staff.test', rpId: staff.rpId },
    { ...contact, origin: staff.erpOrigin, rpId: 'shop.test' },
    { ...contact, origin: 'http://contacts.customers.test' },
    { ...contact, generation: secret() },
  ])
    assert.throws(() => validateContactRealm(staff, invalid));
});

test('only the permitted identity key and exact audience verify a View invitation', () => {
  const signer = new ContactInvitations(
    generateKeyPairSync('ed25519').privateKey,
  );
  const claims = {
    grant: randomUUID(),
    issuer: randomUUID(),
    aud: 'https://contact.customer.test',
    exp: 1_900_000_000,
    kid: signer.keyId,
  };
  const envelope = signer.issue(claims);
  assert.deepEqual(signer.read(envelope, claims.aud), claims);
  assert.throws(() => signer.read(envelope, 'https://identity.staff.test'));
  assert.throws(() => signer.read(secret(), claims.aud));
  assert.throws(() =>
    new ContactInvitations(generateKeyPairSync('ed25519').privateKey).read(
      envelope,
      claims.aud,
    ),
  );
  const [version, , signature] = envelope.split('.');
  for (const edit of [
    { grant: randomUUID() },
    { issuer: randomUUID() },
    { exp: claims.exp + 1 },
    { kid: 'different' },
  ]) {
    const payload = Buffer.from(
      JSON.stringify({ ...claims, ...edit }),
    ).toString('base64url');
    assert.throws(
      () => signer.read([version, payload, signature].join('.'), claims.aud),
      'edited invitation terms verified',
    );
  }
});
