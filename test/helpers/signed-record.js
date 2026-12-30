"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.signerOf = signerOf;
/**
 * SIGNED-MOVE-1: request, sign and void a signature on a record of any type,
 * over the customer-link fixture. The database suite supplies the passkey
 * verifier's result, as contract-signatures.test.ts does; the statements are
 * the ones the staff and contact services run.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const canonicalize_js_1 = require("../../packages/canonical-model/src/canonicalize.js");
const signature_receipt_js_1 = require("../../packages/postgres-provider/src/signature-receipt.js");
const customer_link_fixture_js_1 = require("./customer-link-fixture.js");
const b64u = (bytes) => bytes.toString('base64url');
function signerOf(f) {
    const { tenantId, environmentId } = f.staff;
    const staffDigest = (0, staff_protocol_js_1.digest)(f.staffSession);
    const terms = async (c, choice) => (await c.query('SELECT platform.signature_staff_terms($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) AS terms', [
        tenantId,
        environmentId,
        staffDigest,
        customer_link_fixture_js_1.company,
        choice.definition,
        choice.record,
        choice.version ?? null,
        choice.action,
        choice.outcome ?? null,
        f.realm.generation,
        choice.requestId,
        choice.reason ?? null,
    ])).rows[0].terms;
    /** Staff ask the record's contact to sign one published version. */
    const request = async (definition, record, version) => {
        const claims = await (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, async (c) => {
            const requestId = (0, node_crypto_1.randomUUID)();
            const found = await terms(c, {
                action: 'request-signature',
                definition,
                record,
                version,
                requestId,
            });
            strict_1.default.ok(found, 'staff may request a signature');
            return (await c.query(`SELECT platform.signature_staff_commit($1,$2,$3,$4,$5,NULL,$6,
             to_timestamp(floor(extract(epoch FROM platform.staff_observed_time()))+3600),$7) AS result`, [
                tenantId,
                environmentId,
                staffDigest,
                JSON.stringify(found),
                Buffer.from((0, canonicalize_js_1.canonicalize)(found.consent)),
                f.identity.invitations.keyId,
                requestId,
            ])).rows[0].result;
        });
        strict_1.default.ok(claims, 'the signature is requested');
        const handle = await f.redeem({ url: '', claims }, await f.account(f.morgan));
        strict_1.default.ok(handle, 'the contact opens the invitation');
        return { handle, grant: claims.grant };
    };
    /** The contact reads the document, types a name and signs; the outcome ID. */
    const sign = async (invite) => {
        const scope = [
            tenantId,
            environmentId,
            (0, staff_protocol_js_1.digest)(invite.handle),
            f.realm.generation,
            invite.grant,
        ];
        const typed = 'Morgan Ellison';
        await f.read(invite.handle);
        const context = (await f.reader.query('SELECT platform.contact_signature_context($1,$2,$3,$4,$5) AS context', scope)).rows[0].context;
        const intent = (0, signature_receipt_js_1.intentText)({
            grantId: invite.grant,
            obligationId: String(context.obligationId),
            pointerRevision: Number(context.pointerRevision),
            position: Number(context.position),
            versionId: String(context.versionId),
            pdfSha256: String(context.pdfSha256),
            consentDigest: String(context.consentDigest),
            outcome: 'sign',
            captureDigest: (0, signature_receipt_js_1.sha256Hex)(Buffer.from(typed, 'utf8')),
            nonce: b64u((0, node_crypto_1.randomBytes)(32)),
        });
        const { challenge } = (await f.reader.query('SELECT platform.contact_signature_open($1,$2,$3,$4,$5,$6,$7,$8) AS challenge', [...scope, 'sign', typed, Buffer.from(intent, 'utf8')])).rows[0];
        const auth = await (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, async (c) => {
            const browser = (0, staff_protocol_js_1.digest)((0, node_crypto_1.randomBytes)(16).toString('hex'));
            const { authentication_id: begun } = (await c.query('SELECT * FROM platform.contact_sign_ceremony_begin($1,$2,$3,$4,$5)', [tenantId, environmentId, (0, staff_protocol_js_1.digest)(invite.handle), browser, challenge])).rows[0];
            await c.query('SELECT * FROM platform.contact_sign_ceremony_answer($1,$2,$3,$4,$5,$6,$7)', [
                tenantId,
                environmentId,
                begun,
                browser,
                (0, node_crypto_1.randomBytes)(37),
                Buffer.from(JSON.stringify({
                    type: 'webauthn.get',
                    challenge: b64u(challenge),
                    origin: f.realm.origin,
                })),
                (0, node_crypto_1.randomBytes)(64),
            ]);
            await c.query('SELECT platform.contact_ceremony_verified($1,$2,$3,1) AS ok', [tenantId, environmentId, begun]);
            return begun;
        });
        const { draft, at } = (await f.reader.query(`SELECT platform.contact_signature_draft($1,$2,$3,$4,$5,$6,$7,$8) AS draft,
          platform.signature_proposed_time() AS at`, [...scope, challenge, auth, typed])).rows[0];
        const receipt = Buffer.from((0, canonicalize_js_1.canonicalize)({ ...draft, receiptId: (0, node_crypto_1.randomUUID)(), occurredAt: at }), 'utf8');
        const signed = (await f.reader.query('SELECT * FROM platform.contact_sign($1,$2,$3,$4,$5,$6,$7,$8,$9)', [...scope, (0, node_crypto_1.randomUUID)(), challenge, receipt, auth])).rows[0];
        strict_1.default.ok(signed, 'the contact signed');
        return signed.outcome;
    };
    /** Staff void a signature; `beforeCommit` runs with the void uncommitted. */
    const voidSignature = (definition, record, outcome, beforeCommit = () => Promise.resolve()) => (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, async (c) => {
        const requestId = (0, node_crypto_1.randomUUID)();
        const found = await terms(c, {
            action: 'void-signature',
            definition,
            record,
            outcome,
            reason: 'Signed by mistake',
            requestId,
        });
        strict_1.default.ok(found, 'staff may void the signature');
        const { at } = (await c.query('SELECT platform.signature_proposed_time() AS at')).rows[0];
        const { result } = (await c.query('SELECT platform.signature_staff_commit($1,$2,$3,$4,NULL,$5,NULL,NULL,$6) AS result', [
            tenantId,
            environmentId,
            staffDigest,
            JSON.stringify(found),
            Buffer.from((0, canonicalize_js_1.canonicalize)({
                ...found.receipt,
                receiptId: (0, node_crypto_1.randomUUID)(),
                occurredAt: at,
            })),
            requestId,
        ])).rows[0];
        strict_1.default.equal(result?.voided, true);
        await beforeCommit();
    });
    return { request, sign, voidSignature };
}
