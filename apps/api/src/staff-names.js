import { createHmac, timingSafeEqual } from 'node:crypto';
import { check, digest } from './staff-protocol.js';
/** Names one ERP page offers, and so one request may have vouched for. */
export const NAMES_PAGE = 50;
export const NAME_SECONDS = 900;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
export function vouchedName(value) {
    check(typeof value === 'object' && value !== null);
    const { kind, id, name, detail } = value;
    check(kind === 'contact' || kind === 'company');
    check(typeof id === 'string' && uuid.test(id));
    check(typeof name === 'string' && name.trim() && name.length <= 240);
    check(typeof detail === 'string' && detail.length <= 240);
    return { kind, id, name, detail };
}
function mac(key, holder, payload) {
    return createHmac('sha256', key)
        .update('staff-vouched-name/v1\0')
        .update(JSON.stringify([holder.tenantId, holder.environmentId, holder.principal]))
        .update('\0' + payload)
        .digest();
}
export function sealName(key, holder, name, now) {
    const payload = Buffer.from(JSON.stringify({ ...name, until: now + NAME_SECONDS })).toString('base64url');
    return payload + '.' + mac(key, holder, payload).toString('base64url');
}
export function openName(key, holder, sealed, now) {
    check(typeof sealed === 'string' && sealed.length <= 4096);
    const [payload, signature, ...rest] = sealed.split('.');
    check(payload && signature && rest.length === 0);
    const given = Buffer.from(signature, 'base64url');
    const expected = mac(key, holder, payload);
    check(given.length === expected.length && timingSafeEqual(given, expected));
    const value = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    check(typeof value.until === 'number' && now < value.until);
    return vouchedName(value);
}
/** One name in words, always with the ID the signature covers. */
export function nameWords(kind, id, chosen) {
    // The words name this ID or no name at all.
    check(!chosen || (chosen.kind === kind && chosen.id === id));
    const what = kind === 'contact' ? 'contact' : 'company';
    return chosen
        ? `the ${what} ${chosen.name} (${chosen.detail ? chosen.detail + ' · ' : ''}ID ${id})`
        : `the ${what} with ID ${id} (chosen by ID, so its name is not shown)`;
}
export function linkSentence(action, person, record, chosen) {
    const who = person.name
        ? `${person.name} (Staff ID ${person.id})`
        : `the staff account with Staff ID ${person.id} (not active)`;
    const contact = nameWords('contact', record, chosen);
    return action === 'link-record'
        ? `Link the sign-in of ${who} to ${contact}.`
        : `Unlink the sign-in of ${who} from ${contact}.`;
}
export const SELF_GIVEN_SENTENCE = 'You are the only one who can give rights here. This is written in the history.';
export const selfGivenLine = (row) => `${row.name} (Staff ID ${row.staff}) gave themself the role ${row.role} in ${nameWords('company', row.company, null)} at ${new Date(row.at).toISOString()}, while nobody else could give rights there. ${row.held ? 'They still hold it.' : 'They no longer hold it.'}`;
/**
 * The company role decision in one sentence, from the terms the database
 * returned for the very IDs that are signed; null for every other decision.
 */
export function roleSentence(terms, chosen) {
    const { kind, company, principal, targets } = (terms ?? {});
    if ((kind !== 'grant' && kind !== 'revoke') ||
        typeof company !== 'string' ||
        !Array.isArray(targets))
        return null;
    const items = targets;
    const person = items.find((item) => typeof item.staff === 'string');
    const role = items.find((item) => typeof item.role === 'string');
    if (!person || (kind === 'grant' && !role))
        return null;
    const who = `${String(person.name)} (Staff ID ${String(person.staff)})`;
    const where = nameWords('company', company, chosen);
    // SOLE-GIVER-1: the database let a person name themself, which it does only
    // while nobody else can give rights in this company.
    if (kind === 'grant' && person.staff === principal)
        return `Give yourself, ${who}, the role ${String(role.role)} in ${where}. ${SELF_GIVEN_SENTENCE}`;
    return kind === 'grant'
        ? `Give ${who} the role ${String(role.role)} in ${where}.`
        : `Remove the company role of ${who} in ${where}.`;
}
/** What the browser returns to show the reviewed link is the one confirmed. */
export function linkDigest(holder, sentence, ids) {
    return digest(JSON.stringify([
        'staff-link-review/v1',
        holder.tenantId,
        holder.environmentId,
        holder.principal,
        ...ids,
        sentence,
    ])).toString('hex');
}
/** The same words for everybody: they say only what this address has sent. */
export function waitSentence(minutes) {
    return `Too many requests came from this network address. Wait ${String(minutes)} ${minutes === 1 ? 'minute' : 'minutes'}, then try again.`;
}
