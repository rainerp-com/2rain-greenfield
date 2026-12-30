"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importStar(require("node:test"));
const canonicalize_js_1 = require("../../packages/canonical-model/src/canonicalize.js");
const receipt_sealer_js_1 = require("../../apps/api/src/receipt-sealer.js");
const signature_receipt_js_1 = require("../../packages/postgres-provider/src/signature-receipt.js");
const stored_zip_js_1 = require("../../packages/postgres-provider/src/stored-zip.js");
// Fixed Ed25519 keys from fixed seeds, so vectors are stable.
const keyFromSeed = (byte) => (0, node_crypto_1.createPrivateKey)({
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
const spki = (k) => (0, signature_receipt_js_1.spkiOf)(k).toString('base64url');
const kid = (k) => (0, signature_receipt_js_1.kidOf)((0, signature_receipt_js_1.spkiOf)(k));
function rootEntry(key, activatedAt) {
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
function successor(key, signer, activatedAt) {
    const fields = {
        activatedAt,
        kid: kid(key),
        predecessorKid: kid(signer),
        spki: spki(key),
    };
    return {
        ...rootEntry(key, activatedAt),
        predecessorKid: kid(signer),
        rotationStatement: (0, signature_receipt_js_1.rotationStatement)(signer, fields),
    };
}
const T0 = '2026-01-01T00:00:00.000000Z';
const T2 = '2026-06-01T00:00:00.000000Z';
const OCCURRED = '2026-12-06T10:00:00.000000Z';
const SEALED = '2026-12-06T10:00:01.000000Z';
const pdf = Buffer.from('%PDF-1.7\n% fixture document\n');
function receiptValue(overrides = {}) {
    const consent = {
        consentId: 'consent.sign-electronically',
        revision: 1,
        locale: 'en',
        title: 'Sign electronically',
        text: 'I agree to sign this document electronically.',
    };
    const name = 'Morgan Example';
    const intent = (0, signature_receipt_js_1.intentText)({
        captureDigest: (0, signature_receipt_js_1.captureDigest)(name),
        consentDigest: (0, signature_receipt_js_1.consentDigest)(consent),
        grantId: '00000000-0000-4000-8000-000000000003',
        nonce: Buffer.alloc(32, 7).toString('base64url'),
        obligationId: '00000000-0000-4000-8000-000000000004',
        outcome: 'sign',
        pdfSha256: (0, signature_receipt_js_1.sha256Hex)(pdf),
        pointerRevision: 2,
        position: 1,
        versionId: '00000000-0000-4000-8000-000000000005',
    });
    const clientData = Buffer.from(JSON.stringify({
        type: 'webauthn.get',
        challenge: (0, signature_receipt_js_1.challengeDigest)(intent).toString('base64url'),
        origin: 'https://contact.example.test',
    })).toString('base64url');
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
            sha256: (0, signature_receipt_js_1.sha256Hex)(pdf),
            byteLength: pdf.length,
            fileName: 'agreement.pdf',
            templateId: 'agreement-template',
            templateRevisionId: 'rev-1',
            releaseRoot: 'a'.repeat(64),
            servedAt: '2026-12-06T09:59:00.000000Z',
        },
        consent: { ...consent, sha256: (0, signature_receipt_js_1.consentDigest)(consent) },
        signer: {
            kind: 'contact',
            principalId: '00000000-0000-4000-8000-000000000006',
            displayName: name,
            roleId: 'customer',
            roleLabel: 'Customer',
            capacityLabel: null,
            onBehalfOf: null,
        },
        capture: { kind: 'typedName', value: name, sha256: (0, signature_receipt_js_1.captureDigest)(name) },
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
const receipt = (0, signature_receipt_js_1.buildReceipt)(receiptValue());
// k1 (root) -> k2, k1 retired when k2 activated.
const chain = () => [
    { ...rootEntry(k1, T0), retiredAt: T2 },
    successor(k2, k1, T2),
];
(0, node_test_1.default)('signature receipt verifier', async (t) => {
    const good = (0, signature_receipt_js_1.sealReceipt)(k2, kid(k2), receipt, SEALED);
    const bundle = { receipt, pdf, seals: [good], keys: chain() };
    await t.test('a sealed receipt is valid under both anchors', () => {
        strict_1.default.deepEqual((0, signature_receipt_js_1.verifyReceiptBundle)(bundle, { keySet: chain(), rootKids: [kid(k1)] }), { ok: true, text: 'valid' });
        // Note 10a: a key set with no pinned root says so.
        strict_1.default.deepEqual((0, signature_receipt_js_1.verifyReceiptBundle)(bundle, { keySet: chain() }), {
            ok: true,
            text: 'valid against the supplied key set (root not pinned)',
        });
        strict_1.default.deepEqual((0, signature_receipt_js_1.verifyReceiptBundle)(bundle, { rootKids: [kid(k1)] }), {
            ok: true,
            text: signature_receipt_js_1.VALID_UNCHECKED_REVOCATION,
        });
    });
    await t.test('anchor (b) alone prints that revocation was not checked', () => {
        const verdict = (0, signature_receipt_js_1.verifyReceiptBundle)(bundle, { rootKids: [kid(k1)] });
        strict_1.default.equal(verdict.text, 'valid — revocation not checked (no current key set supplied)');
    });
    await t.test('R1 an earlier occurredAt fails the seal', () => {
        const edited = (0, signature_receipt_js_1.buildReceipt)(receiptValue({ occurredAt: '2026-12-05T10:00:00.000000Z' }));
        strict_1.default.equal((0, signature_receipt_js_1.verifyReceiptBundle)({ ...bundle, receipt: edited }, { keySet: chain() })
            .ok, false, 'an edited occurredAt verified');
    });
    await t.test('R7 a forged predecessor of the pinned root proves nothing', () => {
        const keys = [
            rootEntry(forged, T0),
            successor(k2, forged, T2),
            successor(k3, k2, '2026-09-01T00:00:00.000000Z'),
        ];
        const seal = (0, signature_receipt_js_1.sealReceipt)(forged, kid(forged), receipt, SEALED);
        strict_1.default.equal((0, signature_receipt_js_1.verifyReceiptBundle)({ receipt, pdf, seals: [seal], keys }, { rootKids: [kid(k3)] }).ok, false, 'a forged predecessor verified');
    });
    await t.test('R11 one changed PDF byte is invalid', () => {
        const changed = Buffer.from(pdf);
        changed.writeUInt8(changed.readUInt8(changed.length - 2) ^ 1, changed.length - 2);
        strict_1.default.equal((0, signature_receipt_js_1.verifyReceiptBundle)({ ...bundle, pdf: changed }, { keySet: chain() }).ok, false, 'a changed PDF verified');
    });
    await t.test('R12 a seal by a revoked kid is invalid with the key set', () => {
        const keySet = chain();
        keySet[1] = { ...keySet[1], revokedAt: '2026-12-07T00:00:00.000000Z' };
        strict_1.default.equal((0, signature_receipt_js_1.verifyReceiptBundle)(bundle, { keySet }).ok, false, 'a revoked kid verified');
        const [verdict] = (0, signature_receipt_js_1.sealVerdicts)(receipt, [{ sealId: 's1', ...good }], (0, signature_receipt_js_1.trustedKeys)(keySet, [kid(k1)]));
        strict_1.default.equal(verdict?.status, 'revoked');
    });
    await t.test("the bundle's own keys.json is not an anchor", () => {
        const seal = (0, signature_receipt_js_1.sealReceipt)(stranger, kid(stranger), receipt, SEALED);
        const keys = [...chain(), rootEntry(stranger, T0)];
        const own = { receipt, pdf, seals: [seal], keys };
        strict_1.default.equal((0, signature_receipt_js_1.verifyReceiptBundle)(own, { rootKids: [kid(k1)] }).ok, false);
        strict_1.default.equal((0, signature_receipt_js_1.verifyReceiptBundle)(own, { keySet: chain() }).ok, false);
    });
    await t.test("a chain through revoked k2 (a thief's k3') is untrusted with the key set", () => {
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
        const seal = (0, signature_receipt_js_1.sealReceipt)(thief, kid(thief), receipt, SEALED);
        const verdict = (0, signature_receipt_js_1.verifyReceiptBundle)({ receipt, pdf, seals: [seal], keys: keySet }, { keySet });
        strict_1.default.equal(verdict.text, 'invalid: the chain to the sealing kid passes through a revoked kid');
        const trusted = (0, signature_receipt_js_1.trustedKeys)(keySet, [kid(k1)]);
        strict_1.default.deepEqual(trusted.keys.map((k) => k.kid), [kid(k1), kid(k2)]);
        strict_1.default.deepEqual(trusted.ignored, [
            { kid: kid(thief), reason: 'chain passes through a revoked kid' },
        ]);
    });
    await t.test('a second successor of one kid is ignored', () => {
        const rows = [
            ...chain(),
            successor(keyFromSeed(6), k1, '2026-07-01T00:00:00.000000Z'),
        ];
        const trusted = (0, signature_receipt_js_1.trustedKeys)(rows, [kid(k1)]);
        strict_1.default.deepEqual(trusted.keys.map((k) => k.kid), [kid(k1), kid(k2)]);
        strict_1.default.deepEqual(trusted.ignored.map((i) => i.kid), [kid(keyFromSeed(6))]);
    });
    await t.test('a key row that does not chain from the root is ignored', () => {
        const selfSigned = successor(keyFromSeed(7), keyFromSeed(7), T2);
        const rows = [
            ...chain(),
            { ...selfSigned, predecessorKid: kid(k2) },
            rootEntry(stranger, T0),
        ];
        const trusted = (0, signature_receipt_js_1.trustedKeys)(rows, [kid(k1)]);
        strict_1.default.deepEqual(trusted.ignored.map((i) => i.kid), [kid(keyFromSeed(7)), kid(stranger)]);
    });
    await t.test('a re-seal a year later verifies (no upper bound)', () => {
        const later = (0, signature_receipt_js_1.sealReceipt)(k2, kid(k2), receipt, '2027-12-06T10:00:00.000000Z');
        strict_1.default.equal((0, signature_receipt_js_1.verifyReceiptBundle)({ ...bundle, seals: [later] }, { keySet: chain(), rootKids: [kid(k1)] }).text, 'valid');
    });
    await t.test('a junk 64-byte seal is failed for the API', () => {
        const verdicts = (0, signature_receipt_js_1.sealVerdicts)(receipt, [
            { sealId: 'good', ...good },
            {
                sealId: 'junk',
                kid: kid(k2),
                sealedAt: SEALED,
                sig: (0, node_crypto_1.randomBytes)(64).toString('base64url'),
            },
        ], (0, signature_receipt_js_1.trustedKeys)(chain(), [kid(k1)]));
        strict_1.default.equal(verdicts[0]?.status, 'ok');
        strict_1.default.equal(verdicts[1]?.status, 'failed', 'a junk seal verified');
    });
    await t.test('D3 a wrong root setting does not flag a good seal', () => {
        const wrongRoot = (0, signature_receipt_js_1.sealVerdicts)(receipt, [{ sealId: 'good', ...good }], (0, signature_receipt_js_1.trustedKeys)(chain(), [kid(stranger)]));
        strict_1.default.equal(wrongRoot[0]?.status, 'unverifiable', 'a good seal was flagged under a wrong root');
        // An unreadable receipt or an untrusted kid is not the seal's fault either.
        const unreadable = (0, signature_receipt_js_1.sealVerdicts)(Buffer.from('not a receipt'), [{ sealId: 'good', ...good }], (0, signature_receipt_js_1.trustedKeys)(chain(), [kid(k1)]));
        strict_1.default.equal(unreadable[0]?.status, 'unverifiable');
        // The same junk seal under the right root is flagged.
        const junk = (0, signature_receipt_js_1.sealVerdicts)(receipt, [
            {
                sealId: 'junk',
                kid: kid(k2),
                sealedAt: SEALED,
                sig: (0, node_crypto_1.randomBytes)(64).toString('base64url'),
            },
        ], (0, signature_receipt_js_1.trustedKeys)(chain(), [kid(k1)]));
        strict_1.default.equal(junk[0]?.status, 'failed', 'a junk seal verified');
    });
    await t.test('consent, capture and intent binding are recomputed', () => {
        const value = receiptValue();
        const consentEdited = (0, signature_receipt_js_1.buildReceipt)({
            ...value,
            consent: { ...value.consent, text: 'Other text.' },
        });
        strict_1.default.match((0, signature_receipt_js_1.verifyReceiptBundle)({ ...bundle, receipt: consentEdited }, { keySet: chain() }).text, /consent\.sha256/u);
        const slotEdited = (0, signature_receipt_js_1.buildReceipt)({
            ...value,
            slot: { ...value.slot, position: 2 },
        });
        strict_1.default.match((0, signature_receipt_js_1.verifyReceiptBundle)({ ...bundle, receipt: slotEdited }, { keySet: chain() }).text, /intent's position/u);
        strict_1.default.throws(() => (0, signature_receipt_js_1.captureDigest)('Zoé'), /NFC/u);
    });
});
// Ed25519 is deterministic: these pin the framing, the canonical bytes and
// the key ids for the fixed seeds.
const GOLDEN = {
    k1: 'fd110d301d2f077de1414b8f99f441b1403fab207b2052fbd2c065e4ee8e7dc2',
    k2: '47dea58ea00fae9417ee19d76755bfef690899021132effb04fe1f9e4f0c8059',
    sealOfEmptyObject: 'n0yyAXzYp2owqc3Hl2gIjFCv52dVJz0oSO-M5_RX1sFZklZXnfmhz7Nv7W0FoSmYHSJ8T-iPWCWU_ZDTJkrFAQ',
    rotationK1toK2: 'OWPYHAFqXuAiw8kd5LqbhCcZGY-_3LV-wll2ymgckg1KPPmGmaym0sNZGmnI1HqB-Vj8iRu7q6Z0lDkJcJhBCw',
};
(0, node_test_1.default)('signature receipt golden vectors', () => {
    const receiptSha256 = (0, signature_receipt_js_1.sha256Hex)(receipt);
    strict_1.default.equal((0, signature_receipt_js_1.sealInput)(kid(k2), 'b'.repeat(64), SEALED).toString('utf8'), `northstar.signature-seal/v1\n{"kid":"${kid(k2)}","receiptSha256":"${'b'.repeat(64)}","sealedAt":"${SEALED}"}`);
    strict_1.default.equal(kid(k1), GOLDEN.k1);
    strict_1.default.equal(kid(k2), GOLDEN.k2);
    strict_1.default.equal((0, signature_receipt_js_1.sealReceipt)(k2, kid(k2), Buffer.from('{}'), SEALED).sig, GOLDEN.sealOfEmptyObject);
    const fields = {
        activatedAt: T2,
        kid: kid(k2),
        predecessorKid: kid(k1),
        spki: spki(k2),
    };
    strict_1.default.equal((0, signature_receipt_js_1.rotationInput)(fields).toString('utf8'), `northstar.receipt-key-rotation/v1\n{"activatedAt":"${T2}","kid":"${kid(k2)}","predecessorKid":"${kid(k1)}","spki":"${spki(k2)}"}`);
    strict_1.default.equal((0, signature_receipt_js_1.rotationStatement)(k1, fields), GOLDEN.rotationK1toK2);
    strict_1.default.equal(receiptSha256.length, 64);
});
(0, node_test_1.default)('receipt bundle zip', async (t) => {
    const seals = [(0, signature_receipt_js_1.sealReceipt)(k2, kid(k2), receipt, SEALED)];
    const zip = (0, stored_zip_js_1.writeReceiptBundle)({
        pdf,
        receipt,
        seals,
        keys: chain(),
        verifyText: (0, stored_zip_js_1.verifyInstructions)([kid(k1)]),
    });
    await t.test('round-trips byte for byte and deterministically', () => {
        const read = (0, stored_zip_js_1.readReceiptBundle)(zip);
        strict_1.default.ok(read.receipt.equals(receipt));
        strict_1.default.ok(read.pdf.equals(pdf));
        strict_1.default.deepEqual(read.seals, seals);
        strict_1.default.deepEqual(read.keys, chain());
        strict_1.default.match(read.verifyText, /--root <kid>/u);
        strict_1.default.ok((0, stored_zip_js_1.writeReceiptBundle)({
            pdf,
            receipt,
            seals,
            keys: chain(),
            verifyText: (0, stored_zip_js_1.verifyInstructions)([kid(k1)]),
        }).equals(zip));
    });
    await t.test('the command-line verifier prints the verdict', async () => {
        const dir = await (0, promises_1.mkdtemp)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'receipt-bundle-'));
        await (0, promises_1.writeFile)((0, node_path_1.join)(dir, 'bundle.zip'), zip);
        await (0, promises_1.writeFile)((0, node_path_1.join)(dir, 'keys.json'), (0, canonicalize_js_1.canonicalize)({ schema: 'northstar.receipt-keys/v1', keys: chain() }));
        const run = (...args) => {
            try {
                return {
                    code: 0,
                    out: (0, node_child_process_1.execFileSync)(process.execPath, ['scripts/verify-signature-receipt.mjs', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }),
                };
            }
            catch (error) {
                const e = error;
                return { code: e.status, out: e.stdout };
            }
        };
        const bundlePath = (0, node_path_1.join)(dir, 'bundle.zip');
        strict_1.default.deepEqual(run(bundlePath, '--root', kid(k1)), {
            code: 0,
            out: signature_receipt_js_1.VALID_UNCHECKED_REVOCATION + '\nkind: signed\n',
        });
        strict_1.default.deepEqual(run(bundlePath, '--root', kid(k1), '--keys', (0, node_path_1.join)(dir, 'keys.json')), { code: 0, out: 'valid\nkind: signed\n' });
        strict_1.default.equal(run(bundlePath, '--root', kid(stranger)).code, 1);
        strict_1.default.equal(run(bundlePath).code, 2);
        // Note 10a: --keys without --root never prints plain "valid".
        strict_1.default.deepEqual(run(bundlePath, '--keys', (0, node_path_1.join)(dir, 'keys.json')), {
            code: 0,
            out: 'valid against the supplied key set (root not pinned)\nkind: signed\n',
        });
        // Note 10c: once voided, the bundle carries the void receipt and says so.
        const voidReceipt = (0, signature_receipt_js_1.buildReceipt)(receiptValue({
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
                receiptSha256: (0, signature_receipt_js_1.sha256Hex)(receipt),
            },
        }));
        const voidedPath = (0, node_path_1.join)(dir, 'voided.zip');
        await (0, promises_1.writeFile)(voidedPath, (0, stored_zip_js_1.writeReceiptBundle)({
            pdf,
            receipt,
            seals,
            keys: chain(),
            verifyText: '',
            voided: {
                receipt: voidReceipt,
                seals: [
                    (0, signature_receipt_js_1.sealReceipt)(k2, kid(k2), voidReceipt, '2026-12-06T11:00:01.000000Z'),
                ],
            },
        }));
        strict_1.default.deepEqual(run(voidedPath, '--root', kid(k1)), {
            code: 0,
            out: signature_receipt_js_1.VALID_UNCHECKED_REVOCATION +
                '\nkind: signed\nvoided on 2026-12-06T11:00:00.000000Z by Office Manager: Signed the wrong rate — void receipt ' +
                signature_receipt_js_1.VALID_UNCHECKED_REVOCATION +
                '\n',
        });
    });
});
const ms = (time) => Date.parse(time.slice(0, 23) + 'Z');
class FakeDb {
    now = '2026-12-06T10:00:05.000000Z';
    keys = new Map();
    seals = [];
    outcomes = [];
    active() {
        const live = [...this.keys.values()].filter((k) => k.retiredAt === null && k.revokedAt === null);
        return live.length === 1 ? live[0].kid : null;
    }
    addOutcome(bytes, id = `o${this.outcomes.length + 1}`) {
        this.outcomes.push({
            id,
            receipt: bytes,
            sha: (0, signature_receipt_js_1.sha256Hex)(bytes),
            occurredAt: OCCURRED,
            doc: (0, signature_receipt_js_1.sha256Hex)(pdf),
            recomputed: (0, signature_receipt_js_1.sha256Hex)(pdf),
        });
        return id;
    }
    sealWork(maxRows, revokedKid) {
        const base = { db_now: this.now, active_kid: this.active() };
        if (maxRows === 0)
            return Promise.resolve([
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
        const rows = [];
        for (const o of this.outcomes) {
            const live = this.seals.filter((s) => s.outcomeId === o.id && !s.superseded);
            const due = revokedKid === null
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
    seal(outcomeId, kidValue, sealedAt, signature, supersedes) {
        const o = this.outcomes.find((x) => x.id === outcomeId);
        if (kidValue !== this.active())
            throw new Error('kid is not active');
        if (sealedAt < o.occurredAt)
            throw new Error('sealed before occurred');
        if (Math.abs(ms(sealedAt) - ms(this.now)) > 5000)
            throw new Error('sealed_at is more than 5 s from the database clock');
        if (supersedes !== null) {
            const old = this.seals.find((s) => s.sealId === supersedes);
            if (!old ||
                old.superseded ||
                !(old.flagged || this.keys.get(old.kid)?.revokedAt))
                throw new Error('supersedes refused');
            old.superseded = true;
        }
        if (this.seals.some((s) => s.outcomeId === outcomeId && s.kid === kidValue && !s.superseded))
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
    keyRegister(r) {
        const row = {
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
            const same = existing.spki === row.spki &&
                existing.activatedAt === row.activatedAt &&
                existing.predecessorKid === row.predecessorKid &&
                existing.statement === row.statement;
            if (!same)
                throw new Error('a different key row exists');
            return Promise.resolve(false);
        }
        if (r.predecessorKid !== null &&
            [...this.keys.values()].some((k) => k.predecessorKid === r.predecessorKid))
            throw new Error('UNIQUE(predecessor_kid)');
        if (r.retirePredecessorAt !== null)
            this.setOnce(r.predecessorKid, 'retiredAt', r.retirePredecessorAt);
        this.keys.set(r.kid, row);
        if ([...this.keys.values()].filter((k) => k.retiredAt === null && k.revokedAt === null).length > 1)
            throw new Error('one active key');
        return Promise.resolve(true);
    }
    setOnce(k, field, at) {
        const row = this.keys.get(k);
        if (!row)
            throw new Error('unknown kid');
        if (row[field] === at)
            return false;
        if (row[field] !== null)
            throw new Error(`${field} differs`);
        row[field] = at;
        return true;
    }
    keyRetire(k, retiredAt) {
        return Promise.resolve(this.setOnce(k, 'retiredAt', retiredAt));
    }
    keyRevoke(k, revokedAt) {
        return Promise.resolve(this.setOnce(k, 'revokedAt', revokedAt));
    }
}
async function sealer(db = new FakeDb()) {
    const alarms = [];
    const opts = {
        db,
        dir: await (0, promises_1.mkdtemp)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'receipt-sealer-')),
        operator: 'operator-1',
        alarm: (a) => alarms.push(a),
    };
    return { db, opts, alarms };
}
(0, node_test_1.default)('receipt sealer', async (t) => {
    await t.test('refuses non-canonical receipt bytes', async () => {
        const { db, opts, alarms } = await sealer();
        await (0, receipt_sealer_js_1.initRoot)(opts);
        db.addOutcome(Buffer.from(JSON.stringify(receiptValue(), null, 1)));
        await (0, receipt_sealer_js_1.start)(opts, { once: true });
        strict_1.default.equal(db.seals.length, 0);
        strict_1.default.deepEqual(alarms.map((a) => a.alarm), ['receipt-not-canonical']);
    });
    await t.test('refuses a receipt or PDF digest mismatch', async () => {
        const { db, opts, alarms } = await sealer();
        await (0, receipt_sealer_js_1.initRoot)(opts);
        db.addOutcome(receipt);
        db.outcomes[0].sha = 'c'.repeat(64);
        db.addOutcome(receipt);
        db.outcomes[1].recomputed = 'd'.repeat(64);
        await (0, receipt_sealer_js_1.start)(opts, { once: true });
        strict_1.default.equal(db.seals.length, 0);
        strict_1.default.deepEqual(alarms.map((a) => a.alarm), ['receipt-digest-mismatch', 'document-digest-mismatch']);
    });
    await t.test('note 11c bad rows at the head do not starve the queue', async () => {
        const { db, opts, alarms } = await sealer();
        await (0, receipt_sealer_js_1.initRoot)(opts);
        for (let n = 0; n < 3; n++)
            db.addOutcome(Buffer.from(JSON.stringify(receiptValue(), null, 1)));
        const good = db.addOutcome(receipt);
        const stop = new AbortController();
        const seal = db.seal.bind(db);
        db.seal = (...args) => {
            stop.abort();
            return seal(...args);
        };
        const guard = setTimeout(() => stop.abort(), 2000);
        try {
            await (0, receipt_sealer_js_1.start)({ ...opts, batch: 2 }, { signal: stop.signal, pollMs: 1 });
        }
        finally {
            clearTimeout(guard);
        }
        strict_1.default.deepEqual(db.seals.map((x) => x.outcomeId), [good], 'bad rows starved the sealer queue');
        // Each bad row is alarmed once, not on every poll.
        strict_1.default.equal(alarms.filter((a) => a.alarm === 'receipt-not-canonical').length, 3);
    });
    await t.test('proposes sealedAt from db_now with a host clock 6 s off', async () => {
        const { db, opts, alarms } = await sealer();
        const root = await (0, receipt_sealer_js_1.initRoot)(opts);
        db.addOutcome(receipt);
        node_test_1.mock.timers.enable({ apis: ['Date'], now: ms(db.now) + 6000 });
        try {
            await (0, receipt_sealer_js_1.start)(opts, { once: true });
        }
        finally {
            node_test_1.mock.timers.reset();
        }
        strict_1.default.deepEqual(alarms, []);
        strict_1.default.equal(db.seals.length, 1);
        strict_1.default.equal(db.seals[0].sealedAt, db.now);
        const keys = [...db.keys.values()].map((k) => ({
            kid: k.kid,
            spki: k.spki,
            activatedAt: k.activatedAt,
            retiredAt: k.retiredAt,
            revokedAt: k.revokedAt,
            predecessorKid: k.predecessorKid,
            rotationStatement: k.statement,
        }));
        const seal = {
            kid: root,
            alg: 'Ed25519',
            sealedAt: db.seals[0].sealedAt,
            sig: db.seals[0].sig.toString('base64url'),
        };
        strict_1.default.equal((0, signature_receipt_js_1.verifyReceiptBundle)({ receipt, pdf, seals: [seal], keys }, { keySet: keys, rootKids: [root] }).text, 'valid');
    });
    await t.test('supersedes a flagged seal even if it verifies', async () => {
        const { db, opts } = await sealer();
        const root = await (0, receipt_sealer_js_1.initRoot)(opts);
        const id = db.addOutcome(receipt);
        await (0, receipt_sealer_js_1.start)(opts, { once: true });
        db.seals[0].flagged = true;
        await (0, receipt_sealer_js_1.start)(opts, { once: true });
        const live = db.seals.filter((s) => s.outcomeId === id && !s.superseded);
        strict_1.default.equal(live.length, 1);
        strict_1.default.equal(live[0].kid, root);
        strict_1.default.equal(live[0].supersedes, db.seals[0].sealId);
    });
    await t.test('rotate refuses a revoked predecessor', async () => {
        const { opts } = await sealer();
        const root = await (0, receipt_sealer_js_1.initRoot)(opts);
        await (0, receipt_sealer_js_1.revoke)(opts, root, 'key exposed');
        await strict_1.default.rejects((0, receipt_sealer_js_1.rotate)(opts), /revoked/u);
    });
    await t.test('replays the history after a restore: a revoked key stays revoked', async () => {
        const { db, opts } = await sealer();
        const first = await (0, receipt_sealer_js_1.initRoot)(opts);
        db.now = '2026-12-06T10:01:00.000000Z';
        const second = await (0, receipt_sealer_js_1.rotate)(opts);
        db.now = '2026-12-06T10:02:00.000000Z';
        await (0, receipt_sealer_js_1.revoke)(opts, second, 'key stolen');
        db.now = '2026-12-06T10:03:00.000000Z';
        const third = await (0, receipt_sealer_js_1.breakGlass)(opts, 'replace stolen key');
        // Restore to a backup that only knew the first root.
        const restored = new FakeDb();
        restored.now = '2026-12-06T10:04:00.000000Z';
        restored.keys.set(first, { ...db.keys.get(first), retiredAt: null });
        await (0, receipt_sealer_js_1.loadAndReplay)({ ...opts, db: restored });
        strict_1.default.equal(restored.keys.get(second)?.revokedAt, '2026-12-06T10:02:00.000000Z');
        strict_1.default.equal(restored.active(), third);
        strict_1.default.equal(restored.keys.get(first)?.retiredAt, db.keys.get(first)?.retiredAt);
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
        strict_1.default.deepEqual((0, signature_receipt_js_1.trustedKeys)(rows, [first, third])
            .keys.map((k) => k.kid)
            .sort(), [first, second, third].sort());
    });
    await t.test('refuses to start on a broken history chain', async () => {
        const { db, opts } = await sealer();
        await (0, receipt_sealer_js_1.initRoot)(opts);
        db.now = '2026-12-06T10:01:00.000000Z';
        await (0, receipt_sealer_js_1.rotate)(opts);
        const path = (0, node_path_1.join)(opts.dir, 'history.jsonl');
        const lines = (await (0, promises_1.readFile)(path, 'utf8')).split('\n');
        lines[0] = lines[0].replace('initial root', 'edited root');
        await (0, promises_1.writeFile)(path, lines.join('\n'));
        await strict_1.default.rejects((0, receipt_sealer_js_1.readHistory)(opts.dir), /chain broken/u);
        await strict_1.default.rejects((0, receipt_sealer_js_1.start)(opts, { once: true }), /chain broken/u);
    });
});
