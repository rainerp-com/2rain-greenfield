import type { Pool } from 'pg';

import { CURRENCY_CAPABILITY_IDS } from '../../canonical-model/src/currency-capabilities.js';
import { currencySentence } from '../../canonical-model/src/currency-words.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { bankStepInputs, type BoundAction } from './bank-completion-review.js';
import { withTrustedRequestRead } from './request-context.js';
import type { TaskInputReview } from './stock-setup-review.js';

/**
 * CURRENCY-1: what a person reads before they set up other currencies or type a
 * rate. The set-up binds which one they saw, so of two at once the second is
 * told; a rate shows the last one and what was typed for that day already. The
 * ledger refuses all of it again by itself.
 */
export interface CurrencySetup {
  readonly homeCurrency: string | null;
  readonly from: 'found' | 'said';
  /** The books hold an entry: the home currency stays. */
  readonly fixed: boolean;
  readonly known: readonly string[];
  /** Its revision; null where nothing is set up. */
  readonly setup: string | null;
  readonly currencies: readonly string[];
  readonly rateDays: number;
  readonly today: string | null;
  readonly accounts: readonly {
    readonly code: string;
    readonly label: string;
    readonly kind: 'exchange_gain' | 'exchange_loss';
    readonly uses: readonly string[];
  }[];
  /** Own cash and bank accounts; a currency only where one is said. */
  readonly cash: readonly {
    readonly code: string;
    readonly label: string;
    readonly currency: string | null;
    readonly holds: readonly string[];
  }[];
  /** What is not nothing in another currency, and on which account. */
  readonly open: readonly {
    readonly currency: string;
    readonly account: string;
  }[];
  /** The accounts in between that are in use. */
  readonly between: readonly string[];
}
export interface TypedRate {
  readonly rateId: string;
  readonly currency: string;
  readonly home: string;
  readonly date: string;
  readonly rate: string;
  readonly version: number;
  /** The newest version of its day. */
  readonly counts: boolean;
  readonly booked: number;
}

const refused = (message: string): TaskInputReview => ({
  kind: 'refused',
  message,
});
const codeOf = (value: string | undefined) =>
  (value ?? '').trim().toUpperCase();

export const currencySetupOf = async (
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
): Promise<CurrencySetup | null> =>
  (
    await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        client.query<{ told: CurrencySetup | null }>(
          'SELECT platform.currency_setup_read($1) AS told',
          [company],
        ),
    )
  ).rows[0]!.told;

/** Whether two decimals are more than a tenth of the second one apart, exactly. */
export function farApart(typed: string, last: string): boolean {
  const scaled = (value: string) => {
    const [whole = '0', part = ''] = value.split('.');
    return BigInt(whole + part.padEnd(12, '0').slice(0, 12));
  };
  const [a, b] = [scaled(typed), scaled(last)];
  return (a > b ? a - b : b - a) * 10n > b;
}

export function currencyTaskInputReview(pool: Pool) {
  const ratesOf = async (
    view: RequestRuntimeView,
    company: string,
    currency: string,
    until: string,
  ) =>
    (
      await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{ told: readonly TypedRate[] }>(
            'SELECT platform.currency_rates_read($1,$2,$3,20) AS told',
            [company, currency, until],
          ),
      )
    ).rows[0]!.told;

  const setupReview = async (
    view: RequestRuntimeView,
    company: string,
    inputOf: ReadonlyMap<string, string>,
    inputs: Readonly<Record<string, string>>,
  ): Promise<TaskInputReview> => {
    const now = await currencySetupOf(pool, view, company);
    if (!now) return refused('You may not set up the books of this company.');
    const said = (argument: string) => inputs[inputOf.get(argument) ?? ''];
    const home = codeOf(said('homeCurrency'));
    if (now.homeCurrency === null)
      return refused(
        'These books hold more than one currency without a rate, so they stay apart by currency. Start new books to use currencies.',
      );
    if (!now.known.includes(home))
      return refused(
        `The books know no currency “${home}”. They know ${now.known.join(', ')}.`,
      );
    if (now.fixed && home !== now.homeCurrency)
      return refused(
        `These books are kept in ${now.homeCurrency}. That cannot change once they hold an entry.`,
      );
    const shown: Record<string, string> = {
      [inputOf.get('homeCurrency')!]: home,
    };
    if (inputOf.has('currencies'))
      for (const [argument, kind] of [
        ['gainAccount', 'exchange_gain'],
        ['lossAccount', 'exchange_loss'],
        ['monthGainAccount', 'exchange_gain'],
        ['monthLossAccount', 'exchange_loss'],
      ] as const) {
        const code = (said(argument) ?? '').trim();
        const input = inputOf.get(argument);
        if (!code) {
          if (argument.startsWith('month')) continue;
          return refused(
            `Name the account for exchange ${kind === 'exchange_gain' ? 'gains' : 'losses'}.`,
          );
        }
        const account = now.accounts.find(
          (one) => one.code === code && one.kind === kind,
        );
        if (!account)
          return refused(
            `Account ${code} is not in use for exchange ${kind === 'exchange_gain' ? 'gains' : 'losses'}. Put an account of the kind ${kind} first.`,
          );
        if (input) shown[input] = `${account.code} ${account.label}`;
      }
    const expected = inputOf.get('expectedSetup');
    if (expected)
      shown[expected] = now.setup
        ? `${now.currencies.join(', ')}, a rate at most ${String(now.rateDays)} days old`
        : 'No other currency yet';
    // One that is left out while something in it is open: said before the yes.
    const named = (said('currencies') ?? '').toUpperCase().split(/[\s,;]+/u);
    const left = named.some((one) => one)
      ? now.open.filter(({ currency }) => !named.includes(currency))
      : [];
    const gone = [...new Set(left.map(({ currency }) => currency))].join(', ');
    return {
      kind: 'reviewed',
      inputs: expected ? { [expected]: now.setup ?? '' } : {},
      shown,
      ...(left.length && {
        notice: `${gone} is not named any more, and something in it is still open: ${left.map(({ currency, account }) => `${currency} on ${account}`).join('; ')}. Papers in it can still be settled, but nothing new is booked in it, and “Work out open amounts” and closing a month refuse until ${gone} is named again.`,
      }),
    };
  };

  const rateReview = async (
    view: RequestRuntimeView,
    company: string,
    inputOf: ReadonlyMap<string, string>,
    inputs: Readonly<Record<string, string>>,
  ): Promise<TaskInputReview> => {
    const now = await currencySetupOf(pool, view, company);
    if (!now) return refused('You may not type rates for this company.');
    const said = (argument: string) =>
      (inputs[inputOf.get(argument) ?? ''] ?? '').trim();
    const currency = codeOf(said('currency'));
    if (!now.homeCurrency || !now.currencies.includes(currency))
      return refused(
        `These books are kept in ${now.homeCurrency ?? 'more than one currency'}, and ${currency || 'that currency'} is not set up. Set up other currencies first.`,
      );
    const day = said('date');
    if (now.today !== null && day > now.today)
      return refused(
        `Today is ${now.today}. Type a rate for that day or an earlier one.`,
      );
    const typed = said('rate');
    if (!/^\d{1,11}(?:\.\d{1,12})?$/u.test(typed) || !/[1-9]/u.test(typed))
      return refused('A rate is a number above 0, for example 1.35.');
    const rates = await ratesOf(view, company, currency, day);
    const last = rates.find(({ counts }) => counts);
    const same = last?.date === day ? last : undefined;
    if (last && farApart(typed, last.rate) && said('sure') !== 'yes')
      return refused(
        `1 ${currency} at ${typed} ${now.homeCurrency} is more than a tenth away from the last rate, ${last.rate} of ${last.date}. If it is right, say so and go on.`,
      );
    const notice = [
      last
        ? same
          ? `For that day ${same.rate} was typed already. Yours is the next version, and counts from now on.`
          : `The last rate was ${last.rate}, of ${last.date}.`
        : `It is the first rate for ${currency}.`,
      ...(same?.booked
        ? [
            `${String(same.booked)} ${same.booked === 1 ? 'entry stays' : 'entries stay'} at the old rate. Whoever wants one otherwise takes it back and posts it again.`,
          ]
        : []),
    ].join(' ');
    return {
      kind: 'reviewed',
      inputs: {},
      shown: {
        [inputOf.get('currency')!]: currency,
        [inputOf.get('rate')!]:
          `1 ${currency} is worth ${typed} ${now.homeCurrency}`,
      },
      notice,
    };
  };

  /** Both amounts as the bank shows them, and what they come to at home. */
  const exchangeReview = async (
    view: RequestRuntimeView,
    company: string,
    inputOf: ReadonlyMap<string, string>,
    inputs: Readonly<Record<string, string>>,
  ): Promise<TaskInputReview> => {
    const now = await currencySetupOf(pool, view, company);
    if (!now?.homeCurrency)
      return refused('You may not move the money of this company.');
    const home = now.homeCurrency;
    const said = (argument: string) =>
      (inputs[inputOf.get(argument) ?? ''] ?? '').trim();
    const [from, to] = ['from', 'to'].map((argument) =>
      now.cash.find(({ code }) => code === said(argument)),
    );
    if (!from || !to)
      return refused(
        currencySentence(
          `ledger.notOwnMoney: ${said(from ? 'to' : 'from') || 'none'}`,
        )!,
      );
    const [gone, come] = [from.currency ?? home, to.currency ?? home];
    if (gone === come)
      return refused(currencySentence(`ledger.sameCurrency: ${gone}`)!);
    if (now.between.length !== 1)
      return refused(
        currencySentence(
          `ledger.clearingAccount: ${String(now.between.length)}`,
        )!,
      );
    const [left, arrived] = [said('left'), said('arrived')];
    if (![left, arrived].every((one) => /^\d{1,13}(?:\.\d{1,4})?$/u.test(one)))
      return refused('Both amounts are numbers, for example 1392.40.');
    const day = said('date');
    if (now.today !== null && day > now.today)
      return refused(currencySentence(`ledger.dayAhead: ${now.today}`)!);
    const expected = inputOf.get('expectedRate');
    const crossed = gone !== home && come !== home;
    const rate = crossed
      ? (await ratesOf(view, company, gone, day)).find(({ counts }) => counts)
      : undefined;
    if (crossed && !rate)
      return refused(currencySentence(`ledger.rateMissing: ${gone}, ${day}`)!);
    const worth = rate
      ? `${gone} ${left} at ${rate.rate} of ${rate.date}`
      : `${home} ${gone === home ? left : arrived}`;
    return {
      kind: 'reviewed',
      inputs: expected ? { [expected]: rate?.rateId ?? '' } : {},
      shown: {
        [inputOf.get('from')!]: `${from.code} ${from.label}`,
        [inputOf.get('to')!]: `${to.code} ${to.label}`,
        [inputOf.get('left')!]: `${gone} ${left}`,
        [inputOf.get('arrived')!]: `${come} ${arrived}`,
        ...(expected && { [expected]: worth }),
      },
      notice: `Two entries are posted, both worth ${worth}, through ${now.between[0]!}. It is neither gain nor loss. No bank is told.`,
    };
  };

  const takenBackReview = async (
    view: RequestRuntimeView,
    company: string,
    inputOf: ReadonlyMap<string, string>,
    inputs: Readonly<Record<string, string>>,
  ): Promise<TaskInputReview> => {
    const entry = (inputs[inputOf.get('entryNumber')!] ?? '').trim();
    if (!/^[1-9]\d{0,17}$/u.test(entry))
      return refused('Name the number of one of its two entries.');
    const { told } = (
      await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{
            told: {
              readonly date: string;
              readonly undone: string | null;
              readonly left: string;
              readonly from: string;
              readonly arrived: string;
              readonly to: string;
              readonly entries: readonly number[];
            } | null;
          }>('SELECT platform.currency_exchange_read($1,$2) AS told', [
            company,
            entry,
          ]),
      )
    ).rows[0]!;
    if (!told)
      return refused(currencySentence(`ledger.exchangeUnknown: ${entry}`)!);
    if (told.undone)
      return refused(
        currencySentence(`ledger.exchangeUndone: ${told.undone}`)!,
      );
    return {
      kind: 'reviewed',
      inputs: {},
      shown: { [inputOf.get('entryNumber')!]: told.entries.join(' and ') },
      notice: `On ${told.date} ${told.left} left ${told.from}, and ${told.arrived} arrived on ${told.to}. Both entries are taken back today, each at its own worth.`,
    };
  };

  /** Each account that is not at the rate of the day, with what it moves by. */
  const monthEndReview = async (
    view: RequestRuntimeView,
    company: string,
    inputOf: ReadonlyMap<string, string>,
    inputs: Readonly<Record<string, string>>,
  ): Promise<TaskInputReview> => {
    const now = await currencySetupOf(pool, view, company);
    if (!now) return refused('You may not post entries for this company.');
    if (now.homeCurrency === null)
      return refused(currencySentence('ledger.homeCurrencySeveral')!);
    const day = (inputs[inputOf.get('date')!] ?? '').trim();
    if (now.today !== null && day >= now.today)
      return refused(currencySentence(`ledger.monthEndAhead: ${now.today}`)!);
    let told: {
      readonly digest: string;
      readonly rows: readonly {
        readonly currency: string;
        readonly code: string;
        readonly label: string;
        readonly word: 'turnedBack' | 'stays';
        readonly held: string;
        readonly stands: string;
        readonly worth: string;
        readonly rate: string | null;
        readonly rate_day: string | null;
      }[];
    } | null;
    try {
      told = (
        await withTrustedRequestRead(
          pool,
          trustedContextForRequestRuntimeView(view),
          (client) =>
            client.query<{ told: typeof told }>(
              'SELECT platform.currency_month_end_read($1,$2) AS told',
              [company, day],
            ),
        )
      ).rows[0]!.told;
    } catch (error) {
      // A rate that is missing or too old is said here, before the yes.
      const said =
        error instanceof Error ? currencySentence(error.message) : null;
      if (said === null) throw error;
      return refused(said);
    }
    if (!told) return refused('You may not post entries for this company.');
    if (!told.rows.length)
      return refused(currencySentence(`ledger.monthEndNothing: ${day}`)!);
    const home = now.homeCurrency;
    const expected = inputOf.get('expectedRows');
    return {
      kind: 'reviewed',
      inputs: expected ? { [expected]: told.digest } : {},
      shown: expected
        ? {
            [expected]: told.rows
              .map(
                (row) =>
                  `${row.code} ${row.label}: ${row.currency} ${row.held}${row.rate ? ` at ${row.rate} of ${row.rate_day!}` : ''}, ${home} ${row.stands} becomes ${home} ${row.worth}`,
              )
              .join('; '),
          }
        : {},
      notice: told.rows.some(({ word }) => word === 'turnedBack')
        ? 'One entry for each currency. What papers settle later is turned back the next day; money and loans stay.'
        : 'One entry for each currency. It stays.',
    };
  };

  return {
    suggestions: async () => null,
    async review(
      view: RequestRuntimeView,
      action: BoundAction,
      company: string,
      inputs: Readonly<Record<string, string>>,
    ): Promise<TaskInputReview | null> {
      const setup = bankStepInputs(view, action, CURRENCY_CAPABILITY_IDS.setup);
      if (setup) return setupReview(view, company, setup, inputs);
      const rate = bankStepInputs(view, action, CURRENCY_CAPABILITY_IDS.rate);
      if (rate) return rateReview(view, company, rate, inputs);
      const exchange = bankStepInputs(
        view,
        action,
        CURRENCY_CAPABILITY_IDS.exchange,
      );
      if (exchange) return exchangeReview(view, company, exchange, inputs);
      const back = bankStepInputs(
        view,
        action,
        CURRENCY_CAPABILITY_IDS.exchange_void,
      );
      if (back) return takenBackReview(view, company, back, inputs);
      const month = bankStepInputs(
        view,
        action,
        CURRENCY_CAPABILITY_IDS.month_end,
      );
      return month ? monthEndReview(view, company, month, inputs) : null;
    },
  };
}
