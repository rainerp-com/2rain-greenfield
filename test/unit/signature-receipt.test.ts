import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createPrivateKey, randomBytes, type KeyObject } from 'node:crypto';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { mock } from 'node:test';

import { canonicalize } from '../../packages/canonical-model/src/canonicalize.js';
import {
  breakGlass,
  initRoot,
  loadAndReplay,
  readHistory,
  revoke,
  rotate,
  start,
  type KeyRegistration,
  type SealerDb,
  type SealerOptions,
  type SealWorkRow,
  type Alarm,
} from '../../apps/api/src/receipt-sealer.js';
import {
  buildReceipt,
  captureDigest,
  challengeDigest,
  consentDigest,
  intentText,
  kidOf,
  rotationInput,
  rotationStatement,
  sealInput,
  sealReceipt,
  sealVerdicts,
  sha256Hex,
  spkiOf,
  trustedKeys,
  verifyReceiptBundle,
  VALID_UNCHECKED_REVOCATION,
  type KeyEntry,
  type Seal,
  type SignatureReceipt,
} from '../../packages/postgres-provider/src/signature-receipt.js';
import {
  readReceiptBundle,
  verifyInstructions,
  writeReceiptBundle,
} from '../../packages/postgres-provider/src/stored-zip.js';

// Fixed Ed25519 keys from fixed seeds, so vectors are stable.
const keyFromSeed = (byte: number): KeyObject =>
  createPrivateKey({
    key: Buffer.concat([
      Buffer.from('302e020100300506032b657004220420', 'hex'),
      Buffer.alloc(32, byte),
    ]),
    format: 'der',
    type: 'pkcs8',
  });
const k1 = keyFromSeed(1);
const k2 = keyFromSeed(2);
const k3 = keyFromSeed(3);
const forged = keyFromSeed(9);
const thief = keyFromSeed(8);
const stranger = keyFromSeed(5);
const spki = (k: KeyObject) => spkiOf(k).toString('base64url');
const kid = (k: KeyObject) => kidOf(spkiOf(k));

function rootEntry(key: KeyObject, activatedAt: string): KeyEntry {
  return {
    kid: kid(key),
    spki: spki(key),
    activatedAt,
    retiredAt: null,
    revokedAt: null,
    predecessorKid: null,
    rotationStatement: null,
  };
}
function successor(
  key: KeyObject,
  signer: KeyObject,
  activatedAt: string,
): KeyEntry {
  const fields = {
    activatedAt,
    kid: kid(key),
    predecessorKid: kid(signer),
    spki: spki(key),
  };
  return {
    ...rootEntry(key, activatedAt),
    predecessorKid: kid(signer),
    rotationStatement: rotationStatement(signer, fields),
  };
}

const T0 = '2026-01-01T00:00:00.000000Z';
const T2 = '2026-06-01T00:00:00.000000Z';
const OCCURRED = '2026-12-06T10:00:00.000000Z';
const SEALED = '2026-12-06T10:00:01.000000Z';
const pdf = Buffer.from('%PDF-1.7\n% fixture document\n');

function receiptValue(
  overrides: Partial<SignatureReceipt> = {},
): SignatureReceipt {
  const consent = {
    consentId: 'consent.sign-electronically',
    revision: 1,
    locale: 'en',
    title: 'Sign electronically',
    text: 'I agree to sign this document electronically.',
  };
  const name = 'Morgan Example';
  const intent = intentText({
    captureDigest: captureDigest(name),
    consentDigest: consentDigest(consent),
    grantId: '00000000-0000-4000-8000-000000000003',
    nonce: Buffer.alloc(32, 7).toString('base64url'),
    obligationId: '00000000-0000-4000-8000-000000000004',
    outcome: 'sign',
    pdfSha256: sha256Hex(pdf),
    pointerRevision: 2,
    position: 1,
    versionId: '00000000-0000-4000-8000-000000000005',
  });
  const clientData = Buffer.from(
    JSON.stringify({
      type: 'webauthn.get',
      challenge: challengeDigest(intent).toString('base64url'),
      origin: 'https://contact.example.test',
    }),
  ).toString('base64url');
  return {
    schema: 'northstar.signature-receipt/v1',
    receiptId: '00000000-0000-4000-8000-000000000001',
    kind: 'signed',
    occurredAt: OCCURRED,
    company: { id: 'company-1', legalName: 'Example Company Ltd' },
    record: {
      entityId: 'agreement',
      recordId: '00000000-0000-4000-8000-000000000002',
      displayId: 'AG-0001',
      label: 'Agreement AG-0001',
    },
    slot: {
      fieldId: 'customerSignature',
      label: 'Customer signature',
      position: 1,
      pointerRevision: 2,
    },
    document: {
      versionId: '00000000-0000-4000-8000-000000000005',
      sha256: sha256Hex(pdf),
      byteLength: pdf.length,
      fileName: 'agreement.pdf',
      templateId: 'agreement-template',
      templateRevisionId: 'rev-1',
      releaseRoot: 'a'.repeat(64),
      servedAt: '2026-12-06T09:59:00.000000Z',
    },
    consent: { ...consent, sha256: consentDigest(consent) },
    signer: {
      kind: 'contact',
      principalId: '00000000-0000-4000-8000-000000000006',
      displayName: name,
      roleId: 'customer',
      roleLabel: 'Customer',
      capacityLabel: null,
      onBehalfOf: null,
    },
    capture: { kind: 'typedName', value: name, sha256: captureDigest(name) },
    authentication: {
      method: 'webauthn-passkey',
      userVerified: true,
      credentialId: Buffer.alloc(16, 1).toString('base64url'),
      credentialPublicKey: Buffer.alloc(77, 2).toString('base64url'),
      intent,
      authenticatorData: Buffer.alloc(37, 3).toString('base64url'),
      clientDataJSON: clientData,
      signature: Buffer.alloc(70, 4).toString('base64url'),
    },
    issuedVia: {
      grantId: '00000000-0000-4000-8000-000000000003',
      definitionId: 'sign-link',
    },
    reason: null,
    voids: null,
    ...overrides,
  };
}
const receipt = buildReceipt(receiptValue());

// k1 (root) -> k2, k1 retired when k2 activated.
const chain = (): KeyEntry[] => [
  { ...rootEntry(k1, T0), retiredAt: T2 },
  successor(k2, k1, T2),
];

test('signature receipt verifier', async (t) => {
  const good = sealReceipt(k2, kid(k2), receipt, SEALED);
  const bundle = { receipt, pdf, seals: [good], keys: chain() };

  await t.test('a sealed receipt is valid under both anchors', () => {
    assert.deepEqual(
      verifyReceiptBundle(bundle, { keySet: chain(), rootKids: [kid(k1)] }),
      { ok: true, text: 'valid' },
    );
    // Note 10a: a key set with no pinned root says so.
    assert.deepEqual(verifyReceiptBundle(bundle, { keySet: chain() }), {
      ok: true,
      text: 'valid against the supplied key set (root not pinned)',
    });
    assert.deepEqual(verifyReceiptBundle(bundle, { rootKids: [kid(k1)] }), {
      ok: true,
      text: VALID_UNCHECKED_REVOCATION,
    });
  });

  await t.test(
    'anchor (b) alone prints that revocation was not checked',
    () => {
      const verdict = verifyReceiptBundle(bundle, { rootKids: [kid(k1)] });
      assert.equal(
        verdict.text,
        'valid — revocation not checked (no current key set supplied)',
      );
    },
  );

  await t.test('R1 an earlier occurredAt fails the seal', () => {
    const edited = buildReceipt(
      receiptValue({ occurredAt: '2026-12-05T10:00:00.000000Z' }),
    );
    assert.equal(
      verifyReceiptBundle({ ...bundle, receipt: edited }, { keySet: chain() })
        .ok,
      false,
      'an edited occurredAt verified',
    );
  });

  await t.test(
    'R7 a forged predecessor of the pinned root proves nothing',
    () => {
      const keys = [
        rootEntry(forged, T0),
        successor(k2, forged, T2),
        successor(k3, k2, '2026-09-01T00:00:00.000000Z'),
      ];
      const seal = sealReceipt(forged, kid(forged), receipt, SEALED);
      assert.equal(
        verifyReceiptBundle(
          { receipt, pdf, seals: [seal], keys },
          { rootKids: [kid(k3)] },
        ).ok,
        false,
        'a forged predecessor verified',
      );
    },
  );

  await t.test('R11 one changed PDF byte is invalid', () => {
    const changed = Buffer.from(pdf);
    changed.writeUInt8(
      changed.readUInt8(changed.length - 2) ^ 1,
      changed.length - 2,
    );
    assert.equal(
      verifyReceiptBundle({ ...bundle, pdf: changed }, { keySet: chain() }).ok,
      false,
      'a changed PDF verified',
    );
  });

  await t.test(
    'R12 a seal by a revoked kid is invalid with the key set',
    () => {
      const keySet = chain();
      keySet[1] = { ...keySet[1]!, revokedAt: '2026-12-07T00:00:00.000000Z' };
      assert.equal(
        verifyReceiptBundle(bundle, { keySet }).ok,
        false,
        'a revoked kid verified',
      );
      const [verdict] = sealVerdicts(
        receipt,
        [{ sealId: 's1', ...good }],
        trustedKeys(keySet, [kid(k1)]),
      );
      assert.equal(verdict?.status, 'revoked');
    },
  );

  await t.test("the bundle's own keys.json is not an anchor", () => {
    const seal = sealReceipt(stranger, kid(stranger), receipt, SEALED);
    const keys = [...chain(), rootEntry(stranger, T0)];
    const own = { receipt, pdf, seals: [seal], keys };
    assert.equal(verifyReceiptBundle(own, { rootKids: [kid(k1)] }).ok, false);
    assert.equal(verifyReceiptBundle(own, { keySet: chain() }).ok, false);
  });

  await t.test(
    "a chain through revoked k2 (a thief's k3') is untrusted with the key set",
    () => {
      const t3 = '2026-12-02T00:00:00.000000Z';
      const keySet = [
        { ...rootEntry(k1, T0), retiredAt: T2 },
        {
          ...successor(k2, k1, T2),
          retiredAt: t3,
          revokedAt: '2026-12-01T00:00:00.000000Z',
        },
        successor(thief, k2, t3),
      ];
      const seal = sealReceipt(thief, kid(thief), receipt, SEALED);
      const verdict = verifyReceiptBundle(
        { receipt, pdf, seals: [seal], keys: keySet },
        { keySet },
      );
      assert.equal(
        verdict.text,
        'invalid: the chain to the sealing kid passes through a revoked kid',
      );
      const trusted = trustedKeys(keySet, [kid(k1)]);
      assert.deepEqual(
        trusted.keys.map((k) => k.kid),
        [kid(k1), kid(k2)],
      );
      assert.deepEqual(trusted.ignored, [
        { kid: kid(thief), reason: 'chain passes through a revoked kid' },
      ]);
    },
  );

  await t.test('a second successor of one kid is ignored', () => {
    const rows = [
      ...chain(),
      successor(keyFromSeed(6), k1, '2026-07-01T00:00:00.000000Z'),
    ];
    const trusted = trustedKeys(rows, [kid(k1)]);
    assert.deepEqual(
      trusted.keys.map((k) => k.kid),
      [kid(k1), kid(k2)],
    );
    assert.deepEqual(
      trusted.ignored.map((i) => i.kid),
      [kid(keyFromSeed(6))],
    );
  });

  await t.test('a key row that does not chain from the root is ignored', () => {
    const selfSigned = successor(keyFromSeed(7), keyFromSeed(7), T2);
    const rows = [
      ...chain(),
      { ...selfSigned, predecessorKid: kid(k2) },
      rootEntry(stranger, T0),
    ];
    const trusted = trustedKeys(rows, [kid(k1)]);
    assert.deepEqual(
      trusted.ignored.map((i) => i.kid),
      [kid(keyFromSeed(7)), kid(stranger)],
    );
  });

  await t.test('a re-seal a year later verifies (no upper bound)', () => {
    const later = sealReceipt(
      k2,
      kid(k2),
      receipt,
      '2027-12-06T10:00:00.000000Z',
    );
    assert.equal(
      verifyReceiptBundle(
        { ...bundle, seals: [later] },
        { keySet: chain(), rootKids: [kid(k1)] },
      ).text,
      'valid',
    );
  });

  await t.test('a junk 64-byte seal is failed for the API', () => {
    const verdicts = sealVerdicts(
      receipt,
      [
        { sealId: 'good', ...good },
        {
          sealId: 'junk',
          kid: kid(k2),
          sealedAt: SEALED,
          sig: randomBytes(64).toString('base64url'),
        },
      ],
      trustedKeys(chain(), [kid(k1)]),
    );
    assert.equal(verdicts[0]?.status, 'ok');
    assert.equal(verdicts[1]?.status, 'failed', 'a junk seal verified');
  });

  await t.test('D3 a wrong root setting does not flag a good seal', () => {
    const wrongRoot = sealVerdicts(
      receipt,
      [{ sealId: 'good', ...good }],
      trustedKeys(chain(), [kid(stranger)]),
    );
    assert.equal(
      wrongRoot[0]?.status,
      'unverifiable',
      'a good seal was flagged under a wrong root',
    );
    // An unreadable receipt or an untrusted kid is not the seal's fault either.
    const unreadable = sealVerdicts(
      Buffer.from('not a receipt'),
      [{ sealId: 'good', ...good }],
      trustedKeys(chain(), [kid(k1)]),
    );
    assert.equal(unreadable[0]?.status, 'unverifiable');
    // The same junk seal under the right root is flagged.
    const junk = sealVerdicts(
      receipt,
      [
        {
          sealId: 'junk',
          kid: kid(k2),
          sealedAt: SEALED,
          sig: randomBytes(64).toString('base64url'),
        },
      ],
      trustedKeys(chain(), [kid(k1)]),
    );
    assert.equal(junk[0]?.status, 'failed', 'a junk seal verified');
  });

  await t.test('consent, capture and intent binding are recomputed', () => {
    const value = receiptValue();
    const consentEdited = buildReceipt({
      ...value,
      consent: { ...value.consent, text: 'Other text.' },
    });
    assert.match(
      verifyReceiptBundle(
        { ...bundle, receipt: consentEdited },
        { keySet: chain() },
      ).text,
      /consent\.sha256/u,
    );
    const slotEdited = buildReceipt({
      ...value,
      slot: { ...value.slot, position: 2 },
    });
    assert.match(
      verifyReceiptBundle(
        { ...bundle, receipt: slotEdited },
        { keySet: chain() },
      ).text,
      /intent's position/u,
    );
    assert.throws(() => captureDigest('Zoé'), /NFC/u);
  });
});

// Ed25519 is deterministic: these pin the framing, the canonical bytes and
// the key ids for the fixed seeds.
const GOLDEN = {
  k1: 'fd110d301d2f077de1414b8f99f441b1403fab207b2052fbd2c065e4ee8e7dc2',
  k2: '47dea58ea00fae9417ee19d76755bfef690899021132effb04fe1f9e4f0c8059',
  sealOfEmptyObject:
    'n0yyAXzYp2owqc3Hl2gIjFCv52dVJz0oSO-M5_RX1sFZklZXnfmhz7Nv7W0FoSmYHSJ8T-iPWCWU_ZDTJkrFAQ',
  rotationK1toK2:
    'OWPYHAFqXuAiw8kd5LqbhCcZGY-_3LV-wll2ymgckg1KPPmGmaym0sNZGmnI1HqB-Vj8iRu7q6Z0lDkJcJhBCw',
};

test('signature receipt golden vectors', () => {
  const receiptSha256 = sha256Hex(receipt);
  assert.equal(
    sealInput(kid(k2), 'b'.repeat(64), SEALED).toString('utf8'),
    `northstar.signature-seal/v1\n{"kid":"${kid(k2)}","receiptSha256":"${'b'.repeat(64)}","sealedAt":"${SEALED}"}`,
  );
  assert.equal(kid(k1), GOLDEN.k1);
  assert.equal(kid(k2), GOLDEN.k2);
  assert.equal(
    sealReceipt(k2, kid(k2), Buffer.from('{}'), SEALED).sig,
    GOLDEN.sealOfEmptyObject,
  );
  const fields = {
    activatedAt: T2,
    kid: kid(k2),
    predecessorKid: kid(k1),
    spki: spki(k2),
  };
  assert.equal(
    rotationInput(fields).toString('utf8'),
    `northstar.receipt-key-rotation/v1\n{"activatedAt":"${T2}","kid":"${kid(k2)}","predecessorKid":"${kid(k1)}","spki":"${spki(k2)}"}`,
  );
  assert.equal(rotationStatement(k1, fields), GOLDEN.rotationK1toK2);
  assert.equal(receiptSha256.length, 64);
});

test('receipt bundle zip', async (t) => {
  const seals: Seal[] = [sealReceipt(k2, kid(k2), receipt, SEALED)];
  const zip = writeReceiptBundle({
    pdf,
    receipt,
    seals,
    keys: chain(),
    verifyText: verifyInstructions([kid(k1)]),
  });

  await t.test('round-trips byte for byte and deterministically', () => {
    const read = readReceiptBundle(zip);
    assert.ok(read.receipt.equals(receipt));
    assert.ok(read.pdf.equals(pdf));
    assert.deepEqual(read.seals, seals);
    assert.deepEqual(read.keys, chain());
    assert.match(read.verifyText, /--root <kid>/u);
    assert.ok(
      writeReceiptBundle({
        pdf,
        receipt,
        seals,
        keys: chain(),
        verifyText: verifyInstructions([kid(k1)]),
      }).equals(zip),
    );
  });

  await t.test('the command-line verifier prints the verdict', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'receipt-bundle-'));
    await writeFile(join(dir, 'bundle.zip'), zip);
    await writeFile(
      join(dir, 'keys.json'),
      canonicalize({ schema: 'northstar.receipt-keys/v1', keys: chain() }),
    );
    const run = (...args: string[]) => {
      try {
        return {
          code: 0,
          out: execFileSync(
            process.execPath,
            ['scripts/verify-signature-receipt.mjs', ...args],
            { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
          ),
        };
      } catch (error) {
        const e = error as { status: number; stdout: string };
        return { code: e.status, out: e.stdout };
      }
    };
    const bundlePath = join(dir, 'bundle.zip');
    assert.deepEqual(run(bundlePath, '--root', kid(k1)), {
      code: 0,
      out: VALID_UNCHECKED_REVOCATION + '\nkind: signed\n',
    });
    assert.deepEqual(
      run(bundlePath, '--root', kid(k1), '--keys', join(dir, 'keys.json')),
      { code: 0, out: 'valid\nkind: signed\n' },
    );
    assert.equal(run(bundlePath, '--root', kid(stranger)).code, 1);
    assert.equal(run(bundlePath).code, 2);
    // Note 10a: --keys without --root never prints plain "valid".
    assert.deepEqual(run(bundlePath, '--keys', join(dir, 'keys.json')), {
      code: 0,
      out: 'valid against the supplied key set (root not pinned)\nkind: signed\n',
    });
    // Note 10c: once voided, the bundle carries the void receipt and says so.
    const voidReceipt = buildReceipt(
      receiptValue({
        receiptId: '00000000-0000-4000-8000-000000000009',
        kind: 'voided',
        occurredAt: '2026-12-06T11:00:00.000000Z',
        signer: {
          kind: 'staff',
          principalId: '00000000-0000-4000-8000-000000000007',
          displayName: 'Office Manager',
          roleId: null,
          roleLabel: null,
          capacityLabel: null,
          onBehalfOf: null,
        },
        capture: null,
        authentication: null,
        issuedVia: null,
        reason: 'Signed the wrong rate',
        voids: {
          receiptId: '00000000-0000-4000-8000-000000000001',
          receiptSha256: sha256Hex(receipt),
        },
      }),
    );
    const voidedPath = join(dir, 'voided.zip');
    await writeFile(
      voidedPath,
      writeReceiptBundle({
        pdf,
        receipt,
        seals,
        keys: chain(),
        verifyText: '',
        voided: {
          receipt: voidReceipt,
          seals: [
            sealReceipt(
              k2,
              kid(k2),
              voidReceipt,
              '2026-12-06T11:00:01.000000Z',
            ),
          ],
        },
      }),
    );
    assert.deepEqual(run(voidedPath, '--root', kid(k1)), {
      code: 0,
      out:
        VALID_UNCHECKED_REVOCATION +
        '\nkind: signed\nvoided on 2026-12-06T11:00:00.000000Z by Office Manager: Signed the wrong rate — void receipt ' +
        VALID_UNCHECKED_REVOCATION +
        '\n',
    });
  });
});

// A stand-in for the five SQL functions, with their refusal rules.
interface KeyRow {
  kid: string;
  spki: string;
  activatedAt: string;
  predecessorKid: string | null;
  statement: string | null;
  retiredAt: string | null;
  revokedAt: string | null;
}
interface SealRow {
  sealId: string;
  outcomeId: string;
  kid: string;
  sealedAt: string;
  sig: Buffer;
  flagged: boolean;
  superseded: boolean;
  supersedes: string | null;
}
const ms = (time: string) => Date.parse(time.slice(0, 23) + 'Z');
class FakeDb implements SealerDb {
  now = '2026-12-06T10:00:05.000000Z';
  keys = new Map<string, KeyRow>();
  seals: SealRow[] = [];
  outcomes: {
    id: string;
    receipt: Buffer;
    sha: string;
    occurredAt: string;
    doc: string;
    recomputed: string;
  }[] = [];
  active() {
    const live = [...this.keys.values()].filter(
      (k) => k.retiredAt === null && k.revokedAt === null,
    );
    return live.length === 1 ? live[0]!.kid : null;
  }
  addOutcome(bytes: Buffer, id = `o${this.outcomes.length + 1}`) {
    this.outcomes.push({
      id,
      receipt: bytes,
      sha: sha256Hex(bytes),
      occurredAt: OCCURRED,
      doc: sha256Hex(pdf),
      recomputed: sha256Hex(pdf),
    });
    return id;
  }
  sealWork(maxRows: number, revokedKid: string | null) {
    const base = { db_now: this.now, active_kid: this.active() };
    if (maxRows === 0)
      return Promise.resolve<SealWorkRow[]>([
        {
          ...base,
          outcome_id: null,
          receipt: null,
          receipt_sha256: null,
          occurred_at: null,
          document_sha256: null,
          document_sha256_recomputed: null,
          seals: null,
        },
      ]);
    const rows: SealWorkRow[] = [];
    for (const o of this.outcomes) {
      const live = this.seals.filter(
        (s) => s.outcomeId === o.id && !s.superseded,
      );
      const due =
        revokedKid === null
          ? live.length === 0 || live.some((s) => s.flagged)
          : live.some((s) => s.kid === revokedKid);
      if (due && rows.length < maxRows)
        rows.push({
          ...base,
          outcome_id: o.id,
          receipt: o.receipt,
          receipt_sha256: o.sha,
          occurred_at: o.occurredAt,
          document_sha256: o.doc,
          document_sha256_recomputed: o.recomputed,
          seals: live.map((s) => ({
            sealId: s.sealId,
            kid: s.kid,
            sealedAt: s.sealedAt,
            flagged: s.flagged,
          })),
        });
    }
    return Promise.resolve(rows);
  }
  seal(
    outcomeId: string,
    kidValue: string,
    sealedAt: string,
    signature: Buffer,
    supersedes: string | null,
  ) {
    const o = this.outcomes.find((x) => x.id === outcomeId)!;
    if (kidValue !== this.active()) throw new Error('kid is not active');
    if (sealedAt < o.occurredAt) throw new Error('sealed before occurred');
    if (Math.abs(ms(sealedAt) - ms(this.now)) > 5000)
      throw new Error('sealed_at is more than 5 s from the database clock');
    if (supersedes !== null) {
      const old = this.seals.find((s) => s.sealId === supersedes);
      if (
        !old ||
        old.superseded ||
        !(old.flagged || this.keys.get(old.kid)?.revokedAt)
      )
        throw new Error('supersedes refused');
      old.superseded = true;
    }
    if (
      this.seals.some(
        (s) => s.outcomeId === outcomeId && s.kid === kidValue && !s.superseded,
      )
    )
      throw new Error('one live seal per kid');
    const sealId = `seal-${this.seals.length + 1}`;
    this.seals.push({
      sealId,
      outcomeId,
      kid: kidValue,
      sealedAt,
      sig: signature,
      flagged: false,
      superseded: false,
      supersedes,
    });
    return Promise.resolve(sealId);
  }
  keyRegister(r: KeyRegistration) {
    const row: KeyRow = {
      kid: r.kid,
      spki: r.spki.toString('base64url'),
      activatedAt: r.activatedAt,
      predecessorKid: r.predecessorKid,
      statement: r.rotationStatement?.toString('base64url') ?? null,
      retiredAt: null,
      revokedAt: null,
    };
    const existing = this.keys.get(r.kid);
    if (existing) {
      const same =
        existing.spki === row.spki &&
        existing.activatedAt === row.activatedAt &&
        existing.predecessorKid === row.predecessorKid &&
        existing.statement === row.statement;
      if (!same) throw new Error('a different key row exists');
      return Promise.resolve(false);
    }
    if (
      r.predecessorKid !== null &&
      [...this.keys.values()].some((k) => k.predecessorKid === r.predecessorKid)
    )
      throw new Error('UNIQUE(predecessor_kid)');
    if (r.retirePredecessorAt !== null)
      this.setOnce(r.predecessorKid!, 'retiredAt', r.retirePredecessorAt);
    this.keys.set(r.kid, row);
    if (
      [...this.keys.values()].filter(
        (k) => k.retiredAt === null && k.revokedAt === null,
      ).length > 1
    )
      throw new Error('one active key');
    return Promise.resolve(true);
  }
  private setOnce(k: string, field: 'retiredAt' | 'revokedAt', at: string) {
    const row = this.keys.get(k);
    if (!row) throw new Error('unknown kid');
    if (row[field] === at) return false;
    if (row[field] !== null) throw new Error(`${field} differs`);
    row[field] = at;
    return true;
  }
  keyRetire(k: string, retiredAt: string) {
    return Promise.resolve(this.setOnce(k, 'retiredAt', retiredAt));
  }
  keyRevoke(k: string, revokedAt: string) {
    return Promise.resolve(this.setOnce(k, 'revokedAt', revokedAt));
  }
}

async function sealer(db = new FakeDb()) {
  const alarms: Alarm[] = [];
  const opts: SealerOptions = {
    db,
    dir: await mkdtemp(join(tmpdir(), 'receipt-sealer-')),
    operator: 'operator-1',
    alarm: (a) => alarms.push(a),
  };
  return { db, opts, alarms };
}

test('receipt sealer', async (t) => {
  await t.test('refuses non-canonical receipt bytes', async () => {
    const { db, opts, alarms } = await sealer();
    await initRoot(opts);
    db.addOutcome(Buffer.from(JSON.stringify(receiptValue(), null, 1)));
    await start(opts, { once: true });
    assert.equal(db.seals.length, 0);
    assert.deepEqual(
      alarms.map((a) => a.alarm),
      ['receipt-not-canonical'],
    );
  });

  await t.test('refuses a receipt or PDF digest mismatch', async () => {
    const { db, opts, alarms } = await sealer();
    await initRoot(opts);
    db.addOutcome(receipt);
    db.outcomes[0]!.sha = 'c'.repeat(64);
    db.addOutcome(receipt);
    db.outcomes[1]!.recomputed = 'd'.repeat(64);
    await start(opts, { once: true });
    assert.equal(db.seals.length, 0);
    assert.deepEqual(
      alarms.map((a) => a.alarm),
      ['receipt-digest-mismatch', 'document-digest-mismatch'],
    );
  });

  await t.test(
    'note 11c bad rows at the head do not starve the queue',
    async () => {
      const { db, opts, alarms } = await sealer();
      await initRoot(opts);
      for (let n = 0; n < 3; n++)
        db.addOutcome(Buffer.from(JSON.stringify(receiptValue(), null, 1)));
      const good = db.addOutcome(receipt);
      const stop = new AbortController();
      const seal = db.seal.bind(db);
      db.seal = (...args: Parameters<FakeDb['seal']>) => {
        stop.abort();
        return seal(...args);
      };
      const guard = setTimeout(() => stop.abort(), 2000);
      try {
        await start({ ...opts, batch: 2 }, { signal: stop.signal, pollMs: 1 });
      } finally {
        clearTimeout(guard);
      }
      assert.deepEqual(
        db.seals.map((x) => x.outcomeId),
        [good],
        'bad rows starved the sealer queue',
      );
      // Each bad row is alarmed once, not on every poll.
      assert.equal(
        alarms.filter((a) => a.alarm === 'receipt-not-canonical').length,
        3,
      );
    },
  );

  await t.test('only a lost database connection is waited out', async () => {
    const { db, opts, alarms } = await sealer();
    await initRoot(opts);
    db.addOutcome(receipt);
    const work = db.sealWork.bind(db);
    let failure: Error | undefined = Object.assign(new Error('terminating'), {
      code: '57P01',
    });
    const stop = new AbortController();
    db.sealWork = (...args: Parameters<FakeDb['sealWork']>) => {
      const error = failure;
      if (args[0] === 0 || !error) return work(...args);
      failure = undefined;
      return Promise.reject(error);
    };
    const seal = db.seal.bind(db);
    db.seal = (...args: Parameters<FakeDb['seal']>) => {
      stop.abort();
      return seal(...args);
    };
    await start(opts, { signal: stop.signal, pollMs: 1 });
    assert.deepEqual(
      alarms.map((a) => a.alarm),
      ['database-connection-lost'],
    );
    assert.equal(db.seals.length, 1);
    failure = Object.assign(new Error('permission denied'), {
      code: '42501',
    });
    await assert.rejects(start(opts, { pollMs: 1 }), /permission denied/u);
    failure = Object.assign(new Error('terminating'), { code: '57P01' });
    await assert.rejects(start(opts, { once: true }), /terminating/u);
  });

  await t.test(
    'proposes sealedAt from db_now with a host clock 6 s off',
    async () => {
      const { db, opts, alarms } = await sealer();
      const root = await initRoot(opts);
      db.addOutcome(receipt);
      mock.timers.enable({ apis: ['Date'], now: ms(db.now) + 6000 });
      try {
        await start(opts, { once: true });
      } finally {
        mock.timers.reset();
      }
      assert.deepEqual(alarms, []);
      assert.equal(db.seals.length, 1);
      assert.equal(db.seals[0]!.sealedAt, db.now);
      const keys = [...db.keys.values()].map((k) => ({
        kid: k.kid,
        spki: k.spki,
        activatedAt: k.activatedAt,
        retiredAt: k.retiredAt,
        revokedAt: k.revokedAt,
        predecessorKid: k.predecessorKid,
        rotationStatement: k.statement,
      }));
      const seal: Seal = {
        kid: root,
        alg: 'Ed25519',
        sealedAt: db.seals[0]!.sealedAt,
        sig: db.seals[0]!.sig.toString('base64url'),
      };
      assert.equal(
        verifyReceiptBundle(
          { receipt, pdf, seals: [seal], keys },
          { keySet: keys, rootKids: [root] },
        ).text,
        'valid',
      );
    },
  );

  await t.test('supersedes a flagged seal even if it verifies', async () => {
    const { db, opts } = await sealer();
    const root = await initRoot(opts);
    const id = db.addOutcome(receipt);
    await start(opts, { once: true });
    db.seals[0]!.flagged = true;
    await start(opts, { once: true });
    const live = db.seals.filter((s) => s.outcomeId === id && !s.superseded);
    assert.equal(live.length, 1);
    assert.equal(live[0]!.kid, root);
    assert.equal(live[0]!.supersedes, db.seals[0]!.sealId);
  });

  await t.test('rotate refuses a revoked predecessor', async () => {
    const { opts } = await sealer();
    const root = await initRoot(opts);
    await revoke(opts, root, 'key exposed');
    await assert.rejects(rotate(opts), /revoked/u);
  });

  await t.test(
    'replays the history after a restore: a revoked key stays revoked',
    async () => {
      const { db, opts } = await sealer();
      const first = await initRoot(opts);
      db.now = '2026-12-06T10:01:00.000000Z';
      const second = await rotate(opts);
      db.now = '2026-12-06T10:02:00.000000Z';
      await revoke(opts, second, 'key stolen');
      db.now = '2026-12-06T10:03:00.000000Z';
      const third = await breakGlass(opts, 'replace stolen key');
      // Restore to a backup that only knew the first root.
      const restored = new FakeDb();
      restored.now = '2026-12-06T10:04:00.000000Z';
      restored.keys.set(first, { ...db.keys.get(first)!, retiredAt: null });
      await loadAndReplay({ ...opts, db: restored });
      assert.equal(
        restored.keys.get(second)?.revokedAt,
        '2026-12-06T10:02:00.000000Z',
      );
      assert.equal(restored.active(), third);
      assert.equal(
        restored.keys.get(first)?.retiredAt,
        db.keys.get(first)?.retiredAt,
      );
      // The rotation statement in the file chains k1 -> k2.
      const rows = [...restored.keys.values()].map((k) => ({
        kid: k.kid,
        spki: k.spki,
        activatedAt: k.activatedAt,
        retiredAt: k.retiredAt,
        revokedAt: k.revokedAt,
        predecessorKid: k.predecessorKid,
        rotationStatement: k.statement,
      }));
      assert.deepEqual(
        trustedKeys(rows, [first, third])
          .keys.map((k) => k.kid)
          .sort(),
        [first, second, third].sort(),
      );
    },
  );

  await t.test('refuses to start on a broken history chain', async () => {
    const { db, opts } = await sealer();
    await initRoot(opts);
    db.now = '2026-12-06T10:01:00.000000Z';
    await rotate(opts);
    const path = join(opts.dir, 'history.jsonl');
    const lines = (await readFile(path, 'utf8')).split('\n');
    lines[0] = lines[0]!.replace('initial root', 'edited root');
    await writeFile(path, lines.join('\n'));
    await assert.rejects(readHistory(opts.dir), /chain broken/u);
    await assert.rejects(start(opts, { once: true }), /chain broken/u);
  });
});
