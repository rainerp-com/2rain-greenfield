/**
 * PAY-ONLINE-1: the written contract of a service that takes payments, and the one
 * reader of it. A service is a DECLARATION: its hosts and calls (as
 * `connector-transport.ts` has them), how it signs a message, and which of its fields
 * means what. Nothing here or behind it asks which service it is.
 *
 * What a service must be able to answer:
 *   open     a page of its own for one amount, under a key that never makes a second one
 *   byKey    what became of that page, when the answer to `open` was lost
 *   page     what became of a page: open, closed, and every payment made on it
 *   payment  one payment by its own reference
 *   end      closes a page; "already paid" is an answer, not a failure
 *   payouts  which payouts it made since a day, by their references, all of them
 *   payout   one payout with every part of it: payments, returns, charges, each with its fee
 *
 * A message from outside only says "ask". Of it is kept: its number, what kind it is,
 * which page or payment it is about, the account, whether it is a trial, and the amount
 * where it names one, so that the service's own answer can be held against it. Names,
 * addresses, numbers of cards and free words are never read into anything that is kept.
 *
 * No declaration ships. The live transport refuses a call as today.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

import type {
  ConnectorConnection,
  ConnectorResponse,
  ConnectorTransport,
  ConnectorTransportDefinition,
} from './connector-transport.js';

/** A place in a JSON document: names and list positions, parted by dots. */
export type Place = string;
type Json = Readonly<Record<string, unknown>>;

export type PaymentTime = 'seconds' | 'milliseconds' | 'iso';
/** `minor`: whole cents. `decimal`: 12.50, as a text or a number. */
export type PaymentAmount = 'minor' | 'decimal';

export interface PaymentCall {
  /** An operation of `transport`. */
  readonly operation: string;
  /**
   * What is sent, as the service names it. A value that is one of `$amount`,
   * `$currency`, `$words`, `$key`, `$until` or `$reference` is filled in; any other
   * is sent as it stands.
   */
  readonly body?: Json;
  readonly query?: Readonly<Record<string, string>>;
  readonly path?: Readonly<Record<string, string>>;
}

export interface PaymentServiceDeclaration {
  readonly transport: ConnectorTransportDefinition;
  /** Hosts its pages stand on. A page anywhere else is refused and never shown. */
  readonly pageHosts: readonly string[];
  readonly amount: PaymentAmount;
  readonly time: PaymentTime;
  /** What each of its references looks like. */
  readonly reference: RegExp;
  /** The longest a page may stay open there, in days. */
  readonly longestDays: number;
  readonly signature: {
    readonly hash: 'sha256' | 'sha512';
    readonly encoding: 'hex' | 'base64';
    readonly header: string;
    /** How the header is written, with `{time}` and `{signature}` in it. */
    readonly written: string;
    /** The header of the time, where it does not stand in the other one. */
    readonly timeHeader?: string;
    readonly time: PaymentTime;
    /** What is signed before the bytes themselves; it holds `{time}`. */
    readonly before: string;
  };
  readonly message: {
    readonly number: Place;
    readonly kind: Place;
    /** Its words for what happened. Any other word is `other`. */
    readonly kinds: Readonly<Record<string, 'paid' | 'cameBack' | 'payout'>>;
    /** Whether the reference it names is that of the page or of the payment. Of the payment:
     * then `payment.page` has to be there (`paymentServices` refuses it otherwise). */
    readonly about: 'page' | 'payment';
    readonly reference: Place;
    readonly account: Place;
    readonly trial: PaymentFlag;
    readonly amount?: Place;
    readonly currency?: Place;
  };
  readonly calls: {
    readonly open: PaymentCall;
    readonly byKey: PaymentCall;
    readonly page: PaymentCall;
    readonly payment: PaymentCall;
    readonly end: PaymentCall;
    /** `$since` is a moment, as the service writes one. */
    readonly payouts: PaymentCall;
    readonly payout: PaymentCall;
  };
  readonly page: {
    /** Where the page stands in the answer to `byKey`, if it is a list there. */
    readonly found: Place;
    readonly reference: Place;
    readonly address: Place;
    readonly state: Place;
    readonly states: Readonly<Record<string, 'open' | 'closed' | 'paid'>>;
    readonly account: Place;
    readonly trial: PaymentFlag;
    /** The payments made on it: a list, or one, or nothing. */
    readonly payments: Place;
  };
  readonly payment: {
    readonly reference: Place;
    readonly state: Place;
    readonly states: Readonly<Record<string, 'taken' | 'pending' | 'failed'>>;
    readonly amount: Place;
    readonly currency: Place;
    readonly at: Place;
    readonly account: Place;
    readonly trial: PaymentFlag;
    readonly fee?: Place;
    /** What went back to the payer until now: each return by its reference, before what the
     * service keeps for it, the oldest first. Not there: nothing. */
    readonly returns: {
      readonly listed: Place;
      readonly reference: Place;
      readonly amount: Place;
    };
    /** The page it was paid on, where a payment says it. */
    readonly page?: Place;
  };
  readonly payout: {
    /** In the answer to `payouts`: the list, the reference in each, and what says that
     * there are more than it shows. */
    readonly listed: Place;
    readonly more?: Place;
    readonly reference: Place;
    readonly state: Place;
    readonly states: Readonly<Record<string, 'sent' | 'pending' | 'failed'>>;
    /** What arrives; below zero where it takes money back. */
    readonly net: Place;
    readonly currency: Place;
    readonly at: Place;
    readonly account: Place;
    readonly trial: PaymentFlag;
    readonly parts: Place;
    readonly part: {
      readonly kind: Place;
      /** Its words. Any other is `other`, and the payout waits for a person. */
      readonly kinds: Readonly<Record<string, PayoutPartKind>>;
      /** The payment, the return or the charge. */
      readonly reference: Place;
      /** The payment a return is of. */
      readonly of?: Place;
      /** Before the fee. Its sign is read off the kind, not off the service. */
      readonly gross: Place;
      readonly fee: Place;
    };
  };
}
/** `charge`: a cost that is of no payment. `held`: money the service keeps for now. */
export type PayoutPartKind = 'payment' | 'return' | 'charge' | 'held' | 'other';
export interface PaymentFlag {
  readonly place: Place;
  /** The value that says: a trial, no money; and the one that says: real. Any
   * other is no answer. */
  readonly trial: string | boolean;
  readonly real: string | boolean;
}

export type PaymentServiceErrorCode =
  | 'pay.signature'
  | 'pay.message'
  | 'pay.answer'
  | 'pay.page'
  | 'pay.amount'
  | 'pay.refused'
  | 'pay.away';
/** A code only: never a value of the service, an address or a key. */
export class PaymentServiceError extends Error {
  override name = 'PaymentServiceError';
  constructor(readonly code: PaymentServiceErrorCode) {
    super(code);
  }
}
const refuse = (code: PaymentServiceErrorCode): never => {
  throw new PaymentServiceError(code);
};

/** Digits after the point of a currency; null for one the books do not know. */
export type PlacesOf = (currency: string) => number | null;

const NAMES = /^[A-Za-z0-9_-]{1,64}$/u;
export function at(document: unknown, place: Place): unknown {
  if (place === '') return document;
  let found = document;
  for (const name of place.split('.')) {
    if (!NAMES.test(name)) return undefined;
    if (Array.isArray(found))
      found = /^\d{1,4}$/u.test(name) ? found[Number(name)] : undefined;
    else if (
      found !== null &&
      typeof found === 'object' &&
      Object.hasOwn(found, name)
    )
      found = (found as Json)[name];
    else return undefined;
  }
  return found;
}
/** A plain text of at most 200 printable signs. */
const text = (value: unknown, code: PaymentServiceErrorCode): string =>
  typeof value === 'string' && /^[\x21-\x7e]{1,200}$/u.test(value)
    ? value
    : typeof value === 'number' && Number.isSafeInteger(value)
      ? String(value)
      : refuse(code);
const referenceOf = (
  { reference }: PaymentServiceDeclaration,
  value: unknown,
  code: PaymentServiceErrorCode,
): string => {
  const found = text(value, code);
  return reference.test(found) ? found : refuse(code);
};
const trialOf = (
  flag: PaymentFlag,
  document: unknown,
  code: PaymentServiceErrorCode,
): boolean => {
  const value = at(document, flag.place);
  return value === flag.trial
    ? true
    : value === flag.real
      ? false
      : refuse(code);
};
const currencyOf = (value: unknown, code: PaymentServiceErrorCode): string => {
  const found = typeof value === 'string' ? value.toUpperCase() : '';
  return /^[A-Z]{3}$/u.test(found) ? found : refuse(code);
};

/** Whole minor units of an amount as the service writes it. Never rounded. */
export function minorOf(
  value: unknown,
  written: PaymentAmount,
  places: number,
): bigint {
  const said =
    typeof value === 'number' && Number.isFinite(value)
      ? String(value)
      : typeof value === 'string'
        ? value
        : '';
  const [, whole, part = ''] = /^(\d{1,15})(?:\.(\d{1,6}))?$/u.exec(said) ?? [];
  if (whole === undefined) return refuse('pay.amount');
  if (written === 'minor')
    return part === '' ? BigInt(whole) : refuse('pay.amount');
  const cut = part.replace(/0+$/u, '');
  if (cut.length > places) return refuse('pay.amount');
  return BigInt(whole + cut.padEnd(places, '0'));
}
/** The same where it may be below zero. */
const signedMinorOf = (
  value: unknown,
  written: PaymentAmount,
  places: number,
): bigint => {
  const said = typeof value === 'number' ? String(value) : value;
  return typeof said === 'string' && said.startsWith('-')
    ? -minorOf(said.slice(1), written, places)
    : minorOf(said, written, places);
};
const size = (units: bigint) => (units < 0n ? -units : units);
export function amountFor(
  minor: bigint,
  written: PaymentAmount,
  places: number,
): string {
  if (written === 'minor' || places === 0) return minor.toString();
  const digits = minor.toString().padStart(places + 1, '0');
  return `${digits.slice(0, -places)}.${digits.slice(-places)}`;
}
const momentOf = (
  value: unknown,
  written: PaymentTime,
  code: PaymentServiceErrorCode,
): Date => {
  const said = typeof value === 'number' ? String(value) : value;
  if (typeof said !== 'string') return refuse(code);
  const time =
    written === 'iso'
      ? /^\d{4}-\d{2}-\d{2}T[0-9:.]{5,12}(?:Z|[+-]\d{2}:\d{2})$/u.test(said)
        ? Date.parse(said)
        : Number.NaN
      : /^\d{1,14}$/u.test(said)
        ? Number(said) * (written === 'seconds' ? 1000 : 1)
        : Number.NaN;
  const moment = new Date(time);
  return Number.isNaN(moment.getTime()) ? refuse(code) : moment;
};
const written = (moment: Date, as: PaymentTime): string =>
  as === 'iso'
    ? moment.toISOString()
    : String(
        as === 'seconds'
          ? Math.floor(moment.getTime() / 1000)
          : moment.getTime(),
      );

// ---------------------------------------------------------------------------
// A message from outside.
// ---------------------------------------------------------------------------
export const MESSAGE_BYTES = 65_536;
export const MESSAGE_AGE_MS = 5 * 60_000;

export interface PaymentMessage {
  readonly number: string;
  readonly digest: string;
  /** What is kept of it, and nothing else. */
  readonly kept: {
    readonly kind: 'paid' | 'cameBack' | 'payout' | 'other';
    readonly about: 'page' | 'payment';
    readonly reference: string | null;
    readonly account: string | null;
    readonly trial: boolean;
    /** Minor units as a text, where the message names an amount. */
    readonly amount?: string;
    readonly currency?: string;
  };
}

const escaped = (words: string) =>
  words.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);
/** The time and the signature as the headers have them, or null. */
function signedWith(
  { signature }: PaymentServiceDeclaration,
  headers: Readonly<Record<string, string | undefined>>,
): { readonly time: string; readonly signature: string } | null {
  const header = headers[signature.header.toLowerCase()];
  if (header === undefined || header.length > 1_024) return null;
  const shape = escaped(signature.written)
    .replace(String.raw`\{time\}`, '(?<time>[0-9A-Za-z:.+-]{1,40})')
    .replace(String.raw`\{signature\}`, '(?<signature>[0-9A-Za-z+/=]{1,200})');
  const found = new RegExp(`^${shape}$`, 'u').exec(header)?.groups;
  const time =
    signature.timeHeader === undefined
      ? found?.time
      : headers[signature.timeHeader.toLowerCase()];
  return found?.signature === undefined ||
    time === undefined ||
    time.length > 40
    ? null
    : { time, signature: found.signature };
}
const macOf = (
  { signature }: PaymentServiceDeclaration,
  key: string,
  time: string,
  body: Uint8Array,
) =>
  createHmac(signature.hash, key)
    .update(signature.before.replace('{time}', time))
    .update(body)
    .digest();

/** Whether these bytes were signed with this key just now. Reads nothing of them. */
export function messageIsSigned(
  service: PaymentServiceDeclaration,
  key: string,
  headers: Readonly<Record<string, string | undefined>>,
  body: Uint8Array,
  now: number,
): boolean {
  if (body.length === 0 || body.length > MESSAGE_BYTES) return false;
  const said = signedWith(service, headers);
  // The work is the same whether or not the headers are there.
  const expected = macOf(service, key, said?.time ?? '0', body);
  if (!said) return false;
  const given = Buffer.from(said.signature, service.signature.encoding);
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return false;
  try {
    const sent = momentOf(said.time, service.signature.time, 'pay.signature');
    return Math.abs(now - sent.getTime()) <= MESSAGE_AGE_MS;
  } catch {
    return false;
  }
}

/** Reads a message whose signature was checked. */
export function readMessage(
  service: PaymentServiceDeclaration,
  body: Uint8Array,
  placesOf: PlacesOf,
): PaymentMessage {
  const { message } = service;
  let document: unknown;
  try {
    document = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(body),
    );
  } catch {
    return refuse('pay.message');
  }
  const number = text(at(document, message.number), 'pay.message');
  const word = at(document, message.kind);
  const kind =
    typeof word === 'string' && Object.hasOwn(message.kinds, word)
      ? message.kinds[word]!
      : 'other';
  const digest = createHash('sha256').update(body).digest('hex');
  if (kind === 'other')
    return {
      number,
      digest,
      kept: {
        kind,
        about: message.about,
        reference: null,
        account: null,
        trial: false,
      },
    };
  const amount = message.amount && at(document, message.amount);
  const currency = message.currency && at(document, message.currency);
  let said = {};
  if (amount !== undefined && currency !== undefined) {
    const named = currencyOf(currency, 'pay.message');
    const places = placesOf(named);
    said = {
      currency: named,
      ...(places !== null && {
        amount: minorOf(amount, service.amount, places).toString(),
      }),
    };
  }
  return {
    number,
    digest,
    kept: {
      kind,
      about: message.about,
      reference: referenceOf(
        service,
        at(document, message.reference),
        'pay.message',
      ),
      account: text(at(document, message.account), 'pay.message'),
      trial: trialOf(message.trial, document, 'pay.message'),
      ...said,
    },
  };
}

// ---------------------------------------------------------------------------
// The calls.
// ---------------------------------------------------------------------------
export interface PaymentTaken {
  readonly reference: string;
  /** `failed` never was money; `pending` is asked again. */
  readonly state: 'taken' | 'pending' | 'failed';
  readonly amount: string;
  readonly currency: string;
  readonly at: string;
  readonly account: string;
  readonly trial: boolean;
  readonly fee: string | null;
  /** What of it went back until now, each time apart. */
  readonly returns: readonly {
    readonly reference: string;
    readonly amount: string;
  }[];
  readonly page: string | null;
}
export interface PaymentPage {
  readonly reference: string;
  readonly address: string;
  readonly state: 'open' | 'closed' | 'paid';
  readonly account: string;
  readonly trial: boolean;
  readonly payments: readonly PaymentTaken[];
}
export interface PayoutPart {
  readonly kind: PayoutPartKind;
  readonly reference: string;
  readonly of: string | null;
  /** Minor units: a payment above zero, anything taken off below. */
  readonly gross: string;
  /** What the service kept of it; below zero where it gave a fee back. */
  readonly fee: string;
}
export interface PaymentPayout {
  readonly reference: string;
  readonly state: 'sent' | 'pending' | 'failed';
  readonly net: string;
  readonly currency: string;
  readonly at: string;
  readonly account: string;
  readonly trial: boolean;
  readonly parts: readonly PayoutPart[];
}
export interface PaymentAsked {
  /** Minor units. */
  readonly amount: string;
  readonly currency: string;
  /** What the payer reads there: the company and the number of the paper. */
  readonly words: string;
  readonly key: string;
  readonly until: string;
}

export interface PaymentService {
  readonly connectorId: string;
  open(asked: PaymentAsked): Promise<PaymentPage>;
  byKey(key: string): Promise<PaymentPage | null>;
  page(reference: string): Promise<PaymentPage | null>;
  payment(reference: string): Promise<PaymentTaken | null>;
  /** What the page is after it; null: the service does not know it. */
  end(reference: string): Promise<PaymentPage | null>;
  payouts(since: string): Promise<readonly string[]>;
  payout(reference: string): Promise<PaymentPayout | null>;
}

/** More parts than this in one payout are not read: it says so and waits. */
const PARTS_MOST = 5_000;
const listOf = (value: unknown): readonly unknown[] =>
  value === undefined || value === null
    ? []
    : Array.isArray(value)
      ? value
      : [value];

export function paymentService(options: {
  readonly service: PaymentServiceDeclaration;
  readonly transport: ConnectorTransport;
  readonly connection: ConnectorConnection;
  readonly correlationId: string;
  readonly placesOf: PlacesOf;
}): PaymentService {
  const { service, transport, connection, correlationId, placesOf } = options;
  const places = (currency: string) =>
    placesOf(currency) ?? refuse('pay.amount');

  const fill = (
    value: unknown,
    given: Readonly<Record<string, unknown>>,
  ): unknown =>
    typeof value === 'string' && value.startsWith('$')
      ? (given[value.slice(1)] ?? refuse('pay.answer'))
      : Array.isArray(value)
        ? value.map((one) => fill(one, given))
        : value !== null && typeof value === 'object'
          ? Object.fromEntries(
              Object.entries(value).map(([name, one]) => [
                name,
                fill(one, given),
              ]),
            )
          : value;
  const flat = (
    values: Readonly<Record<string, string>> | undefined,
    given: Readonly<Record<string, unknown>>,
  ) =>
    values &&
    Object.fromEntries(
      Object.entries(values).map(([name, one]) => [
        name,
        String(fill(one, given)),
      ]),
    );
  /** The answer as JSON; null where the service says there is no such thing. */
  const call = async (
    { operation, body, query, path }: PaymentCall,
    given: Readonly<Record<string, unknown>>,
  ): Promise<unknown> => {
    const form = service.transport.operations[operation]?.encoding === 'form';
    let answer: ConnectorResponse;
    try {
      answer = await transport.send(service.transport, {
        operationId: operation,
        correlationId,
        connection,
        ...(query && { query: flat(query, given)! }),
        ...(path && { pathParams: flat(path, given)! }),
        ...(body &&
          (form
            ? { form: flat(body as Record<string, string>, given)! }
            : { body: JSON.stringify(fill(body, given)) })),
      });
    } catch {
      return refuse('pay.away');
    }
    if (answer.status === 404 || answer.status === 410) return null;
    // Too many asked, or its own trouble: later. Anything else is a no.
    if (answer.status === 429 || answer.status >= 500)
      return refuse('pay.away');
    if (answer.status < 200 || answer.status > 299)
      return refuse('pay.refused');
    try {
      return JSON.parse(answer.body) as unknown;
    } catch {
      return refuse('pay.answer');
    }
  };

  const paymentOf = (document: unknown): PaymentTaken => {
    const { payment } = service;
    const currency = currencyOf(at(document, payment.currency), 'pay.answer');
    const state = at(document, payment.state);
    const fee = payment.fee && at(document, payment.fee);
    const page = payment.page && at(document, payment.page);
    const amount = minorOf(
      at(document, payment.amount),
      service.amount,
      places(currency),
    );
    const returns = listOf(at(document, payment.returns.listed)).map((one) => ({
      reference: referenceOf(
        service,
        at(one, payment.returns.reference),
        'pay.answer',
      ),
      amount: minorOf(
        at(one, payment.returns.amount),
        service.amount,
        places(currency),
      ),
    }));
    // Nothing is no payment and no return; no more goes back than came, and each once.
    if (
      amount === 0n ||
      returns.some((one) => one.amount === 0n) ||
      returns.reduce((sum, one) => sum + one.amount, 0n) > amount ||
      new Set(returns.map(({ reference }) => reference)).size !== returns.length
    )
      return refuse('pay.answer');
    return {
      reference: referenceOf(
        service,
        at(document, payment.reference),
        'pay.answer',
      ),
      state:
        typeof state === 'string' && Object.hasOwn(payment.states, state)
          ? payment.states[state]!
          : refuse('pay.answer'),
      amount: amount.toString(),
      currency,
      at: momentOf(
        at(document, payment.at),
        service.time,
        'pay.answer',
      ).toISOString(),
      account: text(at(document, payment.account), 'pay.answer'),
      trial: trialOf(payment.trial, document, 'pay.answer'),
      fee:
        fee === undefined || fee === null
          ? null
          : minorOf(fee, service.amount, places(currency)).toString(),
      returns: returns.map((one) => ({
        reference: one.reference,
        amount: one.amount.toString(),
      })),
      page:
        page === undefined || page === null
          ? null
          : referenceOf(service, page, 'pay.answer'),
    };
  };
  const addressOf = (value: unknown): string => {
    let address: URL;
    try {
      address = new URL(typeof value === 'string' ? value : '');
    } catch {
      return refuse('pay.page');
    }
    return address.protocol === 'https:' &&
      address.port === '' &&
      address.username === '' &&
      address.password === '' &&
      address.href.length <= 2_048 &&
      service.pageHosts.includes(address.hostname)
      ? address.href
      : refuse('pay.page');
  };
  const pageOf = (document: unknown): PaymentPage => {
    const { page } = service;
    const state = at(document, page.state);
    return {
      reference: referenceOf(
        service,
        at(document, page.reference),
        'pay.answer',
      ),
      address: addressOf(at(document, page.address)),
      state:
        typeof state === 'string' && Object.hasOwn(page.states, state)
          ? page.states[state]!
          : refuse('pay.answer'),
      account: text(at(document, page.account), 'pay.answer'),
      trial: trialOf(page.trial, document, 'pay.answer'),
      payments: listOf(at(document, page.payments)).map(paymentOf),
    };
  };
  const payoutOf = (document: unknown): PaymentPayout => {
    const { payout } = service;
    const { part } = payout;
    const currency = currencyOf(at(document, payout.currency), 'pay.answer');
    const digits = places(currency);
    const state = at(document, payout.state);
    const parts = at(document, payout.parts);
    if (!Array.isArray(parts) || parts.length > PARTS_MOST)
      return refuse('pay.answer');
    return {
      reference: referenceOf(
        service,
        at(document, payout.reference),
        'pay.answer',
      ),
      state:
        typeof state === 'string' && Object.hasOwn(payout.states, state)
          ? payout.states[state]!
          : refuse('pay.answer'),
      net: signedMinorOf(
        at(document, payout.net),
        service.amount,
        digits,
      ).toString(),
      currency,
      at: momentOf(
        at(document, payout.at),
        service.time,
        'pay.answer',
      ).toISOString(),
      account: text(at(document, payout.account), 'pay.answer'),
      trial: trialOf(payout.trial, document, 'pay.answer'),
      parts: parts.map((one): PayoutPart => {
        const word = at(one, part.kind);
        const kind =
          typeof word === 'string' && Object.hasOwn(part.kinds, word)
            ? part.kinds[word]!
            : 'other';
        const of = part.of && at(one, part.of);
        const gross = signedMinorOf(
          at(one, part.gross),
          service.amount,
          digits,
        );
        return {
          kind,
          reference: referenceOf(
            service,
            at(one, part.reference),
            'pay.answer',
          ),
          of:
            of === undefined || of === null
              ? null
              : referenceOf(service, of, 'pay.answer'),
          // What nobody knows the meaning of keeps the sign it came with.
          gross: (kind === 'payment'
            ? size(gross)
            : kind === 'other'
              ? gross
              : -size(gross)
          ).toString(),
          fee: signedMinorOf(
            at(one, part.fee) ?? 0,
            service.amount,
            digits,
          ).toString(),
        };
      }),
    };
  };
  const pageOrNone = (document: unknown) =>
    document === null || document === undefined ? null : pageOf(document);
  /** The answer is about what was asked, or it is no answer. */
  const about = <T extends { readonly reference: string }>(
    reference: string,
    found: T | null,
  ): T | null =>
    found === null || found.reference === reference
      ? found
      : refuse('pay.answer');

  return {
    connectorId: service.transport.connectorId,
    open: async ({ amount, currency, words, key, until }) => {
      // Before anything is asked: a currency the books do not know is refused.
      const digits = places(currency);
      return pageOf(
        (await call(service.calls.open, {
          amount:
            service.amount === 'minor'
              ? Number(amount)
              : amountFor(BigInt(amount), service.amount, digits),
          currency,
          words,
          key,
          until:
            service.time === 'iso'
              ? written(new Date(until), service.time)
              : Number(written(new Date(until), service.time)),
        })) ?? refuse('pay.refused'),
      );
    },
    byKey: async (key) => {
      const answer = await call(service.calls.byKey, { key });
      return answer === null
        ? null
        : pageOrNone(at(answer, service.page.found));
    },
    page: async (reference) =>
      about(
        reference,
        pageOrNone(await call(service.calls.page, { reference })),
      ),
    payment: async (reference) => {
      const answer = await call(service.calls.payment, { reference });
      return about(reference, answer === null ? null : paymentOf(answer));
    },
    end: async (reference) =>
      about(
        reference,
        pageOrNone(await call(service.calls.end, { reference })),
      ),
    payouts: async (since) => {
      const { payout } = service;
      const answer = await call(service.calls.payouts, {
        since: written(new Date(since), service.time),
      });
      const list = at(answer, payout.listed);
      // A part is never taken for the whole.
      if (
        !Array.isArray(list) ||
        (payout.more !== undefined && at(answer, payout.more) !== false)
      )
        return refuse('pay.answer');
      return list.map((one) =>
        referenceOf(service, at(one, payout.reference), 'pay.answer'),
      );
    },
    payout: async (reference) => {
      const answer = await call(service.calls.payout, { reference });
      return about(reference, answer === null ? null : payoutOf(answer));
    },
  };
}
