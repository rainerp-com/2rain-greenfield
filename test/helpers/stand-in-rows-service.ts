/**
 * BANK-LINK-1: outside services of the tests' own, that bring rows. Three of them, each
 * with a connector ID of its own: two of movements in money and one of a made-up meter.
 * The adapter below is written to the contract (`rows-in-adapter.ts`) as a real one
 * would be. Nothing is dialled: the transport checks what the product's own does (whose
 * key, which host, which size) and answers from memory. All names are invented.
 */
import type { SecretResolver } from '../../packages/postgres-provider/src/connector-secrets.js';
import {
  buildConnectorRequest,
  ConnectorTransportError,
  type ConnectorResponse,
  type ConnectorTransport,
} from '../../packages/postgres-provider/src/connector-transport.js';
import type {
  RowsInAdapter,
  RowsInAnswer,
  RowsInRow,
} from '../../packages/postgres-provider/src/rows-in-adapter.js';

export const LINES_A = 'stand-in-lines-a';
export const LINES_B = 'stand-in-lines-b';
export const METER = 'stand-in-meter';
export const SERVICES = [
  [LINES_A, 'Stand-in A', 'money'],
  [LINES_B, 'Stand-in B', 'money'],
  [METER, 'Stand-in meter', 'quantity'],
] as const;

export const standInAdapter = (connectorId: string): RowsInAdapter => ({
  definition: {
    connectorId,
    allowedHosts: [`${connectorId}.example`],
    auth: { scheme: 'bearer' },
    operations: {
      rows: {
        method: 'GET',
        host: `${connectorId}.example`,
        path: '/rows',
        deadlineMs: 5_000,
        maxRequestBytes: 0,
        maxResponseBytes: 1_000_000,
      },
    },
    responseHeaders: ['retry-after'],
  },
  async ask({ account, fromDay, today, bookmark }, call) {
    const { status, headers, body } = await call('rows', {
      account,
      from: fromDay,
      today,
      ...(bookmark && { after: bookmark }),
    });
    if (status === 401) return { kind: 'keyRefused' };
    if (status === 403) return { kind: 'lapsed' };
    if (status === 429)
      return { kind: 'busy', seconds: Number(headers['retry-after'] ?? 60) };
    if (status >= 500) return { kind: 'notReached' };
    return { kind: 'rows', ...(JSON.parse(body) as object) } as RowsInAnswer;
  },
});

export interface Movement {
  readonly number: string;
  readonly day: string;
  /** Cents, or whole units of a meter. */
  readonly value: number;
  readonly words: string;
  readonly state?: 'pending' | 'settled';
  readonly bankNumber?: string;
}
type Answer = Record<string, unknown>;

/** One account at the service, as a person would find it there. */
export class StandInAccount {
  readonly movements = new Map<string, Movement>();
  readonly gone = new Set<string>();
  currency: string | null = 'CAD';
  name: string;
  /** What it held before the first movement, in cents; null: it tells no balance. */
  opening: number | null = 0;
  /** Added to the balance it tells: a service that is wrong. */
  off = 0;
  pageSize = 500;
  /** The last day it shows whole; null: it shows no day whole. */
  wholeTo: string | null | undefined;
  /** The first day it shows, whatever day it was asked for. */
  wholeFrom: string | undefined;
  constructor(name: string) {
    this.name = name;
  }
  put(...all: readonly Movement[]) {
    for (const one of all) {
      this.gone.delete(one.number);
      this.movements.set(one.number, one);
    }
  }
  takeBack(...numbers: readonly string[]) {
    for (const one of numbers) {
      this.movements.delete(one);
      this.gone.add(one);
    }
  }
  settled() {
    return [...this.movements.values()].filter(
      ({ state }) => (state ?? 'settled') === 'settled',
    );
  }
  page(asked: string, today: string, after: string | null): Answer {
    const from = this.wholeFrom ?? asked;
    const cents = (value: number) => (value / 100).toFixed(2);
    const all = [...this.movements.values()].filter(({ day }) => day >= from);
    const at = Number(after ?? 0);
    const more = at + this.pageSize < all.length;
    const last = this.wholeTo === undefined ? today : this.wholeTo;
    return {
      account: this.name,
      currency: this.currency,
      rows: all.slice(at, at + this.pageSize).map(
        (one) =>
          ({
            number: one.number,
            day: one.day,
            words: one.words,
            state: one.state ?? 'settled',
            ...(one.bankNumber && { bankNumber: one.bankNumber }),
            ...(this.currency === null
              ? { quantity: String(one.value), unit: 'm3' }
              : { amount: cents(one.value) }),
          }) satisfies RowsInRow,
      ),
      more,
      ...(more
        ? { bookmark: String(at + this.pageSize) }
        : {
            gone: [...this.gone],
            ...(last && last >= from && { whole: { first: from, last } }),
            ...(this.opening !== null &&
              this.currency !== null && {
                balance: cents(
                  this.opening +
                    this.off +
                    this.settled().reduce((sum, { value }) => sum + value, 0),
                ),
              }),
          }),
    };
  }
}

export type Turn =
  | {
      readonly status: number;
      readonly headers?: Record<string, string>;
      readonly body?: string;
    }
  /** No answer comes. */
  | { readonly silent: true }
  /** It answers, changed by the test. */
  | { readonly change: (answer: Answer) => Answer };

export function standInServices(key: string) {
  const accounts = new Map<string, StandInAccount>();
  const state = {
    key,
    /** The next answers, in turn; after them the account as it is. */
    turns: [] as Turn[],
    /** While it is false, no service is reached. */
    up: true,
    /** Each question, as it was asked. */
    asked: [] as { host: string; query: Record<string, string> }[],
    /** Waited for before each answer. */
    before: null as null | (() => Promise<void>),
  };
  const transport = (keys: SecretResolver): ConnectorTransport => ({
    kind: 'recorded',
    async send(definition, request): Promise<ConnectorResponse> {
      // The product's own check of whose key it is, of host, size and shape.
      const built = buildConnectorRequest(definition, request);
      const silent = () =>
        new ConnectorTransportError('connector.timeout', request.correlationId);
      const right = await keys.use(
        request.connection!.secret!,
        'provider-request',
        (secret) => secret.reveal() === state.key,
      );
      const query = Object.fromEntries(built.url.searchParams);
      state.asked.push({ host: built.url.hostname, query });
      await state.before?.();
      if (!state.up) throw silent();
      const turn = state.turns.shift();
      if (turn && 'silent' in turn) throw silent();
      if (turn && 'status' in turn) return { headers: {}, body: '', ...turn };
      const account = accounts.get(query.account!);
      if (!right || !account) return { status: 401, headers: {}, body: '' };
      const page = account.page(query.from!, query.today!, query.after ?? null);
      return {
        status: 200,
        headers: {},
        body: JSON.stringify(turn ? turn.change(page) : page),
      };
    },
  });
  return {
    state,
    transport,
    adapters: SERVICES.map(([id]) => standInAdapter(id)),
    open(name: string) {
      const account = new StandInAccount(name);
      accounts.set(name, account);
      return account;
    },
  };
}
