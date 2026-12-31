import { createHmac, timingSafeEqual } from 'node:crypto';
import { check, digest, type StaffRealm } from './staff-protocol.js';
import { WHOLE_ID } from '../../../packages/canonical-model/src/record-id.js';

/**
 * STAFF-PICKERS-1. A contact or company the signed-in person chose by name.
 * The identity service may not read either, and gets no grant to: the staff
 * ERP reads them under that person's own permissions and asks the identity
 * service, server to server and with the person's own ERP session, to vouch
 * for each name together with its ID. The browser only carries the result, so
 * a name can never be shown beside another ID, nor used by anybody else.
 */
export interface VouchedName {
  readonly kind: 'contact' | 'company';
  readonly id: string;
  readonly name: string;
  /** What tells two of the same name apart: a number, a code. */
  readonly detail: string;
}
/** Names one ERP page offers, and so one request may have vouched for. */
export const NAMES_PAGE = 50;
export const NAME_SECONDS = 900;

export function vouchedName(value: unknown): VouchedName {
  check(typeof value === 'object' && value !== null);
  const { kind, id, name, detail } = value as Record<string, unknown>;
  check(kind === 'contact' || kind === 'company');
  check(typeof id === 'string' && WHOLE_ID.test(id));
  check(typeof name === 'string' && name.trim() && name.length <= 240);
  check(typeof detail === 'string' && detail.length <= 240);
  return { kind, id, name, detail };
}

type Holder = Pick<StaffRealm, 'tenantId' | 'environmentId'> & {
  readonly principal: string;
};
function mac(key: Buffer, holder: Holder, payload: string) {
  return createHmac('sha256', key)
    .update('staff-vouched-name/v1\0')
    .update(
      JSON.stringify([holder.tenantId, holder.environmentId, holder.principal]),
    )
    .update('\0' + payload)
    .digest();
}
export function sealName(
  key: Buffer,
  holder: Holder,
  name: VouchedName,
  now: number,
): string {
  const payload = Buffer.from(
    JSON.stringify({ ...name, until: now + NAME_SECONDS }),
  ).toString('base64url');
  return payload + '.' + mac(key, holder, payload).toString('base64url');
}
export function openName(
  key: Buffer,
  holder: Holder,
  sealed: unknown,
  now: number,
): VouchedName {
  check(typeof sealed === 'string' && sealed.length <= 4096);
  const [payload, signature, ...rest] = sealed.split('.');
  check(payload && signature && rest.length === 0);
  const given = Buffer.from(signature, 'base64url');
  const expected = mac(key, holder, payload);
  check(given.length === expected.length && timingSafeEqual(given, expected));
  const value = JSON.parse(
    Buffer.from(payload, 'base64url').toString('utf8'),
  ) as Record<string, unknown>;
  check(typeof value.until === 'number' && now < value.until);
  return vouchedName(value);
}

/** One name in words, always with the ID the signature covers. */
export function nameWords(
  kind: VouchedName['kind'],
  id: string,
  chosen: VouchedName | null,
): string {
  // The words name this ID or no name at all.
  check(!chosen || (chosen.kind === kind && chosen.id === id));
  const what = kind === 'contact' ? 'contact' : 'company';
  return chosen
    ? `the ${what} ${chosen.name} (${chosen.detail ? chosen.detail + ' · ' : ''}ID ${id})`
    : `the ${what} with ID ${id} (chosen by ID, so its name is not shown)`;
}
export function linkSentence(
  action: 'link-record' | 'unlink-record',
  person: { readonly id: string; readonly name: string | null },
  record: string,
  chosen: VouchedName | null,
): string {
  const who = person.name
    ? `${person.name} (Staff ID ${person.id})`
    : `the staff account with Staff ID ${person.id} (not active)`;
  const contact = nameWords('contact', record, chosen);
  return action === 'link-record'
    ? `Link the sign-in of ${who} to ${contact}.`
    : `Unlink the sign-in of ${who} from ${contact}.`;
}
export const SELF_GIVEN_SENTENCE =
  'You are the only one who can give rights here. This is written in the history.';
/** SOLE-GIVER-1: one role somebody gave themself, as `staff_self_given` tells. */
export interface SelfGiven {
  readonly staff: string;
  readonly name: string;
  readonly company: string;
  readonly role: string;
  readonly at: string;
  readonly held: boolean;
}
export const selfGivenLine = (row: SelfGiven) =>
  `${row.name} (Staff ID ${row.staff}) gave themself the role ${row.role} in ${nameWords('company', row.company, null)} at ${new Date(row.at).toISOString()}, while nobody else could give rights there. ${row.held ? 'They still hold it.' : 'They no longer hold it.'}`;
/**
 * The company role decision in one sentence, from the terms the database
 * returned for the very IDs that are signed; null for every other decision.
 */
export function roleSentence(
  terms: unknown,
  chosen: VouchedName | null,
): string | null {
  const { kind, company, principal, targets } = (terms ?? {}) as {
    kind?: unknown;
    principal?: unknown;
    company?: unknown;
    targets?: readonly Record<string, unknown>[];
  };
  if (
    (kind !== 'grant' && kind !== 'revoke') ||
    typeof company !== 'string' ||
    !Array.isArray(targets)
  )
    return null;
  const items = targets as readonly Record<string, unknown>[];
  const person = items.find((item) => typeof item.staff === 'string');
  const role = items.find((item) => typeof item.role === 'string');
  if (!person || (kind === 'grant' && !role)) return null;
  const who = `${String(person.name)} (Staff ID ${String(person.staff)})`;
  const where = nameWords('company', company, chosen);
  // SOLE-GIVER-1: the database let a person name themself, which it does only
  // while nobody else can give rights in this company.
  if (kind === 'grant' && person.staff === principal)
    return `Give yourself, ${who}, the role ${String(role!.role)} in ${where}. ${SELF_GIVEN_SENTENCE}`;
  return kind === 'grant'
    ? `Give ${who} the role ${String(role!.role)} in ${where}.`
    : `Remove the company role of ${who} in ${where}.`;
}
/** What the browser returns to show the reviewed link is the one confirmed. */
export function linkDigest(holder: Holder, sentence: string, ids: string[]) {
  return digest(
    JSON.stringify([
      'staff-link-review/v1',
      holder.tenantId,
      holder.environmentId,
      holder.principal,
      ...ids,
      sentence,
    ]),
  ).toString('hex');
}
/** The same words for everybody: they say only what this address has sent. */
export function waitSentence(minutes: number) {
  return `Too many requests came from this network address. Wait ${String(minutes)} ${minutes === 1 ? 'minute' : 'minutes'}, then try again.`;
}

/** OUTSIDE-1: said first on the page that ends an account. */
export const outsideHolderLine = (one: {
  readonly name: string;
  readonly holder: string;
  readonly company: string;
  readonly audience: 'customer' | 'everyone';
}): string =>
  `${one.name} (Staff ID ${one.holder}) opened the pages for ${one.audience === 'everyone' ? 'everyone' : 'customers'} of company ${one.company}. The site of this company closes with this account.`;
