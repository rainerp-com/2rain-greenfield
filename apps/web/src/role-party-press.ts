/**
 * ROLE-SHARED-1: "Add customer or supplier" and "Correct contact", the one page
 * of a role that holds the tick for it. It asks only for what that tick may
 * write, says for which company the press is before the yes, and names whoever
 * has the same name already. What may be written is the server's decision
 * (`role-party-press.ts` of the provider, migration 0353).
 */
import { escapeHtml as h } from './html.js';

export const PARTY_PRESS_PARAMETER = 'roleContact';
const NEW = 'new';
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;

/** The order they are typed and printed in; required as the record asks. */
const ADDRESS = [
  ['label', 'Address label', 80, true],
  ['recipient', 'Recipient', 240, false],
  ['street', 'Street address', 500, true],
  ['city', 'City', 120, true],
  ['region', 'Province or state', 120, false],
  ['postal_code', 'Postal code', 20, true],
  ['country', 'Country', 60, true],
] as const;
type AddressPart = (typeof ADDRESS)[number][0];
type Address = Readonly<Record<AddressPart, string>>;

interface Company {
  readonly companyId: string;
  readonly code: string;
  readonly name: string;
}
interface Alike {
  readonly recordId: string;
  readonly name: string;
  readonly number: string;
  readonly contact: string;
}
interface Standing extends Alike {
  readonly revision: number;
  readonly addresses: readonly (Address & {
    readonly recordId: string;
    readonly revision: number;
  })[];
}
type Refusal =
  | 'denied'
  | 'field'
  | 'kind'
  | 'email'
  | 'usedElsewhere'
  | 'changed'
  | 'numberTaken';
interface Correctable {
  readonly keepsName: boolean;
  readonly keepsContact: boolean;
}
type Answer =
  | { readonly kind: 'done'; readonly recordId: string }
  | {
      readonly kind: 'alike';
      readonly alike: readonly Alike[];
      readonly seen: string;
    }
  | { readonly kind: 'refused'; readonly reason: Refusal };
interface Press {
  readonly companyId: string;
  readonly key: string;
  readonly name: string;
  readonly contact: string;
  readonly seen: string | null;
}

export interface RolePartyPressPageGateway {
  companies(view: never): Promise<readonly Company[]>;
  standing(view: never, recordId: string): Promise<Standing | null>;
  correctable(
    view: never,
    companyId: string,
    recordId: string,
  ): Promise<Correctable | null>;
  add(
    view: never,
    press: Press & {
      readonly number: string;
      readonly kinds: readonly ('customer' | 'supplier')[];
      readonly address: Address | null;
    },
  ): Promise<Answer>;
  correct(
    view: never,
    press: Press & {
      readonly recordId: string;
      readonly revision: number;
      readonly address:
        | (Address & {
            readonly recordId: string | null;
            readonly revision: number;
          })
        | null;
    },
  ): Promise<Answer>;
}

export const PARTY_PRESS_REFUSALS: Readonly<Record<Refusal, string>> = {
  denied:
    'Your role may not do this for this company now. Nothing was saved. Ask the owner.',
  field: 'Your role may not write one of these fields. Nothing was saved.',
  kind: 'Your role adds customers and suppliers only. Nothing was saved.',
  email:
    'Emails to this contact go to the address in this text, so only the owner may correct it. Nothing was saved.',
  // One sentence for every reason, so that it does not tell which.
  usedElsewhere:
    'Another company uses this contact, or may use it. All companies share one record, so a change here would show there at once. Only the owner may make it. Nothing was saved.',
  changed:
    'Somebody changed this contact after you opened it. Nothing was saved. Look at it again.',
  numberTaken:
    'Another contact has this number already, maybe one in the archive. Enter a different one. Nothing was saved.',
};

export const partyPressHref = (recordId: string | null) =>
  `/?${PARTY_PRESS_PARAMETER}=${recordId ?? NEW}`;

/** `new`, or the contact to correct; null: not an address of this page. */
export function readPartyPressAsk(
  url: URL,
): { readonly recordId: string | null } | null {
  const given = url.searchParams.getAll(PARTY_PRESS_PARAMETER);
  if (given.length !== 1) return null;
  return given[0] === NEW
    ? { recordId: null }
    : UUID.test(given[0]!)
      ? { recordId: given[0]! }
      : null;
}

const typed = (form: Readonly<Record<string, string>>, name: string) =>
  (form[name] ?? '').trim();

/** What was typed, or why it cannot be sent yet. */
function readForm(
  form: Readonly<Record<string, string>>,
  companies: readonly Company[],
  correcting: boolean,
) {
  const problems: string[] = [];
  const companyId = typed(form, 'pressCompany');
  if (!companies.some((one) => one.companyId === companyId))
    problems.push('Choose the company this is for.');
  const name = typed(form, 'partyName');
  if (!name || name.length > 240)
    problems.push('Enter a name of at most 240 characters.');
  const contact = typed(form, 'partyContact');
  if (contact.length > 500)
    problems.push('The contact text is at most 500 characters.');
  const number = typed(form, 'partyNumber');
  const kinds = (['customer', 'supplier'] as const).filter(
    (kind) => form[`partyKind-${kind}`] === 'yes',
  );
  if (!correcting) {
    if (!number || number.length > 40)
      problems.push('Enter a number of at most 40 characters.');
    if (!kinds.length) problems.push('Choose customer, supplier or both.');
  }
  const address = Object.fromEntries(
    ADDRESS.map(([part]) => [part, typed(form, `address-${part}`)]),
  ) as Address;
  const some = ADDRESS.some(([part]) => address[part] !== '');
  if (some)
    for (const [part, label, limit, required] of ADDRESS)
      if (required && !address[part])
        problems.push(`${label} is missing from the address.`);
      else if (address[part].length > limit)
        problems.push(`${label} is at most ${String(limit)} characters.`);
  if (!UUID.test(typed(form, 'pressKey')))
    problems.push('Open this page again.');
  return {
    problems,
    companyId,
    name,
    contact,
    number,
    kinds,
    address: some ? address : null,
    key: typed(form, 'pressKey'),
    seen: typed(form, 'alikeSeen') || null,
  };
}

const field = (
  name: string,
  label: string,
  value: string,
  limit: number,
  required: boolean,
) =>
  `<div class="form-field"><label><span>${h(label)}${required ? ' *' : ''}</span><input name="${h(name)}" value="${h(value)}" maxlength="${String(limit)}" autocomplete="off"${required ? ' required' : ''}></label></div>`;

/** Shown, and sent back as it stands. */
const kept = (name: string, label: string, value: string) =>
  `<p data-party-kept>${h(label)}: ${h(value)}. Emails go to this address, so only the owner may correct it.</p><input type="hidden" name="${h(name)}" value="${h(value)}">`;

/** One company is written out; several are chosen from, and none for them. */
function companyField(companies: readonly Company[], chosen: string): string {
  const [only] = companies;
  return companies.length === 1
    ? `<p data-press-company>For <strong>${h(only!.name)}</strong> (${h(only!.code)}). All companies share this list, so the others see the contact too.</p><input type="hidden" name="pressCompany" value="${h(only!.companyId)}">`
    : `<div class="form-field"><label><span>For which company? *</span><select name="pressCompany" required><option value="">Choose a company</option>${companies
        .map(
          (one) =>
            `<option value="${h(one.companyId)}"${one.companyId === chosen ? ' selected' : ''}>${h(one.name)} (${h(one.code)})</option>`,
        )
        .join(
          '',
        )}</select></label></div><p>All companies share this list, so the others see the contact too.</p>`;
}

const alikeHtml = (
  alike: readonly Alike[],
  link: (recordId: string) => string | null,
  correcting: boolean,
) =>
  `<section role="alert" data-party-alike><p><strong>${alike.length === 1 ? 'A contact' : 'Contacts'} with this name ${alike.length === 1 ? 'is' : 'are'} there already:</strong></p><ul>${alike
    .map((one) => {
      const href = link(one.recordId);
      const name = href
        ? `<a href="${h(href)}">${h(one.name)}</a>`
        : h(one.name);
      return `<li>${name} · ${h(one.number)}${one.contact ? ` · ${h(one.contact)}` : ''}</li>`;
    })
    .join(
      '',
    )}</ul><p>Nothing was saved yet. Use that one, or press again if ${correcting ? 'this one really has the same name' : 'you want one more with the same name'}.</p></section>`;

export interface PartyPressPage {
  readonly statusCode: number;
  readonly title: string;
  readonly html: string;
  /** Set when it is done: the contact. */
  readonly doneRecordId?: string;
}

export async function partyPressPage(options: {
  readonly view: never;
  readonly gateway: RolePartyPressPageGateway;
  readonly recordId: string | null;
  readonly form: Readonly<Record<string, string>> | null;
  readonly newKey: string;
  readonly link: (recordId: string) => string | null;
}): Promise<PartyPressPage> {
  const { view, gateway, recordId, form, link } = options;
  const correcting = recordId !== null;
  const title = correcting ? 'Correct contact' : 'Add customer or supplier';
  const page = (
    html: string,
    statusCode = 200,
    doneRecordId?: string,
  ): PartyPressPage => ({
    statusCode,
    title,
    html: `<header><h1>${title}</h1></header>${html}`,
    ...(doneRecordId ? { doneRecordId } : {}),
  });
  const refused = (reason: Refusal, statusCode: number) =>
    page(
      `<p role="alert" data-party-press-refused="${reason}">${h(PARTY_PRESS_REFUSALS[reason])}</p>`,
      statusCode,
    );
  const companies = await gateway.companies(view);
  if (!companies.length) return refused('denied', 403);
  const standing = correcting ? await gateway.standing(view, recordId) : null;
  if (correcting && !standing) return refused('denied', 404);
  let keeps: Correctable = { keepsName: false, keepsContact: false };
  if (standing) {
    const may = await Promise.all(
      companies.map((one) =>
        gateway.correctable(view, one.companyId, standing.recordId),
      ),
    );
    const [first] = may.filter((one) => one !== null);
    if (!first) return refused('usedElsewhere', 409);
    keeps = first;
  }
  const addressId = form
    ? typed(form, 'addressId')
    : (standing?.addresses[0]?.recordId ?? '');
  const stored = standing?.addresses.find((one) => one.recordId === addressId);
  const sent = form ? readForm(form, companies, correcting) : null;
  let answer: Answer | null = null;
  if (sent && !sent.problems.length) {
    const changed =
      sent.address &&
      (!stored ||
        ADDRESS.some(([part]) => sent.address![part] !== stored[part]));
    answer = standing
      ? await gateway.correct(view, {
          ...sent,
          recordId: standing.recordId,
          revision: Number(typed(form!, 'partyRevision')) || 0,
          address: changed
            ? {
                ...sent.address!,
                recordId: stored?.recordId ?? null,
                revision: Number(typed(form!, 'addressRevision')) || 0,
              }
            : null,
        })
      : await gateway.add(view, sent);
    if (answer.kind === 'done') return page('', 200, answer.recordId);
    if (answer.kind === 'refused' && answer.reason !== 'numberTaken')
      return refused(answer.reason, answer.reason === 'denied' ? 403 : 409);
  }
  const say = [
    ...(sent?.problems ?? []),
    ...(answer?.kind === 'refused'
      ? [PARTY_PRESS_REFUSALS[answer.reason]]
      : []),
  ];
  const alike = answer?.kind === 'alike' ? answer : null;
  const at = (part: AddressPart) =>
    form ? typed(form, `address-${part}`) : (stored?.[part] ?? '');
  const others =
    standing && standing.addresses.length > 1 && !form
      ? '<p>This contact has more addresses. The first one is shown here; the owner can correct the others.</p>'
      : '';
  return page(
    (say.length
      ? `<div role="alert" data-party-press-problems>${say.map((one) => `<p>${h(one)}</p>`).join('')}</div>`
      : '') +
      (alike ? alikeHtml(alike.alike, link, correcting) : '') +
      `<form method="post" action="${h(partyPressHref(recordId))}" class="form-fields" data-party-press>` +
      companyField(companies, sent?.companyId ?? '') +
      (correcting
        ? `<p>Number: ${h(standing!.number)}</p><input type="hidden" name="partyRevision" value="${String(form ? Number(typed(form, 'partyRevision')) || 0 : standing!.revision)}"><input type="hidden" name="addressId" value="${h(addressId)}"><input type="hidden" name="addressRevision" value="${String(form ? Number(typed(form, 'addressRevision')) || 0 : (stored?.revision ?? 0))}">`
        : field('partyNumber', 'Number', sent?.number ?? '', 40, true)) +
      (keeps.keepsName
        ? kept('partyName', 'Name', standing!.name)
        : field(
            'partyName',
            'Name',
            sent?.name ?? standing?.name ?? '',
            240,
            true,
          )) +
      (keeps.keepsContact
        ? kept('partyContact', 'Contact', standing!.contact)
        : field(
            'partyContact',
            'Contact (phone, contact person)',
            sent?.contact ?? standing?.contact ?? '',
            500,
            false,
          )) +
      (correcting
        ? ''
        : `<fieldset><legend>It is a *</legend>${(
            [
              ['customer', 'Customer'],
              ['supplier', 'Supplier'],
            ] as const
          )
            .map(
              ([kind, label]) =>
                `<label><input type="checkbox" name="partyKind-${kind}" value="yes"${sent?.kinds.includes(kind) ? ' checked' : ''}> ${label}</label>`,
            )
            .join('')}</fieldset>`) +
      `<fieldset><legend>Address (leave it empty if you have none)</legend>${ADDRESS.map(
        ([part, label, limit]) =>
          field(`address-${part}`, label, at(part), limit, false),
      ).join('')}</fieldset>${others}` +
      `<input type="hidden" name="pressKey" value="${h(sent?.key && UUID.test(sent.key) ? sent.key : options.newKey)}">` +
      (alike
        ? `<input type="hidden" name="alikeSeen" value="${h(alike.seen)}">`
        : '') +
      `<button type="submit" class="primary-action">${alike ? (correcting ? 'Save anyway' : 'Add one more anyway') : correcting ? 'Save' : 'Add'}</button></form>`,
    say.length ? 422 : 200,
  );
}
