/**
 * BOOKS-HANDS-1: a company that made its own papers this morning: a docket with
 * lines that it owes, and what it pays for it. No code knows these types; names
 * and amounts are invented, and no screen of it offers a currency.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { draftSettlement } from '../../packages/customization/src/index.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import {
  OperationsAgentSession,
  type OperationsAgentSessionOptions,
  type PlanForApproval,
  type PlannedDeed,
} from '../../packages/operations-agent/src/session.js';
import {
  planMay,
  type AiLimit,
} from '../../packages/operations-agent/src/run-rights.js';
import type { ConfirmationSettings } from '../../packages/operations-agent/src/risk.js';
import { refusalWords } from '../../apps/web/src/refusal-words.js';
import { COMPANY } from '../agent/agent-world.js';
import { PRICE_RULES, PRICE_SETUP } from './line-prices-fixture.js';
import { booksAuthored, NS, type Json } from './monthly-books-designs.js';
import {
  BOOKS_CALENDAR,
  today,
  type MonthlyBooksWorld,
} from './monthly-books-world.js';

export const DOCKET = 'custom_quarry_docket';
export const PAID = 'custom_quarry_payment';
export const PUT = 'custom_quarry_payment_use';
export const entity = (local: string) => `${NS}:entity.${local}`;

export const ORDER = 'custom_quarry_order';
/** An order in a currency of its own, and which order a docket comes from. */
export const orderChanges = (): readonly Json[] => [
  {
    kind: 'addRecordType',
    label: 'Quarry order',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
    ],
  },
  ...handsChanges(),
  {
    kind: 'addLink',
    entity: entity(DOCKET),
    label: 'Order',
    target: entity(ORDER),
  },
  // Where a paper, or the order it comes from, says its bank account itself.
  ...[PAID, ORDER].map((type) => ({
    kind: 'addField',
    entity: entity(type),
    field: { label: 'Account', type: 'text' },
  })),
  {
    kind: 'addLink',
    entity: entity(PAID),
    label: 'Order',
    target: entity(ORDER),
  },
];

export function handsChanges(): readonly Json[] {
  const paper = {
    kind: 'changeSet',
    patches: openDocument(
      entity(DOCKET),
      'Quarry docket',
      entity('party'),
      'QD',
      'debit',
      'payable',
    ),
  } as unknown as Json;
  const payment = draftSettlement(booksAuthored([paper]), 'Quarry payment', {
    target: entity(DOCKET),
    applicationLabel: 'Quarry payment use',
    prefix: 'QP',
  });
  assert.ok(payment);
  return [paper, payment as unknown as Json];
}

export const INVOICE = 'custom_quarry_invoice';
/** What it is owed, by a paper of its own as well. */
export const invoiceChange = (): Json =>
  ({
    kind: 'changeSet',
    patches: openDocument(
      entity(INVOICE),
      'Quarry invoice',
      entity('party'),
      'QI',
      'debit',
      'receivable',
    ),
  }) as unknown as Json;

/** Such an invoice, and the customer's payment that is put on it. */
export function receiptChanges(): readonly Json[] {
  const receipt = draftSettlement(
    booksAuthored([invoiceChange()]),
    'Quarry receipt',
    {
      target: entity(INVOICE),
      applicationLabel: 'Quarry receipt use',
      prefix: 'QR',
      goesTo: 'bank',
    },
  );
  assert.ok(receipt);
  return [invoiceChange(), receipt as unknown as Json];
}

const runsAll = new Proxy({} as ConfirmationSettings, {
  get: () => 'run',
});

/** The assistant's own session, as the panel opens it, and its three moves. */
export function assistantOf(
  w: { readonly app: Pick<MonthlyBooksWorld['app'], 'runtime'> },
  {
    actor = 'manager',
    company = COMPANY as string,
    yes = () => true,
    kept = false,
    limits = [],
    employee = false,
    letters,
    parts,
  }: {
    readonly actor?: string;
    readonly company?: string;
    readonly yes?: (card: PlanForApproval) => boolean | Promise<boolean>;
    /** Its plans are kept, as in a chat that goes on by itself. */
    readonly kept?: boolean;
    /** What the company does not let the AI do, or not without a yes. */
    readonly limits?: readonly AiLimit[];
    /** An AI employee whose owner lets it do everything without asking. */
    readonly employee?: boolean;
    /** How long one answer of a tool may be. */
    readonly letters?: number;
    /** What its host closes. */
    readonly parts?: OperationsAgentSessionOptions['parts'];
  } = {},
) {
  const cards: PlanForApproval[] = [];
  const session = new OperationsAgentSession({
    runtime: w.app.runtime,
    personHeaders: { cookie: `northstar-demo-actor=${actor}` },
    companyId: company,
    businessCalendar: BOOKS_CALENDAR,
    immediateEdits: firstPartyImmediateEdits(),
    refusalWords,
    ...(parts && { parts }),
    ...(letters && { maximumResultCharacters: letters }),
    ...(kept && {
      keeper: {
        chat: 'none',
        hears: () => Promise.resolve(null),
        limits: () => Promise.resolve(limits),
        may: (steps) => Promise.resolve(planMay(limits, true, steps)),
        begin: ({ input }: PlannedDeed) =>
          Promise.resolve({ key: randomUUID(), input, showed: [] }),
        ended: <T>(_plan: string, result: T) => Promise.resolve(result),
      },
    }),
    ...(!kept &&
      limits.length && {
        limits: {
          read: () => Promise.resolve(limits),
          somebodyThere: () => true,
        },
      }),
    ...(employee && {
      aiEmployee: {
        confirmation: () => Promise.resolve(runsAll),
        approvedArgument: 'approvedByPerson',
      },
    }),
    approve: async (card) => {
      cards.push(card);
      return yes(card);
    },
  });
  const call = async (tool: string, input: unknown): Promise<Json> => {
    const { content } = await session.call(tool, input);
    return content as Json;
  };
  const plan = (...intents: Json[]) => call('erp_plan', { intents });
  let at = 0;
  /** What each step that was carried out answered. */
  const done: Json[] = [];
  return {
    session,
    cards,
    done,
    call,
    plan,
    async planned(...intents: Json[]) {
      const said = await plan(...intents);
      assert.equal(typeof said.planId, 'string', JSON.stringify(said));
    },
    /** Why a plan was refused, in the words the assistant gets. */
    async refused(...intents: Json[]) {
      const said = await plan(...intents);
      assert.equal(said.planId, undefined, JSON.stringify(said));
      return String(said.error ?? said.reason);
    },
    /** Planned, agreed to, carried out and read back; the records by step. */
    async does(...intents: Json[]) {
      const planned = await plan(...intents);
      assert.equal(typeof planned.planId, 'string', JSON.stringify(planned));
      const carried = await call('erp_execute', {
        planId: planned.planId,
        executionIdempotencyKey: `hands-${String((at += 1))}`,
      });
      done.push(...(carried.steps as Json[]));
      const read = await call('erp_verify', {
        operationSessionId: planned.planId,
      });
      assert.equal(read.verified, true, JSON.stringify([carried, read]));
      return (read.steps as { recordId: string }[]).map((s) => s.recordId);
    },
    /** A record is looked up before anything is planned on it. */
    look: (type: string, recordId: string) =>
      call('erp_query', {
        queryId: `${NS}:query.${type}_get`,
        arguments: { recordId },
      }),
  };
}
export type Assistant = ReturnType<typeof assistantOf>;

/** A person's own papers of these types, by the way of their forms. */
export function byHand(w: MonthlyBooksWorld) {
  const made = async (local: string, input: Json) => {
    const done = await w.world.invoke(local, input as never);
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  const own = (type: string, all: Json) =>
    Object.fromEntries(
      Object.entries(all).map(([k, v]) => [`${NS}:field.${type}_${k}`, v]),
    );
  const link = (type: string, name: string) => `${NS}:relation.${type}_${name}`;
  return {
    made,
    own,
    link,
    async docket(
      supplier: string,
      name: string,
      amounts: readonly string[],
      {
        currency = 'CAD',
        company = COMPANY as string,
        issued = true,
        type = DOCKET,
      } = {},
    ) {
      const recordId = randomUUID();
      await made(`${type}_create`, {
        recordId,
        legalEntityId: company,
        values: own(type, { name, currency, document_date: today() }),
        relations: {
          [link(type, type === INVOICE ? 'customer' : 'supplier')]: supplier,
        },
      });
      for (const [at, amount] of amounts.entries())
        await made(`${type}_lines_create`, {
          recordId: randomUUID(),
          legalEntityId: company,
          values: own(`${type}_lines`, {
            line_number: String(at + 1),
            item: `Stone ${String(at + 1)}`,
            amount,
          }),
          relations: { [link(`${type}_lines`, 'parent')]: recordId },
        });
      if (issued) await w.issue(type, recordId, undefined, company);
      return recordId;
    },
    async payment(
      supplier: string,
      amount: string,
      account: string | null,
      { currency = 'CAD', company = COMPANY as string } = {},
    ) {
      const recordId = randomUUID();
      await made(`${PAID}_create`, {
        recordId,
        legalEntityId: company,
        values: own(PAID, {
          name: 'By hand',
          currency,
          document_date: today(),
          amount,
        }),
        relations: { [link(PAID, 'supplier')]: supplier },
      });
      if (account !== null)
        await w.issue(
          PAID,
          recordId,
          w.accounts.get(`${company} ${account}`),
          company,
        );
      return recordId;
    },
    use: (recordId: string, on: readonly (readonly [string, string])[]) =>
      made(`${PUT}_create`, {
        recordId,
        expectedRevision: 2,
        arguments: {
          lines: on.map(([target, amount]) => ({
            applicationId: randomUUID(),
            target,
            amount,
          })),
        },
      }),
  };
}

/** What a record booked: account, side and cents, in one order. */
export const legs = async (w: MonthlyBooksWorld, recordId: string) =>
  (
    await w.pool.query<{ leg: string }>(
      `SELECT a.account_code || ' ' || l.side || ' ' || l.amount || ' ' || l.currency_code AS leg
         FROM platform.ledger_entries e
         JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, entry_id)
         JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
        WHERE e.record_id = $1 ORDER BY 1`,
      [recordId],
    )
  ).rows.map(({ leg }) => leg);

/** Papers whose lines start from a price list: so the design names the lists. */
export const priceChanges = (): readonly Json[] =>
  [...PRICE_SETUP, PRICE_RULES[0]!].map((one) => one.draft() as Json);
