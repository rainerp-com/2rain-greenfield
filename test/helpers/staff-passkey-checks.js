"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.signChallenge = signChallenge;
exports.passkeyChecks = passkeyChecks;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
async function signChallenge(page, rpId, key, challenge, uv = 'required') {
    const reply = await page.evaluate(async ({ challenge, key, rpId, uv }) => {
        const c = (await navigator.credentials.get({
            publicKey: PublicKeyCredential.parseRequestOptionsFromJSON({
                challenge,
                rpId,
                userVerification: uv,
                allowCredentials: [{ type: 'public-key', id: key }],
            }),
            signal: AbortSignal.timeout(5000),
        }));
        return c.toJSON();
    }, { challenge, key, rpId, uv });
    return reply;
}
/** Exercise the real browser authenticator and the same verifier used by the HTTPS service. */
async function passkeyChecks(page, device, authenticatorId, issuer, key, login, admin) {
    const realm = issuer.realm;
    const verifier = await login();
    const start = async (binding = verifier, prior) => {
        const flow = (0, staff_protocol_js_1.secret)();
        const options = await issuer.begin(flow, {
            action: 'signin',
            binding: (0, staff_protocol_js_1.digest)(binding).toString('base64url'),
        }, prior);
        return { flow, challenge: options.challenge };
    };
    const assertion = (challenge, uv = 'required') => signChallenge(page, realm.rpId, key, challenge, uv);
    await page.goto(realm.identityOrigin);
    for (const [changed, expected] of [
        [{ identityOrigin: 'https://login.other.test' }, /origin/i],
        [{ rpId: 'other.test' }, /RP ID/i],
    ]) {
        const { flow, challenge } = await start();
        const reply = await assertion(challenge);
        const other = new staff_identity_js_1.StaffIdentity(issuer.pool, { ...realm, ...changed }, (0, node_crypto_1.randomBytes)(32));
        await strict_1.default.rejects(other.finish(flow, reply), expected);
    }
    const first = await start(), second = await start();
    const a = await assertion(first.challenge);
    await strict_1.default.rejects(issuer.finish(second.flow, a), /challenge/i);
    await device.send('WebAuthn.setUserVerified', {
        authenticatorId,
        isUserVerified: false,
    });
    try {
        const { flow, challenge } = await start();
        await strict_1.default.rejects(issuer.finish(flow, await assertion(challenge, 'discouraged')), /verif/i);
    }
    finally {
        await device.send('WebAuthn.setUserVerified', {
            authenticatorId,
            isUserVerified: true,
        });
    }
    const accepted = await issuer.finish(first.flow, a);
    strict_1.default.ok('identity' in accepted && accepted.identity && accepted.handoff);
    await strict_1.default.rejects(issuer.finish(first.flow, a));
    await strict_1.default.rejects(issuer.redeem(accepted.handoff, (0, staff_protocol_js_1.secret)()));
    const handle = await issuer.redeem(accepted.handoff, verifier);
    await strict_1.default.rejects(issuer.redeem(accepted.handoff, verifier));
    const family = async (id) => (await admin.query('SELECT family_id,absolute_deadline::text AS deadline FROM platform.staff_sessions WHERE identity_digest=$1', [(0, staff_protocol_js_1.digest)(id)])).rows[0];
    const original = await family(accepted.identity);
    strict_1.default.ok(original);
    const rotation = await login(handle);
    const prior = accepted.identity;
    const left = await start(rotation, prior), right = await start(rotation, prior), late = await start(rotation, prior);
    const assertions = [
        await assertion(left.challenge),
        await assertion(right.challenge),
    ];
    const completions = await Promise.allSettled([left, right].map((flow, i) => issuer.finish(flow.flow, assertions[i], prior)));
    const winners = completions.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []);
    strict_1.default.equal(winners.length, 1, 'one completion may rotate a family');
    const replacement = winners[0];
    strict_1.default.ok('identity' in replacement && replacement.identity && replacement.handoff);
    strict_1.default.deepEqual(await family(replacement.identity), original, 'rotation preserves the family and exact first deadline');
    // This outstanding ceremony gets a fresh assertion counter after the winner.
    // Its sole obsolete input is the superseded identity handle.
    await strict_1.default.rejects(issuer.finish(late.flow, await assertion(late.challenge), prior), /Staff access could not be verified/u);
    const rotated = await issuer.redeem(replacement.handoff, rotation, handle);
    strict_1.default.ok(handle !== rotated);
    await strict_1.default.rejects(issuer.account(accepted.identity));
    await strict_1.default.rejects(issuer.signout(handle, false, 'erp'));
    await issuer.signout(rotated, false, 'erp');
}
