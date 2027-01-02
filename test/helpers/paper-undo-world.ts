/**
 * PICK-2: papers of a made-up trade that are issued, made void and credited on a
 * real application, and what the blocks say of each before it is pressed. What is
 * read for the blocks is what a person reads: the paper on its page, its lines,
 * the chart of accounts, the account map, the tax codes, the rates, the journal.
 * Nothing that the engine works out is ever asked: no plan, no review.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  BehaviorRefusal,
  heldBehaviors,
} from '../../packages/canonical-model/src/act-behavior.js';
import {
  exact,
  issuePaper,
  less,
  PAPER_ISSUE,
  paperTermsOf,
  written,
  type Entry,
  type IssuedPaper,
  type PaperTerms,
  type ReadBooks,
  type ReadForIssue,
  type ReadTakenBack,
  type ReadTaxCode,
  type TaxedPaper,
} from '../../packages/canonical-model/src/paper-issue-behavior.js';
import {
  roomOf,
  voidPaper,
  type ReadForVoid,
  type SaidOfVoid,
  type VoidedPaper,
} from '../../packages/canonical-model/src/paper-undo-behavior.js';
import {
  active,
  rows,
  target,
} from '../../packages/canonical-model/src/record-fact.js';
import type { ReadRecord } from '../../packages/canonical-model/src/record-make-behavior.js';
import {
  applicationDocument,
  openDocument,
} from '../../packages/customization/src/linked-document-draft.js';
import {
  parsePinnedOperationCatalog,
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import type { Row } from './company-rule-fixture.js';
import {
  entity,
  field,
  id,
  operation,
  relation,
  type,
} from './config-made-up.js';
import { kindOfAccount, papersDesign } from './config-papers.js';
import { booksOf } from './config-papers-world.js';
import { ConfigDriver, type ConfigWorld } from './config-world.js';
import { typeRate } from './other-currency.js';
import {
  supplierTaxes,
  TAX_A,
  TAX_B,
  TAX_H,
  TAX_N,
  TAX_S,
} from './supplier-tax-world.js';

type Values = Readonly<Record<string, string | undefined>>;
type Json = Record<string, ImmutableJsonValue>;
type Direction = PaperTerms['direction'];

// --------------------------------------------------------------- the papers

/** One type of paper: who owes whom, and what its type chooses. */
export interface Way {
  readonly local: string;
  readonly direction: Direction;
  readonly against: 'nothing' | 'oneKind' | 'eachLine' | 'asTakenBack';
  readonly tax: boolean;
  readonly due: boolean;
  readonly money?: 'cash' | 'undeposited_funds' | 'none';
  /** A credit: the paper whose lines it takes back. */
  readonly of?: string;
}
/** What each line may be booked as. */
export const KINDS = {
  payable: ['expense', 'fixed_asset'],
  receivable: ['revenue', 'other_income'],
} as const;
const DIRECTIONS = ['receivable', 'payable'] as const;
const short = (direction: Direction) =>
  direction === 'receivable' ? 'sold' : 'bought';
/** Every bill that can be by who owes whom, how it is booked and whether it has
 * tax. Days to pay are on every second one, so that each other choice is met with
 * them and without; the other halves are not pressed. */
export const BILLS: readonly Way[] = DIRECTIONS.flatMap((direction) =>
  (['nothing', 'oneKind', 'eachLine'] as const).flatMap((against) =>
    [false, true].map((tax) => ({
      ...{ direction, against, tax },
      due: tax === (against === 'oneKind'),
      local: [
        short(direction),
        { nothing: 'loose', oneKind: 'plain', eachLine: 'split' }[against],
        ...(tax ? ['taxed'] : []),
      ].join('_'),
    })),
  ),
);
/** Money that came in or went out, with an Issue of its own. */
export const MONEY: readonly Way[] = [
  ['receivable', 'undeposited_funds', 'sold_money'],
  ['receivable', 'cash', 'sold_bank'],
  ['receivable', 'none', 'sold_loose_money'],
  ['payable', 'cash', 'bought_money'],
  ['payable', 'none', 'bought_loose_money'],
].map(([direction, money, local]) => ({
  ...{
    local: local!,
    direction: direction as Direction,
    tax: false,
    due: false,
  },
  money: money as 'cash',
  against: money === 'none' ? 'nothing' : 'oneKind',
}));
/** A credit for each bill whose lines it can take back. */
export const CREDITS: readonly Way[] = BILLS.filter(
  ({ against }) => against !== 'nothing',
).map(({ local, direction, tax }) => ({
  ...{ local: `${local}_back`, direction, tax, of: local },
  ...{ against: 'asTakenBack', due: false },
}));
const party = (direction: Direction) =>
  direction === 'payable' ? 'oil_seller' : 'wick_buyer';
const wordsOf = (local: string) =>
  (local.charAt(0).toUpperCase() + local.slice(1)).replaceAll('_', ' ');
/** What is used on a bill: money, or a credit of it. */
const usesOf = (source: string, paper: string) =>
  `${paper}_${source.endsWith('_back') ? 'cleared' : 'paid'}`;

export const moneyOf = (direction: Direction) =>
  direction === 'payable' ? 'bought_money' : 'sold_money';
const usesIn = (ways: readonly Way[]) =>
  ways.flatMap(({ local, of, direction }) =>
    of === undefined
      ? []
      : [[local, of] as const, [moneyOf(direction), of] as const],
  );

/** All of them in one design, each a change of Customize. */
export function paperUndoDesign(
  ways: readonly Way[],
  /** What can be used on what; by itself each credit, and money beside it, on
   * the bill that it takes back. */
  uses: readonly (readonly [source: string, paper: string])[] = usesIn(ways),
): Row {
  const papers = ways.flatMap((way, n) => {
    const { local, direction, against, of, money } = way;
    const sells = direction === 'receivable';
    const prefix = `P${String(n + 1)}`;
    const doc = openDocument(
      entity(local),
      wordsOf(local),
      entity(party(direction)),
      prefix,
      of || money ? 'credit' : 'debit',
      direction,
      of ? kindOfAccount(sells ? 'revenue' : 'expense') : undefined,
      money === 'cash',
      of
        ? {
            invoice: entity(of),
            lines: entity(`${of}_lines`),
            from: entity(`${local}_lines`),
            quantity: false,
            eachAccount: !sells || of.includes('split'),
          }
        : undefined,
    ) as readonly Row[];
    return doc.flatMap((patch) =>
      patch.kind !== 'declareOpenItemPosting'
        ? [patch]
        : against === 'nothing'
          ? []
          : against === 'eachLine'
            ? [
                {
                  ...patch,
                  allowedRoleIds: KINDS[direction].map(kindOfAccount),
                  ...{ lineChoosesAccount: true, lineAccounts: true },
                },
              ]
            : [patch],
    );
  });
  const more = [
    ...ways.flatMap(({ local, tax }) =>
      tax
        ? [
            {
              ...{ kind: 'declareDocumentTax', schemaVersion: 'v6' },
              entity: entity(local),
            },
          ]
        : [],
    ),
    ...ways.flatMap(({ local, due }) =>
      due
        ? [
            {
              kind: 'declareDueTerms',
              entity: entity(local),
              companyDays: '30',
            },
          ]
        : [],
    ),
    ...uses.flatMap(
      ([source, paper]) =>
        applicationDocument(
          entity(usesOf(source, paper)),
          wordsOf(usesOf(source, paper)),
          entity(source),
          entity(paper),
          source.endsWith('_back') ? 'Credit' : 'Payment',
          'Bill',
        ) as readonly Row[],
    ),
  ];
  return papersDesign(
    [type('Oil seller'), type('Wick buyer'), ...papers],
    more,
  );
}

// --------------------------------------------------------------- one press

/** What a person writes down before it is issued. */
export interface Draft {
  readonly type: string;
  readonly company?: string;
  readonly day?: string | undefined;
  readonly currency?: string;
  readonly amount?: string | undefined;
  readonly due?: string | undefined;
  /** Of whom it is: one with this agreement. */
  readonly with?: 'nothing' | 'days' | 'end' | 'both';
  readonly lines?: readonly {
    readonly amount?: string | undefined;
    readonly code?: string | undefined;
    readonly kind?: string | undefined;
    readonly account?: string | undefined;
    /** Of a credit: the line that it takes back. */
    readonly of?: string;
  }[];
  /** Of a credit: the paper that it takes back. */
  readonly of?: string;
  /** The order of the IDs of its lines, where it is not that of the lines. */
  readonly order?: readonly number[];
}
export type Line = NonNullable<Draft['lines']>[number];
export const DAY = '2026-06-01';
/** The accounts of a company: two for each kind that a line chooses from. */
export const CHART = [
  ...(['expense 6000', 'expense 6010', 'fixed_asset 1500'] as const),
  ...(['revenue 4000', 'revenue 4010', 'other_income 4500'] as const),
  ...(['payable 2000', 'receivable 1200', 'undeposited_funds 1050'] as const),
  'cash 1000',
].map((one) => one.split(' ') as [string, string]);
export const [FIRST, SECOND] = [0, 1] as const;
export const sayOf = ({ direction }: Way) =>
  direction === 'payable'
    ? { kinds: ['expense', 'fixed_asset'], code: '6010' }
    : { kinds: ['revenue', 'other_income'], code: '4010' };
/** Every box that this way shows, filled in, and no other. */
export const full = (way: Way, currency = 'CAD'): Draft => {
  const { kinds, code } = sayOf(way);
  // Three lines: one says its kind, one its account, one both.
  const says: readonly Line[] =
    way.against === 'eachLine'
      ? [
          { kind: kinds[currency === 'CAD' ? SECOND : FIRST] },
          { account: code },
          { kind: kinds[FIRST], account: code },
        ]
      : [{}, {}, {}];
  const held = heldBehaviors(PAPER_ISSUE, chosenOf(way, 'begun', 'no'));
  const shows = (value: string) =>
    held.boxes.some((one) => one.value === value);
  return {
    ...{ type: way.local, currency },
    ...(shows('day') ? { day: DAY } : {}),
    ...(shows('amount') ? { amount: '12.34' } : {}),
    ...(shows('lines')
      ? {
          lines: ['10.05', '0.33', '7.77'].map((amount, n) => ({
            ...{ amount, ...says[n] },
            ...(way.tax ? { code: ['BOTH', 'ONLY-H', 'NONE'][n]! } : {}),
          })),
        }
      : {}),
  };
};
export const chosenOf = (way: Way, books: string, currency: string) => ({
  owed: way.direction === 'payable' ? 'byUs' : 'toUs',
  does: way.money ? 'takesOff' : 'adds',
  figure: way.money ? 'own' : 'lines',
  tax: way.tax ? 'byCode' : 'none',
  against: way.against,
  due: way.due ? 'agreed' : 'notSaid',
  dated: way.against === 'nothing' ? 'no' : 'yes',
  money: way.money === 'cash' ? 'yes' : 'no',
  ...{ books, currency },
});
/** What stands there, or will, in the same words for both. */
export interface Stands {
  readonly values: Readonly<Record<string, string>>;
  readonly stage: string;
  readonly entry: unknown;
  readonly notBooked: string | null;
  readonly taxed: unknown;
  readonly accounts: readonly string[];
}
export interface Outcome {
  readonly said: string;
  readonly code: string | null;
  readonly stands?: Stands;
}

/** The same without one of its parts. */
export const without = <T extends object, K extends keyof T>(
  one: T,
  key: K,
): Omit<T, K> =>
  Object.fromEntries(
    Object.entries(one).filter(([name]) => name !== key),
  ) as Omit<T, K>;
const live = (design: Row, section: string) =>
  rows(design, section).filter(active);
const isNone = (value: unknown) =>
  value === null || value === undefined || value === '';
const bare = (value: string) =>
  /^-?\d+\.\d+$/u.test(value) ? value.replace(/\.?0+$/u, '') : value;
/** Codes that the engine says in a sentence, by words of that sentence. */
const IN_WORDS: readonly (readonly [words: string, code: string])[] = [
  ['do not say what they are booked as', 'openItemPost.lineRoleInvalid'],
  ['does not say what it is booked as', 'openItemPost.lineRoleInvalid'],
  ['has no account with that number', 'openItemPost.lineAccountUnknown'],
  ['is switched off', 'openItemPost.lineAccountRetired'],
  ['is not of the kind', 'openItemPost.lineAccountKind'],
  ['which this document does not post to', 'openItemPost.lineAccountRole'],
  [
    'is set aside for dealings with another',
    'openItemPost.lineAccountReserved',
  ],
  ['has more than one of the kind', 'ledger.ambiguousRole'],
  ['has no entry in the books', 'openItemPost.creditInvoiceNotPosted'],
  [
    'before the books began, so they do not',
    'openItemPost.creditInvoiceNotPosted',
  ],
  ['is not an issued', 'openItemPost.creditInvoiceUnavailable'],
  ['names a line of another', 'openItemPost.creditLineOfAnotherInvoice'],
  ['has no amount to take back', 'openItemPost.creditAmountMissing'],
  ['is dated before the', 'openItemPost.creditBeforeInvoice'],
  ['is in another currency', 'openItemPost.creditCurrencyDiffers'],
  ['belongs to another', 'openItemPost.creditPartyDiffers'],
  ['line is left to credit', 'openItemPost.creditOverLine'],
  ['Credits already take the rest', 'openItemPost.creditOverInvoice'],
  ['was booked on account', 'openItemPost.creditAccountRetired'],
  ['booked as a fixed asset', 'openItemPost.creditAssetLine'],
  ['so the books do not say where each', 'openItemPost.creditInvoiceAccounts'],
  ['registered as a fixed asset in service', 'fixedAsset.sourceCapitalized'],
  ['than the bill of these goods has left', 'supplierCredit.taxOverBill'],
  ['no tax code', 'openItem.lineTaxCodeMissing'],
  ['the days to pay are counted from it', 'openItem.dueDateUnknown'],
  ['days to pay', 'openItem.dueDateUnknown'],
  ['so it cannot be voided', 'openItem.notOpen'],
  ['take the same revenue back twice', 'SEMANTIC_OPERATION_INPUT_INVALID'],
];
/** The code by which a press was refused; null: it was not. */
export function codeOf(said: string): string | null {
  if (said === 'succeeded') return null;
  const named =
    /(?:openItemPost|openItem|ledger|tax|calendar|supplierCredit|bank)\.[A-Za-z]+/u.exec(
      said,
    )?.[0];
  return (
    named ??
    IN_WORDS.find(([words]) => said.includes(words))?.[1] ??
    said.split(':')[0]!
  );
}

/** A press that is refused leaves its yes, and that it was pressed; nothing of
 * it is written anywhere else. */
const YES = ['open_item_approval_grants', 'trust_action_invocations'].map(
  (one) => `platform.${one}`,
);
type Counts = Readonly<Record<string, number>>;
export const unchanged = (before: Counts, after: Counts, words: string) => {
  for (const one of YES)
    assert.ok([0, 1].includes((after[one] ?? 0) - (before[one] ?? 0)), words);
  const rest = (rows: Counts) =>
    Object.entries(rows).filter(([name]) => !YES.includes(name));
  assert.deepEqual(rest(after), rest(before), words);
};

export async function paperUndoWorld(at: ConfigWorld, design: Row) {
  const driver = new ConfigDriver(at, design, { can: [] } as never, true);
  const owner = driver.owner();
  const books = booksOf(at);
  const query = async <T extends Row>(sql: string, ...values: unknown[]) =>
    (await at.pool.query<T>(sql, values)).rows;
  const [place] = await query<{ t: string; e: string }>(
    `SELECT tenant_id::text AS t, environment_id::text AS e FROM platform.active_release_pointers LIMIT 1`,
  );
  const terms = new Map<string, PaperTerms>();
  const termsOf = (local: string) => {
    const known = terms.get(local) ?? paperTermsOf(design, entity(local));
    terms.set(local, known);
    return known;
  };
  const table = (local: string) =>
    `north_star_module.${physicalNameFor('table', entity(local))}`;
  const column = (name: string) => physicalNameFor('column', name);
  const over = (relationId: string) =>
    physicalNameFor('column', `${relationId}/target-record-id`);
  const localOf = (entityId: string) => entityId.split('custom_')[1]!;

  // ------------------------------------------------------ what a person writes

  let made = 0;
  /** IDs that stand in the order in which they are made. */
  const nextId = (order = 0) =>
    `${(made * 64 + order).toString(16).padStart(8, '0')}${randomUUID().slice(8)}`;
  const create = async (
    local: string,
    recordId: string,
    values: Values,
    links: Record<string, string>,
    company: string,
  ) => {
    const said = await owner(async (view) => {
      const { operationGateway, operationMediation } = at.runtime;
      const { outcome } = await operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: operation(`${local}_create`),
          input: {
            ...{ recordId, legalEntityId: company, relations: links },
            values: Object.fromEntries(
              Object.entries(values).flatMap(([key, one]) =>
                one === undefined
                  ? []
                  : [[key.includes(':') ? key : field(`${local}_${key}`), one]],
              ),
            ),
          } as Json,
          idempotencyKey: randomUUID(),
          confirmationGrant: null,
        },
        operationMediation.issueInvocation(view, 'UI', company),
      );
      return String(outcome);
    });
    assert.equal(said, 'succeeded', `${local} ${JSON.stringify(values)}`);
    return recordId;
  };
  const parties = new Map<string, Promise<string>>();
  const partyOf = (direction: Direction, agreed: string, company: string) => {
    const key = `${direction} ${agreed} ${company}`;
    const local = party(direction);
    const known =
      parties.get(key) ??
      create(
        local,
        randomUUID(),
        {
          name: `One with ${agreed}`,
          ...(agreed === 'days' || agreed === 'both'
            ? { days_to_pay: '14' }
            : {}),
          ...(agreed === 'end' || agreed === 'both'
            ? { due_at_the_end_of_the_next_month: true as never }
            : {}),
        },
        {},
        company,
      );
    parties.set(key, known);
    return known;
  };
  const links = (local: string) => {
    const { direction, takesBack, boxes, lines } = termsOf(local);
    return { direction, takesBack, lines, party: boxes.party };
  };
  /** Writes a paper down with its lines; its ID. */
  const write = async (draft: Draft): Promise<string> => {
    const { type: local, company = COMPANY } = draft;
    const { direction, takesBack, lines, party: whose } = links(local);
    made += 1;
    const recordId = await create(
      local,
      nextId(),
      {
        ...{ name: 'A paper', currency: draft.currency ?? 'CAD' },
        ...{
          document_date: draft.day,
          amount: draft.amount,
          due_date: draft.due,
        },
      },
      {
        [whose]: await partyOf(direction, draft.with ?? 'nothing', company),
        ...(takesBack ? { [takesBack.paper]: draft.of! } : {}),
      },
      company,
    );
    for (const [n, line] of (draft.lines ?? []).entries())
      await create(
        `${local}_lines`,
        nextId(1 + (draft.order?.[n] ?? n)),
        {
          ...{ line_number: String(n + 1), amount: line.amount },
          ...(lines!.code ? { [lines!.code]: line.code } : {}),
          ...(lines!.account ? { [lines!.account]: line.account } : {}),
          ...(lines!.kind && line.kind !== undefined
            ? { [lines!.kind]: kindOfAccount(line.kind) }
            : {}),
        },
        {
          [lines!.relationId]: recordId,
          ...(takesBack ? { [takesBack.line]: line.of! } : {}),
        },
        company,
      );
    return recordId;
  };

  // -------------------------------------------------------- what a person reads

  const pages = new Map<string, ReturnType<typeof worldOver>>();
  const page = (company: string) => {
    const known =
      pages.get(company) ??
      worldOver(at.runtime, ...(['', '', undefined] as const), company);
    pages.set(company, known);
    return known;
  };
  const header = async (local: string, recordId: string, company: string) => {
    const { values, revision } = await page(company).read(
      `custom_${local}`,
      recordId,
    );
    const { boxes, takesBack } = termsOf(local);
    const stage = Object.entries(values).find(([key]) =>
      key.includes(':derived_state_field.'),
    );
    const all = [boxes.party, ...(takesBack ? [takesBack.paper] : [])];
    const [row] = await query<Record<string, string>>(
      `SELECT ${all.map((one, n) => `${over(one)}::text AS l${String(n)}`).join(',')}
         FROM ${table(local)} WHERE record_id = $1`,
      recordId,
    );
    return {
      revision,
      stage: String(stage?.[1]),
      record: {
        recordId,
        values: {
          ...values,
          ...Object.fromEntries(
            all.map((one, n) => [one, row![`l${String(n)}`]]),
          ),
        },
      } satisfies ReadRecord,
    };
  };
  const linesOf = async (local: string, recordId: string) => {
    const { lines, takesBack } = termsOf(local);
    if (!lines) return [];
    const boxes = [lines.amount, lines.code, lines.kind, lines.account].flatMap(
      (one) => one ?? [],
    );
    const found = await query<Record<string, string>>(
      `SELECT record_id::text AS id ${boxes.map((one, n) => `, ${column(one)}::text AS b${String(n)}`).join('')}
              ${takesBack ? `, ${over(takesBack.line)}::text AS back` : ''}
         FROM ${table(localOf(lines.entityId))}
        WHERE ${over(lines.relationId)} = $1 AND archived_at IS NULL
        ORDER BY ${column(field(`${localOf(lines.entityId)}_line_number`))}`,
      recordId,
    );
    return found.map((row): ReadRecord => ({
      recordId: row.id!,
      values: {
        ...Object.fromEntries(
          boxes.map((one, n) => [one, row[`b${String(n)}`]]),
        ),
        ...(takesBack ? { [takesBack.line]: row.back } : {}),
      },
    }));
  };
  const currencies = new Map(
    (
      await query<{ c: string; m: number }>(
        'SELECT currency_code AS c, minor_unit AS m FROM platform.ledger_currencies',
      )
    ).map(({ c, m }) => [c, m]),
  );
  /** The chart, the account map, the rates and the days of the books. */
  const booksRead = async (company: string): Promise<ReadBooks> => {
    const [its] = await query<
      Record<'begun' | 'closed' | 'home', string | null>
    >(
      `SELECT books_start::text AS begun, closed_through::text AS closed, home_currency AS home
         FROM platform.ledger_companies WHERE company_id = $1`,
      company,
    );
    const accounts = await query<{
      id: string;
      code: string;
      kind: string;
      active: boolean;
      takes: string | null;
      kept: boolean;
    }>(
      `SELECT account_id::text AS id, account_code AS code, kind_role_id AS kind, active, takes_currency AS takes,
              EXISTS (SELECT FROM platform.ledger_intercompany_accounts d WHERE d.company_id = a.company_id
                AND a.account_id IN (d.due_from_account_id, d.due_to_account_id)) AS kept
         FROM platform.ledger_accounts a WHERE company_id = $1`,
      company,
    );
    const map = await query<
      Record<'kind' | 'of' | 'currency' | 'account', string | null>
    >(
      `SELECT role_id AS kind, qualifier AS of, currency_code AS currency, account_id::text AS account
         FROM platform.ledger_account_bindings WHERE company_id = $1`,
      company,
    );
    const [others] = await query<{ currencies: string[]; days: number }>(
      `SELECT currencies, rate_days AS days FROM platform.currency_setups WHERE company_id = $1 ORDER BY revision DESC LIMIT 1`,
      company,
    );
    const rates = await query<{
      from: string;
      to: string;
      day: string;
      rate: string;
      own: boolean;
      revision: number;
    }>(
      `SELECT from_unit AS from, to_unit AS to, factor_date::text AS day, trim_scale(factor)::text AS rate,
              company_id IS NOT NULL AS own, revision::int AS revision FROM platform.dated_factors
        WHERE unit_kind = 'currency' AND source = 'person' AND (company_id = $1 OR company_id IS NULL)`,
      company,
    );
    const [calendar] = await query<{ today: string }>(
      `SELECT (now() AT TIME ZONE v.time_zone)::date::text AS today FROM platform.active_release_pointers p,
         north_star_internal.business_calendar_at(p.tenant_id, p.environment_id, $1, now()) v LIMIT 1`,
      company,
    );
    const home = its?.home ?? 'CAD';
    return {
      ...{ today: calendar?.today, home },
      begun: its?.begun ?? undefined,
      closedThrough: its?.closed ?? undefined,
      digits: (currency) => currencies.get(currency),
      accounts: accounts.map(({ takes, ...one }) => ({
        ...one,
        takes: takes ?? undefined,
      })),
      map: map.map(({ kind, of, currency, account }) => ({
        ...{ kind: kind!, accountId: account! },
        ...{ of: of ?? undefined, currency: currency ?? undefined },
      })),
      ...(others ? { others } : {}),
      rates: (currency) =>
        rates.filter(({ from, to }) => from === currency && to === home),
    };
  };
  const codesRead = async (): Promise<readonly ReadTaxCode[]> =>
    (
      await query<{ one: ReadTaxCode }>(
        `SELECT jsonb_build_object('code', c.code, 'active', c.active, 'versions', (SELECT jsonb_agg(jsonb_build_object(
                  'version', v.version, 'from', v.effective_from, 'parts', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                    'tax', k.component_id, 'place', x.jurisdiction_id, 'rate', k.rate_percent::text, 'claimed', k.recoverable_percent::text, 'ours', k.self_assessed)), '[]')
                    FROM platform.tax_catalog_version_components k JOIN platform.tax_components x USING (tenant_id, environment_id, component_id)
                   WHERE (k.tenant_id, k.environment_id, k.code_id, k.version) = (v.tenant_id, v.environment_id, v.code_id, v.version))))
                FROM platform.tax_catalog_versions v WHERE (v.tenant_id, v.environment_id, v.code_id) = (c.tenant_id, c.environment_id, c.code_id))) AS one
           FROM platform.tax_catalog_codes c`,
      )
    ).map(({ one }) => one);
  const taxNumbersRead = async (company: string) =>
    (
      await query<Record<'place' | 'from' | 'to', string | null>>(
        `SELECT jurisdiction_id AS place, effective_from::text AS from, effective_to::text AS to
           FROM platform.tax_registrations WHERE company_id = $1`,
        company,
      )
    ).map(({ place: of, from, to }) => ({
      ...{ place: of!, from: from! },
      to: to ?? undefined,
    }));
  /** The entry of a paper as the journal shows it. */
  const entryOf = async (
    recordId: string,
    entityId: string,
    reason: string,
  ): Promise<(Entry & { readonly id: string }) | undefined> => {
    const [found] = await query<{ id: string; entry: Entry }>(
      `SELECT x.entry_id::text AS id, jsonb_build_object('reason', x.reason_code, 'day', x.accounting_date, 'currency', x.currency_code,
                'rate', trim_scale(x.rate)::text, 'rateDay', x.rate_day, 'from', x.rate_from, 'lines', (SELECT jsonb_agg(jsonb_build_object(
                  'n', l.line_number, 'accountId', l.account_id, 'role', l.role_id, 'of', l.qualifier, 'side', l.side,
                  'amount', l.amount::text, 'home', l.converted::text) ORDER BY l.line_number)
                FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.entry_id) = (x.tenant_id, x.environment_id, x.entry_id))) AS entry
         FROM platform.ledger_entries x WHERE x.record_id = $1 AND x.source_type_id = $2 AND x.reason_code = $3`,
      ...[recordId, entityId, reason],
    );
    return found && { ...found.entry, id: found.id };
  };
  /** The taxes that a paper was issued with, as its page shows them. */
  const taxedOf = async (
    recordId: string,
    entityId: string,
  ): Promise<(TaxedPaper & { readonly withdrawn: boolean }) | undefined> => {
    const [found] = await query<{
      one: TaxedPaper & { readonly withdrawn: boolean };
    }>(
      `SELECT jsonb_build_object('point', a.tax_point, 'total', a.tax_total::text,
          'withdrawn', EXISTS (SELECT FROM platform.document_tax_withdrawals w WHERE w.assessment_id = a.assessment_id),
          'lines', (SELECT coalesce(jsonb_agg(jsonb_build_object('line', l.line_id, 'code', c.code, 'version', l.code_version, 'base', l.base::text, 'of', l.credited_line_id) ORDER BY l.line_id), '[]')
            FROM platform.document_tax_lines l JOIN platform.tax_catalog_codes c USING (tenant_id, environment_id, code_id) WHERE l.assessment_id = a.assessment_id),
          'parts', (SELECT coalesce(jsonb_agg(jsonb_build_object('line', p.line_id, 'tax', p.component_id, 'rate', p.rate_percent::text, 'claimed', p.recoverable_percent::text,
              'unrounded', p.unrounded::text, 'cost', p.non_recoverable::text) ORDER BY p.line_id, p.component_id), '[]')
            FROM platform.document_tax_line_components p WHERE p.assessment_id = a.assessment_id),
          'taxes', (SELECT coalesce(jsonb_agg(jsonb_build_object('tax', k.component_id, 'place', k.jurisdiction_id, 'base', (k.taxable_base + k.exempt_base)::text, 'unrounded', k.unrounded::text,
              'amount', k.tax::text, 'claimed', k.recoverable::text, 'numbered', k.registration_id IS NOT NULL, 'ours', k.self_assessed) ORDER BY k.component_id), '[]')
            FROM platform.document_tax_component_totals k WHERE k.assessment_id = a.assessment_id)) AS one
         FROM platform.document_tax_assessments a WHERE a.record_id = $1 AND a.document_entity_id = $2`,
      ...[recordId, entityId],
    );
    return found?.one;
  };
  const accountsOf = async (entryId: string) =>
    new Map(
      (
        await query<{ line: string; account: string }>(
          'SELECT line_id::text AS line, account_id::text AS account FROM platform.open_item_line_accounts WHERE entry_id = $1',
          entryId,
        )
      ).map(({ line, account }) => [line, account]),
    );
  /** The paper that a credit takes back, and what became of it since. */
  const takenBackRead = async (
    local: string,
    creditId: string,
    paperId: string,
    company: string,
  ): Promise<ReadTakenBack> => {
    const its = termsOf(local);
    const of = its.takesBack!.of;
    const bill = localOf(of.entityId);
    const { record, stage } = await header(bill, paperId, company);
    const entry = await entryOf(paperId, of.entityId, 'openItem.issue');
    const others = (
      await query<{ id: string }>(
        `SELECT record_id::text AS id FROM ${table(local)} WHERE ${over(its.takesBack!.paper)} = $1 AND record_id <> $2 AND archived_at IS NULL`,
        ...[paperId, creditId],
      )
    ).map(({ id: one }) => one);
    const credits = [];
    for (const one of others) {
      const other = await header(local, one, company);
      const { stages } = its;
      if ([stages.draft, stages.void].includes(other.stage)) continue;
      credits.push({
        lines: (await linesOf(local, one)).map(({ values }) => ({
          line: String(values[its.takesBack!.line]),
          amount: String(values[its.lines!.amount]),
        })),
        taxed: await taxedOf(one, its.entityId),
      });
    }
    // What was used on it, and its worth, in another money than the books.
    const owed = entry?.lines.find(({ role }) =>
      [kindOfAccount('payable'), kindOfAccount('receivable')].includes(role),
    );
    const [gone] = await query<{ amount: string; home: string }>(
      `SELECT coalesce(sum(amount), 0)::text AS amount, coalesce(sum(target_home), 0)::text AS home
         FROM platform.open_item_settlements WHERE target_id = $1 AND target_entity = $2 AND undone_on IS NULL`,
      ...[paperId, of.entityId],
    );
    // A credit of another bill that was used on this one.
    const uses = usesOf(local, bill);
    const used = !live(design, 'entities').some(
      ({ entityId }) => entityId === entity(uses),
    )
      ? []
      : await query<{ amount: string }>(
          `SELECT u.${column(field(`${uses}_amount`))}::text AS amount FROM ${table(uses)} u
         JOIN ${table(local)} c ON c.record_id = u.${over(relation(`${uses}_credit`))}
        WHERE u.${over(relation(`${uses}_bill`))} = $1 AND u.archived_at IS NULL
          AND c.${over(its.takesBack!.paper)} <> $1 AND c.record_id <> $2`,
          ...[paperId, creditId],
        );
    return {
      ...{ paper: record, stage, entry, credits },
      lines: await linesOf(bill, paperId),
      accounts: entry ? await accountsOf(entry.id) : new Map(),
      taxed: await taxedOf(paperId, of.entityId),
      used: used.map(({ amount }) => amount),
      ...(owed?.home
        ? {
            open: {
              amount: String(BigInt(owed.amount) - BigInt(gone!.amount)),
              home: String(BigInt(owed.home) - BigInt(gone!.home)),
            },
          }
        : {}),
    };
  };
  const readForIssue = async (
    local: string,
    recordId: string,
    company: string,
    cashAccount?: string,
  ): Promise<ReadForIssue> => {
    const its = termsOf(local);
    const { record } = await header(local, recordId, company);
    const of = party(its.direction);
    const [agreed] = its.due
      ? await query<{ days: string | null; end: boolean | null }>(
          `SELECT ${column(its.due.counterparty.daysFieldId)}::text AS days, ${column(its.due.counterparty.endOfNextMonthFieldId)} AS end
             FROM ${table(of)} WHERE record_id = $1`,
          record.values[its.boxes.party],
        )
      : [];
    const numbers = await query<{ n: string }>(
      `SELECT ${column(its.boxes.number)} AS n FROM ${table(local)} WHERE legal_entity_id = $1 AND ${column(its.boxes.number)} IS NOT NULL`,
      company,
    );
    return {
      paper: record,
      lines: await linesOf(local, recordId),
      numbers: numbers.map(({ n }) => n),
      books: await booksRead(company),
      codes: await codesRead(),
      taxNumbers: await taxNumbersRead(company),
      agreed: { days: agreed?.days, endOfNextMonth: agreed?.end },
      ...(its.takesBack
        ? {
            takenBack: await takenBackRead(
              ...([local, recordId] as const),
              String(record.values[its.takesBack.paper]),
              company,
            ),
          }
        : {}),
      ...(cashAccount === undefined ? {} : { cashAccount }),
    };
  };

  // -------------------------------------------------------------- what stands

  const inWords = (
    its: PaperTerms,
    codes: ReadonlyMap<string, string>,
    {
      values,
      stage,
      entry,
      notBooked,
      taxed,
      accounts,
    }: Pick<IssuedPaper, 'stage' | 'entry' | 'notBooked' | 'accounts'> & {
      readonly values: ReadRecord['values'];
      readonly taxed: TaxedPaper | null;
    },
  ): Stands => {
    const { number, subtotal, tax, total, applied, balance, due } = its.boxes;
    return {
      values: Object.fromEntries(
        Object.entries({ number, subtotal, tax, total, applied, balance, due })
          .filter(([, one]) => one !== undefined && !isNone(values[one]))
          .map(([key, one]) => [key, String(values[one!])]),
      ),
      ...{ stage: stage.split('.').at(-1)!, notBooked },
      entry: entry && {
        ...entry,
        lines: entry.lines.map(({ accountId, ...line }) => ({
          ...line,
          account: codes.get(accountId),
        })),
      },
      // A tax of nothing keeps its rows; no tax at all keeps the paper's alone.
      taxed: taxed && {
        ...{ ...taxed, total: bare(taxed.total) },
        lines: [...taxed.lines].sort(by('line')),
        parts: taxed.parts
          .map((one) => ({
            ...one,
            ...{ rate: bare(one.rate), claimed: bare(one.claimed) },
            unrounded: bare(one.unrounded),
          }))
          .sort((a, b) => by('line')(a, b) || by('tax')(a, b)),
        taxes: taxed.taxes.map((one) => ({
          ...one,
          ...{ base: bare(one.base), unrounded: bare(one.unrounded) },
        })),
      },
      accounts: accounts
        .map(({ line, accountId }) => `${line} ${codes.get(accountId)!}`)
        .sort(),
    };
  };
  const chart = async (company: string) =>
    new Map(
      (await booksRead(company)).accounts.map((one) => [one.id, one.code]),
    );
  /** What was written on and about a paper. */
  const standing = async (
    local: string,
    recordId: string,
    company: string = COMPANY,
  ): Promise<Stands> => {
    const its = termsOf(local);
    const { record, stage } = await header(local, recordId, company);
    const entry = await entryOf(recordId, its.entityId, 'openItem.issue');
    const taxed = await taxedOf(recordId, its.entityId);
    const [told] = await query<{ why: string | null }>(
      `SELECT not_posted AS why FROM platform.open_item_post_dispositions WHERE record_id = $1 AND entity_id = $2 AND reason_code = 'openItem.issue'`,
      ...[recordId, its.entityId],
    );
    const { id: entryId, ...rest } = entry ?? { id: undefined };
    // Whether it was taken back stands beside it (`standingVoid`).
    const taxes = taxed && without(taxed, 'withdrawn');
    return inWords(its, await chart(company), {
      ...{ stage, values: record.values },
      entry: entryId === undefined ? null : (rest as Entry),
      notBooked: (told?.why ?? null) as never,
      taxed: taxes ?? null,
      accounts:
        entryId === undefined
          ? []
          : [...(await accountsOf(entryId))].map(([line, accountId]) => ({
              ...{ line, accountId },
            })),
    });
  };
  /** What the blocks say will stand there, or their no. */
  const planIssue = async (
    local: string,
    recordId: string,
    company: string = COMPANY,
    cashAccount?: string,
  ): Promise<Outcome & { readonly value?: string }> => {
    const its = termsOf(local);
    try {
      const plan = await issuePaper(
        its,
        await readForIssue(local, recordId, company, cashAccount),
      );
      const { record } = await header(local, recordId, company);
      return {
        ...{ said: 'succeeded', code: null },
        stands: inWords(its, await chart(company), {
          ...plan,
          values: { ...record.values, ...plan.values },
        }),
      };
    } catch (error) {
      if (!(error instanceof BehaviorRefusal)) throw error;
      return { said: error.message, code: error.code, value: error.value };
    }
  };

  // ---------------------------------------------------------------- the press

  /** A press on the page of its company, as whoever owns it all. */
  const press = async (
    operationId: string,
    input: Json & { readonly recordId: string },
    company: string = COMPANY,
    cashAccount?: string,
  ): Promise<string> => {
    const { operationGateway, operationMediation } = at.runtime;
    return owner(async (view) => {
      const asks = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find((one) => one.operationId === operationId)?.confirmation;
      let given: ImmutableJsonValue = input;
      let grant: string | null = null;
      if (requiresIssueReview(view, operationId)) {
        const read = await operationGateway.prepareIssueConfirmation(
          ...([view, operationId, input.recordId, company] as const),
          ...([undefined, cashAccount] as const),
        );
        given = read.review.input as ImmutableJsonValue;
        grant = read.grant;
      } else if (asks === 'humanRequired')
        grant = operationMediation.issueConfirmationGrant(
          ...([view, operationId, input] as const),
        );
      const { outcome } = await operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          ...{ operationId, input: given, confirmationGrant: grant },
          idempotencyKey: randomUUID(),
        },
        operationMediation.issueInvocation(view, 'UI', company),
      );
      return String(outcome);
    }).catch((error: unknown) => {
      const { code, cause } = error as { code?: string; cause?: Error };
      return `${String(code)}: ${(error as Error).message}${cause ? ` (${cause.message})` : ''}`;
    });
  };
  const pressIssue = async (
    local: string,
    recordId: string,
    company: string = COMPANY,
    cashAccount?: string,
  ): Promise<Outcome> => {
    const { revision } = await header(local, recordId, company);
    const said = await press(
      termsOf(local).issueOperationId,
      { recordId, expectedRevision: revision },
      ...([company, cashAccount] as const),
    );
    const code = codeOf(said);
    return code === null
      ? { said, code, stands: await standing(local, recordId, company) }
      : { said, code };
  };

  // ------------------------------------------------------------- made void

  const applications = live(design, 'openItemApplications').map((one) => ({
    uses: table(localOf(String(one.entityId))),
    amount: column(String(one.amountFieldId)),
    ends: [one.sourceRelationId, one.targetRelationId].map((end) => ({
      link: over(String(end)),
      of: target(
        live(design, 'relations').find(({ relationId }) => relationId === end)
          ?.targetEntity,
      ),
    })),
  }));
  /** Every amount that is used on a paper, or of it. */
  const usedRead = async (local: string, recordId: string) => {
    const all: string[] = [];
    for (const { uses, amount, ends } of applications)
      for (const { link, of } of ends)
        if (localOf(of) === local)
          all.push(
            ...(
              await query<{ a: string }>(
                `SELECT ${amount}::text AS a FROM ${uses} WHERE ${link} = $1 AND archived_at IS NULL`,
                recordId,
              )
            ).map(({ a }) => a),
          );
    return all;
  };
  /** The work that a button billed with a paper, by its lines. */
  const workRead = (recordId: string, released: boolean) =>
    query<{ line: string; of: string }>(
      `SELECT line_id::text AS line, coalesce(origin_line_id, line_id)::text AS of FROM platform.open_item_supplied_lines
        WHERE item_id = $1 AND issued_at IS NOT NULL AND released_at IS ${released ? 'NOT ' : ''}NULL ORDER BY 2`,
      recordId,
    );
  const keptRead = async (entryId: string): Promise<ReadForVoid['kept']> => {
    const [kept] = await query<{
      deposited: boolean;
      matched: boolean;
      through: string | null;
      asset: boolean;
    }>(
      `WITH matches AS (SELECT h.reconciliation_id AS statement FROM platform.bank_reconciliation_matches m
           LEFT JOIN platform.bank_statement_lines h ON h.line_id = m.line_id AND h.held WHERE m.entry_id = $1 AND m.live)
       SELECT EXISTS (SELECT FROM platform.bank_deposit_items WHERE entry_id = $1 AND live) AS deposited,
              EXISTS (SELECT FROM matches LEFT JOIN platform.bank_reconciliations r ON r.reconciliation_id = statement WHERE r.state IS DISTINCT FROM 'completed') AS matched,
              (SELECT max(r.period_end)::text FROM matches JOIN platform.bank_reconciliations r ON r.reconciliation_id = statement AND r.state = 'completed') AS through,
              EXISTS (SELECT FROM platform.fixed_assets WHERE source_entry_id = $1 AND disposed_on IS NULL AND withdrawn_at IS NULL) AS asset`,
      entryId,
    );
    const { through, ...rest } = kept!;
    return { ...rest, finishedThrough: through ?? undefined };
  };
  const toldOf = async (recordId: string, entityId: string, reason: string) =>
    (
      await query<{ why: string | null }>(
        `SELECT not_posted AS why FROM platform.open_item_post_dispositions WHERE record_id = $1 AND entity_id = $2 AND reason_code = $3`,
        ...[recordId, entityId, reason],
      )
    )[0]?.why ?? null;
  const readForVoid = async (
    local: string,
    recordId: string,
    company: string,
  ): Promise<ReadForVoid> => {
    const its = termsOf(local);
    const { record, stage } = await header(local, recordId, company);
    const entry = await entryOf(recordId, its.entityId, 'openItem.issue');
    const taxed = await taxedOf(recordId, its.entityId);
    const creditors = live(design, 'openItems').filter(
      ({ entityId }) =>
        termsOf(localOf(String(entityId))).takesBack?.of.entityId ===
        its.entityId,
    );
    const credits: string[] = [];
    for (const { entityId } of creditors) {
      const credit = termsOf(localOf(String(entityId)));
      for (const { id: one } of await query<{ id: string }>(
        `SELECT record_id::text AS id FROM ${table(localOf(credit.entityId))} WHERE ${over(credit.takesBack!.paper)} = $1 AND archived_at IS NULL`,
        recordId,
      )) {
        const is = (await header(localOf(credit.entityId), one, company)).stage;
        if (![credit.stages.draft, credit.stages.void].includes(is))
          credits.push(one);
      }
    }
    return {
      ...{ recordId, stage, values: record.values },
      used: await usedRead(local, recordId),
      ...(creditors.length ? { credits } : {}),
      entry: entry && without(entry, 'id'),
      notBooked: (await toldOf(
        ...([recordId, its.entityId, 'openItem.issue'] as const),
      )) as ReadForVoid['notBooked'],
      taxed: taxed && without(taxed, 'withdrawn'),
      billed: await workRead(recordId, false),
      ...(its.takesBack
        ? {
            takenBack: await takenBackRead(
              ...([local, recordId] as const),
              String(record.values[its.takesBack.paper]),
              company,
            ),
          }
        : {}),
      books: await booksRead(company),
      kept: entry ? await keptRead(entry.id) : {},
    };
  };
  /** What stands there of a paper that is void, or will. */
  const inWordsOfVoid = (
    its: PaperTerms,
    codes: ReadonlyMap<string, string>,
    one: Pick<
      VoidedPaper,
      'values' | 'stage' | 'entry' | 'notBooked' | 'withdrawn' | 'said'
    > & { readonly work: readonly string[] },
  ) => ({
    number: String(one.values[its.boxes.number]),
    balance: String(one.values[its.boxes.balance]),
    total: String(one.values[its.boxes.total]),
    ...{ stage: one.stage.split('.').at(-1)!, notBooked: one.notBooked },
    entry: one.entry && {
      ...one.entry,
      lines: one.entry.lines.map(({ accountId, ...line }) => ({
        ...{ ...line, account: codes.get(accountId) },
      })),
    },
    ...{ withdrawn: one.withdrawn, said: one.said },
    work: [...one.work].sort(),
  });
  const standingVoid = async (
    local: string,
    recordId: string,
    company: string = COMPANY,
  ) => {
    const its = termsOf(local);
    const { record, stage } = await header(local, recordId, company);
    const entry = await entryOf(recordId, its.entityId, 'openItem.void');
    const [said] = await query<{ reason: string; again: boolean }>(
      'SELECT reason, bill_again AS again FROM platform.open_item_voids WHERE record_id = $1 AND entity_id = $2',
      ...[recordId, its.entityId],
    );
    return inWordsOfVoid(its, await chart(company), {
      ...{ values: record.values, stage },
      entry: entry ? without(entry, 'id') : null,
      notBooked: (await toldOf(
        ...([recordId, its.entityId, 'openItem.void'] as const),
      )) as VoidedPaper['notBooked'],
      withdrawn: (await taxedOf(recordId, its.entityId))?.withdrawn ?? false,
      said: said
        ? { reason: said.reason, again: said.again ? 'bill' : 'notBilled' }
        : null,
      work: (await workRead(recordId, true)).map(({ of }) => of),
    });
  };
  type VoidOutcome = Omit<Outcome, 'stands'> & {
    readonly stands?: Awaited<ReturnType<typeof standingVoid>>;
  };
  const planVoid = async (
    local: string,
    recordId: string,
    says?: SaidOfVoid,
    company: string = COMPANY,
  ): Promise<
    VoidOutcome & {
      readonly value?: string;
      readonly free?: VoidedPaper['free'];
    }
  > => {
    const its = termsOf(local);
    try {
      const read = await readForVoid(local, recordId, company);
      const plan = await voidPaper(its, read, says);
      return {
        ...{ said: 'succeeded', code: null, free: plan.free },
        stands: inWordsOfVoid(its, await chart(company), {
          ...plan,
          values: { ...read.values, ...plan.values },
          work: plan.free.work,
        }),
      };
    } catch (error) {
      if (!(error instanceof BehaviorRefusal)) throw error;
      return { said: error.message, code: error.code, value: error.value };
    }
  };
  const pressVoid = async (
    local: string,
    recordId: string,
    says?: SaidOfVoid,
    company: string = COMPANY,
  ): Promise<VoidOutcome> => {
    const { revision } = await header(local, recordId, company);
    const said = await press(
      termsOf(local).voidOperationId!,
      {
        ...{ recordId, expectedRevision: revision },
        arguments: { ...says },
      },
      company,
    );
    const code = codeOf(said);
    return code === null
      ? { said, code, stands: await standingVoid(local, recordId, company) }
      : { said, code };
  };
  /** An amount of one paper is used on another one; the ID of that use. */
  const use = async (
    [source, sourceId]: readonly [string, string],
    [paper, paperId]: readonly [string, string],
    amount: string,
  ) => {
    const uses = usesOf(source, paper);
    const recordId = randomUUID();
    const said = await driver.invoke(
      owner,
      operation(`${uses}_create`),
      {
        recordId,
        values: { [field(`${uses}_amount`)]: amount },
        relations: {
          [relation(
            `${uses}_${source.endsWith('_back') ? 'credit' : 'payment'}`,
          )]: sourceId,
          [relation(`${uses}_bill`)]: paperId,
        },
      },
      false,
    );
    assert.equal(said, 'succeeded', `${uses} ${amount}`);
    return recordId;
  };
  const takeOff = async (
    [source, sourceId]: readonly [string, string],
    paper: string,
    useId: string,
  ) => {
    const uses = usesOf(source, paper);
    assert.equal(
      await driver.invoke(
        owner,
        operation(`${uses}_archive`),
        {
          recordId: useId,
          relations: {
            [relation(
              `${uses}_${source.endsWith('_back') ? 'credit' : 'payment'}`,
            )]: sourceId,
          },
        },
        false,
      ),
      'succeeded',
    );
  };
  /** How many rows every table has: what a press that is refused leaves. */
  let counting: string | undefined;
  const everything = async (): Promise<Readonly<Record<string, number>>> => {
    counting ??= (
      await query<{ one: string }>(
        `SELECT format('SELECT %L AS n, count(*)::int AS c FROM %I.%I', table_schema || '.' || table_name, table_schema, table_name) AS one
           FROM information_schema.tables WHERE table_type = 'BASE TABLE' AND table_schema IN ('platform', 'north_star_module', 'north_star_internal')`,
      )
    )
      .map(({ one }) => one)
      .join(' UNION ALL ')
      .concat(' ORDER BY 1');
    const all = await query<{ n: string; c: number }>(counting);
    return Object.fromEntries(
      all.filter(({ c }) => c > 0).map(({ n, c }) => [n, c]),
    );
  };

  // --------------------------------------------------------------- the set-ups

  /** Statements of whoever owns the tables, in the place of this company. */
  const { trusted } = books;
  const account = async (
    kind: string,
    code: string,
    company: string = COMPANY,
    takes?: string,
  ) => {
    await trusted([
      `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label,takes_currency)
       VALUES (:scope,$1,gen_random_uuid(),$2,$3,true,$4,$5)`,
      [
        company,
        code,
        kindOfAccount(kind),
        `An account, ${kind}`,
        takes ?? null,
      ],
    ]);
    const [row] = await query<{ id: string }>(
      'SELECT account_id::text AS id FROM platform.ledger_accounts WHERE company_id = $1 AND account_code = $2',
      ...[company, code],
    );
    return row!.id;
  };
  const inUse = (code: string, active: boolean, company: string = COMPANY) =>
    trusted([
      'UPDATE platform.ledger_accounts SET active=$3 WHERE company_id=$1 AND account_code=$2',
      [company, code, active],
    ]);
  /** The account map names this account for its kind, or for one tax. */
  const named = (
    kind: string,
    accountId: string,
    company: string = COMPANY,
    of?: string,
  ) =>
    trusted([
      `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,qualifier,account_id) VALUES (:scope,$1,$2,$3,$4)`,
      [company, kindOfAccount(kind), of ?? null, accountId],
    ]);
  const unnamed = (kind: string, company: string = COMPANY) =>
    trusted([
      'DELETE FROM platform.ledger_account_bindings WHERE company_id=$1 AND role_id=$2 AND qualifier IS NULL',
      [company, kindOfAccount(kind)],
    ]);
  const begin = (day: string, company: string = COMPANY) =>
    trusted(
      ['SELECT north_star_internal.ledger_provision_company($1)', [company]],
      [
        'SELECT north_star_internal.ledger_set_books_start($1,$2)',
        [company, day],
      ],
    );
  /** The books of this company are closed through this day; null: open again. */
  const closed = (day: string | null, company: string = COMPANY) =>
    trusted(
      ['SET LOCAL session_replication_role = replica', []],
      [
        'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
        [company, day],
      ],
    );
  /** The taxes of `supplier-tax-world.ts` in one company, and their accounts. */
  const taxes = async () => {
    await trusted([
      'SELECT north_star_internal.ledger_provision_company($1)',
      [COMPANY],
    ]);
    const its = await supplierTaxes(at.pool, [place!.t, place!.e, COMPANY]);
    // A taxed paper that is not for the books is read with a right of its own
    // (`document_tax_preview`), which no role of a release holds; one for the
    // books is not.
    await trusted(
      ['SET LOCAL session_replication_role = replica', []],
      [
        `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
         SELECT r.tenant_id, r.environment_id, r.role_id, 'northstar.tax:permission.document_tax_read', 'northstar.tax:capability.tax_catalog'
           FROM platform.current_policy_roles r ON CONFLICT DO NOTHING`,
        [],
      ],
    );
    await its.code('OURS', [TAX_S]);
    await its.code('LATER', [TAX_A], '2026-07-01');
    await its.code('OFF', [TAX_A]);
    await trusted([
      "UPDATE platform.tax_catalog_codes SET active=false WHERE code='OFF'",
      [],
    ]);
    await its.account('1300', [TAX_A, TAX_H]);
    await its.account('1310', [TAX_S]);
    await its.account('2100', [TAX_A, TAX_H], 'tax_payable');
    await its.account('2110', [TAX_B, TAX_S], 'tax_payable');
    return { ...its, numberless: TAX_N };
  };
  /** Dollars beside the money of the books, at these rates. */
  const dollars = async (...rates: readonly (readonly [string, string])[]) =>
    books.dollars(...rates);
  const rate = async (day: string, worth: string) => {
    const client = await at.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        [place!.t, place!.e],
      );
      await typeRate(client, COMPANY, 'USD', day, worth);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  };
  /** A thing that a bill brought stands in the register of assets; or no more. */
  const capitalized = (paperId: string, stands: boolean) =>
    trusted(
      ['SET LOCAL session_replication_role = replica', []],
      stands
        ? [
            `INSERT INTO platform.fixed_assets (tenant_id,environment_id,company_id,asset_id,entity_id,record_id,currency_code,cost,residual,in_service,
               life_months,method,asset_account_id,accumulated_account_id,expense_account_id,disposal_account_id,source_entry_id,source_line_number,registered_by,registered_at)
             SELECT x.tenant_id,x.environment_id,x.company_id,gen_random_uuid(),x.source_type_id,x.record_id,x.currency_code,l.amount,0,x.accounting_date,
               12,'straightLine',l.account_id,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),x.entry_id,l.line_number,gen_random_uuid(),now()
               FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
              WHERE x.record_id=$1 AND l.role_id='northstar.ledger:role.fixed_asset' ORDER BY l.line_number LIMIT 1`,
            [paperId],
          ]
        : ['DELETE FROM platform.fixed_assets WHERE record_id=$1', [paperId]],
    );
  const another = async (code = 'OTHER') => {
    const recordId = randomUUID();
    const said = await driver.invoke(
      owner,
      id('operation.legal_entity_create'),
      {
        ...{ recordId, relations: {} },
        values: {
          [id('field.legal_entity_name')]: `The company ${code}`,
          [id('field.legal_entity_code')]: code,
          [id('field.legal_entity_is_default')]: false,
          [id('field.legal_entity_status')]: id(
            'option.legal_entity_status_active',
          ),
        },
      },
      false,
    );
    assert.equal(said, 'succeeded');
    return recordId;
  };
  return {
    ...{ termsOf, write, linesOf, header, standing, planIssue, pressIssue },
    ...{ press, everything, query, entryOf, taxedOf, accountsOf, booksRead },
    ...{ account, inUse, named, unnamed, begin, closed, taxes, dollars, rate },
    ...{
      another,
      capitalized,
      trusted,
      noCalendar: books.noCalendar,
      usesOf,
      chart,
    },
    workOf: async (recordId: string) =>
      (await workRead(recordId, true)).map(({ of }) => of),
    minus: (one: string, other: string) =>
      written(less(exact(one), exact(other))),
    roomOf: (local: string, read: ReadTakenBack) =>
      roomOf(termsOf(local), read),
    ...{
      takenBackRead,
      planVoid,
      pressVoid,
      standingVoid,
      use,
      takeOff,
      usedRead,
    },
    ...{ create, nextId, driver, books, localOf, table, over },
  };
}
export type PaperUndoWorld = Awaited<ReturnType<typeof paperUndoWorld>>;

const by =
  <K extends string>(key: K) =>
  (a: Readonly<Record<K, string>>, b: Readonly<Record<K, string>>) =>
    a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0;
