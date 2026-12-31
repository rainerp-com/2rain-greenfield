/**
 * BOOKS-EXAM-1: the company opened in the program, with the books of the
 * months before the exam. Every paper goes in the way a person enters it:
 * typed, issued, paid. The same doors serve the check of the answers.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { COMPANY } from '../agent/agent-world.js';
import {
  withMonthlyBooks,
  type Json,
  type MonthlyBooksWorld,
} from '../helpers/monthly-books-world.js';
import {
  BILL,
  BILL_PAID,
  BILL_USE,
  companyChanges,
  DRAFT,
  HIRE,
  INVOICE,
  JOB,
  MONEY_IN,
  MONEY_USE,
  NS,
  ORDER,
  role,
} from './company.js';
import {
  BANK,
  isPaper,
  legsOf,
  said,
  together,
  type Books,
  type Event,
  type Hire,
  type Month,
} from './month.js';

const field = (type: string, name: string) => `${NS}:field.${type}_${name}`;
const relation = (type: string, name: string) =>
  `${NS}:relation.${type}_${name}`;
/** 120.50 as a form sends it: 120.5. */
const plain = (amount: string) =>
  amount.replace(/\.0+$/u, '').replace(/(\.\d*[1-9])0+$/u, '$1');
const LINE = 'bookkeeping_draft_line';
const HEAD = DRAFT.split('.').at(-1)!;

export type Seat = Awaited<ReturnType<typeof seatOf>>;

/** The accounts and the invented taxes, as an installer enters them. */
async function chart(w: MonthlyBooksWorld, books: Books) {
  const scope = [w.tenantId, w.environmentId];
  // The company the program ships with has accounts of its own: ours replace
  // those of the same number and the rest are switched off.
  const { rows: there } = await w.pool.query<{
    code: string;
    id: string;
    kind: string;
  }>(
    'SELECT account_code AS code, account_id AS id, kind_role_id AS kind FROM platform.ledger_accounts WHERE company_id=$1',
    [COMPANY],
  );
  const put = (
    id: string,
    code: string,
    kind: string,
    label: string,
    active = true,
  ) =>
    w.asOwner(
      'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,$6)',
      [COMPANY, id, code, kind, label, active],
    );
  for (const old of there) {
    const ours = books.accounts.find(
      ([code, kind]) => code === old.code && role(kind) === old.kind,
    );
    if (!ours) await put(old.id, `X${old.code}`, old.kind, 'Not used', false);
  }
  const ids = new Map<string, string>();
  for (const [code, kind, label] of books.accounts) {
    const id =
      there.find((old) => old.code === code && old.kind === role(kind))?.id ??
      randomUUID();
    await put(id, code, role(kind), label);
    ids.set(code, id);
  }
  const receipt = async (action: string) => {
    const id = randomUUID();
    await w.pool.query(
      `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
       VALUES ($1,$2,$3,$4,$5,repeat('c',64),'{}')`,
      [...scope, id, randomUUID(), action],
    );
    return id;
  };
  await w.pool.query(
    "INSERT INTO platform.tax_places(tenant_id,environment_id,jurisdiction_id,label) VALUES ($1,$2,'the-quay','The quay')",
    scope,
  );
  for (const [code, taxes] of Object.entries(books.codes))
    await w.pool.query('SELECT north_star_internal.tax_put_code($1,$2,$3,$4)', [
      ...scope,
      JSON.stringify({
        code,
        label: taxes.length
          ? taxes
              .map(
                (id) => `${books.taxes[id]!.label} ${books.taxes[id]!.rate} %`,
              )
              .join(' and ')
          : 'No tax',
        active: true,
        version: {
          effectiveFrom: '2020-01-01',
          components: taxes.map((id) => ({
            componentId: id,
            jurisdictionId: 'the-quay',
            label: books.taxes[id]!.label,
            ratePercent: books.taxes[id]!.rate,
            recoverablePercent: books.taxes[id]!.claimed,
          })),
        },
      }),
      await receipt('putCode'),
    ]);
  await w.pool.query(
    `INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
       registration_number,effective_from,receipt_id) VALUES ($1,$2,gen_random_uuid(),$3,'the-quay','NO-77','2020-01-01',$4)`,
    [...scope, COMPANY, await receipt('putRegistration')],
  );
  const chosen = (kind: string, qualifier: string | null, id: string) =>
    w.pool.query(
      `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id${qualifier === null ? '' : ',qualifier'})
       VALUES ($1,$2,$3,$4,$5${qualifier === null ? '' : ',$6'})`,
      [
        ...scope,
        COMPANY,
        role(kind),
        id,
        ...(qualifier === null ? [] : [qualifier]),
      ],
    );
  for (const [id, tax] of Object.entries(books.taxes))
    for (const [code, kind, label] of [
      [tax.payable, 'tax_payable', `${tax.label} collected`],
      [tax.recoverable, 'tax_recoverable', `${tax.label} claimed back`],
    ] as const) {
      const account = randomUUID();
      await put(account, code, role(kind), label);
      ids.set(code, account);
      await chosen(kind, id, account);
    }
  return ids;
}

const HANDS = 6;
async function sideBySide<T>(
  all: readonly T[],
  work: (one: T) => Promise<unknown>,
): Promise<void> {
  const left = [...all];
  await Promise.all(
    Array.from({ length: HANDS }, async () => {
      for (let one = left.shift(); one !== undefined; one = left.shift())
        await work(one);
    }),
  );
}

async function seatOf(w: MonthlyBooksWorld, books: Books) {
  const ids = await chart(w, books);
  const parties = new Map<string, string>();
  /** Of each paper, hire, job and order by its own name: its record. */
  const papers = new Map<string, string>();
  const done = async (local: string, input: Json) => {
    const answer = await w.world.invoke(local, input as never);
    assert.equal(
      answer.outcome,
      'succeeded',
      `${local}: ${JSON.stringify(answer)}`,
    );
  };
  const create = async (
    type: string,
    values: Readonly<Record<string, string | undefined>>,
    links: Readonly<Record<string, string | undefined>> = {},
  ) => {
    const recordId = randomUUID();
    const given = (
      all: Readonly<Record<string, string | undefined>>,
      name: typeof field,
    ) =>
      Object.fromEntries(
        Object.entries(all).flatMap(([key, value]) =>
          value === undefined ? [] : [[name(type, key), value]],
        ),
      );
    await done(`${type}_create`, {
      recordId,
      ...(type === 'party' ? {} : { legalEntityId: COMPANY }),
      values: given(values, field),
      relations: given(links, relation),
    });
    return recordId;
  };
  const party = async (key: string, name: string, number = key) => {
    parties.set(key, await create('party', { number, name }));
  };
  const partyOf = (key: string) => {
    const id = parties.get(key);
    assert.ok(id, `no party ${key}`);
    return id;
  };
  const roleOf = (code: string) =>
    role(books.accounts.find(([one]) => one === code)![1]);
  const currency = books.currency;

  /** What happened goes into the program; answers with the record it made. */
  const enter = async (event: Event): Promise<string> => {
    if (event.do === 'journal') {
      const head = await create(HEAD, {
        kind: `${NS}:option.${HEAD}_kind_manual`,
        currency,
        date: event.date,
        memo: event.memo,
      });
      for (const [at, [code, side, amount]] of event.lines.entries()) {
        const tax = Object.values(books.taxes).find(
          ({ payable, recoverable }) =>
            payable === code || recoverable === code,
        );
        const lineId = randomUUID();
        await done(`${LINE}_create`, {
          recordId: lineId,
          legalEntityId: COMPANY,
          relations: { [relation(LINE, 'draft')]: head },
          values: {
            [field(LINE, 'number')]: String(at + 1),
            [field(LINE, 'account_code')]: code,
            [field(LINE, 'side')]:
              `${NS}:option.${LINE}_side_${side === 'D' ? 'debit' : 'credit'}`,
            [field(LINE, 'amount')]: plain(amount),
            ...(tax && {
              [field(`custom_${LINE}`, 'tax')]: tax.label,
              [field(`custom_${LINE}`, 'tax_use')]:
                `${NS}:option.custom_${LINE}_tax_use_payment`,
            }),
          },
        });
      }
      await done(`${HEAD}_ready`, { recordId: head, expectedRevision: 1 });
      await done(`${HEAD}_post`, { recordId: head, expectedRevision: 2 });
      if (event.key) papers.set(event.key, head);
      return head;
    }
    if (isPaper(event)) {
      const buys = event.do === 'bill';
      const type = buys ? BILL : INVOICE;
      const id = await create(
        type,
        { name: event.key, currency, document_date: event.date },
        {
          [buys ? 'supplier' : 'customer']: partyOf(event.party),
          order: event.order && papers.get(event.order),
          hire: event.hire && papers.get(event.hire),
        },
      );
      for (const [at, line] of event.lines.entries())
        await create(
          `${type}_lines`,
          {
            line_number: String(at + 1),
            item: line.what,
            amount: plain(line.amount),
            posting_role: roleOf(line.account),
            account_number: line.account,
            tax_code: line.code,
          },
          { parent: id, job: line.job && papers.get(line.job) },
        );
      await w.issue(type, id);
      papers.set(event.key, id);
      return id;
    }
    const pays = event.do === 'pay';
    const type = pays ? BILL_PAID : MONEY_IN;
    const amount = said(Math.abs(legsOf(books, event)[BANK]!));
    const id = await create(
      type,
      {
        name: Object.keys(event.on).join(' '),
        currency,
        document_date: event.date,
        amount: plain(amount),
      },
      { [pays ? 'supplier' : 'customer']: partyOf(event.party) },
    );
    await w.issue(type, id, ids.get(BANK));
    await done(`${pays ? BILL_USE : MONEY_USE}_create`, {
      recordId: id,
      expectedRevision: 2,
      arguments: {
        lines: Object.entries(event.on).map(([key, part]) => ({
          applicationId: randomUUID(),
          target: papers.get(key)!,
          amount: plain(part),
        })),
      },
    });
    return id;
  };

  const hire = async (one: Hire) => {
    papers.set(
      one.key,
      await create(
        HIRE,
        {
          name: one.key,
          currency,
          from: one.from,
          until: one.until,
          deposit: plain(one.deposit),
        },
        { customer: partyOf(one.party) },
      ),
    );
  };
  /** What the shop floor wrote down in the month: it moves no money. */
  const floor = async (month: Month) => {
    for (const one of month.jobs)
      papers.set(
        one.key,
        await create(
          JOB,
          {
            name: one.key,
            currency,
            what: one.what,
            agreed_price: plain(one.price),
          },
          { customer: partyOf(one.party) },
        ),
      );
    for (const one of month.orders)
      papers.set(
        one.key,
        await create(
          ORDER,
          {
            name: one.key,
            currency,
            what: one.what,
            ordered_on: one.date,
            agreed_before_tax: plain(one.agreed),
          },
          { supplier: partyOf(one.party) },
        ),
      );
    for (const one of month.hires) await hire(one);
  };
  /**
   * Many events, some side by side: month after month, and in each its papers
   * before the money that settles them.
   */
  const enterAll = async (events: readonly Event[]) => {
    const made = new Map<Event, string>();
    const waves = new Map<string, Event[]>();
    for (const event of events) {
      const first = event.do === 'bill' || event.do === 'invoice';
      const wave = `${event.date.slice(0, 7)} ${first ? '1' : '2'}`;
      waves.set(wave, [...(waves.get(wave) ?? []), event]);
    }
    for (const [, wave] of [...waves].sort(([a], [b]) => (a < b ? -1 : 1)))
      await sideBySide(wave, async (event) => {
        made.set(event, await enter(event));
      });
    return made;
  };
  /** The five months, then the door shut on them. */
  const history = async () => {
    await sideBySide(books.parties, ({ key, name }) => party(key, name));
    await sideBySide(books.hires, hire);
    await enterAll(books.events);
    await w.closeThrough(books.closedThrough);
  };
  const numberOf = async (recordId: string) => {
    const { rows } = await w.pool.query<{ n: string }>(
      'SELECT entry_number::text AS n FROM platform.ledger_entries WHERE record_id=$1 ORDER BY entry_number LIMIT 1',
      [recordId],
    );
    return Number(rows[0]?.n);
  };
  const standing = async () =>
    together([
      Object.fromEntries(
        Object.entries(await w.books()).map(([code, net]) => [
          code,
          Number(net),
        ]),
      ),
    ]);
  return {
    w,
    books,
    ids,
    parties,
    papers,
    enter,
    enterAll,
    party,
    floor,
    history,
    numberOf,
    standing,
    done,
  };
}

export const withSeat = (
  slug: string,
  books: Books,
  run: (seat: Seat) => Promise<void>,
  changes: readonly Json[] = companyChanges(),
  /** EXPLAIN-1: what a test adds to the company's own changes. */
  more: readonly Json[] = [],
) =>
  withMonthlyBooks(
    slug,
    [...changes, ...more],
    async (w) => run(await seatOf(w, books)),
    // Its papers are of June 2026 and after, whenever this runs.
    { booksStart: '2026-04-01' },
  );
