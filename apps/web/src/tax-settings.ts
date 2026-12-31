import { companyMomentWords } from '../../../packages/runtime/src/company-time.js';
import { randomUUID } from 'node:crypto';

import type {
  TaxAction,
  TaxProof,
  TaxProofs,
  TaxReview,
  TaxSettings,
  TaxVersion,
} from '../../../packages/postgres-provider/src/tax-catalog.js';
import type { TaxSettingsScreens } from '../../../packages/postgres-provider/src/tax-settings-page.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { unprintableInPdf } from '../../../packages/canonical-model/src/documents.js';
import {
  booksUnsaid,
  firstDayWords,
} from '../../../packages/canonical-model/src/first-day-words.js';
import {
  buttonNamed,
  whereButton,
} from '../../../packages/canonical-model/src/button-words.js';
import { ledgerRefusalSentence } from './ledger-refusals.js';

export type { TaxSettingsScreens };

/**
 * SALES-TAX-T2: the Sales tax page's address, its forms, what it says before a
 * yes and what is still missing. The markup is in the component registry
 * (`taxSettingsBody`). No rate, place or "taxed or not" is written here: each
 * is data a person enters, and nothing is filled in for them.
 */
export const TAX_PARAMETER = 'salesTax';
export const TAX_TITLE = 'Sales tax';
/** The built-in list of one rate a code, which this page does not use. */
export const OLD_TAX_CODES = ':entity.tax_code';
const MOST_TAXES = 8;

export const TAX_FORMS = [
  'code',
  'codeName',
  'place',
  'taxName',
  'number',
  'numberFix',
  'numberEnd',
  'account',
  'rule',
  'proof',
  'proofEnd',
] as const;
export type TaxForm = (typeof TAX_FORMS)[number];
export type TaxUse = 'collected' | 'paid';
type Values = Readonly<Record<string, string>>;
type Company = {
  readonly recordId: string;
  readonly label: string;
  readonly revision: number;
};
type Account = NonNullable<TaxSettings['accounts']>[number];

/** Forms that change what every company shares. */
const SHARED: ReadonlySet<TaxForm> = new Set([
  'code',
  'codeName',
  'place',
  'taxName',
]);

export const TAX_WORDS = {
  shared:
    'Places, taxes, tax codes and their rates are shared by all your companies. A change here counts in each of them. Tax numbers and accounts belong to one company, the one named here.',
  own: 'You keep the tax numbers and the accounts of this company. Places, taxes and rates are shared by all companies, so only a person who may set up the accounts of all of them can enter those.',
  // BOOKS-WORDS-1: the same two where nothing is said of accounts.
  sharedUnsaid:
    'Places, taxes, tax codes and their rates are shared by all your companies. A change here counts in each of them. Tax numbers belong to one company, the one named here.',
  ownUnsaid:
    'You keep the tax numbers of this company. Places, taxes and rates are shared by all companies, so only a person who may set up all of them can enter those.',
  waiting:
    'You may set up the accounts, but the right to enter sales tax has not reached you yet. If you are the owner, it comes by itself with the next change to your application that goes live: open Customize, make any change, have it approved, and come back here once it is live. If you are not the owner, ask the owner to give you your role again.',
  person:
    'Only a person can say yes to this. An AI employee may prepare it; a person then looks at it and confirms it.',
  changed:
    'Somebody else changed this after you opened it. Compare “Now” with what you typed before you say yes.',
  noAccount: `Nobody can choose the account of a tax here now, because that is done by ${buttonNamed('putAccount')}. ${whereButton('putAccount')}`,
} as const;

export interface TaxTaxRow {
  readonly tax: string;
  readonly name: string;
  readonly place: string;
  readonly rate: string;
  readonly back: string;
  /** TAX-BOXES-1: `yes` where the company owes this tax itself on what it buys. */
  readonly owed: string;
}

export interface TaxReviewShown {
  readonly heading: string;
  /** Whose books or bills it counts for. */
  readonly counts: string;
  /** One row for each figure: what it is, now, and after the yes. */
  readonly rows: readonly (readonly [string, string, string])[];
  readonly notes: readonly string[];
  /** Each version that will count on no day, in words with its rates. */
  readonly outOfUse: readonly string[];
  readonly yes: string;
  /** What the yes sends back; the figures stay on the server. */
  readonly hidden: Values;
}

/** SALES-TAX-T5: a customer a person may open, as a list names it. */
export interface TaxCustomer {
  readonly entityId: string;
  readonly recordId: string;
  readonly name: string;
  /** A number or code that tells two of one name apart. */
  readonly detail: string;
}
export interface TaxCustomers {
  readonly search: string;
  readonly found: readonly TaxCustomer[];
  readonly more: boolean;
}
/** What the page of a draft says of one proof that counts. */
export interface DraftProof {
  readonly taxName: string;
  readonly proof: string;
}
/** Proofs with the names of those customers this person may open. */
export interface ShownProofs extends TaxProofs {
  readonly search: string;
  /** More customers have the name looked for than were asked. */
  readonly more: boolean;
  readonly names: ReadonlyMap<string, string>;
}
const NO_PROOFS: ShownProofs = {
  customerTypes: [],
  count: 0,
  proofs: [],
  search: '',
  more: false,
  names: new Map(),
};

interface Base {
  readonly company: Company;
  readonly companies: readonly Company[];
  readonly allCompanies: boolean;
  readonly settings: TaxSettings;
  readonly today: string;
  /** False: the company's calendar could not be read; the UTC day. */
  readonly ownDay: boolean;
  /** LOST-SAYS-1: the zone of the company's own calendar. */
  readonly zone: string | null;
  readonly principalId: string;
  readonly alert: string | null;
  /** BOOKS-WORDS-1: no first day, and not this person's to set. */
  readonly booksUnsaid: boolean;
}

export type TaxPage =
  | { readonly kind: 'denied' }
  | { readonly kind: 'go'; readonly location: string }
  | { readonly kind: 'waiting' }
  | { readonly kind: 'choose'; readonly companies: readonly Company[] }
  | (Base & {
      readonly kind: 'main';
      /** Whether the account of a tax can be chosen here. */
      readonly choosesAccount: boolean;
      readonly saved: boolean;
      readonly proofs: ShownProofs;
      readonly status: number;
    })
  | (Base & {
      readonly kind: 'form';
      readonly form: TaxForm;
      readonly values: Values;
      readonly rows: readonly TaxTaxRow[];
      readonly status: number;
      readonly customers?: TaxCustomers;
      /** The proof a last day is entered for. */
      readonly ending?: { readonly proof: TaxProof; readonly name: string };
    })
  | (Base & { readonly kind: 'review'; readonly shown: TaxReviewShown });

export function taxHref(ask: Values = {}): string {
  return '/?' + new URLSearchParams({ [TAX_PARAMETER]: '', ...ask }).toString();
}

/** 10.000000 as 10 %, 4.250000 as 4.25 %; no digit is rounded. */
export const percent = (value: string) =>
  `${value.includes('.') ? value.replace(/\.?0+$/u, '') : value} %`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const isRecordId = (value: string | undefined) =>
  value !== undefined && UUID.test(value);
const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const isDay = (value: string) =>
  DAY.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;
export function dayAfter(day: string, days: number): string {
  const at = new Date(`${day}T00:00:00.000Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** "from 1 to 2", each day one that counts; the stored end is the day after. */
export const daysWords = (from: string, until: string | null) =>
  until === null
    ? `from ${from}`
    : `from ${from} up to and including ${dayAfter(until, -1)}`;

export const placeName = (settings: TaxSettings, id: string) =>
  settings.places.find((place) => place.placeId === id)?.label ??
  'a place not in the list';
export const taxName = (settings: TaxSettings, id: string) => {
  const tax = settings.taxes.find((one) => one.componentId === id);
  return tax ? `${tax.label} (${placeName(settings, tax.placeId)})` : id;
};
const rateWords = ({
  ratePercent: rate,
  recoverablePercent: back,
  ownedByUs,
}: Pick<
  TaxVersion['components'][number],
  'ratePercent' | 'recoverablePercent' | 'ownedByUs'
>) =>
  `${percent(rate)}, ${ownedByUs ? 'owed by the company itself on what it buys, ' : ''}${Number(back) === 0 ? 'nothing' : Number(back) === 100 ? 'all of it' : `${percent(back)} of it`} claimed back on your bills`;
/** The taxes of a version by name: the stored order is that of their IDs. */
export const taxesByName = <T extends { readonly componentId: string }>(
  settings: TaxSettings,
  parts: readonly T[],
): T[] =>
  [...parts].sort((left, right) =>
    taxName(settings, left.componentId).localeCompare(
      taxName(settings, right.componentId),
    ),
  );
export const versionWords = (settings: TaxSettings, version: TaxVersion) =>
  version.components.length === 0
    ? 'no tax'
    : taxesByName(settings, version.components)
        .map(
          (part) => `${taxName(settings, part.componentId)} ${rateWords(part)}`,
        )
        .join('; ');

/** Whose hand it was; no other person's name can be read here. */
export const whoWords = (by: string, principalId: string) =>
  by === principalId ? 'you' : `another person (ID ends ${by.slice(-6)})`;
export const whenWords = (at: string, zone: string | null) =>
  companyMomentWords(at, zone);

export const accountOf = (
  settings: TaxSettings,
  taxId: string,
  taxUse: TaxUse,
): Account | undefined =>
  settings.accounts?.find(
    (one) =>
      one.taxId === taxId && one.taxUse === taxUse && one.currency === null,
  );
export const USE_WORDS: Readonly<Record<TaxUse, string>> = {
  collected: 'tax you collect',
  paid: 'tax you pay and claim back',
};
const KIND: Readonly<Record<TaxUse, string>> = {
  collected: 'tax_payable',
  paid: 'tax_recoverable',
};

/** Whether some of this tax is claimed back, now or in rates to come. */
export const claimsBack = (settings: TaxSettings, taxId: string) =>
  settings.codes.some((code) =>
    code.versions.some(
      (version) =>
        version.counts &&
        version.components.some(
          (part) =>
            part.componentId === taxId && Number(part.recoverablePercent) > 0,
        ),
    ),
  );

/** What stops a bill with one code: its rates in use, then planned ones. */
interface CodeGaps {
  readonly code: string;
  /** What is missing; `today` false for what only a planned rate needs. */
  readonly gaps: readonly { readonly what: string; readonly today: boolean }[];
  /** Its rates start later, on this day; null when they count today. */
  readonly starts: string | null;
  /** The company never had a tax number for a place of its first rates. */
  readonly elsewhere: boolean;
  /** Some tax of its first rates is above zero. */
  readonly taxes: boolean;
}

function codeGaps(
  settings: TaxSettings,
  code: TaxSettings['codes'][number],
  today: string,
): CodeGaps | null {
  const counting = code.versions
    .filter(
      (version) =>
        version.counts && (version.until === null || version.until > today),
    )
    .sort((left, right) =>
      left.effectiveFrom.localeCompare(right.effectiveFrom),
    );
  if (!code.active || !counting.some((one) => one.components.length > 0))
    return null;
  const gaps = new Map<string, boolean>();
  let elsewhere = false;
  let taxes = false;
  for (const [at, version] of counting.entries()) {
    const day = version.effectiveFrom > today ? version.effectiveFrom : today;
    const add = (what: string) =>
      gaps.set(what, (gaps.get(what) ?? false) || day === today);
    for (const part of taxesByName(settings, version.components)) {
      const tax = settings.taxes.find(
        (one) => one.componentId === part.componentId,
      );
      if (!tax || Number(part.ratePercent) === 0) continue;
      if (at === 0) taxes = true;
      if (
        !settings.numbers.some(
          (one) =>
            one.placeId === tax.placeId &&
            one.effectiveFrom <= day &&
            (one.effectiveTo === null || one.effectiveTo > day),
        )
      ) {
        // A number that has ended or starts later is still this company's.
        if (
          at === 0 &&
          !settings.numbers.some((one) => one.placeId === tax.placeId)
        )
          elsewhere = true;
        add(
          `this company’s tax number for ${placeName(settings, tax.placeId)} on ${day}`,
        );
      }
      if (!settings.accounts) continue;
      const uses: TaxUse[] =
        Number(part.recoverablePercent) > 0
          ? ['collected', 'paid']
          : ['collected'];
      for (const use of uses) {
        const name = `${taxName(settings, tax.componentId)}, ${USE_WORDS[use]}`;
        const held = settings.accounts.filter(
          (one) => one.taxId === tax.componentId && one.taxUse === use,
        );
        if (!held.some((one) => one.currency === null))
          add(`an account for ${name}`);
        for (const one of held)
          if (!one.active)
            add(
              `an active account for ${name}${one.currency === null ? '' : `, bills in ${one.currency}`}: ${one.code} is switched off`,
            );
      }
    }
  }
  return {
    code: code.code,
    gaps: [...gaps].map(([what, now]) => ({ what, today: now })),
    starts:
      counting[0]!.effectiveFrom > today ? counting[0]!.effectiveFrom : null,
    elsewhere,
    taxes,
  };
}

/**
 * What stops a taxed bill of this company, said for each code, today and at
 * the start of every rate that is planned. Once one code can be used, a code
 * of a place where the company never had a tax number is not asked for: it
 * may simply not work there. A number that has ended or starts later is named. Empty when nothing is missing.
 */
export function stillMissing(settings: TaxSettings, today: string): string[] {
  const codes = settings.codes.flatMap(
    (code) => codeGaps(settings, code, today) ?? [],
  );
  if (codes.length === 0)
    return ['a tax code that is in use and has a tax in it'];
  const usable = (one: CodeGaps) =>
    one.taxes && one.starts === null && !one.gaps.some((gap) => gap.today);
  const works = codes.some(usable);
  const found = new Map<string, string[]>();
  for (const one of codes) {
    if (works && one.elsewhere) continue;
    for (const what of [
      ...(one.starts !== null && !works
        ? [`rates for the days before ${one.starts}: the first ones start then`]
        : []),
      ...one.gaps.map((gap) => gap.what),
    ])
      found.set(what, [...(found.get(what) ?? []), one.code]);
  }
  return [...found].map(
    ([what, names]) => `for tax code ${names.join(' and ')}: ${what}`,
  );
}

/* ------------------------------------------------------------ what is typed */

class Typed extends Error {}
const wrong = (sentence: string): never => {
  throw new Typed(sentence);
};
const text = (values: Values, name: string) => (values[name] ?? '').trim();
const need = (values: Values, name: string, sentence: string, most = 120) => {
  const value = text(values, name);
  return value === '' || value.length > most ? wrong(sentence) : value;
};
const day = (values: Values, name: string, what: string) => {
  const value = text(values, name);
  return isDay(value)
    ? value
    : wrong(`Enter ${what} as a full date, for example 2030-12-31.`);
};
const share = (value: string, sentence: string) =>
  /^\d{1,3}(?:\.\d{1,6})?$/u.test(value) && Number(value) <= 100
    ? value
    : wrong(sentence);

export function taxRows(values: Values): TaxTaxRow[] {
  const rows: TaxTaxRow[] = [];
  for (let at = 0; at < MOST_TAXES; at += 1) {
    if (values[`rate${String(at)}`] === undefined) break;
    const one = (name: string) => text(values, `${name}${String(at)}`);
    rows.push({
      tax: one('tax'),
      name: one('name'),
      place: one('place'),
      rate: one('rate'),
      back: one('back'),
      owed: one('owed'),
    });
  }
  return rows;
}
const EMPTY_ROW: TaxTaxRow = {
  tax: '',
  name: '',
  place: '',
  rate: '',
  back: '',
  owed: '',
};
const padded = (rows: readonly TaxTaxRow[], spare: number) =>
  [...rows, ...Array.from({ length: spare }, () => EMPTY_ROW)].slice(
    0,
    MOST_TAXES,
  );
const same = (left: string, right: string) =>
  left.trim().toLowerCase() === right.trim().toLowerCase();

const findCode = (settings: TaxSettings, code: string) =>
  settings.codes.find((one) => one.code === code);

/** The taxes typed on the rate form, each as the catalog takes it. */
function typedTaxes(settings: TaxSettings, values: Values) {
  const rows = taxRows(values).flatMap((row, at) =>
    Object.values(row).every((value) => value === '')
      ? []
      : [{ ...row, at: at + 1 }],
  );
  const none = values.untaxed === 'yes';
  if (none && rows.length > 0)
    return wrong(
      'You ticked “no tax” and also entered a tax. Take one of the two away.',
    );
  if (!none && rows.length === 0)
    return wrong(
      'Enter at least one tax with its rate, or tick “no tax” for a code that is for what is not taxed.',
    );
  const seen = new Set<string>();
  return rows.map(({ at, tax, name, place, rate, back, owed }) => {
    const row = `Tax ${String(at)}`;
    const known = settings.taxes.find((one) => one.componentId === tax);
    if (tax !== '' && !known)
      return wrong(`${row}: this tax is not in the list any more. Look again.`);
    if (known && (name !== '' || place !== ''))
      return wrong(
        `${row}: choose a tax from the list, or type the name and place of a new one, not both.`,
      );
    if (!known && name === '')
      return wrong(`${row}: choose a tax, or type the name of a new one.`);
    if (!known && !settings.places.some((one) => one.placeId === place))
      return wrong(`${row}: choose the place this tax belongs to.`);
    const label = known?.label ?? name;
    const placeId = known?.placeId ?? place;
    // Two taxes of one name in one place would charge the same tax twice.
    if (
      !known &&
      settings.taxes.some(
        (one) => one.placeId === placeId && same(one.label, label),
      )
    )
      return wrong(
        `${row}: ${label} is already a tax of ${placeName(settings, placeId)}. Choose it from the list.`,
      );
    const key = `${placeId} ${label.toLowerCase()}`;
    if (seen.has(key))
      return wrong(`${row}: ${label} is in this code twice. Take one out.`);
    seen.add(key);
    return {
      componentId: known?.componentId ?? `tax-${randomUUID()}`,
      jurisdictionId: placeId,
      label,
      ratePercent: share(
        rate,
        `${row}: enter the rate in percent, from 0 to 100, with a point and 6 decimals at most: 10 or 4.25.`,
      ),
      recoverablePercent: share(
        back,
        `${row}: enter how much of this tax you claim back on your own bills, in percent, from 0 to 100, with a point and 6 decimals at most. Enter 0 for nothing and 100 for all of it.`,
      ),
      ...(owed === 'yes' && { ownedByUs: true as const }),
    };
  });
}

interface Proposal {
  readonly action: TaxAction;
  readonly body: Readonly<Record<string, unknown>>;
}

/** One typed form as the catalog's own proposal, or a sentence. */
export function taxProposal(
  settings: TaxSettings,
  form: Exclude<TaxForm, 'account' | 'proof' | 'proofEnd'>,
  values: Values,
): Proposal {
  const number = () =>
    settings.numbers.find((one) => one.registrationId === values.number) ??
    wrong('This tax number is not in the list any more. Look again.');
  switch (form) {
    case 'code': {
      const typed = text(values, 'code').toUpperCase();
      if (!/^[A-Z0-9][A-Z0-9_-]{0,31}$/u.test(typed))
        return wrong(
          'Enter a short code of letters and digits, for example X1.',
        );
      const held = findCode(settings, typed);
      const again = values.again === 'yes';
      if (held && !again)
        return wrong(
          `There is already a tax code ${typed}. To change its rates, choose “Enter the rates again” beside it.`,
        );
      if (!held && again)
        return wrong('This tax code is not in the list any more. Look again.');
      return {
        action: 'putCode',
        body: {
          code: typed,
          label:
            held?.label ?? need(values, 'label', 'Enter a name for the code.'),
          active: held?.active ?? true,
          version: {
            effectiveFrom: day(values, 'from', 'the first day of these rates'),
            components: typedTaxes(settings, values),
          },
        },
      };
    }
    case 'codeName': {
      const held =
        findCode(settings, text(values, 'code')) ??
        wrong('This tax code is not in the list any more. Look again.');
      if (values.active !== 'yes' && values.active !== 'no')
        return wrong('Choose whether the code is in use.');
      return {
        action: 'putCode',
        body: {
          code: held.code,
          label: need(values, 'label', 'Enter a name for the code.'),
          active: values.active === 'yes',
        },
      };
    }
    case 'place':
      return {
        action: 'putPlace',
        body: {
          ...(text(values, 'place') && { placeId: text(values, 'place') }),
          label: need(values, 'label', 'Enter a name for the place.'),
        },
      };
    case 'taxName': {
      const tax =
        settings.taxes.find((one) => one.componentId === values.tax) ??
        wrong('This tax is not in the list any more. Look again.');
      const label = need(values, 'label', 'Enter the name of the tax.');
      if (
        settings.taxes.some(
          (one) =>
            one !== tax &&
            one.placeId === tax.placeId &&
            same(one.label, label),
        )
      )
        return wrong(
          `${placeName(settings, tax.placeId)} already has a tax named ${label}.`,
        );
      return {
        action: 'nameTax',
        body: { componentId: tax.componentId, label },
      };
    }
    case 'number': {
      if (!settings.places.some((one) => one.placeId === values.place))
        return wrong('Choose the place this number is for.');
      return {
        action: 'putRegistration',
        body: {
          companyId: settings.companyId,
          jurisdictionId: values.place,
          registrationNumber: need(
            values,
            'value',
            'Enter the tax number, 64 signs at most.',
            64,
          ),
          effectiveFrom: day(values, 'from', 'the first day of this number'),
        },
      };
    }
    case 'rule': {
      const kind = need(
        values,
        'kind',
        'Type the kind of line, for example the word your charges use.',
      );
      if (!settings.places.some((one) => one.placeId === values.place))
        return wrong('Choose the place this rule is for.');
      if (
        values.answer !== 'none' &&
        !settings.codes.some((one) => one.active && one.code === values.answer)
      )
        return wrong('Choose the tax code, or “no answer: the invoice waits”.');
      return {
        action: 'putRule',
        body: {
          companyId: settings.companyId,
          kind,
          placeId: values.place,
          effectiveFrom: day(values, 'from', 'the first day of this rule'),
          code: values.answer === 'none' ? null : values.answer,
        },
      };
    }
    case 'numberFix':
      return {
        action: 'correctNumber',
        body: {
          registrationId: number().registrationId,
          registrationNumber: need(
            values,
            'value',
            'Enter the tax number, 64 signs at most.',
            64,
          ),
        },
      };
    case 'numberEnd': {
      const held = number();
      const last = day(values, 'last', 'the last day of this number');
      if (last < held.effectiveFrom)
        return wrong(
          `The last day cannot be before the first one, ${held.effectiveFrom}.`,
        );
      return {
        action: 'putRegistration',
        body: {
          registrationId: held.registrationId,
          // The catalog keeps the first day that no longer counts.
          effectiveTo: dayAfter(last, 1),
        },
      };
    }
  }
}

/* --------------------------------------------------------- before the yes */

interface PutCode {
  readonly code: string;
  readonly label: string;
  readonly active: boolean;
  readonly version?: {
    readonly effectiveFrom: string;
    readonly components: readonly {
      readonly componentId: string;
      readonly jurisdictionId: string;
      readonly label: string;
      readonly ratePercent: string;
      readonly recoverablePercent: string;
      readonly ownedByUs?: true;
    }[];
  };
}
const NOTHING = '—';
const inUse = (active: boolean) => (active ? 'yes' : 'no');

/**
 * What a person confirms, worked out from the proposal the catalog stored and
 * from the settings read after it, never from what the form sent. A change by
 * somebody else in between refuses at the yes.
 */
export function reviewShown(
  settings: TaxSettings,
  reviewed: TaxReview,
  held: ShownProofs = NO_PROOFS,
): Omit<TaxReviewShown, 'hidden' | 'counts'> {
  const body = reviewed.proposal as Readonly<Record<string, string>>;
  const number = settings.numbers.find(
    (one) => one.registrationId === body.registrationId,
  );
  switch (reviewed.action) {
    case 'putCode': {
      const put = reviewed.proposal as unknown as PutCode;
      const held = findCode(settings, put.code);
      const rows: [string, string, string][] = [
        ['Tax code', held?.code ?? NOTHING, put.code],
        ['Name', held?.label ?? NOTHING, put.label],
        ['In use', held ? inUse(held.active) : NOTHING, inUse(put.active)],
      ];
      const { version } = put;
      if (!version)
        return {
          heading: `Tax code ${put.code}`,
          rows,
          notes: [
            'Its rates stay as they are.',
            ...(put.active
              ? []
              : ['A new bill with this code is refused from now on.']),
          ],
          outOfUse: [],
          yes: 'Yes, change the tax code',
        };
      const from = version.effectiveFrom;
      const before = held?.versions.find(
        (one) =>
          one.counts &&
          one.effectiveFrom <= from &&
          (one.until === null || one.until > from),
      );
      rows.push([
        'Rates on ' + from,
        before ? 'since ' + before.effectiveFrom : NOTHING,
        'new, from ' + from,
      ]);
      const named = new Map(
        [...(before?.components ?? []), ...version.components].map((part) => [
          part.componentId,
          part.label,
        ]),
      );
      for (const id of [...named.keys()].sort((left, right) =>
        named.get(left)!.localeCompare(named.get(right)!),
      )) {
        const was = before?.components.find((part) => part.componentId === id);
        const will = version.components.find((part) => part.componentId === id);
        rows.push([
          will
            ? `${will.label} (${placeName(settings, will.jurisdictionId)})`
            : taxName(settings, id),
          was ? rateWords(was) : NOTHING,
          will ? rateWords(will) : 'not in the code any more',
        ]);
      }
      if (version.components.length === 0)
        rows.push([
          'Tax',
          before ? versionWords(settings, before) : NOTHING,
          'no tax',
        ]);
      const stays = before && before.effectiveFrom < from;
      return {
        heading: held
          ? `New rates for tax code ${put.code}`
          : `New tax code ${put.code}`,
        rows,
        notes: [
          `These rates count on every day from ${from} until newer ones are entered.`,
          ...(version.components.some(({ ownedByUs }) => ownedByUs)
            ? [
                'A tax the company owes itself is on no supplier’s bill: a bill with this code is paid without it, and its entry books the tax as owed and, beside it, the share you claim back. The rest is part of the cost. No invoice of yours can carry this code. Whether it is owed, and how much may be claimed, is for your accountant to say.',
              ]
            : []),
          ...(stays
            ? [
                `The rates of ${before.effectiveFrom} still count up to and including ${dayAfter(from, -1)}.`,
              ]
            : []),
          ...(put.active
            ? []
            : ['This code is not in use, so no new bill can carry it.']),
        ],
        // A version that is not in the read settings is still named.
        outOfUse: (reviewed.replaces ?? []).map((gone) => {
          const version = held?.versions.find(
            (one) => one.version === gone.version,
          );
          return `The rates entered for ${gone.effectiveFrom}${version ? `: ${versionWords(settings, version)}` : ''}`;
        }),
        yes: 'Yes, enter these rates',
      };
    }
    case 'putRule':
      return ruleShown(
        settings,
        reviewed.proposal as Readonly<Record<string, string | null>>,
      );
    case 'putProof':
      return {
        heading: 'New proof: a customer without a tax',
        rows: [
          ['Customer', NOTHING, customerName(held, body.customerId!)],
          ['Not charged', NOTHING, taxName(settings, body.componentId!)],
          ['Number or paper', NOTHING, body.proof!],
          [
            'Counts',
            NOTHING,
            proofDays(body.effectiveFrom!, body.effectiveTo ?? null),
          ],
        ],
        notes: [
          'A bill to this customer with a date on these days is issued without this tax, and prints the number or paper as the reason.',
          PROOF_WORDS.issued,
        ],
        outOfUse: [],
        yes: 'Yes, enter this proof',
      };
    case 'endProof': {
      const proof = held.proofs.find((one) => one.proofId === body.proofId);
      const never = proof?.effectiveFrom === body.effectiveTo;
      return {
        heading: never ? 'Take back a proof' : 'Last day of a proof',
        rows: [
          [
            proof
              ? `“${proof.proof}”, ${customerName(held, proof.customerId)}, ${taxName(settings, proof.componentId)}`
              : NOTHING,
            proof ? proofDays(proof.effectiveFrom, proof.effectiveTo) : NOTHING,
            proofDays(proof?.effectiveFrom ?? NOTHING, body.effectiveTo!),
          ],
        ],
        notes: [
          never
            ? 'From now on every bill to this customer that is not issued yet bears this tax, whatever its date.'
            : `A bill dated after ${dayAfter(body.effectiveTo!, -1)} bears this tax again.`,
          PROOF_WORDS.issued,
          'This cannot be taken back. For later days, enter a new proof.',
        ],
        outOfUse: [],
        yes: never ? 'Yes, take it back' : 'Yes, enter the last day',
      };
    }
    case 'putPlace':
      return {
        heading: body.placeId ? 'Correct the name of a place' : 'New place',
        rows: [
          [
            'Place',
            body.placeId ? placeName(settings, body.placeId) : NOTHING,
            body.label!,
          ],
        ],
        notes: [],
        outOfUse: [],
        yes: body.placeId ? 'Yes, correct the name' : 'Yes, add the place',
      };
    case 'nameTax':
      return {
        heading: 'Correct the name of a tax',
        rows: [
          [
            'Tax',
            settings.taxes.find((one) => one.componentId === body.componentId)
              ?.label ?? NOTHING,
            body.label!,
          ],
        ],
        notes: [
          'Its rates stay as they are. Every tax code shows the new name.',
        ],
        outOfUse: [],
        yes: 'Yes, correct the name',
      };
    case 'correctNumber':
      return {
        heading: 'Correct a tax number',
        rows: [
          [
            `Tax number for ${number ? placeName(settings, number.placeId) : NOTHING}`,
            number?.registrationNumber ?? NOTHING,
            body.registrationNumber!,
          ],
        ],
        notes: ['Its days stay as they are.'],
        outOfUse: [],
        yes: 'Yes, correct the number',
      };
    case 'putRegistration':
      return body.registrationId
        ? {
            heading: 'End a tax number',
            rows: [
              [
                `${number?.registrationNumber ?? NOTHING}, ${number ? placeName(settings, number.placeId) : NOTHING}`,
                number
                  ? daysWords(number.effectiveFrom, number.effectiveTo)
                  : NOTHING,
                daysWords(number?.effectiveFrom ?? NOTHING, body.effectiveTo!),
              ],
            ],
            notes: ['A last day cannot be taken back.'],
            outOfUse: [],
            yes: 'Yes, end the number',
          }
        : {
            heading: 'New tax number',
            rows: [
              ['Place', NOTHING, placeName(settings, body.jurisdictionId!)],
              ['Tax number', NOTHING, body.registrationNumber!],
              ['Counts', NOTHING, daysWords(body.effectiveFrom!, null)],
            ],
            notes: [],
            outOfUse: [],
            yes: 'Yes, enter the number',
          };
  }
}

/** What one rule answers, in words. */
export const answerWords = (code: string | null) =>
  code ?? 'no answer: the invoice waits';

/** SALES-TAX-T4A: one rule beside what counts for it on that day now. */
function ruleShown(
  settings: TaxSettings,
  body: Readonly<Record<string, string | null>>,
): Omit<TaxReviewShown, 'hidden' | 'counts'> {
  const from = body.effectiveFrom!;
  const mine = settings.rules.filter(
    (one) => one.placeId === body.placeId && same(one.kind, body.kind!),
  );
  const before = mine.find(
    (one) =>
      one.counts &&
      one.effectiveFrom <= from &&
      (one.until === null || one.until > from),
  );
  const code = settings.codes.find((one) => one.code === body.code);
  return {
    heading: `Tax rule for “${body.kind!}” in ${placeName(settings, body.placeId!)}`,
    rows: [
      [
        `Tax code on ${from}`,
        before
          ? `${answerWords(before.code)}, since ${before.effectiveFrom}`
          : NOTHING,
        code ? `${code.code} (${code.label})` : answerWords(null),
      ],
    ],
    notes: [
      `This rule counts on every day from ${from} until a newer one is entered.`,
      'Issued invoices keep the code they have. A draft that was made under another rule is stopped when it is issued, and names both codes.',
    ],
    outOfUse: mine
      .filter((one) => one.counts && one.effectiveFrom >= from)
      .map(
        (one) =>
          `The rule entered for ${one.effectiveFrom}: ${answerWords(one.code)}`,
      ),
    yes: 'Yes, enter this rule',
  };
}

/* ------------------------------------------------- customers without a tax */

export const PROOF_WORDS = {
  issued:
    'Bills that are already issued stay as they are. To change one, void it and issue it again.',
  hidden: 'a customer you may not open',
  printed:
    'This text is printed on the customer’s own invoice as the reason. Write only what the customer may read.',
  everything:
    'A proof counts for everything sold to this customer on its days. One line cannot bear the tax all the same.',
  codes:
    'Keep the ordinary tax code on every line: a proof takes its tax away by itself when the invoice is issued. A code without tax would take the other taxes away as well.',
} as const;
export const customerName = (held: ShownProofs, id: string) =>
  held.names.get(id) ?? PROOF_WORDS.hidden;
/** The days of a proof; one taken back from its first day has none. */
export const proofDays = (from: string, until: string | null) =>
  until === from ? 'on no day: taken back' : daysWords(from, until);

/** The typed proof as the catalog takes it, or a sentence. */
export function proofProposal(
  settings: TaxSettings,
  held: readonly TaxProof[],
  customer: Pick<TaxCustomer, 'entityId' | 'recordId' | 'name'>,
  values: Values,
): Proposal {
  const { tax } = values;
  if (!settings.taxes.some((one) => one.componentId === tax))
    return wrong('Choose the tax this customer is not charged.');
  const proof = need(
    values,
    'proof',
    'Enter the number or paper, 200 signs at most. It is printed on the bill as the reason.',
    200,
  );
  // Refused here: a bill issued with it could never be printed.
  const sign = unprintableInPdf(proof);
  if (sign !== null)
    return wrong(
      `The printed invoice cannot show the character “${sign}”. Write it another way.`,
    );
  const from = day(values, 'from', 'the first day of this proof');
  const last =
    text(values, 'last') === ''
      ? null
      : day(values, 'last', 'the last day of this proof, or leave it empty,');
  if (last !== null && last < from)
    return wrong(`The last day cannot be before the first one, ${from}.`);
  // The catalog keeps the first day that no longer counts.
  const until = last === null ? null : dayAfter(last, 1);
  const other = held.find(
    (one) =>
      one.customerId === customer.recordId &&
      one.componentId === tax &&
      one.effectiveTo !== one.effectiveFrom &&
      (one.effectiveTo === null || one.effectiveTo > from) &&
      (until === null || until > one.effectiveFrom),
  );
  if (other)
    return wrong(
      `${customer.name} already has the proof “${other.proof}” for ${taxName(settings, tax!)}, ${daysWords(other.effectiveFrom, other.effectiveTo)}. Enter its last day first, or choose other days.`,
    );
  return {
    action: 'putProof',
    body: {
      companyId: settings.companyId,
      customerEntityId: customer.entityId,
      customerId: customer.recordId,
      componentId: tax,
      proof,
      effectiveFrom: from,
      ...(until !== null && { effectiveTo: until }),
    },
  };
}

/** A last day, or none at all: it never counted. */
export function proofEnding(
  settings: TaxSettings,
  proof: TaxProof,
  values: Values,
): Proposal {
  let effectiveTo = proof.effectiveFrom;
  if (values.how === 'last') {
    const last = day(values, 'last', 'the last day of this proof');
    if (last < proof.effectiveFrom)
      return wrong(
        `The last day cannot be before the first one, ${proof.effectiveFrom}. If it never counted, choose that.`,
      );
    effectiveTo = dayAfter(last, 1);
    if (proof.effectiveTo !== null && effectiveTo >= proof.effectiveTo)
      return wrong(
        `This proof already ends on ${dayAfter(proof.effectiveTo, -1)}. Enter an earlier day, or a new proof for later days.`,
      );
  } else if (values.how !== 'never')
    return wrong('Choose whether it has a last day or never counted.');
  return {
    action: 'endProof',
    body: {
      companyId: settings.companyId,
      proofId: proof.proofId,
      effectiveTo,
    },
  };
}

/* ------------------------------------------------------------ the account */

export interface TaxAccountInput {
  readonly recordId: string;
  readonly expectedRevision: number;
  readonly arguments: Values;
}

/** "Put account" (its own operation, right and yes) for one tax and one use. */
export function accountInput(
  settings: TaxSettings,
  company: Company,
  values: Values,
): TaxAccountInput {
  const { tax, use } = values;
  if (!settings.taxes.some((one) => one.componentId === tax))
    return wrong('This tax is not in the list any more. Look again.');
  if (use !== 'collected' && use !== 'paid')
    return wrong('Choose whether the account is for tax you collect or pay.');
  const code = need(values, 'account', 'Enter the account code.', 32);
  const label = need(values, 'label', 'Enter the name of the account.', 200);
  if (values.there !== 'yes' && values.there !== 'no')
    return wrong('Say whether the account is already in the books.');
  const known = values.there === 'yes';
  return {
    recordId: company.recordId,
    expectedRevision: company.revision,
    arguments: {
      code,
      kind: KIND[use],
      label,
      active: 'yes',
      expectedLabel: known ? label : '',
      expectedActive: known ? 'yes' : '',
      taxId: tax!,
      taxUse: use,
      expectedTaxAccount: values.seenAccount ?? '',
    },
  };
}

function accountShown(
  settings: TaxSettings,
  input: TaxAccountInput,
): Omit<TaxReviewShown, 'hidden' | 'counts'> {
  const args = input.arguments;
  const use = args.taxUse as TaxUse;
  const now = accountOf(settings, args.taxId!, use);
  const others = (settings.accounts ?? []).filter(
    (one) =>
      one.taxId === args.taxId && one.taxUse === use && one.currency !== null,
  );
  const known = args.expectedLabel !== '';
  return {
    heading: `Account for ${taxName(settings, args.taxId!)}, ${USE_WORDS[use]}`,
    rows: [
      [
        'Account',
        now ? `${now.code} ${now.label}` : NOTHING,
        `${args.code!} ${args.label!}`,
      ],
    ],
    notes: [
      known
        ? 'You said this account is already in the books of this company. It is only chosen for this tax, and refused if it is not there.'
        : `The account ${args.code!} is added to the books of this company, and chosen for this tax.`,
      'Bills that are already in the books stay on the account they used.',
      ...others.map(
        (one) =>
          `For bills in ${one.currency!}, ${one.code} ${one.label} counts instead${one.active ? '' : ', but it is switched off'}.`,
      ),
    ],
    outOfUse: [],
    yes: known
      ? 'Yes, choose this account'
      : 'Yes, add and choose this account',
  };
}

const ACCOUNT_REFUSALS: Readonly<Record<string, string>> = {
  'ledger.booksNotStarted': firstDayWords('firstDay.taxAccount', {
    setsUp: true,
  }),
  'ledger.accountKindFixed':
    'The account with this code is of another kind, so it cannot hold this tax. Choose another account code.',
  'ledger.staleRevision':
    'Somebody else changed the company after you looked at it. Look at it again, then confirm.',
  'ledger.originClaimRequired':
    'This account is booked only by the documents that move stock. Choose another account.',
};
const ledgerReason = (error: unknown) => {
  for (let at = error; at instanceof Error; at = at.cause) {
    const found = /\bledger\.[A-Za-z]+\b/u.exec(at.message)?.[0];
    if (found) return found;
  }
  return null;
};

/** The sentence for a refused change; anything else is not ours to explain. */
export function taxRefusal(error: unknown, args?: Values): string | null {
  if (error instanceof Typed) return error.message;
  if (
    error instanceof Error &&
    'reason' in error &&
    error.reason === 'tax.personRequired'
  )
    return TAX_WORDS.person;
  if (
    error instanceof Error &&
    error.name === 'TaxCatalogRefusal' &&
    'sentence' in error
  )
    return String(error.sentence);
  if (!args) return null;
  if (
    error instanceof Error &&
    /ConfirmationStale|ConfirmationGrant/u.test(error.name)
  )
    return 'The company or the application changed after you looked at it. Look at it again, then confirm.';
  const reason = ledgerReason(error);
  if (reason === 'ledger.priorChanged')
    return args.expectedLabel === ''
      ? `There is already an account ${args.code!} in the books of this company. Choose “It is already in the books” and type its name as it stands there, or take another code.`
      : `The books of this company have no active account ${args.code!} with the name “${args.label!}”. Check the code and the name, letter by letter.`;
  return (
    (reason && (ACCOUNT_REFUSALS[reason] ?? null)) ??
    ledgerRefusalSentence(error) ??
    (reason ? 'The account was not chosen: the books refused it.' : null)
  );
}

/* --------------------------------------------------------------- the page */

export interface TaxPageDeps {
  readonly screens: TaxSettingsScreens;
  readonly companies: readonly Company[];
  today(company: string): Promise<{
    readonly day: string;
    readonly own: boolean;
  }>;
  /** LOST-SAYS-1: the zone of a company's own calendar. */
  zone?(company: string): Promise<string | null>;
  /** SALES-TAX-T5: customers of these types by part of their name, first 25. */
  customers(
    types: readonly string[],
    search: string,
    company: string,
    /** Also those that are archived. */
    archived?: boolean,
  ): Promise<TaxCustomers>;
  /** The names of those of these customers this person may open. */
  customerNames(
    customers: readonly Pick<TaxCustomer, 'entityId' | 'recordId'>[],
    company: string,
  ): Promise<ReadonlyMap<string, string>>;
  /** One grant for exactly these inputs, or null when they may not. */
  accountReview(
    operationId: string,
    input: TaxAccountInput,
  ): Promise<string | null>;
  accountConfirm(
    operationId: string,
    input: TaxAccountInput,
    grant: string,
  ): Promise<boolean>;
}

const CARRIED = [
  'tax',
  'use',
  'account',
  'label',
  'there',
  'seenAccount',
] as const;

/** What a form starts from: the row it was opened on, nothing invented. */
function opened(
  settings: TaxSettings,
  form: Exclude<TaxForm, 'proof' | 'proofEnd'>,
  asked: Values,
): { values: Values; rows: readonly TaxTaxRow[] } | null {
  const none = { rows: [] as readonly TaxTaxRow[] };
  const number = settings.numbers.find(
    (one) => one.registrationId === asked.number,
  );
  switch (form) {
    case 'code': {
      if (!asked.code) return { values: {}, rows: padded([], 2) };
      const held = findCode(settings, asked.code);
      if (!held) return null;
      // The rates of today, or the first ones planned: what is corrected.
      const now =
        held.versions.find(
          (one) =>
            one.counts &&
            one.effectiveFrom <= (asked.today ?? '') &&
            (one.until === null || one.until > (asked.today ?? '')),
        ) ?? held.versions[0];
      return {
        values: {
          code: held.code,
          label: held.label,
          again: 'yes',
          seenVersion: String(held.versions[0]?.version ?? 0),
          ...(now && now.components.length === 0 && { untaxed: 'yes' }),
        },
        rows: padded(
          taxesByName(settings, now?.components ?? []).map((part) => ({
            ...EMPTY_ROW,
            tax: part.componentId,
            rate: percent(part.ratePercent).slice(0, -2),
            back: percent(part.recoverablePercent).slice(0, -2),
            owed: part.ownedByUs ? 'yes' : '',
          })),
          1,
        ),
      };
    }
    case 'codeName': {
      const held = findCode(settings, asked.code ?? '');
      return (
        (held && {
          ...none,
          values: {
            code: held.code,
            label: held.label,
            active: inUse(held.active),
          },
        }) ??
        null
      );
    }
    case 'place': {
      if (!asked.place) return { ...none, values: {} };
      const held = settings.places.find((one) => one.placeId === asked.place);
      return held
        ? { ...none, values: { place: held.placeId, label: held.label } }
        : null;
    }
    case 'taxName': {
      const held = settings.taxes.find((one) => one.componentId === asked.tax);
      return held
        ? { ...none, values: { tax: held.componentId, label: held.label } }
        : null;
    }
    case 'number':
      return { ...none, values: {} };
    case 'rule': {
      if (!asked.rule) return { ...none, values: {} };
      const held = settings.rules.find((one) => one.ruleId === asked.rule);
      return held
        ? {
            ...none,
            values: {
              kind: held.kind,
              place: held.placeId,
              answer: held.code ?? 'none',
              from: '',
            },
          }
        : null;
    }
    case 'numberFix':
      return number
        ? {
            ...none,
            values: {
              number: number.registrationId,
              value: number.registrationNumber,
            },
          }
        : null;
    case 'numberEnd':
      return number && number.effectiveTo === null
        ? { ...none, values: { number: number.registrationId } }
        : null;
    case 'account': {
      const { tax, use } = asked;
      if (
        !settings.accounts ||
        !settings.taxes.some((one) => one.componentId === tax) ||
        (use !== 'collected' && use !== 'paid')
      )
        return null;
      return {
        ...none,
        values: {
          tax: tax!,
          use,
          seenAccount: accountOf(settings, tax!, use)?.code ?? '',
        },
      };
    }
  }
}

/**
 * One request of the page. Every refusal of right answers alike, whatever was
 * asked, so a direct call tells a person without the right nothing.
 */
export async function taxSettingsPage(
  view: RequestRuntimeView,
  url: URL,
  deps: TaxPageDeps,
  submission: Values | null,
): Promise<TaxPage> {
  const { screens, companies } = deps;
  const standing = await screens.standing(
    view,
    companies.map((one) => one.recordId),
  );
  const mine = companies.filter((one) => standing.ready.includes(one.recordId));
  if (mine.length === 0)
    return { kind: standing.waiting.length > 0 ? 'waiting' : 'denied' };
  const asked = Object.fromEntries(url.searchParams) as Values;
  const chosen = submission?.company ?? asked.company ?? '';
  if (chosen === '' && mine.length > 1)
    return { kind: 'choose', companies: mine };
  const company =
    chosen === '' ? mine[0]! : mine.find((one) => one.recordId === chosen);
  if (!company)
    return {
      kind: standing.waiting.includes(chosen) ? 'waiting' : 'denied',
    };
  const { day: today, own: ownDay } = await deps.today(company.recordId);
  const unsaid = booksUnsaid(await screens.firstDay(view, company.recordId));
  const settingsNow = async (): Promise<TaxSettings> => {
    const settings = await screens.readSettings(view, company.recordId);
    return unsaid ? { ...settings, accounts: null } : settings;
  };
  const base = async (alert: string | null = null): Promise<Base> => ({
    company,
    companies: mine,
    allCompanies: standing.allCompanies,
    settings: await settingsNow(),
    booksUnsaid: unsaid,
    today,
    ownDay,
    zone: (await deps.zone?.(company.recordId)) ?? null,
    principalId: view.principalId,
    alert,
  });
  const form = (submission?.taxForm ?? asked.form) as TaxForm | undefined;
  /** The proofs of these customers, or of all, with the names one may read. */
  const proofsOf = async (
    customers: readonly string[] | null,
    search = '',
    more = false,
  ): Promise<ShownProofs> => {
    const read = await screens.readProofs(view, company.recordId, customers);
    const named = new Map(
      read.proofs.map((one) => [
        one.customerId,
        { entityId: one.customerEntityId, recordId: one.customerId },
      ]),
    );
    return {
      ...read,
      search,
      more,
      names: await deps.customerNames([...named.values()], company.recordId),
    };
  };
  const shownProofs = async () => {
    const search = submission ? '' : text(asked, 'proofsOf').slice(0, 64);
    if (search === '') return proofsOf(null);
    const { customerTypes } = await screens.readProofs(
      view,
      company.recordId,
      [],
    );
    const { found, more } = await deps.customers(
      customerTypes,
      search,
      company.recordId,
      true,
    );
    return proofsOf(
      found.map((one) => one.recordId),
      search,
      more,
    );
  };
  const main = async (alert: string | null = null): Promise<TaxPage> => ({
    ...(await base(alert)),
    kind: 'main',
    choosesAccount: screens.putAccount(view) !== null,
    proofs: await shownProofs(),
    saved: alert === null && asked.saved === 'yes',
    status: alert === null ? 200 : 409,
  });
  if (form === undefined) return submission ? { kind: 'denied' } : main();
  if (!TAX_FORMS.includes(form) || (SHARED.has(form) && !standing.allCompanies))
    return { kind: 'denied' };
  const operationId = screens.putAccount(view);
  if (form === 'account' && unsaid)
    return main(firstDayWords('firstDay.taxAccount', null));
  if (form === 'account' && operationId === null)
    return main(TAX_WORDS.noAccount);

  if (
    (form === 'proof' || form === 'proofEnd') &&
    submission?.taxStep !== 'confirm'
  ) {
    const values = submission ?? asked;
    const page = async (
      alert: string | null,
      rest: Partial<Extract<TaxPage, { kind: 'form' }>>,
    ): Promise<TaxPage> => ({
      ...(await base(alert)),
      rows: [],
      ...rest,
      kind: 'form',
      form,
      values,
      status: alert === null ? 200 : 422,
    });
    const look = async (
      { action, body }: Proposal,
      customer: string,
    ): Promise<TaxPage> => {
      const reviewed = await screens.review(
        view,
        action,
        body,
        company.recordId,
      );
      // Read after the review: a change since then refuses the yes.
      const at = await base();
      const held = await proofsOf([customer]);
      return {
        ...at,
        kind: 'review',
        shown: {
          ...reviewShown(at.settings, reviewed, {
            ...held,
            names: await deps.customerNames(
              [
                {
                  entityId: String(
                    body.customerEntityId ??
                      held.proofs[0]?.customerEntityId ??
                      '',
                  ),
                  recordId: customer,
                },
              ],
              company.recordId,
            ),
          }),
          counts: `For ${company.label} only.`,
          hidden: {
            taxForm: form,
            reviewId: reviewed.reviewId,
            digest: reviewed.digest,
            action: reviewed.action,
          },
        },
      };
    };
    if (form === 'proofEnd') {
      const held = await (isRecordId(values.customer)
        ? proofsOf([values.customer!])
        : proofsOf([]));
      const proof = held.proofs.find(
        (one) =>
          one.proofId === values.held && one.effectiveTo !== one.effectiveFrom,
      );
      if (!proof)
        return main('This is not in the list any more. Look at it again.');
      const ending = { proof, name: customerName(held, proof.customerId) };
      if (submission?.taxStep !== 'review') return page(null, { ending });
      try {
        const { settings } = await base();
        return await look(
          proofEnding(settings, proof, values),
          proof.customerId,
        );
      } catch (error) {
        const sentence = taxRefusal(error);
        if (sentence === null) throw error;
        return page(sentence, { ending });
      }
    }
    const { customerTypes } = await screens.readProofs(
      view,
      company.recordId,
      [],
    );
    const search = text(values, 'find').slice(0, 64);
    const customers = await deps.customers(
      customerTypes,
      search,
      company.recordId,
    );
    // The one chosen before stays a choice when another name is looked for.
    const [entityId = '', recordId = ''] = (values.customer ?? '').split('|');
    let chosen = customers.found.find((one) => one.recordId === recordId);
    if (!chosen && customerTypes.includes(entityId) && isRecordId(recordId)) {
      const name = (
        await deps.customerNames([{ entityId, recordId }], company.recordId)
      ).get(recordId);
      if (name !== undefined) chosen = { entityId, recordId, name, detail: '' };
    }
    const choices = {
      customers: {
        ...customers,
        found:
          chosen && !customers.found.includes(chosen)
            ? [chosen, ...customers.found]
            : customers.found,
      },
    };
    if (submission?.taxStep !== 'review') return page(null, choices);
    try {
      if (!chosen) return wrong('Choose the customer. “Find” looks by name.');
      const { settings } = await base();
      const { proofs } = await screens.readProofs(view, company.recordId, [
        chosen.recordId,
      ]);
      return await look(
        proofProposal(settings, proofs, chosen, values),
        chosen.recordId,
      );
    } catch (error) {
      const sentence = taxRefusal(error);
      if (sentence === null) throw error;
      return page(sentence, choices);
    }
  }

  if (!submission) {
    if (form === 'proof' || form === 'proofEnd') return { kind: 'denied' };
    const at = await base();
    const start = opened(at.settings, form, { ...asked, today });
    return start
      ? { ...at, ...start, kind: 'form', form, status: 200 }
      : main('This is not in the list any more. Look at it again.');
  }

  const step = submission.taxStep;
  const again = async (alert: string | null): Promise<TaxPage> => ({
    ...(await base(alert)),
    kind: 'form',
    form,
    values: submission,
    rows: padded(taxRows(submission), step === 'more' ? 2 : 0),
    status: alert === null ? 200 : 422,
  });
  const done = {
    kind: 'go' as const,
    location: taxHref({ company: company.recordId, saved: 'yes' }),
  };
  if (step === 'more' && form === 'code') return again(null);

  if (form === 'account') {
    let input: TaxAccountInput | undefined;
    try {
      const at = await base();
      if (!at.settings.accounts) return { kind: 'denied' };
      input = accountInput(at.settings, company, submission);
      if (step === 'confirm') {
        screens.requirePerson(view);
        return (await deps.accountConfirm(
          operationId!,
          input,
          submission.grant ?? '',
        ))
          ? done
          : main('The account was not chosen. Look at it again, then confirm.');
      }
      if (step !== 'review') return { kind: 'denied' };
      const grant = await deps.accountReview(operationId!, input);
      if (grant === null) return { kind: 'denied' };
      const now = accountOf(
        at.settings,
        input.arguments.taxId!,
        input.arguments.taxUse as TaxUse,
      );
      if ((now?.code ?? '') !== input.arguments.expectedTaxAccount)
        return main(
          ledgerRefusalSentence(new Error('ledger.taxAccountChanged')),
        );
      return {
        ...at,
        kind: 'review',
        shown: {
          ...accountShown(at.settings, input),
          counts: `For ${company.label} only.`,
          hidden: {
            taxForm: form,
            grant,
            ...Object.fromEntries(
              CARRIED.map((name) => [name, submission[name] ?? '']),
            ),
          },
        },
      };
    } catch (error) {
      const sentence = taxRefusal(error, input?.arguments);
      if (sentence === null) throw error;
      return ledgerReason(error) === 'ledger.taxAccountChanged'
        ? main(sentence)
        : again(sentence);
    }
  }

  if (step === 'confirm') {
    const { reviewId = '', digest = '', action = '' } = submission;
    try {
      await screens.confirm(
        view,
        { reviewId, digest, action: action as TaxAction, proposal: {} },
        company.recordId,
      );
      return done;
    } catch (error) {
      const sentence = taxRefusal(error);
      if (sentence === null) throw error;
      return main(sentence);
    }
  }
  if (step !== 'review' || form === 'proof' || form === 'proofEnd')
    return { kind: 'denied' };
  try {
    const { settings } = await base();
    const { action, body } = taxProposal(settings, form, submission);
    const reviewed = await screens.review(view, action, body, company.recordId);
    // Read after the review: a change since then refuses the yes.
    const at = await base();
    const seen = submission.seenVersion;
    const newest = findCode(at.settings, text(submission, 'code'))?.versions[0]
      ?.version;
    const shown = reviewShown(at.settings, reviewed);
    return {
      ...at,
      kind: 'review',
      shown: {
        ...shown,
        counts: SHARED.has(form)
          ? `For all your companies: ${companies.map((one) => one.label).join(', ')}.`
          : `For ${company.label} only.`,
        notes: [
          ...(form === 'code' &&
          seen !== undefined &&
          newest !== undefined &&
          seen !== String(newest)
            ? [TAX_WORDS.changed]
            : []),
          ...shown.notes,
        ],
        hidden: {
          taxForm: form,
          reviewId: reviewed.reviewId,
          digest: reviewed.digest,
          action: reviewed.action,
        },
      },
    };
  } catch (error) {
    const sentence = taxRefusal(error);
    if (sentence === null) throw error;
    return again(sentence);
  }
}
