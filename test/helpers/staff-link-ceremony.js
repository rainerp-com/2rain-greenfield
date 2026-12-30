"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ownerCeremony = ownerCeremony;
exports.changeRecordLink = changeRecordLink;
const node_crypto_1 = require("node:crypto");
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
/**
 * A finished passkey ceremony for one owner act (X6 W2): the owner's own
 * session begins the intent, a fresh P-256 key signs the server's challenge,
 * and `StaffIdentity.finish` runs the same manage path production does.
 */
async function ownerCeremony(db, identity, realm, actor, input) {
    const key = (0, node_crypto_1.generateKeyPairSync)('ec', { namedCurve: 'P-256' });
    const point = key.publicKey.export({ format: 'jwk' });
    const cose = Buffer.concat([
        Buffer.from('a5010203262001215820', 'hex'),
        Buffer.from(point.x, 'base64url'),
        Buffer.from('225820', 'hex'),
        Buffer.from(point.y, 'base64url'),
    ]);
    const credential = (0, staff_protocol_js_1.secret)();
    const account = await db.query('SELECT user_handle FROM platform.staff_accounts WHERE principal_id=$1', [actor.principal]);
    await db.query(`INSERT INTO platform.staff_credentials(tenant_id,environment_id,principal_id,method,credential_id,public_key,sign_count,backup_eligible,backed_up,transports)
    VALUES($1,$2,$3,'webauthn',$4,$5,0,false,false,'{}')`, [realm.tenantId, realm.environmentId, actor.principal, credential, cose]);
    const flow = (0, staff_protocol_js_1.secret)();
    const options = await identity.begin(flow, input, actor.token);
    const clientData = Buffer.from(JSON.stringify({
        type: 'webauthn.get',
        origin: realm.identityOrigin,
        challenge: options.challenge,
    }));
    const authenticator = Buffer.concat([
        (0, staff_protocol_js_1.digest)(realm.rpId),
        Buffer.from([5, 0, 0, 0, 1]),
    ]);
    const reply = {
        id: credential,
        rawId: credential,
        type: 'public-key',
        clientExtensionResults: {},
        response: {
            clientDataJSON: clientData.toString('base64url'),
            authenticatorData: authenticator.toString('base64url'),
            userHandle: account.rows[0].user_handle.toString('base64url'),
            signature: (0, node_crypto_1.sign)('sha256', Buffer.concat([authenticator, (0, staff_protocol_js_1.digest)(clientData.toString())]), key.privateKey).toString('base64url'),
        },
    };
    return () => identity.finish(flow, reply, actor.token);
}
/**
 * Test-only direct call of the link function with a session handle and no
 * passkey ceremony. Production has no such path (`StaffIdentity.finish` is the
 * only caller); controls use this to reach the database rules alone.
 */
async function changeRecordLink(pool, realm, session, subject, record, assigning) {
    await (0, staff_identity_js_1.scoped)(pool, realm, (c) => c.query('SELECT platform.staff_change_record_link($1,$2,$3,$4)', [
        (0, staff_protocol_js_1.digest)(session),
        subject,
        record,
        assigning,
    ]));
}
