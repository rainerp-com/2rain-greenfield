import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import type { Page } from '@playwright/test';
import type { CustomerSigning } from './customer-signing-services.js';
import {
  assertDebts,
  DebtLedger,
  type FromBlankDebt,
} from './from-blank-debts.js';
import { phaseClock } from './from-blank-journey.js';
import {
  approveOnDecisions,
  assertOwnApprovals,
  clickFormDesign,
  clickRecordDesign,
  clickSettlementDesign,
  openDecisionsFromCustomize,
  waitUntilLive,
} from './owner-clicks-designs.js';
import {
  assertBrowserOnly,
  clickFirstLocation,
  companyTask,
  STARTER_CHART,
} from './owner-clicks-journey.js';
import {
  withStaffBrowser,
  type BrowserStaffFixture,
} from './staff-browser-fixture.js';
import { launchStaffBrowser, ownerPageFor } from './staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from './staff-worker-process.js';
import {
  clickCreditUseDesign,
  type CreditUseDesign,
} from './owner-clicks-deposit.js';
import { ownerClicks, type OwnerClicks } from './owner-clicks.js';
import type { Installed } from './installed-design.js';
import type { ClickedDesign } from './owner-clicks-purchase-designs.js';
import {
  BOOKED_RECORD_DESIGN,
  DAILY_RULE_DESIGN,
  FEE_RULE_DESIGN,
  RENTAL_DESIGNS,
  type RentalDesign,
} from './owner-clicks-rental-designs.js';

/**
 * BOOKED-STAGES-1, the four clicked journeys of one booked record, each in a
 * blank company of its own: signing (owner-clicks-contract), stock (-stock),
 * billing (-money) and the deposit (-deposit). Here are the designs, as the
 * owner clicks them on Customize, and the company and clicks they share.
 * owner-clicks-booked-stages makes the one form with every box live.
 *
 * By a fixture and not by a person, in all four: the hosting company's two
 * steps, the passkeys (a virtual device in each browser) and, for signing, a
 * stand-in behind the virus scanner's socket. No clock is moved: a booking
 * starts one or two minutes ahead and the test waits. Tools and visits are a test
 * case only (rule 17).
 */
type FormDesign = Extract<RentalDesign, { kind: 'form' }>;

export const AGREEMENT = Object.freeze({
  title: 'Service agreement',
  consent: {
    title: 'Service agreement consent',
    text: 'I agree to the terms of this service agreement.',
  },
});

/** The one form. The role named to approve is one nobody holds. */
export const VISIT_DESIGN: FormDesign = {
  ...BOOKED_RECORD_DESIGN,
  entry: 'Visit',
  name: 'Tool',
  title: 'Tool and Visit: new record types and 16 more changes',
  fields: [
    ['Booking record name', 'Visit'],
    ['Customer record type', 'Party'],
    ['Customer link name', 'Customer'],
    ['Name of what is booked', 'Tool'],
    ['Stages', 'Quote, approval, contract, close'],
    ['Who approves the quote', 'Admin'],
    ['May the person who asks also approve it', 'No, somebody else decides'],
    ['Amount 1 name (optional)', 'Agreed price'],
    ['Amount 2 name (optional)', 'Deposit'],
    ['Stock', 'Hand over and Return move one unit of stock'],
    [
      'Document to sign',
      'Contract waits until the customer has signed a document',
    ],
    ['Document name', AGREEMENT.title],
    ['Text printed under the name', 'We provide what is named here.'],
    [
      'Fields to print, one name on each line',
      'Name\nCurrency\nStarts at\nEnds at\nAgreed price\nDeposit',
    ],
    ['The document’s number, printed at the top', 'Name'],
    [
      'The customer signs as, such as Customer for a private person or Authorized representative for a company',
      'Customer',
    ],
    ['Consent title', AGREEMENT.consent.title],
    [
      'What the customer agrees to when signing, in your own words (20 to 4000 characters)',
      AGREEMENT.consent.text,
    ],
  ],
  says: [
    'Each of the Visit can also carry these amounts, in its own currency: Agreed price, Deposit.',
    'given by somebody in the staff role “Admin”. The person who asks cannot give it.',
    'while nobody holds it, requests wait, unless the owner is the only person who may approve.',
    'Tool can be held, confirmed or moved only while the record is Contracted.',
    'Contract is refused until Customer signature is signed on a document made from the record as it is then.',
  ],
};

/** The rental's own rules, for this record and what it books. */
const retold = (design: FormDesign): FormDesign => {
  const said = (text: string) =>
    text.replace('Rental orders', 'Visit').replace('of Machines', 'of Tool');
  return {
    ...design,
    entry: said(design.entry),
    section: said(design.section),
    fields: design.fields.map(([label, value]) => [label, said(value)]),
    says: design.says.map(said),
  };
};

const at = (label: string) =>
  VISIT_DESIGN.fields.findIndex(([name]) => name === label);
const [STOCK, SIGNING] = [at('Stock'), at('Document to sign')];
/** The same form with some of its boxes: what the approver reads of them. */
const part = (
  fields: FormDesign['fields'],
  changes: number,
  signed: boolean,
): FormDesign => ({
  ...VISIT_DESIGN,
  title: `Tool and Visit: new record types and ${String(changes)} more changes`,
  fields,
  says: VISIT_DESIGN.says.filter(
    (text) => signed || !text.includes('signature'),
  ),
});
const { fields } = VISIT_DESIGN;
/** Neither stock nor a document to sign. */
export const VISIT_MONEY_DESIGN = part(fields.slice(0, STOCK), 8, false);
/** With stock, no document. */
export const VISIT_STOCK_DESIGN = part(fields.slice(0, SIGNING), 12, false);
/** With a document, no stock. */
export const VISIT_SIGNED_DESIGN = part(
  [...fields.slice(0, STOCK), ...fields.slice(SIGNING)],
  12,
  true,
);

/** What bills a visit: the day price and the fee, then the receipt. */
export const VISIT_DAILY_RULE = retold(DAILY_RULE_DESIGN);
export const VISIT_FEE_RULE = retold(FEE_RULE_DESIGN);
export const RECEIPT_DESIGN = RENTAL_DESIGNS[3]!;

export const VISIT_HOLD: Pick<CreditUseDesign, 'use'> = {
  use: 'Hold it for a Visit (owed back, not income)',
};

/** Wall time in the business calendar, `minutes` from now. */
export const wall = (minutes: number) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Edmonton',
    dateStyle: 'short',
    timeStyle: 'short',
  })
    .format(new Date(Date.now() + minutes * 60_000))
    .replace(' ', 'T');

/** A refused page is answered 422, one that somebody overtook 409, and nothing
 * else is wrong in the browser. */
export const assertRefusals = (
  o: OwnerClicks,
  count: number,
  who: string,
  overtaken = 0,
) =>
  assert.deepEqual(
    o
      .problems()
      .map((problem) => problem.replace(/: https:.*$/u, ''))
      .sort(),
    [
      ...Array.from({ length: count }, () => '422 (Unprocessable Entity)'),
      ...Array.from({ length: overtaken }, () => '409 (Conflict)'),
    ]
      .flatMap((status) => [
        `answered ${status.slice(0, 3)} (Document)`,
        `answered ${status.slice(0, 3)} (document)`,
        `console error: Failed to load resource: the server responded with a status of ${status}`,
      ])
      .sort(),
    'the browser reported other problems for ' + who,
  );

export const [VISIT, CUSTOMER] = ['Visit 1', 'Customer A'];
export const UNIT = 'Pressure tester 1';
export const BOOKING = ['Hold Tool', 'Confirm Tool', 'Hand over Tool'];

/** The clicks both journeys share, on one browser page. */
export function visitClicks(o: OwnerClicks) {
  const visitOn = async (clicks: OwnerClicks) => {
    await clicks.home();
    await clicks.sidebar('Visit');
    await clicks.open(VISIT);
  };
  const open = () => visitOn(o);
  // A stage is current even when the owner chose no suggested next action.
  const stands = async (stage: string) => {
    assert.equal(await o.heading(), VISIT);
    assert.match(
      await o.text(),
      new RegExp(`\\bCurrent ${stage}\\b`, 'u'),
      'the record is not ' + stage,
    );
  };
  /** The page of this stage has none of these buttons. */
  const withheld = async (stage: string, names: readonly string[]) => {
    await open();
    await stands(stage);
    for (const name of names)
      assert.ok(!(await o.offers(name)), `${stage} offers ${name}`);
  };
  // ---- Approve: a named role nobody holds, so the sole owner decides,
  // and the page says that nobody else checked it.
  const approve = async (reason: string) => {
    await open();
    await o.press('Approve');
    assert.equal(
      await o.heading(),
      'Approve needs an approval',
      'an approval given before still counts',
    );
    await o.press('Ask for approval');
    assert.equal(await o.heading(), 'Approval asked for');
    await o.press('Back to record');
    await o.openWaiting();
    await o.approveWaiting(reason);
    assert.match(await o.text(), /Decision recorded\./u);
    await open();
    await o.press('Approve');
    assert.equal((await o.preview()).title, 'Confirm Approve');
    await o.press('Confirm Approve');
    assert.match(
      await o.text(),
      /Approved by the person who asked; nobody else checked it\./u,
    );
  };
  const task = async (
    label: string,
    fields: readonly (readonly [string, string])[] = [],
  ) => {
    await open();
    await o.press(label);
    for (const [name, value] of fields) await o.fill(name, value);
    await o.press('Review ' + label);
    const review = await o.text();
    await o.press(/^Confirm\b/iu.test(label) ? label : 'Confirm ' + label);
    assert.match(await o.text(), new RegExp(label + ': done', 'u'));
    return review;
  };
  return { approve, open, stands, task, visitOn, withheld };
}

/** One blank company's owner at work, for as long as a journey lasts. */
export interface VisitCompany {
  readonly f: BrowserStaffFixture;
  readonly o: OwnerClicks;
  readonly page: Page;
  readonly mark: (phase: string) => void;
  /** Another tab of the owner's browser. */
  readonly tab: () => Promise<OwnerClicks>;
}
type VisitDesign =
  | RentalDesign
  | Extract<ClickedDesign, { kind: 'record' }>
  | (CreditUseDesign & { readonly kind?: undefined })
  /** WHOLE-SHOPS-1: any other form, by its own clicks up to its request. */
  | {
      readonly kind: 'clicked';
      readonly entry?: string;
      readonly click: (o: OwnerClicks, page: Page) => Promise<string>;
    };

/** Longer than any journey takes on a slow machine; what then still waits is
 * named by the last steps, or by the fixture's own closing limit. */
export const JOURNEY_LIMIT = { timeout: 1_100_000 };

/**
 * A blank company through the deployed staff ERP, identity and worker (and,
 * for signing, the customer, scanner and sealer processes): the owner signs
 * in, clicks each design, sends, approves and sees it live, then `run`. What
 * the browser asked for is compared one for one with what arrived, and every
 * refusal is counted.
 */
export async function visitCompany(
  t: TestContext,
  choice: {
    readonly designs: readonly VisitDesign[];
    readonly signing?: true;
    /** What the company has before its owner signs in (`withInstalled`). */
    readonly initial?: Installed;
    /** What the journey needs beside the hosting company's two steps. */
    readonly debts?: Readonly<Partial<Record<FromBlankDebt, number>>>;
    /** What a service adds before anybody can sign in; it counts its debt. */
    readonly afterInstall?: (
      debts: DebtLedger,
      installed: {
        readonly compiled: unknown;
        readonly databaseUrl: (user: string) => string;
      },
    ) => Promise<void>;
    /** The pages refused on purpose, by who read them; none otherwise. */
    readonly refused?: Readonly<Record<string, number>>;
    /** And those that somebody else's press overtook. */
    readonly overtaken?: Readonly<Record<string, number>>;
    /** WHOLE-SHOPS-1: the owner's page, before anything is clicked. */
    readonly onPage?: (page: Page) => void;
    /** WHOLE-SHOPS-1: told of each finished phase and its seconds. */
    readonly onMark?: (phase: string, seconds: number) => void;
  },
  run: (company: VisitCompany) => Promise<void>,
): Promise<void> {
  const clock = phaseClock();
  const mark = (phase: string) => {
    clock.mark(phase);
    choice.onMark?.(phase, clock.seconds[phase] ?? 0);
  };
  const debts = new DebtLedger();
  const requests: { method: string; path: string }[] = [];
  const pages: Record<string, OwnerClicks> = {};
  let worker: StaffWorkerProcess | undefined;
  let signing: CustomerSigning | undefined;
  const { refused = {}, overtaken = {} } = choice;
  try {
    await withStaffBrowser(
      async (f) => {
        const { realm, pool } = f;
        signing = f.signing;
        worker = startStaffWorkerProcess(f);
        const browser = await launchStaffBrowser(f);
        f.review!.onClose(() => browser.close(), 'the owner’s browser');
        const clicksOn = async (who: string, on: Page) => {
          const clicks = (pages[who] = ownerClicks(
            on,
            realm.erpOrigin,
            realm.identityOrigin,
          ));
          await clicks.watch();
          return clicks;
        };
        const { page } = await ownerPageFor(browser, f);
        choice.onPage?.(page);
        requests.splice(0);
        const o = await clicksOn('owner', page);
        await clickFirstLocation(o);
        mark('sign-in and warehouse');
        const goLive = async (design: VisitDesign) => {
          const title =
            design.kind === 'form'
              ? await clickFormDesign(o, design)
              : design.kind === 'settlement'
                ? await clickSettlementDesign(o, design)
                : design.kind === 'record'
                  ? await clickRecordDesign(o, design)
                  : design.kind === 'clicked'
                    ? await design.click(o, page)
                    : await clickCreditUseDesign(o, design);
          await openDecisionsFromCustomize(o, title);
          await approveOnDecisions(page, title, true);
          await waitUntilLive(o, title, design.entry);
          mark(title);
        };
        for (const design of choice.designs) await goLive(design);
        await assertOwnApprovals(pool, realm, choice.designs.length);

        await run({
          f,
          o,
          page,
          mark,
          tab: async () => {
            const other = await page.context().newPage();
            other.setDefaultTimeout(15000);
            return clicksOn('tab', other);
          },
        });

        const { rows: size } = await pool.query<{ mb: number }>(
          `SELECT ((SELECT sum(pg_database_size(oid)) FROM pg_database)
             + (SELECT sum(size) FROM pg_ls_waldir()))::bigint / 1048576 AS mb`,
        );
        t.diagnostic('databases and write-ahead log, MB: ' + size[0]!.mb);
        for (const [who, clicks] of Object.entries(pages))
          assertRefusals(clicks, refused[who] ?? 0, who, overtaken[who]);
        const all = Object.values(pages);
        assertBrowserOnly(
          requests,
          all.flatMap((clicks) => clicks.takeRequests()),
          all.flatMap((clicks) => clicks.aborted()),
        );
        for (const clicks of all) clicks.stop();
      },
      {
        drafts: true,
        blank: true,
        deployed: true,
        debts,
        // The owner's own rights send the document (DOC-GRANTS-1).
        ...(choice.signing && { signing: [] }),
        ...(choice.initial && { initial: choice.initial }),
        ...(choice.afterInstall && {
          afterInstall: (installed) => choice.afterInstall!(debts, installed),
        }),
        onErpRequest: ({ method, path }) => {
          requests.push({ method, path });
        },
      },
    );
  } catch (error) {
    t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
    t.diagnostic('staff worker: ' + (worker?.output().slice(-4000) ?? ''));
    if (signing)
      t.diagnostic('services: ' + String(signing.output()).slice(-4000));
    if (error instanceof Error)
      error.message += Object.entries(pages)
        .map(
          ([who, clicks]) =>
            `\nlast steps, ${who}:\n` + clicks.trace().slice(-12).join('\n'),
        )
        .join('');
    throw error;
  }
  t.diagnostic(JSON.stringify(clock.seconds));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
    ...choice.debts,
  });
}

/** The company's books, open from 2020. */
export async function clickBooks(o: OwnerClicks) {
  await o.sidebar('Companies');
  await o.open('DEFAULT');
  const start = { 'Books start (YYYY-MM-DD)': '2020-01-01' };
  await companyTask(o, 'Set books start', start, start);
  await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
}

export async function clickCustomer(o: OwnerClicks) {
  await o.sidebar('Customers and suppliers');
  await o.press('New');
  await o.fill('Number', 'C-01');
  await o.fill('Name', CUSTOMER);
  await o.press('Save');
}

/** One tool; `places` when it is a unit of stock. */
export async function clickTool(
  o: OwnerClicks,
  places: readonly (readonly [string, string])[] = [],
) {
  await o.sidebar('Tool');
  await o.press('New');
  await o.fill('Name', UNIT);
  for (const [label, value] of places) await o.fill(label, value);
  await o.press('Save');
}

/** A quote of two days that began ten minutes ago, opened; its record ID. */
export async function clickQuote(o: OwnerClicks) {
  await o.sidebar('Visit');
  await o.press('New');
  await o.fill('Name', VISIT);
  await o.fill('Currency', 'CAD');
  await o.fill('Customer', CUSTOMER);
  await o.fill('Starts at', wall(-10));
  await o.fill('Ends at', wall(2 * 24 * 60));
  await o.fill('Agreed price', '40.00');
  await o.fill('Deposit', '300.00');
  await o.press('Save');
  await visitClicks(o).open();
  return o.record();
}

/** An action of the record's stages, asked for and confirmed. */
export async function clickMove(o: OwnerClicks, action: string) {
  await visitClicks(o).open();
  await o.press(action);
  await o.press(`Confirm ${action}`);
  assert.match(await o.text(), new RegExp(`${action} complete\\.`, 'u'));
}

/** Held from the first whole minute at least 45 seconds ahead, and confirmed;
 * the wait for its start. */
export async function clickBooking(o: OwnerClicks) {
  const { task } = visitClicks(o);
  const opens = wall(new Date().getSeconds() < 15 ? 1 : 2);
  await task('Hold Tool', [
    ['Start', opens],
    ['End', wall(2 * 24 * 60)],
    ['Which Tool', UNIT],
  ]);
  await task('Confirm Tool');
  return async () => {
    while (wall(0) < opens)
      await new Promise((resolve) => setTimeout(resolve, 1000));
  };
}
