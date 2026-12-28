/**
 * TASKS-RENTAL: the days of the rental company, task by task in the order of
 * FORTY-TASKS.md. Each task says its amounts, its stock of machines and its
 * entries, is undone, and is done once more for the next one.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';

import { catalogDefinition } from '../../packages/customization/src/document-generation-draft.js';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { registerDocumentEmailWork } from '../../packages/postgres-provider/src/document-email.js';
import { COMPANY } from '../agent/agent-world.js';
import { put } from './hire-corrections.js';
import { testSender } from './document-email-world.js';
import { linkLaterPages } from './link-later-world.js';
import { preparing } from './prepared-bills.js';
import { when, words as allWords } from './proof-world.js';
import {
  BILL,
  BILL_PAYMENT,
  EQUIPMENT,
  FEE,
  HELD,
  HIRE,
  INVOICE,
  JOB,
  MACHINE,
  PAYMENT,
  READY,
  REFUND,
  RENT,
  RENTAL_STEPS,
  BOOKED_REPORT,
  REPORT,
  YARD,
  YARD_INVOICE,
  YARD_RENT,
  stateReport,
} from './tasks-rental-design.js';
import { composeSteps } from './three-in-one-setup.js';
import { openPapers, type Papers } from './tasks-rental-sign.js';
import {
  date,
  moment,
  type Person,
  type Rental,
} from './tasks-rental-world.js';

const N = 'northstar.app:';
/** A page as words, without what stands above it on every page. */
const words = (html: string) => allWords(html).replace(/^.* Fence \d+ /u, '');

/** Tasks 1 and 2, the short way: the books of day 1 and the opening money. */
export async function arrange(r: Rental) {
  const { nora, books } = r;
  await r.clock(moment(1, '08:00'));
  assert.equal(
    await books('books_start_set', { date: date(1), expectedPrior: '' }),
    'succeeded',
  );
  assert.equal(
    await books('chart_setup', {
      starter: 'canada',
      version: '3',
      jurisdiction: 'CA',
    }),
    'succeeded',
  );
  const account = (
    code: string,
    kind: string,
    label: string,
    active = 'yes',
    prior: readonly [string, string] = ['', ''],
  ) =>
    books('account_put', {
      code,
      kind,
      label,
      active,
      expectedLabel: prior[0],
      expectedActive: prior[1],
    });
  assert.equal(
    await account('1000', 'cash', 'Cash on hand', 'no', [
      'Cash on hand',
      'yes',
    ]),
    'succeeded',
  );
  for (const [code, kind, label] of [
    ['1590', 'accumulated_depreciation', 'Accumulated depreciation'],
    ['6200', 'expense', 'Depreciation'],
  ] as const)
    assert.equal(await account(code, kind, label), 'succeeded', code);
  assert.equal(
    await books('fixed_asset_accounts', {
      accumulatedAccountCode: '1590',
      expenseAccountCode: '6200',
      disposalAccountCode: '6900',
    }),
    'succeeded',
  );
  // The owner puts 60,000.00 into the bank.
  const journal = randomUUID();
  const typed = (name: string) => `${N}field.bookkeeping_draft_${name}`;
  await nora.press('bookkeeping_draft_create', {
    recordId: journal,
    legalEntityId: COMPANY,
    values: {
      [typed('kind')]: `${N}option.bookkeeping_draft_kind_manual`,
      [typed('currency')]: 'CAD',
      [typed('date')]: date(1),
      [typed('memo')]: 'Money of the owner',
    },
    relations: {},
  });
  for (const [index, [account, side]] of (
    [
      ['1010', 'debit'],
      ['3000', 'credit'],
    ] as const
  ).entries())
    await nora.press('bookkeeping_draft_line_create', {
      recordId: randomUUID(),
      legalEntityId: COMPANY,
      relations: { [`${N}relation.bookkeeping_draft_line_draft`]: journal },
      values: {
        [typed('line_number')]: String(index + 1),
        [typed('line_account_code')]: account,
        [typed('line_side')]: `${N}option.bookkeeping_draft_line_side_${side}`,
        [typed('line_amount')]: '60000',
      },
    });
  await nora.press('bookkeeping_draft_ready', {
    recordId: journal,
    expectedRevision: 1,
  });
  assert.equal(
    await nora.tried('bookkeeping_draft_post', {
      recordId: journal,
      expectedRevision: 2,
    }),
    'succeeded',
  );
  assert.deepEqual(await r.accounts(), {
    '1010': '60000.00',
    '3000': '-60000.00',
  });
}

/** What the days keep for one another. */
export interface Days {
  readonly papers: Papers;
  readonly aldo: string;
  readonly tamsin: string;
  readonly brightwater: string;
  readonly l1: string;
  readonly l2: string;
  readonly hires: Record<string, string>;
}
const START = { '1010': '60000.00', '3000': '-60000.00' };
const LOADERS = { '1010': '31200.00', '1500': '28800.00', '3000': '-60000.00' };
/** The register: number, cost and whether it was taken back. */
const register = async (r: Rental) =>
  (
    await r.pool.query<{ number: string; cost: string; back: boolean }>(
      `SELECT n.asset_number::text AS number, a.cost::text AS cost, a.withdrawn_at IS NOT NULL AS back
         FROM platform.fixed_assets a JOIN platform.fixed_asset_numbers n USING (tenant_id,environment_id,company_id,asset_id)
        WHERE a.company_id=$1 ORDER BY n.asset_number`,
      [COMPANY],
    )
  ).rows
    .filter(({ back }) => !back)
    .map(({ number, cost }) => [number, (Number(cost) / 100).toFixed(2)]);

/** 5. Buy two loaders and put them in use. */
export async function buyLoaders(r: Rental) {
  const { nora, clock, accounts, books } = r;
  const supplier = await r.w.party('Hartwell Machines');
  let numbers = 0;
  const bought = async (...items: string[]) => {
    const bill = await nora.create(
      BILL,
      { name: items.join(', '), currency: 'CAD', document_date: date(1) },
      { supplier },
    );
    for (const [index, item] of items.entries())
      await nora.create(
        `${BILL}_lines`,
        {
          line_number: String(index + 1),
          item,
          amount: '14400',
          posting_role: EQUIPMENT,
        },
        { parent: bill },
      );
    assert.equal(await nora.issue(BILL, bill), 'succeeded');
    return bill;
  };
  const paid = async (bills: readonly string[], day: number) => {
    const payment = await nora.create(
      BILL_PAYMENT,
      {
        name: 'Loaders',
        currency: 'CAD',
        amount: '28800',
        document_date: date(day),
      },
      { supplier },
    );
    assert.equal(await nora.issue(BILL_PAYMENT, payment), 'succeeded');
    const uses: string[] = [];
    for (const bill of bills) {
      uses.push(randomUUID());
      assert.equal(
        await nora.use(
          'custom_bills_paid',
          BILL_PAYMENT,
          payment,
          bill,
          '28800',
          uses.at(-1),
        ),
        'succeeded',
      );
    }
    return { payment, uses };
  };
  /** The equipment lines of a bill's entry, as its journal numbers them. */
  const equipment = async (bill: string) =>
    (
      await r.pool.query<{ entry: string; line: string; cents: string }>(
        `SELECT e.entry_number::text AS entry, l.line_number::text AS line, l.amount::text AS cents
           FROM platform.ledger_entries e JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id)
          WHERE e.record_id=$1 AND l.role_id=$2 AND l.side='D' ORDER BY l.line_number`,
        [bill, EQUIPMENT],
      )
    ).rows;
  const inService = async (bill: string, name: string, at: number) => {
    const lines = await equipment(bill);
    // ASSET-LINES-1: a journal line for each loader of the bill.
    assert.deepEqual(
      lines.map(({ cents }) => cents),
      ['1440000', '1440000'],
      'two loaders on one bill became one journal line',
    );
    assert.equal(
      await books('fixed_asset_register', {
        description: name,
        entryNumber: lines[at]!.entry,
        lineNumber: lines[at]!.line,
        inService: date(1),
        lifeMonths: '48',
      }),
      'succeeded',
    );
    return String((numbers += 1));
  };
  await clock(moment(1));
  // Both on one bill.
  const both = async () => {
    const bill = await bought('Loader L-1', 'Loader L-2');
    assert.deepEqual(await accounts(), {
      ...START,
      '1500': '28800.00',
      '2000': '-28800.00',
    });
    return {
      bills: [bill],
      assets: [
        await inService(bill, 'Loader L-1', 0),
        await inService(bill, 'Loader L-2', 1),
      ],
    };
  };
  const first = await both();
  await clock(moment(2));
  const { payment, uses } = await paid(first.bills, 2);
  assert.deepEqual(await accounts(), LOADERS);
  assert.deepEqual(
    await register(r),
    first.assets.map((number) => [number, '14400.00']),
  );
  // Undo: a bill whose loader is in use is not voided, and says so.
  for (const used of uses)
    assert.equal(
      await nora.release('custom_bills_paid', BILL_PAYMENT, payment, used),
      'succeeded',
    );
  assert.equal(await nora.voided(BILL_PAYMENT, payment), 'succeeded');
  assert.match(
    await nora.voided(BILL, first.bills[0]!),
    /fixed asset \(#1\)|asset/u,
  );
  for (const number of first.assets)
    assert.equal(
      await books('fixed_asset_register', { withdrawAssetNumber: number }),
      'succeeded',
    );
  for (const bill of first.bills)
    assert.equal(await nora.voided(BILL, bill), 'succeeded');
  assert.deepEqual(await accounts(), START);
  assert.deepEqual(await register(r), []);
  // Once more, for the tasks that follow.
  const again = await both();
  await paid(again.bills, 2);
  assert.deepEqual(await accounts(), LOADERS);
  assert.deepEqual(
    (await register(r)).map(([, cost]) => cost),
    ['14400.00', '14400.00'],
  );
}

/** Who the company hires to, its machines, and the paper of a hire. */
export async function people(r: Rental): Promise<Days> {
  const papers = await openPapers(r.w);
  await r.deskOnly();
  const [aldo, tamsin, brightwater] = [
    await r.w.party('Aldo Reyes'),
    await r.w.party('Tamsin Howe'),
    await r.w.party('Brightwater Farm'),
  ];
  return {
    papers,
    aldo,
    tamsin,
    brightwater,
    l1: await r.machine('L-1'),
    l2: await r.machine('L-2'),
    hires: {},
  };
}
/** What a page of a machine list or a hire says. */
const said = async (r: Rental, who: Person, type: string, id?: string) =>
  words(await who.page(id ? r.w.urlOf(type, id) : listOf(r, type)));
const listOf = (r: Rental, type: string) => {
  const url = new URL('/', r.w.app.baseUrl);
  url.searchParams.set('surface', `${N}surface.${type}_list`);
  url.searchParams.set(
    `${N}parameter.${type}_list_legal_entity_scope`,
    COMPANY,
  );
  return url;
};
/** An entry of the books more or fewer than before. */
const noEntry = async (r: Rental, work: () => Promise<void>) => {
  const before = await r.entries();
  await work();
  assert.equal(await r.entries(), before, 'an entry was made');
};

const PRICES = { day: '120', week: '480', fourWeek: '1200' };

/** 6. Set up hires and their prices. */
export async function prices(r: Rental, d: Days) {
  await noEntry(r, async () => {
    const { w, nora, theo } = r;
    // A price is published from the page of a hire; this one goes no further.
    const holder = await r.quote(nora, 'Prices', d.aldo, moment(1), moment(2));
    d.hires.prices = holder;
    await w.publish(HIRE, holder, RENT, PRICES);
    await w.publish(HIRE, holder, FEE, { price: '30' });
    const list = await said(r, theo, MACHINE);
    assert.match(list, /2 matching records .*(?:L-1 .*L-2|L-2 .*L-1) /u);
    // A wrong customer on a quote is put right on its page, and back again
    // (LINK-SET-LATER-S3); by an edit of the record it stays refused.
    assert.match(
      await nora.edit(HIRE, holder, {}, { customer: d.tamsin }),
      /MODULE_FIELD_UNSUPPORTED/u,
    );
    const { entry, linkChanges } = w.app.runtime;
    const pages = linkLaterPages({
      run: (actor, body) =>
        entry.run(
          { headers: { cookie: `northstar-demo-actor=${actor}` } },
          body,
        ),
      gateway: linkChanges,
    });
    for (const [customer, name] of [
      [d.tamsin, /Tamsin Howe/u],
      [d.aldo, /Aldo Reyes/u],
    ] as const) {
      const done = await pages.change(
        pages.ask(HIRE, 'customer', holder, customer),
      );
      assert.equal(done.kind, 'changed', JSON.stringify(done));
      assert.match(await said(r, nora, HIRE, holder), name);
    }
  });
}

const ok = (said: string, what?: string) =>
  assert.equal(said, 'succeeded', what);
const interval = (from: number, to: number) => ({
  kind: 'time',
  start: moment(from),
  end: moment(to),
});
const hold = (
  r: Rental,
  hire: string,
  machine: string,
  from: number,
  to: number,
) =>
  r.theo.step(hire, 'hold', {
    resourceId: machine,
    quantity: '1',
    interval: interval(from, to),
  });
/** The machines as the page of a hire offers them for some days, and what its
 * review says of one. */
const offered = async (
  r: Rental,
  hire: string,
  from: number,
  to: number,
  machine = '',
) => {
  const { post } = r.theo.poster(r.w.urlOf(HIRE, hire));
  const launch = { compositionAction: `${N}action.${HIRE}_machines_hold` };
  const taskToken = /name="taskToken" value="([^"]+)"/u.exec(
    (await post(launch)).html,
  )?.[1];
  assert.ok(taskToken, 'the page does not open Hold Machines');
  const input = `${N}input.${HIRE}_machines_hold`;
  return words(
    (
      await post({
        ...launch,
        taskToken,
        taskStage: 'prepare',
        [`${input}_when:start`]: moment(from),
        [`${input}_when:end`]: moment(to),
        [`${input}_resource`]: machine,
      })
    ).html,
  );
};
const next = async (r: Rental, hire: string, verb: string, more = {}) =>
  r.theo.step(hire, verb, { ...(await r.now(hire)), ...more });

/** Quoted by Theo, approved by Nora, signed by the customer, contracted. */
async function contracted(
  r: Rental,
  d: Days,
  name: string,
  customer: string,
  days: readonly [number, number],
  price: string,
  first = true,
) {
  const { nora, theo } = r;
  const hire = await r.quote(
    theo,
    name,
    customer,
    moment(days[0]),
    moment(days[1]),
  );
  ok(await theo.edit(HIRE, hire, { agreed_price: price }));
  assert.equal(
    await nora.decide(
      await theo.ask(HIRE, hire, 'approve'),
      'APPROVED',
      'Agreed',
    ),
    'decided',
  );
  ok(await theo.move(HIRE, hire, 'approve'));
  await d.papers.signed(hire, customer, first);
  ok(await theo.move(HIRE, hire, 'contract'));
  return hire;
}
async function booked(
  r: Rental,
  hire: string,
  machine: string,
  from: number,
  to: number,
) {
  ok((await hold(r, hire, machine, from, to)).said);
  ok((await next(r, hire, 'confirm')).said);
}

/** 28, its first day: L-2 goes to Brightwater Farm on day 2. */
export async function longHireOut(r: Rental, d: Days) {
  await r.clock(moment(1, '17:00'));
  const h2 = await contracted(r, d, 'H-2', d.brightwater, [2, 30], '1230');
  d.hires.h2 = h2;
  // Both machines are free, and are offered by name.
  assert.match(
    await offered(r, h2, 2, 30),
    /Which Machines Select… (?:L-1 L-2|L-2 L-1) Required/u,
  );
  await booked(r, h2, d.l2, 2, 30);
  await r.clock(moment(2));
  ok((await next(r, h2, 'start', { reason: null })).said);
}

/** 9. Quote, approve, sign and book a hire. */
export async function quoteToBooking(r: Rental, d: Days) {
  await noEntry(r, async () => {
    const { nora, theo, clock } = r;
    await clock(moment(2, '10:00'));
    const h1 = await r.quote(theo, 'H-1', d.aldo, moment(3), moment(5));
    d.hires.h1 = h1;
    ok(await theo.edit(HIRE, h1, { agreed_price: '270' }));
    // A quote books nothing.
    assert.match((await hold(r, h1, d.l1, 3, 5)).said, /ownerStateNotAllowed/u);
    assert.match(await theo.move(HIRE, h1, 'approve'), /APPROVAL_REQUIRED/u);
    const asked = await theo.ask(HIRE, h1, 'approve');
    assert.equal(await theo.decide(asked, 'APPROVED', 'Mine'), 'notDecidable');
    assert.equal(await nora.decide(asked, 'APPROVED', 'Agreed'), 'decided');
    ok(await theo.move(HIRE, h1, 'approve'));
    // Undo before signing: back to a quote, and the approval is asked again.
    ok(await theo.move(HIRE, h1, 'revise'));
    assert.match(await theo.move(HIRE, h1, 'approve'), /APPROVAL_REQUIRED/u);
    assert.equal(
      await nora.decide(
        await theo.ask(HIRE, h1, 'approve'),
        'APPROVED',
        'Agreed',
      ),
      'decided',
    );
    ok(await theo.move(HIRE, h1, 'approve'));
    assert.match(await theo.move(HIRE, h1, 'contract'), /signature/u);
    // ROLE-PDF-1: the desk makes the contract by its tick.
    assert.equal(await d.papers.deskPrints(h1), 'made');
    await d.papers.signed(h1, d.aldo);
    ok(await theo.move(HIRE, h1, 'contract'));
    assert.equal(await r.amount(HIRE, h1, 'agreed_price'), '270.00');
    await booked(r, h1, d.l1, 3, 5);
    // Day 4 for somebody else.
    const other = await contracted(r, d, 'H-1b', d.tamsin, [4, 5], '150');
    d.hires.other = other;
    assert.match(
      (await hold(r, other, d.l1, 4, 5)).said,
      /booking\.noLongerAvailable/u,
    );
    assert.match(
      await offered(r, other, 4, 5, d.l1),
      /L-1 is not available: booked 2027-07-03 09:00 to 2027-07-05 09:00 by Hires H-1/u,
    );
    // Undo after booking: cancelled, the machine is free; then booked again.
    ok((await next(r, h1, 'cancel', { reason: null })).said);
    ok((await hold(r, other, d.l1, 4, 5)).said);
    ok((await next(r, other, 'cancel', { reason: null })).said);
    await booked(r, h1, d.l1, 3, 5);
    assert.equal((await r.booking(h1))?.state, 'confirmed');
  });
}

/** Money of a customer, issued. */
const paidIn = async (
  r: Rental,
  customer: string,
  amount: string,
  day: number,
) => {
  const id = await r.theo.create(
    PAYMENT,
    { name: 'Payment', currency: 'CAD', amount, document_date: date(day) },
    { customer },
  );
  ok(await r.theo.issue(PAYMENT, id));
  return id;
};
/** Some of a payment held for a hire, or given back to the customer. */
const takenOut = async (
  r: Rental,
  type: typeof HELD | typeof REFUND,
  customer: string,
  payment: string,
  amount: string,
  day: number,
  hire?: string,
) => {
  const id = await r.theo.create(
    type,
    { name: 'Deposit', currency: 'CAD', amount, document_date: date(day) },
    { customer, ...(hire && { held_for: hire }) },
  );
  const applicationId = randomUUID();
  ok(await r.theo.issue(type, id, { applicationId, source: payment }));
  return { id, applicationId };
};
/** The books beyond the two loaders. */
const beyond = async (r: Rental, more: Record<string, string>) =>
  assert.deepEqual(await r.accounts(), { ...LOADERS, ...more });

/** 10. Take a deposit. */
export async function deposit(r: Rental, d: Days) {
  const { theo, clock } = r;
  await clock(moment(3, '08:30'));
  const take = async () => {
    const payment = await paidIn(r, d.aldo, '400', 3);
    const held = await takenOut(r, HELD, d.aldo, payment, '400', 3, d.hires.h1);
    // Income stays 0.00; what is held is owed back (account 2500).
    await beyond(r, { '1050': '400.00', '2500': '-400.00' });
    return { payment, held };
  };
  const { payment, held } = await take();
  ok(
    await theo.release(
      'custom_deposit_uses',
      PAYMENT,
      payment,
      held.applicationId,
    ),
  );
  ok(await theo.voided(HELD, held.id));
  ok(await theo.voided(PAYMENT, payment));
  await beyond(r, {});
  const again = await take();
  d.hires.payment = again.payment;
  d.hires.held = again.held.id;
  d.hires.heldUse = again.held.applicationId;
  await clock(moment(3));
  ok((await next(r, d.hires.h1!, 'start', { reason: null })).said);
  assert.equal((await r.booking(d.hires.h1!))?.state, 'inUse');
  assert.match(
    await offered(r, d.hires.other!, 4, 5),
    /L-1 \(not available: out 2027-07-03 09:00 to 2027-07-05 09:00 by Hires H-1/u,
  );
}

/** The charges of a record on a draft invoice, dated, with its machine. */
const billed = async (
  r: Rental,
  hire: string,
  machine: string,
  day: number,
) => {
  ok(
    await r.theo.tried(
      `${HIRE}_billing_generate`,
      await r.w.onRecord(HIRE, hire),
    ),
  );
  const lines = await r.charged(hire);
  const invoice = lines.at(-1)!.invoice;
  ok(
    await r.theo.edit(INVOICE, invoice, { document_date: date(day), machine }),
  );
  return { invoice, amounts: lines.map(({ amount }) => amount) };
};

/** 14. Take the loader back, bill it, settle the deposit. */
export async function returnAndSettle(r: Rental, d: Days) {
  const { theo, clock } = r;
  const { h1, payment, held, heldUse } = d.hires as Record<string, string>;
  await clock(moment(5));
  ok((await next(r, h1!, 'return', { reason: null })).said);
  assert.equal((await r.booking(h1!))?.state, 'returned');
  const settle = async (holdId: string, holdUse: string) => {
    const { invoice, amounts } = await billed(r, h1!, 'L-1', 5);
    assert.deepEqual([...amounts].sort(), ['240.00', '30.00']);
    ok(await theo.issue(INVOICE, invoice));
    assert.equal(await r.amount(INVOICE, invoice, 'total'), '270.00');
    ok(await theo.release('custom_deposit_uses', PAYMENT, payment!, holdUse));
    ok(await theo.voided(HELD, holdId));
    const used = randomUUID();
    ok(
      await theo.use(
        'custom_payment_uses',
        PAYMENT,
        payment!,
        invoice,
        '270',
        used,
      ),
    );
    const back = await takenOut(r, REFUND, d.aldo, payment!, '130', 5);
    assert.equal(await r.amount(INVOICE, invoice, 'balance'), '0.00');
    assert.equal(await r.amount(PAYMENT, payment!, 'balance'), '0.00');
    // 400.00 waits to be banked, 130.00 left the bank: income 270.00.
    await beyond(r, {
      '1010': '31070.00',
      '1050': '400.00',
      '4000': '-270.00',
    });
    return { invoice, used, back };
  };
  const { invoice, used, back } = await settle(held!, heldUse!);
  ok(
    await theo.release(
      'custom_refund_uses',
      PAYMENT,
      payment!,
      back.applicationId,
    ),
  );
  ok(await theo.voided(REFUND, back.id));
  ok(await theo.release('custom_payment_uses', PAYMENT, payment!, used));
  ok(await theo.voided(INVOICE, invoice));
  const again = await takenOut(r, HELD, d.aldo, payment!, '400', 5, h1);
  await beyond(r, { '1050': '400.00', '2500': '-400.00' });
  await settle(again.id, again.applicationId);
}

/** Theo's own cash, and the state of a job. */
const hireOf = async (
  r: Rental,
  d: Days,
  name: string,
  from: number,
  to: number,
  price: string,
) => {
  const hire = await contracted(r, d, name, d.tamsin, [from, to], price, false);
  await booked(r, hire, d.l1, from, to);
  return hire;
};

/** 18. The driver delivers a loader. */
export async function delivery(r: Rental, d: Days) {
  const { theo, clock } = r;
  await clock(moment(8, '08:00'));
  const h3 = await hireOf(r, d, 'H-3', 8, 11, '390');
  d.hires.h3 = h3;
  await clock(moment(8));
  await noEntry(r, async () => {
    const deliver = async () => {
      const job = await theo.create(JOB, { name: 'Deliver L-1' }, { hire: h3 });
      const shown = await theo.reviewMove(JOB, job, 'delivered');
      assert.deepEqual(
        shown.review.lines.map((one) => [one.outcome, one.resourceRecordId]),
        [['handOver', d.l1]],
      );
      ok(
        await theo.confirm(`${JOB}_action_delivered`, shown.input, shown.grant),
      );
      assert.equal(await r.w.state(JOB, job), 'done');
      assert.equal((await r.booking(h3))?.state, 'inUse');
      return job;
    };
    await deliver();
    // Undo on the hire: the machine never left.
    const undo = await put(
      theo.poster(r.w.urlOf(HIRE, h3)),
      'never',
      undefined,
      `${HIRE}_machines`,
    );
    assert.match(
      undo.shown,
      /The hand-over of L-1 on 2027-07-08 09:00 never happened\. .* The booking stays confirmed/u,
    );
    // CLOSED-WORDS-1: the delivery that handed it over is named, and stays.
    assert.match(undo.shown, /Deliver L-1.* stays “Done”/u);
    assert.match(await undo.press(), /COMPOSITION_COMPLETE/u);
    assert.equal((await r.booking(h3))?.state, 'confirmed');
    // The job of the first press stays done: another job delivers it again.
    await deliver();
  });
}

/** 23. No rent while the loader is down. */
export async function downTime(r: Rental, d: Days) {
  const { theo, clock } = r;
  const h3 = d.hires.h3!;
  await clock(moment(11));
  const instant = (day: number) => new Date(r.at(moment(day))).toISOString();
  const down = async () =>
    next(r, h3, 'down', {
      pauseReason: 'serviceInterrupted',
      effectiveAt: instant(9),
      until: instant(10),
      reason: 'It broke',
    });
  ok((await down()).said);
  ok((await next(r, h3, 'return', { reason: null })).said);
  const bill = async (expected: readonly string[], total: string) => {
    const { invoice, amounts } = await billed(r, h3, 'L-1', 11);
    assert.deepEqual([...amounts].sort(), expected);
    ok(await theo.issue(INVOICE, invoice));
    assert.equal(await r.amount(INVOICE, invoice, 'total'), total);
    return invoice;
  };
  const first = await bill(['240.00', '30.00'], '270.00');
  // The rent began at 09:00 of day 8, when the driver pressed Delivered.
  assert.equal(
    Math.min(...(await r.charged(h3)).map(({ from }) => from.getTime())),
    r.at(moment(8)),
  );
  const cash = async (invoice: string) => {
    const payment = await paidIn(r, d.tamsin, '270', 11);
    const used = randomUUID();
    ok(
      await theo.use(
        'custom_payment_uses',
        PAYMENT,
        payment,
        invoice,
        '270',
        used,
      ),
    );
    await beyond(r, {
      '1010': '31070.00',
      '1050': '670.00',
      '4000': '-540.00',
    });
    return { payment, used };
  };
  const { payment, used } = await cash(first);
  ok(await theo.release('custom_payment_uses', PAYMENT, payment, used));
  ok(await theo.voided(PAYMENT, payment));
  ok(await theo.voided(INVOICE, first));
  await beyond(r, { '1010': '31070.00', '1050': '400.00', '4000': '-270.00' });
  const {
    rows: [last],
  } = await r.pool.query<{ id: string; revision: number }>(
    `SELECT evidence_id::text AS id, revision FROM platform.booking_use_revisions
      WHERE booking_id=$1 AND evidence_kind='pause' ORDER BY recorded_at DESC, revision DESC LIMIT 1`,
    [(await r.booking(h3))!.id],
  );
  ok(
    (
      await next(r, h3, 'down_undo', {
        evidenceId: last!.id,
        evidenceRevision: last!.revision,
        void: true,
        reason: 'It ran',
      })
    ).said,
  );
  const whole = await bill(['30.00', '360.00'], '390.00');
  ok(await theo.voided(INVOICE, whole));
  ok((await down()).said);
  await cash(await bill(['240.00', '30.00'], '270.00'));
}

/** What the list "Ready to bill" of the hires says to Theo. */
const ready = async (r: Rental) => {
  const list = await r.theo.page(listOf(r, HIRE));
  const link = /href="([^"]+)"[^>]*>Ready to bill/u.exec(list)?.[1];
  assert.ok(link, 'the list has no Ready to bill');
  return words(
    await r.theo.page(new URL(link.replaceAll('&amp;', '&'), r.w.app.baseUrl)),
  );
};
/** 28. Bill a long hire when the 28-day price is reached. */
export async function longHire(r: Rental, d: Days) {
  const { theo, clock } = r;
  const h2 = d.hires.h2!;
  const gen = async () =>
    theo.tried(`${HIRE}_billing_generate`, await r.w.onRecord(HIRE, h2));
  await clock(moment(16, '10:00'));
  const nothing = /Due now Nothing to bill on these records\./u;
  assert.match(await ready(r), nothing);
  ok(await gen());
  assert.deepEqual(await r.charged(h2), [], 'billed before day 17');
  await clock(moment(17, '10:00'));
  assert.match(
    await ready(r),
    /H-2 .*28-day price was reached on 17 Jul\. .*All rows here: CAD 1,230\.00\./u,
  );
  const bill = async () => {
    const { invoice, amounts } = await billed(r, h2, 'L-2', 17);
    assert.deepEqual([...amounts].sort(), ['1200.00', '30.00']);
    ok(await theo.issue(INVOICE, invoice));
    assert.equal(await r.amount(INVOICE, invoice, 'total'), '1230.00');
    return invoice;
  };
  const first = await bill();
  assert.match(await ready(r), nothing);
  ok(await theo.voided(INVOICE, first));
  // Voided, it is offered again, apart from the others, and once.
  const again = /H-2 Brightwater Farm CAD 1,230\.00 Invoice HI-\d+ was voided/u;
  assert.match(await ready(r), again);
  d.hires.long = await bill();
  assert.doesNotMatch(await ready(r), again);
  assert.equal((await r.charged(h2)).length, 2);
}

/** 31. A monthly bill that prepares itself and goes by email. */
export async function monthlyBill(r: Rental, d: Days) {
  const { nora, theo, clock, w } = r;
  // The place was let on day 20 of the month before: its first month is over
  // on day 20 of this one.
  const place = (name: string, starts: string) =>
    theo.create(
      YARD,
      {
        name,
        currency: 'CAD',
        starts_at: when(starts),
        ends_at: when('2027-12-20T00:00'),
      },
      { customer: d.brightwater },
    );
  await nora.press('party_update', {
    ...(await w.onRecord('party', d.brightwater)),
    patch: { [`${N}field.custom_party_email`]: 'office@brightwater.example' },
  });
  await clock(moment(19, '10:00'));
  const yard = await place('Place 4', '2027-06-20T00:00');
  await w.publish(YARD, yard, YARD_RENT, { price: '160' });
  // Another place, let alike: the draft of it that is taken away unread.
  const other = await place('Place 5', '2027-06-20T00:00');
  await w.publish(YARD, other, YARD_RENT, { price: '160' });
  const drafts = async (of = yard) =>
    (await r.charged(of, YARD_INVOICE)).map(({ amount, invoice }) => ({
      amount,
      invoice,
    }));
  const daily = await preparing({ app: w.app, pool: r.pool } as never);
  try {
    const { scheduleId } = await daily.setUp(await daily.owner(), YARD);
    await daily.run(scheduleId);
    assert.deepEqual(await drafts(), [], 'prepared a day too early');
    await clock(moment(20, '10:00'));
    await daily.run(scheduleId);
    await daily.run(scheduleId);
    const first = await drafts();
    assert.deepEqual(
      first.map(({ amount }) => amount),
      ['160.00'],
    );
    const before = await r.accounts();
    const draft = first[0]!.invoice;
    assert.equal(await r.value(YARD_INVOICE, draft, 'document_date'), date(20));
    // Its rule and period are in “Ready to check”; its page names the place.
    assert.match(
      await said(r, theo, YARD_INVOICE, draft),
      /Raised from Yard places: Place 4 /u,
    );
    // He opens the list from the menu; both places wait there.
    const readyLink = /<a[^>]*href="([^"]*custom_ready_to_check_list[^"]*)"/u;
    const home = await theo.page(new URL('/', w.app.baseUrl));
    const at = readyLink.exec(home)?.[1]?.replaceAll('&amp;', '&');
    assert.ok(at, `no “${READY}” in the menu: ${words(home).slice(0, 1200)}`);
    const list = await theo.page(new URL(at, w.app.baseUrl));
    assert.match(words(list), /2 matching records/u);
    // One row says it all: whose, which place, which month, how much.
    const rows = [...list.matchAll(/<tr\b[\s\S]*?<\/tr>/gu)]
      .map(([row]) => allWords(row))
      .filter((row) => /Place 4/u.test(row));
    assert.equal(rows.length, 1, words(list));
    assert.match(
      rows[0]!,
      /Brightwater Farm.* Place 4 .*20 Jun.* to .*20 Jul.* 160\.00 CAD .*Prepared by the system .* for price rule “Yard rent”/u,
    );
    // The rule bills a month when it has ended, and did (nothing on day 19).
    assert.match(rows[0]!, /is billed at its end/u);
    assert.doesNotMatch(rows[0]!, /billed at its start/u);
    // Undo before the yes: a draft is removed, and stays away.
    const [taken, ...more] = await drafts(other);
    assert.deepEqual([taken?.amount, more.length], ['160.00', 0]);
    for (const line of await w.linesOf(YARD_INVOICE, taken!.invoice))
      ok(
        await nora.tried(
          `${YARD_INVOICE}_lines_archive`,
          await w.onRecord(`${YARD_INVOICE}_lines`, line.recordId),
        ),
      );
    ok(
      await nora.tried(
        `${YARD_INVOICE}_archive`,
        await w.onRecord(YARD_INVOICE, taken!.invoice),
      ),
    );
    await daily.run(scheduleId);
    assert.deepEqual(await drafts(other), [], 'a removed draft came back');
    const issued = async (invoice: string) => {
      ok(await theo.issue(YARD_INVOICE, invoice));
      assert.deepEqual(await r.accounts(), {
        ...before,
        '1100': (Number(before['1100'] ?? 0) + 160).toFixed(2),
        '4000': (Number(before['4000'] ?? 0) - 160).toFixed(2),
      });
    };
    // Undo after the yes, on that place too: billed by hand, issued, voided.
    ok(
      await theo.tried(
        `${YARD}_billing_generate`,
        await w.onRecord(YARD, other),
      ),
    );
    const [wrong, ...none] = await drafts(other);
    assert.deepEqual([wrong?.amount, none.length], ['160.00', 0]);
    ok(
      await theo.edit(YARD_INVOICE, wrong!.invoice, {
        document_date: date(20),
      }),
    );
    await issued(wrong!.invoice);
    ok(await theo.voided(YARD_INVOICE, wrong!.invoice));
    assert.deepEqual(await r.accounts(), before);
    // The yes: Theo issues the very draft that was prepared, as it stands.
    assert.deepEqual(await drafts(), first);
    await issued(draft);
    assert.deepEqual(await drafts(), first);
    assert.equal(await r.amount(YARD_INVOICE, draft, 'balance'), '160.00');
    await emailed(r, d, draft);
  } finally {
    await daily.close();
  }
}
/** The email is read with its PDF, gets its yes, and goes out once. */
async function emailed(r: Rental, d: Days, invoice: string) {
  const at = r.w.urlOf(YARD_INVOICE, invoice);
  const url = new URL(at.search, d.papers.app.baseUrl);
  const plain = (value: string) =>
    value
      .replaceAll('&quot;', '"')
      .replaceAll('&#39;', "'")
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll('&amp;', '&');
  const formOf = (html: string, action: string) => {
    const form = [...html.matchAll(/<form\b[\s\S]*?<\/form>/gu)]
      .map(([whole]) => whole)
      .find((whole) => whole.includes(`name="emailAction" value="${action}"`));
    assert.ok(form, `no form offers ${action}: ${words(html).slice(-900)}`);
    return Object.fromEntries([
      ...[...form.matchAll(/<input\b[^>]*>/gu)].flatMap(([input]) => {
        const name = /\bname="([^"]*)"/u.exec(input)?.[1];
        return name
          ? [[name, plain(/\bvalue="([^"]*)"/u.exec(input)?.[1] ?? '')]]
          : [];
      }),
      ...[
        ...form.matchAll(
          /<textarea name="([^"]*)"[^>]*>\n?([\s\S]*?)<\/textarea>/gu,
        ),
      ].map(([, name, value]) => [name!, plain(value!)]),
    ]) as Record<string, string>;
  };
  const send = async (who: Person) => {
    const { post } = who.poster(url);
    const form = await post(formOf(await who.page(url), 'prepare'));
    const shown = await post(formOf(form.html, 'review'));
    assert.match(
      words(shown.html),
      /Send this email\? .*To the email address on the customer’s record, which is not shown to you The address on the record of Brightwater Farm\. .*The total is 160\.00 CAD\. Attached Invoice PDF YI-\d+\.pdf/u,
    );
    return post(formOf(shown.html, 'confirm'));
  };
  // ROLE-PDF-1 and ROLE-SEND-1: Theo makes the PDF and sends it.
  await send(r.theo);
  const { sender, handed } = testSender();
  const { host, port, database, user } = r.pool.options;
  const worker = rolePool(
    `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`,
    'north_star_workflow_worker',
    2,
  );
  try {
    for (const pass of [1, 2]) {
      await registerDocumentEmailWork(sender, () => undefined)(worker).poll();
      assert.equal(handed.length, 1, `pass ${String(pass)}`);
    }
  } finally {
    await worker.end();
  }
  assert.deepEqual(
    [handed[0]!.to, handed[0]!.file.contentType],
    ['office@brightwater.example', 'application/pdf'],
  );
}

/** 28, its last days: paid on day 25, back on day 28. */
export async function longHireBack(r: Rental, d: Days) {
  const { theo, clock } = r;
  await clock(moment(25));
  const payment = await paidIn(r, d.brightwater, '1230', 25);
  ok(
    await theo.use(
      'custom_payment_uses',
      PAYMENT,
      payment,
      d.hires.long!,
      '1230',
    ),
  );
  assert.equal(await r.amount(INVOICE, d.hires.long!, 'balance'), '0.00');
  await clock(moment(28));
  ok((await next(r, d.hires.h2!, 'return', { reason: null })).said);
  const before = await r.charged(d.hires.h2!);
  ok(
    await theo.tried(
      `${HIRE}_billing_generate`,
      await r.w.onRecord(HIRE, d.hires.h2!),
    ),
  );
  assert.deepEqual(await r.charged(d.hires.h2!), before, 'more was charged');
  assert.match(
    await said(r, theo, HIRE, d.hires.h2!),
    /Already on an invoice, drafts included CAD 1230\.00 Not yet billed CAD 0\.00/u,
  );
  assert.doesNotMatch(await ready(r), /H-2/u);
}

/** 6, its undo after the approval: a new price from a day on. */
export async function laterPrice(r: Rental, d: Days) {
  const { w, theo, clock } = r;
  await clock(moment(11, '12:00'));
  await w.publish(
    HIRE,
    d.hires.prices!,
    RENT,
    { day: '130', week: '500', fourWeek: '1300' },
    { from: new Date(r.at(moment(12, '00:00'))).toISOString() },
  );
  const h4 = await hireOf(r, d, 'H-4', 12, 13, '160');
  await clock(moment(12));
  ok((await next(r, h4, 'start', { reason: null })).said);
  await clock(moment(13));
  ok((await next(r, h4, 'return', { reason: null })).said);
  const { invoice, amounts } = await billed(r, h4, 'L-1', 13);
  // The new price for a hire that starts later; H-2 keeps its own (task 28).
  assert.deepEqual([...amounts].sort(), ['130.00', '30.00']);
  // Not one of the ten tasks: it leaves no income behind.
  ok(await theo.issue(INVOICE, invoice));
  ok(await theo.voided(INVOICE, invoice));
}

/** A report of the hire invoices for the month, as Nora opens it. */
async function reportRead(r: Rental, name: string) {
  const { w, nora } = r;
  const list = await nora.page(listOf(r, INVOICE));
  const href = [
    ...list.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gu),
  ].find((one) => words(one[2]!).trim() === name)?.[1];
  assert.ok(href, 'the invoices do not offer the report');
  const url = new URL(href.replaceAll('&amp;', '&'), w.app.baseUrl);
  const day = `${N}field.${INVOICE}_document_date`;
  url.searchParams.set(`${day}.from`, date(1));
  url.searchParams.set(`${day}.until`, '2027-08-01');
  const html = await nora.page(url);
  const table = /class="grouped-report-table[\s\S]*?<\/table>/u.exec(html)?.[0];
  assert.ok(table, words(html).slice(-900));
  const cells = [...table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gu)]
    .slice(1)
    .map(([, row]) =>
      [...row!.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gu)].map(([, cell]) =>
        // Beside a figure stands how many records have no such amount.
        words(cell!.replace(/<small>[\s\S]*?<\/small>/gu, '')).trim(),
      ),
    );
  return { url, html, table, cells };
}

/** 37. What each machine earned. */
export async function machineIncome(r: Rental) {
  const { w, clock, nora, theo } = r;
  await clock(moment(31, '17:00'));
  await r.onlyTheDesk();
  await noEntry(r, async () => {
    const { url, html, table, cells } = await reportRead(r, REPORT);
    // The yard place, 160.00, has an invoice of its own kind and is not in it.
    assert.deepEqual(cells, [
      ['l-1', 'CAD', '540.00', '0.00'],
      ['l-2', 'CAD', '1,230.00', '0.00'],
      ['All groups', 'CAD', '1,770.00', '0.00'],
    ]);
    assert.match(
      words(/data-report-chart[\s\S]*?<\/figure>/u.exec(html)?.[0] ?? ''),
      /Paid · CAD l-2 1,230\.00 l-1 540\.00/u,
    );
    // REPORT-OPENS-1: a figure opens the invoices behind it.
    const opened = /<a\b[^>]*href="([^"]+)"[^>]*>\s*540\.00/u.exec(table)?.[1];
    assert.ok(opened, `no figure opens: ${table.slice(0, 900)}`);
    const behind = words(
      await nora.page(new URL(opened.replaceAll('&amp;', '&'), w.app.baseUrl)),
    );
    assert.match(behind, /270\.00/u);
    assert.match(behind, /540\.00/u);
    assert.doesNotMatch(
      behind,
      /1,?230\.00/u,
      'the records of another machine',
    );
    // The list of the invoices has the machine on it too.
    assert.match(
      words(await theo.page(listOf(r, INVOICE))),
      /Jul 17, 2027 1,230\.00 CAD 1,230\.00 CAD 1,230\.00 CAD 0\.00 CAD Settled .*?Brightwater Farm L-2/u,
    );
    assert.match(words(await theo.page(url)), /not available/u);
  });
  // By the machine that was booked: nobody typed it on an invoice.
  const booked = await reportRead(r, BOOKED_REPORT);
  assert.deepEqual(
    booked.cells.toSorted(([a], [b]) => (a! < b! ? -1 : 1)),
    [
      ['All groups', 'CAD', '1,770.00'],
      ['L-1', 'CAD', '540.00'],
      ['L-2', 'CAD', '1,230.00'],
    ],
  );
  assert.match(
    words(/data-report-chart[\s\S]*?<\/figure>/u.exec(booked.html)?.[0] ?? ''),
    /L-2 1,230\.00 L-1 540\.00/u,
  );
  const figure = /<a\b[^>]*href="([^"]+)"[^>]*>\s*540\.00/u.exec(
    booked.table,
  )?.[1];
  assert.ok(figure, 'no figure of the booked machine opens');
  const papers = words(
    await nora.page(new URL(figure.replaceAll('&amp;', '&'), w.app.baseUrl)),
  );
  assert.match(papers, /270\.00/u);
  assert.doesNotMatch(papers, /1,?230\.00/u);
  // The books say the same, with the yard place beside it.
  assert.equal((await r.accounts())['4000'], '-1930.00');
  // What the form offers can be saved: the report by the State of its invoices.
  const byState = await w.service.draft(
    stateReport(catalogDefinition(w.authored())),
    'visualBuilder',
  );
  assert.equal(byState.status, 'drafted', JSON.stringify(byState));
}

/** The record's table names the tasks behind each of these. */
const CLOSED = {
  // The contract the customer signs, and hand-overs that can be put right.
  'Machines and hires': [
    'addLink',
    'addBookingSlotTasks',
    'addDocumentField',
    'guardMove',
  ],
  'A machine that is down is written on the hire': ['addBookingSlotTasks'],
  // A fee that goes with the first bill of its time (FEE-AT-28-1).
  'Hire fee': ['addRatePlanVersion'],
  'Yard rent': ['declarePreparedBills'],
  // The list of what it prepared, with its three buttons over ticked rows.
  'Ready to check': [
    'saveListView',
    'addPopupActionRevision',
    'addPopupActionRevision',
    'addPopupActionRevision',
  ],
  'Hire income by machine': ['addReportRevision'],
  'Hire income by booked machine': ['addReportRevision'],
};
/** Which parts of the design are closed in the real sign-in, by its steps. */
export async function closedParts(r: Rental) {
  const { changes } = composeSteps(RENTAL_STEPS);
  const { tenantId, environmentId } = r.w.app.runtime.identity;
  const closed: Record<string, string[]> = {};
  for (const { name, patch } of changes) {
    const members = patch.kind === 'changeSet' ? patch.patches : [patch];
    for (const member of members) {
      const { rows } = await r.pool.query<{ closed: boolean }>(
        `SELECT north_star_internal.staff_member_closed_part($3::jsonb)
             OR north_star_internal.staff_part_waits($1,$2,jsonb_build_object('patches',jsonb_build_array($3::jsonb))) AS closed`,
        [tenantId, environmentId, JSON.stringify(member)],
      );
      if (rows[0]!.closed) (closed[name] ??= []).push(member.kind);
    }
  }
  assert.deepEqual(closed, CLOSED);
}

type Task = (r: Rental, d: Days) => Promise<void>;
export const TASKS: readonly (readonly [string, Task])[] = [
  ['5 buy two loaders and put them in use', buyLoaders],
  ['6 set up hires and their prices', prices],
  ['28 first day: out', longHireOut],
  ['9 quote, approve, sign and book a hire', quoteToBooking],
  ['10 take a deposit', deposit],
  ['14 take the loader back, bill it, settle the deposit', returnAndSettle],
  ['18 the driver delivers a loader', delivery],
  ['23 no rent while the loader is down', downTime],
  ['6 undo: a new price from a day on', laterPrice],
  ['28 bill a long hire', longHire],
  ['31 a monthly bill', monthlyBill],
  ['28 its last days', longHireBack],
  ['37 what each machine earned', machineIncome],
  ['the parts that are closed in the real sign-in', closedParts],
];
export async function rentalDays(t: TestContext, r: Rental) {
  await t.test('the books', () => arrange(r));
  const days = await people(r);
  try {
    for (const [name, task] of TASKS) await t.test(name, () => task(r, days));
  } finally {
    await days.papers.close();
  }
}
