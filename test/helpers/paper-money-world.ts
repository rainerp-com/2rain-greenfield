/**
 * PICK-2: money used on an open paper, on a real application, twice: as it is
 * pressed today, and as the blocks say it. Both begin from papers of their own
 * that say the same, so their rows can be held side by side. What is read for the
 * blocks is what the pages of the papers, their lists and the journal show,
 * never what the engine works out while it presses.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { BehaviorRefusal } from '../../packages/canonical-model/src/act-behavior.js';
import {
  minorText,
  trimmedText,
} from '../../packages/canonical-model/src/money-text.js';
import type {
  OpenItemOperationBinding,
  OpenItemTypeBinding,
} from '../../packages/canonical-model/src/open-item.js';
import {
  issueWithMoney,
  moneyUseOf,
  takeMoneyOff,
  useMoney,
  type PaperStage,
  type PlannedPress,
  type ReadBooks,
  type ReadDraft,
  type ReadForUse,
  type ReadPaper,
  type ReadUse,
} from '../../packages/canonical-model/src/paper-money-behavior.js';
import { WRITE_OFF_REFUSALS } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { SUPPLIER_PREPAYMENTS_ROLE } from '../../packages/canonical-model/src/recognition.js';
import { customerCreditRefundPatches } from '../../packages/customization/src/customer-credit-refund.js';
import {
  applicationDocument,
  openDocument,
} from '../../packages/customization/src/linked-document-draft.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import type { Row } from './company-rule-fixture.js';
import {
  designOf,
  entity,
  field,
  id,
  operation,
  relation,
  type,
} from './config-made-up.js';
import { booksOf } from './config-papers-world.js';
import {
  kindOfAccount,
  oilCredits,
  oilPapers,
  wickCredits,
  wickPapers,
} from './config-papers.js';
import { ConfigDriver, type ConfigWorld, type Run } from './config-world.js';
import { sayAccountCurrency, setUpOtherCurrencies } from './other-currency.js';

type Values = Record<string, ImmutableJsonValue>;

/** The ways of a made-up trade: what is used, on what, and the type that says so. */
export const WAYS = {
  oil_uses: {
    ...{ money: 'oil_paid', paper: 'oil_bills', party: 'oil_seller' },
    ...{ ends: ['payment', 'bill'], owed: 'byUs', from: 'payment' },
  },
  oil_credits_uses: {
    ...{ money: 'oil_credits', paper: 'oil_bills', party: 'oil_seller' },
    ...{ ends: ['credit', 'bill'], owed: 'byUs', from: 'credit' },
  },
  wick_uses: {
    ...{ money: 'wick_money', paper: 'wick_bills', party: 'wick_buyer' },
    ...{ ends: ['receipt', 'invoice'], owed: 'toUs', from: 'payment' },
  },
  wick_credits_uses: {
    ...{ money: 'wick_credits', paper: 'wick_bills', party: 'wick_buyer' },
    ...{ ends: ['credit', 'invoice'], owed: 'toUs', from: 'credit' },
  },
  wick_lost_uses: {
    ...{ money: 'wick_lost', paper: 'wick_bills', party: 'wick_buyer' },
    ...{ ends: ['credit', 'invoice'], owed: 'toUs', from: 'writeOff' },
  },
  // Papers that are issued only with the money they are paid from.
  wick_back_uses: {
    ...{ money: 'wick_money', paper: 'wick_back', party: 'wick_buyer' },
    ...{ ends: ['credit', 'refund'], owed: 'toUs', from: 'payment' },
  },
  wick_held_uses: {
    ...{ money: 'wick_money', paper: 'wick_held', party: 'wick_buyer' },
    ...{ ends: ['credit', 'hold'], owed: 'toUs', from: 'payment' },
  },
  oil_ahead_uses: {
    ...{ money: 'oil_paid', paper: 'oil_ahead', party: 'oil_seller' },
    ...{ ends: ['payment', 'paid_in_advance'], owed: 'byUs', from: 'payment' },
  },
  oil_back_uses: {
    ...{ money: 'oil_credits', paper: 'oil_back', party: 'oil_seller' },
    ...{ ends: ['credit', 'refund'], owed: 'byUs', from: 'credit' },
  },
} as const;
export type Way = keyof typeof WAYS;
export const ALL_WAYS = [
  ...(['oil_uses', 'oil_credits_uses', 'wick_uses'] as const),
  ...(['wick_credits_uses', 'wick_lost_uses'] as const),
];
/** What each of these papers is, as the form in Customize asks it. */
const WITH_MONEY = {
  wick_back_uses: {},
  wick_held_uses: { heldFor: entity('wick_work') },
  oil_ahead_uses: { standsOn: SUPPLIER_PREPAYMENTS_ROLE },
  oil_back_uses: { supplierPaysBack: true },
} as const;
export const JOINED_WAYS = Object.keys(
  WITH_MONEY,
) as readonly (keyof typeof WITH_MONEY)[];
/** The same trade, with papers that are issued with the money they are paid
 * from: each by the function behind that form. */
export const withMoneyDesign = (): Row =>
  JOINED_WAYS.reduce<Row>(
    (design, way, n) => {
      const made = customerCreditRefundPatches(
        design,
        WAYS[way].paper
          .replace(/^./u, (one) => one.toUpperCase())
          .replace('_', ' '),
        {
          credit: entity(WAYS[way].money),
          applicationLabel: way
            .replace(/^./u, (one) => one.toUpperCase())
            .replaceAll('_', ' '),
          prefix: `J${String(n)}`,
          ...WITH_MONEY[way],
        },
      );
      assert.ok(made, `${way} is not offered`);
      assert.equal(made.application, entity(way));
      return designOf(made.patches, design as never);
    },
    designOf([type('Wick work')], paperMoneyDesign() as never),
  );

export const paperMoneyDesign = (): Row =>
  designOf([
    ...oilPapers(),
    ...oilCredits(),
    ...wickPapers(),
    ...wickCredits(),
    ...openDocument(
      entity('wick_lost'),
      'Wick lost',
      entity('wick_buyer'),
      'WL',
      'credit',
      'receivable',
      kindOfAccount('other_expense'),
    ),
    ...applicationDocument(
      entity('wick_lost_uses'),
      'Wick lost uses',
      entity('wick_lost'),
      entity('wick_bills'),
      'Credit',
      'Invoice',
    ),
  ]);

/** Money and papers, each issued on its day; a credit is for lines of the first
 * paper. Of a paper every line is given by its amount. */
export interface Source {
  readonly way: Way;
  readonly company?: string;
  readonly currency?: string;
  readonly money: { readonly amount: string; readonly day: string };
  readonly papers: readonly {
    readonly amounts: readonly string[];
    readonly day: string;
  }[];
}
/** What is used in one press: of which paper, by its place, and how much. */
export type Uses = readonly (readonly [paper: number, amount: string])[];
export interface Ends {
  readonly way: Way;
  readonly company: string;
  readonly money: string;
  readonly papers: readonly string[];
}
/** The days that have a rate, each with another one. */
export const [FIRST, SECOND, THIRD] = [
  '2026-06-01',
  '2026-06-03',
  '2026-06-05',
] as const;
export const RATES = {
  USD: [
    [FIRST, '1.3527'],
    [SECOND, '1.3655'],
    [THIRD, '1.3412'],
  ],
  EUR: [
    [FIRST, '1.5'],
    [SECOND, '1.61'],
    [THIRD, '1.45'],
  ],
} as const;
export const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
/** What a person reads where the engine says it in a sentence of its own. */
const IN_WORDS: Readonly<Record<string, readonly string[]>> = {
  journals: [WRITE_OFF_REFUSALS.right],
  amount: ['only ', ' of what it billed is left to credit'],
};
/** Whether today's refusal is the one that the blocks give. */
export const agrees = (
  said: string,
  { code, value }: { readonly code: string; readonly value: string },
) =>
  code === SAID
    ? said.startsWith(`${SAID}: `) &&
      (IN_WORDS[value] ?? [value]).every((words) => said.includes(words))
    : said.startsWith(`${code}: `) ||
      said.endsWith(`: ${code}`) ||
      said.includes(`: ${code}: `);
/** What both twins show of one press: the same rows, or the same no. */
export function held(
  today: Outcome,
  blocks: Planned,
  words: string,
): 'made' | 'refused' {
  if (blocks.refused) {
    assert.ok(
      agrees(today.said, blocks.refused),
      `${today.said} / ${JSON.stringify(blocks.refused)}: ${words}`,
    );
    assert.deepEqual(today.stands.entries, [], words);
    return 'refused';
  }
  assert.equal(today.said, 'succeeded', words);
  assert.equal(blocks.said, 'succeeded', words);
  assert.deepEqual(blocks.stands, today.stands, words);
  assert.deepEqual(blocks.planned, blocks.stands, words);
  return 'made';
}
type Plain = Readonly<Record<string, unknown>>;
/** All that stands there of a press, without what is new by nature. */
export interface Stands {
  readonly uses: readonly Plain[];
  readonly papers: readonly Plain[];
  readonly entries: readonly Plain[];
}
export interface Outcome {
  readonly said: string;
  readonly stands: Stands;
}
export interface Planned extends Outcome {
  readonly planned?: Stands;
  readonly refused?: { readonly code: string; readonly value: string };
}
type Plan =
  | { readonly planned: PlannedPress }
  | { readonly refused: { readonly code: string; readonly value: string } };
export interface Press {
  readonly money?: string | undefined;
  readonly uses: readonly {
    readonly paper?: string;
    readonly amount?: string;
  }[];
}

type UseBinding = Extract<
  OpenItemOperationBinding,
  { bindingVersion: 'openItem.apply/v1' }
>;
const table = (local: string) =>
  `north_star_module.${physicalNameFor('table', entity(local))}`;
const column = (fieldId: string) => physicalNameFor('column', fieldId);
const over = (relationId: string) =>
  physicalNameFor('column', `${relationId}/target-record-id`);

export async function paperMoneyWorld(at: ConfigWorld, design: Row) {
  const driver = new ConfigDriver(at, design, { can: [] } as never, true);
  const owner = driver.owner();
  const books = booksOf(at);
  const { operationGateway, operationMediation } = at.runtime;
  const query = async <T extends object>(sql: string, ...values: unknown[]) =>
    (await at.pool.query<T>(sql, values)).rows;

  // ------------------------------------------------------- pressing, as a person

  /** One press in this company, with the yes that its review gives. */
  const press = (
    who: Run,
    operationId: string,
    company: string,
    input: Values,
    /** Issued: by its review, with the bank account that is picked there. */
    reviewed?: {
      readonly bank?: string | undefined;
      /** And with the money that is used on it at once. */
      readonly with?: { readonly source?: string; readonly useId: string };
    },
  ): Promise<string> =>
    who(async (view) => {
      const definition = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find((one) => one.operationId === operationId);
      assert.ok(definition, `the application has no ${operationId}`);
      let [given, grant]: [ImmutableJsonValue, string | null] = [input, null];
      if (reviewed) {
        const made = await operationGateway.prepareIssueConfirmation(
          view,
          operationId,
          String(input.recordId),
          company,
          reviewed.with && {
            source: reviewed.with.source as string,
            applicationId: reviewed.with.useId,
          },
          reviewed.bank,
        );
        given = made.review.input as ImmutableJsonValue;
        grant = made.grant;
      } else if (definition.confirmation === 'humanRequired')
        grant = operationMediation.issueConfirmationGrant(
          view,
          operationId,
          input,
        );
      const { outcome } = await operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: given,
          idempotencyKey: randomUUID(),
          confirmationGrant: grant,
        },
        operationMediation.issueInvocation(view, 'UI', company),
      );
      return String(outcome);
    }).catch(
      (error: unknown) =>
        `${String((error as { code?: string }).code)}: ${(error as Error).message}`,
    );
  const sure = (said: string, what: unknown) =>
    assert.equal(said, 'succeeded', JSON.stringify(what));
  const create = async (
    local: string,
    company: string,
    values: Readonly<Record<string, string | undefined>>,
    links: Record<string, string> = {},
  ) => {
    const recordId = randomUUID();
    const input = {
      ...{ recordId, legalEntityId: company },
      values: Object.fromEntries(
        Object.entries(values).flatMap(([key, one]) =>
          one === undefined ? [] : [[field(`${local}_${key}`), one] as const],
        ),
      ),
      relations: Object.fromEntries(
        Object.entries(links).map(([key, one]) => [
          relation(`${local}_${key}`),
          one,
        ]),
      ),
    };
    sure(
      await press(owner, operation(`${local}_create`), company, input),
      input,
    );
    return recordId;
  };
  const read = (local: string, recordId: string, company: string) =>
    worldOver(at.runtime, ...(['', '', undefined] as const), company).read(
      `custom_${local}`,
      recordId,
    );
  const act = async (
    local: string,
    does: 'issue' | 'void',
    recordId: string,
    company: string,
    currency = 'CAD',
  ) =>
    press(
      owner,
      operation(`${local}_action_${does}`),
      company,
      does === 'issue'
        ? { recordId }
        : {
            recordId,
            expectedRevision: (await read(local, recordId, company)).revision,
            arguments: {},
          },
      does === 'issue'
        ? {
            bank:
              local === 'oil_paid'
                ? banks.get(`${company} ${currency}`)
                : undefined,
          }
        : undefined,
    );
  /** The bank accounts that are in another currency. */
  const banks = new Map<string, string>();
  const parties = new Map<string, Promise<string>>();
  /** From now on papers are of somebody else. */
  const another = () => parties.clear();
  const party = (type: string, company: string) => {
    const key = `${type} ${company}`;
    const known =
      parties.get(key) ?? create(type, company, { name: 'Oil & Co' });
    parties.set(key, known);
    return known;
  };

  // ------------------------------------------------------- writing a source down

  const sideOf = (local: string) =>
    local.startsWith('oil') ? 'supplier' : 'customer';
  /** A paper, with a line for each amount, or an amount of its own. */
  const paper = async (
    local: string,
    company: string,
    of: string,
    {
      day,
      currency = 'CAD',
      amount,
      amounts = [],
      credits,
      issue = true,
    }: {
      readonly day: string;
      readonly currency?: string;
      readonly amount?: string;
      readonly amounts?: readonly string[];
      /** Of a credit: the paper and its lines that it takes back. */
      readonly credits?: { paper: string; lines: readonly string[] };
      readonly issue?: boolean;
    },
  ) => {
    const made = await create(
      local,
      company,
      { name: 'A paper', currency, document_date: day, amount },
      {
        [sideOf(local)]: of,
        ...(credits
          ? { [local.startsWith('oil') ? 'bill' : 'invoice']: credits.paper }
          : {}),
      },
    );
    for (const [n, one] of amounts.entries())
      await create(
        `${local}_lines`,
        company,
        { line_number: String(n + 1), amount: one },
        {
          parent: made,
          ...(credits
            ? {
                [local.startsWith('oil') ? 'bill_line' : 'invoice_line']:
                  credits.lines[n]!,
              }
            : {}),
        },
      );
    if (issue) sure(await act(local, 'issue', made, company, currency), local);
    return made;
  };
  const linesOf = async (local: string, recordId: string) =>
    (
      await query<{ id: string }>(
        `SELECT record_id::text AS id FROM ${table(`${local}_lines`)}
          WHERE ${over(relation(`${local}_lines_parent`))} = $1
          ORDER BY ${column(field(`${local}_lines_line_number`))}`,
        recordId,
      )
    ).map(({ id: one }) => one);
  /** Money, and the papers, as somebody writes and issues them. A credit takes
   * back lines of the first paper, as much as it is for. */
  const write = async (source: Source): Promise<Ends> => {
    const { way, company = COMPANY, currency = 'CAD' } = source;
    const { money, paper: type, party: side, from } = WAYS[way];
    const of = await party(side, company);
    const papers: string[] = [];
    for (const { amounts, day } of source.papers)
      papers.push(await paper(type, company, of, { amounts, day, currency }));
    const { amount, day } = source.money;
    const head = { day, currency };
    if (from === 'payment')
      return {
        ...{ way, company, papers },
        money: await paper(money, company, of, { ...head, amount }),
      };
    if (from === 'writeOff')
      return {
        ...{ way, company, papers },
        money: await paper(money, company, of, { ...head, amounts: [amount] }),
      };
    const rest: string[] = [];
    let left = cents(amount);
    for (const one of source.papers[0]!.amounts) {
      const part = left < cents(one) ? left : cents(one);
      if (part > 0n) rest.push(trimmedText(part, 2));
      left -= part;
    }
    assert.equal(left, 0n, 'a credit for more than its paper');
    return {
      ...{ way, company, papers },
      money: await paper(money, company, of, {
        ...head,
        amounts: rest,
        credits: { paper: papers[0]!, lines: await linesOf(type, papers[0]!) },
      }),
    };
  };

  // ------------------------------------------------------------- what is read

  const bindings = await owner((view) =>
    Promise.resolve(
      new Map(
        parsePinnedOperationCatalog(view.projections.operation.payload).flatMap(
          (one) =>
            'openItem' in one && one.openItem
              ? [[one.operationId, one.openItem] as const]
              : [],
        ),
      ),
    ),
  );
  const useOf = (way: Way) =>
    bindings.get(operation(`${way}_create`)) as UseBinding;
  /** Those of this design, their papers, and every table that they write. */
  const ways = (Object.keys(WAYS) as Way[]).filter((way) =>
    bindings.has(operation(`${way}_create`)),
  );
  const papersOf = [
    ...new Set(ways.flatMap((way) => [WAYS[way].money, WAYS[way].paper])),
  ];
  const written = [...ways.map(table), ...WRITTEN];
  const currencies = new Map(
    (
      await query<{ code: string; decimals: number }>(
        'SELECT currency_code AS code, minor_unit::int AS decimals FROM platform.ledger_currencies',
      )
    ).map(({ code, decimals }) => [code, decimals]),
  );
  const decimalsOf = (currency: string) => currencies.get(currency)!;
  const stageOf = ({ states }: OpenItemTypeBinding, state: unknown) =>
    (Object.keys(states) as PaperStage[]).find((one) => states[one] === state)!;

  /** A paper by its page, and its line on what is owed by the journal. */
  const readPaper = async (
    way: Way,
    end: 'money' | 'paper',
    recordId: string,
  ): Promise<ReadPaper | undefined> => {
    const local = WAYS[way][end];
    const binding = useOf(way);
    const item = end === 'money' ? binding.source : binding.target;
    const [there] = await query<{ company: string; party: string }>(
      `SELECT legal_entity_id::text AS company, ${over(item.counterpartyRelationId)}::text AS party
         FROM ${table(local)} WHERE record_id = $1 AND archived_at IS NULL`,
      recordId,
    );
    if (!there) return undefined;
    const { values, revision } = await read(local, recordId, there.company);
    const text = (fieldId: string) => String(values[fieldId] ?? '0');
    const currency = String(values[item.currencyFieldId]);
    const [entry] = await query<{
      entry: string;
      day: string;
      account: string;
      home: string | null;
      money: string | null;
      rate: string | null;
    }>(
      `SELECT x.entry_id::text AS entry, x.accounting_date::text AS day, l.account_id::text AS account,
              l.home_amount::text AS home, c.home_currency AS money, x.follows_entry::text AS rate
         FROM platform.ledger_entries x
         JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
         JOIN platform.ledger_companies c ON (c.tenant_id, c.environment_id, c.company_id) = (x.tenant_id, x.environment_id, x.company_id)
        WHERE x.record_id = $1 AND x.company_id = $2 AND x.reason_code = 'openItem.issue'
          AND l.role_id = ANY ($3)`,
      recordId,
      there.company,
      [kindOfAccount('receivable'), kindOfAccount('payable')],
    );
    const letGo = entry
      ? await query<{ home: string }>(
          `SELECT (CASE WHEN source_id = $1 THEN source_home ELSE target_home END)::text AS home
             FROM platform.open_item_settlements
            WHERE $1 IN (source_id, target_id) AND company_id = $2 AND undone_on IS NULL`,
          recordId,
          there.company,
        )
      : [];
    const home = (minor: string) =>
      minorText(BigInt(minor), decimalsOf(entry!.money!));
    return {
      ...{ recordId, company: there.company, party: there.party },
      ...{ currency, revision },
      stage: stageOf(item, values[item.stateFieldId]),
      total: text(item.totalFieldId),
      applied: text(item.appliedFieldId),
      balance: text(item.balanceFieldId),
      ...(entry
        ? {
            booked: {
              ...{ entryId: entry.entry, day: entry.day },
              account: entry.account,
              ...(entry.home === null ? {} : { home: home(entry.home) }),
              ...(entry.rate === null ? {} : { rateOf: entry.rate }),
            },
          }
        : {}),
      letGo: letGo.map((one) => home(one.home)),
      ...(end === 'paper'
        ? { credited: await creditsOn(way, recordId) }
        : { stillHeld: await stillHeld(local, recordId) }),
    };
  };
  /** Whether something was released that it was held or paid ahead for, and that
   * paper is not void. */
  const stillHeld = async (money: string, recordId: string) => {
    for (const way of ['wick_held_uses', 'oil_ahead_uses'] as const) {
      if (WAYS[way].money !== money || !ways.includes(way)) continue;
      const { states } = useOf(way).target;
      const found = await query(
        `SELECT FROM ${table(way)} a JOIN ${table(WAYS[way].paper)} h ON h.record_id = ${end(way, 1)}
          WHERE ${end(way, 0)} = $1 AND a.archived_at IS NOT NULL AND h.${column(useOf(way).target.stateFieldId)} = ANY ($2)`,
        recordId,
        [states.open, states.partiallySettled],
      );
      if (found.length) return true;
    }
    return false;
  };
  /** A draft by its page, the accounts that the books have for it, and the rate
   * of its day. */
  const readDraft = async (
    way: Way,
    recordId: string,
  ): Promise<ReadDraft | undefined> => {
    const local = WAYS[way].paper;
    const there = await readPaper(way, 'paper', recordId);
    if (!there) return undefined;
    const { values } = await read(local, recordId, there.company);
    const day = String(values[field(`${local}_document_date`)]);
    const { home } = await readBooks(there.company);
    const account = async (kind: string) => ({
      role: kind,
      account: (
        await query<{ id: string }>(
          `SELECT account_id::text AS id FROM platform.ledger_accounts
            WHERE company_id = $1 AND kind_role_id = $2 AND active
              AND (kind_role_id <> $3 OR coalesce(takes_currency, $4) = $5)`,
          ...[there.company, kind, kindOfAccount('cash')],
          ...[home ?? there.currency, there.currency],
        )
      )
        .map((one) => one.id)
        .join(),
    });
    const { posting, direction } = useOf(way).target;
    const [rate] = await query<{ rate: string }>(
      `SELECT factor::text AS rate FROM platform.dated_factors
        WHERE company_id = $1 AND from_unit = $2 AND to_unit = $3 AND factor_date <= $4
        ORDER BY factor_date DESC, revision DESC LIMIT 1`,
      ...[there.company, there.currency, home ?? null, day],
    );
    const amount = values[field(`${local}_amount`)];
    return {
      ...{ recordId, company: there.company, party: there.party, day },
      ...{ currency: there.currency, revision: there.revision },
      ...(typeof amount === 'string' ? { amount } : {}),
      stage: there.stage,
      control: await account(kindOfAccount(direction)),
      counter: await account(posting!.counterRole.defaultRoleId),
      ...(rate ? { rate: rate.rate } : {}),
    };
  };
  /** The credits that stand on the page of a paper. */
  const creditsOn = async (way: Way, recordId: string) => {
    const oil = way.startsWith('oil');
    const credit = oil ? 'oil_credits' : 'wick_credits';
    const named = await query<{ credit: string; amount: string }>(
      `SELECT record_id::text AS credit, ${column(field(`${credit}_total`))}::text AS amount FROM ${table(credit)}
        WHERE ${over(relation(`${credit}_${oil ? 'bill' : 'invoice'}`))} = $1 AND archived_at IS NULL
          AND ${stageColumn(credit)} = ANY ($2)`,
      recordId,
      ['open', 'partially_settled', 'settled'].map((one) =>
        id(`state.custom_${credit}_${one}`),
      ),
    );
    const used = (
      await Promise.all(
        (oil
          ? (['oil_credits_uses'] as const)
          : (['wick_credits_uses', 'wick_lost_uses'] as const)
        ).map((use) =>
          query<{ credit: string; amount: string }>(
            `SELECT ${end(use, 0)}::text AS credit, ${column(field(`${use}_amount`))}::text AS amount
               FROM ${table(use)} WHERE ${end(use, 1)} = $1 AND archived_at IS NULL`,
            recordId,
          ),
        ),
      )
    ).flat();
    const whole = new Set(named.map((one) => one.credit));
    return [
      ...named.map((one) => ({ ...one, whole: true })),
      ...used
        .filter((one) => !whole.has(one.credit))
        .map((one) => ({ ...one, whole: false })),
    ];
  };
  /** The link of a use to its money, or to its paper. */
  const end = (way: Way, n: 0 | 1) =>
    over(relation(`${way}_${WAYS[way].ends[n]}`));
  const stageColumn = (local: string) => {
    const binding = [...bindings.values()].find(
      (one) => 'item' in one && one.item.entityId === entity(local),
    ) as { item: OpenItemTypeBinding };
    return column(binding.item.stateFieldId);
  };
  /** What the pages of the books of a company say. */
  const readBooks = async (company: string): Promise<ReadBooks> => {
    const [one] = await query<{
      home: string | null;
      start: string | null;
      closed: string | null;
      today: string;
    }>(
      `SELECT c.home_currency AS home, c.books_start::text AS start, c.closed_through::text AS closed,
              (SELECT (now() AT TIME ZONE v.time_zone)::date::text FROM platform.active_release_pointers p,
                north_star_internal.business_calendar_at(p.tenant_id, p.environment_id, $1, now()) v LIMIT 1) AS today
         FROM (SELECT 1) x LEFT JOIN platform.ledger_companies c ON c.company_id = $1`,
      company,
    );
    const [set] = await query<{ gain: string; loss: string }>(
      `SELECT gain_account_id::text AS gain, loss_account_id::text AS loss FROM platform.currency_setups
        WHERE company_id = $1 ORDER BY revision DESC LIMIT 1`,
      company,
    );
    const used = new Set(
      (
        await query<{ id: string }>(
          'SELECT account_id::text AS id FROM platform.ledger_accounts WHERE company_id = $1 AND active',
          company,
        )
      ).map((account) => account.id),
    );
    return {
      ...(one!.home ? { home: one!.home } : {}),
      ...(one!.start ? { start: one!.start } : {}),
      ...(one!.closed ? { closedThrough: one!.closed } : {}),
      ...(set ? { results: set } : {}),
      ...{ today: one!.today, decimalsOf },
      inUse: (account) => used.has(account),
    };
  };
  const reading = async (
    way: Way,
    company: string,
    mayPostJournals = true,
  ): Promise<ReadForUse> => ({
    ...{ company, mayPostJournals, creditCarriesTax: false },
    books: await readBooks(company),
    paper: (which, recordId) => readPaper(way, which, recordId),
  });

  // ------------------------------------------------- what stands there, made alike

  const entryIds = async () =>
    new Set(
      (
        await query<{ id: string }>(
          'SELECT entry_id::text AS id FROM platform.ledger_entries',
        )
      ).map((one) => one.id),
    );
  const accounts = async () =>
    new Map(
      (
        await query<{ id: string; code: string }>(
          'SELECT account_id::text AS id, account_code AS code FROM platform.ledger_accounts',
        )
      ).map((one) => [one.id, one.code]),
    );
  const placesOf = ({ money, papers }: Ends) =>
    new Map([
      [money, 'the money'],
      ...papers.map((one, n) => [one, `paper ${String(n + 1)}`] as const),
    ]);
  /** The rows of these uses, of both papers, and every entry that is new. */
  const standing = async (
    ends: Ends,
    uses: readonly string[],
    before: ReadonlySet<string>,
  ): Promise<Stands> => {
    const { way, company } = ends;
    const places = placesOf(ends);
    const codes = await accounts();
    const rows = await query<Plain & { money: string; paper: string }>(
      `SELECT ${end(way, 0)}::text AS money, ${end(way, 1)}::text AS paper,
              ${column(field(`${way}_amount`))}::text AS amount, a.archived_at IS NOT NULL AS off,
              s.source_home::text AS "moneyHome", s.target_home::text AS "paperHome",
              s.result_account_id::text AS result, s.undone_on IS NOT NULL AS undone, c.home_currency AS home
         FROM unnest($1::uuid[]) WITH ORDINALITY o(id, n)
         JOIN ${table(way)} a ON a.record_id = o.id AND a.legal_entity_id = $2
         LEFT JOIN platform.open_item_settlements s ON s.application_id = o.id AND s.application_entity = $3
         LEFT JOIN platform.ledger_companies c ON c.company_id = $2 ORDER BY o.n`,
      uses,
      company,
      entity(way),
    );
    const entries = await query<Plain & { id: string; lines: Plain[] }>(
      `SELECT x.entry_id::text AS id, x.accounting_date::text AS day, x.reason_code AS reason, x.currency_code AS currency,
              x.company_id::text AS company,
              (SELECT json_agg(json_build_object('account', l.account_id, 'side', l.side, 'amount', l.amount::text,
                 'home', l.home_amount::text) ORDER BY l.line_number)
                 FROM platform.ledger_lines l WHERE l.entry_id = x.entry_id) AS lines
         FROM platform.ledger_entries x WHERE x.entry_id <> ALL ($1::uuid[]) ORDER BY x.entry_number`,
      [...before],
    );
    const { home } = await readBooks(company);
    const decimals = home ? decimalsOf(home) : 0;
    return {
      uses: rows.map((one) => ({
        money: places.get(one.money),
        paper: places.get(one.paper),
        amount: bare(one.amount),
        off: one.off,
        ...(one.moneyHome === null
          ? {}
          : {
              letGo: {
                money: bare(minorText(BigInt(String(one.moneyHome)), decimals)),
                paper: bare(minorText(BigInt(String(one.paperHome)), decimals)),
                result: one.result ? codes.get(String(one.result)) : null,
                undone: one.undone,
              },
            }),
      })),
      papers: await Promise.all(
        [ends.money, ...ends.papers].map((one, n) =>
          plainPaper(way, n ? 'paper' : 'money', one, places),
        ),
      ),
      entries: entries.map(({ day, reason, currency, lines, ...one }) => {
        assert.equal(one.company, company);
        const paperDecimals = decimalsOf(String(currency));
        return {
          ...{ day, reason, currency },
          lines: lines.map(({ account, side, amount, home: at }) => ({
            account: codes.get(String(account)),
            side,
            amount: bare(minorText(BigInt(String(amount)), paperDecimals)),
            home: bare(minorText(BigInt(String(at)), decimals)),
          })),
        };
      }),
    };
  };
  const plainPaper = async (
    way: Way,
    which: 'money' | 'paper',
    recordId: string,
    places: ReadonlyMap<string, string>,
  ): Promise<Plain> => {
    const one = (await readPaper(way, which, recordId))!;
    return {
      paper: places.get(recordId),
      applied: bare(one.applied),
      balance: bare(one.balance),
      ...{ stage: one.stage, revision: one.revision },
    };
  };
  /** What the blocks say will stand there, in the same words. A paper that the
   * press does not name stays as it is. */
  const inWords = async (
    ends: Ends,
    planned: PlannedPress,
    off: boolean,
  ): Promise<Stands> => {
    const places = placesOf(ends);
    const codes = await accounts();
    const { results } = await readBooks(ends.company);
    const now = (recordId: string, which: 'money' | 'paper') => {
      const one = planned.papers.find((other) => other.recordId === recordId);
      return one
        ? {
            paper: places.get(recordId),
            applied: bare(one.applied),
            balance: bare(one.balance),
            ...{ stage: one.stage, revision: one.revision },
          }
        : plainPaper(ends.way, which, recordId, places);
    };
    return {
      uses: planned.uses.map((one) => ({
        money: places.get(one.money),
        paper: places.get(one.paper),
        ...{ amount: bare(one.amount), off },
        ...(one.letGo
          ? {
              letGo: {
                money: bare(one.letGo.money),
                paper: bare(one.letGo.paper),
                result: one.letGo.result
                  ? codes.get(results![one.letGo.result])
                  : null,
                undone: off,
              },
            }
          : {}),
      })),
      papers: [
        await now(ends.money, 'money'),
        ...(await Promise.all(ends.papers.map((one) => now(one, 'paper')))),
      ],
      entries: [planned.issued, planned.entry].flatMap((entry) =>
        entry
          ? [
              {
                ...{ day: entry.day, reason: entry.reason },
                currency: entry.currency,
                lines: entry.lines.map((one) => ({
                  account: codes.get(one.account),
                  side: one.side,
                  amount: bare(one.amount),
                  home: bare(one.home),
                })),
              },
            ]
          : [],
      ),
    };
  };

  // ------------------------------------------------------------- the act itself

  const revisionOf = async (way: Way, money: string) =>
    Number(
      (
        await query<{ revision: string }>(
          `SELECT revision::text AS revision FROM ${table(WAYS[way].money)} WHERE record_id = $1`,
          money,
        )
      )[0]?.revision ?? 1,
    );
  /** The press of today: everything in it as it is sent. */
  const pressUse = async (
    ends: Pick<Ends, 'way' | 'company'>,
    { money, uses }: Press,
    who: Run = owner,
    ids: readonly string[] = uses.map(() => randomUUID()),
  ) => {
    return press(who, operation(`${ends.way}_create`), ends.company, {
      ...(money === undefined ? {} : { recordId: money }),
      expectedRevision: money ? await revisionOf(ends.way, money) : 1,
      arguments: {
        lines: uses.map(({ paper: on, amount }, n) => ({
          applicationId: ids[n]!,
          ...(on === undefined ? {} : { target: on }),
          ...(amount === undefined ? {} : { amount }),
        })),
      },
    } as Values);
  };
  /** Uses of one money taken off, as their list on its page sends it. */
  const pressOff = async (
    { way, company }: Pick<Ends, 'way' | 'company'>,
    money: string | undefined,
    uses: readonly string[],
  ) =>
    press(owner, operation(`${way}_archive`), company, {
      ...(money === undefined ? {} : { recordId: money }),
      expectedRevision: money ? await revisionOf(way, money) : 1,
      arguments: { applicationIds: [...uses] },
    });
  /** A use that stands, and what it booked. */
  const readUse = async (
    way: Way,
    useId: string,
  ): Promise<ReadUse | undefined> => {
    const [one] = await query<{
      company: string;
      money: string;
      paper: string;
      amount: string;
      home: string | null;
      moneyHome: string;
      paperHome: string;
      control: string;
      account: string | null;
      kind: string | null;
      day: string | null;
    }>(
      `SELECT a.legal_entity_id::text AS company, ${end(way, 0)}::text AS money, ${end(way, 1)}::text AS paper,
              ${column(field(`${way}_amount`))}::text AS amount, CASE WHEN s.application_id IS NOT NULL THEN c.home_currency END AS home,
              s.source_home::text AS "moneyHome", s.target_home::text AS "paperHome", s.control_account_id::text AS control,
              s.result_account_id::text AS account, r.kind_role_id AS kind, x.accounting_date::text AS day
         FROM ${table(way)} a
         LEFT JOIN platform.open_item_settlements s ON s.application_id = a.record_id AND s.application_entity = $2
         LEFT JOIN platform.ledger_companies c ON c.company_id = a.legal_entity_id
         LEFT JOIN platform.ledger_accounts r ON r.account_id = s.result_account_id AND r.company_id = a.legal_entity_id
         LEFT JOIN platform.ledger_entries x ON x.entry_id = s.consequence_entry
        WHERE a.record_id = $1 AND a.archived_at IS NULL`,
      useId,
      entity(way),
    );
    if (!one) return undefined;
    const { company, money, paper: on, amount, home } = one;
    const at = (minor: string) => minorText(BigInt(minor), decimalsOf(home!));
    return {
      ...{ useId, company, money, paper: on, amount },
      ...(home
        ? {
            letGo: {
              money: at(one.moneyHome),
              paper: at(one.paperHome),
              control: one.control,
              result:
                one.kind === null
                  ? null
                  : one.kind === kindOfAccount('exchange_gain')
                    ? 'gain'
                    : 'loss',
              ...(one.account ? { account: one.account } : {}),
              ...(one.day ? { day: one.day } : {}),
            },
          }
        : {}),
    };
  };
  const todayOff = async (ends: Ends, uses: readonly string[]) => {
    const before = await entryIds();
    const said = await pressOff(ends, ends.money, uses);
    return { said, stands: await standing(ends, uses, before) };
  };
  const planOff = async (
    { way, company }: Pick<Ends, 'way' | 'company'>,
    money: string | undefined,
    uses: readonly string[],
  ): Promise<Plan> =>
    planning(async () =>
      takeMoneyOff(
        moneyUseOf(useOf(way)),
        { ...(money === undefined ? {} : { money }), uses },
        {
          ...{ company, books: await readBooks(company) },
          paper: (which, recordId) => readPaper(way, which, recordId),
          use: (useId) => readUse(way, useId),
        },
      ),
    );
  const blocksOff = async (
    ends: Ends,
    uses: readonly string[],
  ): Promise<Planned> => {
    const plan = await planOff(ends, ends.money, uses);
    if ('refused' in plan) return { ...plan, said: 'refused', stands: NOTHING };
    const planned = await inWords(ends, plan.planned, true);
    return { ...(await todayOff(ends, uses)), planned };
  };
  /** A draft, and the money that it is issued with. */
  const writeDraft = async (
    { way, company = COMPANY, currency = 'CAD', money }: Omit<Source, 'papers'>,
    draft: { readonly amount?: string; readonly day: string },
  ): Promise<Ends> => {
    const { money: type, party: side } = WAYS[way];
    const of = await party(side, company);
    const from =
      WAYS[way].from === 'credit'
        ? (
            await write({
              ...{ way: 'oil_credits_uses', company, currency, money },
              papers: [{ amounts: [money.amount], day: FIRST }],
            })
          ).money
        : await paper(type, company, of, { ...money, currency });
    return draftOf({ way, company, money: from }, currency, draft);
  };
  /** One more draft for whom this money is of. */
  const draftOf = async (
    { way, company, money }: Omit<Ends, 'papers'>,
    currency: string,
    { amount, day }: { readonly amount?: string; readonly day: string },
  ): Promise<Ends> => {
    const { paper: local } = WAYS[way];
    const made = await create(
      local,
      company,
      { name: 'A paper', currency, document_date: day, amount },
      {
        [sideOf(local)]: (await readPaper(way, 'money', money))!.party,
        ...(way === 'wick_held_uses'
          ? { held_for: await party('wick_work', company) }
          : {}),
      },
    );
    return { way, company, money, papers: [made] };
  };
  const pressJoined = (
    { way, company }: Pick<Ends, 'way' | 'company'>,
    {
      money,
      paper: draft,
    }: { readonly money?: string; readonly paper: string },
    currency = 'CAD',
    useId: string = randomUUID(),
  ) =>
    press(
      owner,
      operation(`${WAYS[way].paper}_action_issue`),
      company,
      { recordId: draft },
      {
        bank: WAYS[way].paper.endsWith('_back')
          ? banks.get(`${company} ${currency}`)
          : undefined,
        with: { ...(money === undefined ? {} : { source: money }), useId },
      },
    );
  const planJoined = (
    { way, company }: Pick<Ends, 'way' | 'company'>,
    asked: { readonly money?: string; readonly paper: string },
  ): Promise<Plan> =>
    planning(async () =>
      issueWithMoney(moneyUseOf(useOf(way)), asked, {
        ...{ company, books: await readBooks(company) },
        paper: (which, recordId) => readPaper(way, which, recordId),
        draft: (recordId) => readDraft(way, recordId),
      }),
    );
  const todayJoined = async (ends: Ends, currency = 'CAD') => {
    const before = await entryIds();
    const useId = randomUUID();
    const said = await pressJoined(
      ends,
      { money: ends.money, paper: ends.papers[0]! },
      currency,
      useId,
    );
    return {
      ...{ said, ids: [useId] },
      stands: await standing(ends, [useId], before),
    };
  };
  const blocksJoined = async (
    ends: Ends,
    currency = 'CAD',
  ): Promise<Planned & { ids: readonly string[] }> => {
    const plan = await planJoined(ends, {
      ...{ money: ends.money, paper: ends.papers[0]! },
    });
    if ('refused' in plan)
      return { ...plan, said: 'refused', stands: NOTHING, ids: [] };
    const planned = await inWords(ends, plan.planned, false);
    return { ...(await todayJoined(ends, currency)), planned };
  };
  const named = (ends: Ends, uses: Uses): Press => ({
    money: ends.money,
    uses: uses.map(([n, amount]) => ({ paper: ends.papers[n]!, amount })),
  });
  const NOTHING: Stands = { uses: [], papers: [], entries: [] };
  /** Pressed as today, and what stands there then. */
  const today = async (
    ends: Ends,
    uses: Uses,
  ): Promise<Outcome & { ids: readonly string[] }> => {
    const before = await entryIds();
    const ids = uses.map(() => randomUUID());
    const said = await pressUse(ends, named(ends, uses), owner, ids);
    return { said, ids, stands: await standing(ends, ids, before) };
  };
  /** What the blocks say, or their no. */
  const planning = async (work: () => Promise<PlannedPress>): Promise<Plan> => {
    try {
      return { planned: await work() };
    } catch (error) {
      if (!(error instanceof BehaviorRefusal)) throw error;
      return { refused: { code: error.code, value: error.value } };
    }
  };
  const planOf = (
    { way, company }: Pick<Ends, 'way' | 'company'>,
    asked: Press,
    mayPostJournals = true,
  ): Promise<Plan> =>
    planning(async () =>
      useMoney(
        moneyUseOf(useOf(way)),
        asked as Parameters<typeof useMoney>[1],
        await reading(way, company, mayPostJournals),
      ),
    );
  /** Planned by the blocks, and only then pressed. */
  const blocks = async (
    ends: Ends,
    uses: Uses,
  ): Promise<Planned & { ids: readonly string[] }> => {
    const plan = await planOf(ends, named(ends, uses));
    if ('refused' in plan)
      return { ...plan, said: 'refused', stands: NOTHING, ids: [] };
    const planned = await inWords(ends, plan.planned, false);
    return { ...(await today(ends, uses)), planned };
  };

  const counts = async (names: readonly string[]) =>
    new Map(
      (
        await query<{ name: string; n: string }>(
          names
            .map(
              (name) =>
                `SELECT '${name}' AS name, count(*)::text AS n FROM ${name}`,
            )
            .join(' UNION ALL '),
        )
      ).map(({ name, n }) => [name, n]),
    );
  /** The rows of every table that the act writes, and how often each paper was
   * written. Two are left out that hold the yes itself: it is written down
   * before the act begins, and stays. */
  const counted = async (): Promise<ReadonlyMap<string, string>> => {
    const [changed] = await query<{ n: string }>(
      `SELECT concat_ws(' ', ${papersOf.map((one) => `(SELECT sum(revision) FROM ${table(one)})`).join(', ')}) AS n`,
    );
    return (await counts(written)).set('papers', changed!.n);
  };
  /** Does this, and holds that the list of what the act writes is whole. */
  const wholeList = async (presses: () => Promise<unknown>) => {
    const all = (
      await query<{ name: string }>(
        `SELECT format('%I.%I', n.nspname, c.relname) AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE c.relkind IN ('r', 'p') AND NOT c.relispartition AND n.nspname IN ('platform', 'north_star_internal', 'north_star_module')
            AND c.relname NOT IN ('open_item_approval_grants', 'trust_action_invocations')`,
      )
    ).map(({ name }) => name);
    assert.ok(all.length > 400, String(all.length));
    const before = await counts(all);
    await presses();
    const grown = [...(await counts(all))].flatMap(([name, n]) =>
      before.get(name) === n ? [] : [name],
    );
    assert.deepEqual(
      grown.filter((name) => !written.includes(name)),
      [],
    );
    return grown.length;
  };
  /** Every row of this company that the act could write or change. */
  const rowsOf = async (company: string) => {
    const of = (name: string, own: string) =>
      query<Row>(
        `SELECT to_jsonb(r) AS r FROM ${name} r WHERE ${own} = $1 ORDER BY to_jsonb(r)::text`,
        company,
      );
    return Promise.all([
      ...[...ways, ...papersOf].map((local) =>
        of(table(local), 'legal_entity_id'),
      ),
      ...['ledger_entries', 'ledger_lines', 'open_item_settlements'].map(
        (name) => of(`platform.${name}`, 'company_id'),
      ),
    ]);
  };
  /** What stands on each account of a company, in each money and at home. */
  const balances = (company: string) =>
    query<Row>(
      `SELECT a.account_code AS code, l.currency_code AS currency, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS amount,
              sum(CASE l.side WHEN 'D' THEN l.home_amount ELSE -l.home_amount END)::text AS home
         FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
        WHERE l.company_id = $1 GROUP BY 1, 2
       HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) <> 0
           OR sum(CASE l.side WHEN 'D' THEN l.home_amount ELSE -l.home_amount END) <> 0 ORDER BY 1, 2`,
      company,
    );
  /** The entries whose two sides differ, in their own money or at home. */
  const unbalanced = async () => {
    const all = await query<{ id: string; off: boolean }>(
      `SELECT entry_id::text AS id, sum(CASE side WHEN 'D' THEN amount ELSE -amount END) <> 0
              OR coalesce(sum(CASE side WHEN 'D' THEN home_amount ELSE -home_amount END), 0) <> 0 AS off
         FROM platform.ledger_lines GROUP BY 1`,
    );
    assert.ok(all.length > 20, String(all.length));
    return all.filter(({ off }) => off);
  };

  // ------------------------------------------------------------------ the company

  /** One more company of the same owner. */
  const anotherCompany = async (code = 'OTHER') => {
    const recordId = randomUUID();
    sure(
      await driver.invoke(
        owner,
        id('operation.legal_entity_create'),
        {
          recordId,
          relations: {},
          values: {
            [id('field.legal_entity_name')]: 'The other company',
            [id('field.legal_entity_code')]: code,
            [id('field.legal_entity_is_default')]: false,
            [id('field.legal_entity_status')]: id(
              'option.legal_entity_status_active',
            ),
          },
        },
        false,
      ),
      'another company',
    );
    return recordId;
  };
  /** Its books begin on this day, with one account of each kind. */
  const begin = async (company: string, day: string) => {
    await books.trusted(
      ['SELECT north_star_internal.ledger_provision_company($1)', [company]],
      [
        'SELECT north_star_internal.ledger_set_books_start($1,$2)',
        [company, day],
      ],
      ...KINDS.map(
        ([kind, code]) =>
          [
            'SELECT north_star_internal.ledger_put_account($1,gen_random_uuid(),$2,$3,$4,true)',
            [company, code, kindOfAccount(kind), `An account, ${kind}`],
          ] as const,
      ),
      [
        "UPDATE platform.ledger_companies SET home_currency='CAD', home_currency_from='said' WHERE company_id=$1",
        [company],
      ],
    );
  };
  /** It uses other currencies beside its own, at these rates. */
  const abroad = async (
    company: string,
    rates: Parameters<typeof setUpOtherCurrencies>[2],
  ) => {
    const client = await at.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `SELECT set_config('north_star.tenant_id',tenant_id::text,true),set_config('north_star.environment_id',environment_id::text,true)
           FROM platform.ledger_companies WHERE company_id=$1`,
        [company],
      );
      await setUpOtherCurrencies(client, company, rates);
      for (const [n, currency] of Object.keys(rates).entries()) {
        const account = randomUUID();
        await client.query(
          "SELECT north_star_internal.ledger_put_account($1,$2,$3,'northstar.ledger:role.cash',$4,true)",
          [company, account, `10${String(n + 3)}0`, `Bank in ${currency}`],
        );
        await sayAccountCurrency(client, account, currency);
        banks.set(`${company} ${currency}`, account);
      }
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  };
  /** Somebody who may do all that the owner may, but post a journal. In every
   * company: who may use money in one alone hears “not allowed” of whatever is
   * refused (`pressedNowhere` looks for the money among the uses). */
  const noJournals = async (): Promise<Run> => {
    const run: Run = (work) =>
      at.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=buyer' } },
        work,
      );
    const { tenantId, environmentId, principalId } = await run((view) =>
      Promise.resolve(trustedContextForRequestRuntimeView(view)),
    );
    const [key, scope] = [randomUUID(), [tenantId, environmentId]];
    await query(
      'UPDATE platform.current_policy_memberships SET revoked_at = now() WHERE principal_id = $1 AND revoked_at IS NULL',
      principalId,
    );
    await query(
      'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
      ...[...scope, key, `part-${key.slice(0, 8)}`],
    );
    await query(
      `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT DISTINCT ON (permission_id) $1::uuid,$2::uuid,$3::uuid,permission_id,resource_id FROM platform.current_policy_permission_grants
        WHERE revoked_at IS NULL AND tenant_id = $1 AND permission_id <> 'northstar.ledger:permission.journal_post'
        ORDER BY permission_id, resource_id`,
      ...[...scope, key],
    );
    await query(
      `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)`,
      ...[...scope, principalId, key],
    );
    return run;
  };
  const inUse = (company: string, code: string, active: boolean) =>
    books.trusted([
      'UPDATE platform.ledger_accounts SET active=$3 WHERE company_id=$1 AND account_code=$2',
      [company, code, active],
    ]);
  /** The books are closed through this day, or open again. */
  const close = (company: string, day: string | null) =>
    books.trusted(
      ['SET LOCAL session_replication_role = replica', []],
      [
        'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
        [company, day],
      ],
    );
  return {
    ...{ write, today, blocks, planOf, pressUse, paper, act, party, another },
    ...{ counted, wholeList, rowsOf, unbalanced, readPaper, readBooks },
    ...{ anotherCompany, begin, abroad, inUse, noJournals, close },
    ...{ pressOff, planOff, todayOff, blocksOff, readUse, balances },
    ...{
      writeDraft,
      draftOf,
      pressJoined,
      planJoined,
      todayJoined,
      blocksJoined,
    },
  };
}
/** The tables that every such act writes, besides its own. */
const WRITTEN: readonly string[] = [
  ...[
    ...['ledger_entries', 'ledger_lines', 'open_item_settlements'],
    ...['record_creation_batches', 'record_creation_occurrences'],
    ...['workflow_event_sources', 'trust_outbox', 'trust_domain_events'],
    ...['trust_business_change_documents', 'semantic_operation_receipts'],
  ].map((one) => `platform.${one}`),
  'north_star_internal.ledger_entry_plans',
];
const KINDS: readonly (readonly [kind: string, code: string])[] = [
  ['expense', '6010'],
  ['payable', '2010'],
  ['cash', '1010'],
  ['revenue', '4010'],
  ['receivable', '1210'],
  ['undeposited_funds', '1020'],
  ['other_expense', '6950'],
  ['other_current_liability', '2400'],
  ['supplier_prepayments', '1400'],
];

const cents = (amount: string): bigint => {
  const [whole, back = ''] = amount.split('.');
  return BigInt(whole! + back.padEnd(2, '0'));
};
/** An amount without zeros at its end: stored ones are as long as their box. */
const bare = (value: unknown): string => {
  const text = String(value);
  return text.includes('.') ? text.replace(/\.?0+$/u, '') : text;
};
