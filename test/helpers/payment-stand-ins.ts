/**
 * PAY-ONLINE-1: two made-up services that take payments. They keep the same things and
 * name, write and sign them differently, so whatever works with both knows only the
 * contract. They live in this process: nothing here opens a connection.
 */
import { createHmac, randomBytes } from 'node:crypto';

import {
  buildConnectorRequest,
  type ConnectorRequest,
  type ConnectorResponse,
  type ConnectorTransport,
  type ConnectorTransportDefinition,
  ConnectorTransportError,
} from '../../packages/postgres-provider/src/connector-transport.js';
import {
  amountFor,
  minorOf,
  type PaymentServiceDeclaration,
} from '../../packages/postgres-provider/src/payment-service.js';

export const placesOf = (currency: string): number | null =>
  ({ CAD: 2, USD: 2, JPY: 0 })[currency] ?? null;
const call = (
  host: string,
  method: 'GET' | 'POST',
  path: string,
  encoding: 'json' | 'form' = 'json',
) => ({
  method,
  host,
  path,
  deadlineMs: 5_000,
  maxRequestBytes: 4_096,
  maxResponseBytes: 65_536,
  encoding,
});

/** Cents, seconds, a form, everything under `data.object`, the time in the signature. */
export const NORTH_PAY: PaymentServiceDeclaration = {
  transport: {
    connectorId: 'north-pay',
    allowedHosts: ['api.north-pay.test'],
    auth: { scheme: 'bearer' },
    responseHeaders: [],
    operations: {
      open: call('api.north-pay.test', 'POST', '/v1/pages', 'form'),
      search: call('api.north-pay.test', 'GET', '/v1/pages'),
      page: call('api.north-pay.test', 'GET', '/v1/pages/{id}'),
      payment: call('api.north-pay.test', 'GET', '/v1/payments/{id}'),
      payouts: call('api.north-pay.test', 'GET', '/v1/payouts'),
      payout: call('api.north-pay.test', 'GET', '/v1/payouts/{id}'),
      expire: call(
        'api.north-pay.test',
        'POST',
        '/v1/pages/{id}/expire',
        'form',
      ),
    },
  },
  pageHosts: ['pay.north-pay.test'],
  amount: 'minor',
  time: 'seconds',
  reference: /^(?:pg|py|po|rf)_[a-z0-9]{16}$/u,
  longestDays: 30,
  signature: {
    hash: 'sha256',
    encoding: 'hex',
    header: 'North-Signature',
    written: 't={time},v1={signature}',
    time: 'seconds',
    before: '{time}.',
  },
  message: {
    number: 'id',
    kind: 'type',
    kinds: {
      'page.completed': 'paid',
      'payment.refunded': 'cameBack',
      'payout.paid': 'payout',
    },
    about: 'page',
    reference: 'data.object.id',
    account: 'account',
    trial: { place: 'livemode', trial: false, real: true },
    amount: 'data.object.amount_total',
    currency: 'data.object.currency',
  },
  calls: {
    open: {
      operation: 'open',
      body: {
        amount: '$amount',
        currency: '$currency',
        description: '$words',
        client_key: '$key',
        expires_at: '$until',
        mode: 'payment',
      },
    },
    byKey: { operation: 'search', query: { client_key: '$key' } },
    page: { operation: 'page', path: { id: '$reference' } },
    payment: { operation: 'payment', path: { id: '$reference' } },
    end: { operation: 'expire', path: { id: '$reference' }, body: {} },
    payouts: { operation: 'payouts', query: { created_after: '$since' } },
    payout: { operation: 'payout', path: { id: '$reference' } },
  },
  page: {
    found: 'data.0',
    reference: 'id',
    address: 'url',
    state: 'status',
    states: { open: 'open', expired: 'closed', complete: 'paid' },
    account: 'account',
    trial: { place: 'livemode', trial: false, real: true },
    payments: 'payments',
  },
  payment: {
    reference: 'id',
    state: 'status',
    states: { succeeded: 'taken', processing: 'pending', canceled: 'failed' },
    amount: 'amount',
    currency: 'currency',
    at: 'created',
    account: 'account',
    trial: { place: 'livemode', trial: false, real: true },
    fee: 'fee',
    returns: { listed: 'refunds.data', reference: 'id', amount: 'amount' },
    page: 'page',
  },
  payout: {
    listed: 'data',
    more: 'has_more',
    reference: 'id',
    state: 'status',
    states: { paid: 'sent', in_transit: 'pending', failed: 'failed' },
    net: 'amount',
    currency: 'currency',
    at: 'arrival',
    account: 'account',
    trial: { place: 'livemode', trial: false, real: true },
    parts: 'transactions',
    part: {
      kind: 'type',
      kinds: {
        charge: 'payment',
        refund: 'return',
        dispute: 'return',
        service_fee: 'charge',
        reserve: 'held',
      },
      reference: 'source',
      of: 'charge',
      gross: 'amount',
      fee: 'fee',
    },
  },
};

/** Decimals, ISO moments, JSON, flat names, the time in a header of its own. */
export const SOUTH_MONEY: PaymentServiceDeclaration = {
  transport: {
    connectorId: 'south-money',
    allowedHosts: ['connect.south-money.test'],
    auth: { scheme: 'header', header: 'x-south-key' },
    responseHeaders: [],
    operations: {
      create: call('connect.south-money.test', 'POST', '/links/create'),
      byOrder: call('connect.south-money.test', 'GET', '/orders/{order}'),
      link: call('connect.south-money.test', 'GET', '/links/{link}'),
      money: call('connect.south-money.test', 'GET', '/money/{money}'),
      settlements: call('connect.south-money.test', 'GET', '/settled'),
      settlement: call('connect.south-money.test', 'GET', '/settled/{no}'),
      cancel: call('connect.south-money.test', 'POST', '/links/{link}/cancel'),
    },
  },
  pageHosts: ['checkout.south-money.test'],
  amount: 'decimal',
  time: 'iso',
  reference: /^[A-F0-9]{8}-[A-F0-9]{8}$/u,
  longestDays: 7,
  signature: {
    hash: 'sha512',
    encoding: 'base64',
    header: 'X-South-Proof',
    written: '{signature}',
    timeHeader: 'X-South-Sent',
    time: 'iso',
    before: 'south|{time}|',
  },
  message: {
    number: 'messageNo',
    kind: 'what',
    kinds: { MONEY_IN: 'paid', MONEY_BACK: 'cameBack', SETTLED: 'payout' },
    about: 'payment',
    reference: 'moneyNo',
    account: 'shop',
    trial: { place: 'world', trial: 'practice', real: 'real' },
    amount: 'sum',
    currency: 'coin',
  },
  calls: {
    open: {
      operation: 'create',
      body: {
        sum: '$amount',
        coin: '$currency',
        shows: '$words',
        orderNo: '$key',
        goodUntil: '$until',
      },
    },
    byKey: { operation: 'byOrder', path: { order: '$key' } },
    page: { operation: 'link', path: { link: '$reference' } },
    payment: { operation: 'money', path: { money: '$reference' } },
    end: { operation: 'cancel', path: { link: '$reference' }, body: {} },
    payouts: { operation: 'settlements', query: { from: '$since' } },
    payout: { operation: 'settlement', path: { no: '$reference' } },
  },
  page: {
    found: '',
    reference: 'linkNo',
    address: 'open.at',
    state: 'is',
    states: { WAITING: 'open', CANCELLED: 'closed', DONE: 'paid' },
    account: 'shop',
    trial: { place: 'world', trial: 'practice', real: 'real' },
    payments: 'money',
  },
  payment: {
    reference: 'moneyNo',
    state: 'is',
    states: { IN: 'taken', ON_ITS_WAY: 'pending', NOT_TAKEN: 'failed' },
    amount: 'sum',
    currency: 'coin',
    at: 'when',
    account: 'shop',
    trial: { place: 'world', trial: 'practice', real: 'real' },
    fee: 'kept',
    returns: { listed: 'gaveBack', reference: 'no', amount: 'sum' },
    page: 'linkNo',
  },
  payout: {
    listed: '',
    reference: 'settledNo',
    state: 'is',
    states: { OUT: 'sent', PREPARING: 'pending', STOPPED: 'failed' },
    net: 'arrives',
    currency: 'coin',
    at: 'when',
    account: 'shop',
    trial: { place: 'world', trial: 'practice', real: 'real' },
    parts: 'made.of',
    part: {
      kind: 'what',
      kinds: { IN: 'payment', BACK: 'return', COST: 'charge', KEPT: 'held' },
      reference: 'no',
      of: 'ofMoney',
      gross: 'sum',
      fee: 'kept',
    },
  },
};

export interface StandInPayment {
  readonly id: string;
  readonly page: string | null;
  amount: bigint;
  currency: string;
  fee: bigint | null;
  /** What of it was given back until now. */
  readonly back: { readonly id: string; readonly amount: bigint }[];
  at: Date;
  state: 'taken' | 'pending' | 'failed';
}
export interface StandInPayout {
  readonly id: string;
  net: bigint;
  currency: string;
  at: Date;
  state: 'sent' | 'pending' | 'failed';
  readonly parts: {
    kind: 'payment' | 'return' | 'charge' | 'held' | 'other';
    readonly id: string;
    readonly of: string | null;
    /** As this service writes it: what it takes off is below zero. */
    gross: bigint;
    fee: bigint;
  }[];
}
export interface StandInPage {
  readonly id: string;
  readonly key: string;
  readonly amount: bigint;
  readonly currency: string;
  readonly words: string;
  readonly until: Date;
  state: 'open' | 'closed' | 'paid';
}
export interface StandInMessage {
  readonly headers: Readonly<Record<string, string>>;
  readonly body: Buffer;
}

/** What a payer does there, and what the service answers when it is asked. */
export class StandInService implements ConnectorTransport {
  readonly kind = 'recorded' as const;
  readonly pages = new Map<string, StandInPage>();
  readonly payments = new Map<string, StandInPayment>();
  readonly payouts = new Map<string, StandInPayout>();
  /** Every call that came, by its operation. */
  readonly asked: string[] = [];
  /** It cannot be reached. */
  away = false;
  /** The next answer is lost after it did what was asked. */
  loseAnswer = false;
  /** Changes an answer on its way: a service that says something odd. */
  twist: ((operation: string, answer: unknown) => unknown) | null = null;
  trial = false;
  account = 'acct-north-1';
  signingKey = randomBytes(24).toString('hex');
  #numbers = 0;

  constructor(
    readonly service: PaymentServiceDeclaration,
    readonly now: () => number = Date.now,
  ) {}

  get #north() {
    return this.service.transport.connectorId === 'north-pay';
  }
  #newId(kind: 'pg' | 'py' | 'po' | 'rf'): string {
    const random = randomBytes(8).toString('hex');
    return this.#north
      ? `${kind}_${random}`
      : `${random.slice(0, 8)}-${random.slice(8)}`.toUpperCase();
  }
  #paymentAs(one: StandInPayment): object {
    const places = placesOf(one.currency)!;
    return this.#north
      ? {
          id: one.id,
          page: one.page,
          status: {
            taken: 'succeeded',
            pending: 'processing',
            failed: 'canceled',
          }[one.state],
          amount: Number(one.amount),
          currency: one.currency.toLowerCase(),
          created: Math.floor(one.at.getTime() / 1000),
          account: this.account,
          livemode: !this.trial,
          fee: one.fee === null ? null : Number(one.fee),
          refunds: {
            data: one.back.map(({ id, amount }) => ({
              id,
              amount: Number(amount),
            })),
          },
          payer: { name: 'Ada Moss', last4: '4242' },
        }
      : {
          moneyNo: one.id,
          linkNo: one.page,
          is: { taken: 'IN', pending: 'ON_ITS_WAY', failed: 'NOT_TAKEN' }[
            one.state
          ],
          sum: amountFor(one.amount, 'decimal', places),
          coin: one.currency,
          when: one.at.toISOString(),
          shop: this.account,
          world: this.trial ? 'practice' : 'real',
          kept: one.fee === null ? null : amountFor(one.fee, 'decimal', places),
          gaveBack: one.back.length
            ? one.back.map(({ id, amount }) => ({
                no: id,
                sum: amountFor(amount, 'decimal', places),
              }))
            : null,
        };
  }
  #pageAs(one: StandInPage): object {
    const made = [...this.payments.values()]
      .filter(({ page }) => page === one.id)
      .map((payment) => this.#paymentAs(payment));
    return this.#north
      ? {
          id: one.id,
          url: `https://pay.north-pay.test/c/${one.id}`,
          status: { open: 'open', closed: 'expired', paid: 'complete' }[
            one.state
          ],
          account: this.account,
          livemode: !this.trial,
          payments: made,
        }
      : {
          linkNo: one.id,
          open: { at: `https://checkout.south-money.test/${one.id}` },
          is: { open: 'WAITING', closed: 'CANCELLED', paid: 'DONE' }[one.state],
          shop: this.account,
          world: this.trial ? 'practice' : 'real',
          money: made,
        };
  }
  #payoutAs(one: StandInPayout): object {
    const places = placesOf(one.currency)!;
    const said = (minor: bigint) =>
      minor < 0n
        ? `-${amountFor(-minor, 'decimal', places)}`
        : amountFor(minor, 'decimal', places);
    return this.#north
      ? {
          id: one.id,
          status: { sent: 'paid', pending: 'in_transit', failed: 'failed' }[
            one.state
          ],
          amount: Number(one.net),
          currency: one.currency.toLowerCase(),
          arrival: Math.floor(one.at.getTime() / 1000),
          account: this.account,
          livemode: !this.trial,
          transactions: one.parts.map((part) => ({
            type: {
              payment: 'charge',
              return: 'refund',
              charge: 'service_fee',
              held: 'reserve',
              other: 'adjustment',
            }[part.kind],
            source: part.id,
            charge: part.of,
            amount: Number(part.gross),
            fee: Number(part.fee),
          })),
        }
      : {
          settledNo: one.id,
          is: { sent: 'OUT', pending: 'PREPARING', failed: 'STOPPED' }[
            one.state
          ],
          arrives: said(one.net),
          coin: one.currency,
          when: one.at.toISOString(),
          shop: this.account,
          world: this.trial ? 'practice' : 'real',
          made: {
            of: one.parts.map((part) => ({
              what: {
                payment: 'IN',
                return: 'BACK',
                charge: 'COST',
                held: 'KEPT',
                other: 'SOMETHING',
              }[part.kind],
              no: part.id,
              ofMoney: part.of,
              // This one writes every sum without a sign.
              sum: said(part.gross < 0n ? -part.gross : part.gross),
              kept: said(part.fee),
            })),
          },
        };
  }
  /** A page whose day has come is closed there by itself. */
  #standing(one: StandInPage | undefined): StandInPage | null {
    if (one?.state === 'open' && one.until.getTime() <= this.now())
      one.state = 'closed';
    return one ?? null;
  }

  send(
    definition: ConnectorTransportDefinition,
    request: ConnectorRequest,
  ): Promise<ConnectorResponse> {
    const built = buildConnectorRequest(definition, request);
    const answer = (
      value: unknown,
      status = 200,
    ): Promise<ConnectorResponse> => {
      if (this.loseAnswer) {
        this.loseAnswer = false;
        return Promise.reject(
          new ConnectorTransportError(
            'connector.timeout',
            request.correlationId,
          ),
        );
      }
      return Promise.resolve({
        status,
        headers: {},
        body: JSON.stringify(
          this.twist ? this.twist(request.operationId, value) : value,
        ),
      });
    };
    if (this.away)
      return Promise.reject(
        new ConnectorTransportError(
          'connector.unavailable',
          request.correlationId,
        ),
      );
    this.asked.push(request.operationId);
    const known = Object.values(request.pathParams ?? {})[0] ?? '';
    const none = () => answer({ error: 'none' }, 404);
    switch (request.operationId) {
      case 'open':
      case 'create': {
        const sent = (
          this.#north ? request.form : JSON.parse(request.body ?? '{}')
        ) as Record<string, string>;
        const key = String(this.#north ? sent.client_key : sent.orderNo);
        const before = [...this.pages.values()].find((one) => one.key === key);
        const currency = String(this.#north ? sent.currency : sent.coin);
        const page: StandInPage = before ?? {
          id: this.#newId('pg'),
          key,
          amount: minorOf(
            this.#north ? sent.amount : sent.sum,
            this.service.amount,
            placesOf(currency)!,
          ),
          currency,
          words: String(this.#north ? sent.description : sent.shows),
          until: this.#north
            ? new Date(Number(sent.expires_at) * 1000)
            : new Date(String(sent.goodUntil)),
          state: 'open',
        };
        this.pages.set(page.id, page);
        return answer(this.#pageAs(page), 201);
      }
      case 'search':
      case 'byOrder': {
        const key = this.#north
          ? built.url.searchParams.get('client_key')
          : known;
        const page = this.#standing(
          [...this.pages.values()].find((one) => one.key === key),
        );
        return this.#north
          ? answer({ data: page ? [this.#pageAs(page)] : [] })
          : page
            ? answer(this.#pageAs(page))
            : none();
      }
      case 'page':
      case 'link':
      case 'expire':
      case 'cancel': {
        const page = this.#standing(this.pages.get(known));
        if (!page) return none();
        if (
          ['expire', 'cancel'].includes(request.operationId) &&
          page.state === 'open'
        )
          page.state = 'closed';
        return answer(this.#pageAs(page));
      }
      case 'payouts':
      case 'settlements': {
        const from = this.#north
          ? Number(built.url.searchParams.get('created_after')) * 1000
          : Date.parse(built.url.searchParams.get('from') ?? '');
        const list = [...this.payouts.values()]
          .filter(({ at }) => at.getTime() >= from)
          .map((one) => this.#payoutAs(one));
        return answer(this.#north ? { data: list, has_more: false } : list);
      }
      case 'payout':
      case 'settlement': {
        const payout = this.payouts.get(known);
        return payout ? answer(this.#payoutAs(payout)) : none();
      }
      default: {
        const payment = this.payments.get(known);
        return payment ? answer(this.#paymentAs(payment)) : none();
      }
    }
  }

  /** Somebody pays on the page, whatever its state: it is their own page. */
  pay(
    page: StandInPage,
    options: Partial<
      Pick<StandInPayment, 'amount' | 'currency' | 'fee' | 'state' | 'at'>
    > = {},
  ): StandInPayment {
    const made: StandInPayment = {
      id: this.#newId('py'),
      page: page.id,
      amount: options.amount ?? page.amount,
      currency: options.currency ?? page.currency,
      fee: options.fee ?? null,
      back: [],
      at: options.at ?? new Date(this.now()),
      state: options.state ?? 'taken',
    };
    this.payments.set(made.id, made);
    page.state = 'paid';
    return made;
  }
  /** Money that has no page of ours: typed in at the service itself. */
  payWithoutPage(amount: bigint, currency: string): StandInPayment {
    const made: StandInPayment = {
      id: this.#newId('py'),
      page: null,
      amount,
      currency,
      fee: null,
      back: [],
      at: new Date(this.now()),
      state: 'taken',
    };
    this.payments.set(made.id, made);
    return made;
  }
  /** Gives money back there, all of it or a part, and says what a payout holds of it. */
  giveBack(one: StandInPayment, amount?: bigint) {
    const gone = one.back.reduce((sum, { amount: of }) => sum + of, 0n);
    const made = { id: this.#newId('rf'), amount: amount ?? one.amount - gone };
    one.back.push(made);
    return {
      kind: 'return' as const,
      id: made.id,
      of: one.id,
      gross: -made.amount,
    };
  }
  /** Pays out these payments, less their fees, and whatever else it says. */
  payOut(
    payments: readonly StandInPayment[],
    more: readonly {
      readonly kind: 'return' | 'charge' | 'held' | 'other';
      readonly id?: string;
      readonly of?: string;
      readonly gross: bigint;
      readonly fee?: bigint;
    }[] = [],
    options: { readonly net?: bigint; readonly currency?: string } = {},
  ): StandInPayout {
    const parts: StandInPayout['parts'] = [
      ...payments.map((one) => ({
        kind: 'payment' as const,
        id: one.id,
        of: null,
        gross: one.amount,
        fee: one.fee ?? 0n,
      })),
      ...more.map(({ kind, id, of = null, gross, fee = 0n }) => ({
        kind,
        id: id ?? this.#newId('rf'),
        of,
        gross,
        fee,
      })),
    ];
    const made: StandInPayout = {
      id: this.#newId('po'),
      net:
        options.net ??
        parts.reduce((sum, one) => sum + one.gross - one.fee, 0n),
      currency: options.currency ?? payments[0]?.currency ?? 'CAD',
      at: new Date(this.now()),
      state: 'sent',
      parts,
    };
    this.payouts.set(made.id, made);
    return made;
  }
  /** The message about a payment, signed as this service signs. */
  tell(
    payment: Pick<StandInPayment, 'id' | 'page' | 'amount' | 'currency'>,
    options: {
      readonly number?: string;
      readonly key?: string;
      readonly sent?: number;
      readonly what?: string;
      readonly amount?: bigint;
    } = {},
  ): StandInMessage {
    this.#numbers += 1;
    const number = options.number ?? `msg-${String(this.#numbers)}`;
    const amount = options.amount ?? payment.amount;
    return this.sign(
      this.#north
        ? {
            id: number,
            type: options.what ?? 'page.completed',
            account: this.account,
            livemode: !this.trial,
            data: {
              object: {
                id: payment.page ?? payment.id,
                amount_total: Number(amount),
                currency: payment.currency.toLowerCase(),
                customer_details: {
                  name: 'Ada Moss',
                  email: 'ada@example.test',
                },
              },
            },
          }
        : {
            messageNo: number,
            what: options.what ?? 'MONEY_IN',
            moneyNo: payment.id,
            shop: this.account,
            world: this.trial ? 'practice' : 'real',
            sum: amountFor(amount, 'decimal', placesOf(payment.currency)!),
            coin: payment.currency,
            from: 'Ada Moss',
          },
      options,
    );
  }
  sign(
    document: unknown,
    options: { readonly key?: string; readonly sent?: number } = {},
  ): StandInMessage {
    const body = Buffer.from(
      typeof document === 'string' ? document : JSON.stringify(document),
      'utf8',
    );
    const { signature } = this.service;
    const sent = options.sent ?? this.now();
    const time =
      signature.time === 'iso'
        ? new Date(sent).toISOString()
        : String(Math.floor(sent / 1000));
    const proof = createHmac(signature.hash, options.key ?? this.signingKey)
      .update(signature.before.replace('{time}', time))
      .update(body)
      .digest(signature.encoding);
    return {
      body,
      headers: {
        [signature.header.toLowerCase()]: signature.written
          .replace('{time}', time)
          .replace('{signature}', proof),
        ...(signature.timeHeader && {
          [signature.timeHeader.toLowerCase()]: time,
        }),
      },
    };
  }
}
